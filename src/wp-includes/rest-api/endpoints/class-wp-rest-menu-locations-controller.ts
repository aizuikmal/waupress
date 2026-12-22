// ← wp-includes/rest-api/endpoints/class-wp-rest-menu-locations-controller.php
// /wp/v2/menu-locations: the theme's menu locations (register_nav_menus) and the menu assigned to each.
import type { WP } from '../../../wp-settings';
import { current_user_can } from '../../capabilities';
import { get_nav_menu_locations, get_registered_nav_menus } from '../../nav-menu';
import { READABLE, rest_authorization_required_code, rest_ensure_response, rest_error, rest_url, route, type WP_REST_Request, type WP_REST_Response } from '../../rest-api';

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menu-locations-controller.php WP_REST_Menu_Locations_Controller::check_has_read_only_access 7.2
const permission = async (wp: WP) => (await current_user_can(wp, 'edit_theme_options'))
	? true as const : rest_error('rest_cannot_view', 'Sorry, you are not allowed to view menu locations.', rest_authorization_required_code(wp));

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menu-locations-controller.php WP_REST_Menu_Locations_Controller::prepare_item_for_response 7.2
// @ports wp-includes/rest-api/endpoints/class-wp-rest-menu-locations-controller.php WP_REST_Menu_Locations_Controller::prepare_links 7.2
async function prepare_item_for_response(wp: WP, name: string, description: string): Promise<WP_REST_Response> {
	const menu = (await get_nav_menu_locations(wp))[name] ?? 0;
	const res = rest_ensure_response({ name, description, menu });
	res.links = {
		self: [{ href: rest_url(wp, `wp/v2/menu-locations/${name}`) }],
		collection: [{ href: rest_url(wp, 'wp/v2/menu-locations') }],
	};
	// rest_get_route_for_term(): only a menu that still exists.
	if (menu && (await wp.db.prepare("SELECT 1 FROM wp_term_taxonomy WHERE term_id = ? AND taxonomy = 'nav_menu'").bind(menu).first())) {
		res.links['https://api.w.org/menu'] = [{ href: rest_url(wp, `wp/v2/menus/${menu}`), embeddable: true }];
	}
	return res;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menu-locations-controller.php WP_REST_Menu_Locations_Controller::get_items 7.2
// (an object keyed by location)
async function get_items(wp: WP) {
	const data: Record<string, WP_REST_Response> = {};
	for (const [name, description] of Object.entries(get_registered_nav_menus(wp))) data[name] = await prepare_item_for_response(wp, name, description);
	return rest_ensure_response(Object.keys(data).length ? data : []);
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menu-locations-controller.php WP_REST_Menu_Locations_Controller::get_item 7.2
async function get_item(wp: WP, req: WP_REST_Request) {
	const registered = get_registered_nav_menus(wp);
	const name = String(req.params.location);
	if (!(name in registered)) return rest_error('rest_menu_location_invalid', 'Invalid menu location.', 404);
	return prepare_item_for_response(wp, name, registered[name]);
}

export const routes = [
	route('/wp/v2/menu-locations', { methods: READABLE, callback: get_items, permission }),
	route('/wp/v2/menu-locations/(?P<location>[\\w-]+)', { methods: READABLE, callback: get_item, permission }),
];
