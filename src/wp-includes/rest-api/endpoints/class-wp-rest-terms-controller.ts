// ← wp-includes/rest-api/endpoints/class-wp-rest-terms-controller.php
// /wp/v2/<rest_base> for every taxonomy this controller serves (create_initial_rest_routes): /wp/v2/categories, /wp/v2/tags,
// /wp/v2/wp_pattern_category and the active theme's taxonomies shown in REST (Divi's /wp/v2/project_category and
// /wp/v2/project_tag): list, read, and add one from the editor.
import type { PhpValue } from '../../../php';
import type { WP } from '../../../wp-settings';
import { current_user_can } from '../../capabilities';
import { sanitize_title } from '../../formatting';
import { home_url } from '../../../wp-settings';
import {
	CREATABLE, CORE_REST_TAXONOMIES, EDITABLE, READABLE, collection_links, filter_response_by_context, get_theme_item_schema, rest_authorization_required_code, rest_ensure_response,
	not_yet, rest_error, rest_get_route_for_post_type_items, rest_url, route, wp_parse_id_list, type Schema, type WP_REST_Request, type WP_REST_Response,
} from '../../rest-api';
import { get_taxonomy, get_term_link, theme_taxonomies, type Term } from '../../taxonomy';

export type TermRow = Term & { description: string };

// @ports wp-includes/rest-api.php create_initial_rest_routes 7.2 (the taxonomies: a WP_REST_Terms_Controller for each taxonomy
// shown in REST whose controller it is)
// rest_base -> the taxonomy, for this request: WordPress's categories, tags and pattern categories (create_initial_taxonomies;
// nav_menu has its own controller, class-wp-rest-menus-controller.ts), then the active theme's taxonomies shown in REST.
type RestTaxonomy = { taxonomy: string; hierarchical: boolean; object_type: string[] };
function rest_taxonomies(wp: WP): Record<string, RestTaxonomy> {
	const out: Record<string, RestTaxonomy> = {
		categories: { taxonomy: 'category', hierarchical: true, object_type: ['post'] },
		tags: { taxonomy: 'post_tag', hierarchical: false, object_type: ['post'] },
		wp_pattern_category: { taxonomy: 'wp_pattern_category', ...CORE_REST_TAXONOMIES.wp_pattern_category },
	};
	for (const t of theme_taxonomies(wp)) {
		if (!t.show_in_rest) continue;
		// WP_Taxonomy::get_rest_controller(): the taxonomy's rest_controller_class, in its rest_namespace
		if ((t.rest_controller_class ?? 'WP_REST_Terms_Controller') !== 'WP_REST_Terms_Controller') throw new Error(`rest_controller_class ${t.rest_controller_class} (taxonomy ${t.name}) is not ported yet`);
		if ((t.rest_namespace ?? 'wp/v2') !== 'wp/v2') throw new Error(`rest_namespace ${t.rest_namespace} (taxonomy ${t.name}) is not ported yet`);
		// WP_REST_Terms_Controller::__construct: $this->rest_base = ! empty( $tax_obj->rest_base ) ? $tax_obj->rest_base : $tax_obj->name
		out[t.rest_base || t.name] = { taxonomy: t.name, hierarchical: t.hierarchical, object_type: t.object_type };
	}
	return out;
}
const tax_of = (wp: WP, base: string): RestTaxonomy => rest_taxonomies(wp)[base];
// $tax_obj->cap: wp_pattern_category has WordPress's default term capabilities, as get_taxonomy gives.
const taxonomy_caps = (wp: WP, name: string) => get_taxonomy(wp, name)?.cap ?? { manage_terms: 'manage_categories', edit_terms: 'manage_categories', delete_terms: 'manage_categories', assign_terms: 'edit_posts' };

// @ports wp-includes/rest-api/endpoints/class-wp-rest-terms-controller.php WP_REST_Terms_Controller::get_item_schema 7.2
// The schema WordPress publishes for the taxonomy (registered.json, the active theme's in themes.json). A taxonomy with none
// dumped (a theme's, before `npm run upstream theme-rest` lists it) has the categories' (hierarchical) or the tags' properties:
// the same but for the taxonomy enum, which only validates.
const get_tax_item_schema = (wp: WP, base: string): Schema | undefined =>
	get_theme_item_schema(wp, `/wp/v2/${base}`) ?? get_theme_item_schema(wp, tax_of(wp, base).hierarchical ? '/wp/v2/categories' : '/wp/v2/tags');
const str = (v: PhpValue | undefined) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
const SELECT = 'SELECT t.term_id, t.name, t.slug, tt.term_taxonomy_id, tt.taxonomy, tt.parent, tt.count, tt.description FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id';

// @ports wp-includes/rest-api/endpoints/class-wp-rest-terms-controller.php WP_REST_Terms_Controller::prepare_item_for_response 7.2
async function prepare_item_for_response(wp: WP, base: string, term: TermRow, ctx: string): Promise<WP_REST_Response> {
	const { hierarchical, taxonomy, object_type } = tax_of(wp, base);
	const d: Record<string, unknown> = {
		id: term.term_id, count: term.count, description: term.description, link: await get_term_link(wp, term as never),
		name: term.name, slug: term.slug, taxonomy,
	};
	if (hierarchical) d.parent = term.parent;
	d.meta = [];
	filter_response_by_context(d, ctx, get_tax_item_schema(wp, base));
	const res = rest_ensure_response(d);
	res.links = {
		self: [{ href: rest_url(wp, `wp/v2/${base}/${term.term_id}`) }],
		collection: [{ href: rest_url(wp, `wp/v2/${base}`) }],
		about: [{ href: rest_url(wp, `wp/v2/taxonomies/${taxonomy}`) }],
	};
	if (term.parent) res.links.up = [{ embeddable: true, href: rest_url(wp, `wp/v2/${base}/${term.parent}`) }];
	// @ports wp-includes/rest-api/endpoints/class-wp-rest-terms-controller.php WP_REST_Terms_Controller::prepare_links 7.2
	const post_type_links = [];
	for (const type of object_type) {
		const rest_path = rest_get_route_for_post_type_items(wp, type);
		if (!rest_path) continue;
		post_type_links.push({ href: rest_url(wp, `${rest_path}?${base}=${term.term_id}`) });
	}
	if (post_type_links.length) res.links['https://api.w.org/post_type'] = post_type_links;
	return res;
}

const ctx = (req: WP_REST_Request) => str(req.params.context) || 'view';
// What edit_term asks for, as served so far: manage_categories (a pattern category: edit_posts).
const edit_cap = (wp: WP, base: string) => (tax_of(wp, base).hierarchical ? 'manage_categories' : base === 'wp_pattern_category' ? 'edit_posts' : 'manage_categories');

// @ports wp-includes/rest-api/endpoints/class-wp-rest-terms-controller.php WP_REST_Terms_Controller::get_items_permissions_check 7.2
// (edit context: edit_posts, as served so far; WordPress asks for $tax_obj->cap->edit_terms)
async function get_items_permissions_check(wp: WP, req: WP_REST_Request) {
	if (ctx(req) === 'edit' && !(await current_user_can(wp, 'edit_posts'))) return rest_error('rest_forbidden_context', 'Sorry, you are not allowed to edit terms in this taxonomy.', rest_authorization_required_code(wp));
	return true as const;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-terms-controller.php WP_REST_Terms_Controller::get_items 7.2 (include, exclude, search, post, parent, slug, orderby, hide_empty, paging)
// The query and its paging headers, shared with the menus controller (nav_menu terms).
export async function query_terms(wp: WP, req: WP_REST_Request, taxonomy: string, base: string): Promise<{ rows: TermRow[]; headers: Record<string, string | number> }> {
	const p = req.params;
	const where = ['tt.taxonomy = ?'], args: (string | number)[] = [taxonomy];
	const include = wp_parse_id_list(p.include), exclude = wp_parse_id_list(p.exclude);
	if (include.length) { where.push(`t.term_id IN (${include.map(() => '?').join(',')})`); args.push(...include); }
	if (exclude.length) { where.push(`t.term_id NOT IN (${exclude.map(() => '?').join(',')})`); args.push(...exclude); }
	if (str(p.search)) { where.push('(t.name LIKE ? OR t.slug LIKE ?)'); args.push(`%${str(p.search)}%`, `%${str(p.search)}%`); }
	if (p.post !== undefined) { where.push('tt.term_taxonomy_id IN (SELECT term_taxonomy_id FROM wp_term_relationships WHERE object_id = ?)'); args.push(Number(p.post)); }
	if (p.parent !== undefined) { where.push('tt.parent = ?'); args.push(Number(p.parent)); }
	if (p.slug !== undefined) { where.push('t.slug = ?'); args.push(str(p.slug)); }
	if (p.hide_empty === 'true' || p.hide_empty === true) where.push('tt.count > 0');
	const orderby = { name: 't.name', id: 't.term_id', slug: 't.slug', count: 'tt.count', include: 't.term_id' }[str(p.orderby) || 'name'] ?? 't.name';
	const order = str(p.order).toLowerCase() === 'desc' ? 'DESC' : 'ASC';
	const per_page = p.per_page === '-1' ? 100 : Math.min(100, Math.max(1, Number(p.per_page) || 10)), page = Math.max(1, Number(p.page) || 1);
	const total = (await wp.db.prepare(`SELECT COUNT(*) n FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE ${where.join(' AND ')}`).bind(...args).first<{ n: number }>())!.n;
	const rows = (await wp.db.prepare(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY ${orderby} ${order} LIMIT ? OFFSET ?`).bind(...args, per_page, (page - 1) * per_page).all<TermRow>()).results;
	const pages = Math.ceil(total / per_page);
	const headers: Record<string, string | number> = { 'X-WP-Total': total, 'X-WP-TotalPages': pages };
	const link = collection_links(wp, `wp/v2/${base}`, req.query, page, pages);
	if (link) headers.Link = link;
	return { rows, headers };
}

async function get_items(wp: WP, req: WP_REST_Request) {
	const base = str(req.params.base);
	const { rows, headers } = await query_terms(wp, req, tax_of(wp, base).taxonomy, base);
	return rest_ensure_response(await Promise.all(rows.map(t => prepare_item_for_response(wp, base, t, ctx(req)))), headers);
}

async function get_term(wp: WP, req: WP_REST_Request): Promise<TermRow | WP_REST_Response> {
	const term = await wp.db.prepare(`${SELECT} WHERE t.term_id = ? AND tt.taxonomy = ?`).bind(Number(req.params.id), tax_of(wp, str(req.params.base)).taxonomy).first<TermRow>();
	return term ?? rest_error('rest_term_invalid', 'Term does not exist.', 404);
}

async function get_item(wp: WP, req: WP_REST_Request) {
	const term = await get_term(wp, req);
	return 'status' in term ? term : await prepare_item_for_response(wp, str(req.params.base), term, ctx(req));
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-terms-controller.php WP_REST_Terms_Controller::create_item 7.2
// @ports wp-includes/taxonomy.php wp_insert_term 7.2
async function create_item(wp: WP, req: WP_REST_Request) {
	const base = str(req.params.base), { taxonomy, hierarchical } = tax_of(wp, base);
	const name = str(req.params.name).trim();
	if (!name) return rest_error('empty_term_name', 'A name is required for this term.', 400);
	const parent = hierarchical ? Number(req.params.parent) || 0 : 0;
	const dupe = await wp.db.prepare(`${SELECT} WHERE tt.taxonomy = ? AND t.name = ? AND tt.parent = ?`).bind(taxonomy, name, parent).first<TermRow>();
	if (dupe) return rest_error('term_exists', 'A term with the name provided already exists with this parent.', 400, { term_id: dupe.term_id });
	const base_slug = sanitize_title(str(req.params.slug) || name) || 'term';
	let slug = base_slug, n = 2;
	while (await wp.db.prepare('SELECT 1 FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE t.slug = ? AND tt.taxonomy = ?').bind(slug, taxonomy).first()) slug = `${base_slug}-${n++}`;
	const t = await wp.db.prepare('INSERT INTO wp_terms (name, slug, term_group) VALUES (?, ?, 0)').bind(name, slug).run();
	await wp.db.prepare('INSERT INTO wp_term_taxonomy (term_id, taxonomy, description, parent, count) VALUES (?, ?, ?, ?, 0)').bind(t.meta.last_row_id, taxonomy, str(req.params.description), parent).run();
	req.params.id = String(t.meta.last_row_id);
	const res = (await get_item(wp, { ...req, params: { ...req.params, context: 'edit' } })) as WP_REST_Response;
	res.status = 201;
	res.headers.Location = rest_url(wp, `wp/v2/${base}/${t.meta.last_row_id}`);
	return res;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-terms-controller.php WP_REST_Terms_Controller::create_item_permissions_check 7.2
const create_item_permissions_check = async (wp: WP, req: WP_REST_Request) => {
	const { taxonomy, hierarchical } = tax_of(wp, str(req.params.base)), cap = taxonomy_caps(wp, taxonomy);
	return (await current_user_can(wp, hierarchical ? cap.edit_terms : cap.assign_terms))
		? true as const : rest_error('rest_cannot_create', 'Sorry, you are not allowed to create terms in this taxonomy.', rest_authorization_required_code(wp));
};

// The default category can be edited but not deleted.
async function delete_item_permissions_check(wp: WP, req: WP_REST_Request) {
	if (str(req.params.base) === 'categories' && Number(req.params.id) === Number(wp.options.get('default_category') ?? 1)) return rest_error('rest_cannot_delete', 'Sorry, you are not allowed to delete this term.', rest_authorization_required_code(wp));
	return (await current_user_can(wp, 'manage_categories')) ? true as const : rest_error('rest_cannot_delete', 'Sorry, you are not allowed to delete this term.', rest_authorization_required_code(wp));
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-terms-controller.php WP_REST_Terms_Controller::register_routes 7.2
// The two routes for every rest_base: registered while its taxonomy is (rest_taxonomies).
const registered = (wp: WP, groups: Record<string, string>) => tax_of(wp, groups.base) !== undefined;
const BASES = '(?P<base>[\\w-]+)';
export const routes = [
	{ ...route(`/wp/v2/${BASES}`,
		{ methods: READABLE, callback: get_items, permission: get_items_permissions_check },
		{ methods: CREATABLE, callback: create_item, permission: create_item_permissions_check }), registered },
	{ ...route(`/wp/v2/${BASES}/(?P<id>[\\d]+)`,
		{ methods: READABLE, callback: get_item },
		{ methods: EDITABLE, callback: not_yet, permission: async (wp, req) => (await current_user_can(wp, edit_cap(wp, str(req.params.base)))) || rest_error('rest_cannot_update', 'Sorry, you are not allowed to edit this term.', rest_authorization_required_code(wp)) },
		{ methods: ['DELETE'], callback: not_yet, permission: delete_item_permissions_check }), registered },
];
