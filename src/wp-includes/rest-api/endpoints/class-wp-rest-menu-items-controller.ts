// ← wp-includes/rest-api/endpoints/class-wp-rest-menu-items-controller.php
// /wp/v2/menu-items: the items of the classic menus (nav_menu_item posts), as wp_setup_nav_menu_item() reads them and
// wp_update_nav_menu_item() saves them. A posts controller for nav_menu_item.
import type { PhpValue } from '../../../php';
import type { WP } from '../../../wp-settings';
import { current_user_can } from '../../capabilities';
import type { Post } from '../../class-wp-query';
import { sanitize_text_field } from '../../formatting';
import { sanitize_html_class } from '../../general-template';
import { is_wp_error, wp_setup_nav_menu_item, wp_update_nav_menu_item, type MenuItem, type MenuItemData } from '../../nav-menu';
import { do_action } from '../../plugin';
import { get_post, get_post_meta, theme_post_types, wp_delete_post } from '../../post';
import { apply_the_title } from '../../post-template';
import {
	CREATABLE, DELETABLE, EDITABLE, READABLE, collection_links, filter_response_by_context, get_theme_item_schema, rest_authorization_required_code, rest_ensure_response,
	rest_error, rest_url, route, wp_parse_id_list, wp_parse_list, type Link, type WP_REST_Request, type WP_REST_Response,
} from '../../rest-api';
import { get_term } from '../../taxonomy';
import { check_has_read_only_access } from './class-wp-rest-menus-controller';
import { check_read_permission } from './class-wp-rest-posts-controller';

const str = (v: PhpValue | undefined) => (v === undefined || v === null || typeof v === 'object' ? '' : String(v));
const ctx = (req: WP_REST_Request) => str(req.params.context) || 'view';
const truthy = (v: PhpValue | undefined) => v === true || v === 'true' || v === '1' || v === 1;
const READ_ONLY = 'Sorry, you are not allowed to view menu items.';
const is_error = (v: unknown): v is WP_REST_Response => !!v && typeof v === 'object' && 'data' in v && 'headers' in v && typeof (v as WP_REST_Response).status === 'number';
const TAXONOMY_ROUTES: Record<string, string> = { category: 'categories', post_tag: 'tags' };

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menu-items-controller.php WP_REST_Menu_Items_Controller::get_nav_menu_item 7.2
async function get_nav_menu_item(wp: WP, id: PhpValue | undefined): Promise<MenuItem | WP_REST_Response> {
	const n = Math.trunc(Number(id)) || 0;
	const post = n > 0 ? await get_post(wp, n) : null;
	if (!post || post.post_type !== 'nav_menu_item') return rest_error('rest_post_invalid_id', 'Invalid post ID.', 404);
	return wp_setup_nav_menu_item(wp, { ...post });
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menu-items-controller.php WP_REST_Menu_Items_Controller::get_items_permissions_check 7.2
async function get_items_permissions_check(wp: WP, req: WP_REST_Request) {
	if (ctx(req) === 'edit' && !(await current_user_can(wp, 'edit_theme_options'))) return rest_error('rest_forbidden_context', 'Sorry, you are not allowed to edit posts in this post type.', rest_authorization_required_code(wp));
	return check_has_read_only_access(wp, READ_ONLY);
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menu-items-controller.php WP_REST_Menu_Items_Controller::get_item_permissions_check 7.2
async function get_item_permissions_check(wp: WP, req: WP_REST_Request) {
	const item = await get_nav_menu_item(wp, req.params.id);
	if (is_error(item)) return item;
	if (ctx(req) === 'edit' && !(await current_user_can(wp, 'edit_theme_options'))) return rest_error('rest_forbidden_context', 'Sorry, you are not allowed to edit this post.', rest_authorization_required_code(wp));
	if (!(await check_read_permission(wp, item))) return rest_error('rest_forbidden', 'Sorry, you are not allowed to do that.', rest_authorization_required_code(wp));
	return check_has_read_only_access(wp, READ_ONLY);
}

// The posts controller's create/update/delete checks (nav_menu_item's capabilities are all edit_theme_options).
const cap_check = (code: string, message: string, need_item: boolean) => async (wp: WP, req: WP_REST_Request) => {
	if (need_item) {
		const item = await get_nav_menu_item(wp, req.params.id);
		if (is_error(item)) return item;
	} else if (Number(req.params.id)) return rest_error('rest_post_exists', 'Cannot create existing post.', 400);
	return (await current_user_can(wp, 'edit_theme_options')) ? true as const : rest_error(code, message, rest_authorization_required_code(wp));
};

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menu-items-controller.php WP_REST_Menu_Items_Controller::get_menu_id 7.2
const get_menu_id = async (wp: WP, id: number) => (await wp.db.prepare(`SELECT tt.term_id FROM wp_term_relationships r JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id
	WHERE r.object_id = ? AND tt.taxonomy = 'nav_menu' ORDER BY tt.term_id LIMIT 1`).bind(id).first<{ term_id: number }>())?.term_id ?? 0;

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menu-items-controller.php WP_REST_Menu_Items_Controller::prepare_item_for_response 7.2
// @ports wp-includes/rest-api/endpoints/class-wp-rest-menu-items-controller.php WP_REST_Menu_Items_Controller::prepare_links 7.2
// @ports wp-includes/rest-api/endpoints/class-wp-rest-menu-items-controller.php WP_REST_Menu_Items_Controller::get_available_actions 7.2
async function prepare_item_for_response(wp: WP, post: Post, context: string): Promise<WP_REST_Response> {
	const item = (await get_nav_menu_item(wp, post.ID)) as MenuItem;
	const menu = await get_menu_id(wp, item.ID);
	const d: Record<string, unknown> = {
		id: item.ID,
		title: { raw: item.title, rendered: apply_the_title(item.title) },
		status: item.post_status, url: item.url, attr_title: item.attr_title, description: item.description, type: item.type, type_label: item.type_label,
		object: item.object, object_id: Math.abs(Math.trunc(Number(item.object_id)) || 0), parent: Math.trunc(Number(item.menu_item_parent)) || 0,
		menu_order: Number(item.menu_order) || 0, target: item.target, classes: item.classes, xfn: item.xfn.split(' ').map(sanitize_html_class),
		invalid: !!item._invalid, meta: [], menus: menu,
	};
	// The registered post meta (WP_REST_Post_Meta_Fields::get_value): the stored value, or its default.
	const schema = get_theme_item_schema(wp, '/wp/v2/menu-items');
	const meta: Record<string, unknown> = {};
	for (const [key, def] of Object.entries(schema?.properties?.meta?.properties ?? {})) {
		const v = await get_post_meta(wp, item.ID, key);
		meta[key] = v === '' ? def.default ?? '' : v;
	}
	if (Object.keys(meta).length) d.meta = meta;
	filter_response_by_context(d, context, schema);
	const res = rest_ensure_response(d);
	const self = rest_url(wp, `wp/v2/menu-items/${post.ID}`);
	const links: Record<string, Link[]> = {
		self: [{ href: self }],
		collection: [{ href: rest_url(wp, 'wp/v2/menu-items') }],
		about: [{ href: rest_url(wp, 'wp/v2/types/nav_menu_item') }],
		'https://api.w.org/term': [{ taxonomy: 'nav_menu', embeddable: true, href: rest_url(wp, `wp/v2/menus?post=${post.ID}`) }],
	};
	if (Number(item.object_id)) {
		let path = '', type = '';
		if (item.type === 'post_type') {
			// rest_get_route_for_post(): a post type in REST.
			const target = await get_post(wp, Number(item.object_id));
			const base = target && ({ post: 'posts', page: 'pages', attachment: 'media', wp_block: 'blocks', wp_navigation: 'navigation' } as Record<string, string>)[target.post_type];
			if (target && base) { path = `wp/v2/${base}/${target.ID}`; type = target.post_type; }
		} else if (item.type === 'taxonomy') {
			const term = await get_term(wp, Number(item.object_id));
			const base = term && TAXONOMY_ROUTES[term.taxonomy];
			if (term && base) { path = `wp/v2/${base}/${term.term_id}`; type = term.taxonomy; }
		}
		if (path && type) links['https://api.w.org/menu-item-object'] = [{ [item.type]: type, embeddable: true, href: rest_url(wp, path) }];
	}
	if (context === 'edit') {
		const rels: string[] = [];
		if (await current_user_can(wp, 'edit_theme_options')) rels.push('publish');
		if (await current_user_can(wp, 'unfiltered_html')) rels.push('unfiltered-html');
		if (await current_user_can(wp, 'edit_theme_options')) rels.push('create-menus', 'assign-menus');
		for (const rel of rels) links[`https://api.w.org/action-${rel}`] = [{ href: self }];
	}
	res.links = links;
	return res;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::get_items 7.2
// @ports wp-includes/rest-api/endpoints/class-wp-rest-menu-items-controller.php WP_REST_Menu_Items_Controller::prepare_items_query 7.2
// (status, menus, menus_exclude, include, exclude, search, menu_order, orderby, order, paging; 100 a page by default)
async function get_items(wp: WP, req: WP_REST_Request): Promise<WP_REST_Response> {
	const p = req.params;
	const per_page = Math.min(100, Math.max(1, Number(p.per_page) || 100));
	const page = Math.max(1, Number(p.page) || 1);
	const where = ["post_type = 'nav_menu_item'"], args: (string | number)[] = [];
	const statuses = wp_parse_list(p.status ?? 'publish');
	for (const s of statuses) {
		if (s !== 'publish' && !(await current_user_can(wp, 'edit_theme_options')))
			return rest_error('rest_invalid_param', 'Invalid parameter(s): status', 400, { params: { status: 'Status is forbidden.' } });
	}
	if (!statuses.includes('any')) { where.push(`post_status IN (${statuses.map(() => '?').join(',')})`); args.push(...statuses); }
	else where.push("post_status NOT IN ('trash', 'auto-draft', 'inherit')");
	const include = wp_parse_id_list(p.include), exclude = wp_parse_id_list(p.exclude);
	if (include.length) { where.push(`ID IN (${include.map(() => '?').join(',')})`); args.push(...include); }
	if (exclude.length) { where.push(`ID NOT IN (${exclude.map(() => '?').join(',')})`); args.push(...exclude); }
	if (str(p.search)) { where.push('(post_title LIKE ? OR post_excerpt LIKE ? OR post_content LIKE ?)'); const s = `%${str(p.search)}%`; args.push(s, s, s); }
	if (p.menu_order !== undefined) { where.push('menu_order = ?'); args.push(Number(p.menu_order) || 0); }
	const in_menus = (ids: number[]) => `ID IN (SELECT r.object_id FROM wp_term_relationships r JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id
		WHERE tt.taxonomy = 'nav_menu' AND tt.term_id IN (${ids.map(() => '?').join(',')}))`;
	const menus = wp_parse_id_list(p.menus), menus_exclude = wp_parse_id_list(p.menus_exclude);
	if (menus.length) { where.push(in_menus(menus)); args.push(...menus); }
	if (menus_exclude.length) { where.push(`NOT ${in_menus(menus_exclude)}`); args.push(...menus_exclude); }
	const orderby = { id: 'ID', include: 'ID', title: 'post_title', slug: 'post_name', date: 'post_date', modified: 'post_modified', parent: 'post_parent', menu_order: 'menu_order', author: 'post_author' }[str(p.orderby) || 'menu_order'] ?? 'menu_order';
	const order = str(p.order).toLowerCase() === 'desc' ? 'DESC' : 'ASC';
	const total = (await wp.db.prepare(`SELECT COUNT(*) n FROM wp_posts WHERE ${where.join(' AND ')}`).bind(...args).first<{ n: number }>())!.n;
	const rows = (await wp.db.prepare(`SELECT * FROM wp_posts WHERE ${where.join(' AND ')} ORDER BY ${orderby} ${order}, ID ASC LIMIT ? OFFSET ?`).bind(...args, per_page, (page - 1) * per_page).all<Post>()).results;
	const items: WP_REST_Response[] = [];
	for (const post of rows) if (await check_read_permission(wp, post)) items.push(await prepare_item_for_response(wp, post, ctx(req)));
	const pages = Math.ceil(total / per_page);
	const link = collection_links(wp, 'wp/v2/menu-items', req.query, page, pages, ['author', 'author_exclude', 'include', 'exclude', 'parent', 'parent_exclude', 'slug', 'status', 'search_columns', 'menus', 'menus_exclude']);
	return rest_ensure_response(items, { 'X-WP-Total': total, 'X-WP-TotalPages': pages, ...(link ? { Link: link } : {}) });
}

async function get_item(wp: WP, req: WP_REST_Request) {
	const item = await get_nav_menu_item(wp, req.params.id);
	return is_error(item) ? item : prepare_item_for_response(wp, item, ctx(req));
}

// What an item is saved with (wp_update_nav_menu_item's menu-item-* args), plus its menu.
type Prepared = Record<Exclude<keyof MenuItemData, 'menu-item-classes' | 'menu-item-xfn'>, string | number> & { 'menu-id': number; 'menu-item-classes': string | string[]; 'menu-item-xfn': string | string[] };

// The schema's arg_options sanitize callbacks: a list of class names; plain text.
const class_list = (v: PhpValue | undefined) => wp_parse_list(v).map(sanitize_html_class);

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menu-items-controller.php WP_REST_Menu_Items_Controller::prepare_item_for_database 7.2
async function prepare_item_for_database(wp: WP, req: WP_REST_Request): Promise<Prepared | WP_REST_Response> {
	const p = req.params;
	const existing = req.params.id === undefined ? null : await get_nav_menu_item(wp, req.params.id);
	let prepared: Prepared;
	if (existing && !is_error(existing)) {
		// Correct the menu position if this was the first item.
		const position = Number(existing.menu_order) === 0 ? 1 : existing.menu_order;
		prepared = {
			'menu-item-db-id': Number(p.id), 'menu-item-object-id': existing.object_id, 'menu-item-object': existing.object, 'menu-item-parent-id': existing.menu_item_parent,
			'menu-item-position': position, 'menu-item-type': existing.type, 'menu-item-title': existing.title, 'menu-item-url': existing.url,
			'menu-item-description': existing.description, 'menu-item-attr-title': existing.attr_title, 'menu-item-target': existing.target,
			'menu-item-classes': existing.classes, 'menu-item-xfn': existing.xfn.split(' '), 'menu-item-status': existing.post_status,
			'menu-id': await get_menu_id(wp, Number(p.id)),
		};
	} else {
		prepared = {
			'menu-id': 0, 'menu-item-db-id': 0, 'menu-item-object-id': 0, 'menu-item-object': '', 'menu-item-parent-id': 0, 'menu-item-position': 1,
			'menu-item-type': 'custom', 'menu-item-title': '', 'menu-item-url': '', 'menu-item-description': '', 'menu-item-attr-title': '',
			'menu-item-target': '', 'menu-item-classes': [], 'menu-item-xfn': [], 'menu-item-status': 'publish',
		};
	}
	const set = <K extends keyof Prepared>(key: K, name: string, sanitize: (v: PhpValue) => Prepared[K]) => {
		if (p[name] !== undefined && p[name] !== null) prepared[key] = sanitize(p[name]);
	};
	set('menu-item-db-id', 'id', v => Number(v));
	set('menu-item-object-id', 'object_id', v => Number(v));
	set('menu-item-object', 'object', v => str(v).toLowerCase().replace(/[^a-z0-9_-]/g, ''));
	set('menu-item-parent-id', 'parent', v => Number(v));
	set('menu-item-position', 'menu_order', v => Number(v));
	set('menu-item-type', 'type', v => str(v));
	set('menu-item-url', 'url', v => str(v));
	set('menu-item-description', 'description', v => sanitize_text_field(str(v)));
	set('menu-item-attr-title', 'attr_title', v => sanitize_text_field(str(v)));
	set('menu-item-target', 'target', v => str(v));
	set('menu-item-classes', 'classes', class_list);
	set('menu-item-xfn', 'xfn', class_list);
	set('menu-item-status', 'status', v => str(v));
	if (Number(p.menus)) prepared['menu-id'] = Math.abs(Math.trunc(Number(p.menus)));
	if (p.title !== undefined && p.title !== null) {
		if (typeof p.title === 'string') prepared['menu-item-title'] = p.title;
		else if (typeof p.title === 'object' && str((p.title as Record<string, PhpValue>).raw)) prepared['menu-item-title'] = str((p.title as Record<string, PhpValue>).raw);
	}
	const errors: [string, string][] = [];
	// Check if object id exists before saving.
	if (!prepared['menu-item-object']) {
		if (prepared['menu-item-type'] === 'taxonomy') {
			const term = await get_term(wp, Math.abs(Number(prepared['menu-item-object-id'])));
			if (!term) errors.push(['rest_term_invalid_id', 'Invalid term ID.']);
			else prepared['menu-item-object'] = term.taxonomy;
		} else if (prepared['menu-item-type'] === 'post_type') {
			const post = await get_post(wp, Math.abs(Number(prepared['menu-item-object-id'])));
			if (!post) errors.push(['rest_post_invalid_id', 'Invalid post ID.']);
			else prepared['menu-item-object'] = post.post_type;
		}
	}
	// If post type archive, check if post type exists.
	if (prepared['menu-item-type'] === 'post_type_archive' && !['post', 'page', 'attachment'].includes(String(prepared['menu-item-object']))) {
		if (!theme_post_types(wp).some(t => t.name === prepared['menu-item-object'])) errors.push(['rest_post_invalid_type', 'Invalid post type.']);
	}
	// Check if menu item is type custom, then title and url are required.
	if (prepared['menu-item-type'] === 'custom') {
		if (prepared['menu-item-title'] === '') errors.push(['rest_title_required', 'The title is required when using a custom menu item type.']);
		if (!prepared['menu-item-url']) errors.push(['rest_url_required', 'The url is required when using a custom menu item type.']);
	}
	if (errors.length) {
		// rest_convert_error_to_response(): the first error, the others under additional_errors.
		const [[code, message], ...more] = errors;
		const data: Record<string, unknown> = { code, message, data: { status: 400 } };
		if (more.length) data.additional_errors = more.map(([c, m]) => ({ code: c, message: m, data: { status: 400 } }));
		return { status: 400, data, headers: {} };
	}
	// The xfn and classes properties are arrays, but passed to wp_update_nav_menu_item as a string.
	for (const key of ['menu-item-xfn', 'menu-item-classes'] as const) {
		const v = prepared[key];
		prepared[key] = Array.isArray(v) ? v.join(' ') : String(v);
	}
	// Only draft / publish are valid post status for menu items.
	if (prepared['menu-item-status'] !== 'publish') prepared['menu-item-status'] = 'draft';
	return prepared;
}

// What a create starts from: the schema's defaults (CREATABLE endpoint args only).
const CREATE_DEFAULTS: Record<string, PhpValue> = { type: 'custom', status: 'publish', parent: 0, menu_order: 1, object_id: 0 };

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menu-items-controller.php WP_REST_Menu_Items_Controller::create_item 7.2
// @ports wp-includes/rest-api/endpoints/class-wp-rest-menu-items-controller.php WP_REST_Menu_Items_Controller::update_item 7.2
async function save_item(wp: WP, req: WP_REST_Request, creating: boolean): Promise<WP_REST_Response> {
	if (creating) req.params = { ...CREATE_DEFAULTS, ...req.params };
	else {
		const valid = await get_nav_menu_item(wp, req.params.id);
		if (is_error(valid)) return valid;
	}
	const prepared = await prepare_item_for_database(wp, req);
	if (is_error(prepared)) return prepared;
	const { 'menu-id': menu_id, ...data } = prepared;
	const id = await wp_update_nav_menu_item(wp, menu_id, Number(data['menu-item-db-id']), data as MenuItemData);
	if (is_wp_error(id)) return rest_error(id.error, id.message, id.error === (creating ? 'db_insert_error' : 'db_update_error') ? 500 : 400);
	const item = await get_nav_menu_item(wp, id);
	if (is_error(item)) return item;
	await do_action(wp, 'rest_insert_nav_menu_item', item, req, creating);
	await do_action(wp, 'rest_after_insert_nav_menu_item', item, req, creating);
	const res = await prepare_item_for_response(wp, (await get_post(wp, id))!, 'edit');
	if (creating) {
		res.status = 201;
		res.headers.Location = rest_url(wp, `wp/v2/menu-items/${id}`);
	}
	return res;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-menu-items-controller.php WP_REST_Menu_Items_Controller::delete_item 7.2
async function delete_item(wp: WP, req: WP_REST_Request) {
	const item = await get_nav_menu_item(wp, req.params.id);
	if (is_error(item)) return item;
	if (!truthy(req.params.force)) return rest_error('rest_trash_not_supported', "Menu items do not support trashing. Set 'force=true' to delete.", 501);
	const previous = await prepare_item_for_response(wp, (await get_post(wp, item.ID))!, ctx(req));
	if (!(await wp_delete_post(wp, item.ID))) return rest_error('rest_cannot_delete', 'The post cannot be deleted.', 500);
	const res = rest_ensure_response({ deleted: true, previous: previous.data });
	await do_action(wp, 'rest_delete_nav_menu_item', item, res, req);
	return res;
}

export const routes = [
	route('/wp/v2/menu-items',
		{ methods: READABLE, callback: get_items, permission: get_items_permissions_check },
		{ methods: CREATABLE, callback: (wp, req) => save_item(wp, req, true), permission: cap_check('rest_cannot_create', 'Sorry, you are not allowed to create posts as this user.', false) }),
	route('/wp/v2/menu-items/(?P<id>[\\d]+)',
		{ methods: READABLE, callback: get_item, permission: get_item_permissions_check },
		{ methods: EDITABLE, callback: (wp, req) => save_item(wp, req, false), permission: cap_check('rest_cannot_edit', 'Sorry, you are not allowed to edit this post.', true) },
		{ methods: DELETABLE, callback: delete_item, permission: cap_check('rest_cannot_delete', 'Sorry, you are not allowed to delete this post.', true) }),
];
