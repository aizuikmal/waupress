// ← wp-includes/rest-api/endpoints/class-wp-rest-users-controller.php
// /wp/v2/users (the author lists) and /wp/v2/users/me (the editor's preferences live in its meta).
import type { PhpValue } from '../../../php';
import type { WP } from '../../../wp-settings';
import { current_user_can, user_can } from '../../capabilities';
import { get_author_posts_url, rest_get_avatar_urls } from '../../link-template';
import { get_option } from '../../option';
import {
	EDITABLE, READABLE, collection_links, rest_url, filter_response_by_context, get_item_schema, rest_authorization_required_code, rest_ensure_response,
	not_yet, rest_error, route, wp_parse_id_list, wp_parse_list, type Link, type WP_REST_Request, type WP_REST_Response,
} from '../../rest-api';
import { get_user_by, get_user_meta, get_user_role, update_user_meta, type WP_User } from '../../user';

type UserRow = WP_User & { user_url: string; user_registered: string };
const ROW = 'SELECT ID, user_login, user_pass, user_email, user_nicename, display_name, user_activation_key, user_url, user_registered FROM wp_users';
const str = (v: PhpValue | undefined) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
// The editor's preferences (wp-preferences), stored per site: $wpdb->get_blog_prefix() . 'persisted_preferences'.
export const PREFERENCES_KEY = 'wp_persisted_preferences';

const resolve_id = (wp: WP, req: WP_REST_Request) => (req.params.id === 'me' ? wp.user?.ID ?? 0 : Number(req.params.id));

// @ports wp-includes/rest-api/endpoints/class-wp-rest-users-controller.php WP_REST_Users_Controller::prepare_item_for_response 7.2
async function prepare_item_for_response(wp: WP, user: UserRow, ctx: string): Promise<WP_REST_Response> {
	const role = await get_user_role(wp.db, user.ID);
	const roles = (await get_option(wp, 'wp_user_roles', {})) as Record<string, { capabilities: Record<string, boolean> }>;
	const meta = async (k: string) => str(await get_user_meta(wp.db, user.ID, k));
	const d: Record<string, unknown> = {
		id: user.ID, username: user.user_login, name: user.display_name,
		first_name: await meta('first_name'), last_name: await meta('last_name'), email: user.user_email,
		url: user.user_url, description: await meta('description'), link: get_author_posts_url(wp, user),
		locale: (await meta('locale')) || 'en_US', nickname: await meta('nickname'), slug: user.user_nicename,
		roles: role ? [role] : [], registered_date: user.user_registered.replace(' ', 'T') + '+00:00',
		capabilities: { ...roles[role]?.capabilities, ...(role ? { [role]: true } : {}) }, extra_capabilities: role ? { [role]: true } : {},
		avatar_urls: await rest_get_avatar_urls(wp, user.user_email),
		meta: ctx === 'edit' ? { persisted_preferences: (await get_user_meta(wp.db, user.ID, PREFERENCES_KEY)) || [] } : [],
	};
	filter_response_by_context(d, ctx, get_item_schema('/wp/v2/users'));
	const res = rest_ensure_response(d);
	const links: Record<string, Link[]> = { self: [{ href: rest_url(wp, `wp/v2/users/${user.ID}`) }], collection: [{ href: rest_url(wp, 'wp/v2/users') }] };
	res.links = links;
	return res;
}

async function get_item_permissions_check(wp: WP, req: WP_REST_Request) {
	const id = resolve_id(wp, req);
	if (req.params.id === 'me' && !wp.user) return rest_error('rest_not_logged_in', 'You are not currently logged in.', 401);
	if (!id || !(await get_user_by(wp.db, 'id', id))) return rest_error('rest_user_invalid_id', 'Invalid user ID.', 404);
	if (id === wp.user?.ID) return true as const;
	if (str(req.params.context) === 'edit' && !(await current_user_can(wp, 'list_users'))) return rest_error('rest_user_cannot_view', 'Sorry, you are not allowed to list users.', rest_authorization_required_code(wp));
	return true as const;
}

async function get_item(wp: WP, req: WP_REST_Request) {
	const user = (await wp.db.prepare(`${ROW} WHERE ID = ?`).bind(resolve_id(wp, req)).first<UserRow>())!;
	return prepare_item_for_response(wp, user, str(req.params.context) || 'view');
}

async function update_item_permissions_check(wp: WP, req: WP_REST_Request) {
	const id = resolve_id(wp, req);
	if (!id || !(await get_user_by(wp.db, 'id', id))) return rest_error('rest_user_invalid_id', 'Invalid user ID.', 404);
	if (id !== wp.user?.ID && !(await current_user_can(wp, 'edit_users'))) return rest_error('rest_cannot_edit', 'Sorry, you are not allowed to edit this user.', rest_authorization_required_code(wp));
	return true as const;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-users-controller.php WP_REST_Users_Controller::delete_item_permissions_check 7.2
async function delete_item_permissions_check(wp: WP, req: WP_REST_Request) {
	const id = resolve_id(wp, req);
	if (!id || !(await get_user_by(wp.db, 'id', id))) return rest_error('rest_user_invalid_id', 'Invalid user ID.', 404);
	return (await current_user_can(wp, 'delete_users')) || rest_error('rest_user_cannot_delete', 'Sorry, you are not allowed to delete this user.', rest_authorization_required_code(wp));
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-users-controller.php WP_REST_Users_Controller::update_item 7.2 (meta: persisted_preferences)
async function update_item(wp: WP, req: WP_REST_Request) {
	const id = resolve_id(wp, req);
	const meta = req.params.meta as Record<string, PhpValue> | undefined;
	if (meta && typeof meta === 'object' && 'persisted_preferences' in meta) await update_user_meta(wp.db, id, PREFERENCES_KEY, meta.persisted_preferences);
	const user = (await wp.db.prepare(`${ROW} WHERE ID = ?`).bind(id).first<UserRow>())!;
	return prepare_item_for_response(wp, user, 'edit');
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-users-controller.php WP_REST_Users_Controller::get_items_permissions_check 7.2
async function get_items_permissions_check(wp: WP, req: WP_REST_Request) {
	if (str(req.params.context) === 'edit' && !(await current_user_can(wp, 'list_users'))) return rest_error('rest_forbidden_context', 'Sorry, you are not allowed to list users.', rest_authorization_required_code(wp));
	if ((req.params.who === 'authors' || req.params.capabilities) && !(await current_user_can(wp, 'edit_posts'))) return rest_error('rest_forbidden_who', 'Sorry, you are not allowed to query users by this parameter.', rest_authorization_required_code(wp));
	return true as const;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-users-controller.php WP_REST_Users_Controller::get_items 7.2 (include, exclude, search, who=authors, capabilities, paging)
async function get_items(wp: WP, req: WP_REST_Request) {
	const p = req.params;
	const per_page = Math.min(100, Math.max(1, Number(p.per_page) || 10)), page = Math.max(1, Number(p.page) || 1);
	const include = wp_parse_id_list(p.include), exclude = wp_parse_id_list(p.exclude);
	let users = (await wp.db.prepare(`${ROW} ORDER BY display_name`).all<UserRow>()).results;
	if (include.length) users = users.filter(u => include.includes(u.ID));
	if (exclude.length) users = users.filter(u => !exclude.includes(u.ID));
	if (str(p.search)) { const s = str(p.search).replace(/\*/g, '').toLowerCase(); users = users.filter(u => [u.user_login, u.user_email, u.display_name, u.user_nicename, u.user_url].some(f => f.toLowerCase().includes(s))); }
	const caps = p.who === 'authors' ? ['edit_posts'] : wp_parse_list(p.capabilities);
	if (caps.length) {
		const keep: UserRow[] = [];
		for (const u of users) if ((await Promise.all(caps.map(c => user_can(wp, u, c)))).every(Boolean)) keep.push(u);
		users = keep;
	}
	const total = users.length;
	const items = await Promise.all(users.slice((page - 1) * per_page, page * per_page).map(u => prepare_item_for_response(wp, u, str(p.context) || 'view')));
	const link = collection_links(wp, 'wp/v2/users', req.query, page, Math.ceil(total / per_page));
	return rest_ensure_response(items, { 'X-WP-Total': total, 'X-WP-TotalPages': Math.ceil(total / per_page), ...(link ? { Link: link } : {}) });
}

export const routes = [
	route('/wp/v2/users',
		{ methods: READABLE, callback: get_items, permission: get_items_permissions_check },
		{ methods: ['POST'], callback: not_yet, permission: async wp => (await current_user_can(wp, 'create_users')) || rest_error('rest_cannot_create_user', 'Sorry, you are not allowed to create new users.', rest_authorization_required_code(wp)) }),
	route('/wp/v2/users/(?P<id>[\\d]+|me)',
		{ methods: READABLE, callback: get_item, permission: get_item_permissions_check },
		{ methods: EDITABLE, callback: update_item, permission: update_item_permissions_check },
		{ methods: ['DELETE'], callback: not_yet, permission: delete_item_permissions_check }),
];
