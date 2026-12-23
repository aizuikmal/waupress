// ← wp-includes/class-wp-theme-json-resolver.php: theme.json from its four origins (WordPress's defaults, the
// blocks, the theme, the user's Site Editor styles) merged into one WP_Theme_JSON.
// The theme's files are read from the theme folder (public/); what its PHP registers (block styles, theme
// supports) comes from src/wp-includes/themes.json. The building is kept apart from the reading
// (ThemeSource), so the specs can check it against WordPress with the files from disk.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { WP } from '../wp-settings';
import data from './theme-json.json' with { type: 'json' };
import manifest from './themes.json' with { type: 'json' };
import { array_replace_recursive, empty, is_array, isset, WP_Theme_JSON, type BlockStyle, type ThemeJsonEnv } from './class-wp-theme-json';
import { get_all_registered } from './class-wp-block-type-registry';
import { _wp_array_set, _wp_to_kebab_case, current_time_mysql } from './functions';
import { sanitize_title } from './formatting';

type Tree = any;
type Installed = { block_styles: Record<string, Record<string, BlockStyle>> | []; supports: Record<string, unknown>; style_files: string[] };
const THEMES = manifest.themes as unknown as Record<string, Installed>;

// What the resolver reads for a theme: its theme.json and the JSON files under styles/.
export type ThemeSource = { slug: string; siteurl: string; theme_json: Tree | null; style_files: Record<string, Tree> };

// The theme's block types and block styles (WP_Block_Type_Registry, WP_Block_Styles_Registry), once per theme.
const envs = new Map<string, ThemeJsonEnv>();
export function theme_env(slug: string): ThemeJsonEnv {
	if (!envs.has(slug)) {
		const styles = THEMES[slug]?.block_styles;
		envs.set(slug, { blocks: get_all_registered(), block_styles: Array.isArray(styles) || !styles ? {} : styles });
	}
	return envs.get(slug)!;
}

// @ports wp-includes/class-wp-theme-json-resolver.php WP_Theme_JSON_Resolver::get_core_data 7.2 (English: translate() changes nothing)
export const get_core_data = (env: ThemeJsonEnv) => new WP_Theme_JSON(data.core, 'default', env);

// @ports wp-includes/class-wp-theme-json-resolver.php WP_Theme_JSON_Resolver::get_block_data 7.2
export function get_block_data(env: ThemeJsonEnv) {
	const config: Tree = { version: WP_Theme_JSON.LATEST_SCHEMA };
	for (const t of env.blocks) {
		if (isset(t.supports?.__experimentalStyle)) _wp_array_set(config, ['styles', 'blocks', t.name], remove_json_comments(structuredClone(t.supports.__experimentalStyle)));
		if (isset(t.supports?.spacing?.blockGap?.__experimentalDefault) && !isset(config.styles?.blocks?.[t.name]?.spacing?.blockGap)) {
			// The block's default gap shows in the layout styles; the null keeps the place in the tree.
			_wp_array_set(config, ['styles', 'blocks', t.name, 'spacing', 'blockGap'], null);
		}
	}
	return new WP_Theme_JSON(config, 'blocks', env);
}
function remove_json_comments(input: Tree): Tree {
	if (!is_array(input)) return input;
	delete input['//'];
	for (const k of Object.keys(input)) if (is_array(input[k])) input[k] = remove_json_comments(input[k]);
	return input;
}

// @ports wp-includes/class-wp-theme-json-resolver.php WP_Theme_JSON_Resolver::get_style_variations 7.2
// @ports wp-includes/class-wp-theme-json-resolver.php WP_Theme_JSON_Resolver::style_variation_has_scope 7.2
export function get_style_variations(src: ThemeSource, env: ThemeJsonEnv, scope: 'theme' | 'block' = 'theme'): Tree[] {
	const out: Tree[] = [];
	for (const path of Object.keys(src.style_files).sort()) {
		const decoded = src.style_files[path];
		if (!is_array(decoded)) continue;
		if (scope === 'block' ? !isset(decoded.blockTypes) : isset(decoded.blockTypes)) continue;
		const variation = new WP_Theme_JSON(decoded, 'theme', env).get_raw_data();
		if (empty(variation.title)) variation.title = path.split('/').pop()!.replace(/\.json$/, '');
		out.push(variation);
	}
	return out;
}

// @ports wp-includes/class-wp-theme-json-resolver.php WP_Theme_JSON_Resolver::get_theme_data 7.2 (no parent themes: the installed themes have none)
export function get_theme_data(src: ThemeSource, env: ThemeJsonEnv, options: { with_supports?: boolean } = {}): WP_Theme_JSON {
	let theme_json_data = src.theme_json ?? { version: WP_Theme_JSON.LATEST_SCHEMA };
	// wp_register_block_style_variations_from_theme_json_partials ran when the block styles were dumped.
	const variations = get_style_variations(src, env, 'block');
	theme_json_data = inject_variations_from_block_style_variation_files(theme_json_data, variations);
	theme_json_data = inject_variations_from_block_styles_registry(theme_json_data, env.block_styles);
	const theme = new WP_Theme_JSON(theme_json_data, 'theme', env);
	if (options.with_supports === false) return theme;
	// The theme's supports as editor settings (get_classic_theme_supports_block_editor_settings): a theme with a
	// theme.json takes nothing else from them.
	const supports = THEMES[src.slug]?.supports ?? {};
	const support = (f: string) => supports[f] ?? false;
	const current = (f: string) => { const v = support(f); return Array.isArray(v) ? v[0] ?? false : v; };
	const classic: Tree = {
		disableCustomColors: support('disable-custom-colors'), disableCustomFontSizes: support('disable-custom-font-sizes'), disableCustomGradients: support('disable-custom-gradients'),
		disableLayoutStyles: support('disable-layout-styles'), enableCustomLineHeight: support('custom-line-height'), enableCustomSpacing: support('custom-spacing'), enableCustomUnits: support('custom-units'),
	};
	for (const [k, f] of [['colors', 'editor-color-palette'], ['fontSizes', 'editor-font-sizes'], ['gradients', 'editor-gradient-presets'], ['spacingSizes', 'editor-spacing-sizes']]) {
		if (current(f) !== false) classic[k] = current(f);
	}
	const with_supports = new WP_Theme_JSON(WP_Theme_JSON.get_from_editor_settings(classic), 'theme', env);
	with_supports.merge(theme);
	return with_supports;
}

// @ports wp-includes/class-wp-theme-json-resolver.php WP_Theme_JSON_Resolver::inject_variations_from_block_style_variation_files 7.2
function inject_variations_from_block_style_variation_files(data: Tree, variations: Tree[]): Tree {
	if (empty(variations)) return data;
	data = structuredClone(data);
	for (const v of variations) {
		if (empty(v.styles) || empty(v.blockTypes)) continue;
		const name = v.slug ?? _wp_to_kebab_case(v.title);
		for (const block_type of Object.values(v.blockTypes) as string[]) {
			let styles = v.styles;
			const top = data.styles?.variations?.[name] ?? [];
			if (!empty(top)) styles = array_replace_recursive(styles, top);
			const block_level = data.styles?.blocks?.[block_type]?.variations?.[name] ?? [];
			if (!empty(block_level)) styles = array_replace_recursive(styles, block_level);
			v.styles = styles;
			_wp_array_set(data, ['styles', 'blocks', block_type, 'variations', name], styles);
		}
	}
	return data;
}
// @ports wp-includes/class-wp-theme-json-resolver.php WP_Theme_JSON_Resolver::inject_variations_from_block_styles_registry 7.2
function inject_variations_from_block_styles_registry(data: Tree, registry: Record<string, Record<string, BlockStyle>>): Tree {
	data = structuredClone(data);
	for (const [block_type, variations] of Object.entries(registry)) {
		for (const [name, variation] of Object.entries(variations)) {
			if (empty(variation.style_data)) continue;
			let style_data = variation.style_data;
			const top = data.styles?.variations?.[name] ?? [];
			if (!empty(top)) style_data = array_replace_recursive(style_data, top);
			const block_level = data.styles?.blocks?.[block_type]?.variations?.[name] ?? [];
			if (!empty(block_level)) style_data = array_replace_recursive(style_data, block_level);
			_wp_array_set(data, ['styles', 'blocks', block_type, 'variations', name], style_data);
		}
	}
	return data;
}

// @ports wp-includes/class-wp-theme-json-resolver.php WP_Theme_JSON_Resolver::get_user_data 7.2 (the post_content of the user's global styles post)
export function get_user_data(post_content: string | null, env: ThemeJsonEnv): WP_Theme_JSON {
	let config: Tree = {};
	if (post_content !== null) {
		let decoded: Tree = null;
		try { decoded = JSON.parse(post_content); } catch { return new WP_Theme_JSON({}, 'custom', env); }
		if (is_array(decoded) && decoded.isGlobalStylesUserThemeJSON) {
			delete decoded.isGlobalStylesUserThemeJSON;
			config = decoded;
		}
	}
	return new WP_Theme_JSON(config, 'custom', env);
}

export type Origins = { core: WP_Theme_JSON; blocks: WP_Theme_JSON; theme: WP_Theme_JSON; user: WP_Theme_JSON };
// @ports wp-includes/class-wp-theme-json-resolver.php WP_Theme_JSON_Resolver::get_merged_data 7.2
export function get_merged_data(o: Origins, env: ThemeJsonEnv, origin: 'default' | 'blocks' | 'theme' | 'custom' = 'custom'): WP_Theme_JSON {
	const result = new WP_Theme_JSON({ version: WP_Theme_JSON.LATEST_SCHEMA }, 'theme', env);
	result.merge(o.core);
	if (origin !== 'default') result.merge(o.blocks);
	if (origin === 'theme' || origin === 'custom') result.merge(o.theme);
	if (origin === 'custom') result.merge(o.user);
	return result;
}

const MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml' };
// @ports wp-includes/class-wp-theme-json-resolver.php WP_Theme_JSON_Resolver::get_resolved_theme_uris 7.2
export function get_resolved_theme_uris(tree: WP_Theme_JSON, src: Pick<ThemeSource, 'slug' | 'siteurl'>) {
	const out: { name: string; href: string; target: string; type?: string }[] = [];
	const d = tree.get_raw_data();
	const add = (url: unknown, target: string) => {
		if (typeof url !== 'string' || !url.startsWith('file:./')) return;
		const file = url.replace('file:./', '');
		const r: { name: string; href: string; target: string; type?: string } = { name: url, href: `${src.siteurl}/wp-content/themes/${src.slug}/${file}`, target };
		const type = MIME[file.split('.').pop()!.toLowerCase()];
		if (type) r.type = type;
		out.push(r);
	};
	add(d.styles?.background?.backgroundImage?.url, 'styles.background.backgroundImage.url');
	for (const [name, block] of Object.entries(d.styles?.blocks ?? {}) as [string, any][]) add(block?.background?.backgroundImage?.url, `styles.blocks.${name}.background.backgroundImage.url`);
	return out;
}
// @ports wp-includes/class-wp-theme-json-resolver.php WP_Theme_JSON_Resolver::resolve_theme_file_uris 7.2
export function resolve_theme_file_uris(tree: WP_Theme_JSON, src: Pick<ThemeSource, 'slug' | 'siteurl'>, env: ThemeJsonEnv): WP_Theme_JSON {
	const urls = get_resolved_theme_uris(tree, src);
	if (!urls.length) return tree;
	const d = structuredClone(tree.get_raw_data());
	for (const u of urls) _wp_array_set(d, u.target.split('.'), u.href);
	const out = new WP_Theme_JSON(d, 'theme', env);
	out.global_settings_source = tree.global_settings_source;
	return out;
}

// ---- The request's theme.json: read once per request (the theme's files once per Worker) ----

const sources = new Map<string, Promise<ThemeSource>>();
function theme_source(wp: WP, slug: string): Promise<ThemeSource> {
	const key = `${wp.siteurl}|${slug}`;
	if (!sources.has(key)) {
		const read = async (path: string) => {
			const res = await wp.env.ASSETS.fetch(new Request(`${wp.siteurl}/wp-content/themes/${slug}/${path}`));
			if (!res.ok) return null;
			try { return JSON.parse(await res.text()); } catch { return null; }
		};
		sources.set(key, (async () => {
			const style_files: Record<string, Tree> = {};
			for (const f of THEMES[slug]?.style_files ?? []) style_files[f] = await read(`styles/${f}`);
			return { slug, siteurl: wp.siteurl, theme_json: await read('theme.json'), style_files };
		})());
	}
	return sources.get(key)!;
}
const statics = new Map<string, { core: WP_Theme_JSON; blocks: WP_Theme_JSON; theme: WP_Theme_JSON; theme_only: WP_Theme_JSON; base: WP_Theme_JSON }>();

export type ResolvedThemeJson = {
	src: ThemeSource; env: ThemeJsonEnv; origins: Origins; theme_only: WP_Theme_JSON;
	base: WP_Theme_JSON;          // core + blocks + theme, the same for every request
	user_content: string | null;  // the user's global styles post, as saved
	merged: Partial<Record<'default' | 'blocks' | 'theme' | 'custom', WP_Theme_JSON>>;
};
const loaded = new WeakMap<WP, Promise<ResolvedThemeJson>>();
// The active theme's theme.json and the user's styles, for this request.
export function wp_theme_json(wp: WP): Promise<ResolvedThemeJson> {
	if (!loaded.has(wp)) loaded.set(wp, (async () => {
		const slug = wp.options.get('stylesheet') ?? '';
		const src = await theme_source(wp, slug);
		const env = theme_env(slug);
		const key = `${wp.siteurl}|${slug}`;
		if (!statics.has(key)) {
			const core = get_core_data(env), blocks = get_block_data(env), theme = get_theme_data(src, env);
			statics.set(key, { core, blocks, theme, theme_only: get_theme_data(src, env, { with_supports: false }), base: get_merged_data({ core, blocks, theme, user: new WP_Theme_JSON({}, 'custom', env) }, env, 'theme') });
		}
		const s = statics.get(key)!;
		const post = await wp.db.prepare(`SELECT p.post_content FROM wp_posts p JOIN wp_term_relationships r ON r.object_id = p.ID JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id
			JOIN wp_terms t ON t.term_id = tt.term_id WHERE p.post_type = 'wp_global_styles' AND p.post_status = 'publish' AND tt.taxonomy = 'wp_theme' AND t.name = ? ORDER BY p.post_date DESC LIMIT 1`)
			.bind(slug).first<{ post_content: string }>();
		const user_content = post?.post_content ?? null;
		return { src, env, origins: { core: s.core, blocks: s.blocks, theme: s.theme, user: get_user_data(user_content, env) }, theme_only: s.theme_only, base: s.base, user_content, merged: {} };
	})());
	return loaded.get(wp)!;
}
// @ports wp-includes/global-styles-and-settings.php wp_clean_theme_json_cache 7.2 (after the user's styles are saved)
export const wp_clean_theme_json_cache = (wp: WP) => { loaded.delete(wp); };

// The merged tree for an origin, built once per request.
// The 'custom' tree is the theme's (built once per Worker) with the user's styles merged on top: the same result.
export function merged_data(r: ResolvedThemeJson, origin: 'default' | 'blocks' | 'theme' | 'custom' = 'custom'): WP_Theme_JSON {
	if (origin === 'theme') return r.merged.theme ??= r.base;
	if (origin === 'custom') return r.merged.custom ??= (() => { const m = r.base.clone(); m.merge(r.origins.user); return m; })();
	return r.merged[origin] ??= get_merged_data(r.origins, r.env, origin);
}

// @ports wp-includes/class-wp-theme-json-resolver.php WP_Theme_JSON_Resolver::get_user_data_from_wp_global_styles 7.2 (create_post)
// @ports wp-includes/class-wp-theme-json-resolver.php WP_Theme_JSON_Resolver::get_user_global_styles_post_id 7.2
export async function get_user_global_styles_post_id(wp: WP, stylesheet = wp.options.get('stylesheet') ?? ''): Promise<number> {
	const name = `wp-global-styles-${encodeURIComponent(stylesheet)}`;
	const found = await wp.db.prepare("SELECT p.ID FROM wp_posts p JOIN wp_term_relationships r ON r.object_id = p.ID JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id JOIN wp_terms t ON t.term_id = tt.term_id WHERE p.post_type = 'wp_global_styles' AND p.post_status = 'publish' AND tt.taxonomy = 'wp_theme' AND t.name = ? ORDER BY p.post_date DESC LIMIT 1")
		.bind(stylesheet).first<{ ID: number }>();
	if (found) return found.ID;
	if (!wp.user) return 0;
	const now = current_time_mysql();
	const res = await wp.db.prepare(`INSERT INTO wp_posts (post_author, post_date, post_date_gmt, post_content, post_title, post_excerpt, post_status, comment_status, ping_status, post_name, post_modified, post_modified_gmt, post_type, to_ping, pinged, post_content_filtered, guid)
		VALUES (?, ?, ?, ?, 'Custom Styles', '', 'publish', 'closed', 'closed', ?, ?, ?, 'wp_global_styles', '', '', '', '')`)
		.bind(wp.user.ID, now, now, '{"version": 3, "isGlobalStylesUserThemeJSON": true }', name, now, now).run();
	const id = res.meta.last_row_id;
	await wp.db.prepare('UPDATE wp_posts SET guid = ? WHERE ID = ?').bind(`${wp.siteurl}/?p=${id}`, id).run();
	let term = await wp.db.prepare("SELECT tt.term_taxonomy_id tt FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = 'wp_theme' AND t.name = ?").bind(stylesheet).first<{ tt: number }>();
	if (!term) {
		// wp_set_post_terms( …, array( $stylesheet ), 'wp_theme' ): a new term named after the theme, its slug sanitize_title()'d
		const t = await wp.db.prepare('INSERT INTO wp_terms (name, slug, term_group) VALUES (?, ?, 0)').bind(stylesheet, sanitize_title(stylesheet)).run();
		const tt = await wp.db.prepare("INSERT INTO wp_term_taxonomy (term_id, taxonomy, description, parent, count) VALUES (?, 'wp_theme', '', 0, 0)").bind(t.meta.last_row_id).run();
		term = { tt: tt.meta.last_row_id };
	}
	await wp.db.prepare('INSERT INTO wp_term_relationships (object_id, term_taxonomy_id, term_order) VALUES (?, ?, 0)').bind(id, term.tt).run();
	await wp.db.prepare('UPDATE wp_term_taxonomy SET count = count + 1 WHERE term_taxonomy_id = ?').bind(term.tt).run();
	return id;
}
