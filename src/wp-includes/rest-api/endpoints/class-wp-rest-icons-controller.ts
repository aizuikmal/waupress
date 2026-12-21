// ← wp-includes/rest-api/endpoints/class-wp-rest-icons-controller.php
// /wp/v2/icons: the icon library (the Icon block, the editors' icon pickers), as WordPress lists it (registered.json).
import type { WP } from '../../../wp-settings';
import { current_user_can } from '../../capabilities';
import { READABLE, registered_response, rest_authorization_required_code, rest_ensure_response, rest_error, route, type WP_REST_Request } from '../../rest-api';

type Icon = { name: string; label?: string; collection?: string; [k: string]: unknown };
const icons = (wp: WP) => (registered_response(wp, 'GET', '/wp/v2/icons', new URLSearchParams())?.data ?? []) as Icon[];

// @ports wp-includes/rest-api/endpoints/class-wp-rest-icons-controller.php WP_REST_Icons_Controller::get_items 7.2
async function get_items(wp: WP, req: WP_REST_Request) {
	const search = String(req.params.search ?? '').toLowerCase();
	const collection = req.params.collection === undefined ? null : String(req.params.collection);
	let list = icons(wp);
	if (collection !== null) {
		list = list.filter(i => i.collection === collection);
		if (!list.length) return rest_error('rest_icon_collection_not_found', `Icon collection "${collection}" not found.`, 404);
	}
	if (search) list = list.filter(i => i.name.toLowerCase().includes(search) || String(i.label ?? '').toLowerCase().includes(search));
	return rest_ensure_response(list);
}
// @ports wp-includes/rest-api/endpoints/class-wp-rest-icons-controller.php WP_REST_Icons_Controller::get_item 7.2
async function get_item(wp: WP, req: WP_REST_Request) {
	const icon = icons(wp).find(i => i.name === String(req.params.name));
	return icon ? rest_ensure_response(icon) : rest_error('rest_icon_not_found', `Icon not found: "${req.params.name}".`, 404);
}
// @ports wp-includes/rest-api/endpoints/class-wp-rest-icons-controller.php WP_REST_Icons_Controller::get_items_permissions_check 7.2
const permission = async (wp: WP) =>
	(await current_user_can(wp, 'edit_posts')) || (await current_user_can(wp, 'edit_pages')) ? true as const : rest_error('rest_cannot_view', 'Sorry, you are not allowed to view the registered icons.', rest_authorization_required_code(wp));

export const routes = [
	route('/wp/v2/icons', { methods: READABLE, callback: get_items, permission }),
	route('/wp/v2/icons/(?P<name>[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?/[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?)', { methods: READABLE, callback: get_item, permission }),
	route('/wp/v2/icons/(?P<collection>[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?)', { methods: READABLE, callback: get_items, permission }),
];
