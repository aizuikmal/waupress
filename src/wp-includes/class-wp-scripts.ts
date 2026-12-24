// ← wp-includes/class-wp-scripts.php, class-wp-styles.php, class-wp-dependencies.php, functions.wp-scripts.php
// Enqueue scripts and styles by handle; print them in dependency order with WordPress's exact tags.
// What is registered comes from src/wp-includes/script-loader.json (npm run upstream registry).
import registry from './script-loader.json' with { type: 'json' };
import front from './front-end.json' with { type: 'json' };
import themes from './themes.json' with { type: 'json' };
import type { WP } from '../wp-settings';
import { wp_create_nonce } from './pluggable';
import { esc_attr } from '../html';
import { esc_url } from './formatting';
import { apply_filters_sync } from './plugin';
import { theme_shortcode_tags } from './shortcodes';

export type Entry = [src: string | boolean, deps: string[], ver: string | false | null, args: unknown, extra: Extra];
type Extra = { translations?: string; data?: string; before?: (string | false)[]; after?: (string | false)[]; group?: number; strategy?: string; fetchpriority?: string; dynamic?: string[]; module_dependencies?: { id: string }[]; path?: string; inlined_src?: string };
type Kind = 'scripts' | 'styles';
type Module = { src: string; version: string | false | null; dependencies: { id: string; import?: string }[]; in_footer?: boolean; fetchpriority?: string };
const FRONT = front as unknown as { theme: string; registered: Record<Kind, Record<string, Entry>> };
const REG = registry as unknown as { default_version: string; modules: Record<string, Module> } & Record<Kind, Record<string, Entry>>;

// Per request: what is queued, what was printed, and inline code added by the page.
export type Assets = Record<Kind, { queue: string[]; done: Set<string> }> & {
	data: Map<string, string>;             // handle -> localized "var x = {...};" (wp_localize_script)
	before: Map<string, string[]>;         // handle -> inline code printed before it
	after: Map<string, string[]>;          // script handle -> inline code printed after it
	style_after: Map<string, string[]>;    // style handle -> inline CSS printed after it
	override: Record<Kind, Map<string, Extra>>; // what a page changed in a handle's registered extra (replaces those fields)
	modules: string[];                     // enqueued script modules
	modules_done: string[];                // script modules printed
	registered: Record<Kind, Map<string, Entry>>; // handles the page registered itself
};
export const new_assets = (): Assets => ({
	scripts: { queue: [], done: new Set() }, styles: { queue: [], done: new Set() },
	data: new Map(), before: new Map(), after: new Map(), style_after: new Map(),
	override: { scripts: new Map(), styles: new Map() }, modules: [], modules_done: [], registered: { scripts: new Map(), styles: new Map() },
});

// A handle's registered extra with the page's changes (localized data, inline code, group) applied.
// A handle as registered: in the registry, or by the page (wp_register_script while it prepared).
const reg = (wp: WP, kind: Kind, h: string): Entry | undefined => wp.assets.registered[kind].get(h) ?? REG[kind][h];
// A script as registered ($wp_scripts->registered[ $handle ]), or undefined.
export const wp_registered_script = (wp: WP, h: string) => reg(wp, 'scripts', h);
export const extra_of = (wp: WP, kind: Kind, h: string): Extra => ({ ...reg(wp, kind, h)![4], ...wp.assets.override[kind].get(h) });

// @ports wp-includes/functions.wp-scripts.php wp_script_is 7.2 ('enqueued': queued, or a dependency of something queued)
export function wp_script_is_enqueued(wp: WP, handle: string): boolean {
	const seen = new Set<string>();
	const walk = (h: string): boolean => {
		if (h === handle) return true;
		if (seen.has(h)) return false;
		seen.add(h);
		return (reg(wp, 'scripts', h)?.[1] ?? []).some(walk);
	};
	return wp.assets.scripts.queue.some(walk);
}

// @ports wp-includes/functions.wp-scripts.php wp_register_script 7.2 (a handle the registry does not have)
export const wp_register = (wp: WP, kind: Kind, handle: string, entry: Entry) => { wp.assets.registered[kind].set(handle, entry); };

// @ports wp-includes/general-template.php wp_dependencies_unique_hosts 7.2 (the queued handles' other hosts)
export function wp_dependencies_unique_hosts(wp: WP): string[] {
	const hosts: string[] = [];
	for (const kind of ['scripts', 'styles'] as const) {
		for (const h of wp.assets[kind].queue) {
			const src = reg(wp, kind, h)?.[0];
			const host = typeof src === 'string' && /^(https?:)?\/\//.test(src) ? new URL(src, 'http://x').hostname : '';
			if (host && !hosts.includes(host) && host !== wp.url.hostname) hosts.push(host);
		}
	}
	return hosts;
}

// @ports wp-includes/functions.wp-scripts.php wp_register_script 7.2 (in the footer: group 1; a handle registered already stays)
export function wp_register_script(wp: WP, handle: string, src: string | false, deps: string[] = [], ver: string | false | null = false, in_footer = false) {
	if (!reg(wp, 'scripts', handle)) wp_register(wp, 'scripts', handle, [src, deps, ver, null, in_footer ? { group: 1 } : {}]);
}
// @ports wp-includes/functions.wp-styles.php wp_register_style 7.2 (a handle registered already stays)
export function wp_register_style(wp: WP, handle: string, src: string | false, deps: string[] = [], ver: string | false | null = false, media = 'all') {
	if (!reg(wp, 'styles', handle)) wp_register(wp, 'styles', handle, [src, deps, ver, media, {}]);
}
// @ports wp-includes/functions.wp-styles.php wp_deregister_style 7.2 (what the page registered)
export const wp_deregister_style = (wp: WP, handle: string) => { wp.assets.registered.styles.delete(handle); };

// The page's changes to registered handles, as WordPress makes them while it prepares the page
// (wp_localize_script, wp_add_inline_script/style on registered handles): `fields` replace the registered ones.
export function wp_override_extra(wp: WP, kind: Kind, handle: string, fields: Extra) {
	wp.assets.override[kind].set(handle, { ...wp.assets.override[kind].get(handle), ...fields });
}

const enqueue = (queue: string[], handles: string[]) => { for (const h of handles) if (!queue.includes(h)) queue.push(h); };
// @ports wp-includes/functions.wp-scripts.php wp_enqueue_script 7.2
export const wp_enqueue_script = (wp: WP, ...handles: string[]) => enqueue(wp.assets.scripts.queue, handles);
// @ports wp-includes/functions.wp-styles.php wp_enqueue_style 7.2
export const wp_enqueue_style = (wp: WP, ...handles: string[]) => enqueue(wp.assets.styles.queue, handles);
// @ports wp-includes/functions.wp-styles.php wp_dequeue_style 7.2
// @ports wp-includes/functions.wp-scripts.php wp_dequeue_script 7.2
export const wp_dequeue = (wp: WP, kind: Kind, handles: string[]) => { wp.assets[kind].queue = wp.assets[kind].queue.filter(h => !handles.includes(h)); };

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', hellip: '\u2026', lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201c', rdquo: '\u201d', larr: '\u2190', rarr: '\u2192', ndash: '\u2013', mdash: '\u2014' };
export const html_entity_decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
	e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : NAMED[e] ?? m);

// @ports wp-includes/functions.wp-scripts.php wp_localize_script 7.2
// @ports wp-includes/class-wp-scripts.php WP_Scripts::localize 7.2 (top-level scalars become entity-decoded strings)
export function wp_localize_script(wp: WP, handle: string, name: string, data: unknown) {
	const scalar = (v: unknown) => (typeof v === 'string' ? html_entity_decode(v) : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? (v ? '1' : '') : v);
	if (data && typeof data === 'object' && !Array.isArray(data)) data = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, scalar(v)]));
	const prev = wp.assets.data.get(handle);
	// wp_json_encode( $l10n, JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ): non-ASCII as \uXXXX, < and > as hex.
	const json = JSON.stringify(data).replace(/[\u0080-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')).replace(/</g, '\\u003C').replace(/>/g, '\\u003E');
	wp.assets.data.set(handle, (prev ? prev + '\n' : '') + `var ${name} = ${json};`);
}

// @ports wp-includes/functions.wp-scripts.php wp_add_inline_script 7.2
export function wp_add_inline_script(wp: WP, handle: string, code: string, position: 'before' | 'after' = 'after') {
	const map = position === 'before' ? wp.assets.before : wp.assets.after;
	map.set(handle, [...(map.get(handle) ?? []), code]);
}

// @ports wp-includes/functions.wp-styles.php wp_add_inline_style 7.2
export function wp_add_inline_style(wp: WP, handle: string, css: string) {
	if (!css) return; // WP_Styles::add_inline_style
	wp.assets.style_after.set(handle, [...(wp.assets.style_after.get(handle) ?? []), css]);
}

// @ports wp-includes/class-wp-dependencies.php WP_Dependencies::all_deps 7.2
// Queue order with dependencies first. A dependency of a head script moves to the head.
function all_deps(wp: WP, kind: Kind, queue: string[]): { order: string[]; group: Map<string, number> } {
	const order: string[] = [], group = new Map<string, number>(), seen = new Set<string>();
	const visit = (h: string, parentGroup: number | null) => {
		const r = reg(wp, kind, h);
		if (!r) return;
		const own = kind === 'scripts' && (r[3] === 1 || extra_of(wp, kind, h).group === 1) ? 1 : 0;
		const g = parentGroup === null ? own : Math.min(own, parentGroup);
		if (seen.has(h)) {
			if (g < group.get(h)!) { group.set(h, g); for (const d of r[1]) visit(d, g); }
			return;
		}
		seen.add(h);
		group.set(h, g);
		for (const d of r[1]) visit(d, g);
		order.push(h);
	};
	for (const h of queue) visit(h, null);
	return { order, group };
}

const url = (wp: WP, src: string, ver: string | false | null) => {
	const base = src.startsWith('/') ? wp.siteurl + src : src.replace('{{siteurl}}', wp.siteurl);
	const v = ver === false ? REG.default_version : ver;
	if (v === null) return base;
	// add_query_arg(): a fragment (from the first '#', as in an escaped "&#038;" left in a src) stays at the end
	const hash = base.indexOf('#');
	const [head, frag] = hash < 0 ? [base, ''] : [base.slice(0, hash), base.slice(hash)];
	return `${head}${head.includes('?') ? '&' : '?'}ver=${encodeURIComponent(v)}${frag}`;
};
// Registry placeholders: {{siteurl}} and {{nonce:<action>}}.
const fill = (wp: WP, s: string) => s.replaceAll('{{siteurl}}', wp.siteurl)
	.replace(/\{\{nonce:([\w-]+)\}\}/g, (_, action: string) => wp_create_nonce(wp, action));

// Inline code that depends on the user, as WordPress prints it (the registry marks these "dynamic").
const uid = (wp: WP) => wp.user?.ID ?? 0;
// The registered shortcodes: WordPress's own, then the active theme's.
const SHORTCODES = (wp: WP) => ['wp_caption', 'caption', 'gallery', 'playlist', 'audio', 'video', 'embed', ...theme_shortcode_tags(wp)];
const DYNAMIC: Record<string, { data?: (wp: WP) => string; after?: (wp: WP) => string }> = {
	// @ports wp-includes/script-loader.php wp_just_in_time_script_localization 7.2 (mce-view: the registered shortcodes)
	'mce-view': { data: wp => `var mceViewL10n = ${JSON.stringify({ shortcodes: SHORTCODES(wp) })};` },
	'word-count': { data: wp => `var wordCountL10n = ${JSON.stringify({ type: 'words', shortcodes: SHORTCODES(wp) })};` },
	// wp_just_in_time_script_localization (autosave: AUTOSAVE_INTERVAL, the blog's id)
	'autosave': { data: () => `var autosaveL10n = ${JSON.stringify({ autosaveInterval: '60', blog_id: '1' })};` },
	// @ports wp-includes/script-loader.php wp_default_scripts 7.2 (userSettings, userProfileL10n, persistence)
	'utils': { data: wp => `var userSettings = ${JSON.stringify({ url: '/', uid: String(uid(wp)), time: String(Math.floor(Date.now() / 1000)), secure: '' })};` },
	'user-profile': { data: wp => { const id = parseInt(wp.url.searchParams.get('user_id') ?? '', 10) || 0; return `var userProfileL10n = ${JSON.stringify({ user_id: String(id), nonce: wp_create_nonce(wp, `reset-password-for-${id}`) })};`; } },
	'wp-data': { after: wp => `( function() {\n\tvar userId = ${uid(wp)};\n\tvar storageKey = "WP_DATA_USER_" + userId;\n\twp.data\n\t\t.use( wp.data.plugins.persistence, { storageKey: storageKey } );\n} )();` },
	'wp-preferences': { after: wp => `( function() {\n\t\t\t\tvar serverData = ${JSON.stringify(wp.persisted_preferences ?? '')};\n\t\t\t\tvar userId = "${uid(wp)}";\n\t\t\t\tvar persistenceLayer = wp.preferencesPersistence.__unstableCreatePersistenceLayer( serverData, userId );\n\t\t\t\tvar preferencesStore = wp.preferences.store;\n\t\t\t\twp.data.dispatch( preferencesStore ).setPersistenceLayer( persistenceLayer );\n\t\t\t} ) ();` },
};
// @ports wp-includes/script-loader.php wp_just_in_time_script_localization 7.2 (run again: a wp_print_scripts() call made while the
// head prints fires wp_print_scripts once more, so the three localizations are added a second time)
export function wp_just_in_time_script_localization_again(wp: WP) {
	for (const h of ['autosave', 'mce-view', 'word-count']) {
		const data = DYNAMIC[h]?.data?.(wp);
		if (data) wp.assets.data.set(h, [wp.assets.data.get(h), data].filter(Boolean).join('\n'));
	}
}
const block = (id: string, code: string) => `<script id="${id}">\n${code}\n//# sourceURL=${id}\n</script>\n`;

// @ports wp-includes/class-wp-scripts.php WP_Scripts::do_item 7.2
function script_tag(wp: WP, h: string): string {
	const [src, , ver] = reg(wp, 'scripts', h)!;
	const extra = extra_of(wp, 'scripts', h);
	const dyn = DYNAMIC[h];
	// WP_Scripts::localize appends to the data the script was registered with.
	const data = [extra.data ? fill(wp, extra.data) : dyn?.data?.(wp) ?? '', wp.assets.data.get(h) ?? ''].filter(Boolean).join('\n');
	const before = [...(extra.before ?? []).filter(Boolean) as string[], ...(wp.assets.before.get(h) ?? [])];
	const after = [...(extra.after ?? []).filter(Boolean) as string[], ...(dyn?.after ? [dyn.after(wp)] : []), ...(wp.assets.after.get(h) ?? [])];
	const extra_block = data ? block(`${h}-js-extra`, data) : '';
	let out = '';
	// WP_Scripts::print_translations (wp_set_script_translations): as a dump recorded it (inside the tag script_loader_tag gets)
	if (extra.translations) out += block(`${h}-js-translations`, fill(wp, extra.translations));
	if (before.length) out += block(`${h}-js-before`, before.map(c => fill(wp, c)).join('\n'));
	let src_attr = '';
	if (typeof src === 'string' && src) {
		// wp_get_script_tag: the attributes in name order.
		src_attr = url(wp, src, ver); // (esc_url_raw( get_src() ): what script_loader_tag gets)
		const attrs: Record<string, string | true> = { src: esc_url(src_attr), id: `${h}-js` }; // (do_item: esc_url( $src ))
		if (extra.strategy) { attrs[extra.strategy] = true; attrs['data-wp-strategy'] = extra.strategy; }
		const valid = (p: unknown) => (['high', 'low', 'auto'].includes(String(p)) ? String(p) : 'auto');
		const own = valid(extra.fetchpriority);
		// @ports wp-includes/class-wp-scripts.php WP_Scripts::get_highest_fetchpriority_with_dependents 7.2 (direct dependents)
		const rank = { low: 0, auto: 1, high: 2 } as Record<string, number>;
		let actual = own;
		for (const d of wp.assets.scripts.queue) if (reg(wp, 'scripts', d)?.[1].includes(h)) { const p = valid(extra_of(wp, 'scripts', d).fetchpriority); if (rank[p] > rank[actual]) actual = p; }
		if (actual !== 'auto') attrs.fetchpriority = actual;
		if (own !== actual) attrs['data-wp-fetchpriority'] = own;
		// wp_sanitize_script_attributes(): the values esc_attr()'d.
		out += `<script ${Object.keys(attrs).sort().map(k => (attrs[k] === true ? k : `${k}="${esc_attr(attrs[k] as string)}"`)).join(' ')}></script>\n`;
	}
	if (after.length) out += block(`${h}-js-after`, after.map(c => fill(wp, c)).join('\n'));
	// script_loader_tag: the localized data prints first, the filter gets the inline scripts and the tag of a script with a src.
	return extra_block + (src_attr ? apply_filters_sync(wp, 'script_loader_tag', out, h, src_attr) : out);
}

// @ports wp-includes/class-wp-styles.php WP_Styles::do_item 7.2
function style_tag(wp: WP, h: string): string {
	const [registered_src, , ver, args] = reg(wp, 'styles', h)!;
	const extra = extra_of(wp, 'styles', h);
	const src = extra.inlined_src ? false : registered_src;
	// 'colors' is the user's admin color scheme (wp_style_loader_src).
	const href = h === 'colors' ? `/wp-admin/css/colors/${wp.admin_color}/colors.min.css` : src;
	const media = typeof args === 'string' ? args : 'all';
	let out = '';
	if (typeof href === 'string' && href) {
		const full = esc_url(url(wp, href, ver)); // _css_href: esc_url
		out = apply_filters_sync(wp, 'style_loader_tag', `<link rel='stylesheet' id='${h}-css' href='${full}' media='${media}' />\n`, h, full, media);
	}
	const after = [...(extra.after ?? []).filter(Boolean) as string[], ...(wp.assets.style_after.get(h) ?? [])].map(c => fill(wp, c));
	// One inline style that is the inlined file: its URL is the sourceURL; otherwise the handle's.
	if (after.length) out += `<style id="${h}-inline-css">\n${after.join('\n')}\n/*# sourceURL=${after.length === 1 && extra.inlined_src ? fill(wp, extra.inlined_src) : `${h}-inline-css`} */\n</style>\n`;
	return out;
}

// @ports wp-includes/script-loader.php wp_prefetch_admin_assets 7.2 (the resources it prefetches: the roots and everything they
// depend on, roots first, less what this screen has printed or queued with what that depends on, less handles with conditional
// data or no URL; each URL as WP_Scripts / WP_Styles build it (get_src: the version, or the default one). A left-to-right site:
// no right-to-left stylesheets)
export function prefetch_resources(wp: WP, roots: Record<Kind, string[]>): { href: string; as: 'script' | 'style' }[] {
	const resources: { href: string; as: 'script' | 'style' }[] = [];
	for (const [kind, as] of [['scripts', 'script'], ['styles', 'style']] as const) {
		if (!roots[kind].length) continue;
		const expand = (start: string[]) => {
			const expanded = new Set<string>(), handles = [...start];
			while (handles.length) {
				const h = handles.shift()!;
				const r = reg(wp, kind, h);
				if (expanded.has(h) || !r) continue;
				expanded.add(h);
				for (const d of r[1]) if (typeof d === 'string' && d !== '' && !expanded.has(d)) handles.push(d);
			}
			return expanded;
		};
		const on_current_screen = new Set([...expand(wp.assets[kind].queue), ...wp.assets[kind].done]);
		for (const h of expand(roots[kind])) {
			if (on_current_screen.has(h)) continue;
			if ((extra_of(wp, kind, h) as Record<string, unknown>).conditional) continue;
			const [src, , ver] = reg(wp, kind, h)!;
			if (typeof src !== 'string' || !src) continue;
			resources.push({ href: url(wp, src, ver === '' ? false : ver), as });
		}
	}
	return resources;
}

// @ports wp-includes/script-loader.php _wp_normalize_relative_css_links 7.2
const _wp_normalize_relative_css_links = (css: string, stylesheet_url: string) =>
	css.replace(/(url\s*\(\s*['"]?\s*)([^'")]+)/g, (m, prefix: string, u: string) => {
		if (/^(https?:|\/|#|data:)/.test(u)) return m;
		const absolute = (stylesheet_url.slice(0, stylesheet_url.lastIndexOf('/')) + '/' + u).replaceAll('/./', '/');
		return prefix + absolute.replace(/^https?:\/\/[^/]+/, '');
	});

// @ports wp-includes/script-loader.php wp_maybe_inline_styles 7.2
// The queued styles that have a file ('path') print inline, smallest first, up to 40 000 bytes in all.
export async function wp_maybe_inline_styles(wp: WP) {
	const styles: { handle: string; src: string; path: string; size: number; css: string }[] = [];
	for (const h of wp.assets.styles.queue) {
		const r = reg(wp, 'styles', h);
		const extra = r && extra_of(wp, 'styles', h);
		if (!r || !extra?.path || !r[0] || extra.inlined_src) continue;
		const res = await wp.env.ASSETS.fetch(new Request(wp.siteurl + extra.path.replace(/^\/var\/www\/html\/+/, '/'))); // wp-admin's registry keeps the reference's paths
		if (!res.ok) continue;
		const css = await res.text();
		styles.push({ handle: h, src: fill(wp, String(r[0])), path: extra.path, size: new TextEncoder().encode(css).length, css });
	}
	styles.sort((a, b) => a.size - b.size);
	let total = 0;
	for (const style of styles) {
		if (total + style.size > 40000) break;
		const after = extra_of(wp, 'styles', style.handle).after ?? [];
		wp_override_extra(wp, 'styles', style.handle, { inlined_src: style.src, after: [_wp_normalize_relative_css_links(style.css, style.src), ...after] });
		total += style.size;
	}
}

// Print what is queued and not printed yet. group 0 = head, 1 = footer (scripts); styles print all.
// @ports wp-includes/class-wp-dependencies.php WP_Dependencies::do_items 7.2
function do_items(wp: WP, kind: Kind, group: number, queue = wp.assets[kind].queue): string {
	const { done } = wp.assets[kind];
	const { order, group: groups } = all_deps(wp, kind, queue);
	let out = '';
	for (const h of order) {
		if (done.has(h) || (kind === 'scripts' && groups.get(h)! > group)) continue;
		done.add(h);
		out += kind === 'scripts' ? script_tag(wp, h) : style_tag(wp, h);
	}
	return out;
}

// Print these handles (and what they need) if not printed yet: the queue as it was at some earlier moment.
export const print_queue = (wp: WP, kind: Kind, group: number, queue: string[]) => do_items(wp, kind, group, queue);
// @ports wp-includes/script-loader.php print_admin_styles 7.2
export const print_admin_styles = (wp: WP) => do_items(wp, 'styles', 0);
// @ports wp-includes/script-loader.php print_head_scripts 7.2
export const print_head_scripts = (wp: WP) => do_items(wp, 'scripts', 0);
// @ports wp-includes/script-loader.php print_footer_scripts 7.2
export const print_footer_scripts = (wp: WP) => do_items(wp, 'scripts', 1);
// @ports wp-includes/script-loader.php print_late_styles 7.2
export const print_late_styles = (wp: WP) => do_items(wp, 'styles', 0);
// WP_Styles::do_items( $handles ): these styles (and what they need), unless printed already.
export const print_styles = (wp: WP, handles: string[]) => do_items(wp, 'styles', 0, handles);

// @ports wp-includes/class-wp-script-modules.php WP_Script_Modules::print_import_map 7.2
// The script modules that the page's classic scripts import (module_dependencies), printed before them.
// @ports wp-includes/class-wp-script-modules.php WP_Script_Modules::get_import_map 7.2
// The modules classic scripts depend on (the queue and the scripts printed so far, walked as a stack, as
// WordPress does), then what all of those and the enqueued modules import.
export function print_import_map(wp: WP): string {
	const handles = [...wp.assets.scripts.queue, ...wp.assets.scripts.done];
	const processed = new Set<string>();
	const script_module_dependencies: string[] = [];
	while (handles.length) {
		const h = handles.pop()!;
		const r = reg(wp, 'scripts', h);
		if (processed.has(h) || !r) continue;
		processed.add(h);
		for (const d of extra_of(wp, 'scripts', h).module_dependencies ?? []) {
			const id = typeof d === 'string' ? d : (d as { id?: string }).id;
			if (typeof id === 'string' && REG.modules[id]) script_module_dependencies.push(id);
		}
		for (const dep of r[1]) if (!processed.has(dep)) handles.push(dep);
	}
	const ids = [...new Set([...script_module_dependencies, ...module_dependencies([...wp.assets.modules, ...script_module_dependencies])])];
	const imports: Record<string, string> = {};
	for (const id of ids) { const m = REG.modules[id]; if (m?.src) imports[id] = url(wp, m.src, m.version); }
	if (!Object.keys(imports).length) return '';
	return `<script id="wp-importmap" type="importmap">\n${JSON.stringify({ imports })}\n</script>\n`;
}

// @ports wp-includes/script-modules.php wp_enqueue_script_module 7.2
export const wp_enqueue_script_module = (wp: WP, id: string) => { if (!wp.assets.modules.includes(id)) wp.assets.modules.push(id); };

// @ports wp-includes/class-wp-script-modules.php WP_Script_Modules::get_dependencies 7.2
// Each module's direct imports, then theirs (array_reduce over the ids; a module listed once, where it first appears).
function module_dependencies(ids: string[], types = ['static', 'dynamic']): string[] {
	const out = new Map<string, true>();
	const walk = (list: string[], seen: Map<string, true>): Map<string, true> => {
		let acc = seen;
		for (const id of list) {
			const direct: string[] = [];
			for (const d of REG.modules[id]?.dependencies ?? []) {
				if (types.includes(d.import ?? 'static') && REG.modules[d.id] && !acc.has(d.id) && !direct.includes(d.id)) direct.push(d.id);
			}
			const merged = new Map(acc);
			for (const d of direct) merged.set(d, true);
			for (const d of walk(direct, new Map()).keys()) merged.set(d, true);
			acc = merged;
		}
		return acc;
	};
	return [...walk(ids, out).keys()];
}
// @ports wp-includes/class-wp-script-modules.php WP_Script_Modules::get_sorted_dependencies 7.2
function sorted_modules(ids: string[], types = ['static', 'dynamic']): string[] {
	const sorted: string[] = [];
	const visit = (id: string) => {
		for (const d of REG.modules[id]?.dependencies ?? []) if (types.includes(d.import ?? 'static')) visit(d.id);
		if (!sorted.includes(id)) sorted.push(id);
	};
	ids.forEach(visit);
	return sorted;
}
const dependents = (id: string) => Object.keys(REG.modules).filter(m => module_dependencies([m]).includes(id));
const highest_fetchpriority = (ids: string[]) => {
	const p = ids.map(id => REG.modules[id]?.fetchpriority ?? 'auto');
	return p.includes('high') ? 'high' : p.includes('auto') ? 'auto' : p.length ? 'low' : 'auto';
};
// Core block modules load again when the Interactivity router navigates (wp_default_script_modules ->
// WP_Interactivity_API::add_client_navigation_support_to_script_module).
const loads_on_client_navigation = (id: string) => id.startsWith('@wordpress/block-library');

// @ports wp-includes/class-wp-script-modules.php WP_Script_Modules::print_script_module_preloads 7.2
export function print_script_module_preloads(wp: WP): string {
	let out = '';
	for (const id of sorted_modules(wp.assets.modules, ['static'])) {
		if (wp.assets.modules.includes(id) || !REG.modules[id]) continue;
		const m = REG.modules[id];
		const fp = highest_fetchpriority(dependents(id).filter(d => wp.assets.modules.includes(d)));
		out += `<link rel="modulepreload" href="${url(wp, m.src, m.version)}" id="${id}-js-modulepreload"`;
		if (fp !== 'auto') out += ` fetchpriority="${fp}"`;
		if (fp !== m.fetchpriority && m.fetchpriority !== 'auto') out += ` data-wp-fetchpriority="${m.fetchpriority}"`;
		out += '>\n';
	}
	return out;
}

// @ports wp-includes/class-wp-script-modules.php WP_Script_Modules::print_enqueued_script_modules 7.2
// @ports wp-includes/class-wp-script-modules.php WP_Script_Modules::print_script_module 7.2
export function print_enqueued_script_modules(wp: WP, where: 'head' | 'footer' | 'all' = 'all'): string {
	let out = '';
	for (const id of sorted_modules(wp.assets.modules)) {
		const m = REG.modules[id];
		if (!m || !wp.assets.modules.includes(id) || wp.assets.modules_done.includes(id)) continue;
		if (where === 'head' && (m.in_footer || module_dependencies([id]).some(d => wp.assets.modules.includes(d) && REG.modules[d]?.in_footer))) continue;
		wp.assets.modules_done.push(id);
		const attrs: Record<string, string> = { type: 'module', src: url(wp, m.src, m.version), id: `${id}-js-module` };
		const fp = highest_fetchpriority([id, ...dependents(id).filter(d => wp.assets.modules.includes(d))]);
		if (fp !== 'auto') attrs.fetchpriority = fp;
		if (fp !== (m.fetchpriority ?? 'auto')) attrs['data-wp-fetchpriority'] = m.fetchpriority ?? 'auto';
		if (loads_on_client_navigation(id)) attrs['data-wp-router-options'] = JSON.stringify({ loadOnClientNavigation: true });
		out += `<script ${Object.keys(attrs).sort().map(k => `${k}="${esc_attr(attrs[k])}"`).join(' ')}></script>\n`;
	}
	return out;
}

// Whether a handle is registered (for pages that enqueue optional extras).
export const wp_script_is_registered = (h: string) => h in REG.scripts;

// @ports wp-includes/script-loader.php wp_default_styles 7.2 (what the public site registers differently: front-end.json)
// The dump was made with its theme active: that theme's block style CSS (enqueue_block_styles_assets) is taken
// back out, and the active theme's added (template-canvas.ts).
const DUMPED_BLOCK_STYLES = new Set(Object.values(block_styles_of(FRONT.theme)).flatMap(s => Object.values(s)).map(s => s.inline_style).filter(Boolean));
export function wp_register_front_end_assets(wp: WP) {
	for (const kind of ['scripts', 'styles'] as const) {
		for (const [h, entry] of Object.entries(FRONT.registered[kind])) {
			const after = (entry[4] as { after?: unknown[] }).after;
			if (kind === 'styles' && h.startsWith('wp-block-') && after?.some(a => DUMPED_BLOCK_STYLES.has(a as string))) {
				const rest = after.filter(a => !DUMPED_BLOCK_STYLES.has(a as string));
				const extra = { ...entry[4] } as Extra & { after?: unknown[] };
				if (rest.length) extra.after = rest as typeof extra.after; else delete extra.after;
				wp.assets.registered[kind].set(h, [entry[0], entry[1], entry[2], entry[3], extra]);
			} else wp.assets.registered[kind].set(h, entry);
		}
	}
}
// The block styles a theme registers (register_block_style: inline_style, style_handle), from themes.json.
export function block_styles_of(slug: string): Record<string, Record<string, { name: string; inline_style?: string; style_handle?: string }>> {
	const s = (themes as unknown as { themes: Record<string, { block_styles: unknown }> }).themes[slug]?.block_styles;
	return s && !Array.isArray(s) ? s as Record<string, Record<string, { name: string; inline_style?: string; style_handle?: string }>> : {};
}
