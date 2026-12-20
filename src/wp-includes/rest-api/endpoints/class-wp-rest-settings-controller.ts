// ← wp-includes/rest-api/endpoints/class-wp-rest-settings-controller.php
// /wp/v2/settings: the options registered with show_in_rest, cast to their schema type.
import type { WP } from '../../../wp-settings';
import { current_user_can } from '../../capabilities';
import { EDITABLE, READABLE, not_yet, rest_authorization_required_code, rest_ensure_response, rest_error, route } from '../../rest-api';

// REST name -> [option, type], in the order WordPress registers them (register_initial_settings).
const SETTINGS: [string, string, 'string' | 'integer' | 'boolean' | 'nullable_integer'][] = [
	['title', 'blogname', 'string'], ['description', 'blogdescription', 'string'], ['url', 'siteurl', 'string'],
	['email', 'admin_email', 'string'], ['timezone', 'timezone_string', 'string'], ['date_format', 'date_format', 'string'],
	['time_format', 'time_format', 'string'], ['start_of_week', 'start_of_week', 'integer'], ['language', 'WPLANG', 'string'],
	['use_smilies', 'use_smilies', 'boolean'], ['default_category', 'default_category', 'integer'], ['default_post_format', 'default_post_format', 'string'],
	['posts_per_page', 'posts_per_page', 'integer'], ['show_on_front', 'show_on_front', 'string'], ['page_on_front', 'page_on_front', 'integer'],
	['page_for_posts', 'page_for_posts', 'integer'], ['page_for_privacy_policy', 'wp_page_for_privacy_policy', 'integer'],
	['default_ping_status', 'default_ping_status', 'string'], ['default_comment_status', 'default_comment_status', 'string'],
	['site_logo', 'site_logo', 'nullable_integer'], ['site_icon', 'site_icon', 'integer'],
];

// @ports wp-includes/rest-api/endpoints/class-wp-rest-settings-controller.php WP_REST_Settings_Controller::get_item 7.2
async function get_item(wp: WP) {
	const out: Record<string, unknown> = {};
	for (const [name, option, type] of SETTINGS) {
		const v = wp.options.get(option);
		if (type === 'integer') out[name] = Number(v) || 0;
		else if (type === 'nullable_integer') out[name] = v ? Number(v) : null;
		else if (type === 'boolean') out[name] = v === '1';
		else out[name] = option === 'WPLANG' ? v || 'en_US' : v ?? '';
	}
	return rest_ensure_response(out);
}

const permission = async (wp: WP) =>
	(await current_user_can(wp, 'manage_options')) ? true as const : rest_error('rest_forbidden', 'Sorry, you are not allowed to do that.', rest_authorization_required_code(wp));

export const routes = [
	route('/wp/v2/settings', { methods: READABLE, callback: get_item, permission }, { methods: EDITABLE, callback: not_yet, permission }),
];
