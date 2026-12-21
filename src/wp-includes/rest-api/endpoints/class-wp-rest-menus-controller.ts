// ← wp-includes/rest-api/endpoints/class-wp-rest-menus-controller.php
// /wp/v2/menus: the classic menus (nav_menu terms). A block theme's site has none until a classic theme makes some.
import type { WP } from '../../../wp-settings';
import { current_user_can } from '../../capabilities';
import { READABLE, not_yet, rest_authorization_required_code, rest_ensure_response, rest_error, route, CREATABLE } from '../../rest-api';

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menus-controller.php WP_REST_Menus_Controller::get_items_permissions_check 7.2
const permission = async (wp: WP) =>
	(await current_user_can(wp, 'edit_theme_options')) ? true as const : rest_error('rest_cannot_view', 'Sorry, you are not allowed to view menus.', rest_authorization_required_code(wp));

// @ports wp-includes/rest-api/endpoints/class-wp-rest-terms-controller.php WP_REST_Terms_Controller::get_items 7.2 (nav_menu: none yet)
async function get_items(wp: WP) {
	const total = (await wp.db.prepare("SELECT COUNT(*) n FROM wp_term_taxonomy WHERE taxonomy = 'nav_menu'").first<{ n: number }>())?.n ?? 0;
	if (total) return not_yet();
	return rest_ensure_response([], { 'X-WP-Total': 0, 'X-WP-TotalPages': 0 });
}

export const routes = [route('/wp/v2/menus', { methods: READABLE, callback: get_items, permission }, { methods: CREATABLE, callback: not_yet, permission })];
