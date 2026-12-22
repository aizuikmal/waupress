// ← wp-includes/rest-api/endpoints/class-wp-rest-menus-controller.php
// /wp/v2/menus: the classic menus (nav_menu terms), with the theme locations each is in and whether new top-level pages
// join it (auto_add). A terms controller for nav_menu, made and changed through wp_update_nav_menu_object.
import type { PhpValue } from '../../../php';
import type { WP } from '../../../wp-settings';
import { current_user_can } from '../../capabilities';
import { set_theme_mod } from '../../class-wp-customize-manager';
import { get_nav_menu_locations, get_registered_nav_menus, is_wp_error, wp_delete_nav_menu, wp_update_nav_menu_object } from '../../nav-menu';
import { get_option, update_option } from '../../option';
import { do_action } from '../../plugin';
import {
	CREATABLE, DELETABLE, EDITABLE, READABLE, filter_response_by_context, get_item_schema, rest_authorization_required_code, rest_ensure_response, rest_error,
	rest_url, route, type WP_REST_Request, type WP_REST_Response,
} from '../../rest-api';
import { query_terms, type TermRow } from './class-wp-rest-terms-controller';

const str = (v: PhpValue | undefined) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
const ctx = (req: WP_REST_Request) => str(req.params.context) || 'view';
const SELECT = 'SELECT t.term_id, t.name, t.slug, tt.term_taxonomy_id, tt.taxonomy, tt.parent, tt.count, tt.description FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id';

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menus-controller.php WP_REST_Menus_Controller::check_has_read_only_access 7.2
// (every post type in REST maps edit_posts to edit_posts or edit_theme_options)
export const check_has_read_only_access = async (wp: WP, message = 'Sorry, you are not allowed to view menus.') =>
	(await current_user_can(wp, 'edit_theme_options')) || (await current_user_can(wp, 'edit_posts'))
		? true as const : rest_error('rest_cannot_view', message, rest_authorization_required_code(wp));

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menus-controller.php WP_REST_Menus_Controller::get_items_permissions_check 7.2
async function get_items_permissions_check(wp: WP, req: WP_REST_Request) {
	if (ctx(req) === 'edit' && !(await current_user_can(wp, 'edit_theme_options'))) return rest_error('rest_forbidden_context', 'Sorry, you are not allowed to edit terms in this taxonomy.', rest_authorization_required_code(wp));
	return check_has_read_only_access(wp);
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-terms-controller.php WP_REST_Terms_Controller::get_term 7.2
async function get_term(wp: WP, id: PhpValue | undefined): Promise<TermRow | WP_REST_Response> {
	const n = Math.trunc(Number(id)) || 0;
	const term = n > 0 ? await wp.db.prepare(`${SELECT} WHERE t.term_id = ? AND tt.taxonomy = 'nav_menu'`).bind(n).first<TermRow>() : null;
	return term ?? rest_error('rest_term_invalid', 'Term does not exist.', 404);
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menus-controller.php WP_REST_Menus_Controller::get_item_permissions_check 7.2
async function get_item_permissions_check(wp: WP, req: WP_REST_Request) {
	const term = await get_term(wp, req.params.id);
	if ('status' in term) return term;
	if (ctx(req) === 'edit' && !(await current_user_can(wp, 'edit_theme_options'))) return rest_error('rest_forbidden_context', 'Sorry, you are not allowed to edit this term.', rest_authorization_required_code(wp));
	return check_has_read_only_access(wp);
}

// The terms controller's create/update/delete checks: nav_menu's capabilities are all edit_theme_options.
const cap_check = (code: string, message: string, need_term = true) => async (wp: WP, req: WP_REST_Request) => {
	if (need_term) {
		const term = await get_term(wp, req.params.id);
		if ('status' in term) return term;
	}
	return (await current_user_can(wp, 'edit_theme_options')) ? true as const : rest_error(code, message, rest_authorization_required_code(wp));
};

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menus-controller.php WP_REST_Menus_Controller::get_menu_auto_add 7.2
async function get_menu_auto_add(wp: WP, menu_id: number): Promise<boolean> {
	const option = (await get_option(wp, 'nav_menu_options', { auto_add: [] })) as { auto_add?: Record<string, PhpValue> } | false;
	return Object.values((option || {}).auto_add ?? {}).some(id => id === menu_id);
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menus-controller.php WP_REST_Menus_Controller::get_menu_locations 7.2
const get_menu_locations = async (wp: WP, menu_id: number) =>
	Object.entries(await get_nav_menu_locations(wp)).filter(([, id]) => id === menu_id).map(([location]) => location);

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menus-controller.php WP_REST_Menus_Controller::prepare_item_for_response 7.2
// @ports wp-includes/rest-api/endpoints/class-wp-rest-menus-controller.php WP_REST_Menus_Controller::prepare_links 7.2
async function prepare_item_for_response(wp: WP, term: TermRow, context: string): Promise<WP_REST_Response> {
	const locations = await get_menu_locations(wp, term.term_id);
	const d: Record<string, unknown> = {
		id: term.term_id, description: term.description, name: term.name, slug: term.slug, meta: [], locations, auto_add: await get_menu_auto_add(wp, term.term_id),
	};
	filter_response_by_context(d, context, get_item_schema('/wp/v2/menus'));
	const res = rest_ensure_response(d);
	res.links = {
		self: [{ href: rest_url(wp, `wp/v2/menus/${term.term_id}`) }],
		collection: [{ href: rest_url(wp, 'wp/v2/menus') }],
		about: [{ href: rest_url(wp, 'wp/v2/taxonomies/nav_menu') }],
		'https://api.w.org/post_type': [{ href: rest_url(wp, `wp/v2/menu-items?menus=${term.term_id}`) }],
	};
	if (locations.length) res.links['https://api.w.org/menu-location'] = locations.map(l => ({ href: rest_url(wp, `wp/v2/menu-locations/${l}`), embeddable: true }));
	return res;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-terms-controller.php WP_REST_Terms_Controller::get_items 7.2
async function get_items(wp: WP, req: WP_REST_Request) {
	const { rows, headers } = await query_terms(wp, req, 'nav_menu', 'menus');
	const items: WP_REST_Response[] = [];
	for (const term of rows) items.push(await prepare_item_for_response(wp, term, ctx(req)));
	return rest_ensure_response(items, headers);
}

async function get_item(wp: WP, req: WP_REST_Request) {
	const term = await get_term(wp, req.params.id);
	return 'status' in term ? term : prepare_item_for_response(wp, term, ctx(req));
}

// The locations arg's validate_callback (its schema's arg_options): a 400 from the server before the endpoint runs.
function invalid_locations(wp: WP, req: WP_REST_Request): WP_REST_Response | null {
	if (!req.has('locations')) return null;
	const registered = get_registered_nav_menus(wp);
	for (const location of Object.values((req.params.locations ?? {}) as Record<string, PhpValue>).map(String)) {
		if (location in registered) continue;
		return rest_error('rest_invalid_param', 'Invalid parameter(s): locations', 400, {
			params: { locations: 'Invalid menu location.' },
			details: { locations: { code: 'rest_invalid_menu_location', message: 'Invalid menu location.', data: { location } } },
		});
	}
	return null;
}

type MenuData = { 'menu-name'?: string; description?: string; slug?: string };
// @ports wp-includes/rest-api/endpoints/class-wp-rest-menus-controller.php WP_REST_Menus_Controller::prepare_item_for_database 7.2
function prepare_item_for_database(req: WP_REST_Request): MenuData {
	const p = req.params, out: MenuData = {};
	if (p.slug !== undefined && p.slug !== null) out.slug = str(p.slug);
	if (p.description !== undefined && p.description !== null) out.description = str(p.description);
	if (p.name !== undefined && p.name !== null) out['menu-name'] = str(p.name);
	return out;
}

const list_of = (v: PhpValue | undefined) => Object.values((v ?? {}) as Record<string, PhpValue>).map(String);

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menus-controller.php WP_REST_Menus_Controller::handle_locations 7.2
async function handle_locations(wp: WP, menu_id: number, req: WP_REST_Request) {
	if (!req.has('locations') || req.params.locations === null) return;
	const new_locations: Record<string, number> = {};
	for (const location of list_of(req.params.locations)) new_locations[location] = menu_id;
	const assigned: Record<string, number> = {};
	for (const [location, id] of Object.entries(await get_nav_menu_locations(wp))) if (id !== menu_id) assigned[location] = id;
	await set_theme_mod(wp, 'nav_menu_locations', { ...assigned, ...new_locations });
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menus-controller.php WP_REST_Menus_Controller::handle_auto_add 7.2
async function handle_auto_add(wp: WP, menu_id: number, req: WP_REST_Request) {
	if (!req.has('auto_add') || req.params.auto_add === null) return;
	const option = { ...(((await get_option(wp, 'nav_menu_options', { auto_add: [] })) || {}) as Record<string, PhpValue>) };
	const list = Object.values((option.auto_add ?? {}) as Record<string, PhpValue>);
	const v = req.params.auto_add, auto_add = v === true || v === 'true' || v === '1' || v === 1;
	const i = list.findIndex(id => id === menu_id);
	if (auto_add && i === -1) list.push(menu_id);
	else if (!auto_add && i !== -1) list.splice(i, 1);
	option.auto_add = list;
	await update_option(wp, 'nav_menu_options', option);
	await do_action(wp, 'wp_update_nav_menu', menu_id, []);
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menus-controller.php WP_REST_Menus_Controller::create_item 7.2
async function create_item(wp: WP, req: WP_REST_Request) {
	const invalid = invalid_locations(wp, req);
	if (invalid) return invalid;
	const prepared = prepare_item_for_database(req);
	const term_id = await wp_update_nav_menu_object(wp, 0, prepared);
	if (is_wp_error(term_id)) {
		if (term_id.error === 'menu_exists') {
			// get_term_by( 'name', … ): MySQL compares names without case.
			const existing = (await wp.db.prepare(`${SELECT} WHERE tt.taxonomy = 'nav_menu' AND t.name = ? COLLATE NOCASE LIMIT 1`).bind(prepared['menu-name'] ?? '').first<TermRow>())!.term_id;
			// add_data() twice: the first data (the term id) is kept as additional_data.
			return { status: 400, data: { code: term_id.error, message: term_id.message, data: { status: 400, term_id: existing }, additional_data: [existing] }, headers: {} };
		}
		return rest_error(term_id.error, term_id.message, 400);
	}
	const term = (await get_term(wp, term_id)) as TermRow;
	await do_action(wp, 'rest_insert_nav_menu', term, req, true);
	await handle_locations(wp, term.term_id, req);
	await handle_auto_add(wp, term.term_id, req);
	await do_action(wp, 'rest_after_insert_nav_menu', term, req, true);
	const res = await prepare_item_for_response(wp, term, 'view');
	res.status = 201;
	res.headers.Location = rest_url(wp, `wp/v2/menus/${term.term_id}`);
	return res;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menus-controller.php WP_REST_Menus_Controller::update_item 7.2
// (the menu is always saved: a missing description goes back to empty, as wp_update_nav_menu_object does)
async function update_item(wp: WP, req: WP_REST_Request) {
	const invalid = invalid_locations(wp, req);
	if (invalid) return invalid;
	let term = await get_term(wp, req.params.id);
	if ('status' in term) return term;
	const prepared = prepare_item_for_database(req);
	prepared['menu-name'] ??= term.name;
	const update = await wp_update_nav_menu_object(wp, term.term_id, prepared);
	if (is_wp_error(update)) return rest_error(update.error, update.message, 400);
	term = (await get_term(wp, term.term_id)) as TermRow;
	await do_action(wp, 'rest_insert_nav_menu', term, req, false);
	await handle_locations(wp, term.term_id, req);
	await handle_auto_add(wp, term.term_id, req);
	await do_action(wp, 'rest_after_insert_nav_menu', term, req, false);
	return prepare_item_for_response(wp, term, 'view');
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menus-controller.php WP_REST_Menus_Controller::delete_item 7.2
async function delete_item(wp: WP, req: WP_REST_Request) {
	const term = await get_term(wp, req.params.id);
	if ('status' in term) return term;
	const v = req.params.force, force = v === true || v === 'true' || v === '1' || v === 1;
	if (!force) return rest_error('rest_trash_not_supported', "Menus do not support trashing. Set 'force=true' to delete.", 501);
	const previous = await prepare_item_for_response(wp, term, 'view');
	const result = await wp_delete_nav_menu(wp, term.term_id);
	if (!result || is_wp_error(result)) return rest_error('rest_cannot_delete', 'The menu cannot be deleted.', 500);
	const res = rest_ensure_response({ deleted: true, previous: previous.data });
	await do_action(wp, 'rest_delete_nav_menu', term, res, req);
	return res;
}

export const routes = [
	route('/wp/v2/menus',
		{ methods: READABLE, callback: get_items, permission: get_items_permissions_check },
		{ methods: CREATABLE, callback: create_item, permission: cap_check('rest_cannot_create', 'Sorry, you are not allowed to create terms in this taxonomy.', false) }),
	route('/wp/v2/menus/(?P<id>[\\d]+)',
		{ methods: READABLE, callback: get_item, permission: get_item_permissions_check },
		{ methods: EDITABLE, callback: update_item, permission: cap_check('rest_cannot_update', 'Sorry, you are not allowed to edit this term.') },
		{ methods: DELETABLE, callback: delete_item, permission: cap_check('rest_cannot_delete', 'Sorry, you are not allowed to delete this term.') }),
];
