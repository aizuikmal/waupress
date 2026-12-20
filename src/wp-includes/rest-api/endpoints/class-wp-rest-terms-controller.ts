// ← wp-includes/rest-api/endpoints/class-wp-rest-terms-controller.php
// /wp/v2/categories, /wp/v2/tags and /wp/v2/wp_pattern_category: list, read, and add one from the editor.
import type { PhpValue } from '../../../php';
import type { WP } from '../../../wp-settings';
import { current_user_can } from '../../capabilities';
import { sanitize_title } from '../../formatting';
import { home_url } from '../../../wp-settings';
import {
	CREATABLE, EDITABLE, READABLE, collection_links, filter_response_by_context, get_item_schema, rest_authorization_required_code, rest_ensure_response,
	not_yet, rest_error, rest_url, route, wp_parse_id_list, type WP_REST_Request, type WP_REST_Response,
} from '../../rest-api';
import type { Term } from '../../taxonomy';

type TermRow = Term & { description: string };
const TAXONOMIES: Record<string, { taxonomy: string; hierarchical: boolean; link: string }> = {
	categories: { taxonomy: 'category', hierarchical: true, link: 'category' },
	tags: { taxonomy: 'post_tag', hierarchical: false, link: 'tag' },
	wp_pattern_category: { taxonomy: 'wp_pattern_category', hierarchical: false, link: 'wp_pattern_category' },
};
const str = (v: PhpValue | undefined) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
const SELECT = 'SELECT t.term_id, t.name, t.slug, tt.term_taxonomy_id, tt.taxonomy, tt.parent, tt.count, tt.description FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id';

// @ports wp-includes/taxonomy.php get_term_link 7.2 (pretty permalinks)
const get_term_link = (wp: WP, base: string, term: TermRow) =>
	wp.options.get('permalink_structure') ? home_url(wp, `${TAXONOMIES[base].link}/${term.slug}/`) : home_url(wp, `?${term.taxonomy === 'post_tag' ? 'tag' : term.taxonomy === 'category' ? 'cat' : term.taxonomy}=${term.taxonomy === 'category' ? term.term_id : term.slug}`);

// @ports wp-includes/rest-api/endpoints/class-wp-rest-terms-controller.php WP_REST_Terms_Controller::prepare_item_for_response 7.2
function prepare_item_for_response(wp: WP, base: string, term: TermRow, ctx: string): WP_REST_Response {
	const { hierarchical, taxonomy } = TAXONOMIES[base];
	const d: Record<string, unknown> = {
		id: term.term_id, count: term.count, description: term.description, link: get_term_link(wp, base, term),
		name: term.name, slug: term.slug, taxonomy,
	};
	if (hierarchical) d.parent = term.parent;
	d.meta = [];
	filter_response_by_context(d, ctx, get_item_schema(`/wp/v2/${base}`));
	const res = rest_ensure_response(d);
	res.links = {
		self: [{ href: rest_url(wp, `wp/v2/${base}/${term.term_id}`) }],
		collection: [{ href: rest_url(wp, `wp/v2/${base}`) }],
		about: [{ href: rest_url(wp, `wp/v2/taxonomies/${taxonomy}`) }],
	};
	if (term.parent) res.links.up = [{ embeddable: true, href: rest_url(wp, `wp/v2/${base}/${term.parent}`) }];
	const types = taxonomy === 'wp_pattern_category' ? ['blocks'] : ['posts'];
	res.links['https://api.w.org/post_type'] = types.map(t => ({ href: rest_url(wp, `wp/v2/${t}?${base}=${term.term_id}`) }));
	return res;
}

const ctx = (req: WP_REST_Request) => str(req.params.context) || 'view';
const edit_cap = (base: string) => (TAXONOMIES[base].hierarchical ? 'manage_categories' : base === 'wp_pattern_category' ? 'edit_posts' : 'manage_categories');

async function get_items_permissions_check(wp: WP, req: WP_REST_Request) {
	if (ctx(req) === 'edit' && !(await current_user_can(wp, 'edit_posts'))) return rest_error('rest_forbidden_context', 'Sorry, you are not allowed to edit terms in this taxonomy.', rest_authorization_required_code(wp));
	return true as const;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-terms-controller.php WP_REST_Terms_Controller::get_items 7.2 (include, exclude, search, post, parent, slug, orderby, hide_empty, paging)
async function get_items(wp: WP, req: WP_REST_Request) {
	const p = req.params, base = str(p.base);
	const where = ['tt.taxonomy = ?'], args: (string | number)[] = [TAXONOMIES[base].taxonomy];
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
	return rest_ensure_response(rows.map(t => prepare_item_for_response(wp, base, t, ctx(req))), headers);
}

async function get_term(wp: WP, req: WP_REST_Request): Promise<TermRow | WP_REST_Response> {
	const term = await wp.db.prepare(`${SELECT} WHERE t.term_id = ? AND tt.taxonomy = ?`).bind(Number(req.params.id), TAXONOMIES[str(req.params.base)].taxonomy).first<TermRow>();
	return term ?? rest_error('rest_term_invalid', 'Term does not exist.', 404);
}

async function get_item(wp: WP, req: WP_REST_Request) {
	const term = await get_term(wp, req);
	return 'status' in term ? term : prepare_item_for_response(wp, str(req.params.base), term, ctx(req));
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-terms-controller.php WP_REST_Terms_Controller::create_item 7.2
// @ports wp-includes/taxonomy.php wp_insert_term 7.2
async function create_item(wp: WP, req: WP_REST_Request) {
	const base = str(req.params.base), { taxonomy, hierarchical } = TAXONOMIES[base];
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

const create_item_permissions_check = async (wp: WP, req: WP_REST_Request) =>
	(await current_user_can(wp, edit_cap(str(req.params.base)))) || (str(req.params.base) === 'tags' && (await current_user_can(wp, 'edit_posts')))
		? true as const : rest_error('rest_cannot_create', 'Sorry, you are not allowed to create terms in this taxonomy.', rest_authorization_required_code(wp));

// The default category can be edited but not deleted.
async function delete_item_permissions_check(wp: WP, req: WP_REST_Request) {
	if (str(req.params.base) === 'categories' && Number(req.params.id) === Number(wp.options.get('default_category') ?? 1)) return rest_error('rest_cannot_delete', 'Sorry, you are not allowed to delete this term.', rest_authorization_required_code(wp));
	return (await current_user_can(wp, 'manage_categories')) ? true as const : rest_error('rest_cannot_delete', 'Sorry, you are not allowed to delete this term.', rest_authorization_required_code(wp));
}

const BASES = '(?P<base>categories|tags|wp_pattern_category)';
export const routes = [
	route(`/wp/v2/${BASES}`,
		{ methods: READABLE, callback: get_items, permission: get_items_permissions_check },
		{ methods: CREATABLE, callback: create_item, permission: create_item_permissions_check }),
	route(`/wp/v2/${BASES}/(?P<id>[\\d]+)`,
		{ methods: READABLE, callback: get_item },
		{ methods: EDITABLE, callback: not_yet, permission: async (wp, req) => (await current_user_can(wp, edit_cap(str(req.params.base)))) || rest_error('rest_cannot_update', 'Sorry, you are not allowed to edit this term.', rest_authorization_required_code(wp)) },
		{ methods: ['DELETE'], callback: not_yet, permission: delete_item_permissions_check }),
];
