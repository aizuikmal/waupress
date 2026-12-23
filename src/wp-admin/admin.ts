// ← wp-admin/admin.php: a page a theme added with add_menu_page / add_submenu_page (admin.php?page=…, or
// themes.php?page=… under Appearance). Its callback prints the page.
import { html as h } from '../html';
import { wp_die } from '../wp-includes/functions';
import type { PhpValue } from '../php';
import type { WP } from '../wp-settings';
import { admin_menu_globals } from './admin-header';
import { get_plugin_page_hookname } from './includes/plugin';

// @ports wp-admin/admin.php 7.2 (the $plugin_page branch: its page hook, found under its parent menu)
export async function plugin_page(wp: WP, pagenow: string, post: Record<string, PhpValue> = {}): Promise<Response> {
	const page = wp.url.searchParams.get('page') ?? '';
	const m = await admin_menu_globals(wp);
	// get_admin_page_parent: the menu the page is listed under (admin.php pages), or the screen it is on.
	const parent = pagenow !== 'admin.php' ? pagenow : Object.keys(m.submenu).find(p => [...m.submenu[p].values()].some(i => i[2] === page)) ?? '';
	const callback = m.page_hooks.get(get_plugin_page_hookname(wp, page, parent));
	if (!callback) return wp_die(h`Sorry, you are not allowed to access this page.`, '', 403); // user_can_access_admin_page
	return callback(wp, post);
}
