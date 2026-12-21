// ← wp-includes/rest-api/endpoints/class-wp-rest-navigation-fallback-controller.php
// /wp-block-editor/v1/navigation-fallback: the menu a Navigation block shows when it has none (created if need be).
import type { WP } from '../../../wp-settings';
import { current_user_can } from '../../capabilities';
import { get_fallback } from '../../blocks/navigation';
import { READABLE, rest_authorization_required_code, rest_ensure_response, rest_error, rest_url, route, type WP_REST_Request } from '../../rest-api';

// @ports wp-includes/rest-api/endpoints/class-wp-rest-navigation-fallback-controller.php WP_REST_Navigation_Fallback_Controller::get_item_permissions_check 7.2
async function permission(wp: WP, req: WP_REST_Request) {
	if (!(await current_user_can(wp, 'edit_theme_options')) || !(await current_user_can(wp, 'edit_posts'))) {
		return rest_error('rest_cannot_create', 'Sorry, you are not allowed to create Navigation Menus as this user.', rest_authorization_required_code(wp));
	}
	if (req.params.context === 'edit' && !(await current_user_can(wp, 'edit_theme_options'))) {
		return rest_error('rest_forbidden_context', 'Sorry, you are not allowed to edit Navigation Menus as this user.', rest_authorization_required_code(wp));
	}
	return true as const;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-navigation-fallback-controller.php WP_REST_Navigation_Fallback_Controller::get_item 7.2
async function get_item(wp: WP) {
	const post = await get_fallback(wp);
	if (!post) return rest_error('no_fallback_menu', 'No fallback menu found.', 404);
	const res = rest_ensure_response({ id: Number(post.ID) });
	res.links = { self: [{ embeddable: true, href: rest_url(wp, `wp/v2/navigation/${post.ID}`) }] };
	return res;
}

export const routes = [route('/wp-block-editor/v1/navigation-fallback', { methods: READABLE, callback: get_item, permission })];
