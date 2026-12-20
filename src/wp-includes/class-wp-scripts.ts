// ← wp-includes/class-wp-scripts.php, class-wp-styles.php, class-wp-dependencies.php, functions.wp-scripts.php
// Enqueue scripts and styles by handle; print them in dependency order with WordPress's exact tags.
// What is registered comes from src/wp-includes/script-loader.json (npm run upstream registry).
import registry from './script-loader.json';
import type { WP } from '../wp-settings';
import { wp_create_nonce } from './pluggable';

export type Entry = [src: string | boolean, deps: string[], ver: string | false | null, args: unknown, extra: Extra];
type Extra = { data?: string; before?: (string | false)[]; after?: (string | false)[]; group?: number; strategy?: string; dynamic?: string[]; module_dependencies?: { id: string }[] };
type Kind = 'scripts' | 'styles';
type Module = { src: string; version: string | false | null; dependencies: { id: string }[] };
const REG = registry as unknown as { default_version: string; modules: Record<string, Module> } & Record<Kind, Record<string, Entry>>;

// Per request: what is queued, what was printed, and inline code added by the page.
export type Assets = Record<Kind, { queue: string[]; done: Set<string> }> & {
	data: Map<string, string>;             // handle -> localized "var x = {...};" (wp_localize_script)
	before: Map<string, string[]>;         // handle -> inline code printed before it
	after: Map<string, string[]>;          // script handle -> inline code printed after it
	style_after: Map<string, string[]>;    // style handle -> inline CSS printed after it
	override: Record<Kind, Map<string, Extra>>; // what a page changed in a handle's registered extra (replaces those fields)
	modules: string[];                     // enqueued script modules
	registered: Record<Kind, Map<string, Entry>>; // handles the page registered itself
};
export const new_assets = (): Assets => ({
	scripts: { queue: [], done: new Set() }, styles: { queue: [], done: new Set() },
	data: new Map(), before: new Map(), after: new Map(), style_after: new Map(),
	override: { scripts: new Map(), styles: new Map() }, modules: [], registered: { scripts: new Map(), styles: new Map() },
});

// A handle's registered extra with the page's changes (localized data, inline code, group) applied.
// A handle as registered: in the registry, or by the page (wp_register_script while it prepared).
const reg = (wp: WP, kind: Kind, h: string): Entry | undefined => REG[kind][h] ?? wp.assets.registered[kind].get(h);
const extra_of = (wp: WP, kind: Kind, h: string): Extra => ({ ...reg(wp, kind, h)![4], ...wp.assets.override[kind].get(h) });

// @ports wp-includes/functions.wp-scripts.php wp_register_script 7.2 (a handle the registry does not have)
export const wp_register = (wp: WP, kind: Kind, handle: string, entry: Entry) => { wp.assets.registered[kind].set(handle, entry); };

// The page's changes to registered handles, as WordPress makes them while it prepares the page
// (wp_localize_script, wp_add_inline_script/style on registered handles): `fields` replace the registered ones.
export function wp_override_extra(wp: WP, kind: Kind, handle: string, fields: Extra) {
	wp.assets.override[kind].set(handle, { ...wp.assets.override[kind].get(handle), ...fields });
}

// @ports wp-includes/functions.wp-scripts.php wp_enqueue_script 7.2
export const wp_enqueue_script = (wp: WP, ...handles: string[]) => { wp.assets.scripts.queue.push(...handles); };
// @ports wp-includes/functions.wp-styles.php wp_enqueue_style 7.2
export const wp_enqueue_style = (wp: WP, ...handles: string[]) => { wp.assets.styles.queue.push(...handles); };

// @ports wp-includes/functions.wp-scripts.php wp_localize_script 7.2
export function wp_localize_script(wp: WP, handle: string, name: string, data: unknown) {
	const prev = wp.assets.data.get(handle);
	wp.assets.data.set(handle, (prev ? prev + '\n' : '') + `var ${name} = ${JSON.stringify(data)};`);
}

// @ports wp-includes/functions.wp-scripts.php wp_add_inline_script 7.2
export function wp_add_inline_script(wp: WP, handle: string, code: string, position: 'before' | 'after' = 'after') {
	const map = position === 'before' ? wp.assets.before : wp.assets.after;
	map.set(handle, [...(map.get(handle) ?? []), code]);
}

// @ports wp-includes/functions.wp-styles.php wp_add_inline_style 7.2
export function wp_add_inline_style(wp: WP, handle: string, css: string) {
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
	return v === null ? base : `${base}${base.includes('?') ? '&' : '?'}ver=${encodeURIComponent(v)}`;
};
// Registry placeholders: {{siteurl}} and {{nonce:<action>}}.
const fill = (wp: WP, s: string) => s.replaceAll('{{siteurl}}', wp.siteurl)
	.replace(/\{\{nonce:([\w-]+)\}\}/g, (_, action: string) => wp_create_nonce(wp, action));

// Inline code that depends on the user, as WordPress prints it (the registry marks these "dynamic").
const uid = (wp: WP) => wp.user?.ID ?? 0;
const DYNAMIC: Record<string, { data?: (wp: WP) => string; after?: (wp: WP) => string }> = {
	// @ports wp-includes/script-loader.php wp_default_scripts 7.2 (userSettings, userProfileL10n, persistence)
	'utils': { data: wp => `var userSettings = ${JSON.stringify({ url: '/', uid: String(uid(wp)), time: String(Math.floor(Date.now() / 1000)), secure: '' })};` },
	'user-profile': { data: wp => `var userProfileL10n = ${JSON.stringify({ user_id: String(uid(wp)), nonce: wp_create_nonce(wp, `reset_password_for_${uid(wp)}`) })};` },
	'wp-data': { after: wp => `( function() {\n\tvar userId = ${uid(wp)};\n\tvar storageKey = "WP_DATA_USER_" + userId;\n\twp.data\n\t\t.use( wp.data.plugins.persistence, { storageKey: storageKey } );\n} )();` },
	'wp-preferences': { after: wp => `( function() {\n\t\t\t\tvar serverData = ${JSON.stringify(wp.persisted_preferences ?? '')};\n\t\t\t\tvar userId = "${uid(wp)}";\n\t\t\t\tvar persistenceLayer = wp.preferencesPersistence.__unstableCreatePersistenceLayer( serverData, userId );\n\t\t\t\tvar preferencesStore = wp.preferences.store;\n\t\t\t\twp.data.dispatch( preferencesStore ).setPersistenceLayer( persistenceLayer );\n\t\t\t} ) ();` },
};
const block = (id: string, code: string) => `<script id="${id}">\n${code}\n//# sourceURL=${id}\n</script>\n`;

// @ports wp-includes/class-wp-scripts.php WP_Scripts::do_item 7.2
function script_tag(wp: WP, h: string): string {
	const [src, , ver] = reg(wp, 'scripts', h)!;
	const extra = extra_of(wp, 'scripts', h);
	const dyn = DYNAMIC[h];
	const data = wp.assets.data.get(h) ?? (extra.data ? fill(wp, extra.data) : dyn?.data?.(wp) ?? '');
	const before = [...(extra.before ?? []).filter(Boolean) as string[], ...(wp.assets.before.get(h) ?? [])];
	const after = [...(extra.after ?? []).filter(Boolean) as string[], ...(dyn?.after ? [dyn.after(wp)] : []), ...(wp.assets.after.get(h) ?? [])];
	let out = '';
	if (data) out += block(`${h}-js-extra`, data);
	if (before.length) out += block(`${h}-js-before`, before.map(c => fill(wp, c)).join('\n'));
	if (typeof src === 'string' && src) {
		const strategy = extra.strategy ? ` ${extra.strategy} data-wp-strategy="${extra.strategy}"` : '';
		out += `<script id="${h}-js" src="${url(wp, src, ver)}"${strategy}></script>\n`;
	}
	if (after.length) out += block(`${h}-js-after`, after.map(c => fill(wp, c)).join('\n'));
	return out;
}

// @ports wp-includes/class-wp-styles.php WP_Styles::do_item 7.2
function style_tag(wp: WP, h: string): string {
	const [src, , ver] = reg(wp, 'styles', h)!;
	const extra = extra_of(wp, 'styles', h);
	// 'colors' is the user's admin color scheme (wp_style_loader_src).
	const href = h === 'colors' ? `/wp-admin/css/colors/${wp.admin_color}/colors.min.css` : src;
	let out = typeof href === 'string' && href ? `<link rel='stylesheet' id='${h}-css' href='${url(wp, href, ver)}' media='all' />\n` : '';
	const after = [...(extra.after ?? []).filter(Boolean) as string[], ...(wp.assets.style_after.get(h) ?? [])].map(c => fill(wp, c));
	if (after.length) out += `<style id="${h}-inline-css">\n${after.join('\n')}\n/*# sourceURL=${h}-inline-css */\n</style>\n`;
	return out;
}

// Print what is queued and not printed yet. group 0 = head, 1 = footer (scripts); styles print all.
// @ports wp-includes/class-wp-dependencies.php WP_Dependencies::do_items 7.2
function do_items(wp: WP, kind: Kind, group: number): string {
	const { queue, done } = wp.assets[kind];
	const { order, group: groups } = all_deps(wp, kind, queue);
	let out = '';
	for (const h of order) {
		if (done.has(h) || (kind === 'scripts' && groups.get(h)! > group)) continue;
		done.add(h);
		out += kind === 'scripts' ? script_tag(wp, h) : style_tag(wp, h);
	}
	return out;
}

// @ports wp-includes/script-loader.php print_admin_styles 7.2
export const print_admin_styles = (wp: WP) => do_items(wp, 'styles', 0);
// @ports wp-includes/script-loader.php print_head_scripts 7.2
export const print_head_scripts = (wp: WP) => do_items(wp, 'scripts', 0);
// @ports wp-includes/script-loader.php print_footer_scripts 7.2
export const print_footer_scripts = (wp: WP) => do_items(wp, 'scripts', 1);
// @ports wp-includes/script-loader.php print_late_styles 7.2
export const print_late_styles = (wp: WP) => do_items(wp, 'styles', 0);

// @ports wp-includes/class-wp-script-modules.php WP_Script_Modules::print_import_map 7.2
// The script modules that the page's classic scripts import (module_dependencies), printed before them.
export function print_import_map(wp: WP): string {
	const imports: Record<string, string> = {};
	const add = (id: string) => {
		const m = REG.modules[id];
		if (!m || imports[id]) return;
		imports[id] = url(wp, m.src, m.version);
		for (const d of m.dependencies) add(d.id);
	};
	for (const h of all_deps(wp, 'scripts', wp.assets.scripts.queue).order) for (const d of extra_of(wp, 'scripts', h).module_dependencies ?? []) add(d.id);
	// Then what the enqueued modules import (they load by their own tag, not through the map).
	for (const id of wp.assets.modules) for (const d of REG.modules[id]?.dependencies ?? []) add(d.id);
	if (!Object.keys(imports).length) return '';
	return `<script id="wp-importmap" type="importmap">\n${JSON.stringify({ imports })}\n</script>\n`;
}

// @ports wp-includes/script-modules.php wp_enqueue_script_module 7.2
export const wp_enqueue_script_module = (wp: WP, id: string) => { if (!wp.assets.modules.includes(id)) wp.assets.modules.push(id); };

// @ports wp-includes/class-wp-script-modules.php WP_Script_Modules::print_enqueued_script_modules 7.2
export const print_enqueued_script_modules = (wp: WP) => wp.assets.modules.filter(id => REG.modules[id])
	.map(id => `<script id="${id}-js-module" src="${url(wp, REG.modules[id].src, REG.modules[id].version)}" type="module"></script>\n`).join('');

// Whether a handle is registered (for pages that enqueue optional extras).
export const wp_script_is_registered = (h: string) => h in REG.scripts;
