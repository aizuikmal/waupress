// ← wp-admin/includes/plugin.php: the admin menu API a theme's admin_menu callbacks use (add_menu_page,
// add_submenu_page, add_theme_page) and the page hook names WordPress gives those pages.
import type { PhpValue } from '../../php';
import type { WP } from '../../wp-settings';
import { current_user_can } from '../../wp-includes/capabilities';
import { esc_url, sanitize_title } from '../../wp-includes/formatting';
import { add_query_arg } from '../../wp-includes/functions';
import { admin_url } from '../../wp-settings';

// [title, capability, slug, page title, classes, id, icon] like WordPress's $menu entries.
export type MenuItem = [string, string, string, string, string, string?, string?];
export type SubItem = [string, string, string, string?, string?];
// `post`: the form posted to the page ($_POST), {} on a GET.
export type PageCallback = (wp: WP, post: Record<string, PhpValue>) => Promise<Response> | Response;

// $menu, $submenu and the page globals for this request (wp-admin/menu.php builds them before admin_menu runs).
export type AdminMenu = {
	menu: Map<number, MenuItem>;
	submenu: Record<string, Map<number, SubItem>>;
	admin_page_hooks: Record<string, string>;   // top-level slug -> its hook prefix ('themes.php' -> 'appearance')
	page_hooks: Map<string, PageCallback>;      // the page hooks with a callback (has_action( $hookname ))
	parent_pages: Record<string, string | false>; // $_parent_pages
};

export const new_admin_menu = (): AdminMenu => ({ menu: new Map(), submenu: {}, admin_page_hooks: {}, page_hooks: new Map(), parent_pages: {} });
const state = (wp: WP) => wp.globals.admin_menu ??= new_admin_menu();
const next_key = (m: Map<number, unknown>) => (m.size ? Math.max(...m.keys()) + 1 : 0);

// @ports wp-admin/includes/plugin.php add_menu_page 7.2 (no plugin_basename: the slugs are not files)
export async function add_menu_page(wp: WP, page_title: string, menu_title: string, capability: string, menu_slug: string, callback?: PageCallback, icon_url = '', position: number | null = null): Promise<string> {
	const m = state(wp);
	m.admin_page_hooks[menu_slug] = sanitize_title(menu_title);
	const hookname = get_plugin_page_hookname(wp, menu_slug, '');
	if (callback && hookname && await current_user_can(wp, capability)) m.page_hooks.set(hookname, callback);
	let icon_class = '';
	if (!icon_url) { icon_url = 'dashicons-admin-generic'; icon_class = 'menu-icon-generic '; }
	const item: MenuItem = [menu_title, capability, menu_slug, page_title, `menu-top ${icon_class}${hookname}`, hookname, icon_url];
	if (position === null) m.menu.set(next_key(m.menu), item);
	else {
		// A taken position moves on by a small fraction of the slug's hash (base_convert of an md5); not needed yet.
		if (m.menu.has(position)) throw new Error('add_menu_page at a taken position is not ported yet.');
		m.menu.set(position, item);
	}
	m.parent_pages[menu_slug] = false;
	return hookname;
}

// @ports wp-admin/includes/plugin.php add_submenu_page 7.2
export async function add_submenu_page(wp: WP, parent_slug: string, page_title: string, menu_title: string, capability: string, menu_slug: string, callback?: PageCallback, position: number | null = null): Promise<string | false> {
	const m = state(wp);
	if (!(await current_user_can(wp, capability))) return false; // $_wp_submenu_nopriv
	// A parent without a submenu yet gets a link back to itself first, unless this item is that link.
	if (!m.submenu[parent_slug] && menu_slug !== parent_slug) {
		for (const parent of m.menu.values()) {
			if (parent[2] === parent_slug && await current_user_can(wp, parent[1])) {
				const sub = (m.submenu[parent_slug] ??= new Map());
				sub.set(next_key(sub), parent.slice(0, 4) as SubItem);
			}
		}
	}
	const item: SubItem = [menu_title, capability, menu_slug, page_title];
	const sub = m.submenu[parent_slug];
	if (position === null || !sub || position >= sub.size) {
		const s = (m.submenu[parent_slug] ??= new Map());
		s.set(next_key(s), item);
	} else {
		// array_unshift / array_merge: the items are numbered again from 0.
		const items = [...[...sub.entries()].sort((a, b) => a[0] - b[0]).map(e => e[1])];
		items.splice(Math.max(position, 0), 0, item);
		m.submenu[parent_slug] = new Map(items.map((v, i) => [i, v]));
	}
	const hookname = get_plugin_page_hookname(wp, menu_slug, parent_slug);
	if (callback && hookname) m.page_hooks.set(hookname, callback);
	m.parent_pages[menu_slug] = parent_slug;
	return hookname;
}

// @ports wp-admin/includes/plugin.php add_theme_page 7.2
export const add_theme_page = (wp: WP, page_title: string, menu_title: string, capability: string, menu_slug: string, callback?: PageCallback, position: number | null = null) =>
	add_submenu_page(wp, 'themes.php', page_title, menu_title, capability, menu_slug, callback, position);

// @ports wp-admin/includes/plugin.php get_admin_page_parent 7.2 (a parent given: itself)
const get_admin_page_parent = (parent_page: string) => (parent_page && parent_page !== 'admin.php' ? parent_page : '');

// @ports wp-admin/includes/plugin.php get_plugin_page_hookname 7.2
export function get_plugin_page_hookname(wp: WP, plugin_page: string, parent_page: string): string {
	const hooks = state(wp).admin_page_hooks;
	const parent = get_admin_page_parent(parent_page);
	let page_type = 'admin';
	if (!parent_page || parent_page === 'admin.php' || plugin_page in hooks) {
		if (plugin_page in hooks) page_type = 'toplevel';
		else if (parent in hooks) page_type = hooks[parent];
	} else if (parent in hooks) page_type = hooks[parent];
	return `${page_type}_page_${plugin_page.replace(/\.php/g, '')}`;
}

// @ports wp-admin/includes/plugin.php get_plugin_page_hook 7.2
export function get_plugin_page_hook(wp: WP, plugin_page: string, parent_page: string): string | null {
	const hook = get_plugin_page_hookname(wp, plugin_page, parent_page);
	return state(wp).page_hooks.has(hook) ? hook : null;
}

// @ports wp-admin/includes/plugin.php menu_page_url 7.2 (returned, not printed)
export function menu_page_url(wp: WP, menu_slug: string): string {
	const parents = state(wp).parent_pages;
	if (!(menu_slug in parents)) return '';
	const parent_slug = parents[menu_slug];
	const url = parent_slug && !(parent_slug in parents) ? admin_url(wp, add_query_arg({ page: menu_slug }, parent_slug)) : admin_url(wp, `admin.php?page=${menu_slug}`);
	return esc_url(url);
}
