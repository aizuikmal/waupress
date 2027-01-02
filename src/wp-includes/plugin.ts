// ← wp-includes/plugin.php and class-wp-hook.php: actions and filters, for the parts of a page a classic theme builds
// through hooks (wp_head, wp_footer, body_class, wp_enqueue_scripts, the_content, …). Callbacks run by priority, then in
// the order they were added. An action's callback returns what it prints; a filter's returns the new value.
// A theme's callbacks (added with its slug, as its functions.php adds them) run only while that theme is active (the
// theme whose functions.php the request loaded: the old one, while switch_theme finishes).
// Per request, remove_action / remove_filter can take a callback out (WP.hooks_removed), and add_request_filter can put one in
// for that request only (WP.hooks_added: a callback a function adds while it runs and removes again).
import type { WP } from '../wp-settings';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Callback = (wp: WP, ...args: any[]) => unknown;
type Entry = { name: string; fn: Callback; priority: number; theme: string; order: number; late?: boolean; group?: string };

const hooks = new Map<string, Entry[]>();
let added = 0;

// @ports wp-includes/plugin.php add_filter 7.2 (`name`: the PHP callback's name, for remove_filter and has_filter;
// `theme`: the theme that adds it, '' for WordPress itself; `slug#group` for a callback added by one of the theme's files
// that some requests do not load: hook_group)
export function add_filter(hook: string, name: string, fn: Callback, priority = 10, theme_group = '', late = false) {
	const [theme, group] = theme_group.split('#') as [string, string | undefined];
	const list = (hooks.get(hook) ?? []).filter(e => !(e.name === name && e.theme === theme && e.group === group && e.priority === priority));
	list.push({ name, fn, priority, theme, order: added++, late, group });
	// WordPress's own callbacks (default-filters.php) are added before any theme's functions.php loads, the late ones
	// after it.
	const when = (e: Entry) => (e.late ? 2 : e.theme ? 1 : 0);
	list.sort((a, b) => a.priority - b.priority || when(a) - when(b) || a.order - b.order);
	hooks.set(hook, list);
}
// WordPress's callbacks added after the theme's functions.php has loaded: at wp_loaded (_custom_header_background_just_in_time)
// or by customize_preview_init. At the same priority they run after the theme's.
export const add_late_action = (hook: string, name: string, fn: Callback, priority = 10) => add_filter(hook, name, fn, priority, '', true);
// @ports wp-includes/plugin.php add_action 7.2
export const add_action = add_filter;

// A theme's callbacks added by one of its files that a request may not load (Divi's builder/functions.php, which framework.php
// returns before on most ajax requests): added with `slug#group` as their theme, they are on their hooks unless the request
// has turned the group off (at the point where PHP would have loaded the file, or not).
// (a hook already running skips them from then on: PHP's file was never loaded)
export function hook_group_off(wp: WP, theme_group: string) { (wp.hook_groups_off ??= new Set()).add(theme_group.split('#')[1]); }
const group_off = (wp: WP, e: Entry) => !!e.group && !!wp.hook_groups_off?.has(e.group);

// The callbacks on a hook for this request: WordPress's, the active theme's, less the ones removed on this request.
function callbacks(wp: WP, hook: string): Entry[] {
	const theme = wp.loaded_theme ?? wp.options.get('template') ?? '';
	if (wp.hooks_unset?.has(hook)) return [];
	const removed = wp.hooks_removed?.get(hook);
	const list = (hooks.get(hook) ?? []).filter(e => (!e.theme || e.theme === theme) && !group_off(wp, e) && !removed?.has(`${e.name}@${e.priority}`));
	const added_here = wp.hooks_added?.get(hook);
	if (!added_here?.length) return list;
	return [...list, ...added_here].sort((a, b) => a.priority - b.priority || a.order - b.order);
}

// add_filter() called while a request runs (Divi's Menu module adding its wp_setup_nav_menu_item filter around wp_nav_menu()):
// the callback is on the hook for this request only, until remove_filter() takes it off again.
export function add_request_filter(wp: WP, hook: string, name: string, fn: Callback, priority = 10) {
	wp.hooks_removed?.get(hook)?.delete(`${name}@${priority}`);
	wp.hooks_added ??= new Map();
	const list = (wp.hooks_added.get(hook) ?? []).filter(e => !(e.name === name && e.priority === priority));
	list.push({ name, fn, priority, theme: '', order: added++ });
	wp.hooks_added.set(hook, list);
}

// @ports wp-includes/plugin.php remove_filter 7.2 (for this request)
export function remove_filter(wp: WP, hook: string, name: string, priority = 10) {
	const added_here = wp.hooks_added?.get(hook);
	if (added_here) wp.hooks_added!.set(hook, added_here.filter(e => !(e.name === name && e.priority === priority)));
	wp.hooks_removed ??= new Map();
	if (!wp.hooks_removed.has(hook)) wp.hooks_removed.set(hook, new Set());
	wp.hooks_removed.get(hook)!.add(`${name}@${priority}`);
}
// @ports wp-includes/plugin.php remove_action 7.2
export const remove_action = remove_filter;

// unset( $wp_filter[ $hook ] ) for this request, and putting it back ($wp_filter[ $hook ] = $saved): code that runs a
// template while skipping the callbacks of one of its hooks (Divi's Theme Builder buffering header.php without wp_head).
export function unset_hook(wp: WP, hook: string) { (wp.hooks_unset ??= new Set()).add(hook); }
export function restore_hook(wp: WP, hook: string) { wp.hooks_unset?.delete(hook); }

// @ports wp-includes/plugin.php has_filter 7.2 (the priority it was added at, or false)
export function has_filter(wp: WP, hook: string, name?: string): number | boolean {
	const list = callbacks(wp, hook);
	if (name === undefined) return list.length > 0;
	return list.find(e => e.name === name)?.priority ?? false;
}
export const has_action = has_filter;

// @ports wp-includes/plugin.php apply_filters 7.2
export async function apply_filters<T>(wp: WP, hook: string, value: T, ...args: unknown[]): Promise<T> {
	for (const e of callbacks(wp, hook)) if (!group_off(wp, e)) value = (await e.fn(wp, value, ...args)) as T;
	return value;
}

// apply_filters() for filters WordPress applies while it prints (style_loader_tag): the callbacks must not wait.
export function apply_filters_sync<T>(wp: WP, hook: string, value: T, ...args: unknown[]): T {
	for (const e of callbacks(wp, hook)) {
		value = e.fn(wp, value, ...args) as T;
		if (value instanceof Promise) throw new Error(`A ${hook} callback (${e.name}) must not be async.`);
	}
	return value;
}

// @ports wp-includes/plugin.php do_action 7.2 (what the callbacks print, in order)
export async function do_action(wp: WP, hook: string, ...args: unknown[]): Promise<string> {
	wp.actions_done ??= new Map();
	wp.actions_done.set(hook, (wp.actions_done.get(hook) ?? 0) + 1);
	let out = '';
	for (const e of callbacks(wp, hook)) {
		if (group_off(wp, e)) continue;
		const printed = await e.fn(wp, ...args);
		if (typeof printed === 'string') out += printed;
	}
	return out;
}

// @ports wp-includes/plugin.php did_action 7.2
export const did_action = (wp: WP, hook: string) => wp.actions_done?.get(hook) ?? 0;
