// ← wp-includes/rest-api/endpoints/class-wp-rest-global-styles-controller.php
// /wp/v2/global-styles/<id>: the user's style changes on top of the theme (empty until the Site Editor
// saves some). The theme's own global styles are registered responses.
import type { WP } from '../../../wp-settings';
import { current_user_can } from '../../capabilities';
import { get_post } from '../../post';
import { EDITABLE, READABLE, not_yet, rest_authorization_required_code, rest_ensure_response, rest_error, rest_url, route, type WP_REST_Request } from '../../rest-api';

// @ports wp-includes/rest-api/endpoints/class-wp-rest-global-styles-controller.php WP_REST_Global_Styles_Controller::prepare_item_for_response 7.2
async function get_item(wp: WP, req: WP_REST_Request) {
	const post = await get_post(wp, Number(req.params.id));
	if (!post || post.post_type !== 'wp_global_styles') return rest_error('rest_global_styles_not_found', 'No global styles config exists with that id.', 404);
	let config: Record<string, unknown> = {};
	try { config = JSON.parse(post.post_content); } catch { /* invalid JSON: empty */ }
	const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
	const d: Record<string, unknown> = { id: post.ID, title: { raw: post.post_title, rendered: post.post_title }, settings: obj(config.settings), styles: obj(config.styles) };
	if (req.params.context !== 'edit') delete (d.title as Record<string, unknown>).raw;
	const res = rest_ensure_response(d);
	const self = rest_url(wp, `wp/v2/global-styles/${post.ID}`);
	const count = (await wp.db.prepare("SELECT COUNT(*) n FROM wp_posts WHERE post_parent = ? AND post_type = 'revision'").bind(post.ID).first<{ n: number }>())!.n;
	res.links = {
		self: [{ href: self }],
		about: [{ href: rest_url(wp, 'wp/v2/types/wp_global_styles') }],
		'version-history': [{ count, href: `${self}/revisions` }],
	};
	if (req.params.context === 'edit' && (await current_user_can(wp, 'edit_theme_options'))) {
		res.links['https://api.w.org/action-publish'] = [{ href: self }];
		res.links['https://api.w.org/action-edit-css'] = [{ href: self }];
	}
	return res;
}

const permission = async (wp: WP, req: WP_REST_Request) =>
	req.params.context === 'edit' && !(await current_user_can(wp, 'edit_theme_options'))
		? rest_error('rest_forbidden_context', 'Sorry, you are not allowed to edit this global style.', rest_authorization_required_code(wp)) : true as const;
const edit_permission = async (wp: WP) =>
	(await current_user_can(wp, 'edit_theme_options')) ? true as const : rest_error('rest_cannot_edit', 'Sorry, you are not allowed to edit this global style.', rest_authorization_required_code(wp));

export const routes = [
	route('/wp/v2/global-styles/(?P<id>[\\d]+)', { methods: READABLE, callback: get_item, permission }, { methods: EDITABLE, callback: not_yet, permission: edit_permission }),
];
