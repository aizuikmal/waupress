// Follow upstream WordPress releases.
//
//   npm run upstream fetch 7.2.1        download + verify into .upstream/7.2.1/
//   npm run upstream assets             copy the non-PHP files of the locked version into public/
//   npm run upstream diff 7.2 7.2.1     write UPSTREAM-7.2.1.md: what changed and which of our files it touches
//   npm run upstream lock 7.2.1         make 7.2.1 the version we follow (upstream.lock)
//   npm run upstream registry           dump WordPress's registered scripts/styles from the reference
//                                       site into src/wp-includes/script-loader.json (needs ref:up)
//   npm run upstream defaults           dump what a fresh install contains (options, Hello world, …)
//                                       into schema/defaults.json, for tools/install.ts (needs ref:up)
//   npm run upstream editor             dump the block editor's settings, block types and registry-made
//                                       REST responses for the active theme (needs ref:up)
//   npm run upstream widgets            dump the Widgets screen's settings, scripts and templates for the
//                                       active theme (needs ref:up)
//   npm run upstream frontend           dump the public site's theme-made styles, block assets and
//                                       global settings for the active theme (needs ref:up)
//   npm run upstream theme <zip>        unpack a theme zip (Divi) into vendor/themes/ + public/ (BRAND_THEME=1: branded copy)
//   npm run upstream theme-pack <zip>   write themes/bina.zip, the branded served files that are committed (tools/setup.ts unpacks it)
//
// Our code marks what it ports with:  // @ports wp-includes/user.php wp_authenticate 7.2
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { brand_theme_text } from '../src/brand';

const ROOT = new URL('..', import.meta.url).pathname;
const REF_SITE = process.env.REF_URL ?? 'http://localhost:8081'; // the reference site (reference/compose.yml)
const UP = join(ROOT, '.upstream');
const LOCK = join(ROOT, 'upstream.lock');

type Lock = { wordpress: string; sha1: string };
export { readLock };
const readLock = (): Lock => JSON.parse(readFileSync(LOCK, 'utf8'));

export async function fetchRelease(version: string) {
	const dir = join(UP, version);
	if (existsSync(join(dir, 'wordpress'))) return console.log(`already have ${version}`);
	mkdirSync(dir, { recursive: true });
	const url = `https://wordpress.org/wordpress-${version}.zip`;
	const expected = (await (await fetch(`${url}.sha1`)).text()).trim();
	const zip = Buffer.from(await (await fetch(url)).arrayBuffer());
	const sha1 = createHash('sha1').update(zip).digest('hex');
	if (sha1 !== expected) throw new Error(`sha1 mismatch for ${version}: ${sha1} != ${expected}`);
	writeFileSync(join(dir, 'wordpress.zip'), zip);
	execFileSync('unzip', ['-q', 'wordpress.zip'], { cwd: dir });
	console.log(`fetched ${version} (sha1 ${sha1})`);
	return sha1;
}

// Every file under dir, as paths relative to dir.
export function walk(dir: string, base = dir, out: string[] = []): string[] {
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) walk(p, base, out);
		else out.push(relative(base, p));
	}
	return out;
}

export function assets() {
	const { wordpress } = readLock();
	const src = join(UP, wordpress, 'wordpress');
	if (!existsSync(src)) throw new Error(`run: npm run upstream fetch ${wordpress}`);
	const pub = join(ROOT, 'public');
	rmSync(pub, { recursive: true, force: true });
	let n = 0;
	for (const top of ['wp-admin', 'wp-includes', 'wp-content']) {
		for (const f of walk(join(src, top))) {
			if (f.endsWith('.php')) continue;
			cpSync(join(src, top, f), join(pub, top, f));
			n++;
		}
	}
	console.log(`public/: ${n} files from WordPress ${wordpress}`);
	for (const slug of existsSync(VENDOR_THEMES) ? readdirSync(VENDOR_THEMES) : []) theme_assets(slug);
}

// Commercial themes (Divi) come from the user's own zip, never from the repo (AGENTS.md rule 7):
//   npm run upstream theme vendor/Divi.zip
// unpacks the whole theme into vendor/themes/<Name>/ (gitignored; the reference mounts it, see reference/compose.yml)
// and copies its non-PHP files into public/wp-content/themes/<Name>/, as `assets` does for WordPress's.
const VENDOR_THEMES = join(ROOT, 'vendor/themes');
export function theme(zip: string) {
	mkdirSync(VENDOR_THEMES, { recursive: true });
	const top = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n')[0].split('/')[0];
	execFileSync('unzip', ['-q', '-o', zip, '-d', VENDOR_THEMES]);
	console.log(`vendor/themes/${top}: unpacked from ${zip}`);
	theme_assets(top);
}
// With the theme's branding on (BRAND_THEME=1 here or in .dev.vars, src/brand.ts), Divi's own JS, CSS and JSON (its
// translations) are written branded: the zip and vendor/themes/ stay original, public/ is never committed.
function theme_assets(slug: string) {
	const src = join(VENDOR_THEMES, slug), dest = join(ROOT, 'public/wp-content/themes', slug);
	const branded = slug === 'Divi' && brand_theme_flag();
	let n = 0, b = 0;
	for (const f of walk(src)) {
		if (f.endsWith('.php')) continue;
		if (branded && f === 'screenshot.jpg') cpSync(join(ROOT, 'assets/bina-screenshot.jpg'), join(dest, f)); // the Themes screen's picture: ours
		else if (branded && /\.(js|css|json)$/.test(f)) {
			const text = readFileSync(join(src, f), 'utf8'), out = brand_theme_text(text);
			mkdirSync(join(dest, f, '..'), { recursive: true });
			writeFileSync(join(dest, f), out);
			if (out !== text) b++;
		} else cpSync(join(src, f), join(dest, f));
		n++;
	}
	// The background patterns' and masks' SVG data (dumped from the reference: `npm run upstream bina-backgrounds`), served.
	if (slug === 'Divi' && existsSync(join(ROOT, BINA_BACKGROUNDS))) cpSync(join(ROOT, BINA_BACKGROUNDS), join(dest, 'includes/builder/feature/background-masks/styles.json'));
	console.log(`public/wp-content/themes/${slug}: ${n} files${branded ? `, ${b} branded (BRAND_THEME=1)` : ''}`);
}
// BRAND_THEME=1 in this process's environment, else in .dev.vars (what the Worker reads).
export function brand_theme_flag(): boolean {
	if (process.env.BRAND_THEME !== undefined) return process.env.BRAND_THEME === '1';
	const vars = join(ROOT, '.dev.vars');
	return existsSync(vars) && /^BRAND_THEME\s*=\s*["']?1["']?\s*$/m.test(readFileSync(vars, 'utf8'));
}

// The theme as WauPress ships it: Divi's non-PHP files (what the site serves), branded (src/brand.ts: names, the
// screenshot), with its licence, in one zip committed at themes/bina.zip. Setup unpacks it into public/; the PHP stays
// out (it is only the porting reference, from the developer's own zip in vendor/).
export function theme_pack(zip: string) {
	const tmp = join(ROOT, '.upstream/theme-pack');
	rmSync(tmp, { recursive: true, force: true });
	mkdirSync(tmp, { recursive: true });
	execFileSync('unzip', ['-q', zip, '-d', join(tmp, 'src')]);
	const slug = readdirSync(join(tmp, 'src')).find(n => !n.startsWith('.') && !n.startsWith('__'))!;
	const src = join(tmp, 'src', slug), dest = join(tmp, 'out', slug);
	let n = 0;
	for (const f of walk(src).sort()) {
		if (f.endsWith('.php')) continue;
		mkdirSync(join(dest, f, '..'), { recursive: true });
		if (f === 'screenshot.jpg') cpSync(join(ROOT, 'assets/bina-screenshot.jpg'), join(dest, f));
		else if (/\.(js|css|json)$/.test(f)) writeFileSync(join(dest, f), brand_theme_text(readFileSync(join(src, f), 'utf8')));
		else cpSync(join(src, f), join(dest, f));
		n++;
	}
	const out = join(ROOT, 'themes/bina.zip');
	mkdirSync(join(ROOT, 'themes'), { recursive: true });
	rmSync(out, { force: true });
	execFileSync('zip', ['-q', '-r', '-X', '-9', out, slug], { cwd: join(tmp, 'out') });
	rmSync(tmp, { recursive: true, force: true });
	console.log(`themes/bina.zip: ${n} files (${(statSync(out).size / 1e6).toFixed(1)} MB)`);
}

// PHP functions and methods in one file: name -> source text (from its line to the next one).
// A plain scan, not a parser; good enough to see which functions changed.
export const FN = /^\s*(?:(?:public|private|protected|static|final|abstract)\s+)*function\s+&?\s*(\w+)\s*\(/;
export const CLASS = /^\s*(?:abstract\s+|final\s+)?(?:class|trait|interface)\s+(\w+)/;
export function phpFunctions(text: string): Map<string, string> {
	const out = new Map<string, string>();
	const lines = text.split('\n');
	let cls = '', name = '', start = 0;
	const close = (end: number) => { if (name) out.set(name, lines.slice(start, end).join('\n')); };
	lines.forEach((line, i) => {
		const c = line.match(CLASS);
		if (c) { close(i); name = ''; cls = c[1]; return; }
		if (line.startsWith('}')) cls = ''; // end of a class (methods close indented)
		const f = line.match(FN);
		if (!f) return;
		close(i);
		// Indented functions outside a class (pluggable.php's if-blocks) are still plain functions.
		name = cls && /^\s/.test(line) ? `${cls}::${f[1]}` : f[1];
		start = i;
	});
	close(lines.length);
	return out;
}

// "wp-includes/user.php wp_authenticate" -> ["src/wp-includes/user.ts", ...]
export function portsIndex(): Map<string, string[]> {
	const idx = new Map<string, string[]>();
	for (const f of walk(join(ROOT, 'src'))) {
		for (const m of readFileSync(join(ROOT, 'src', f), 'utf8').matchAll(/@ports\s+(\S+)\s+(\S+)/g)) {
			const key = `${m[1]} ${m[2]}`;
			idx.set(key, [...(idx.get(key) ?? []), `src/${f}`]);
		}
	}
	return idx;
}

function diff(from: string, to: string) {
	const a = join(UP, from, 'wordpress'), b = join(UP, to, 'wordpress');
	for (const d of [a, b]) if (!existsSync(d)) throw new Error(`missing ${d}: run fetch first`);
	const files = new Set([...walk(a), ...walk(b)]);
	const ports = portsIndex();
	const todo: string[] = [], skip: string[] = [], added: string[] = [], assetsChanged: string[] = [];
	for (const f of [...files].sort()) {
		const pa = join(a, f), pb = join(b, f);
		const ta = existsSync(pa) ? readFileSync(pa, 'utf8') : '', tb = existsSync(pb) ? readFileSync(pb, 'utf8') : '';
		if (ta === tb) continue;
		if (!f.endsWith('.php')) { assetsChanged.push(f); continue; }
		const fa = phpFunctions(ta), fb = phpFunctions(tb);
		for (const [fn, body] of fb) {
			if (!fa.has(fn)) { added.push(`${f} ${fn}`); continue; }
			if (fa.get(fn) === body) continue;
			const ours = ports.get(`${f} ${fn}`);
			(ours ? todo : skip).push(ours ? `- [ ] \`${f}\` **${fn}** → ${ours.join(', ')}` : `${f} ${fn}`);
		}
	}
	const md = [
		`# Upstream ${from} → ${to}`, '',
		`## Update our code (${todo.length})`, '', ...(todo.length ? todo : ['Nothing we port changed.']), '',
		`## Changed, not ported by us (${skip.length})`, '', ...skip.map(s => `- ${s}`), '',
		`## New functions (${added.length})`, '', ...added.map(s => `- ${s}`), '',
		`## Assets (${assetsChanged.length}, refreshed by \`npm run upstream assets\` after \`lock ${to}\`)`, '',
		...assetsChanged.map(s => `- ${s}`), '',
	].join('\n');
	writeFileSync(join(ROOT, `UPSTREAM-${to}.md`), md);
	console.log(`UPSTREAM-${to}.md: ${todo.length} to update, ${skip.length} not ported, ${added.length} new, ${assetsChanged.length} assets`);
}

async function lock(version: string) {
	const sha1 = (await (await fetch(`https://wordpress.org/wordpress-${version}.zip.sha1`)).text()).trim();
	writeFileSync(LOCK, JSON.stringify({ ...readLock(), wordpress: version, sha1 }, null, 2) + '\n');
	console.log(`upstream.lock -> ${version}`);
}

// wp-cli on the reference site (reference/compose.yml), as `user`, in the admin context.
const refPhp = (user: string, php: string) => execFileSync('docker',
	['compose', '-f', join(ROOT, 'reference/compose.yml'), 'run', '--rm', '-T', 'cli', 'wp', '--context=admin', `--user=${user}`, 'eval', php],
	{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 });

// Scripts and styles as WordPress registers them in wp-admin: handle -> [src, deps, ver, args, extra].
// Per-request values become placeholders: the reference URL -> {{siteurl}}, a nonce -> {{nonce:<action>}}.
// Inline code that still differs between two users (user id, time) is dropped and marked dynamic:
// the page code supplies it (see DYNAMIC in src/wp-includes/class-wp-scripts.ts).
type Extra = Record<string, unknown>;
type Reg = { default_version: string; nonces: Record<string, string>; modules: Record<string, unknown> } & Record<'scripts' | 'styles', Record<string, [unknown, string[], unknown, unknown, Extra]>>;
const NONCE_ACTIONS = ['wp_rest', 'heartbeat-nonce', 'updates'];
function registry() {
	const php = `$o = ['default_version' => wp_scripts()->default_version, 'nonces' => (object) []];
		foreach (${JSON.stringify(NONCE_ACTIONS).replace(/"/g, "'")} as $a) $o['nonces']->$a = wp_create_nonce($a);
		foreach (['scripts' => wp_scripts(), 'styles' => wp_styles()] as $k => $d)
			foreach ($d->registered as $h => $r) $o[$k][$h] = [$r->src, $r->deps, $r->ver, $r->args, (object) $r->extra];
		$p = new ReflectionProperty(wp_script_modules(), 'registered'); $p->setAccessible(true);
		$o['modules'] = $p->getValue(wp_script_modules());
		echo json_encode($o);`;
	const site = REF_SITE;
	const [a, b] = ['admin', 'resetme'].map(u => {
		let text = refPhp(u, php);
		const { nonces } = JSON.parse(text) as Reg;
		for (const [action, nonce] of Object.entries(nonces)) text = text.replaceAll(nonce, `{{nonce:${action}}}`);
		return JSON.parse(text.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}')) as Reg;
	});
	const dynamic: string[] = [];
	for (const kind of ['scripts', 'styles'] as const) {
		for (const [h, r] of Object.entries(a[kind])) {
			for (const field of ['data', 'before', 'after']) {
				if (JSON.stringify(r[4][field]) === JSON.stringify(b[kind][h]?.[4][field])) continue;
				delete r[4][field];
				r[4].dynamic = [...((r[4].dynamic as string[]) ?? []), field];
				dynamic.push(`${h}.${field}`);
			}
		}
	}
	const json = JSON.stringify({ version: readLock().wordpress, default_version: a.default_version, scripts: a.scripts, styles: a.styles, modules: a.modules });
	writeFileSync(join(ROOT, 'src/wp-includes/script-loader.json'), json + '\n');
	// Admin icons (7.2): every core-admin icon as wp_get_icon() prints it, and which dashicon it replaces.
	const icons = refPhp('admin', `$r = WP_Icons_Registry::get_instance(); $out = ['names' => (object) [], 'dashicons' => (object) []];
		foreach (include ABSPATH . WPINC . '/assets/icon-library-manifest.php' as $name => $d) {
			if (!in_array('core-admin', $d['collections'] ?? [], true)) continue;
			$out['names']->{'core-admin/' . $name} = wp_get_icon('core-admin/' . $name);
			foreach ($d['dashicons'] ?? [] as $dash) if ($n = $r->get_admin_icon_name_for_dashicon($dash)) $out['dashicons']->$dash = $n;
		}
		echo json_encode($out);`);
	writeFileSync(join(ROOT, 'src/wp-includes/admin-icons.json'), icons.trim() + '\n');
	console.log(`script-loader.json: ${Object.keys(a.scripts).length} scripts, ${Object.keys(a.styles).length} styles; per-request: ${dynamic.join(', ')}`);
}

// The block editor's server side (wp-admin/edit-form-blocks.php) for the active theme: block types,
// editor settings, what the page adds to scripts and styles, theme fonts, media templates, and the
// REST responses that come from registries and theme files (types, schemas, patterns, templates…).
// Dumped twice, as admin and as another user with admin caps on a later nonce tick, to check that
// nothing per-user or per-request is left. Per-post values become {{post}}, nonces {{nonce:<action>}}.
const EDITOR_PHP = `
if (!empty($V['other'])) {
	add_filter('nonce_life', fn() => 3 * DAY_IN_SECONDS);
	$caps = get_role('administrator')->capabilities;
	add_filter('user_has_cap', fn($c) => array_merge($c, $caps));
}
global $post, $post_type, $post_type_object, $hook_suffix, $pagenow, $typenow;
$post = get_post(1); $post_type = 'post'; $post_type_object = get_post_type_object('post');
$hook_suffix = $pagenow = 'post.php'; $typenow = 'post';
set_current_screen('post');
get_current_screen()->is_block_editor(true);
$ctx = new WP_Block_Editor_Context(['post' => $post]);
$snap = function () {
	$o = [];
	foreach (['scripts' => wp_scripts(), 'styles' => wp_styles()] as $k => $d) foreach ($d->registered as $h => $r) $o[$k][$h] = $r->extra;
	return $o;
};
$before = $GLOBALS['wau_before'] ?? $snap();
wp_enqueue_script('heartbeat'); wp_enqueue_script('wp-edit-post');
$out = ['theme' => get_stylesheet()];
$out['categories'] = get_block_categories($post);
$out['blocks'] = get_block_editor_server_block_settings();
$out['bindings'] = array_values(array_map(fn($s) => ['name' => $s->name, 'label' => $s->label, 'usesContext' => $s->uses_context], get_all_registered_block_bindings_sources()));
$es = [
	'availableTemplates' => wp_get_theme()->get_page_templates($post),
	'disablePostFormats' => !current_theme_supports('post-formats'),
	'titlePlaceholder' => apply_filters('enter_title_here', __('Add title'), $post),
	'bodyPlaceholder' => apply_filters('write_your_story', __('Type / to choose a block'), $post),
	'autosaveInterval' => AUTOSAVE_INTERVAL,
	'richEditingEnabled' => '{{page}}', 'postLock' => '{{page}}', 'postLockUtils' => '{{page}}',
	'supportsLayout' => wp_theme_has_theme_json(),
	'supportsTemplateMode' => current_theme_supports('block-templates'),
	'enableCustomFields' => '{{page}}',
	'__experimentalAdditionalBlockPatterns' => WP_Block_Patterns_Registry::get_instance()->get_all_registered(true),
	'__experimentalAdditionalBlockPatternCategories' => WP_Block_Pattern_Categories_Registry::get_instance()->get_all_registered(true),
];
if (!empty($es['availableTemplates'])) $es['availableTemplates'] = array_replace(['' => __('Default template')], $es['availableTemplates']);
if (wp_is_block_theme() && $es['supportsTemplateMode']) $es['defaultTemplatePartAreas'] = get_allowed_block_template_part_areas();
wp_enqueue_media(['post' => $post->ID]);
wp_tinymce_inline_scripts();
wp_enqueue_editor();
wp_enqueue_style('wp-edit-post');
do_action('enqueue_block_editor_assets');
$out['settings'] = get_block_editor_settings($es, $ctx);
do_action('admin_enqueue_scripts', 'post.php');
_wp_add_entity_action_modules_to_editor_script(); _wp_add_entity_field_modules_to_editor_script(); // admin_footer
$extra = []; $registered = ['scripts' => (object) [], 'styles' => (object) []];
foreach ($snap() as $k => $hs) foreach ($hs as $h => $e) {
	if (!isset($before[$k][$h])) { // registered by the page itself: the whole handle
		$r = ($k === 'scripts' ? wp_scripts() : wp_styles())->registered[$h];
		$registered[$k]->$h = [$r->src, $r->deps, $r->ver, $r->args, (object) []];
	}
	foreach ($e as $f => $v) if (($before[$k][$h][$f] ?? null) !== $v) $extra[$k][$h][$f] = $v;
}
$out['registered'] = $registered;
unset($extra['scripts']['wp-core-commands'], $extra['styles']['admin-bar'], $extra['styles']['wp-emoji-styles']); // every admin page adds these
$out['extra'] = $extra;
ob_start(); wp_print_font_faces(); wp_print_font_faces_from_style_variations(); $out['fonts'] = ob_get_clean();
ob_start(); wp_print_media_templates(); $out['media_templates'] = ob_get_clean();
$gs = WP_Theme_JSON_Resolver::get_user_global_styles_post_id();
$theme = get_stylesheet();
$paths = [
	'/wp/v2/types?context=view', '/wp/v2/types?context=edit', '/wp/v2/taxonomies?context=view', '/wp/v2/taxonomies?context=edit',
	'/wp/v2/types/post?context=edit', '/wp/v2/types/page?context=edit', '/wp/v2/taxonomies/category?context=edit', '/wp/v2/taxonomies/post_tag?context=edit',
	['/wp/v2/media', 'OPTIONS'], ['/wp/v2/pages', 'OPTIONS'], ['/wp/v2/blocks', 'OPTIONS'], ['/wp/v2/templates', 'OPTIONS'], ['/wp/v2/settings', 'OPTIONS'], ['/wp/v2/posts', 'OPTIONS'], ["/wp/v2/global-styles/$gs", 'OPTIONS'],
	"/wp/v2/global-styles/themes/$theme?context=view", "/wp/v2/global-styles/themes/$theme/variations?context=view",
	'/wp/v2/themes?context=edit&status=active', '/wp/v2/block-patterns/categories', '/wp/v2/block-patterns/patterns',
	'/wp/v2/templates/lookup?slug=front-page', '/wp/v2/templates/lookup?slug=single', '/wp/v2/templates/lookup?slug=page',
	'/wp/v2/templates?context=edit&per_page=100&post_type=post', '/wp/v2/templates?context=edit&per_page=100&post_type=page',
	'/wp/v2/view-config?kind=postType&name=post&_fields=form', '/wp/v2/view-config?kind=postType&name=page&_fields=form',
	'/wp/v2/entity-actions?kind=postType&name=post', '/wp/v2/entity-fields?kind=postType&name=post',
	'/wp/v2/entity-actions?kind=postType&name=page', '/wp/v2/entity-fields?kind=postType&name=page',
	['/batch/v1', 'OPTIONS'], ['/wp/v2/users', 'OPTIONS'], ['/wp/v2/categories', 'OPTIONS'], ['/wp/v2/tags', 'OPTIONS'], ['/wp/v2/comments', 'OPTIONS'],
	['/wp/v2/wp_pattern_category', 'OPTIONS'], ['/wp/v2/search', 'OPTIONS'], ['/wp/v2/posts/1/autosaves', 'OPTIONS'], ['/wp/v2/posts/1/revisions', 'OPTIONS'],
	// The Site Editor's (site-editor.php): its post types and the schemas of what it edits.
	['/wp/v2/navigation', 'OPTIONS'], ['/wp/v2/template-parts', 'OPTIONS'], ['/wp/v2/menus', 'OPTIONS'], ['/wp/v2/menu-items', 'OPTIONS'], ['/wp/v2/menu-locations', 'OPTIONS'],
	'/wp/v2/types/wp_template?context=edit', '/wp/v2/types/wp_template_part?context=edit', '/wp/v2/types/wp_navigation?context=edit', '/wp/v2/types/wp_block?context=edit',
	'/wp/v2/types/attachment?context=edit', '/wp/v2/types/wp_global_styles?context=edit', '/wp/v2/types/post?context=view', '/wp/v2/types/page?context=view',
	'/wp/v2/icons', '/wp/v2/taxonomies?context=edit&per_page=100',
];
foreach (['post', 'page', 'wp_template', 'wp_template_part', 'wp_block', 'wp_navigation', 'attachment'] as $type) {
	$paths[] = "/wp/v2/view-config?kind=postType&name=$type";
	$paths[] = "/wp/v2/entity-actions?kind=postType&name=$type";
	$paths[] = "/wp/v2/entity-fields?kind=postType&name=$type";
}
$rest = array_reduce($paths, 'rest_preload_api_request', []);
foreach ($rest['OPTIONS'] as $p => $r) $rest['OPTIONS ' . preg_replace('#/\\\\d+(?=/|$)#', '/{id}', $p)] = $r;
unset($rest['OPTIONS']);
$out['rest'] = $rest;
$out['gs_id'] = $gs;
$out['nonces'] = ['media-form' => wp_create_nonce('media-form'), 'media-send-to-editor' => wp_create_nonce('media-send-to-editor'),
	'set-attachment-thumbnail' => wp_create_nonce('set-attachment-thumbnail'), 'update-post_{{post}}' => wp_create_nonce('update-post_1')];
echo wp_json_encode($out);`;
function editor() {
	const site = REF_SITE;
	const [a, b] = [['admin', '[]'], ['resetme', "['other' => true]"]].map(([user, v]) => {
		let text = refPhp(user, `$V = ${v};` + EDITOR_PHP);
		const { nonces } = JSON.parse(text) as { nonces: Record<string, string> };
		for (const [action, nonce] of Object.entries(nonces)) text = text.replaceAll(nonce, `{{nonce:${action}}}`);
		text = text.replaceAll('\\"post\\":{\\"id\\":1,', '\\"post\\":{\\"id\\":{{post}},');
		// The user's global styles post: its ID differs per site (filled in by the REST server).
		const gs = /"gs_id":(\d+)/.exec(text)?.[1];
		if (gs) text = text.replaceAll(`global-styles\\/${gs}"`, 'global-styles\\/{{global_styles_id}}"');
		const out = JSON.parse(text.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}')) as Record<string, unknown>;
		delete out.nonces; delete out.gs_id;
		return out;
	});
	// Anything that still differs between the two dumps would be served wrong to someone: stop.
	const diffs: string[] = [];
	const walkDiff = (x: unknown, y: unknown, p: string) => {
		if (x && y && typeof x === 'object' && typeof y === 'object') {
			for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walkDiff((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k], `${p}/${k}`);
		} else if (JSON.stringify(x) !== JSON.stringify(y)) diffs.push(p);
	};
	walkDiff(a, b, '');
	if (diffs.length) throw new Error(`per-user values in the editor dump: ${diffs.join(', ')}`);
	const { rest, ...page } = a;
	writeFileSync(join(ROOT, 'src/wp-includes/block-editor.json'), JSON.stringify({ version: readLock().wordpress, ...page }) + '\n');
	writeFileSync(join(ROOT, 'src/wp-includes/rest-api/registered.json'), JSON.stringify({ version: readLock().wordpress, theme: a.theme, ...(rest as object) }) + '\n');
	console.log(`block-editor.json (theme ${a.theme}): ${Object.keys(a.blocks as object).length} block types; rest-api/registered.json: ${Object.keys(rest as object).length} responses`);
}

// The public site (template-canvas.php) for the active theme: what wp_enqueue_scripts registers and
// queues on every page (theme stylesheet, global styles, block style variations' inline CSS), the
// theme.json CSS of each block (added to global-styles only for blocks the page renders), global
// settings and styles (layout support reads them), block types' assets, fonts and speculation rules.
// Run as a visitor; the registry is stored as the difference from script-loader.json.
const FRONTEND_PHP = `
ob_start(); do_action('wp_enqueue_scripts'); ob_end_clean();
$out = ['theme' => get_stylesheet()];
foreach (['scripts' => wp_scripts(), 'styles' => wp_styles()] as $k => $d) {
	foreach ($d->registered as $h => $r) $out[$k][$h] = [$r->src, $r->deps, $r->ver, $r->args, (object) $r->extra];
	$out['queue'][$k] = $d->queue;
}
$tree = WP_Theme_JSON_Resolver::resolve_theme_file_uris(WP_Theme_JSON_Resolver::get_merged_data());
$out['block_css'] = [];
foreach ($tree->get_styles_block_nodes() as $m) {
	$name = $m['name'] ?? wp_get_block_name_from_theme_json_path($m['path'] ?? []);
	$out['block_css'][] = [$name ?: null, $tree->get_styles_for_block($m)];
}
$out['global_settings'] = wp_get_global_settings();
$out['global_styles'] = wp_get_global_styles();
$out['block_types'] = [];
foreach (WP_Block_Type_Registry::get_instance()->get_all_registered() as $name => $t) $out['block_types'][$name] = [
	'dynamic' => $t->is_dynamic(), 'style_handles' => $t->style_handles, 'view_style_handles' => $t->view_style_handles,
	'script_handles' => $t->script_handles, 'view_script_handles' => $t->view_script_handles,
	'view_script_module_ids' => $t->view_script_module_ids, 'block_hooks' => (object) $t->block_hooks, 'selectors' => (object) $t->selectors,
];
$out['block_styles'] = WP_Block_Styles_Registry::get_instance()->get_all_registered();
// wp_render_block_style_variation_support_styles() for every theme.json variation, instance number {{n}}.
$theme_json = WP_Theme_JSON_Resolver::get_merged_data()->get_raw_data();
$out['variation_css'] = (object) [];
remove_filter('wp_theme_json_get_style_nodes', 'wp_filter_out_block_nodes');
foreach ($theme_json['styles']['blocks'] ?? [] as $block_name => $b) foreach ($b['variations'] ?? [] as $variation => $variation_data) {
	wp_resolve_block_style_variation_ref_values($variation_data, $theme_json);
	$variation_instance = "$variation--987654321";
	$elements_data = $variation_data['elements'] ?? []; $blocks_data = $variation_data['blocks'] ?? [];
	unset($variation_data['elements'], $variation_data['blocks']);
	_wp_array_set($blocks_data, [$block_name, 'variations', $variation_instance], $variation_data);
	$config = ['version' => WP_Theme_JSON::LATEST_SCHEMA, 'settings' => ['spacing' => ['blockGap' => true]], 'styles' => ['elements' => $elements_data, 'blocks' => $blocks_data]];
	if (isset($theme_json['settings']['viewport'])) $config['settings']['viewport'] = $theme_json['settings']['viewport'];
	$registry = WP_Block_Styles_Registry::get_instance();
	$registry->register($block_name, ['name' => $variation_instance]);
	$css = (new WP_Theme_JSON($config, 'blocks'))->get_stylesheet(['styles'], ['custom'], ['include_block_style_variations' => true, 'skip_root_layout_styles' => true, 'scope' => ".is-style-$variation_instance"]);
	$registry->unregister($block_name, $variation_instance);
	$out['variation_css']->{"$block_name/$variation"} = str_replace('987654321', '{{n}}', $css);
}
ob_start(); wp_print_font_faces(); $out['fonts'] = ob_get_clean();
$out['social_link_services'] = block_core_social_link_services(); // names and icons of the Social Icon block
$out['speculation_rules'] = wp_get_speculation_rules();
$p = new ReflectionProperty(wp_script_modules(), 'queue'); $p->setAccessible(true); $out['queue']['modules'] = array_values($p->getValue(wp_script_modules()));
echo wp_json_encode($out);`;
function frontend() {
	const site = REF_SITE;
	const text = execFileSync('docker', ['compose', '-f', join(ROOT, 'reference/compose.yml'), 'run', '--rm', '-T', 'cli', 'wp', 'eval', FRONTEND_PHP],
		{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 });
	const out = JSON.parse(text.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}')) as Record<string, unknown> & Record<'scripts' | 'styles', Record<string, unknown>>;
	const admin = JSON.parse(readFileSync(join(ROOT, 'src/wp-includes/script-loader.json'), 'utf8')) as Record<'scripts' | 'styles', Record<string, unknown>>;
	const registered: Record<string, Record<string, unknown>> = { scripts: {}, styles: {} };
	for (const k of ['scripts', 'styles'] as const) {
		// Scripts that differ from wp-admin only carry the visitor's nonces and user id: keep wp-admin's.
		for (const [h, r] of Object.entries(out[k])) {
			if (h.endsWith('-editor') || (k === 'scripts' && h in admin.scripts)) continue;
			if (JSON.stringify(r) !== JSON.stringify(admin[k][h])) registered[k][h] = r;
		}
		delete out[k];
	}
	// Absolute paths in the reference container -> paths under public/ (the 'path' of inlined styles).
	const json = JSON.stringify({ version: readLock().wordpress, ...out, registered }).replaceAll('\\/var\\/www\\/html\\/', '/').replaceAll('/var/www/html/', '/').replaceAll('"//', '"/');
	writeFileSync(join(ROOT, 'src/wp-includes/front-end.json'), json + '\n');
	console.log(`front-end.json (theme ${out.theme}): ${Object.keys(registered.styles).length} styles and ${Object.keys(registered.scripts).length} scripts differ from wp-admin, ${(out.block_css as unknown[]).length} block CSS nodes, ${Object.keys(out.block_types as object).length} block types`);
}

// The media screens (wp_enqueue_media, plupload, the client-side upload pipeline) as WordPress sets them up
// for the Media Library, plus the upload rules (mime types, image sub-sizes, size limit). Run as admin in a
// Chromium that supports Document-Isolation-Policy, so the pipeline settings are made. Per-request values
// become placeholders: nonces {{nonce:<action>}}; the months and the post are computed by media.ts.
const MEDIA_PHP = `
$_SERVER['HTTP_USER_AGENT'] = 'Mozilla/5.0 Chrome/140.0.0.0'; $_SERVER['HTTP_HOST'] = 'localhost';
global $hook_suffix, $pagenow, $_wp_cross_origin_isolated; $hook_suffix = $pagenow = 'upload.php';
set_current_screen('upload'); $_wp_cross_origin_isolated = true;
$o = ['nonces' => ['media-send-to-editor' => wp_create_nonce('media-send-to-editor'), 'set-attachment-thumbnail' => wp_create_nonce('set-attachment-thumbnail'), 'media-form' => wp_create_nonce('media-form')]];
add_filter('media_view_strings', function ($s) use (&$o) { $o['strings'] = $s; return $s; }, PHP_INT_MAX);
add_filter('media_view_settings', function ($s) use (&$o) { unset($s['months'], $s['post'], $s['nonce'], $s['infiniteScrolling']); $o['settings'] = $s; return $s; }, PHP_INT_MAX);
wp_enqueue_media();
$data = wp_scripts()->get_data('wp-plupload', 'data');
$o['plupload'] = json_decode(preg_replace('/^.*var _wpPluploadSettings = (.*);$/s', '$1', $data), true);
unset($o['plupload']['defaults']['heic_upload_error']); // wp-cli's Imagick has no HEIC; the web server's (and Cloudflare Images) do
$o['pipeline'] = wp_get_media_library_upload_settings();
$o['mime_types'] = get_allowed_mime_types();
$o['all_mime_types'] = wp_get_mime_types();
$o['ext_types'] = wp_get_ext_types();
$o['post_mime_types'] = get_post_mime_types();
$o['additional_image_sizes'] = wp_get_additional_image_sizes();
$o['max_upload_size'] = wp_max_upload_size();
$o['big_image_size_threshold'] = apply_filters('big_image_size_threshold', 2560, [0, 0], '', 0);
echo wp_json_encode($o);`;
function media() {
	let text = refPhp('admin', MEDIA_PHP);
	const { nonces } = JSON.parse(text) as { nonces: Record<string, string> };
	for (const [action, nonce] of Object.entries(nonces)) text = text.replaceAll(nonce, `{{nonce:${action}}}`);
	const site = REF_SITE;
	const out = JSON.parse(text.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}')) as Record<string, unknown>;
	delete out.nonces;
	writeFileSync(join(ROOT, 'src/wp-includes/media.json'), JSON.stringify({ version: readLock().wordpress, ...out }, null, 1) + '\n');
	console.log(`media.json: ${Object.keys(out.strings as object).length} strings, ${Object.keys(out.mime_types as object).length} mime types, max upload ${out.max_upload_size}`);
}

// What the Users and Settings screens list and WordPress gets from PHP or wordpress.org: the admin colour
// schemes, the translations the language dropdowns offer (api.wordpress.org, cached by the reference), and
// the timezone dropdown (PHP's zone list; no zone selected, the screen marks its own).
const SETTINGS_PHP = `
require_once ABSPATH . 'wp-admin/includes/translation-install.php';
global $_wp_admin_css_colors;
register_admin_color_schemes();
$o = ['admin_colors' => [], 'translations' => array_values(array_map(fn($t) => ['language' => $t['language'], 'native_name' => $t['native_name'], 'iso' => array_values($t['iso'])], wp_get_available_translations()))];
foreach ($_wp_admin_css_colors as $k => $c) $o['admin_colors'][$k] = ['name' => $c->name, 'url' => $c->url, 'colors' => $c->colors, 'icon_colors' => $c->icon_colors];
$o['timezones'] = wp_timezone_choice('{{selected}}');
require_once ABSPATH . 'wp-admin/includes/class-wp-privacy-policy-content.php';
$o['privacy_policy_content'] = WP_Privacy_Policy_Content::get_default_content();
echo wp_json_encode($o);`;
function settings() {
	const site = REF_SITE;
	const out = JSON.parse(refPhp('admin', SETTINGS_PHP).replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}')) as Record<string, unknown[]>;
	writeFileSync(join(ROOT, 'src/wp-admin/settings.json'), JSON.stringify({ version: readLock().wordpress, ...out }, null, 1) + '\n');
	console.log(`settings.json: ${Object.keys(out.admin_colors).length} colour schemes, ${out.translations.length} translations, ${(out.timezones as unknown as string).length} bytes of timezones`);
}

// The installed themes (Workers cannot list asset folders): style.css headers, screenshot, block theme or not;
// and WordPress's names for the theme feature tags (get_theme_feature_list).
const THEME_HEADERS: Record<string, string> = { Name: 'Theme Name', ThemeURI: 'Theme URI', Description: 'Description', Author: 'Author', AuthorURI: 'Author URI',
	Version: 'Version', Template: 'Template', Status: 'Status', Tags: 'Tags', TextDomain: 'Text Domain', DomainPath: 'Domain Path', RequiresWP: 'Requires at least', RequiresPHP: 'Requires PHP', UpdateURI: 'Update URI' };
function themes() {
	const dir = join(ROOT, 'public/wp-content/themes');
	const file = join(ROOT, 'src/wp-includes/themes.json');
	// What theme-json and theme-rest add to each theme is kept: this command only redoes headers and the installed list.
	const before = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')).themes as Record<string, Record<string, unknown>>) : {};
	const out: Record<string, unknown> = {};
	for (const slug of readdirSync(dir).sort()) {
		const style = join(dir, slug, 'style.css');
		if (!existsSync(style)) continue;
		const head = readFileSync(style, 'utf8').slice(0, 8192);
		const headers = Object.fromEntries(Object.entries(THEME_HEADERS).map(([k, label]) => [k, (head.match(new RegExp(`^[ \\t/*#@]*${label}:(.*)$`, 'mi'))?.[1] ?? '').replace(/\s*(?:\*\/|\?>).*/, '').trim()]));
		const screenshot = ['png', 'gif', 'jpg', 'jpeg', 'webp', 'avif'].map(e => `screenshot.${e}`).find(f => existsSync(join(dir, slug, f))) ?? '';
		// wporg: a theme of the WordPress release, which api.wordpress.org knows (the update_themes transient lists it,
		// so its auto-updates are supported); not a vendor zip's.
		const block_theme = existsSync(join(dir, slug, 'templates/index.html')) || existsSync(join(dir, slug, 'block-templates/index.html'));
		// A classic theme's templates (locate_template looks for them): its top-level PHP files, read from the full
		// theme (a vendor theme's PHP is not in public/).
		const full = existsSync(join(VENDOR_THEMES, slug)) ? join(VENDOR_THEMES, slug) : join(dir, slug);
		const php_templates = block_theme ? [] : readdirSync(full).filter(f => f.endsWith('.php')).sort();
		out[slug] = { ...before[slug], headers, screenshot, block_theme, php_templates, wporg: !existsSync(join(VENDOR_THEMES, slug)) };
	}
	const features = JSON.parse(refPhp('admin', `require_once ABSPATH . 'wp-admin/includes/theme.php'; $f = []; foreach (get_theme_feature_list(false) as $group) foreach ($group as $k => $v) $f[$k] = $v; echo wp_json_encode($f);`));
	writeFileSync(file, JSON.stringify({ version: readLock().wordpress, themes: out, features }, null, 1) + '\n');
	console.log(`themes.json: ${Object.keys(out).join(', ')}; ${Object.keys(features).length} feature names`);
}

// PHP run on the reference with another theme in place of the active one, for that run only (no option is written):
// wp-cli's --exec runs before WordPress loads, so the filters go in as pre-initialized hooks.
// `pre`: more PHP for --exec (hooks that must be in place before WordPress loads).
const refPhpTheme = (slug: string, php: string, context = 'admin', user = 'admin', pre = '') => execFileSync('docker',
	['compose', '-f', join(ROOT, 'reference/compose.yml'), 'run', '--rm', '-T', 'cli', 'wp', `--context=${context}`, `--user=${user}`,
		`--exec=foreach (['stylesheet', 'template'] as $o) $GLOBALS['wp_filter']["pre_option_$o"][10][] = ['function' => fn() => '${slug}', 'accepted_args' => 1];${pre}`, 'eval', php],
	{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 }); // stderr kept: a failure shows PHP's error

// The theme.json engine's data (WP_Theme_JSON and WP_Theme_JSON_Schema constants, core's theme.json) -> src/wp-includes/theme-json.json;
// what each installed theme adds in PHP (functions.php, patterns/*.php) -> src/wp-includes/themes.json;
// and what WordPress makes of every theme (stylesheet, settings, styles, fonts) -> tests/fixtures/theme-json/<slug>.json,
// the expected values the port is checked against, also with a sample of user styles on top.
const SAMPLE_USER_STYLES = { version: 3, isGlobalStylesUserThemeJSON: true, settings: { color: { palette: { custom: [{ slug: 'harbour', name: 'Harbour', color: '#0b4f6c' }] } } },
	styles: { color: { background: '#fdf6e3', text: 'var:preset|color|harbour' }, typography: { fontSize: '19px', lineHeight: '1.7' }, spacing: { blockGap: '1.4rem' },
		elements: { link: { color: { text: '#b5179e' }, ':hover': { color: { text: '#7209b7' } } }, h1: { typography: { fontSize: '3.2rem' } } },
		blocks: { 'core/site-title': { typography: { fontWeight: '800' } }, 'core/button': { border: { radius: '0' }, variations: { outline: { color: { text: '#0b4f6c' } } } } }, css: '.wp-site-blocks{outline:0}' } };
function theme_json() {
	const data = JSON.parse(refPhp('admin', `echo wp_json_encode([
		'constants' => (new ReflectionClass('WP_Theme_JSON'))->getConstants(),
		'schema' => (new ReflectionClass('WP_Theme_JSON_Schema'))->getConstants(),
		'core' => wp_json_file_decode(ABSPATH . WPINC . '/theme.json', ['associative' => true]),
		'layout_definitions' => wp_get_layout_definitions(),
	]);`));
	writeFileSync(join(ROOT, 'src/wp-includes/theme-json.json'), JSON.stringify({ version: readLock().wordpress, ...data }) + '\n');
	const manifest = JSON.parse(readFileSync(join(ROOT, 'src/wp-includes/themes.json'), 'utf8'));
	const fixtures = join(ROOT, 'tests/fixtures/theme-json');
	mkdirSync(fixtures, { recursive: true });
	const expected = `$tree = WP_Theme_JSON_Resolver::resolve_theme_file_uris(WP_Theme_JSON_Resolver::get_merged_data());
		$block_css = [];
		foreach ($tree->get_styles_block_nodes() as $m) $block_css[] = [$m['name'] ?? null, $m['selector'] ?? null, $tree->get_styles_for_block($m)];
		ob_start(); wp_print_font_faces(); $fonts = ob_get_clean();
		$out = [
			'stylesheet' => wp_get_global_stylesheet(),
			'by_type' => array_map(fn($t) => wp_get_global_stylesheet([$t]), ['variables' => 'variables', 'presets' => 'presets', 'styles' => 'styles', 'base-layout-styles' => 'base-layout-styles']),
			'block_css' => $block_css,
			'settings' => wp_get_global_settings(), 'styles' => wp_get_global_styles(), 'custom_css' => wp_get_global_styles_custom_css(),
			'fonts' => $fonts,
			'raw' => ['core' => WP_Theme_JSON_Resolver::get_core_data()->get_raw_data(), 'blocks' => WP_Theme_JSON_Resolver::get_block_data()->get_raw_data(),
				'theme' => WP_Theme_JSON_Resolver::get_theme_data()->get_raw_data(), 'user' => WP_Theme_JSON_Resolver::get_user_data()->get_raw_data(),
				'merged' => WP_Theme_JSON_Resolver::get_merged_data()->get_raw_data()],
			'variations' => WP_Theme_JSON_Resolver::get_style_variations(), 'block_variations' => WP_Theme_JSON_Resolver::get_style_variations('block'),
		];`;
	for (const slug of Object.keys(manifest.themes)) {
		// What the theme registers from PHP: block styles, pattern categories and patterns, its front-end stylesheet.
		const php = JSON.parse(refPhpTheme(slug, `ob_start(); do_action('wp_enqueue_scripts'); ob_end_clean();
			$styles = []; foreach (wp_styles()->queue as $h) { $r = wp_styles()->registered[$h] ?? null; if ($r && is_string($r->src) && str_contains($r->src, '/themes/')) $styles[$h] = [str_replace(home_url(), '{{siteurl}}', $r->src), $r->deps, $r->ver, $r->args, (object) $r->extra]; }
			$patterns = []; foreach (WP_Block_Patterns_Registry::get_instance()->get_all_registered() as $p) if (str_starts_with($p['name'], '${slug}/')) { unset($p['filePath']); $patterns[] = $p; }
			$cats = []; foreach (WP_Block_Pattern_Categories_Registry::get_instance()->get_all_registered() as $c) $cats[] = $c;
			echo wp_json_encode(['block_styles' => WP_Block_Styles_Registry::get_instance()->get_all_registered(), 'pattern_categories' => $cats, 'patterns' => $patterns, 'styles' => (object) $styles,
				'supports' => (object) array_intersect_key($GLOBALS['_wp_theme_features'], array_flip(['disable-custom-colors', 'disable-custom-font-sizes', 'disable-custom-gradients', 'disable-layout-styles', 'custom-line-height', 'custom-spacing', 'custom-units', 'editor-color-palette', 'editor-font-sizes', 'editor-gradient-presets', 'editor-spacing-sizes']))]);`));
		const files = (sub: string) => { const d = join(ROOT, 'public/wp-content/themes', slug, sub); return existsSync(d) ? readdirSync(d, { recursive: true }).map(String).filter(f => f.endsWith('.json')).sort() : []; };
		manifest.themes[slug] = { ...manifest.themes[slug], ...php, style_files: files('styles') };
		const plain = JSON.parse(refPhpTheme(slug, `${expected} echo wp_json_encode($out);`));
		const user = JSON.parse(refPhpTheme(slug, `add_filter('wp_theme_json_data_user', fn($d) => $d->update_with(json_decode('${JSON.stringify(SAMPLE_USER_STYLES).replaceAll("'", "\\'")}', true))); wp_clean_theme_json_cache(); WP_Theme_JSON_Resolver::clean_cached_data();
			${expected} echo wp_json_encode($out);`));
		writeFileSync(join(fixtures, `${slug}.json`), JSON.stringify({ version: readLock().wordpress, theme: slug, sample_user: SAMPLE_USER_STYLES, plain, user }) + '\n');
		console.log(`${slug}: ${php.patterns.length} patterns, ${Object.keys(php.styles).length} styles; stylesheet ${plain.stylesheet.length} / with user styles ${user.stylesheet.length} bytes`);
	}
	// Absolute paths in the reference container -> paths under public/ (the 'path' of inlined styles).
	writeFileSync(join(ROOT, 'src/wp-includes/themes.json'), JSON.stringify(manifest, null, 1).replaceAll('/var/www/html/', '/').replaceAll(REF_SITE, '{{siteurl}}') + '\n');
}

// The REST responses that change with the active theme (its supports, template types, patterns), per theme, as a
// REST request makes them (no admin includes loaded) -> themes.json (rest). The user's global styles id is a placeholder.
const THEME_REST_PATHS = ['/wp/v2/themes?context=edit&status=active', '/wp/v2/themes?status=active', '/wp/v2/block-patterns/patterns', '/wp/v2/block-patterns/categories', ['/wp/v2/media', 'OPTIONS'],
	['/wp/v2/menus', 'OPTIONS'], ['/wp/v2/menu-items', 'OPTIONS'], ['/wp/v2/menu-locations', 'OPTIONS'],
	// What the block editor preloads that a theme changes (its post types and taxonomies, post formats, post meta in the schemas)
	'/wp/v2/types?context=view', '/wp/v2/types?context=edit', '/wp/v2/taxonomies?context=view', '/wp/v2/taxonomies?context=edit', '/wp/v2/taxonomies?context=edit&per_page=100',
	'/wp/v2/types/post?context=edit', '/wp/v2/types/page?context=edit',
	'/wp/v2/entity-actions?kind=postType&name=post', '/wp/v2/entity-fields?kind=postType&name=post', '/wp/v2/entity-actions?kind=postType&name=page', '/wp/v2/entity-fields?kind=postType&name=page',
	'/wp/v2/view-config?kind=postType&name=post&_fields=form', '/wp/v2/view-config?kind=postType&name=page&_fields=form',
	['/wp/v2/posts', 'OPTIONS'], ['/wp/v2/pages', 'OPTIONS'], ['/wp/v2/blocks', 'OPTIONS'],
	// A theme's post types and taxonomies shown in REST (Divi's project, project_category, project_tag): their schemas and type
	// objects (a theme without them answers 404, which is not kept)
	['/wp/v2/project', 'OPTIONS'], ['/wp/v2/project_category', 'OPTIONS'], ['/wp/v2/project_tag', 'OPTIONS'],
	'/wp/v2/types/project?context=view', '/wp/v2/types/project?context=edit',
	'/wp/v2/taxonomies/project_category?context=view', '/wp/v2/taxonomies/project_category?context=edit',
	'/wp/v2/taxonomies/project_tag?context=view', '/wp/v2/taxonomies/project_tag?context=edit'];
function theme_rest() {
	const manifest = JSON.parse(readFileSync(join(ROOT, 'src/wp-includes/themes.json'), 'utf8'));
	for (const slug of Object.keys(manifest.themes)) {
		let text = refPhpTheme(slug, `$gs = WP_Theme_JSON_Resolver::get_user_global_styles_post_id();
			$dir = get_stylesheet_directory(); $folders = get_block_theme_folders();
			$files = []; foreach ($folders as $type => $folder) $files[$type] = array_map(fn($p) => substr($p, strlen("$dir/$folder/"), -5), _get_block_templates_paths("$dir/$folder"));
			$rest = array_reduce(${JSON.stringify(THEME_REST_PATHS).replaceAll('"', "'")}, 'rest_preload_api_request', []);
			foreach ($rest['OPTIONS'] ?? [] as $p => $r) if ($r['body'] !== []) $rest["OPTIONS $p"] = $r; // (a route the theme lacks: no body)
			unset($rest['OPTIONS']);
			echo wp_json_encode(['gs' => $gs, 'files' => $files, 'rest' => $rest]);`, 'cli');
		const gs = /"gs":(\d+)/.exec(text)![1];
		text = text.replaceAll(`global-styles\\/${gs}"`, 'global-styles\\/{{global_styles_id}}"').replaceAll(REF_SITE.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(REF_SITE, '{{siteurl}}');
		const { rest, files } = JSON.parse(text);
		// The theme's templates and parts, in the order WordPress finds them on disk (the REST lists follow it).
		manifest.themes[slug].block_template_files = files;
		// wp-cli loads get_theme_feature_list(), which translates the tags; a REST request has them as written.
		const tags = String(manifest.themes[slug].headers.Tags).split(',').map((t: string) => t.trim()).filter(Boolean);
		for (const [path, r] of Object.entries(rest) as [string, { body: { tags?: Record<string, unknown> }[] }][]) {
			if (!path.startsWith('/wp/v2/themes')) continue;
			for (const item of r.body) {
				if (item.tags && 'raw' in item.tags) item.tags.raw = tags;
				if (item.tags && 'rendered' in item.tags) item.tags.rendered = tags.join(', ');
			}
		}
		// A schema the theme changes (Divi's post meta in the media schema); the others are in registered.json.
		const registered = JSON.parse(readFileSync(join(ROOT, 'src/wp-includes/rest-api/registered.json'), 'utf8'));
		// (likewise a GET response the theme leaves as WordPress's own)
		for (const path of Object.keys(rest)) if (path !== '/wp/v2/themes?context=edit&status=active' && path !== '/wp/v2/themes?status=active' && !path.startsWith('/wp/v2/block-patterns') && JSON.stringify(rest[path]) === JSON.stringify(registered[path])) delete rest[path];
		manifest.themes[slug].rest = rest;
		console.log(`${slug}: ${Object.keys(manifest.themes[slug].rest).length} REST responses`);
	}
	writeFileSync(join(ROOT, 'src/wp-includes/themes.json'), JSON.stringify(manifest, null, 1) + '\n');
}

// site-editor.php for each theme: the editor settings (get_block_editor_settings in the core/edit-site context), what
// the page changes in the registered scripts and styles, and the block definitions where they differ from the post
// editor's (block-editor.json). Run as two users: anything per-user left in it stops the dump.
const SITE_EDITOR_PHP = `
if (!empty($V['other'])) {
	add_filter('nonce_life', fn() => 3 * DAY_IN_SECONDS);
	$caps = get_role('administrator')->capabilities;
	add_filter('user_has_cap', fn($c) => array_merge($c, $caps));
}
global $hook_suffix, $pagenow, $editor_styles;
$hook_suffix = $pagenow = 'site-editor.php';
set_current_screen('site-editor');
get_current_screen()->is_block_editor(true);
$snap = function () {
	$o = [];
	foreach (['scripts' => wp_scripts(), 'styles' => wp_styles()] as $k => $d) foreach ($d->registered as $h => $r) $o[$k][$h] = $r->extra;
	return $o;
};
$before = $snap();
$indexed_template_types = [];
foreach (get_default_block_template_types() as $slug => $template_type) { $template_type['slug'] = (string) $slug; $indexed_template_types[] = $template_type; }
$ctx = new WP_Block_Editor_Context(['name' => 'core/edit-site']);
$custom = [
	'siteUrl' => site_url(), 'postsPerPage' => get_option('posts_per_page'), 'styles' => get_block_editor_theme_styles(),
	'defaultTemplateTypes' => $indexed_template_types, 'defaultTemplatePartAreas' => get_allowed_block_template_part_areas(),
	'supportsLayout' => wp_theme_has_theme_json(), 'supportsTemplatePartsMode' => !wp_is_block_theme() && current_theme_supports('block-template-parts'),
	'__experimentalAdditionalBlockPatterns' => WP_Block_Patterns_Registry::get_instance()->get_all_registered(true),
	'__experimentalAdditionalBlockPatternCategories' => WP_Block_Pattern_Categories_Registry::get_instance()->get_all_registered(true),
];
$out = ['theme' => get_stylesheet(), 'theme_styles' => get_block_editor_theme_styles()];
$out['settings'] = get_block_editor_settings($custom, $ctx);
$out['blocks'] = get_block_editor_server_block_settings();
$out['bindings'] = array_values(array_map(fn($s) => ['name' => $s->name, 'label' => $s->label, 'usesContext' => $s->uses_context], get_all_registered_block_bindings_sources()));
wp_enqueue_script('wp-edit-site'); wp_enqueue_script('wp-format-library');
wp_enqueue_style('wp-edit-site'); wp_enqueue_style('wp-format-library');
wp_enqueue_media();
if (current_theme_supports('wp-block-styles') && (!is_array($editor_styles) || count($editor_styles) === 0)) wp_enqueue_style('wp-block-library-theme');
do_action('enqueue_block_editor_assets');
do_action('admin_enqueue_scripts', 'site-editor.php');
_wp_add_entity_action_modules_to_editor_script(); _wp_add_entity_field_modules_to_editor_script(); // admin_footer
$extra = []; $registered = ['scripts' => (object) [], 'styles' => (object) []];
foreach ($snap() as $k => $hs) foreach ($hs as $h => $e) {
	if (!isset($before[$k][$h])) {
		$r = ($k === 'scripts' ? wp_scripts() : wp_styles())->registered[$h];
		$registered[$k]->$h = [$r->src, $r->deps, $r->ver, $r->args, (object) []];
	}
	foreach ($e as $f => $v) if (($before[$k][$h][$f] ?? null) !== $v) $extra[$k][$h][$f] = $v;
}
$out['registered'] = $registered;
unset($extra['scripts']['wp-core-commands'], $extra['styles']['admin-bar'], $extra['styles']['wp-emoji-styles']); // every admin page adds these
$out['extra'] = $extra;
$out['queue'] = ['scripts' => wp_scripts()->queue, 'styles' => wp_styles()->queue];
ob_start(); wp_print_font_faces(); wp_print_font_faces_from_style_variations(); $out['fonts'] = ob_get_clean();
$out['nonces'] = ['media-form' => wp_create_nonce('media-form'), 'media-send-to-editor' => wp_create_nonce('media-send-to-editor'),
	'set-attachment-thumbnail' => wp_create_nonce('set-attachment-thumbnail')];
echo wp_json_encode($out);`;
function site_editor() {
	const site = REF_SITE;
	const manifest = JSON.parse(readFileSync(join(ROOT, 'src/wp-includes/themes.json'), 'utf8'));
	const post_blocks = JSON.parse(readFileSync(join(ROOT, 'src/wp-includes/block-editor.json'), 'utf8')).blocks as Record<string, unknown>;
	const out: Record<string, unknown> = {};
	for (const slug of Object.keys(manifest.themes)) {
		// The pane's first load writes: a widget type whose option is empty gets its option converted (the preview of
		// widget_text[1] makes it an old-format value, WP_Widget::get_settings saves it in wp-admin). Our pane does the same
		// write (src/wp-admin/customize.ts); the dump is taken as every later load sees it.
		refPhpTheme(slug, `$V = [];` + CUSTOMIZE_PHP, 'admin', 'admin', CUSTOMIZE_PANE_PRE);
		const [a, b] = [['admin', '[]'], ['resetme', "['other' => true]"]].map(([user, v]) => {
			let text = refPhpTheme(slug, `$V = ${v};` + SITE_EDITOR_PHP, 'admin', user);
			const { nonces } = JSON.parse(text) as { nonces: Record<string, string> };
			for (const [action, nonce] of Object.entries(nonces)) text = text.replaceAll(nonce, `{{nonce:${action}}}`);
			const o = JSON.parse(text.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}')) as Record<string, unknown>;
			delete o.nonces;
			return o;
		});
		const diffs: string[] = [];
		const walk = (x: unknown, y: unknown, p: string) => {
			if (x && y && typeof x === 'object' && typeof y === 'object') { for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k], `${p}/${k}`); }
			else if (JSON.stringify(x) !== JSON.stringify(y)) diffs.push(p);
		};
		walk(a, b, '');
		if (diffs.length) throw new Error(`${slug}: per-user values in the site editor dump: ${diffs.join(', ')}`);
		// The block definitions: only where they differ from the post editor's.
		const blocks = a.blocks as Record<string, unknown>;
		a.blocks = Object.fromEntries(Object.entries(blocks).filter(([name, def]) => JSON.stringify(def) !== JSON.stringify(post_blocks[name])));
		out[slug] = a;
		console.log(`${slug}: settings ${JSON.stringify(a.settings).length} bytes, ${Object.keys(a.blocks as object).length} block definitions of its own`);
	}
	writeFileSync(join(ROOT, 'src/wp-admin/site-editor.json'), JSON.stringify({ version: readLock().wordpress, themes: out }) + '\n');
}

// widgets.php with the active theme (Divi): what widgets-form-blocks.php sets up before the header (editor settings, block
// definitions where they differ from the post editor's, categories, what it and enqueue_block_editor_assets queue and change),
// then what admin_print_scripts-widgets.php queues and changes (the media, text and custom HTML widgets' scripts), the
// help tab admin_head-widgets.php adds and what admin_footer-widgets.php prints (their templates).
// admin_enqueue_scripts runs in between and is ours (core's and the theme's callbacks), so it is not in the dump.
const WIDGETS_PHP = `
if (!empty($V['other'])) {
	add_filter('nonce_life', fn() => 3 * DAY_IN_SECONDS);
	$caps = get_role('administrator')->capabilities;
	add_filter('user_has_cap', fn($c) => array_merge($c, $caps));
}
global $hook_suffix, $pagenow, $title, $parent_file;
$hook_suffix = $pagenow = 'widgets.php'; $title = 'Widgets'; $parent_file = 'themes.php';
require_once ABSPATH . 'wp-admin/includes/widgets.php';
set_current_screen('widgets');
$snap = function () {
	$o = [];
	foreach (['scripts' => wp_scripts(), 'styles' => wp_styles()] as $k => $d) foreach ($d->registered as $h => $r) $o[$k][$h] = $r->extra;
	return $o;
};
$queue = fn() => ['scripts' => wp_scripts()->queue, 'styles' => wp_styles()->queue];
$delta = function ($before, $q0) use ($snap, $queue) {
	$extra = []; $registered = ['scripts' => (object) [], 'styles' => (object) []];
	foreach ($snap() as $k => $hs) foreach ($hs as $h => $e) {
		if (!isset($before[$k][$h])) { $r = ($k === 'scripts' ? wp_scripts() : wp_styles())->registered[$h]; $registered[$k]->$h = [$r->src, $r->deps, $r->ver, $r->args, (object) []]; }
		foreach ($e as $f => $v) if (($before[$k][$h][$f] ?? null) !== $v) $extra[$k][$h][$f] = $v;
	}
	$q = $queue();
	return ['registered' => $registered, 'extra' => (object) $extra, 'queue' => ['scripts' => array_values(array_diff($q['scripts'], $q0['scripts'])), 'styles' => array_values(array_diff($q['styles'], $q0['styles']))]];
};
$before = $snap(); $q0 = $queue();
// widgets-form-blocks.php, less the REST preload (made per request).
get_current_screen()->is_block_editor(true);
$ctx = new WP_Block_Editor_Context(['name' => 'core/edit-widgets']);
$out = ['theme' => get_stylesheet()];
$out['settings'] = get_block_editor_settings(array_merge(get_legacy_widget_block_editor_settings(), ['styles' => get_block_editor_theme_styles()]), $ctx);
remove_action('enqueue_block_editor_assets', 'wp_enqueue_editor_block_directory_assets');
$out['blocks'] = get_block_editor_server_block_settings();
$out['bindings'] = array_values(array_map(fn($s) => ['name' => $s->name, 'label' => $s->label, 'usesContext' => $s->uses_context], get_all_registered_block_bindings_sources()));
$out['categories'] = get_block_categories($ctx);
wp_enqueue_script('wp-edit-widgets'); wp_enqueue_script('admin-widgets'); wp_enqueue_style('wp-edit-widgets');
do_action('enqueue_block_editor_assets');
do_action('sidebar_admin_setup');
$out['page'] = $delta($before, $q0);
ob_start(); do_action('admin_enqueue_scripts', 'widgets.php'); ob_end_clean();
$before = $snap(); $q0 = $queue();
ob_start(); do_action('admin_print_scripts-widgets.php'); $printed = ob_get_clean();
$out['print_scripts'] = $delta($before, $q0) + ['printed' => $printed];
ob_start(); do_action('admin_head-widgets.php'); $out['admin_head'] = ob_get_clean();
$out['help_tabs'] = array_values(get_current_screen()->get_help_tabs());
ob_start(); do_action('admin_footer-widgets.php'); $out['footer'] = ob_get_clean();
// The widget types (WP_Widget subclasses) in registration order; those from the theme's files are the theme's.
$out['widget_types'] = [];
foreach ($GLOBALS['wp_widget_factory']->widgets as $w) $out['widget_types'][] = ['id_base' => $w->id_base, 'name' => $w->name,
	'description' => $w->widget_options['description'] ?? '', 'classname' => $w->widget_options['classname'], 'show_instance_in_rest' => !empty($w->widget_options['show_instance_in_rest']),
	'theme' => str_contains((new ReflectionClass($w))->getFileName(), '/themes/') ? get_stylesheet() : ''];
$out['nonces'] = ['media-form' => wp_create_nonce('media-form'), 'media-send-to-editor' => wp_create_nonce('media-send-to-editor'),
	'set-attachment-thumbnail' => wp_create_nonce('set-attachment-thumbnail'), 'install-plugin_classic-widgets' => wp_create_nonce('install-plugin_classic-widgets')];
echo wp_json_encode($out);`;
function widgets() {
	const site = REF_SITE;
	const post_blocks = JSON.parse(readFileSync(join(ROOT, 'src/wp-includes/block-editor.json'), 'utf8')).blocks as Record<string, unknown>;
	const [a, b] = [['admin', '[]'], ['resetme', "['other' => true]"]].map(([user, v]) => {
		let text = refPhpTheme('Divi', `$V = ${v};` + WIDGETS_PHP, 'admin', user); // the classic theme with widgets
		const { nonces } = JSON.parse(text) as { nonces: Record<string, string> };
		for (const [action, nonce] of Object.entries(nonces)) text = text.replaceAll(nonce, `{{nonce:${action}}}`);
		const o = JSON.parse(text.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}')) as Record<string, unknown>;
		delete o.nonces;
		return o;
	});
	const diffs: string[] = [];
	const walk = (x: unknown, y: unknown, p: string) => {
		if (x && y && typeof x === 'object' && typeof y === 'object') { for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k], `${p}/${k}`); }
		else if (JSON.stringify(x) !== JSON.stringify(y)) diffs.push(p);
	};
	walk(a, b, '');
	if (diffs.length) throw new Error(`per-user values in the widgets dump: ${diffs.join(', ')}`);
	const blocks = a.blocks as Record<string, unknown>;
	a.blocks = Object.fromEntries(Object.entries(blocks).filter(([name, def]) => JSON.stringify(def) !== JSON.stringify(post_blocks[name])));
	a.removed_blocks = Object.keys(post_blocks).filter(name => !(name in blocks));
	a.block_order = Object.keys(blocks); // registration order: the theme's blocks are in it
	const { widget_types, ...page } = a;
	writeFileSync(join(ROOT, 'src/wp-admin/widgets.json'), JSON.stringify({ version: readLock().wordpress, ...page }) + '\n');
	writeFileSync(join(ROOT, 'src/wp-includes/widget-types.json'), JSON.stringify({ version: readLock().wordpress, widget_types }, null, 1) + '\n');
	console.log(`widgets.json (theme ${a.theme}): settings ${JSON.stringify(a.settings).length} bytes, ${Object.keys(a.blocks as object).length} block definitions of its own, ${(a.removed_blocks as string[]).length} missing`);
}

// customize.php for each theme: what WP_Customize_Manager registers (panels, sections, controls, settings), the
// page's head and footer hooks with the script printing marked out, what it changes in the registered scripts, and
// customize_pane_settings itself (tests/fixtures/customize/<theme>.html) for the port to be checked against.
// customize.php loads the Customizer's classes at plugins_loaded (_wp_customize_include), before the theme: Divi declares
// its controls only when WP_Customize_Control exists.
const CUSTOMIZE_PRE = `define('IFRAME_REQUEST', true); $GLOBALS['wp_filter']['plugins_loaded'][10][] = ['function' => function () { require_once ABSPATH . WPINC . '/class-wp-customize-control.php'; }, 'accepted_args' => 0];`;
// The other user is made an administrator from the start, role included: Divi's permissions follow the role
// (et_pb_is_allowed), and it registers some assets as WordPress loads.
// (wp-cli sets its own PHP_SELF as it loads WordPress: put customize.php back before plugins_loaded)
// The registry is noted just before wp_loaded (the Customizer's customize_register): what registers after is the page's.
const CUSTOMIZE_PANE_PRE = `${CUSTOMIZE_PRE} $GLOBALS['wp_filter']['muplugins_loaded'][10][] = ['function' => function () { $_SERVER['PHP_SELF'] = $_SERVER['REQUEST_URI'] = '/wp-admin/customize.php'; $GLOBALS['pagenow'] = 'customize.php'; }, 'accepted_args' => 0];
$GLOBALS['wp_filter']['wp_loaded'][0][] = ['function' => function () { foreach (['scripts' => wp_scripts(), 'styles' => wp_styles()] as $k => $d) foreach ($d->registered as $h => $r) $GLOBALS['wau_before'][$k][$h] = $r->extra; }, 'accepted_args' => 0];
$GLOBALS['wp_filter']['admin_init'][0][] = ['function' => function () { remove_action('customize_controls_print_footer_scripts', 'customize_themes_print_templates'); add_action('customize_controls_print_footer_scripts', 'customize_themes_print_templates'); }, 'accepted_args' => 0];`;
const CUSTOMIZE_ORDER = `// On a real request the manager and its parts (widgets, menus, selective refresh) are made at plugins_loaded, before
// the theme loads: their callbacks run before the theme's at the same priority, on every hook (Divi changes core's
// blogname setting in customize_register; its controls style is queued after core's).
$is_core = fn($cb) => is_array($cb['function']) && is_object($cb['function'][0]) && preg_match('/^WP_Customize_(Manager|Widgets|Nav_Menus|Selective_Refresh)$/', get_class($cb['function'][0]));
foreach ($GLOBALS['wp_filter'] as $hook => $h) foreach ($h->callbacks as $p => $cbs) {
	uasort($cbs, fn($a, $b) => (int) !$is_core($a) <=> (int) !$is_core($b));
	$GLOBALS['wp_filter'][$hook]->callbacks[$p] = $cbs;
}
`;
const CUSTOMIZE_PRE_OTHER = `$GLOBALS['wp_filter']['set_current_user'][10][] = ['function' => function () { $u = wp_get_current_user(); if ($u->ID) { $u->roles = ['administrator']; $u->allcaps = array_merge($u->allcaps, get_role('administrator')->capabilities); } }, 'accepted_args' => 0];
$GLOBALS['wp_filter']['user_has_cap'][10][] = ['function' => fn($c) => array_merge($c, get_role('administrator')->capabilities), 'accepted_args' => 1];
$GLOBALS['wp_filter']['nonce_life'][10][] = ['function' => fn() => 3 * DAY_IN_SECONDS, 'accepted_args' => 0];`;
const CUSTOMIZE_PHP = `
if (!empty($V['other'])) {
	add_filter('nonce_life', fn() => 3 * DAY_IN_SECONDS);
	$caps = get_role('administrator')->capabilities;
	add_filter('user_has_cap', fn($c) => array_merge($c, $caps));
}
global $pagenow, $hook_suffix, $wp_customize, $wp_scripts;
$pagenow = $hook_suffix = 'customize.php';
set_current_screen('customize');
require_once ABSPATH . WPINC . '/class-wp-customize-manager.php';
// The request is customize.php (CUSTOMIZE_PANE_PRE): _wp_customize_include() made the manager at plugins_loaded and
// its wp_loaded ran, as on a real request (Divi's admin_init code sees is_customize_preview()).
if (!($wp_customize instanceof WP_Customize_Manager)) { $wp_customize = new WP_Customize_Manager(['branching' => false]); ${CUSTOMIZE_ORDER}$wp_customize->wp_loaded(); }
// admin-filters.php hooks the themes templates after the manager's own (it loads later on a real request): before
// admin_init on customize.php (CUSTOMIZE_PANE_PRE), else here.
if (empty($GLOBALS['wau_before'])) { remove_action('customize_controls_print_footer_scripts', 'customize_themes_print_templates'); add_action('customize_controls_print_footer_scripts', 'customize_themes_print_templates'); }
$snap = function () {
	$o = [];
	foreach (['scripts' => wp_scripts(), 'styles' => wp_styles()] as $k => $d) foreach ($d->registered as $h => $r) $o[$k][$h] = $r->extra;
	return $o;
};
$before = $snap();
$registered = $wp_scripts->registered; $wp_scripts = new WP_Scripts(); $wp_scripts->registered = $registered;
add_action('customize_controls_print_scripts', fn() => print('<!--WAU:HEAD_SCRIPTS:' . implode(',', wp_scripts()->queue) . '-->'), 20);
add_action('customize_controls_print_footer_scripts', fn() => print('<!--WAU:FOOTER_SCRIPTS-->'));
add_action('customize_controls_print_styles', fn() => print('<!--WAU:STYLES:' . implode(',', wp_styles()->queue) . '-->'), 20);
// With widgets support, WP_Customize_Widgets::print_styles/print_scripts fire admin_print_styles/admin_print_scripts at 10:
// the queue prints there (and the markers at 20 then print nothing more).
// Their markers carry the queue at that moment: what is enqueued later prints at the next marker.
remove_action('admin_print_styles', 'print_admin_styles', 20); add_action('admin_print_styles', fn() => print('<!--WAU:STYLES:' . implode(',', wp_styles()->queue) . '-->'), 20);
remove_action('admin_print_scripts', 'print_head_scripts', 20); add_action('admin_print_scripts', fn() => print('<!--WAU:HEAD_SCRIPTS:' . implode(',', wp_scripts()->queue) . '-->'), 20);
remove_action('admin_print_footer_scripts', '_wp_footer_scripts'); add_action('admin_print_footer_scripts', fn() => print('<!--WAU:FOOTER_SCRIPTS:' . implode(',', wp_scripts()->queue) . '-->'));
// customize.php is a preview (is_customize_preview), so admin-filters.php leaves wp_resource_hints off admin_print_styles;
// the hints at customize_controls_print_styles are made per request (the CLI has no server name to leave out).
remove_action('admin_print_styles', 'wp_resource_hints', 1);
remove_action('customize_controls_print_styles', 'wp_resource_hints', 1); add_action('customize_controls_print_styles', fn() => print('<!--WAU:RESOURCE_HINTS-->'), 1);
do_action('customize_controls_init');
wp_enqueue_script('heartbeat'); wp_enqueue_script('customize-controls'); wp_enqueue_style('customize-controls');
do_action('customize_controls_enqueue_scripts');
remove_action('customize_controls_print_footer_scripts', 'wp_print_media_templates');
add_action('customize_controls_print_footer_scripts', fn() => print('<!--WAU:MEDIA_TEMPLATES-->'));
remove_action('customize_controls_print_footer_scripts', [$wp_customize, 'customize_pane_settings'], 1000);
remove_action('customize_controls_print_styles', 'wp_site_icon', 99);
add_action('customize_controls_print_styles', fn() => print('<!--WAU:SITE_ICON-->'), 99);
$out = ['theme' => get_stylesheet(), 'uuid' => $wp_customize->changeset_uuid()];
ob_start(); do_action('customize_controls_print_styles'); do_action('customize_controls_print_scripts'); do_action('customize_controls_head'); $out['head'] = ob_get_clean();
ob_start(); do_action('customize_controls_print_footer_scripts'); $out['footer'] = ob_get_clean();
// The whole registry: the tool keeps what differs from WordPress's own (script-loader.json).
$all = ['scripts' => (object) [], 'styles' => (object) []];
foreach (['scripts' => wp_scripts(), 'styles' => wp_styles()] as $k => $d) foreach ($d->registered as $h => $r) $all[$k]->$h = [$r->src, $r->deps, $r->ver, $r->args, (object) $r->extra];
$out['all'] = $all;
$out['queue'] = ['scripts' => wp_scripts()->queue, 'styles' => wp_styles()->queue];
$sections = []; $panels = [];
foreach ($wp_customize->sections() as $id => $s) if ($s->check_capabilities()) $sections[$id] = $s->json();
foreach ($wp_customize->panels() as $pid => $p) if ($p->check_capabilities()) { $panels[$pid] = $p->json(); foreach ($p->sections as $sid => $s) if ($s->check_capabilities()) $sections[$sid] = $s->json(); }
$out['panels'] = (object) $panels; $out['sections'] = (object) $sections;
$out['settings'] = []; foreach ($wp_customize->settings() as $s) if ($s->check_capabilities()) $out['settings'][] = [$s->id, $s->json(), get_class($s), $s->default, is_string($s->sanitize_callback) ? $s->sanitize_callback : ''];
$out['controls'] = []; foreach ($wp_customize->controls() as $c) if ($c->check_capabilities()) $out['controls'][] = [$c->id, $c->json()];
ob_start(); $wp_customize->customize_pane_settings(); $out['pane'] = ob_get_clean();
$out['nonces'] = ['save-customize_' . get_stylesheet() => wp_create_nonce('save-customize_' . get_stylesheet()), 'preview-customize_' . get_stylesheet() => wp_create_nonce('preview-customize_' . get_stylesheet()),
	'switch_themes' => wp_create_nonce('switch_themes'), 'customize_dismiss_autosave_or_lock' => wp_create_nonce('customize_dismiss_autosave_or_lock'),
	'customize_override_changeset_lock' => wp_create_nonce('customize_override_changeset_lock'), 'trash_customize_changeset' => wp_create_nonce('trash_customize_changeset'),
	'customize-menus' => wp_create_nonce('customize-menus'), 'heartbeat-nonce' => wp_create_nonce('heartbeat-nonce'), 'wp_rest' => wp_create_nonce('wp_rest'), 'updates' => wp_create_nonce('updates'),
	'media-form' => wp_create_nonce('media-form'), 'screen-options-nonce' => wp_create_nonce('screen-options-nonce'), 'media-send-to-editor' => wp_create_nonce('media-send-to-editor'), 'set-attachment-thumbnail' => wp_create_nonce('set-attachment-thumbnail'), 'install-themes' => wp_create_nonce('install-themes')];
foreach (['et_core_portability_import', 'et_core_portability_export', 'et_core_portability_cancel', 'et_core_portability_import_default_presets', 'et_admin_load_nonce', 'support_center', 'internal-linking'] as $a) $out['nonces'][$a] = wp_create_nonce($a); // Divi's
echo wp_json_encode($out);`;
// The front end as the Customizer previews it (customize_preview_init, on a page in the preview iframe): what it adds
// to the queue and the registered scripts, and the wp_head / wp_footer callbacks it adds, each with what it prints.
const CUSTOMIZE_PREVIEW_PHP = `
global $wp_customize, $wp_filter;
require_once ABSPATH . WPINC . '/class-wp-customize-manager.php';
$keys = fn($h) => array_merge([], ...array_map(fn($p) => array_map(fn($k) => "$p|$k", array_keys($wp_filter[$h]->callbacks[$p])), array_keys($wp_filter[$h]->callbacks ?? [])));
$before = ['wp_head' => $keys('wp_head'), 'wp_footer' => $keys('wp_footer')];
$queued = function () { ob_start(); do_action('wp_enqueue_scripts'); ob_end_clean(); return ['scripts' => wp_scripts()->queue, 'styles' => wp_styles()->queue]; };
$wp_customize = new WP_Customize_Manager(['changeset_uuid' => '11111111-2222-4333-8444-555555555555', 'messenger_channel' => 'preview-0', 'branching' => false]);
$wp_customize->start_previewing_theme();
show_admin_bar(false);
// Widgets hook their preview scripts at widgets_init when previewing (the _register_one of the media and text widgets):
// here widgets_init ran before the preview started. They come before what customize_preview_init hooks (at wp_loaded).
foreach ($GLOBALS['wp_widget_factory']->widgets as $w) if (method_exists($w, 'enqueue_preview_scripts')) add_action('wp_enqueue_scripts', [$w, 'enqueue_preview_scripts']);
${CUSTOMIZE_ORDER}$wp_customize->wp_loaded();
$out = ['queue' => $queued()];
foreach (['scripts' => wp_scripts(), 'styles' => wp_styles()] as $k => $d) foreach ($d->registered as $h => $r) $out[$k][$h] = [$r->src, $r->deps, $r->ver, $r->args, (object) $r->extra];
foreach (['wp_head', 'wp_footer'] as $h) {
	$out[$h] = [];
	foreach ($wp_filter[$h]->callbacks as $p => $cbs) foreach ($cbs as $k => $cb) {
		if (in_array("$p|$k", $before[$h], true)) continue;
		$name = is_array($cb['function']) ? (is_object($cb['function'][0]) ? get_class($cb['function'][0]) : $cb['function'][0]) . '::' . $cb['function'][1] : (is_string($cb['function']) ? $cb['function'] : 'closure');
		ob_start(); call_user_func($cb['function']); $out[$h][] = [$p, $name, ob_get_clean()];
	}
}
echo wp_json_encode($out);`;
function customize() {
	const site = REF_SITE;
	const manifest = JSON.parse(readFileSync(join(ROOT, 'src/wp-includes/themes.json'), 'utf8'));
	const out: Record<string, unknown> = {};
	mkdirSync(join(ROOT, 'tests/fixtures/customize'), { recursive: true });
	for (const slug of Object.keys(manifest.themes)) {
		// The pane's first load writes: a widget type whose option is empty gets its option converted (the preview of
		// widget_text[1] makes it an old-format value, WP_Widget::get_settings saves it in wp-admin). Our pane does the same
		// write (src/wp-admin/customize.ts); the dump is taken as every later load sees it.
		refPhpTheme(slug, `$V = [];` + CUSTOMIZE_PHP, 'admin', 'admin', CUSTOMIZE_PANE_PRE);
		const [a, b] = [['admin', '[]'], ['resetme', "['other' => true]"]].map(([user, v]) => {
			let text = refPhpTheme(slug, `$V = ${v};` + CUSTOMIZE_PHP, 'admin', user, CUSTOMIZE_PANE_PRE + (user === 'admin' ? '' : CUSTOMIZE_PRE_OTHER));
			const { nonces } = JSON.parse(text) as { nonces: Record<string, string> };
			for (const [action, nonce] of Object.entries(nonces)) text = text.replaceAll(nonce, `{{nonce:${action}}}`);
			// updates.js is localized when the scripts are registered: before the nonce_life filter above, for the other user.
			text = text.replace(/(_wpUpdatesSettings = \{\\"ajax_nonce\\":\\")[0-9a-f]{10}/, '$1{{nonce:updates}}');
			// The update counts as after a site reset (the reference's update check may have found one since).
			text = text.replace(/(_wpUpdatesItemCounts = )\{\\"totals[^;]*?\}\};/, '$1{\\"totals\\":{\\"counts\\":{\\"plugins\\":0,\\"themes\\":0,\\"wordpress\\":0,\\"translations\\":0,\\"total\\":0},\\"title\\":\\"\\"}};');
			const o = JSON.parse(text.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}')) as Record<string, unknown>;
			delete o.nonces;
			// The registry as the difference from WordPress's own: new handles whole, other handles' changed extras.
			const core = JSON.parse(readFileSync(join(ROOT, 'src/wp-includes/script-loader.json'), 'utf8')) as Record<'scripts' | 'styles', Record<string, [unknown, unknown, unknown, unknown, Record<string, unknown>]>>;
			const all = o.all as Record<'scripts' | 'styles', Record<string, [unknown, unknown, unknown, unknown, Record<string, unknown>]>>;
			const registered: Record<string, Record<string, unknown>> = { scripts: {}, styles: {} }, extra: Record<string, Record<string, Record<string, unknown>>> = { scripts: {}, styles: {} };
			for (const k of ['scripts', 'styles'] as const) for (const [h, [src, deps, ver, args, ex]] of Object.entries(all[k])) {
				const known = core[k][h];
				if (!known) registered[k][h] = [src, deps, ver, args, {}];
				for (const [f, v] of Object.entries(ex)) {
					if (known?.[4]?.dynamic && (known[4].dynamic as string[]).includes(f)) continue; // made per request
					if (JSON.stringify(known?.[4]?.[f]) !== JSON.stringify(v)) (extra[k][h] ??= {})[f] = v;
				}
			}
			o.registered = registered; o.extra = extra; delete o.all;
			// What changes with every run: the time, and the settings' values (made from the site's options).
			o.pane = String(o.pane).replaceAll(String(o.uuid), '{{uuid}}').replace(/"(initialServerDate|publishDate)":"[^"]+"/g, '"$1":"{{now}}"').replace(/"initialServerTimestamp":\d+/, '"initialServerTimestamp":{{timestamp}}');
			return o;
		});
		const diffs: string[] = [];
		const walk = (x: unknown, y: unknown, p: string) => {
			if (x && y && typeof x === 'object' && typeof y === 'object') { for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k], `${p}/${k}`); }
			else if (JSON.stringify(x) !== JSON.stringify(y)) diffs.push(p);
		};
		walk({ ...a, pane: 0, uuid: 0, settings: 0, controls: 0 }, { ...b, pane: 0, uuid: 0, settings: 0, controls: 0 }, '');
		if (diffs.length) {
			const show = (o: Record<string, any>, p: string) => p.split('/').slice(1).reduce((v, k) => v?.[k], o);
			const pd = (x: unknown, y: unknown) => { const [s1, s2] = [String(typeof x === 'string' ? x : JSON.stringify(x)), String(typeof y === 'string' ? y : JSON.stringify(y))]; let i = 0; while (s1[i] === s2[i]) i++; return `${s1.slice(Math.max(0, i - 120), i + 80)}\n   vs ${s2.slice(Math.max(0, i - 120), i + 80)}`; };
			for (const d of diffs) console.log(d, '\n  ', pd(show(a, d), show(b, d)));
			throw new Error(`${slug}: per-user values in the customize dump: ${diffs.join(', ')}`);
		}
		writeFileSync(join(ROOT, `tests/fixtures/customize/${slug}.html`), String(a.pane));
		// The preview: the registry as the difference from script-loader.json, like the front end's.
		const pv = JSON.parse(refPhpTheme(slug, CUSTOMIZE_PREVIEW_PHP, 'cli', 'admin', CUSTOMIZE_PRE).replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}')) as Record<string, any>;
		const loader = JSON.parse(readFileSync(join(ROOT, 'src/wp-includes/script-loader.json'), 'utf8')) as Record<'scripts' | 'styles', Record<string, unknown>>;
		const front = JSON.parse(readFileSync(join(ROOT, 'src/wp-includes/front-end.json'), 'utf8')) as Record<string, any>;
		for (const k of ['scripts', 'styles'] as const) {
			const known = { ...loader[k], ...(front.registered?.[k] ?? {}) };
			const changed = Object.entries(pv[k] as Record<string, unknown>).filter(([h, r]) => !(h in known) || JSON.stringify(r) !== JSON.stringify(known[h]));
			pv[k] = Object.fromEntries(changed.filter(([h]) => !(h in known) && !h.endsWith('-editor')));
		}
		a.preview = pv;
		delete a.pane; delete a.uuid;
		// The controls' markup with holes where the setting's value goes (customize.ts fills them): a text input's value,
		// a radio's checked choice, the pages dropdown.
		for (const [, c] of a.controls as [string, Record<string, any>][]) {
			if (c.type === 'text') c.content = String(c.content).replace(/(\n\t+value=")[^"]*(")/, '$1{{value}}$2');
			if (c.type === 'radio') c.content = String(c.content).replace(/value="([^"]*)"([\s\S]*?)(\t{7})(?: checked='checked')?(\t{7}\/>)/g, 'value="$1"$2$3{{checked:$1}}$4');
			if (c.type === 'dropdown-pages') c.content = String(c.content).replace(/<select[\s\S]*?<\/select>\n/, '{{dropdown}}');
			// Divi's controls (refined against the dump): input values, selected options, font styles, the checkbox.
			if (c.type === 'range' || c.type === 'icon_picker') c.content = String(c.content).replace(/ value="[^"]*"/g, ' value="{{value}}"');
			if (c.type === 'select') c.content = String(c.content).replace(/(<option value="([^"]*)")(?: selected='selected')?/g, '$1{{selected:$2}}');
			if (c.type === 'checkbox') c.content = String(c.content).replace(/ value="[^"]*"/, ' value="{{value}}"').replace(/ checked='checked'/, '').replace(/(data-customize-setting-link="[^"]*")/, '$1{{checked_truthy}}');
			if (c.type === 'font_style') {
				c.content = String(c.content).replace(/(et_font_value_([\w-]+))(?: et_font_style_checked)?"/g, '$1{{style_class:$2}}"')
					.replace(/(class="et_font_style_checkbox" value="([^"]*)")(\s*)(?:checked='checked')?/g, '$1$3{{checked:$2}}')
					.replace(/(class="et_font_styles"[^>]*? value=")[^"]*"/, '$1{{value}}"');
			}
		}
		// The values come from the site, except a filter setting's and (until the widgets panel is ported, 10e4) the widgets'.
		for (const s of a.settings as [string, Record<string, unknown>, string][]) if (s[2] !== 'WP_Customize_Filter_Setting' && !/^(widget_|sidebars_widgets\[)/.test(s[0])) delete s[1].value;
		out[slug] = a;
		console.log(`${slug}: ${Object.keys(a.panels as object).length} panels, ${Object.keys(a.sections as object).length} sections, ${(a.controls as unknown[]).length} controls, ${(a.settings as unknown[]).length} settings`);
	}
	writeFileSync(join(ROOT, 'src/wp-admin/customize.json'), JSON.stringify({ version: readLock().wordpress, themes: out }) + '\n');
}

// Divi's Theme Options page (admin.php?page=et_divi_options, ePanel) -> src/wp-content/themes/Divi/epanel/epanel.json:
// - `options`: options_divi.php's $options after et_epanel_layout_data (the builder's tab is added there), the list
//   et_build_epanel() walks. What depends on the site's content is a marker the port fills in: the pages and categories
//   of the two "exclude from the navigation bar" lists (%pages%, %categories%) and the Instagram icon's default
//   (%fresh_install%: et_divi_is_fresh_install()). Each description also comes as wp_kses() leaves it (desc_kses), an
//   `options` callable as what it returns (options_callable keeps its name), every `options` as [key, value] pairs (JSON
//   objects would reorder numeric keys), and an object's method as "Class::method".
// - `tabs` (et_epanel_tab_names, as [slug, name] pairs) and `main_tabs` (epanel_page_maintabs).
// - `code_snippets`: what et_code_snippets_admin_enqueue_scripts registers and queues (the Code Snippets app, before the Theme
//   Options Library's step, as admin_enqueue_scripts runs them); `common_data`: et_common_global_js_vars()'s head script.
// - What the page's Divi bundles register, queue and change, step by step as the page runs them: the Theme Options
//   Library app (admin_enqueue_scripts), the code editor (wp_enqueue_code_editor + jshint + htmlhint) and the Divi
//   Library + Cloud app (et_builder_load_library, ET_Cloud_App::load_js), both in et_epanel_admin_js; what the callbacks
//   these steps add to admin_footer print (library_footer); and, to show what is left to port, the hooks each step adds
//   callbacks to (hooks_added), and the page's admin_enqueue_scripts callbacks in the order they run (after its load-
//   hook), for the port's hook order to be checked against. The rest of the page (et_build_epanel, et_epanel_admin_js's own scripts, the media
//   uploader, the portability dialogs) is ported.
// Nonces: wp_create_nonce is defined before WordPress loads (pluggable.php then keeps it): each action gets a fixed token,
// written as {{nonce:<action>}}; the reference URL as {{siteurl}}. Run as admin, with Divi as the theme for that run.
// (wp-cli sets its own PHP_SELF as it loads WordPress: admin.php is put back before plugins_loaded, as for customize. wp-cli's
// admin context loads wp-admin/admin.php, which would render the page and exit if `page` were set before it reads it: `page` is
// set in the first admin_init callback, after admin.php has read it and before Divi's admin_init callbacks look at it.)
const EPANEL_PRE = `$GLOBALS['wp_filter']['admin_init'][PHP_INT_MIN][] = ['function' => function () { $_GET['page'] = 'et_divi_options'; }, 'accepted_args' => 0];
function wp_create_nonce($action = -1) { $n = substr(md5('waupress|' . $action), 0, 10); $GLOBALS['wau_nonces'][$n] = (string) $action; return $n; }
$GLOBALS['wp_filter']['muplugins_loaded'][10][] = ['function' => function () { $_SERVER['PHP_SELF'] = '/wp-admin/admin.php'; $_SERVER['REQUEST_URI'] = '/wp-admin/admin.php?page=et_divi_options'; $GLOBALS['pagenow'] = 'admin.php'; }, 'accepted_args' => 0];`;
const EPANEL_PHP = `
global $menu, $submenu, $_wp_submenu_nopriv, $_wp_menu_nopriv, $plugin_page, $hook_suffix, $pagenow, $options, $epanelMainTabs;
if ($pagenow !== 'admin.php') { fwrite(STDERR, "pagenow is $pagenow, not admin.php\\n"); exit(1); }
$menu = $submenu = $_wp_submenu_nopriv = $_wp_menu_nopriv = [];
do_action('admin_menu', '');
$plugin_page = 'et_divi_options';
$hook_suffix = get_plugin_page_hook($plugin_page, 'admin.php');
set_current_screen($hook_suffix);
$out = ['hook' => $hook_suffix];

// The list et_build_epanel() walks, and its tabs (the same code as there).
et_load_core_options();
$layout = apply_filters('et_epanel_layout_data', $options);
$main_tabs = apply_filters('epanel_page_maintabs', $epanelMainTabs);
$names = ['ad' => _x('Ads', 'site ads placement areas', 'Divi'), 'colorization' => _x('Colorization', 'site color scheme', 'Divi'),
	'general' => _x('General', 'general options', 'Divi'), 'integration' => _x('Integration', 'integrate third-party code', 'Divi'),
	'layout' => _x('Layout', 'page/post', 'Divi'), 'navigation' => _x('Navigation', 'navigation menu', 'Divi'),
	'seo' => _x('SEO', 'search engine optimization', 'Divi'), 'support' => _x('Support', 'documentation links', 'Divi'), 'updates' => _x('Updates', 'theme updates', 'Divi')];
$tabs = [];
foreach ($main_tabs as $slug) if (isset($names[$slug])) $tabs[$slug] = $names[$slug];
$tabs = apply_filters('et_epanel_tab_names', $tabs);
$out['tabs'] = array_map(fn($k, $v) => [$k, $v], array_keys($tabs), array_values($tabs));
$out['main_tabs'] = array_values($main_tabs);
$out['options'] = [];
foreach ($layout as $o) {
	if (!is_array($o)) { $out['options'][] = $o; continue; }
	if (isset($o['desc']) && is_string($o['desc'])) $o['desc_kses'] = wp_kses($o['desc'], ['a' => ['href' => [], 'title' => [], 'target' => []]]);
	if (isset($o['function_name']) && is_array($o['function_name'])) $o['function_name'] = (is_object($o['function_name'][0]) ? get_class($o['function_name'][0]) : $o['function_name'][0]) . '::' . $o['function_name'][1];
	if (isset($o['options']) && is_string($o['options']) && is_callable($o['options'])) { $o['options_callable'] = $o['options']; $o['options'] = call_user_func($o['options']); }
	if (($o['type'] ?? '') === 'checkboxes' && in_array($o['usefor'] ?? '', ['pages', 'categories'], true)) $o['options'] = '%' . $o['usefor'] . '%';
	if (($o['id'] ?? '') === 'divi_show_instagram_icon') $o['std'] = '%fresh_install%';
	if (isset($o['options']) && is_array($o['options'])) $o['options'] = array_map(fn($k, $v) => [$k, $v], array_keys($o['options']), array_values($o['options']));
	$out['options'][] = $o;
}

// The page's Divi bundles, step by step.
$cbname = fn($cb) => is_string($cb['function']) ? $cb['function'] : (is_array($cb['function']) ? (is_object($cb['function'][0]) ? get_class($cb['function'][0]) : $cb['function'][0]) . '::' . $cb['function'][1] : 'closure');
do_action("load-{$hook_suffix}");
$out['admin_enqueue_scripts'] = [];
foreach ($GLOBALS['wp_filter']['admin_enqueue_scripts']->callbacks as $p => $cbs) foreach ($cbs as $cb) $out['admin_enqueue_scripts'][] = "$p " . $cbname($cb);
$snap = function () {
	$o = [];
	foreach (['scripts' => wp_scripts(), 'styles' => wp_styles()] as $k => $d) foreach ($d->registered as $h => $r) $o[$k][$h] = [$r->src, $r->deps, $r->ver, $r->args, $r->extra];
	return $o;
};
$queue = fn() => ['scripts' => wp_scripts()->queue, 'styles' => wp_styles()->queue];
$callbacks = function () { $o = []; foreach ($GLOBALS['wp_filter'] as $hook => $h) foreach ($h->callbacks as $p => $cbs) foreach ($cbs as $id => $cb) $o["$hook|$p|$id"] = [$hook, $p, $cb]; return $o; };
$step = function (callable $fn) use ($snap, $queue, $callbacks, $cbname) {
	$before = $snap(); $q0 = $queue(); $c0 = $callbacks();
	$fn();
	$extra = []; $registered = ['scripts' => (object) [], 'styles' => (object) []];
	foreach ($snap() as $k => $hs) foreach ($hs as $h => [$src, $deps, $ver, $args, $e]) {
		$was = $before[$k][$h] ?? null;
		if (!$was) { $registered[$k]->$h = [$src, $deps, $ver, $args, (object) []]; $was = [null, null, null, null, []]; }
		// Registered again with another file (et_fb_enqueue_react swaps WordPress's React for Divi's): the whole new entry.
		elseif ([$src, $deps, $ver, $args] !== array_slice($was, 0, 4)) { $registered[$k]->$h = [$src, $deps, $ver, $args, (object) $e]; continue; }
		foreach ($e as $f => $v) if (($was[4][$f] ?? null) !== $v) $extra[$k][$h][$f] = $v;
	}
	$q = $queue();
	$added = array_diff_key($callbacks(), $c0);
	$hooks = [];
	foreach ($added as [$hook, $p, $cb]) $hooks[$hook][] = "$p " . $cbname($cb);
	return [['registered' => $registered, 'extra' => (object) $extra, 'queue' => ['scripts' => array_values(array_diff($q['scripts'], $q0['scripts'])), 'styles' => array_values(array_diff($q['styles'], $q0['styles']))]], (object) $hooks, $added];
};
[$out['code_snippets'], $out['hooks_added']['code_snippets']] = $step(fn() => et_code_snippets_admin_enqueue_scripts($hook_suffix));
[$out['options_library'], $out['hooks_added']['options_library']] = $step(fn() => et_theme_options_library_admin_enqueue_scripts($hook_suffix));
[$out['code_editor']] = $step(function () { wp_enqueue_code_editor(['type' => 'text/css']); wp_enqueue_script('jshint'); wp_enqueue_script('htmlhint'); });
[$out['library'], $out['hooks_added']['library'], $added] = $step(function () { et_builder_load_library(); ET_Cloud_App::load_js(); });
$footer = [];
foreach ($added as [$hook, $p, $cb]) if ($hook === 'admin_footer') $footer[] = [$p, $cb];
usort($footer, fn($a, $b) => $a[0] <=> $b[0]);
ob_start(); foreach ($footer as [, $cb]) call_user_func($cb['function'], ''); $out['library_footer'] = ob_get_clean();
// et_common_global_js_vars() on admin_head: the head script as printed (its languages are the install's cached translations list).
// (Its languages come from wp_get_available_translations(), which caches wordpress.org's list in a site transient: removed
// again if this run made it, so the dump leaves the reference as it found it.)
$had_translations = get_site_transient('available_translations') !== false;
ob_start(); et_common_global_js_vars(); $out['common_data'] = ob_get_clean();
if (!$had_translations) delete_site_transient('available_translations');
$out['nonces'] = $GLOBALS['wau_nonces'] ?? [];
echo wp_json_encode($out);`;
function epanel() {
	const site = REF_SITE;
	let text = refPhpTheme('Divi', EPANEL_PHP, 'admin', 'admin', EPANEL_PRE);
	const { nonces } = JSON.parse(text) as { nonces: Record<string, string> };
	for (const [token, action] of Object.entries(nonces)) text = text.replaceAll(token, `{{nonce:${action}}}`);
	const o = JSON.parse(text.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}')) as Record<string, unknown>;
	delete o.nonces;
	// et_common_data is JSON inside a string: its URLs keep wp_json_encode's escaped slashes.
	o.common_data = (o.common_data as string).replaceAll(site.replaceAll('/', '\\/'), '{{siteurl_json}}');
	if (o.hook !== 'toplevel_page_et_divi_options') throw new Error(`the Theme Options page hook is ${String(o.hook)}`);
	writeFileSync(join(ROOT, 'src/wp-content/themes/Divi/epanel/epanel.json'), JSON.stringify({ version: '4.27.6', ...o }) + '\n');
	console.log(`epanel.json: ${(o.options as unknown[]).length} options, ${(o.tabs as unknown[]).length} tabs; hooks the bundles add: ${JSON.stringify(o.hooks_added)}`);
}

// Divi's Role Editor page (admin.php?page=et_divi_role_editor) -> src/wp-content/themes/Divi/includes/builder/role-editor.json:
// - `role_options`: et_pb_all_role_options() as the page makes it, the list et_pb_display_role_editor() walks for each role:
//   [section id, {section_title, applicability?, options: [[capability, {name, applicability?, capabilities?}], …]}] pairs
//   (JSON objects would reorder numeric keys). It names every builder module (ET_Builder_Element::get_modules_array()), the
//   settings tabs and types (get_tabs(), get_options_categories()), what the Support Center and the Dashboard add
//   (add_et_builder_role_options), the theme-only options and one option per registered portability. Each role list that
//   et_core_get_roles_by_capabilities() makes is a marker, "%roles:<capability>,…%" (a filter on that function's own hook),
//   which the port works out from the site's roles. Made with no saved role settings (pre_option_et_pb_role_settings: []), so
//   the portabilities registered only for a user allowed the Divi Library or the Theme Builder are there; the port leaves
//   them out for a user who is not.
// - To check the port against: the page's admin_enqueue_scripts callbacks in the order they run (after its load- hook), the
//   registered portabilities ([context, view, name]) and the scripts and styles queued once admin_enqueue_scripts has run.
// Run as admin, with Divi as the theme for that run; `page` set as for epanel (wp-cli's admin context loads wp-admin/admin.php).
const ROLE_EDITOR_PRE = `$GLOBALS['wp_filter']['admin_init'][PHP_INT_MIN][] = ['function' => function () { $_GET['page'] = 'et_divi_role_editor'; }, 'accepted_args' => 0];
$GLOBALS['wp_filter']['muplugins_loaded'][10][] = ['function' => function () { $_SERVER['PHP_SELF'] = '/wp-admin/admin.php'; $_SERVER['REQUEST_URI'] = '/wp-admin/admin.php?page=et_divi_role_editor'; $GLOBALS['pagenow'] = 'admin.php'; }, 'accepted_args' => 0];
$GLOBALS['wp_filter']['et_core_get_roles_by_capabilities'][PHP_INT_MAX][] = ['function' => fn($roles, $caps) => ['%roles:' . implode(',', (array) $caps) . '%'], 'accepted_args' => 2];
$GLOBALS['wp_filter']['pre_option_et_pb_role_settings'][10][] = ['function' => fn() => [], 'accepted_args' => 0];`;
const ROLE_EDITOR_PHP = `
global $menu, $submenu, $_wp_submenu_nopriv, $_wp_menu_nopriv, $plugin_page, $hook_suffix, $pagenow;
if ($pagenow !== 'admin.php') { fwrite(STDERR, "pagenow is $pagenow, not admin.php\\n"); exit(1); }
$menu = $submenu = $_wp_submenu_nopriv = $_wp_menu_nopriv = [];
do_action('admin_menu', '');
$plugin_page = 'et_divi_role_editor';
$hook_suffix = get_plugin_page_hook($plugin_page, 'admin.php');
set_current_screen($hook_suffix);
$out = ['hook' => $hook_suffix];
$cbname = fn($cb) => is_string($cb['function']) ? $cb['function'] : (is_array($cb['function']) ? (is_object($cb['function'][0]) ? get_class($cb['function'][0]) : $cb['function'][0]) . '::' . $cb['function'][1] : 'closure');
do_action("load-{$hook_suffix}");
$out['admin_enqueue_scripts'] = [];
foreach ($GLOBALS['wp_filter']['admin_enqueue_scripts']->callbacks as $p => $cbs) foreach ($cbs as $cb) $out['admin_enqueue_scripts'][] = "$p " . $cbname($cb);

// The list, as [key, value] pairs.
$out['role_options'] = [];
foreach (et_pb_all_role_options() as $id => $section) {
	$options = [];
	foreach ((array) ($section['options'] ?? []) as $capability => $details) $options[] = [(string) $capability, $details];
	$section['options'] = $options;
	$out['role_options'][] = [(string) $id, $section];
}
$out['portabilities'] = [];
foreach ((array) et_core_cache_get_group('et_core_portability') as $context => $p) $out['portabilities'][] = [(string) $context, (bool) $p->view, $p->name];

// What the page queues (to check the port's order against).
try {
	do_action('admin_enqueue_scripts', $hook_suffix);
	$out['queue'] = ['scripts' => array_values(wp_scripts()->queue), 'styles' => array_values(wp_styles()->queue)];
} catch (Throwable $e) { $out['queue'] = ['error' => $e->getMessage()]; }
echo wp_json_encode($out);`;
function role_editor() {
	const site = REF_SITE;
	const text = refPhpTheme('Divi', ROLE_EDITOR_PHP, 'admin', 'admin', ROLE_EDITOR_PRE);
	const o = JSON.parse(text.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}')) as Record<string, unknown>;
	if (o.hook !== 'divi_page_et_divi_role_editor') throw new Error(`the Role Editor page hook is ${String(o.hook)}`);
	const sections = o.role_options as [string, { options: unknown[] }][];
	writeFileSync(join(ROOT, 'src/wp-content/themes/Divi/includes/builder/role-editor.json'), JSON.stringify({ version: '4.27.6', ...o }) + '\n');
	console.log(`role-editor.json: ${sections.map(([id, s]) => `${id} ${s.options.length}`).join(', ')}; portabilities ${JSON.stringify(o.portabilities)}`);
}

// The Divi Library list (edit.php?post_type=et_pb_layout) -> src/wp-content/themes/Divi/includes/builder/feature/library.json:
// - `code_snippets`: what et_code_snippets_admin_enqueue_scripts registers, queues and changes on this screen (the Divi Cloud app,
//   ET_Cloud_App::load_js, then the Code Snippets app), as the epanel dump records its steps, and the hooks that step adds
//   callbacks to (hooks_added), with what the admin_footer ones print (footer).
// - `i18n`: ET_Builder_Library's translations (the names its et_builder_library_* ajax answers look up: layouts, categories, packs).
// - To check the port's hook order against: the screen's admin_enqueue_scripts, admin_footer and all_admin_notices callbacks in
//   the order they run (after admin_init, which registers the portabilities, and the load-edit.php hook).
// The rest of the screen (the list table, Divi's columns, filters, views and export links, the Library's own assets and modal,
// the portability dialogs, et_common_data: the same as on Theme Options) is ported.
// Run as admin, with Divi as the theme. wp-cli's admin context loads wp-admin/admin.php, which fires admin_init and the
// load-edit.php hook for this screen: post_type is set before WordPress loads (Divi decides at load whether the builder framework
// and its Library load), PHP_SELF / pagenow as for the epanel dump. Nonces as there. (admin_init runs the Library's one-time
// update_old_layouts, as a first visit to the screen does.)
const LIBRARY_PRE = `$_GET['post_type'] = $_REQUEST['post_type'] = 'et_pb_layout';
function wp_create_nonce($action = -1) { $n = substr(md5('waupress|' . $action), 0, 10); $GLOBALS['wau_nonces'][$n] = (string) $action; return $n; }
$GLOBALS['wp_filter']['muplugins_loaded'][10][] = ['function' => function () { $_SERVER['PHP_SELF'] = '/wp-admin/edit.php'; $_SERVER['REQUEST_URI'] = '/wp-admin/edit.php?post_type=et_pb_layout'; $GLOBALS['pagenow'] = 'edit.php'; }, 'accepted_args' => 0];`;
const LIBRARY_PHP = `
global $hook_suffix, $pagenow, $typenow;
$screen = get_current_screen();
if ($pagenow !== 'edit.php' || !$screen || $screen->id !== 'edit-et_pb_layout') { fwrite(STDERR, "pagenow is $pagenow, screen " . ($screen ? $screen->id : 'none') . "\\n"); exit(1); }
$hook_suffix = 'edit.php';
$out = ['screen' => $screen->id];
$cbname = fn($cb) => is_string($cb['function']) ? $cb['function'] : (is_array($cb['function']) ? (is_object($cb['function'][0]) ? get_class($cb['function'][0]) : $cb['function'][0]) . '::' . $cb['function'][1] : 'closure');
$list = function ($hook) use ($cbname) { $o = []; if (isset($GLOBALS['wp_filter'][$hook])) foreach ($GLOBALS['wp_filter'][$hook]->callbacks as $p => $cbs) foreach ($cbs as $cb) $o[] = "$p " . $cbname($cb); return $o; };
$out['admin_enqueue_scripts'] = $list('admin_enqueue_scripts');
$snap = function () {
	$o = [];
	foreach (['scripts' => wp_scripts(), 'styles' => wp_styles()] as $k => $d) foreach ($d->registered as $h => $r) $o[$k][$h] = [$r->src, $r->deps, $r->ver, $r->args, $r->extra];
	return $o;
};
$queue = fn() => ['scripts' => wp_scripts()->queue, 'styles' => wp_styles()->queue];
$callbacks = function () { $o = []; foreach ($GLOBALS['wp_filter'] as $hook => $h) foreach ($h->callbacks as $p => $cbs) foreach ($cbs as $id => $cb) $o["$hook|$p|$id"] = [$hook, $p, $cb]; return $o; };
$before = $snap(); $q0 = $queue(); $c0 = $callbacks();
et_code_snippets_admin_enqueue_scripts($hook_suffix);
$extra = []; $registered = ['scripts' => (object) [], 'styles' => (object) []];
foreach ($snap() as $k => $hs) foreach ($hs as $h => [$src, $deps, $ver, $args, $e]) {
	$was = $before[$k][$h] ?? null;
	if (!$was) { $registered[$k]->$h = [$src, $deps, $ver, $args, (object) []]; $was = [null, null, null, null, []]; }
	elseif ([$src, $deps, $ver, $args] !== array_slice($was, 0, 4)) { $registered[$k]->$h = [$src, $deps, $ver, $args, (object) $e]; continue; }
	foreach ($e as $f => $v) if (($was[4][$f] ?? null) !== $v) $extra[$k][$h][$f] = $v;
}
$q = $queue();
$out['code_snippets'] = ['registered' => $registered, 'extra' => (object) $extra, 'queue' => ['scripts' => array_values(array_diff($q['scripts'], $q0['scripts'])), 'styles' => array_values(array_diff($q['styles'], $q0['styles']))]];
$hooks = []; $footer = [];
foreach (array_diff_key($callbacks(), $c0) as [$hook, $p, $cb]) { $hooks[$hook][] = "$p " . $cbname($cb); if ($hook === 'admin_footer') $footer[] = [$p, $cb]; }
$out['hooks_added'] = (object) $hooks;
usort($footer, fn($a, $b) => $a[0] <=> $b[0]);
ob_start(); foreach ($footer as [, $cb]) call_user_func($cb['function'], ''); $out['footer'] = ob_get_clean();
$out['admin_footer'] = $list('admin_footer');
// The Library's translations (ET_Builder_Library::$_i18n, cloud/i18n/library.php): what its ajax answers look names up in.
$i18n = new ReflectionProperty('ET_Builder_Library', '_i18n'); $i18n->setAccessible(true); $out['i18n'] = $i18n->getValue();
$out['all_admin_notices'] = $list('all_admin_notices');
$out['nonces'] = $GLOBALS['wau_nonces'] ?? [];
echo wp_json_encode($out);`;
function divi_library() {
	const site = REF_SITE; // (a test lane's reference: tools/lane*.env)
	let text = refPhpTheme('Divi', LIBRARY_PHP, 'admin', 'admin', LIBRARY_PRE);
	const { nonces } = JSON.parse(text) as { nonces: Record<string, string> };
	for (const [token, action] of Object.entries(nonces)) text = text.replaceAll(token, `{{nonce:${action}}}`);
	const o = JSON.parse(text.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}')) as Record<string, unknown>;
	delete o.nonces;
	if (o.footer) throw new Error(`the Code Snippets step prints in admin_footer, not ported yet: ${String(o.footer).slice(0, 200)}`);
	writeFileSync(join(ROOT, 'src/wp-content/themes/Divi/includes/builder/feature/library.json'), JSON.stringify({ version: '4.27.6', ...o }) + '\n');
	console.log(`library.json: hooks the Code Snippets step adds: ${JSON.stringify(o.hooks_added)}`);
}

// Divi's Theme Builder page (admin.php?page=et_theme_builder) ->
// src/wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.json:
// - The page's admin_enqueue_scripts callbacks are run one by one, in order, as do_action runs them (so each starts from
//   the state the page has by then), and two of them are recorded as steps (what they register, change and queue, as for
//   epanel): `code_snippets` (et_code_snippets_admin_enqueue_scripts: the Code Snippets app) and `bundle`
//   (et_theme_builder_enqueue_scripts: the theme-builder.js app, its data blob et_theme_builder_bundle, the builder's main
//   assets, React 16, the Divi Library, Cloud and AI apps). Its first lines (Open Sans, the bundle's stylesheet,
//   et_builder_enqueue_assets_head: wp_enqueue_media and the builder's media library script) are run first as their own
//   step, `pre`, which the port does itself (the media settings are per request); the bundle's own calls of them change
//   nothing then. `footer`: what the callbacks the bundle adds to admin_footer print.
// - In the data blob the per-request values are markers the port fills in: "%templates%" (live and draft templates,
//   hasDraft), "%preloaded%" (the conditions' child options), "%capabilities%" (the user's role settings), "%etAccount%".
//   The dump checks it is made on a site with no layout categories or tags and no domain token (the port throws there).
// - `setting_ids`: every template setting id (et_theme_builder_get_flat_template_settings_options), so the port knows a
//   condition with child options (it throws there); `common_data`: et_common_global_js_vars() on this page.
// - To check the port against: the page's admin_enqueue_scripts callbacks, the registered portabilities, the final queue.
// Nonces and the site URL as for epanel. Run as admin with Divi as the theme for that run, with no saved role settings.
const THEME_BUILDER_PRE = `$GLOBALS['wp_filter']['admin_init'][PHP_INT_MIN][] = ['function' => function () { $_GET['page'] = 'et_theme_builder'; }, 'accepted_args' => 0];
function wp_create_nonce($action = -1) { $n = substr(md5('waupress|' . $action), 0, 10); $GLOBALS['wau_nonces'][$n] = (string) $action; return $n; }
$GLOBALS['wp_filter']['muplugins_loaded'][10][] = ['function' => function () { $_SERVER['PHP_SELF'] = '/wp-admin/admin.php'; $_SERVER['REQUEST_URI'] = '/wp-admin/admin.php?page=et_theme_builder'; $GLOBALS['pagenow'] = 'admin.php'; }, 'accepted_args' => 0];
$GLOBALS['wp_filter']['pre_option_et_pb_role_settings'][10][] = ['function' => fn() => [], 'accepted_args' => 0];`;
const THEME_BUILDER_PHP = `
global $menu, $submenu, $_wp_submenu_nopriv, $_wp_menu_nopriv, $plugin_page, $hook_suffix, $pagenow;
if ($pagenow !== 'admin.php') { fwrite(STDERR, "pagenow is $pagenow, not admin.php\\n"); exit(1); }
$menu = $submenu = $_wp_submenu_nopriv = $_wp_menu_nopriv = [];
do_action('admin_menu', '');
$plugin_page = 'et_theme_builder';
$hook_suffix = get_plugin_page_hook($plugin_page, 'admin.php');
set_current_screen($hook_suffix);
$out = ['hook' => $hook_suffix, 'errors' => []];
if (et_theme_builder_get_terms('layout_category') || et_theme_builder_get_terms('layout_tag') || '' !== get_option('et_server_domain_token', '')) { fwrite(STDERR, "the reference has layout categories, tags or a domain token\\n"); exit(1); }
$out['setting_ids'] = array_map('strval', array_keys(et_theme_builder_get_flat_template_settings_options()));
$cbname = fn($cb) => is_string($cb['function']) ? $cb['function'] : (is_array($cb['function']) ? (is_object($cb['function'][0]) ? get_class($cb['function'][0]) : $cb['function'][0]) . '::' . $cb['function'][1] : 'closure');
do_action("load-{$hook_suffix}");
$out['portabilities'] = [];
foreach ((array) et_core_cache_get_group('et_core_portability') as $context => $p) $out['portabilities'][] = [(string) $context, (bool) $p->view, $p->name];
$snap = function () {
	$o = [];
	foreach (['scripts' => wp_scripts(), 'styles' => wp_styles()] as $k => $d) foreach ($d->registered as $h => $r) $o[$k][$h] = [$r->src, $r->deps, $r->ver, $r->args, $r->extra];
	return $o;
};
$queue = fn() => ['scripts' => wp_scripts()->queue, 'styles' => wp_styles()->queue];
$callbacks = function () { $o = []; foreach ($GLOBALS['wp_filter'] as $hook => $h) foreach ($h->callbacks as $p => $cbs) foreach ($cbs as $id => $cb) $o["$hook|$p|$id"] = [$hook, $p, $cb]; return $o; };
$step = function (callable $fn) use ($snap, $queue, $callbacks, $cbname) {
	$before = $snap(); $q0 = $queue(); $c0 = $callbacks();
	$fn();
	$extra = []; $registered = ['scripts' => (object) [], 'styles' => (object) []];
	foreach ($snap() as $k => $hs) foreach ($hs as $h => [$src, $deps, $ver, $args, $e]) {
		$was = $before[$k][$h] ?? null;
		if (!$was) { $registered[$k]->$h = [$src, $deps, $ver, $args, (object) []]; $was = [null, null, null, null, []]; }
		elseif ([$src, $deps, $ver, $args] !== array_slice($was, 0, 4)) { $registered[$k]->$h = [$src, $deps, $ver, $args, (object) $e]; continue; }
		foreach ($e as $f => $v) if (($was[4][$f] ?? null) !== $v) $extra[$k][$h][$f] = $v;
	}
	$q = $queue();
	$added = array_diff_key($callbacks(), $c0);
	$hooks = [];
	foreach ($added as [$hook, $p, $cb]) $hooks[$hook][] = "$p " . $cbname($cb);
	return [['registered' => $registered, 'extra' => $extra, 'queue' => ['scripts' => array_values(array_diff($q['scripts'], $q0['scripts'])), 'styles' => array_values(array_diff($q['styles'], $q0['styles']))]], (object) $hooks, $added];
};
// (wp_get_available_translations, for the AI app's and et_common_data's languages, caches wordpress.org's list: removed again.)
$had_translations = get_site_transient('available_translations') !== false;
// admin_enqueue_scripts, callback by callback.
$out['admin_enqueue_scripts'] = [];
$all = $GLOBALS['wp_filter']['admin_enqueue_scripts']->callbacks;
ksort($all);
$added = [];
foreach ($all as $p => $cbs) foreach ($cbs as $cb) {
	$out['admin_enqueue_scripts'][] = "$p " . $cbname($cb);
	if ($cb['function'] === 'et_code_snippets_admin_enqueue_scripts') { [$out['code_snippets'], $out['hooks_added']['code_snippets']] = $step(fn() => et_code_snippets_admin_enqueue_scripts($hook_suffix)); continue; }
	if ($cb['function'] === 'et_theme_builder_enqueue_scripts') {
		[$out['pre'], $out['hooks_added']['pre']] = $step(function () { et_builder_enqueue_open_sans(); et_fb_enqueue_bundle('et-theme-builder', 'theme-builder.css', array('et-core-admin')); et_builder_enqueue_assets_head(); });
		[$out['bundle'], $out['hooks_added']['bundle'], $added] = $step(fn() => et_theme_builder_enqueue_scripts());
		continue;
	}
	try { call_user_func_array($cb['function'], array_slice([$hook_suffix], 0, (int) $cb['accepted_args'])); }
	catch (Throwable $e) { $out['errors'][] = "$p " . $cbname($cb) . ': ' . $e->getMessage(); }
}
$out['queue'] = ['scripts' => array_values(wp_scripts()->queue), 'styles' => array_values(wp_styles()->queue)];
if (!isset($out['bundle'])) { fwrite(STDERR, "et_theme_builder_enqueue_scripts did not run\\n"); exit(1); }
// The data blob's per-request values, as markers (encoded as wp_localize_script encodes them).
$enc = fn($v) => wp_json_encode($v, JSON_HEX_TAG | JSON_UNESCAPED_SLASHES);
$preloaded = et_theme_builder_get_template_settings_options_for_preloading(0);
foreach ($preloaded as $k => $s) unset($preloaded[$k]['validate']);
$role_settings = et_pb_get_role_settings();
$role = et_pb_get_current_user_role();
$markers = [
	'templates' => ['hasDraft' => 0 !== et_theme_builder_get_theme_builder_post_id(false, false), 'live' => et_theme_builder_get_theme_builder_templates(true, 0), 'draft' => et_theme_builder_get_theme_builder_templates(false, 0)],
	'preloaded' => $preloaded,
	'capabilities' => isset($role_settings[$role]) ? $role_settings[$role] : array(),
	'etAccount' => et_core_get_et_account(),
];
$data = $out['bundle']['extra']['scripts']['et-theme-builder']['data'];
foreach ($markers as $key => $value) {
	$needle = '"' . $key . '":' . $enc($value);
	if (substr_count($data, $needle) !== 1) { fwrite(STDERR, "marker $key: " . substr_count($data, $needle) . " matches of $needle\\n"); exit(1); }
	$data = str_replace($needle, '"' . $key . '":"%' . $key . '%"', $data);
}
$out['bundle']['extra']['scripts']['et-theme-builder']['data'] = $data;
foreach (['code_snippets', 'pre', 'bundle'] as $s) $out[$s]['extra'] = (object) $out[$s]['extra'];
$footer = [];
foreach ($added as [$hook, $p, $cb]) if ($hook === 'admin_footer') $footer[] = [$p, $cb];
usort($footer, fn($a, $b) => $a[0] <=> $b[0]);
ob_start(); foreach ($footer as [, $cb]) call_user_func($cb['function'], ''); $out['footer'] = ob_get_clean();
ob_start(); et_common_global_js_vars(); $out['common_data'] = ob_get_clean();
if (!$had_translations) delete_site_transient('available_translations');
$out['nonces'] = $GLOBALS['wau_nonces'] ?? [];
echo wp_json_encode($out);`;
function theme_builder() {
	const site = REF_SITE;
	let text = refPhpTheme('Divi', THEME_BUILDER_PHP, 'admin', 'admin', THEME_BUILDER_PRE);
	const { nonces } = JSON.parse(text) as { nonces: Record<string, string> };
	for (const [token, action] of Object.entries(nonces)) text = text.replaceAll(token, `{{nonce:${action}}}`);
	const o = JSON.parse(text.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}')) as Record<string, unknown>;
	delete o.nonces;
	o.common_data = (o.common_data as string).replaceAll(site.replaceAll('/', '\\/'), '{{siteurl_json}}');
	if (o.hook !== 'divi_page_et_theme_builder') throw new Error(`the Theme Builder page hook is ${String(o.hook)}`);
	writeFileSync(join(ROOT, 'src/wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.json'), JSON.stringify({ version: '4.27.6', ...o }) + '\n');
	console.log(`theme-builder.json: hooks the steps add ${JSON.stringify(o.hooks_added)}; portabilities ${JSON.stringify(o.portabilities)}; errors ${JSON.stringify(o.errors)}`);
}

// Divi's Visual Builder opened on a page (/<page>/?et_fb=1&PageSpeed=off, as admin) -> src/wp-content/themes/Divi/includes/builder/
// frontend-builder/visual-builder.json (read by its dump.ts, which says what each part is for). The run makes its own builder page
// (title, slug and dates no other value shares, so the port can put a page's own in their place), opens it as the Visual Builder
// does on the `wp` action (wp() with ?et_fb=1, so ET_FB_ENABLED is decided as on a request), runs the page's
// wp_enqueue_scripts without Divi's two Visual Builder callbacks, then those two and et_fb_enqueue_assets (wp_footer) step by
// step, recording what each registers, changes and queues. The product tour is off for the user first (a first view turns it
// off: the spec compares the second). ETBuilderBackendDynamic is taken from the et_fb_backend_helpers filter, last.
// Everything the run writes is put back: the page, et_divi, the et-cache files et_fb_get_dynamic_asset() wrote.
// Nonces: wp_create_nonce is defined before WordPress loads (pluggable.php then keeps it), one token per action -> {{nonce:<action>}}.
const VB_PAGE = { title: 'WauvbDumpTitle', name: 'wauvb-dump-page', date: '2001-02-03 04:05:06', modified: '2001-02-03 04:05:07',
	content: '[et_pb_section fb_built="1" _builder_version="4.27.6" _module_preset="default"][et_pb_row _builder_version="4.27.6" _module_preset="default"][et_pb_column type="4_4" _builder_version="4.27.6" _module_preset="default"][et_pb_text _builder_version="4.27.6" _module_preset="default"]<p>WauvbDumpContent</p>[/et_pb_text][/et_pb_column][/et_pb_row][/et_pb_section]' };
const VB_URI = `/${VB_PAGE.name}/?et_fb=1&PageSpeed=off`;
const VB_PRE = `$_GET['et_fb'] = $_REQUEST['et_fb'] = '1'; $_GET['PageSpeed'] = $_REQUEST['PageSpeed'] = 'off';
$_SERVER['HTTP_HOST'] = '${REF_SITE.replace(/^https?:\/\//, '')}'; $_SERVER['REQUEST_URI'] = '${VB_URI}';
function wp_create_nonce($action = -1) { $n = substr(md5('waupress|' . $action), 0, 10); $GLOBALS['wau_nonces'][$n] = (string) $action; return $n; }`;
const VB_PHP = `
global $wpdb, $content_width;
// Divi's functions.php sets $content_width at file scope, which wp-cli's include leaves local: as a request has it (oEmbed sizes).
if (empty($content_width)) $content_width = 1080;
$page = json_decode(base64_decode('${Buffer.from(JSON.stringify(VB_PAGE)).toString('base64')}'), true);
$et_divi = get_option('et_divi');
$cache_dir = ET_Core_PageResource::get_cache_directory();
$cache_before = glob("$cache_dir/*/*.js") ?: [];
$id = wp_insert_post(['post_type' => 'page', 'post_status' => 'publish', 'post_title' => $page['title'], 'post_name' => $page['name'], 'post_content' => $page['content'], 'post_date' => $page['date'], 'post_date_gmt' => $page['date']]);
if (!$id || is_wp_error($id)) { fwrite(STDERR, "could not make the dump page\\n"); exit(1); }
$out = ['nonces' => []];
try {
	update_post_meta($id, '_et_pb_use_builder', 'on');
	$wpdb->update($wpdb->posts, ['post_modified' => $page['modified'], 'post_modified_gmt' => $page['modified']], ['ID' => $id]);
	clean_post_cache($id);
	$tour = et_get_option('product_tour_status', []);
	$tour = is_array($tour) ? $tour : [];
	$tour[get_current_user_id()] = 'off';
	et_update_option('product_tour_status', $tour);
	$_SERVER['REQUEST_URI'] = '${VB_URI}';
	wp(['page_id' => $id]);
	if (!defined('ET_FB_ENABLED') || !ET_FB_ENABLED) { fwrite(STDERR, "the Visual Builder is not enabled on the dump page\\n"); exit(1); }
	$out['page'] = ['id' => $id, 'date_u' => (int) get_post_time('U', false, $id)]; // get_the_time( 'U' )

	$cbname = fn($cb) => is_string($cb['function']) ? $cb['function'] : (is_array($cb['function']) ? (is_object($cb['function'][0]) ? get_class($cb['function'][0]) : $cb['function'][0]) . '::' . $cb['function'][1] : 'closure');
	$snap = function () {
		$o = [];
		foreach (['scripts' => wp_scripts(), 'styles' => wp_styles()] as $k => $d) foreach ($d->registered as $h => $r) $o[$k][$h] = [$r->src, $r->deps, $r->ver, $r->args, $r->extra];
		return $o;
	};
	$queue = fn() => ['scripts' => wp_scripts()->queue, 'styles' => wp_styles()->queue];
	$callbacks = function () { $o = []; foreach ($GLOBALS['wp_filter'] as $hook => $h) foreach ($h->callbacks as $p => $cbs) foreach ($cbs as $cid => $cb) $o["$hook|$p|$cid"] = [$hook, $p, $cb]; return $o; };
	// One step's registrations (new handles whole, handles registered again with another file whole), changed extra fields, queued handles.
	$step = function (callable $fn) use ($snap, $queue, $callbacks, $cbname) {
		$before = $snap(); $q0 = $queue(); $c0 = $callbacks();
		$fn();
		$extra = []; $registered = ['scripts' => (object) [], 'styles' => (object) []];
		foreach ($snap() as $k => $hs) foreach ($hs as $h => [$src, $deps, $ver, $args, $e]) {
			$was = $before[$k][$h] ?? null;
			if (!$was) { $registered[$k]->$h = [$src, $deps, $ver, $args, (object) []]; $was = [null, null, null, null, []]; }
			elseif ([$src, $deps, $ver, $args] !== array_slice($was, 0, 4)) { $registered[$k]->$h = [$src, $deps, $ver, $args, (object) $e]; continue; }
			foreach ($e as $f => $v) if (($was[4][$f] ?? null) !== $v) $extra[$k][$h][$f] = $v;
		}
		$q = $queue();
		$hooks = []; $added = array_diff_key($callbacks(), $c0);
		foreach ($added as [$hook, $p, $cb]) $hooks[$hook][] = "$p " . $cbname($cb);
		return [['registered' => $registered, 'extra' => $extra, 'queue' => ['scripts' => array_values(array_diff($q['scripts'], $q0['scripts'])), 'styles' => array_values(array_diff($q['styles'], $q0['styles']))]], (object) $hooks, $added];
	};

	// The page's wp_enqueue_scripts as far as Divi's Visual Builder callbacks, then those two, then the footer's et_fb_enqueue_assets.
	remove_action('wp_enqueue_scripts', 'et_builder_enqueue_assets_head', 99999999);
	remove_action('wp_enqueue_scripts', 'et_builder_enqueue_assets_main', 99999999);
	remove_action('wp_enqueue_scripts', 'et_code_snippets_vb_enqueue_scripts');
	do_action('wp_enqueue_scripts');
	// The Code Snippets app of the Visual Builder (wp_enqueue_scripts 10; React 16 swapped in there).
	[$out['steps']['code_snippets'], $out['hooks_added']['code_snippets']] = $step('et_code_snippets_vb_enqueue_scripts');
	// et_common_global_js_vars() at wp_head, as the public site prints it in the Visual Builder (its languages are the install's
	// cached translations list, removed again if this run made it).
	$had_translations = get_site_transient('available_translations') !== false;
	ob_start(); et_common_global_js_vars(); $out['common_data'] = ob_get_clean();
	if (!$had_translations) delete_site_transient('available_translations');
	wp_enqueue_media(); // ported (media.ts): its effects are not part of the step
	[$out['steps']['assets_head'], $out['hooks_added']['assets_head']] = $step('et_builder_enqueue_assets_head');
	[$out['steps']['assets_main'], $out['hooks_added']['assets_main']] = $step('et_builder_enqueue_assets_main');
	$dynamic = null;
	add_filter('et_fb_backend_helpers', function ($h) use (&$dynamic) { $dynamic = $h; return $h; }, PHP_INT_MAX);
	[$out['steps']['enqueue_assets'], $out['hooks_added']['enqueue_assets'], $added] = $step('et_fb_enqueue_assets');
	if ($dynamic === null) { fwrite(STDERR, "et_fb_backend_helpers did not run\\n"); exit(1); }
	// ETBuilderBackendDynamic is made per page (helpers.ts); the cached files' URLs (their names carry when they were written) as placeholders.
	unset($out['steps']['enqueue_assets']['extra']['scripts']['et-dynamic-asset-helpers']['data']);
	foreach (['helpers', 'definitions'] as $prefix) {
		$key = "et-dynamic-asset-$prefix";
		if (!isset($out['steps']['enqueue_assets']['registered']['scripts']->{$key})) { fwrite(STDERR, "$key was not registered (no cached $prefix)\\n"); exit(1); }
		$out['steps']['enqueue_assets']['registered']['scripts']->{$key}[0] = "{{et_cache:$prefix}}";
	}
	$out['app_only_deps'] = array_values(et_fb_app_only_bundle_deps());
	// What the footer callbacks the steps added print (to show what is left to port; the auth check is ported).
	$footer = [];
	foreach ($added as [$hook, $p, $cb]) if (in_array($hook, ['wp_footer', 'wp_print_footer_scripts'], true) && $cbname($cb) !== 'et_fb_output_wp_auth_check_html') $footer[] = [$p, $hook, $cb];
	usort($footer, fn($a, $b) => $a[0] <=> $b[0]);
	ob_start(); foreach ($footer as [$p, $hook, $cb]) { echo "<!-- $hook $p " . $cbname($cb) . " -->"; call_user_func($cb['function']); } $out['footer'] = ob_get_clean();

	// The dynamic helpers, the dump page's own values marked: the shortcode object and the post object are made per page.
	$dynamic['shortcode_object'] = '{{shortcode_object}}';
	$dynamic['postMeta'] = '{{postMeta}}';
	$out['dynamic'] = wp_json_encode($dynamic);
	// The cached files, as et_fb_get_dynamic_asset() wrote them for the page in et_fb_enqueue_assets (before the shortcode object is
	// built: that expands the modules' option templates, which the definitions would then print expanded).
	// (the file the page links: written now, or the one the reference already had and serves)
	foreach (['helpers', 'definitions'] as $prefix) {
		$src = wp_scripts()->registered["et-dynamic-asset-$prefix"]->src;
		$file = $cache_dir . '/' . get_user_locale() . '/' . basename(parse_url($src, PHP_URL_PATH));
		if (!is_file($file)) { fwrite(STDERR, "no $prefix file at $file\n"); exit(1); }
		$out['files']['page'][$prefix] = file_get_contents($file);
	}

	// What render_as_builder_data() reads from each module class.
	// (bound to ET_Builder_Element's scope: its private properties are not visible from a module class's)
	$private = function ($o, $p) { return Closure::bind(function () use ($p) { return property_exists($this, $p) ? $this->$p : null; }, $o, ET_Builder_Element::class)(); };
	$GLOBALS['et_fb_processing_shortcode_object'] = true;
	foreach (ET_Builder_Element::get_modules() as $slug => $m) {
		$unprocessed = is_array($m->fields_unprocessed) && $m->fields_unprocessed ? $m->fields_unprocessed : $m->get_complete_fields();
		if (!is_array($unprocessed)) { $out['modules_unloaded'][] = $slug; continue; } // (a module whose fields are not loaded here)
		$fields = [];
		foreach ($m->process_fields($unprocessed) as $k => $f) if (is_array($f)) $fields[$k] = [$f['type'] ?? '', array_key_exists('default', $f) ? $f['default'] : null, array_key_exists('default_on_front', $f) ? $f['default_on_front'] : null];
		// (the properties as PHP holds them: null where a module sets none, as the builder data prints them)
		$entry = ['type' => $m->type, 'child_slug' => $m->child_slug, 'vb_support' => $m->vb_support, 'main_css_element' => $m->main_css_element,
			'is_structure_element' => !empty($m->is_structure_element), 'is_official_module' => $private($m, '_is_official_module'),
			'child_title_var' => $m->child_title_var ?? null, 'child_title_fallback_var' => $private($m, 'child_title_fallback_var'),
			'advanced_setting_title_text' => $private($m, 'advanced_setting_title_text'), 'use_raw_content' => (bool) $m->use_raw_content,
			'has_content_field' => array_key_exists('content', $unprocessed),
			'wrapper_settings' => (function () use ($slug) { return $this->get_wrapper_settings($slug); })->call($m), 'fields' => (object) $fields];
		$items = $private($m, 'module_items_config');
		if ($items !== null) $entry['module_items_config'] = $items;
		// The fields et_pb_process_computed_property() can compute, by the callback's name.
		$computed = [];
		foreach ($m->process_fields($unprocessed) as $k => $f) if (is_array($f) && isset($f['computed_callback'])) $computed[$k] = is_array($f['computed_callback']) ? (is_object($f['computed_callback'][0]) ? get_class($f['computed_callback'][0]) : $f['computed_callback'][0]) . '::' . $f['computed_callback'][1] : (is_string($f['computed_callback']) ? $f['computed_callback'] : 'closure');
		$entry['computed'] = (object) $computed;
		// What a hover value transitions (get_transition_fields_css_props(): prop => [css property => selector(s)]), for the front end.
		$entry['transitions'] = (object) array_map(fn($p) => (object) $p, $m->get_transition_fields_css_props());
		$out['modules'][$slug] = $entry;
	}
	$GLOBALS['et_fb_processing_shortcode_object'] = false;

	// What et_fb_ajax_save() reads: the page settings fields (et_builder_update_settings), the app preferences, the font icon
	// fields of et_fb_process_to_shortcode() per post type.
	$keep = fn($f, $keys) => array_intersect_key($f, array_flip($keys));
	foreach (ET_Builder_Settings::get_fields() as $k => $f) $out['page_settings_fields'][] = [$k, (object) $keep($f, ['type', 'default', 'meta_key', 'post_field', 'taxonomy_name', 'post_type', 'save_post', 'range_settings'])];
	foreach (et_fb_app_preferences_settings() as $k => $f) $out['app_preferences'][] = [$k, (object) $keep($f, ['type', 'default', 'max_length'])];
	$out['unsynced_preferences'] = array_values(et_fb_unsynced_preferences());
	$out['font_icon_fields']['page'] = (object) ET_Builder_Element::get_font_icon_fields('page');
} finally {
	wp_delete_post($id, true);
	update_option('et_divi', $et_divi);
	foreach (array_diff(glob("$cache_dir/*/*.js") ?: [], $cache_before) as $f) @unlink($f);
}
$out['nonces'] = $GLOBALS['wau_nonces'] ?? [];
echo wp_json_encode($out);`;
function visual_builder() {
	const site = REF_SITE, host = REF_SITE.replace(/^https?:\/\//, '');
	const raw = refPhpTheme('Divi', VB_PHP, 'frontend', 'admin', VB_PRE);
	const { nonces, page } = JSON.parse(raw) as { nonces: Record<string, string>; page: { id: number; date_u: number } };
	const o = JSON.parse(raw) as Record<string, any>;
	// The cached files: no nonce may be in them (Divi serves them to every user until they change), the site URL without its protocol.
	for (const [pt, files] of Object.entries(o.files as Record<string, Record<string, string>>)) for (const [prefix, text] of Object.entries(files)) {
		const token = Object.keys(nonces).find(t => text.includes(t));
		if (token) throw new Error(`a nonce (${nonces[token]}) in the cached ${prefix} file for ${pt}`);
		files[prefix] = text.replaceAll(`http:${'\\/\\/'}${host}`, '{{siteurl_noproto}}').replaceAll(`${'\\/\\/'}${host}`, '{{siteurl_noproto}}');
		if (files[prefix].includes(host)) throw new Error(`the site's host left in the cached ${prefix} file for ${pt}`);
	}
	// The dynamic helpers: the URL the page was opened at (in each form it prints in), the page's own values, then the site URL.
	const url = `${site}${VB_URI}`;
	let dyn = String(o.dynamic);
	const json = (s: string) => JSON.stringify(s).slice(1, -1).replaceAll('/', '\\/'); // wp_json_encode(): escaped slashes
	dyn = dyn.replaceAll(json(url), '{{current_url}}').replaceAll(json(url.replaceAll('&', '&#038;')), '{{current_url_esc}}')
		.replaceAll(json(encodeURIComponent(url)), '{{current_url_enc}}'); // rawurlencode() / urlencode(): the same for this URL
	dyn = dyn.replaceAll(VB_PAGE.title, '{{page:title}}').replaceAll(VB_PAGE.name, '{{page:name}}')
		.replaceAll(VB_PAGE.modified, '{{page:modified}}').replaceAll(VB_PAGE.date, '{{page:date}}')
		.replace(new RegExp(`"(postId|id|ID|post_id|postID|thumbnailId)":${page.id}(?=[,}])`, 'g'), '"$1":"{{page:id:int}}"')
		.replace(new RegExp(`"(postId|id|ID|post_id|postID)":"${page.id}"`, 'g'), '"$1":"{{page:id}}"')
		.replace(new RegExp(`([?&](?:#038;)?(?:post|p|page_id)=)${page.id}(?![0-9])`, 'g'), '$1{{page:id}}')
		.replace(new RegExp(`"date":${page.date_u}(?=[,}])`, 'g'), '"date":"{{page:date_u:int}}"')
		.replace(new RegExp(`(et_pb_split_track id=\\\\")${page.id}(\\\\")`, 'g'), '$1{{page:id}}$2') // pageSettingsValues' A/B shortcode
		.replace(new RegExp(`"test_id":${page.id}(?=[,}])`, 'g'), '"test_id":"{{page:id:int}}"'); // abTesting
	for (const [token, action] of Object.entries(nonces)) dyn = dyn.replaceAll(token, `{{nonce:${action}}}`);
	dyn = dyn.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}');
	// What may still be the dump page's: shown, for the port to make (a lone number is often something else).
	for (const m of dyn.matchAll(new RegExp(`.{0,60}(?<![0-9])${page.id}(?![0-9]).{0,30}`, 'g'))) console.log(`dump page id ${page.id} left in the helpers? ${m[0]}`);
	if (dyn.includes(host) || dyn.includes('WauvbDump')) throw new Error('the dump host or page left in the dynamic helpers');
	o.dynamic = JSON.parse(dyn);
	// The steps: nonces, then the site URL.
	let steps = JSON.stringify(o.steps);
	for (const [token, action] of Object.entries(nonces)) steps = steps.replaceAll(token, `{{nonce:${action}}}`);
	steps = steps.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}')
		.replaceAll(VB_PAGE.title, '{{page:title}}').replaceAll(VB_PAGE.name, '{{page:name}}'); // (et_ai_data's page_name)
	if (steps.includes(host)) throw new Error("the site's host left in the steps");
	o.steps = JSON.parse(steps);
	let common_data = String(o.common_data);
	for (const [token, action] of Object.entries(nonces)) common_data = common_data.replaceAll(token, `{{nonce:${action}}}`);
	o.common_data = common_data.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl_json}}');
	if (String(o.common_data).includes(host)) throw new Error("the site's host left in et_common_data");
	let footer = String(o.footer);
	for (const [token, action] of Object.entries(nonces)) footer = footer.replaceAll(token, `{{nonce:${action}}}`);
	o.footer = footer.replaceAll(site, '{{siteurl}}');
	o.modules = JSON.parse(JSON.stringify(o.modules).replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}'));
	delete o.nonces; delete o.page;
	const file = join(ROOT, 'src/wp-content/themes/Divi/includes/builder/frontend-builder/visual-builder.json');
	writeFileSync(file, JSON.stringify({ version: '4.27.6', dumped: true, ...o }) + '\n');
	console.log(`visual-builder.json: ${Object.keys(o.modules).length} modules; files ${Object.entries(o.files as Record<string, Record<string, string>>).map(([pt, f]) => `${pt} ${f.helpers.length}+${f.definitions.length} bytes`).join(', ')}; hooks the steps add: ${JSON.stringify(o.hooks_added)}`);
	if (o.footer) console.log(`the steps' footer callbacks print (not ported):\n${String(o.footer).slice(0, 2000)}`);
}

// Each builder module's settings as the front end reads them -> src/wp-content/themes/Divi/includes/builder/module-fields.json:
// - `fields`: every field after _add_additional_fields() (the advanced fields expanded: fonts, background, borders, box shadow, …),
//   with what the port and `npm run bina-sweep` read: type, default, default_on_front, the option keys, mobile_options, hover,
//   sticky, allowed units, range settings. The `_tablet` / `_phone` / `_last_edited` / `__hover` copies (type skip) are left out.
// - `advanced_fields` (the processed config: each group's css selectors, defaults, toggles) and `custom_css_fields`, which
//   process_additional_options() and process_custom_css_fields() walk.
// Run on the front end with every module's data loaded (et_builder_should_load_all_module_data), Divi as the theme.
const BINA_FIELDS_PHP = String.raw`add_filter('et_builder_should_load_all_module_data', '__return_true');
et_builder_init_global_settings();
et_builder_add_main_elements();
$keep = ['type', 'default', 'default_on_front', 'default_tablet', 'default_phone', 'default_sticky', 'mobile_options', 'responsive', 'hover', 'sticky', 'allowed_units', 'default_unit', 'range_settings', 'option_category', 'toggle_slug', 'tab_slug', 'sub_toggle', 'composite_type', 'context', 'validate_unit', 'fixed_unit'];
$out = [];
foreach (ET_Builder_Element::get_modules() as $slug => $m) {
	$strip_early = function ($v) use (&$strip_early) { if ($v instanceof Closure) return '{closure}'; if (is_array($v)) return array_map($strip_early, $v); if (is_object($v)) return '{object}'; return $v; };
	// The option template fields (text shadow, borders, box shadow, …) expanded, as _render() does first.
	Closure::bind(function () { $this->_maybe_rebuild_option_template(); }, $m, ET_Builder_Element::class)();
	$fields = [];
	foreach ((array) $m->fields_unprocessed as $k => $f) {
		if (!is_array($f) || ($f['type'] ?? '') === 'skip') continue;
		$e = array_intersect_key($f, array_flip($keep));
		if (isset($f['options']) && is_array($f['options'])) $e['options'] = array_map('strval', array_keys($f['options']));
		foreach ($e as $ek => $ev) if ($ev instanceof Closure) $e[$ek] = '{closure}';
		$fields[$k] = (object) $e;
		// A composite field's controls (border widths, styles, colors, radii): fields of their own, as the attributes are.
		if (isset($f['composite_structure']) && is_array($f['composite_structure'])) foreach ($f['composite_structure'] as $tab) foreach (($tab['controls'] ?? []) as $ck => $c) {
			$ce = array_intersect_key($c, array_flip($keep));
			if (isset($c['options']) && is_array($c['options'])) $ce['options'] = array_map('strval', array_keys($c['options']));
			$ce['composite_of'] = $k;
			$fields[$ck] = (object) $ce;
		}
	}
	$strip = function ($v) use (&$strip) { if ($v instanceof Closure) return '{closure}'; if (is_array($v)) return array_map($strip, $v); if (is_object($v)) return '{object}'; return $v; };
	$private = fn($o, $p) => Closure::bind(function () use ($p) { return property_exists($this, $p) ? $this->$p : null; }, $o, ET_Builder_Element::class)();
	$out[$slug] = ['slug' => $m->slug, 'type' => $m->type, 'main_css_element' => $m->main_css_element, 'global_settings_slug' => $m->global_settings_slug ?? null,
		'wrapper_settings' => $strip_early($private($m, 'wrapper_settings') ?? []), 'featured_image_background' => !empty($m->featured_image_background), 'fields' => (object) $fields,
		'advanced_fields' => $strip($m->advanced_fields), 'custom_css_fields' => $strip($m->custom_css_fields ?? []),
		// get_default_props(): each field's default_on_front or default (a composite field's controls flattened), as _render starts its
		// props; a conditional default stays [depend field, [value => default]] (resolve_conditional_defaults()).
		'default_props' => (object) $strip($m->get_default_props())];
}
// ET_Global_Settings' defaults (each setting's 'default'; its 'actual' value comes from the site's options at render time).
$p = new ReflectionProperty('ET_Global_Settings', '_settings'); $p->setAccessible(true);
$globals = array_map(fn($s) => $s['default'] ?? null, $p->getValue());
echo wp_json_encode(['modules' => $out, 'global_settings' => $globals]);`;
function bina_fields() {
	const { modules: o, ...rest } = JSON.parse(refPhpTheme('Divi', BINA_FIELDS_PHP, 'frontend').replaceAll(REF_SITE.replaceAll('/', '\\/'), '{{siteurl}}')) as
		{ modules: Record<string, { fields: Record<string, unknown> }>; global_settings: Record<string, unknown> };
	const file = join(ROOT, 'src/wp-content/themes/Divi/includes/builder/module-fields.json');
	writeFileSync(file, JSON.stringify({ version: '4.27.6', modules: o, ...rest }) + '\n');
	console.log(`module-fields.json: ${Object.keys(o).length} modules, ${Object.values(o).reduce((n, m) => n + Object.keys(m.fields).length, 0)} fields, ${readFileSync(file).length} bytes`);
}

// The background patterns' and masks' settings (each style file's width, height, viewBox and SVG content, without the
// builder's thumbnails) -> src/wp-content/themes/Divi/includes/builder/feature/background-masks/styles.json. Too big for the
// Worker's bundle (~770 KB gzipped): it is not imported but served, copied into public/ beside the theme's files (theme
// assets here, setup's themes step), and bgmask/Functions.ts reads it through ASSETS.
const BINA_BACKGROUNDS_PHP = String.raw`$o = ['patterns' => [], 'masks' => []];
foreach (et_pb_background_pattern_options()->settings()['styles'] as $name => $s) $o['patterns'][$name] = array_intersect_key($s, array_flip(['width', 'height', 'svgContent']));
foreach (et_pb_background_mask_options()->settings()['styles'] as $name => $s) $o['masks'][$name] = array_intersect_key($s, array_flip(['viewBox', 'svgContent']));
echo wp_json_encode($o);`;
export const BINA_BACKGROUNDS = 'src/wp-content/themes/Divi/includes/builder/feature/background-masks/styles.json';
function bina_backgrounds() {
	const o = JSON.parse(refPhpTheme('Divi', BINA_BACKGROUNDS_PHP, 'frontend')) as { patterns: Record<string, unknown>; masks: Record<string, unknown> };
	for (const group of [o.patterns, o.masks]) for (const style of Object.values(group) as { svgContent: Record<string, unknown> }[]) delete style.svgContent.thumbnail;
	const file = join(ROOT, BINA_BACKGROUNDS);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, JSON.stringify({ version: '4.27.6', ...o }) + '\n');
	console.log(`styles.json: ${Object.keys(o.patterns).length} patterns, ${Object.keys(o.masks).length} masks, ${readFileSync(file).length} bytes`);
}

// Divi's Visual Builder inside the Theme Builder (a layout opened at /<layout post type>/<slug>/?et_fb=1&PageSpeed=off&et_tb=1,
// the URL et_theme_builder_api_get_layout_url gives) -> src/wp-content/themes/Divi/includes/builder/frontend-builder/
// visual-builder-tb.json (read by dump.ts: what differs from the page's dump in visual-builder.json). Run as visual_builder()
// runs its page: the run makes its own layout (title, slug and dates no other value shares), opens it as a request does
// (wp() with ?et_fb=1&et_tb=1: ET_FB_ENABLED and et_builder_tb_enabled() decided as on a request; the layout post types are
// publicly queryable then), runs wp_enqueue_scripts without Divi's two Visual Builder callbacks, then those two and
// et_fb_enqueue_assets step by step. Recorded: the two steps that differ from a page's (assets_main, enqueue_assets) and
// ETBuilderBackendDynamic, with the same placeholders. Everything the run writes is put back (the layout, et_divi, the files).
// Run once per layout post type: the header layout's at the top level, the body and footer layouts' as what differs from it
// (`types`: the steps when they differ, the ETBuilderBackendDynamic keys whose values differ).
const VB_TB_LAYOUT = { ...VB_PAGE, title: 'WauvbTbDumpTitle', name: 'wauvb-tb-dump-layout' };
const VB_TB_TYPES = ['et_header_layout', 'et_body_layout', 'et_footer_layout'];
const VB_TB_URI = (post_type: string) => `/${post_type}/${VB_TB_LAYOUT.name}/?et_fb=1&PageSpeed=off&et_tb=1`;
const VB_TB_PRE = (post_type: string) => VB_PRE.replace(`$_GET['PageSpeed'] = $_REQUEST['PageSpeed'] = 'off';`, `$_GET['PageSpeed'] = $_REQUEST['PageSpeed'] = 'off'; $_GET['et_tb'] = $_REQUEST['et_tb'] = '1';`)
	.replace(`$_SERVER['REQUEST_URI'] = '${VB_URI}';`, `$_SERVER['REQUEST_URI'] = '${VB_TB_URI(post_type)}';`);
const VB_TB_PHP = (post_type: string) => `
global $wpdb, $content_width;
if (empty($content_width)) $content_width = 1080;
$page = json_decode(base64_decode('${Buffer.from(JSON.stringify(VB_TB_LAYOUT)).toString('base64')}'), true);
$et_divi = get_option('et_divi');
$cache_dir = ET_Core_PageResource::get_cache_directory();
$cache_before = glob("$cache_dir/*/*.js") ?: [];
$id = wp_insert_post(['post_type' => '${post_type}', 'post_status' => 'publish', 'post_title' => $page['title'], 'post_name' => $page['name'], 'post_content' => $page['content'], 'post_date' => $page['date'], 'post_date_gmt' => $page['date'], 'comment_status' => get_option('default_comment_status'), 'ping_status' => 'closed']);
if (!$id || is_wp_error($id)) { fwrite(STDERR, "could not make the dump layout\\n"); exit(1); }
$out = ['nonces' => []];
try {
	update_post_meta($id, '_et_pb_use_builder', 'on');
	$wpdb->update($wpdb->posts, ['post_modified' => $page['modified'], 'post_modified_gmt' => $page['modified']], ['ID' => $id]);
	clean_post_cache($id);
	$tour = et_get_option('product_tour_status', []);
	$tour = is_array($tour) ? $tour : [];
	$tour[get_current_user_id()] = 'off';
	et_update_option('product_tour_status', $tour);
	$_SERVER['REQUEST_URI'] = '${VB_TB_URI(post_type)}';
	wp(['post_type' => '${post_type}', 'name' => $page['name']]);
	if (!defined('ET_FB_ENABLED') || !ET_FB_ENABLED || !et_builder_tb_enabled()) { fwrite(STDERR, "the Visual Builder of the Theme Builder is not enabled on the dump layout\\n"); exit(1); }
	if (get_queried_object_id() !== $id) { fwrite(STDERR, "the main query did not find the dump layout\\n"); exit(1); }
	$out['page'] = ['id' => $id, 'date_u' => (int) get_post_time('U', false, $id)];
	$snap = function () {
		$o = [];
		foreach (['scripts' => wp_scripts(), 'styles' => wp_styles()] as $k => $d) foreach ($d->registered as $h => $r) $o[$k][$h] = [$r->src, $r->deps, $r->ver, $r->args, $r->extra];
		return $o;
	};
	$queue = fn() => ['scripts' => wp_scripts()->queue, 'styles' => wp_styles()->queue];
	$step = function (callable $fn) use ($snap, $queue) {
		$before = $snap(); $q0 = $queue();
		$fn();
		$extra = []; $registered = ['scripts' => (object) [], 'styles' => (object) []];
		foreach ($snap() as $k => $hs) foreach ($hs as $h => [$src, $deps, $ver, $args, $e]) {
			$was = $before[$k][$h] ?? null;
			if (!$was) { $registered[$k]->$h = [$src, $deps, $ver, $args, (object) []]; $was = [null, null, null, null, []]; }
			elseif ([$src, $deps, $ver, $args] !== array_slice($was, 0, 4)) { $registered[$k]->$h = [$src, $deps, $ver, $args, (object) $e]; continue; }
			foreach ($e as $f => $v) if (($was[4][$f] ?? null) !== $v) $extra[$k][$h][$f] = $v;
		}
		$q = $queue();
		return ['registered' => $registered, 'extra' => $extra, 'queue' => ['scripts' => array_values(array_diff($q['scripts'], $q0['scripts'])), 'styles' => array_values(array_diff($q['styles'], $q0['styles']))]];
	};
	remove_action('wp_enqueue_scripts', 'et_builder_enqueue_assets_head', 99999999);
	remove_action('wp_enqueue_scripts', 'et_builder_enqueue_assets_main', 99999999);
	remove_action('wp_enqueue_scripts', 'et_code_snippets_vb_enqueue_scripts');
	do_action('wp_enqueue_scripts');
	$step('et_code_snippets_vb_enqueue_scripts');
	wp_enqueue_media();
	$step('et_builder_enqueue_assets_head');
	$out['steps']['assets_main'] = $step('et_builder_enqueue_assets_main');
	$dynamic = null;
	add_filter('et_fb_backend_helpers', function ($h) use (&$dynamic) { $dynamic = $h; return $h; }, PHP_INT_MAX);
	// On a request the layout has rendered by then (et_fb_enqueue_assets runs at wp_footer, after frontend-header-template.php,
	// frontend-body-template.php or frontend-footer-template.php: et_builder_render_layout), and et_pb_content_main_query added
	// its comment class (the Comments module's preview prints it).
	add_filter('comment_class', 'et_pb_add_non_builder_comment_class', 10, 5);
	$out['steps']['enqueue_assets'] = $step('et_fb_enqueue_assets');
	if ($dynamic === null) { fwrite(STDERR, "et_fb_backend_helpers did not run\\n"); exit(1); }
	unset($out['steps']['enqueue_assets']['extra']['scripts']['et-dynamic-asset-helpers']['data']);
	foreach (['helpers', 'definitions'] as $prefix) {
		$key = "et-dynamic-asset-$prefix";
		if (!isset($out['steps']['enqueue_assets']['registered']['scripts']->{$key})) { fwrite(STDERR, "$key was not registered (no cached $prefix)\\n"); exit(1); }
		$out['steps']['enqueue_assets']['registered']['scripts']->{$key}[0] = "{{et_cache:$prefix}}";
	}
	$dynamic['shortcode_object'] = '{{shortcode_object}}';
	$dynamic['postMeta'] = '{{postMeta}}';
	$out['dynamic'] = wp_json_encode($dynamic);
} finally {
	wp_delete_post($id, true);
	update_option('et_divi', $et_divi);
	foreach (array_diff(glob("$cache_dir/*/*.js") ?: [], $cache_before) as $f) @unlink($f);
}
$out['nonces'] = $GLOBALS['wau_nonces'] ?? [];
echo wp_json_encode($out);`;
function visual_builder_tb_type(post_type: string): Record<string, any> {
	const site = REF_SITE, host = REF_SITE.replace(/^https?:\/\//, '');
	const raw = refPhpTheme('Divi', VB_TB_PHP(post_type), 'frontend', 'admin', VB_TB_PRE(post_type));
	const { nonces, page } = JSON.parse(raw) as { nonces: Record<string, string>; page: { id: number; date_u: number } };
	const o = JSON.parse(raw) as Record<string, any>;
	const url = `${site}${VB_TB_URI(post_type)}`;
	let dyn = String(o.dynamic);
	const json = (s: string) => JSON.stringify(s).slice(1, -1).replaceAll('/', '\\/');
	dyn = dyn.replaceAll(json(url), '{{current_url}}').replaceAll(json(url.replaceAll('&', '&#038;')), '{{current_url_esc}}')
		.replaceAll(json(encodeURIComponent(url)), '{{current_url_enc}}');
	dyn = dyn.replaceAll(VB_TB_LAYOUT.title, '{{page:title}}').replaceAll(VB_TB_LAYOUT.name, '{{page:name}}')
		.replaceAll(VB_TB_LAYOUT.modified, '{{page:modified}}').replaceAll(VB_TB_LAYOUT.date, '{{page:date}}')
		.replace(new RegExp(`"(postId|id|ID|post_id|postID|thumbnailId)":${page.id}(?=[,}])`, 'g'), '"$1":"{{page:id:int}}"')
		.replace(new RegExp(`"(postId|id|ID|post_id|postID)":"${page.id}"`, 'g'), '"$1":"{{page:id}}"')
		.replace(new RegExp(`([?&](?:#038;)?(?:post|p|page_id)=)${page.id}(?![0-9])`, 'g'), '$1{{page:id}}')
		.replace(new RegExp(`"date":${page.date_u}(?=[,}])`, 'g'), '"date":"{{page:date_u:int}}"')
		.replace(new RegExp(`(et_pb_split_track id=\\\\")${page.id}(\\\\")`, 'g'), '$1{{page:id}}$2')
		.replace(new RegExp(`"test_id":${page.id}(?=[,}])`, 'g'), '"test_id":"{{page:id:int}}"')
		// (the Comments module's preview: the layout's id in its markup)
		.replace(new RegExp(`(data-postid=\\\\"|id=\\\\"comment_post_ID\\\\" value=\\\\"|value='|value=\\\\")${page.id}(?![0-9])`, 'g'), '$1{{page:id}}');
	for (const [token, action] of Object.entries(nonces)) dyn = dyn.replaceAll(token, `{{nonce:${action.replace(new RegExp(`_${page.id}$`), '_{{page:id}}')}}}`);
	dyn = dyn.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(encodeURIComponent(site), '{{siteurl_enc}}');
	for (const m of dyn.matchAll(new RegExp(`.{0,60}(?<![0-9])${page.id}(?![0-9]).{0,30}`, 'g'))) console.log(`dump layout id ${page.id} left in the helpers? ${m[0]}`);
	if (dyn.includes(host) || dyn.includes('WauvbTbDump') || dyn.includes('wauvb-tb-dump')) throw new Error(`the dump host or layout left in the dynamic helpers: ${dyn.slice(Math.max(0, dyn.search(new RegExp(`${host.replace('.', '\\.')}|WauvbTbDump|wauvb-tb-dump`)) - 100)).slice(0, 300)}`);
	o.dynamic = JSON.parse(dyn);
	let steps = JSON.stringify(o.steps);
	for (const [token, action] of Object.entries(nonces)) steps = steps.replaceAll(token, `{{nonce:${action}}}`);
	steps = steps.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}')
		.replaceAll(VB_TB_LAYOUT.title, '{{page:title}}').replaceAll(VB_TB_LAYOUT.name, '{{page:name}}');
	if (steps.includes(host)) throw new Error("the site's host left in the steps");
	o.steps = JSON.parse(steps);
	delete o.nonces; delete o.page;
	return o;
}
// What `o` changes in `base`: the leaves that differ (objects walked, arrays and other values taken whole); undefined when
// nothing does. dump.ts merges it back (vb_tb_dump).
function json_patch(base: unknown, o: unknown, path: string): unknown {
	if (JSON.stringify(base) === JSON.stringify(o)) return undefined;
	if (!base || !o || typeof base !== 'object' || typeof o !== 'object' || Array.isArray(base) || Array.isArray(o)) return o;
	const a = base as Record<string, unknown>, b = o as Record<string, unknown>;
	if (JSON.stringify(Object.keys(a)) !== JSON.stringify(Object.keys(b))) throw new Error(`${path}: the keys differ from the header layout's`);
	const patch: Record<string, unknown> = {};
	for (const k of Object.keys(b)) { const p = json_patch(a[k], b[k], `${path}.${k}`); if (p !== undefined) patch[k] = p; }
	return patch;
}
function visual_builder_tb() {
	const [header, ...others] = VB_TB_TYPES.map(visual_builder_tb_type);
	const types: Record<string, unknown> = {};
	for (const [i, o] of others.entries()) {
		const post_type = VB_TB_TYPES[i + 1];
		types[post_type] = { steps: json_patch(header.steps, o.steps, `${post_type} steps`) ?? {}, dynamic: json_patch(header.dynamic, o.dynamic, `${post_type} dynamic`) ?? {} };
		console.log(`${post_type}: what differs from the header layout's: ${JSON.stringify(types[post_type]).length} bytes`);
	}
	const o: Record<string, any> = { ...header, types };
	const file = join(ROOT, 'src/wp-content/themes/Divi/includes/builder/frontend-builder/visual-builder-tb.json');
	writeFileSync(file, JSON.stringify({ version: '4.27.6', dumped: true, ...o }) + '\n');
	console.log(`visual-builder-tb.json: steps ${Object.keys(o.steps).join(', ')}; dynamic ${Object.keys(o.dynamic).length} keys; types ${Object.keys(types).join(', ')}`);
}

// Divi's Visual Builder on a Divi Library item (a section layout opened at /et_pb_layout/<slug>/?et_fb=1&PageSpeed=off, the URL
// its editor's "Build On The Front End" and the backend builder's frame use) -> src/wp-content/themes/Divi/includes/builder/
// frontend-builder/visual-builder-library.json (read by dump.ts: what differs from the page's dump in visual-builder.json). Run as
// visual_builder_tb() runs its layout: the run makes its own library section (title, slug and dates no other value shares; the
// layout_type, scope and module_width terms an "Add New Layout" gives it), opens it as a request does (wp() with ?et_fb=1: the
// Library's post type is publicly queryable then), runs wp_enqueue_scripts without Divi's two Visual Builder callbacks, then
// those two and et_fb_enqueue_assets step by step. Recorded: the two steps that differ from a page's (assets_main, enqueue_assets),
// ETBuilderBackendDynamic (the item's values as placeholders, as for the page; its layout type, scope and built-for post type
// as {{layout:type}}, {{layout:scope}}, {{layout:built_for}}), the et-cache files of the et_pb_layout post type and its font icon
// fields. Everything the run writes is put back (the item, the terms it made, et_divi, the files).
const VB_LIB_ITEM = { ...VB_PAGE, title: 'WauvbLibDumpTitle', name: 'wauvb-lib-dump-item' };
const VB_LIB_URI = `/et_pb_layout/${VB_LIB_ITEM.name}/?et_fb=1&PageSpeed=off`;
const VB_LIB_PRE = VB_PRE.replace(`$_SERVER['REQUEST_URI'] = '${VB_URI}';`, `$_SERVER['REQUEST_URI'] = '${VB_LIB_URI}';`);
const VB_LIB_PHP = `
global $wpdb, $content_width;
if (empty($content_width)) $content_width = 1080;
$page = json_decode(base64_decode('${Buffer.from(JSON.stringify(VB_LIB_ITEM)).toString('base64')}'), true);
$et_divi = get_option('et_divi');
$cache_dir = ET_Core_PageResource::get_cache_directory();
$cache_before = glob("$cache_dir/*/*.js") ?: [];
$terms_before = $wpdb->get_col("SELECT term_taxonomy_id FROM $wpdb->term_taxonomy");
$id = wp_insert_post(['post_type' => 'et_pb_layout', 'post_status' => 'publish', 'post_title' => $page['title'], 'post_name' => $page['name'], 'post_content' => $page['content'], 'post_date' => $page['date'], 'post_date_gmt' => $page['date']]);
if (!$id || is_wp_error($id)) { fwrite(STDERR, "could not make the dump item\\n"); exit(1); }
$out = ['nonces' => []];
try {
	add_post_meta($id, '_et_pb_built_for_post_type', 'page');
	wp_set_post_terms($id, 'not_global', 'scope');
	wp_set_post_terms($id, 'section', 'layout_type');
	wp_set_post_terms($id, 'regular', 'module_width');
	wp_set_post_terms($id, 'local', 'layout_location');
	$wpdb->update($wpdb->posts, ['post_modified' => $page['modified'], 'post_modified_gmt' => $page['modified']], ['ID' => $id]);
	clean_post_cache($id);
	$tour = et_get_option('product_tour_status', []);
	$tour = is_array($tour) ? $tour : [];
	$tour[get_current_user_id()] = 'off';
	et_update_option('product_tour_status', $tour);
	$_SERVER['REQUEST_URI'] = '${VB_LIB_URI}';
	wp(['post_type' => 'et_pb_layout', 'name' => $page['name']]);
	if (!defined('ET_FB_ENABLED') || !ET_FB_ENABLED) { fwrite(STDERR, "the Visual Builder is not enabled on the dump item\\n"); exit(1); }
	if (get_queried_object_id() !== $id) { fwrite(STDERR, "the main query did not find the dump item\\n"); exit(1); }
	$out['page'] = ['id' => $id, 'date_u' => (int) get_post_time('U', false, $id)];
	$snap = function () {
		$o = [];
		foreach (['scripts' => wp_scripts(), 'styles' => wp_styles()] as $k => $d) foreach ($d->registered as $h => $r) $o[$k][$h] = [$r->src, $r->deps, $r->ver, $r->args, $r->extra];
		return $o;
	};
	$queue = fn() => ['scripts' => wp_scripts()->queue, 'styles' => wp_styles()->queue];
	$step = function (callable $fn) use ($snap, $queue) {
		$before = $snap(); $q0 = $queue();
		$fn();
		$extra = []; $registered = ['scripts' => (object) [], 'styles' => (object) []];
		foreach ($snap() as $k => $hs) foreach ($hs as $h => [$src, $deps, $ver, $args, $e]) {
			$was = $before[$k][$h] ?? null;
			if (!$was) { $registered[$k]->$h = [$src, $deps, $ver, $args, (object) []]; $was = [null, null, null, null, []]; }
			elseif ([$src, $deps, $ver, $args] !== array_slice($was, 0, 4)) { $registered[$k]->$h = [$src, $deps, $ver, $args, (object) $e]; continue; }
			foreach ($e as $f => $v) if (($was[4][$f] ?? null) !== $v) $extra[$k][$h][$f] = $v;
		}
		$q = $queue();
		return ['registered' => $registered, 'extra' => $extra, 'queue' => ['scripts' => array_values(array_diff($q['scripts'], $q0['scripts'])), 'styles' => array_values(array_diff($q['styles'], $q0['styles']))]];
	};
	remove_action('wp_enqueue_scripts', 'et_builder_enqueue_assets_head', 99999999);
	remove_action('wp_enqueue_scripts', 'et_builder_enqueue_assets_main', 99999999);
	remove_action('wp_enqueue_scripts', 'et_code_snippets_vb_enqueue_scripts');
	do_action('wp_enqueue_scripts');
	$step('et_code_snippets_vb_enqueue_scripts');
	wp_enqueue_media();
	$step('et_builder_enqueue_assets_head');
	$out['steps']['assets_main'] = $step('et_builder_enqueue_assets_main');
	$dynamic = null;
	add_filter('et_fb_backend_helpers', function ($h) use (&$dynamic) { $dynamic = $h; return $h; }, PHP_INT_MAX);
	$out['steps']['enqueue_assets'] = $step('et_fb_enqueue_assets');
	if ($dynamic === null) { fwrite(STDERR, "et_fb_backend_helpers did not run\\n"); exit(1); }
	unset($out['steps']['enqueue_assets']['extra']['scripts']['et-dynamic-asset-helpers']['data']);
	foreach (['helpers', 'definitions'] as $prefix) {
		$key = "et-dynamic-asset-$prefix";
		if (!isset($out['steps']['enqueue_assets']['registered']['scripts']->{$key})) { fwrite(STDERR, "$key was not registered (no cached $prefix)\\n"); exit(1); }
		$src = $out['steps']['enqueue_assets']['registered']['scripts']->{$key}[0];
		$file = $cache_dir . '/' . get_user_locale() . '/' . basename(parse_url($src, PHP_URL_PATH));
		if (!is_file($file)) { fwrite(STDERR, "no $prefix file at $file\\n"); exit(1); }
		$out['files']['et_pb_layout'][$prefix] = file_get_contents($file);
		$out['steps']['enqueue_assets']['registered']['scripts']->{$key}[0] = "{{et_cache:$prefix}}";
	}
	$dynamic['shortcode_object'] = '{{shortcode_object}}';
	$dynamic['postMeta'] = '{{postMeta}}';
	$out['dynamic'] = wp_json_encode($dynamic);
	$out['font_icon_fields']['et_pb_layout'] = (object) ET_Builder_Element::get_font_icon_fields('et_pb_layout');
} finally {
	wp_delete_post($id, true);
	update_option('et_divi', $et_divi);
	foreach (array_diff(glob("$cache_dir/*/*.js") ?: [], $cache_before) as $f) @unlink($f);
	foreach (array_diff($wpdb->get_col("SELECT term_taxonomy_id FROM $wpdb->term_taxonomy"), $terms_before) as $tt) {
		$t = $wpdb->get_row($wpdb->prepare("SELECT term_id, taxonomy FROM $wpdb->term_taxonomy WHERE term_taxonomy_id = %d", $tt));
		if ($t) wp_delete_term((int) $t->term_id, $t->taxonomy);
	}
}
$out['nonces'] = $GLOBALS['wau_nonces'] ?? [];
echo wp_json_encode($out);`;
function visual_builder_library() {
	const site = REF_SITE, host = REF_SITE.replace(/^https?:\/\//, '');
	const raw = refPhpTheme('Divi', VB_LIB_PHP, 'frontend', 'admin', VB_LIB_PRE);
	const { nonces, page } = JSON.parse(raw) as { nonces: Record<string, string>; page: { id: number; date_u: number } };
	const o = JSON.parse(raw) as Record<string, any>;
	for (const [pt, files] of Object.entries(o.files as Record<string, Record<string, string>>)) for (const [prefix, text] of Object.entries(files)) {
		const token = Object.keys(nonces).find(t => text.includes(t));
		if (token) throw new Error(`a nonce (${nonces[token]}) in the cached ${prefix} file for ${pt}`);
		files[prefix] = text.replaceAll(`http:${'\\/\\/'}${host}`, '{{siteurl_noproto}}').replaceAll(`${'\\/\\/'}${host}`, '{{siteurl_noproto}}');
		if (files[prefix].includes(host)) throw new Error(`the site's host left in the cached ${prefix} file for ${pt}`);
	}
	const url = `${site}${VB_LIB_URI}`;
	let dyn = String(o.dynamic);
	const json = (s: string) => JSON.stringify(s).slice(1, -1).replaceAll('/', '\\/');
	dyn = dyn.replaceAll(json(url), '{{current_url}}').replaceAll(json(url.replaceAll('&', '&#038;')), '{{current_url_esc}}')
		.replaceAll(json(encodeURIComponent(url)), '{{current_url_enc}}');
	// The item's own layout values (an "Add New Layout" section, made for page).
	const layout = '"layoutType":"section","layoutScope":"not_global","layoutLocation":"local","layoutBuiltFor":"page"';
	if (!dyn.includes(layout)) throw new Error("the dump item's layout values are not where expected");
	dyn = dyn.replace(layout, '"layoutType":"{{layout:type}}","layoutScope":"{{layout:scope}}","layoutLocation":"local","layoutBuiltFor":"{{layout:built_for}}"');
	dyn = dyn.replaceAll(VB_LIB_ITEM.title, '{{page:title}}').replaceAll(VB_LIB_ITEM.name, '{{page:name}}')
		.replaceAll(VB_LIB_ITEM.modified, '{{page:modified}}').replaceAll(VB_LIB_ITEM.date, '{{page:date}}')
		.replace(new RegExp(`"(postId|id|ID|post_id|postID|thumbnailId)":${page.id}(?=[,}])`, 'g'), '"$1":"{{page:id:int}}"')
		.replace(new RegExp(`"(postId|id|ID|post_id|postID)":"${page.id}"`, 'g'), '"$1":"{{page:id}}"')
		.replace(new RegExp(`([?&](?:#038;)?(?:post|p|page_id)=)${page.id}(?![0-9])`, 'g'), '$1{{page:id}}')
		.replace(new RegExp(`"date":${page.date_u}(?=[,}])`, 'g'), '"date":"{{page:date_u:int}}"')
		.replace(new RegExp(`(et_pb_split_track id=\\\\")${page.id}(\\\\")`, 'g'), '$1{{page:id}}$2')
		.replace(new RegExp(`"test_id":${page.id}(?=[,}])`, 'g'), '"test_id":"{{page:id:int}}"');
	for (const [token, action] of Object.entries(nonces)) dyn = dyn.replaceAll(token, `{{nonce:${action.replace(new RegExp(`_${page.id}$`), '_{{page:id}}')}}}`);
	dyn = dyn.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(encodeURIComponent(site), '{{siteurl_enc}}');
	for (const m of dyn.matchAll(new RegExp(`.{0,60}(?<![0-9])${page.id}(?![0-9]).{0,30}`, 'g'))) console.log(`dump item id ${page.id} left in the helpers? ${m[0]}`);
	if (dyn.includes(host) || dyn.includes('WauvbLibDump') || dyn.includes('wauvb-lib-dump')) throw new Error(`the dump host or item left in the dynamic helpers: ${dyn.slice(Math.max(0, dyn.search(new RegExp(`${host.replace('.', '\\.')}|WauvbLibDump|wauvb-lib-dump`)) - 100)).slice(0, 300)}`);
	o.dynamic = JSON.parse(dyn);
	let steps = JSON.stringify(o.steps);
	for (const [token, action] of Object.entries(nonces)) steps = steps.replaceAll(token, `{{nonce:${action}}}`);
	steps = steps.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}')
		.replaceAll(VB_LIB_ITEM.title, '{{page:title}}').replaceAll(VB_LIB_ITEM.name, '{{page:name}}');
	if (steps.includes(host)) throw new Error("the site's host left in the steps");
	o.steps = JSON.parse(steps);
	o.font_icon_fields = JSON.parse(JSON.stringify(o.font_icon_fields).replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}'));
	// What is the page's (visual-builder.json, npm run upstream visual-builder) is not kept: the cached files, the font icon fields
	// and the steps, but for the AI app's data (no site name for a post type other than a page, the item's post type), which the
	// port makes.
	const vb = JSON.parse(readFileSync(join(ROOT, 'src/wp-content/themes/Divi/includes/builder/frontend-builder/visual-builder.json'), 'utf8')) as Record<string, any>;
	if (JSON.stringify(o.files.et_pb_layout) !== JSON.stringify(vb.files.page)) throw new Error("the Library item's cached files are not the page's");
	if (JSON.stringify(o.font_icon_fields.et_pb_layout) !== JSON.stringify(vb.font_icon_fields.page)) throw new Error("the Library item's font icon fields are not the page's");
	if (JSON.stringify(o.steps.assets_main) !== JSON.stringify(vb.steps.assets_main)) throw new Error("the Library item's assets_main step is not the page's");
	const ai = (step: unknown, name: string, type: string) => JSON.stringify(step).replace(`\\"site_name\\":\\"${name}\\",\\"site_description\\":\\"\\",\\"page_name\\":\\"{{page:title}}\\",\\"post_type\\":\\"${type}\\"`, 'AI');
	if (ai(o.steps.enqueue_assets, '', 'et_pb_layout') !== ai(vb.steps.enqueue_assets, refPhp('admin', "echo get_bloginfo('name');").trim(), 'page')) throw new Error("the Library item's enqueue_assets step is not the page's (but for the AI app's data)");
	delete o.nonces; delete o.page; delete o.files; delete o.font_icon_fields; delete o.steps;
	const file = join(ROOT, 'src/wp-content/themes/Divi/includes/builder/frontend-builder/visual-builder-library.json');
	writeFileSync(file, JSON.stringify({ version: '4.27.6', dumped: true, ...o }) + '\n');
	console.log(`visual-builder-library.json: dynamic ${Object.keys(o.dynamic).length} keys (the files, font icon fields and steps are the page's)`);
}

// Divi's Dashboard (admin.php?page=et_onboarding, the onboarding app) -> src/wp-content/themes/Divi/onboarding/dashboard.json,
// for a site with no Elegant Themes account (the reference has none, and no network for Divi's API):
// - `i18n`: the onboarding app's strings (ET_Onboarding::get_onboarding_helpers()['i18n']); the rest of its data is ported.
// - `react`: what et_fb_enqueue_react() changes (Divi's React 16 registered over WordPress's), which ET_Onboarding::load_js runs.
// - `load`, `hooks_added.load`: the whole of the page's load- hook (ET_Onboarding::load_js), for checking the port against.
// - `theme_builder`: what et_theme_builder_enqueue_scripts registers, queues and changes on this page (the Theme Builder,
//   Library, Cloud and AI apps' data: the big blobs), run after load_js as admin_enqueue_scripts does; the values in it that
//   come from the site are placeholders the port fills in: {{json:blogname}} and {{json:site_description}} (the AI app's
//   site name and tagline), {{json:et_account}} (et_core_get_et_account()), {{json:site_domain}}; the site URL as
//   {{siteurl}} (and {{siteurl_json}} where a script's data escapes its slashes), nonces as {{nonce:<action>}}.
//   `theme_builder_inputs`: the AI app's et_get_option() values the dump was taken with (the port throws when they differ).
// - `footer`: what the callbacks these steps add to admin_footer print, as [priority, callback, html] in the order added
//   (wp_print_media_templates' html left empty: the port prints its own); `hooks_added` per step, and the page's
//   admin_enqueue_scripts callbacks in order (after its load- hook), to check the port's hook order against.
// Run as admin, with Divi as the theme for that run; `page` is set in the first admin_init callback (see the epanel dump).
const DASHBOARD_PRE = EPANEL_PRE.replaceAll('et_divi_options', 'et_onboarding');
const DASHBOARD_PHP = `
global $menu, $submenu, $_wp_submenu_nopriv, $_wp_menu_nopriv, $plugin_page, $hook_suffix, $pagenow;
if ($pagenow !== 'admin.php') { fwrite(STDERR, "pagenow is $pagenow, not admin.php\\n"); exit(1); }
$menu = $submenu = $_wp_submenu_nopriv = $_wp_menu_nopriv = [];
do_action('admin_menu', '');
$plugin_page = 'et_onboarding';
$hook_suffix = get_plugin_page_hook($plugin_page, 'admin.php');
set_current_screen($hook_suffix);
$out = ['hook' => $hook_suffix];
$had_translations = get_site_transient('available_translations') !== false;
$cbname = fn($cb) => is_string($cb['function']) ? $cb['function'] : (is_array($cb['function']) ? (is_object($cb['function'][0]) ? get_class($cb['function'][0]) : $cb['function'][0]) . '::' . $cb['function'][1] : 'closure');
$snap = function () {
	$o = [];
	foreach (['scripts' => wp_scripts(), 'styles' => wp_styles()] as $k => $d) foreach ($d->registered as $h => $r) $o[$k][$h] = [$r->src, $r->deps, $r->ver, $r->args, $r->extra];
	return $o;
};
$queue = fn() => ['scripts' => wp_scripts()->queue, 'styles' => wp_styles()->queue];
$callbacks = function () { $o = []; foreach ($GLOBALS['wp_filter'] as $hook => $h) foreach ($h->callbacks as $p => $cbs) foreach ($cbs as $id => $cb) $o["$hook|$p|$id"] = [$hook, $p, $cb]; return $o; };
$step = function (callable $fn) use ($snap, $queue, $callbacks, $cbname) {
	$before = $snap(); $q0 = $queue(); $c0 = $callbacks();
	$fn();
	$extra = []; $registered = ['scripts' => (object) [], 'styles' => (object) []];
	foreach ($snap() as $k => $hs) foreach ($hs as $h => [$src, $deps, $ver, $args, $e]) {
		$was = $before[$k][$h] ?? null;
		if (!$was) { $registered[$k]->$h = [$src, $deps, $ver, $args, (object) []]; $was = [null, null, null, null, []]; }
		elseif ([$src, $deps, $ver, $args] !== array_slice($was, 0, 4)) { $registered[$k]->$h = [$src, $deps, $ver, $args, (object) $e]; continue; }
		foreach ($e as $f => $v) if (($was[4][$f] ?? null) !== $v) $extra[$k][$h][$f] = $v;
	}
	$q = $queue();
	$added = array_diff_key($callbacks(), $c0);
	$hooks = [];
	foreach ($added as [$hook, $p, $cb]) $hooks[$hook][] = "$p " . $cbname($cb);
	return [['registered' => $registered, 'extra' => (object) $extra, 'queue' => ['scripts' => array_values(array_diff($q['scripts'], $q0['scripts'])), 'styles' => array_values(array_diff($q['styles'], $q0['styles']))]], (object) $hooks, $added];
};
$footer = function ($added) use ($cbname) {
	$o = [];
	foreach ($added as [$hook, $p, $cb]) {
		if ($hook !== 'admin_footer') continue;
		$name = $cbname($cb);
		if ($name === 'wp_print_media_templates') { $o[] = [$p, $name, '']; continue; }
		ob_start(); call_user_func($cb['function'], ''); $o[] = [$p, $name, ob_get_clean()];
	}
	return $o;
};
[$out['react'], $out['hooks_added']['react']] = $step(fn() => et_fb_enqueue_react());
[$out['load'], $out['hooks_added']['load'], $added_load] = $step(fn() => do_action("load-{$hook_suffix}"));
$out['admin_enqueue_scripts'] = [];
foreach ($GLOBALS['wp_filter']['admin_enqueue_scripts']->callbacks as $p => $cbs) foreach ($cbs as $cb) $out['admin_enqueue_scripts'][] = "$p " . $cbname($cb);
$helpers = ET_Onboarding::get_onboarding_helpers();
foreach ($helpers['i18n'] as $group => $strings) foreach ($strings as $k => $v) if (is_int($k)) { fwrite(STDERR, "i18n.$group has an integer key ($k)\\n"); exit(1); }
$out['i18n'] = $helpers['i18n'];
// wp-cli always loads the builder's framework, and with it the Divi Library, whose filter takes its own taxonomies out of
// the Theme Builder's settings; this page does not load the framework: the filter is not there.
remove_all_filters('et_theme_builder_template_settings_options_term_pages');
[$tb, $out['hooks_added']['theme_builder'], $added_tb] = $step(fn() => et_theme_builder_enqueue_scripts());
$out['footer'] = array_merge($footer($added_load), $footer($added_tb));
// The site's own values in the Theme Builder step's data, as placeholders.
$enc = fn($v) => wp_json_encode($v, JSON_HEX_TAG | JSON_UNESCAPED_SLASHES);
$tagline = get_bloginfo('description');
$home = wp_parse_url(get_site_url());
$swap = [
	'"site_name":' . $enc(get_bloginfo('name')) => '"site_name":{{json:blogname}}',
	'"site_description":' . $enc($tagline !== __('Just another WordPress site') ? $tagline : '') => '"site_description":{{json:site_description}}',
	'"site_domain":' . $enc(untrailingslashit($home['host'])) => '"site_domain":{{json:site_domain}}',
	$enc(et_core_get_et_account()) => '{{json:et_account}}',
];
$walk = function ($v) use (&$walk, $swap) {
	if (is_string($v)) return strtr($v, $swap);
	if (is_array($v)) return array_map($walk, $v);
	if (is_object($v)) { $o = new stdClass(); foreach ($v as $k => $x) $o->$k = $walk($x); return $o; }
	return $v;
};
$out['theme_builder'] = $walk($tb);
$out['theme_builder_inputs'] = [];
foreach (['et_ai_layout_heading_font', 'et_ai_layout_body_font', 'et_ai_layout_heading_font_color', 'et_ai_layout_body_font_color', 'et_ai_layout_primary_color',
	'et_ai_layout_secondary_color', 'et_ai_layout_site_description', 'font_color', 'header_color', 'body_font', 'heading_font'] as $name) $out['theme_builder_inputs'][$name] = et_get_option($name, '');
// (The apps' language lists cache wordpress.org's translations list: removed again if this run made it.)
if (!$had_translations) delete_site_transient('available_translations');
$out['nonces'] = $GLOBALS['wau_nonces'] ?? [];
echo wp_json_encode($out);`;
function divi_dashboard() {
	const site = REF_SITE;
	let text = refPhpTheme('Divi', DASHBOARD_PHP, 'admin', 'admin', DASHBOARD_PRE);
	const { nonces } = JSON.parse(text) as { nonces: Record<string, string> };
	for (const [token, action] of Object.entries(nonces)) text = text.replaceAll(token, `{{nonce:${action}}}`);
	// The site URL: as wp_json_encode writes it in this output (escaped slashes), and inside a script's data that escaped its
	// own slashes (written twice escaped here).
	text = text.replaceAll(site.replaceAll('/', '\\\\\\/'), '{{siteurl_json}}').replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}');
	const o = JSON.parse(text) as Record<string, unknown>;
	delete o.nonces;
	if (o.hook !== 'divi_page_et_onboarding') throw new Error(`the Dashboard's page hook is ${String(o.hook)}`);
	writeFileSync(join(ROOT, 'src/wp-content/themes/Divi/onboarding/dashboard.json'), JSON.stringify({ version: '4.27.6', ...o }) + '\n');
	console.log(`dashboard.json: hooks the steps add: ${JSON.stringify(o.hooks_added)}`);
}

// The block editor's data for a theme other than the reference's active one, per post type -> src/wp-includes/block-editor-themes.json
// (themes.<slug>.post / .page; edit-form-blocks.ts reads it while that theme is active): EDITOR_PHP run with <slug> as the
// theme for that run, on post 1 and on the first page, the theme's own admin_enqueue_scripts callbacks taken out (the port runs
// its own). Nonces are fixed tokens ({{nonce:<action>}}); run as admin only (a
// theme's editor data can depend on its own role settings, which the second-user check of `editor` would see as per-user).
//   npm run upstream editor-theme Divi
// The first page (by ID, not trashed or an auto-draft), read straight from the table: it is also needed before init.
const FIRST_PAGE = `(int) $GLOBALS['wpdb']->get_var("SELECT ID FROM " . $GLOBALS['wpdb']->posts . " WHERE post_type = 'page' AND post_status NOT IN ('trash', 'auto-draft') ORDER BY ID LIMIT 1")`;
const NONCE_PRE = `function wp_create_nonce($action = -1) { $n = substr(md5('waupress|' . $action), 0, 10); $GLOBALS['wau_nonces'][$n] = (string) $action; return $n; }`;
function editor_theme(slug: string) {
	const site = REF_SITE;
	const out: Record<string, unknown> = {};
	for (const type of ['post', 'page']) {
		const pick = type === 'post' ? '1' : FIRST_PAGE;
		// The theme's own admin_enqueue_scripts callbacks are the port's (each ported or dumped as its own step): taken out. Its
		// block editor callbacks stay (the block types it registers there are in the editor's settings); the port applies its
		// own step for the post after this dump's changes.
		const strip = `foreach (['admin_enqueue_scripts'] as $__h) { if (empty($GLOBALS['wp_filter'][$__h])) continue; foreach ($GLOBALS['wp_filter'][$__h]->callbacks as $__p => $__cbs) foreach ($__cbs as $__cb) { $__f = $__cb['function']; try { $__r = is_array($__f) ? new ReflectionMethod($__f[0], $__f[1]) : (is_string($__f) && str_contains($__f, '::') ? new ReflectionMethod($__f) : new ReflectionFunction($__f)); if (str_starts_with((string) $__r->getFileName(), get_template_directory())) remove_action($__h, $__f, $__p); } catch (Throwable $__e) {} } }`;
		const php = `$V = []; $__id = ${pick}; if (!$__id) { fwrite(STDERR, "no ${type} to dump\\n"); exit(1); }` + strip + EDITOR_PHP
			.replace("$post = get_post(1); $post_type = 'post'; $post_type_object = get_post_type_object('post');", `$post = get_post($__id); $post_type = '${type}'; $post_type_object = get_post_type_object('${type}');`)
			.replace("$typenow = 'post';", `$typenow = '${type}';`).replace("set_current_screen('post');", `set_current_screen('${type}');`)
			.replace("echo wp_json_encode($out);", "$out['post_id'] = $__id; $out['wau_nonces'] = $GLOBALS['wau_nonces'] ?? []; echo wp_json_encode($out);");
		// (on post.php from the start: a theme decides at init whether it is on an editing page, as Divi's integration does)
		const on_post_php = `$GLOBALS['wp_filter']['muplugins_loaded'][10][] = ['function' => function () { $_SERVER['PHP_SELF'] = '/wp-admin/post.php'; $GLOBALS['pagenow'] = 'post.php'; }, 'accepted_args' => 0];`;
		let text = refPhpTheme(slug, php, 'admin', 'admin', NONCE_PRE + on_post_php);
		const { wau_nonces, post_id } = JSON.parse(text) as { wau_nonces: Record<string, string>; post_id: number };
		for (const [token, action] of Object.entries(wau_nonces)) text = text.replaceAll(token, `{{nonce:${action.replace(new RegExp(`_${post_id}$`), '_{{post}}')}}}`);
		text = text.replaceAll(`\\"post\\":{\\"id\\":${post_id},`, '\\"post\\":{\\"id\\":{{post}},');
		const gs = /"gs_id":(\d+)/.exec(text)?.[1];
		if (gs) text = text.replaceAll(`global-styles\\/${gs}"`, 'global-styles\\/{{global_styles_id}}"');
		// wp-cli's PHP has no HEIC support in its image editor; the web server's PHP (which the pages come from) has it.
		text = text.replaceAll(',\\"heic_upload_error\\":true', '');
		const o = JSON.parse(text.replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}')) as Record<string, unknown>;
		for (const k of ['nonces', 'gs_id', 'rest', 'wau_nonces', 'post_id']) delete o[k];
		// (mceViewL10n's shortcodes are as wp-cli has them: with the builder's modules, which it always loads; a page that does not
		// load them takes them out, BlockEditorIntegration.ts)
		if (o.theme !== slug) throw new Error(`the editor dump ran with ${String(o.theme)}, not ${slug}`);
		out[type] = o;
	}
	const file = join(ROOT, 'src/wp-includes/block-editor-themes.json');
	const all = JSON.parse(readFileSync(file, 'utf8')) as { version: string; themes: Record<string, unknown> };
	all.version = readLock().wordpress;
	all.themes[slug] = out;
	writeFileSync(file, JSON.stringify(all) + '\n');
	console.log(`block-editor-themes.json: ${slug} (post, page)`);
}

// Divi's parts of the block editor screen (post.php) -> src/wp-content/themes/Divi/includes/builder/feature/block-editor-integration.json,
// per post type (post 1; the first page), each run as post.php?post=<id>&action=edit from the start (Divi decides at init
// that it is on an editing page: ET_Builder_Block_Editor_Integration::init_hooks), as admin, Divi the theme for the run:
// - `init`: what is registered, changed and queued by the time the page's own code runs (et_builder_load_library() at init,
//   and the rest of init), as the difference from script-loader.json; WordPress's own queued handles left out.
// - `types.<type>.gutenberg`: ET_Builder_Block_Editor_Integration::enqueue_block_editor_assets (the "Use Divi Builder"
//   bundle and its data, the Cloud app); `types.<type>.ai`: et_ai_admin_enqueue_scripts() (the backend builder is on after an
//   activation: the AI app; et_bfb_settings is taken as an activation leaves it). The post's own values are holes the port fills: {{json:post_id}}, {{json:post_type}},
//   {{json:vb_url}}, {{json:builder_used}}, {{json:content_widths}} (Divi's et_gb_content_widths), {{json:et_account}}, and in the AI app's data
//   {{json:page_name}}, {{json:blogname}}, {{json:site_description}}; the site URL {{siteurl}} / {{siteurl_json}}, nonces
//   {{nonce:<action>}}.
// - `footer`: what the callbacks these steps add to admin_footer print; `hooks_added`; the admin_enqueue_scripts callbacks in order.
function divi_editor_php(type: string) {
	const pick = type === 'post' ? '1' : FIRST_PAGE;
	return {
		pre: NONCE_PRE + `
$GLOBALS['wp_filter']['muplugins_loaded'][10][] = ['function' => function () { $_SERVER['PHP_SELF'] = '/wp-admin/post.php'; $GLOBALS['pagenow'] = 'post.php'; $_GET['action'] = 'edit'; }, 'accepted_args' => 0];
$GLOBALS['wp_filter']['pre_option_et_bfb_settings'][10][] = ['function' => fn() => ['enable_bfb' => 'on', 'toggle_bfb' => 'on'], 'accepted_args' => 0];
$GLOBALS['wp_filter']['plugins_loaded'][PHP_INT_MIN][] = ['function' => function () { $_GET['post'] = $_REQUEST['post'] = (string) ${pick}; $_SERVER['REQUEST_URI'] = '/wp-admin/post.php?post=' . $_GET['post'] . '&action=edit'; }, 'accepted_args' => 0];`,
		php: `
global $post, $post_type, $hook_suffix, $pagenow, $typenow;
if ($pagenow !== 'post.php' || empty($_GET['post'])) { fwrite(STDERR, "not on post.php\\n"); exit(1); }
$snap = function () {
	$o = [];
	foreach (['scripts' => wp_scripts(), 'styles' => wp_styles()] as $k => $d) foreach ($d->registered as $h => $r) $o[$k][$h] = [$r->src, $r->deps, $r->ver, $r->args, $r->extra];
	return $o;
};
$queue = fn() => ['scripts' => wp_scripts()->queue, 'styles' => wp_styles()->queue];
$out = ['init' => ['all' => $snap(), 'queue' => $queue()]];
$post = get_post((int) $_GET['post']); setup_postdata($post); $post_type = $typenow = $post->post_type; $hook_suffix = 'post.php';
set_current_screen($post_type); get_current_screen()->is_block_editor(true);
$cbname = fn($cb) => is_string($cb['function']) ? $cb['function'] : (is_array($cb['function']) ? (is_object($cb['function'][0]) ? get_class($cb['function'][0]) : $cb['function'][0]) . '::' . $cb['function'][1] : 'closure');
$callbacks = function () { $o = []; foreach ($GLOBALS['wp_filter'] as $hook => $h) foreach ($h->callbacks as $p => $cbs) foreach ($cbs as $id => $cb) $o["$hook|$p|$id"] = [$hook, $p, $cb]; return $o; };
$step = function (callable $fn) use ($snap, $queue, $callbacks, $cbname) {
	$before = $snap(); $q0 = $queue(); $c0 = $callbacks();
	$fn();
	$extra = []; $registered = ['scripts' => (object) [], 'styles' => (object) []];
	foreach ($snap() as $k => $hs) foreach ($hs as $h => [$src, $deps, $ver, $args, $e]) {
		$was = $before[$k][$h] ?? null;
		if (!$was) { $registered[$k]->$h = [$src, $deps, $ver, $args, (object) []]; $was = [null, null, null, null, []]; }
		elseif ([$src, $deps, $ver, $args] !== array_slice($was, 0, 4)) { $registered[$k]->$h = [$src, $deps, $ver, $args, (object) $e]; continue; }
		foreach ($e as $f => $v) if (($was[4][$f] ?? null) !== $v) $extra[$k][$h][$f] = $v;
	}
	$q = $queue();
	$added = array_diff_key($callbacks(), $c0);
	$hooks = [];
	foreach ($added as [$hook, $p, $cb]) $hooks[$hook][] = "$p " . $cbname($cb);
	return [['registered' => $registered, 'extra' => (object) $extra, 'queue' => ['scripts' => array_values(array_diff($q['scripts'], $q0['scripts'])), 'styles' => array_values(array_diff($q['styles'], $q0['styles']))]], (object) $hooks, $added];
};
$footer = function ($added) use ($cbname) {
	$o = [];
	foreach ($added as [$hook, $p, $cb]) { if ($hook !== 'admin_footer') continue; ob_start(); call_user_func($cb['function'], ''); $o[] = [$p, $cbname($cb), ob_get_clean()]; }
	return $o;
};
$integration = null;
foreach ($GLOBALS['wp_filter']['enqueue_block_editor_assets']->callbacks[4] ?? [] as $cb) if (is_array($cb['function']) && $cb['function'][0] instanceof ET_Builder_Block_Editor_Integration) $integration = $cb['function'][0];
if (!$integration) { fwrite(STDERR, "Divi's enqueue_block_editor_assets is not hooked\\n"); exit(1); }
$out['admin_enqueue_scripts'] = [];
foreach ($GLOBALS['wp_filter']['admin_enqueue_scripts']->callbacks as $p => $cbs) foreach ($cbs as $cb) $out['admin_enqueue_scripts'][] = "$p " . $cbname($cb);
$had_translations = get_site_transient('available_translations') !== false;
[$gutenberg, $out['hooks_added']['gutenberg'], $added_g] = $step(fn() => $integration->enqueue_block_editor_assets());
[$code_snippets, $out['hooks_added']['code_snippets']] = $step(fn() => et_code_snippets_admin_enqueue_scripts('post.php'));
[$ai, $out['hooks_added']['ai'], $added_ai] = $step(fn() => et_ai_admin_enqueue_scripts());
$out['footer'] = array_merge($footer($added_g), $footer($added_ai));
if (!$had_translations) delete_site_transient('available_translations');
// The post's own values, as holes.
$enc = fn($v) => wp_json_encode($v, JSON_HEX_TAG | JSON_UNESCAPED_SLASHES);
$tagline = get_bloginfo('description');
$is_page = 'page' === $post->post_type;
$updates = get_site_option('et_automatic_updates_options', []);
$account = ['et_username' => $updates['username'] ?? '', 'et_api_key' => $updates['api_key'] ?? '', 'status' => get_site_option('et_account_status', 'not_active')];
$swap = [
	'"helpers":{"postID":' . $enc($post->ID) . ',"postType":' . $enc($post->post_type) . ',' => '"helpers":{"postID":{{json:post_id}},"postType":{{json:post_type}},',
	'"vbUrl":' . $enc(et_fb_get_vb_url()) => '"vbUrl":{{json:vb_url}}',
	'"builderUsed":' . $enc(et_pb_is_pagebuilder_used($post->ID)) => '"builderUsed":{{json:builder_used}}',
	'"contentWidths":' . $enc(apply_filters('et_gb_content_widths', ['default' => null, 'current' => get_post_meta($post->ID, '_et_gb_content_width', true), 'min' => 320, 'max' => 2880])) => '"contentWidths":{{json:content_widths}}',
	'"page_name":' . $enc(get_the_title()) . ',"post_type":' . $enc(get_post_type()) => '"page_name":{{json:page_name}},"post_type":{{json:post_type}}',
	'"site_name":' . $enc($is_page ? get_bloginfo('name') : '') => '"site_name":{{json:blogname}}',
	'"site_description":' . $enc($is_page && $tagline !== __('Just another WordPress site') ? $tagline : '') => '"site_description":{{json:site_description}}',
	$enc($account) => '{{json:et_account}}',
];
$walk = function ($v) use (&$walk, $swap) {
	if (is_string($v)) return strtr($v, $swap);
	if (is_array($v)) return array_map($walk, $v);
	if (is_object($v)) { $o = new stdClass(); foreach ($v as $k => $x) $o->$k = $walk($x); return $o; }
	return $v;
};
$out['gutenberg'] = $walk($gutenberg); $out['ai'] = $walk($ai); $out['code_snippets'] = $walk($code_snippets);
// The scripts' translations (wp_set_script_translations: WP_Scripts->textdomain, not an extra field), as printed.
$out['translations'] = [];
foreach (wp_scripts()->registered as $h => $r) if (!empty($r->textdomain)) { $t = wp_scripts()->print_translations($h, false); if ($t) $out['translations'][$h] = $t; }
$out['post_id'] = $post->ID;
$out['wau_nonces'] = $GLOBALS['wau_nonces'] ?? [];
echo wp_json_encode($out);`,
	};
}
function divi_editor() {
	const site = REF_SITE;
	const core = JSON.parse(readFileSync(join(ROOT, 'src/wp-includes/script-loader.json'), 'utf8')) as Record<'scripts' | 'styles', Record<string, [unknown, unknown, unknown, unknown, Record<string, unknown>]>>;
	const result: Record<string, unknown> = { version: '4.27.6', types: {} };
	for (const type of ['post', 'page']) {
		const { pre, php } = divi_editor_php(type);
		let text = refPhpTheme('Divi', php, 'admin', 'admin', pre);
		const { wau_nonces, post_id } = JSON.parse(text) as { wau_nonces: Record<string, string>; post_id: number };
		for (const [token, action] of Object.entries(wau_nonces)) text = text.replaceAll(token, `{{nonce:${action.replace(new RegExp(`_${post_id}$`), '_{{post}}')}}}`);
		text = text.replaceAll(site.replaceAll('/', '\\\\\\/'), '{{siteurl_json}}').replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}');
		const o = JSON.parse(text) as Record<string, any>;
		// The translations go with the step that registered their script, as an extra field the port prints.
		for (const [h, t] of Object.entries((o.translations ?? {}) as Record<string, string>)) {
			for (const step of [o.gutenberg, o.ai, o.code_snippets]) if (step.registered.scripts[h]) ((step.extra.scripts ??= {})[h] ??= {}).translations = t;
		}
		(result.types as Record<string, unknown>)[type] = { gutenberg: o.gutenberg, code_snippets: o.code_snippets, ai: o.ai, footer: o.footer };
		result.hooks_added = { ...(result.hooks_added as object ?? {}), [type]: o.hooks_added };
		result.admin_enqueue_scripts = o.admin_enqueue_scripts;
		// init: the registry at the start as the difference from WordPress's own; its queue without admin-bar's.
		const init = { registered: { scripts: {}, styles: {} } as Record<string, Record<string, unknown>>, extra: { scripts: {}, styles: {} } as Record<string, Record<string, Record<string, unknown>>>, queue: { scripts: [] as string[], styles: [] as string[] } };
		for (const k of ['scripts', 'styles'] as const) {
			for (const [h, [src, deps, ver, args, ex]] of Object.entries(o.init.all[k] as Record<string, [unknown, unknown, unknown, unknown, Record<string, unknown>]>)) {
				const known = core[k][h];
				if (!known) { init.registered[k][h] = [src, deps, ver, args, ex]; continue; }
				for (const [f, v] of Object.entries(ex ?? {})) {
					if (known[4]?.dynamic && (known[4].dynamic as string[]).includes(f)) continue;
					if (JSON.stringify(known[4]?.[f]) !== JSON.stringify(v)) (init.extra[k][h] ??= {})[f] = v;
				}
			}
			init.queue[k] = (o.init.queue[k] as string[]).filter(h => !core[k][h]); // WordPress's own (common, admin-bar) come with every admin page
		}
		if (type === 'post') result.init = init;
		else if (JSON.stringify(result.init) !== JSON.stringify(init)) console.log('note: the init registry differs between a post and a page (the post\'s kept)');
	}
	writeFileSync(join(ROOT, 'src/wp-content/themes/Divi/includes/builder/feature/block-editor-integration.json'), JSON.stringify(result) + '\n');
	console.log(`block-editor-integration.json: hooks the steps add: ${JSON.stringify(result.hooks_added)}`);
}

// Divi with its "Enable Classic Editor" on (here ?et_classic_editor, as ET_Builder_Classic_Editor reads it) and the backend
// builder on: post.php of a builder page (the first page, made one for the run by a get_post_metadata filter: nothing is
// written) in WordPress's classic screen -> src/wp-content/themes/Divi/includes/builder/feature/classic-editor.json:
// - `bfb`: what et_pb_admin_scripts_styles registers, queues and changes there (the backend builder's assets: et_bfb_enqueue_scripts,
//   the builder's main assets, Open Sans, the secondary CSS bundles), and the hooks it adds callbacks to; `bfb_unused` and
//   `hooks_added_unused`: the same for the page not using the builder (et_bfb_enqueue_scripts only), and `rich_unused` its rich
//   editors' footer (no wp_enqueue_editor() there: editor_js alone).
// - `simple_buttons`: the quicktags buttons script et_init_shortcodes prints (et_add_simple_buttons, without the quicktags
//   script it prints first); `advanced_buttons`: the script et_advanced_buttons prints on edit_page_form.
// - To check the port's hook order against: the screen's admin_enqueue_scripts and admin_footer callbacks.
function divi_classic() {
	const site = REF_SITE;
	const pre = NONCE_PRE + `
$GLOBALS['wp_filter']['muplugins_loaded'][10][] = ['function' => function () { $_SERVER['PHP_SELF'] = '/wp-admin/post.php'; $GLOBALS['pagenow'] = 'post.php'; $_GET['action'] = 'edit'; $_GET['et_classic_editor'] = '1'; }, 'accepted_args' => 0];
$GLOBALS['wp_filter']['pre_option_et_bfb_settings'][10][] = ['function' => fn() => ['enable_bfb' => 'on', 'toggle_bfb' => 'on'], 'accepted_args' => 0];
$GLOBALS['wp_filter']['plugins_loaded'][PHP_INT_MIN][] = ['function' => function () { $_GET['post'] = $_REQUEST['post'] = (string) ${FIRST_PAGE}; $_SERVER['REQUEST_URI'] = '/wp-admin/post.php?post=' . $_GET['post'] . '&action=edit&et_classic_editor=1'; }, 'accepted_args' => 0];
$GLOBALS['wp_filter']['get_post_metadata'][10][] = ['function' => fn($v, $id, $key) => ($key === '_et_pb_use_builder' && (string) $id === $_GET['post']) ? 'on' : $v, 'accepted_args' => 3];`;
	const php = `
global $post, $post_type, $hook_suffix, $pagenow, $typenow;
if ($pagenow !== 'post.php' || empty($_GET['post'])) { fwrite(STDERR, "not on post.php\\n"); exit(1); }
$snap = function () {
	$o = [];
	foreach (['scripts' => wp_scripts(), 'styles' => wp_styles()] as $k => $d) foreach ($d->registered as $h => $r) $o[$k][$h] = [$r->src, $r->deps, $r->ver, $r->args, $r->extra];
	return $o;
};
$queue = fn() => ['scripts' => wp_scripts()->queue, 'styles' => wp_styles()->queue];
$post = get_post((int) $_GET['post']); setup_postdata($post); $post_type = $typenow = $post->post_type; $hook_suffix = 'post.php';
set_current_screen($post_type); get_current_screen()->is_block_editor(false);
if (et_core_is_gutenberg_enabled()) { fwrite(STDERR, "the block editor is on\\n"); exit(1); }
if (!et_builder_bfb_enabled()) { fwrite(STDERR, "the backend builder is off\\n"); exit(1); }
$cbname = fn($cb) => is_string($cb['function']) ? $cb['function'] : (is_array($cb['function']) ? (is_object($cb['function'][0]) ? get_class($cb['function'][0]) : $cb['function'][0]) . '::' . $cb['function'][1] : 'closure');
$callbacks = function () { $o = []; foreach ($GLOBALS['wp_filter'] as $hook => $h) foreach ($h->callbacks as $p => $cbs) foreach ($cbs as $id => $cb) $o["$hook|$p|$id"] = [$hook, $p, $cb]; return $o; };
$step = function (callable $fn) use ($snap, $queue, $callbacks, $cbname) {
	$before = $snap(); $q0 = $queue(); $c0 = $callbacks();
	$fn();
	$extra = []; $registered = ['scripts' => (object) [], 'styles' => (object) []];
	foreach ($snap() as $k => $hs) foreach ($hs as $h => [$src, $deps, $ver, $args, $e]) {
		$was = $before[$k][$h] ?? null;
		if (!$was) { $registered[$k]->$h = [$src, $deps, $ver, $args, (object) []]; $was = [null, null, null, null, []]; }
		elseif ([$src, $deps, $ver, $args] !== array_slice($was, 0, 4)) { $registered[$k]->$h = [$src, $deps, $ver, $args, (object) $e]; continue; }
		foreach ($e as $f => $v) if (($was[4][$f] ?? null) !== $v) $extra[$k][$h][$f] = $v;
	}
	$q = $queue();
	$hooks = [];
	foreach (array_diff_key($callbacks(), $c0) as [$hook, $p, $cb]) $hooks[$hook][] = "$p " . $cbname($cb);
	return [['registered' => $registered, 'extra' => (object) $extra, 'queue' => ['scripts' => array_values(array_diff($q['scripts'], $q0['scripts'])), 'styles' => array_values(array_diff($q['styles'], $q0['styles']))]], (object) $hooks];
};
$out = [];
foreach (['admin_enqueue_scripts', 'admin_footer', 'admin_head', 'edit_page_form', 'edit_form_after_title', 'edit_form_after_editor'] as $hook) {
	$out['callbacks'][$hook] = [];
	foreach ($GLOBALS['wp_filter'][$hook]->callbacks ?? [] as $p => $cbs) foreach ($cbs as $cb) $out['callbacks'][$hook][] = "$p " . $cbname($cb);
}
// The admin_enqueue_scripts callbacks before Divi's, as the page runs them (the fonts and the core assets they queue decide
// what et_pb_admin_scripts_styles adds), then its own as the step.
// (the Code Snippets app's callback recorded as its own step, code_snippets; the et_builder portability's assets are not
// run, as the page does not show that portability: wp-cli always loads the builder framework)
foreach ($GLOBALS['wp_filter']['admin_enqueue_scripts']->callbacks as $p => $cbs) foreach ($cbs as $cb) {
	$name = $cbname($cb);
	if ($name === 'et_pb_admin_scripts_styles') break 2;
	if ($name === 'ET_Core_Portability::assets') continue;
	$call = fn() => call_user_func_array($cb['function'], array_slice(['post.php'], 0, (int) $cb['accepted_args']));
	if ($name === 'et_code_snippets_admin_enqueue_scripts') { [$out['code_snippets'], $out['hooks_added_code_snippets']] = $step($call); continue; }
	$call();
}
[$out['bfb'], $out['hooks_added']] = $step(fn() => et_pb_admin_scripts_styles('post.php'));
// et_add_simple_buttons() prints the quicktags script first (wp_print_scripts): marked done for this capture
wp_scripts()->done[] = 'quicktags';
ob_start(); et_add_simple_buttons(); $out['simple_buttons'] = ob_get_clean();
ob_start(); et_advanced_buttons(); $out['advanced_buttons'] = ob_get_clean();
// The editors in a browser WordPress gives rich editing (TinyMCE): edit-form-advanced.php's editor for the post, the comment
// reply box's, then what _WP_Editors prints after the footer scripts (the default editor settings and TinyMCE's scripts; the
// link dialog and the editors' settings). The post's body classes in TinyMCE's settings become a hole.
add_filter('user_can_richedit', '__return_true', PHP_INT_MAX);
ob_start();
et_init_shortcodes(); // (admin_head ran before the body: its TinyMCE buttons and plugin)
wp_editor($post->post_content, 'content', ['_content_editor_dfw' => true, 'drag_drop_upload' => true, 'editor_height' => 300, 'tinymce' => ['resize' => false, 'wp_autoresize_on' => true, 'add_unload_trigger' => false]]);
wp_editor('', 'replycontent', ['media_buttons' => false, 'tinymce' => false, 'quicktags' => ['buttons' => 'strong,em,link,block,del,ins,img,ul,ol,li,code,close']]);
ob_end_clean();
// (the page not using the builder: no wp_enqueue_editor(), so no default editor scripts; editor_js prints TinyMCE's scripts)
if (empty($GLOBALS['wau_no_default_editor'])) { ob_start(); _WP_Editors::print_default_editor_scripts(); $out['rich']['default_scripts'] = ob_get_clean(); }
else $out['rich']['default_scripts'] = '';
ob_start(); _WP_Editors::editor_js(); $out['rich']['editor_js'] = ob_get_clean();
$body_class = 'content post-type-' . $post->post_type . ' post-status-' . $post->post_status . ' page-template-default locale-en-us';
if (substr_count($out['rich']['editor_js'], 'body_class:"' . $body_class . '"') !== 1) { fwrite(STDERR, "the post's body classes are not where expected\n"); exit(1); }
$out['rich']['editor_js'] = str_replace('body_class:"' . $body_class . '"', 'body_class:"{{body_class}}"', $out['rich']['editor_js']);
// (wpautop: ! has_blocks() of the post's content, and indent its opposite)
$autop = has_blocks($post->post_content) ? 'wpautop:false,indent:true' : 'wpautop:true,indent:false';
if (substr_count($out['rich']['editor_js'], $autop) !== 1) { fwrite(STDERR, "wpautop is not where expected\n"); exit(1); }
$out['rich']['editor_js'] = str_replace($autop, 'wpautop:{{wpautop}},indent:{{indent}}', $out['rich']['editor_js']);
$out['wau_nonces'] = $GLOBALS['wau_nonces'] ?? [];
echo wp_json_encode($out);`;
	const run = (pre: string) => {
		let text = refPhpTheme('Divi', php, 'admin', 'admin', pre);
		const { wau_nonces } = JSON.parse(text) as { wau_nonces: Record<string, string> };
		for (const [token, action] of Object.entries(wau_nonces)) text = text.replaceAll(token, `{{nonce:${action}}}`);
		text = text.replaceAll(site.replaceAll('/', '\\\\\\/'), '{{siteurl_json}}').replaceAll(site.replaceAll('/', '\\/'), '{{siteurl}}').replaceAll(site, '{{siteurl}}');
		const o = JSON.parse(text) as Record<string, unknown>;
		delete o.wau_nonces;
		return o;
	};
	const o = run(pre);
	// The same page not using the builder (its "Use The Divi Builder" button: the backend builder's scripts only, et_bfb_enqueue_scripts)
	const off = run(pre.replace("? 'on' : $v", "? 'off' : $v") + "\n$GLOBALS['wau_no_default_editor'] = true;");
	o.bfb_unused = off.bfb; o.hooks_added_unused = off.hooks_added;
	// and its rich editors' footer: _WP_Editors::editor_js alone (TinyMCE's scripts and the link dialog in it)
	o.rich_unused = { editor_js: (off.rich as { editor_js: string }).editor_js };
	writeFileSync(join(ROOT, 'src/wp-content/themes/Divi/includes/builder/feature/classic-editor.json'), JSON.stringify({ version: '4.27.6', ...o }) + '\n');
	console.log(`classic-editor.json: hooks the step adds: ${JSON.stringify(o.hooks_added)}`);
}

// The Shortcode API against WordPress: tests/fixtures/shortcodes/cases.json through do_shortcode, shortcode_parse_atts and
// shortcode_unautop with one test shortcode ([echo], which prints what it was given) -> tests/fixtures/shortcodes/php.json.
// The parsed attributes are [key, value] pairs, so their order (names and positions as written) survives JSON.
// Divi's Customizer CSS (et_divi_add_customizer_css) for each option set in tests/fixtures/divi/customizer-cases.json:
// et_divi replaced by the set, in a preview (forced inline, so the existing et-cache file is not reused), the CSS as
// ET_Core_PageResource keeps it -> tests/fixtures/divi/customizer-css.json.
function divi_customizer_css() {
	const cases = readFileSync(join(ROOT, 'tests/fixtures/divi/customizer-cases.json'), 'utf8');
	const out = refPhpTheme('Divi', `$_GET['et_pb_preview_nonce'] = '1'; $out = [];
		foreach (json_decode(${JSON.stringify(cases)}, true) as $opts) {
			$GLOBALS['et_theme_options'] = null; $GLOBALS['wp_filter']['pre_option_et_divi'] = null;
			add_filter('pre_option_et_divi', fn() => $opts);
			et_divi_add_customizer_css();
			$resource = et_core_page_resource_get('divi', 'customizer-preview', 'global');
			$out[] = $resource->get_data('inline');
			$resource->data = [];
		}
		echo wp_json_encode($out, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);`, 'frontend');
	writeFileSync(join(ROOT, 'tests/fixtures/divi/customizer-css.json'), out + '\n');
	console.log(`tests/fixtures/divi/customizer-css.json: ${JSON.parse(out).length} cases`);
}

function shortcodes() {
	const cases = readFileSync(join(ROOT, 'tests/fixtures/shortcodes/cases.json'), 'utf8');
	const out = refPhp('admin', `add_shortcode('echo', function ($a, $c, $t) { return '{' . wp_json_encode([$a, $c, $t]) . '}'; });
		$out = []; foreach (json_decode(${JSON.stringify(cases)}) as $x) $out[] = ['do_shortcode' => do_shortcode($x), 'shortcode_parse_atts' => array_map(fn($k, $v) => [(string) $k, $v], array_keys($a = shortcode_parse_atts($x)), $a), 'shortcode_unautop' => shortcode_unautop("<p>$x</p>")];
		echo wp_json_encode($out, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);`);
	writeFileSync(join(ROOT, 'tests/fixtures/shortcodes/php.json'), out + '\n');
	console.log(`tests/fixtures/shortcodes/php.json: ${JSON.parse(out).length} cases`);
}

// A fresh install's options and content (wp_install + wp_install_defaults), from the reference.
// Left out: per-site values (URLs, title, admin email), caches (transients, rewrite rules, cron) and
// random salts. Dates become {{now}} / {{now_gmt}}, the site URL {{siteurl}}.
const SKIP_OPTIONS = /^(_site_transient_|_transient_)|^(siteurl|home|blogname|admin_email|admin_email_lifespan|cron|rewrite_rules|user_count|wp_random_base|recently_edited)$/;
const RESET_OPTIONS: Record<string, string> = { users_can_register: '0' }; // the tests switch these
function defaults() {
	const out = JSON.parse(refPhp('admin', `global $wpdb; $q = fn($s) => $wpdb->get_results($s, ARRAY_A);
		echo json_encode([
			'options' => $q("SELECT option_name, option_value, autoload FROM wp_options ORDER BY option_id"),
			'posts' => $q("SELECT * FROM wp_posts WHERE ID <= 3 ORDER BY ID"),
			'postmeta' => $q("SELECT post_id, meta_key, meta_value FROM wp_postmeta WHERE post_id <= 3 ORDER BY meta_id"),
			'comments' => $q("SELECT * FROM wp_comments WHERE comment_ID = 1"),
			'terms' => $q("SELECT * FROM wp_terms WHERE term_id = 1"),
			'term_taxonomy' => $q("SELECT * FROM wp_term_taxonomy WHERE term_taxonomy_id = 1"),
			'term_relationships' => $q("SELECT * FROM wp_term_relationships WHERE term_taxonomy_id = 1 AND object_id <= 3"),
		]);`)) as Record<string, Record<string, string>[]>;
	out.options = out.options.filter(o => !SKIP_OPTIONS.test(o.option_name))
		.map(o => ({ ...o, option_value: RESET_OPTIONS[o.option_name] ?? o.option_value }));
	const dated = (row: Record<string, string>) => Object.fromEntries(Object.entries(row).map(([k, v]) =>
		[k, /_date_gmt$|_modified_gmt$/.test(k) ? '{{now_gmt}}' : /_date$|_modified$/.test(k) ? '{{now}}' : v]));
	for (const t of ['posts', 'comments']) out[t] = out[t].map(dated);
	const json = JSON.stringify({ version: readLock().wordpress, ...out }, null, 1).replaceAll(REF_SITE, '{{siteurl}}');
	writeFileSync(join(ROOT, 'schema/defaults.json'), json + '\n');
	console.log(`schema/defaults.json: ${out.options.length} options, ${out.posts.length} posts, ${out.comments.length} comment`);
}

// CLI only when run directly (tools/todo.ts imports the scan helpers above).
const [cmd, x, y] = process.argv.slice(2);
if (!process.argv[1]?.endsWith('upstream.ts')) { /* imported */ }
else if (cmd === 'fetch' && x) await fetchRelease(x);
else if (cmd === 'assets') assets();
else if (cmd === 'diff' && x && y) diff(x, y);
else if (cmd === 'lock' && x) await lock(x);
else if (cmd === 'registry') registry();
else if (cmd === 'defaults') defaults();
else if (cmd === 'editor') editor();
else if (cmd === 'frontend') frontend();
else if (cmd === 'media') media();
else if (cmd === 'settings') settings();
else if (cmd === 'themes') themes();
else if (cmd === 'theme-json') theme_json();
else if (cmd === 'theme-rest') theme_rest();
else if (cmd === 'site-editor') site_editor();
else if (cmd === 'customize') customize();
else if (cmd === 'widgets') widgets();
else if (cmd === 'theme' && x) theme(x);
else if (cmd === 'theme-pack' && x) theme_pack(x);
else if (cmd === 'shortcodes') shortcodes();
else if (cmd === 'divi-customizer-css') divi_customizer_css();
else if (cmd === 'epanel') epanel();
else if (cmd === 'role-editor') role_editor();
else if (cmd === 'divi-library') divi_library();
else if (cmd === 'theme-builder') theme_builder();
else if (cmd === 'visual-builder') visual_builder();
else if (cmd === 'visual-builder-tb') visual_builder_tb();
else if (cmd === 'visual-builder-library') visual_builder_library();
else if (cmd === 'bina-fields') bina_fields();
else if (cmd === 'bina-backgrounds') bina_backgrounds();
else if (cmd === 'divi-dashboard') divi_dashboard();
else if (cmd === 'editor-theme' && x) editor_theme(x);
else if (cmd === 'divi-editor') divi_editor();
else if (cmd === 'divi-classic') divi_classic();
else console.log('usage: upstream fetch <ver> | assets | diff <from> <to> | lock <ver> | registry | defaults | editor | frontend | media | settings | themes | theme-json | theme-rest | site-editor | customize | widgets | theme <zip> | shortcodes | divi-customizer-css | epanel | role-editor | divi-library | visual-builder | visual-builder-tb | bina-fields | bina-backgrounds | divi-dashboard | editor-theme <slug> | divi-editor | divi-classic | theme-builder');
