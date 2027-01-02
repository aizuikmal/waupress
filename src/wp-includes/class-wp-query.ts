// ← wp-includes/class-wp-query.php: the part of WP_Query the admin lists use so far.
import { apply_filters, do_action } from './plugin';
import type { WP } from '../wp-settings';
import { can_post, current_user_can } from './capabilities';
import { get_post_status, get_post_type_object } from './post';
import { is_admin } from '../wp-settings';
import { maybe_unserialize } from '../php';
import type { Term } from './taxonomy';
import { get_user_by, type WP_User } from './user';

export type Post = {
	ID: number; post_author: number; post_date: string; post_date_gmt: string; post_content: string; post_title: string;
	post_excerpt: string; post_status: string; comment_status: string; ping_status: string; post_password: string;
	post_name: string; post_modified: string; post_modified_gmt: string; post_parent: number; guid: string;
	menu_order: number; post_type: string; post_mime_type: string; comment_count: number;
};

// @ports wp-includes/class-wp-post.php WP_Post 7.2 (its public properties as json_encode() prints the object: a post as
// get_post() keeps it, "raw"; the author and the comment count as the strings the database gives)
export function wp_post_json(post: Post): Record<string, unknown> {
	const row = post as Post & Partial<Record<'to_ping' | 'pinged' | 'post_content_filtered', string>>;
	return {
		ID: post.ID, post_author: String(post.post_author), post_date: post.post_date, post_date_gmt: post.post_date_gmt, post_content: post.post_content,
		post_title: post.post_title, post_excerpt: post.post_excerpt, post_status: post.post_status, comment_status: post.comment_status,
		ping_status: post.ping_status, post_password: post.post_password, post_name: post.post_name, to_ping: row.to_ping ?? '', pinged: row.pinged ?? '',
		post_modified: post.post_modified, post_modified_gmt: post.post_modified_gmt, post_content_filtered: row.post_content_filtered ?? '',
		post_parent: Number(post.post_parent), guid: post.guid, menu_order: Number(post.menu_order), post_type: post.post_type, post_mime_type: post.post_mime_type,
		comment_count: String(post.comment_count), filter: 'raw',
	};
}

export type QueryVars = {
	post_type: string;
	post_types?: string[];       // several types (post_type IN), in place of post_type
	post_status?: string;        // one status, '' = every status shown in "All"
	author?: number;
	s?: string;
	m?: number;                  // YYYYMM
	cat?: number;                // category id (and its children)
	category_name?: string;      // category slug
	tag?: string;                // tag slug
	orderby?: string;            // date | title | comment_count | modified | rand
	order?: string;              // ASC | DESC
	paged?: number;
	offset?: number;             // in place of the page's
	posts_per_page: number;      // -1: all
	post__in?: number[];
	// a taxonomy's query var (?project_category=slug), or a tax_query clause: slugs IN / NOT IN (children of hierarchical terms included)
	// (field 'id': terms are term ids)
	tax_query?: { taxonomy: string; slug?: string; terms?: string[] | number[]; field?: 'id' | 'slug'; operator?: 'IN' | 'NOT IN'; hierarchical: boolean }[];
	// '!=': no such meta, or not that value (WP_Meta_Query's NOT EXISTS OR != clause)
	meta_query?: { key: string; compare: 'NOT EXISTS' | 'EXISTS' | 'IN' | 'NOT IN' | '!='; value?: string[] }[];
	// Attachments (the Media Library):
	post_statuses?: string[];    // several statuses ('inherit', 'private'); replaces post_status
	post_mime_type?: string;     // 'image', 'image/png', or a comma-separated list
	post_parent?: number;
	post__not_in?: number[];
	year?: number;
	monthnum?: number;
	search_filename?: boolean;   // wp_allow_query_attachment_by_filename: search _wp_attached_file too
};

// @ports wp-includes/post.php wp_post_mime_type_where 7.2
export function wp_post_mime_type_where(post_mime_types: string, alias = 'p'): { sql: string; args: string[] } {
	const ors: string[] = [], args: string[] = [];
	for (const raw of post_mime_types.split(',').map(t => t.trim()).filter(Boolean)) {
		const m = /^([a-z0-9*\-]+)(?:\/([a-z0-9*\-+.]+))?/i.exec(raw.replace(/\s/g, ''));
		if (!m) continue;
		const [, type, sub] = m;
		if (type === '*' && (!sub || sub === '*')) continue;
		let v = sub ? `${type}/${sub}` : `${type}/%`;
		v = v.replace(/\*/g, '%');
		if (v.includes('%')) { ors.push(`${alias}.post_mime_type LIKE ?`); } else ors.push(`${alias}.post_mime_type = ?`);
		args.push(v);
	}
	return { sql: ors.length ? `(${ors.join(' OR ')})` : '', args };
}

// Statuses listed under "All" in wp-admin (show_in_admin_all_list), in registration order.
export const ADMIN_ALL_STATUSES = ['publish', 'future', 'draft', 'pending', 'private'];
const STOPWORDS = new Set('about an are as at be by com for from how in is it of on or that the this to was what when where who will with www'.split(' '));

// @ports wp-includes/class-wp-query.php WP_Query::parse_search_terms 7.2
function search_terms(s: string): string[] {
	const raw = s.replace(/[\r\n]/g, '').match(/".*?("|$)|((?<=[\t ",+])|^)[^\t ",+]+/g) ?? [];
	const terms = raw.map(t => t.replace(/^"|"$/g, '').trim())
		.filter(t => t && !(t.length === 1 && /^[a-z-]$/i.test(t)) && !STOPWORDS.has(t.toLowerCase()));
	return terms.length && terms.length <= 9 ? terms : [s];
}
const like = (s: string) => `%${s.replace(/[\\%_]/g, c => '\\' + c)}%`;

// @ports wp-includes/class-wp-query.php WP_Query::get_posts 7.2 (admin lists: status, author, search, month, terms, order, paging)
export async function wp_query(wp: WP, q: QueryVars): Promise<{ posts: Post[]; found_posts: number }> {
	const where: string[] = [q.post_types ? `p.post_type IN (${q.post_types.map(() => '?').join(',') || "''"})` : 'p.post_type = ?'];
	const args: unknown[] = q.post_types ? [...q.post_types] : [q.post_type];
	const uid = wp.user?.ID ?? 0;
	const readPrivate = await current_user_can(wp, q.post_type === 'page' ? 'read_private_pages' : 'read_private_posts');

	if (q.post_statuses) {
		where.push(`p.post_status IN (${q.post_statuses.map(() => '?').join(',')})`); args.push(...q.post_statuses);
	} else if (q.post_status) {
		where.push('p.post_status = ?'); args.push(q.post_status);
		if (q.post_status === 'private' && !readPrivate) { where.push('p.post_author = ?'); args.push(uid); }
	} else {
		const open = ADMIN_ALL_STATUSES.filter(s => s !== 'private');
		where.push(`(p.post_status IN (${open.map(() => '?').join(',')})${readPrivate ? " OR p.post_status = 'private'" : " OR (p.post_status = 'private' AND p.post_author = ?)"})`);
		args.push(...open);
		if (!readPrivate) args.push(uid);
	}
	if (q.author) { where.push('p.post_author = ?'); args.push(q.author); }
	if (q.post__in) { where.push(`p.ID IN (${q.post__in.map(() => '?').join(',') || '0'})`); args.push(...q.post__in); }
	if (q.post__not_in?.length) { where.push(`p.ID NOT IN (${q.post__not_in.map(() => '?').join(',')})`); args.push(...q.post__not_in); }
	if (q.post_parent !== undefined) { where.push('p.post_parent = ?'); args.push(q.post_parent); }
	if (q.post_mime_type) { const mt = wp_post_mime_type_where(q.post_mime_type); if (mt.sql) { where.push(mt.sql); args.push(...mt.args); } }
	if (q.year) { where.push("CAST(substr(p.post_date, 1, 4) AS INTEGER) = ?"); args.push(q.year); }
	if (q.monthnum) { where.push("CAST(substr(p.post_date, 6, 2) AS INTEGER) = ?"); args.push(q.monthnum); }
	if (q.m) { where.push("substr(p.post_date, 1, 7) = ?"); args.push(`${String(q.m).slice(0, 4)}-${String(q.m).slice(4, 6)}`); }

	// Categories include their children, as WordPress's tax query does.
	const termFilter = async (taxonomy: string, by: 'id' | 'slug', value: number | string | string[] | number[], hierarchical = false, not = false) => {
		const { results } = await wp.db.prepare(`SELECT tt.term_id, tt.parent, tt.term_taxonomy_id, t.slug FROM wp_term_taxonomy tt JOIN wp_terms t ON t.term_id = tt.term_id WHERE tt.taxonomy = ?`)
			.bind(taxonomy).all<{ term_id: number; parent: number; term_taxonomy_id: number; slug: string }>();
		const values: (number | string)[] = [value].flat();
		const ids = new Set<number>(results.filter(r => values.includes(by === 'id' ? r.term_id : r.slug)).map(r => r.term_id));
		if (taxonomy === 'category' || hierarchical) for (let grew = true; grew;) { grew = false; for (const r of results) if (ids.has(r.parent) && !ids.has(r.term_id)) { ids.add(r.term_id); grew = true; } }
		const tts = results.filter(r => ids.has(r.term_id)).map(r => r.term_taxonomy_id);
		where.push(`p.ID ${not ? 'NOT ' : ''}IN (SELECT object_id FROM wp_term_relationships WHERE term_taxonomy_id IN (${tts.join(',') || '0'}))`);
	};
	if (q.cat) await termFilter('category', 'id', q.cat);
	if (q.category_name) await termFilter('category', 'slug', q.category_name);
	if (q.tag) await termFilter('post_tag', 'slug', q.tag);
	for (const t of q.tax_query ?? []) await termFilter(t.taxonomy, t.field === 'id' ? 'id' : 'slug', t.field === 'id' ? (t.terms ?? []).map(Number) : (t.terms as string[] | undefined) ?? t.slug ?? '', t.hierarchical, t.operator === 'NOT IN');
	for (const m of q.meta_query ?? []) {
		if (m.compare === 'NOT IN') { where.push(`p.ID IN (SELECT post_id FROM wp_postmeta WHERE meta_key = ? AND meta_value NOT IN (${(m.value ?? []).map(() => '?').join(',') || "''"}))`); args.push(m.key, ...(m.value ?? [])); }
		else if (m.compare === 'IN') { where.push(`p.ID IN (SELECT post_id FROM wp_postmeta WHERE meta_key = ? AND meta_value IN (${(m.value ?? []).map(() => '?').join(',') || "''"}))`); args.push(m.key, ...(m.value ?? [])); }
		else if (m.compare === '!=') { where.push('p.ID NOT IN (SELECT post_id FROM wp_postmeta WHERE meta_key = ? AND meta_value = ?)'); args.push(m.key, m.value?.[0] ?? ''); }
		else { where.push(`p.ID ${m.compare === 'NOT EXISTS' ? 'NOT ' : ''}IN (SELECT post_id FROM wp_postmeta WHERE meta_key = ?)`); args.push(m.key); }
	}

	// @ports wp-includes/class-wp-query.php WP_Query::parse_search 7.2
	// @ports wp-includes/class-wp-query.php WP_Query::parse_search_order 7.2
	let searchOrder = '';
	if (q.s) {
		const terms = search_terms(q.s);
		for (const term of terms) {
			const exclude = term.startsWith('-');
			const t = exclude ? term.slice(1) : term;
			const [op, join] = exclude ? ['NOT LIKE', 'AND'] : ['LIKE', 'OR'];
			// With search_filename, the file name (_wp_attached_file) matches too (_filter_query_attachment_filenames).
			const file = q.search_filename ? ` ${join} p.ID ${exclude ? 'NOT ' : ''}IN (SELECT post_id FROM wp_postmeta WHERE meta_key = '_wp_attached_file' AND meta_value LIKE ? ESCAPE '\\')` : '';
			where.push(`(p.post_title ${op} ? ESCAPE '\\' ${join} p.post_excerpt ${op} ? ESCAPE '\\' ${join} p.post_content ${op} ? ESCAPE '\\'${file})`);
			args.push(like(t), like(t), like(t));
			if (file) args.push(like(t));
		}
		const titles = terms.filter(t => !t.startsWith('-')).map(t => `p.post_title LIKE '${like(t).replace(/'/g, "''")}' ESCAPE '\\'`);
		if (terms.length > 1) {
			const full = /(?:\s|^)-/.test(q.s) ? '' : like(q.s).replace(/'/g, "''");
			let cases = full ? `WHEN p.post_title LIKE '${full}' ESCAPE '\\' THEN 1 ` : '';
			if (titles.length < 7) cases += `WHEN ${titles.join(' AND ')} THEN 2 ` + (titles.length > 1 ? `WHEN ${titles.join(' OR ')} THEN 3 ` : '');
			if (full) cases += `WHEN p.post_excerpt LIKE '${full}' ESCAPE '\\' THEN 4 WHEN p.post_content LIKE '${full}' ESCAPE '\\' THEN 5 `;
			searchOrder = cases ? `(CASE ${cases}ELSE 6 END)` : '';
		} else if (titles.length) {
			searchOrder = `${titles[0]} DESC`;
		}
	}

	const column: Record<string, string> = { date: 'p.post_date', title: 'p.post_title', comment_count: 'p.comment_count', modified: 'p.post_modified', ID: 'p.ID', author: 'p.post_author', name: 'p.post_name', parent: 'p.post_parent', menu_order: 'p.menu_order', menuOrder: 'p.menu_order' };
	const order = (q.order ?? '').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
	// Several columns ("menu_order title") share the order; titles compare without case, as MySQL's collation does.
	const by = (q.orderby ?? '').split(/[\s,]+/).filter(k => column[k]).map(k => `${column[k]}${k === 'title' ? ' COLLATE NOCASE' : ''} ${order}`);
	let orderBy = by.length ? by.join(', ') : `p.post_date ${order}`;
	// Equal dates come back in ID order, as MySQL reads them from the type_status_date index.
	if (orderBy.startsWith('p.post_date')) orderBy += `, p.ID ${order}`;
	if (q.orderby === 'post__in' && q.post__in) orderBy = `CASE p.ID ${q.post__in.map((id, i) => `WHEN ${Number(id)} THEN ${i}`).join(' ')} END`;
	// WP_Query::parse_orderby(): 'rand' is RAND() (SQLite's RANDOM()), with no order.
	if (q.orderby === 'rand') orderBy = 'RANDOM()';
	// (equal dates in ID order: MySQL scans the table for a search, and its sort keeps that order)
	if (q.s && !q.orderby && searchOrder) orderBy = `${searchOrder}, p.post_date DESC, p.ID ASC`;

	const sqlWhere = where.join(' AND ');
	const found = (await wp.db.prepare(`SELECT COUNT(*) n FROM wp_posts p WHERE ${sqlWhere}`).bind(...args).first<{ n: number }>())?.n ?? 0;
	const page = Math.max(1, q.paged ?? 1);
	const per_page = q.posts_per_page < 0 ? -1 : q.posts_per_page;
	const { results } = await wp.db.prepare(`SELECT p.* FROM wp_posts p WHERE ${sqlWhere} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
		.bind(...args, per_page, per_page < 0 ? 0 : q.offset ?? (page - 1) * per_page).all<Post>();
	return { posts: results, found_posts: found };
}

// @ports wp-includes/post.php wp_count_posts 7.2 ('readable': others' private posts only with read_private_posts)
export async function wp_count_posts(wp: WP, type: string): Promise<Record<string, number>> {
	const readPrivate = await current_user_can(wp, type === 'page' ? 'read_private_pages' : 'read_private_posts');
	const { results } = await wp.db.prepare(`SELECT post_status s, COUNT(*) n FROM wp_posts WHERE post_type = ?${readPrivate ? '' : " AND (post_status != 'private' OR post_author = ?)"} GROUP BY post_status`)
		.bind(...(readPrivate ? [type] : [type, wp.user?.ID ?? 0])).all<{ s: string; n: number }>();
	return Object.fromEntries(results.map(r => [r.s, r.n]));
}

// ---------------------------------------------------------------------------------------------
// The public site's queries: the main query from the request and the Query Loop block's queries.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type QV = Record<string, any>;
type Flag = 'is_single' | 'is_page' | 'is_singular' | 'is_archive' | 'is_category' | 'is_tag' | 'is_tax' | 'is_author' | 'is_date' | 'is_year'
	| 'is_month' | 'is_day' | 'is_time' | 'is_search' | 'is_home' | 'is_front_page' | 'is_posts_page' | 'is_404' | 'is_paged' | 'is_preview'
	| 'is_feed' | 'is_embed' | 'is_attachment' | 'is_privacy_policy' | 'is_post_type_archive';
export type WP_Query = Record<Flag, boolean> & {
	query: QV;                    // the vars as given
	query_vars: QV;               // after parse_query
	posts: Post[];
	post_count: number;
	found_posts: number;
	max_num_pages: number;
	queried_object: Post | Term | WP_User | null;
	queried_object_id: number;
	main: boolean;
	in_the_loop?: boolean;        // a secondary query's loop running ($query->the_post()); the main one's is wp.globals.in_the_loop
	thumbnails_cached?: boolean;  // update_post_thumbnail_cache() ran for it (a post thumbnail printed in its loop)
};

const FLAGS: Flag[] = ['is_single', 'is_page', 'is_singular', 'is_archive', 'is_category', 'is_tag', 'is_tax', 'is_author', 'is_date', 'is_year',
	'is_month', 'is_day', 'is_time', 'is_search', 'is_home', 'is_front_page', 'is_posts_page', 'is_404', 'is_paged', 'is_preview', 'is_feed', 'is_embed',
	'is_attachment', 'is_privacy_policy', 'is_post_type_archive'];
const absint = (v: unknown) => Math.abs(parseInt(String(v ?? 0), 10) || 0);
const str = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');

// @ports wp-includes/functions.php wp_checkdate 7.2
const wp_checkdate = (m: number, d: number, y: number) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };

// @ports wp-includes/class-wp-query.php WP_Query::__construct 7.2 (no query: the $wp_query a request without a main query has,
// such as a REST request)
export function empty_wp_query(): WP_Query {
	return Object.assign(Object.fromEntries(FLAGS.map(f => [f, false])) as Record<Flag, boolean>, {
		query: {}, query_vars: {}, posts: [], post_count: 0, found_posts: 0, max_num_pages: 0, queried_object: null, queried_object_id: 0, main: false,
	});
}

// @ports wp-includes/class-wp-query.php WP_Query::parse_query 7.2 (no feeds, embeds, custom taxonomies or post types)
export async function parse_query(wp: WP, query: QV, main = false): Promise<WP_Query> {
	const q: WP_Query = Object.assign(Object.fromEntries(FLAGS.map(f => [f, false])) as Record<Flag, boolean>, {
		query, query_vars: { ...query }, posts: [], post_count: 0, found_posts: 0, max_num_pages: 0, queried_object: null, queried_object_id: 0, main,
	});
	const v = q.query_vars;
	if (v.p !== undefined && (typeof v.p === 'object' || parseInt(v.p, 10) < 0)) { v.p = 0; v.error = '404'; } else v.p = parseInt(v.p ?? 0, 10) || 0;
	for (const k of ['page_id', 'year', 'monthnum', 'day', 'paged']) v[k] = absint(v[k]);
	v.m = str(v.m).replace(/[^0-9]/g, '');
	v.cat = str(v.cat).replace(/[^0-9,-]/g, '');
	v.author = str(v.author).replace(/[^0-9,-]/g, '');
	for (const k of ['pagename', 'name', 'author_name', 'category_name', 'tag']) v[k] = str(v[k]).trim();
	if (typeof v.s !== 'string' || v.s.length > 1600) v.s = '';
	v.attachment = str(v.attachment).trim();
	v.attachment_id = absint(v.attachment_id);
	if (v.attachment || v.attachment_id) { q.is_single = true; q.is_attachment = true; }
	else if (v.name) q.is_single = true;
	else if (v.p) q.is_single = true;
	else if (v.pagename || v.page_id) { q.is_page = true; q.is_single = false; }
	else {
		if ('s' in query) q.is_search = true;
		if (v.day) {
			if (v.monthnum && v.year && !wp_checkdate(v.monthnum, v.day, v.year)) v.error = '404';
			else { q.is_day = true; q.is_date = true; }
		}
		if (v.monthnum && !q.is_date) { if (v.monthnum > 12) v.error = '404'; else { q.is_month = true; q.is_date = true; } }
		if (v.year && !q.is_date) { q.is_year = true; q.is_date = true; }
		if (v.m) {
			q.is_date = true;
			if (v.m.length > 9) q.is_time = true; else if (v.m.length > 7) q.is_day = true; else if (v.m.length > 5) q.is_month = true; else q.is_year = true;
		}
		if ((v.cat && !v.cat.startsWith('-')) || v.category_name) q.is_category = true;
		if (v.tag) q.is_tag = true;
		if (Array.isArray(v.tax_query) && v.tax_query.some((t: QV) => t?.operator && t.operator !== 'NOT IN')) for (const t of v.tax_query) {
			if (t.taxonomy === 'category') q.is_category = true; else if (t.taxonomy === 'post_tag') q.is_tag = true; else q.is_tax = true;
		}
		q.is_author = !!(v.author && v.author !== '0') || !!v.author_name;
		q.is_archive = q.is_date || q.is_author || q.is_category || q.is_tag || q.is_tax;
	}
	if (v.paged > 1) q.is_paged = true;
	if (str(v.preview)) q.is_preview = true;
	q.is_singular = q.is_single || q.is_page || q.is_attachment;
	if (!(q.is_singular || q.is_archive || q.is_search || q.is_feed || q.is_404)) q.is_home = true;
	const show_on_front = wp.options.get('show_on_front'), page_on_front = Number(wp.options.get('page_on_front') ?? 0), page_for_posts = Number(wp.options.get('page_for_posts') ?? 0);
	if (q.is_home && show_on_front === 'page' && page_on_front) {
		const keys = Object.keys(query).filter(k => !(k === 'pagename' && query[k] === ''));
		if (!keys.filter(k => !['preview', 'page', 'paged', 'cpage'].includes(k)).length) {
			q.is_page = true; q.is_home = false; v.page_id = page_on_front;
			if (v.paged) { v.page = v.paged; delete v.paged; }
		}
	}
	if (v.pagename) {
		const page = await get_page_by_path(wp, v.pagename);
		if (page) { q.queried_object = page; q.queried_object_id = page.ID; }
		if (show_on_front === 'page' && q.queried_object_id && page_for_posts === q.queried_object_id) { q.is_page = false; q.is_home = true; q.is_posts_page = true; }
		if (q.queried_object_id && Number(wp.options.get('wp_page_for_privacy_policy') ?? 0) === q.queried_object_id) q.is_privacy_policy = true;
	}
	if (v.page_id) {
		if (show_on_front === 'page' && page_for_posts === v.page_id) { q.is_page = false; q.is_home = true; q.is_posts_page = true; }
		if (Number(wp.options.get('wp_page_for_privacy_policy') ?? 0) === v.page_id) q.is_privacy_policy = true;
	}
	q.is_singular = q.is_single || q.is_page || q.is_attachment;
	if (v.error === '404') set_404(q);
	// @ports wp-includes/query.php is_front_page 7.2
	q.is_front_page = (show_on_front === 'posts' && q.is_home) || (show_on_front === 'page' && page_on_front > 0 && q.is_page && (v.page_id === page_on_front || q.queried_object_id === page_on_front));
	return q;
}

// @ports wp-includes/class-wp-query.php WP_Query::set_404 7.2
export function set_404(q: WP_Query) {
	for (const f of FLAGS) q[f] = false;
	q.is_404 = true;
}

// @ports wp-includes/post.php get_page_by_path 7.2 (hierarchical paths)
export async function get_page_by_path(wp: WP, path: string, post_type = 'page'): Promise<Post | null> {
	const parts = decodeURIComponent(path).split('/').filter(Boolean).map(s => s.toLowerCase());
	if (!parts.length) return null;
	const { results } = await wp.db.prepare(`SELECT * FROM wp_posts WHERE post_name IN (${parts.map(() => '?').join(',')}) AND post_type IN (?, 'attachment')`)
		.bind(...parts, post_type).all<Post>();
	const by_id = new Map(results.map(r => [r.ID, r]));
	// Walk up: each ancestor must match the path, and the top one must have no parent. A match of the asked-for
	// type wins; an attachment is the fallback.
	let found: Post | null = null;
	for (const page of results.filter(r => r.post_name === parts[parts.length - 1])) {
		let p: Post | undefined = page, i = parts.length - 1;
		while (p && i > 0 && p.post_parent && by_id.get(p.post_parent)?.post_name === parts[i - 1]) { p = by_id.get(p.post_parent); i--; }
		if (i === 0 && p && !p.post_parent) { found = page; if (page.post_type === post_type) break; }
	}
	return found;
}

const like_param = (s: string) => `%${s.replace(/[\\%_]/g, c => '\\' + c)}%`;

// @ports wp-includes/class-wp-query.php WP_Query::get_posts 7.2 (the public site: statuses (and 'readable' private posts),
// stickies, singular visibility; pre_get_posts)
export async function get_posts(wp: WP, q: WP_Query): Promise<void> {
	await do_action(wp, 'pre_get_posts', q); // a theme can change the query here ($query->set( … ): q.query_vars)
	const v = q.query_vars;
	const where: string[] = ['1=1'];
	const args: unknown[] = [];
	const uid = wp.user?.ID ?? 0;
	v.ignore_sticky_posts ??= false;
	if (v.post_type === undefined) v.post_type = q.is_search ? 'any' : '';
	if (!v.posts_per_page) v.posts_per_page = Number(wp.options.get('posts_per_page') ?? 10);
	v.posts_per_page = parseInt(v.posts_per_page, 10);
	v.nopaging ??= v.posts_per_page === -1;
	if (v.posts_per_page < -1) v.posts_per_page = Math.abs(v.posts_per_page); else if (v.posts_per_page === 0) v.posts_per_page = 1;
	let post_type: string = v.post_type;

	if (v.p) { where.push('p.ID = ?'); args.push(v.p); }
	else if (Array.isArray(v.post__in) && v.post__in.length) { where.push(`p.ID IN (${v.post__in.map(() => '?').join(',')})`); args.push(...v.post__in); }
	if (Array.isArray(v.post__not_in) && v.post__not_in.length) where.push(`p.ID NOT IN (${[...v.post__not_in].sort((a, b) => a - b).map(Number).join(',')})`);
	if (v.name) { where.push('p.post_name = ?'); args.push(v.name); }
	else if (v.pagename && q.is_posts_page) {
		// The page for posts (Reading Settings) lists the posts, like the home page.
	} else if (v.pagename) {
		const page = q.queried_object_id ? q.queried_object as Post : await get_page_by_path(wp, v.pagename);
		where.push('p.ID = ?'); args.push(page?.ID ?? 0);
		if (!post_type) post_type = 'page';
		// A path that names an attachment.
		if (page?.post_type === 'attachment') { q.is_attachment = true; post_type = 'attachment'; v.post_type = 'attachment'; q.is_page = true; v.attachment_id = page.ID; }
	} else if (v.attachment) {
		v.attachment = sanitize_title_for_query(v.attachment.split('/').filter(Boolean).pop() ?? '');
		v.name = v.attachment;
		where.push('p.post_name = ?'); args.push(v.attachment);
	} else if (v.page_id) { where.push('p.ID = ?'); args.push(v.page_id); if (!post_type) post_type = 'page'; }
	// An attachment asked for by number wins over a post number.
	if (v.attachment_id && !v.p) { v.p = v.attachment_id; where.push('p.ID = ?'); args.push(v.p); }
	if (v.year) { where.push("substr(p.post_date, 1, 4) = ?"); args.push(String(v.year).padStart(4, '0')); }
	if (v.monthnum) { where.push("CAST(substr(p.post_date, 6, 2) AS INTEGER) = ?"); args.push(v.monthnum); }
	if (v.day) { where.push("CAST(substr(p.post_date, 9, 2) AS INTEGER) = ?"); args.push(v.day); }
	if (v.m) {
		const m = v.m as string;
		where.push('substr(p.post_date, 1, 4) = ?'); args.push(m.slice(0, 4));
		if (m.length > 5) { where.push('substr(p.post_date, 6, 2) = ?'); args.push(m.slice(4, 6)); }
		if (m.length > 7) { where.push('substr(p.post_date, 9, 2) = ?'); args.push(m.slice(6, 8)); }
	}
	if (v.author_name) {
		const author = await wp.db.prepare('SELECT ID FROM wp_users WHERE user_nicename = ?').bind(sanitize_title_for_query(v.author_name)).first<{ ID: number }>();
		v.author = String(author?.ID ?? 0);
	}
	if (v.author) {
		const ids = String(v.author).split(',').map(Number).filter(n => n);
		const inc = ids.filter(n => n > 0), exc = ids.filter(n => n < 0).map(n => -n);
		if (inc.length) where.push(`p.post_author IN (${inc.join(',')})`);
		if (exc.length) where.push(`p.post_author NOT IN (${exc.join(',')})`);
		if (!inc.length && !exc.length) where.push('p.post_author = 0');
	}
	if (v.post_parent !== undefined && v.post_parent !== '') { where.push('p.post_parent = ?'); args.push(absint(v.post_parent)); }

	// Terms: a category includes its children.
	const terms = async (taxonomy: string, field: 'term_id' | 'slug', values: (string | number)[], operator = 'IN') => {
		const { results } = await wp.db.prepare('SELECT tt.term_id, tt.parent, tt.term_taxonomy_id, t.slug FROM wp_term_taxonomy tt JOIN wp_terms t ON t.term_id = tt.term_id WHERE tt.taxonomy = ?')
			.bind(taxonomy).all<{ term_id: number; parent: number; term_taxonomy_id: number; slug: string }>();
		const ids = new Set(results.filter(r => values.map(String).includes(String(r[field]))).map(r => r.term_id));
		if (taxonomy === 'category') for (let grew = true; grew;) { grew = false; for (const r of results) if (ids.has(r.parent) && !ids.has(r.term_id)) { ids.add(r.term_id); grew = true; } }
		const tts = results.filter(r => ids.has(r.term_id)).map(r => r.term_taxonomy_id);
		where.push(`p.ID ${operator === 'NOT IN' ? 'NOT IN' : 'IN'} (SELECT object_id FROM wp_term_relationships WHERE term_taxonomy_id IN (${tts.join(',') || '0'}))`);
	};
	if (v.cat) {
		const ids = String(v.cat).split(',').map(Number).filter(n => n);
		if (ids.some(n => n > 0)) await terms('category', 'term_id', ids.filter(n => n > 0));
		if (ids.some(n => n < 0)) await terms('category', 'term_id', ids.filter(n => n < 0).map(n => -n), 'NOT IN');
	}
	if (v.category_name) await terms('category', 'slug', [v.category_name.split('/').filter(Boolean).pop()]);
	if (v.tag) await terms('post_tag', 'slug', v.tag.split(/[,+]/).map((s: string) => s.trim()));
	for (const t of Array.isArray(v.tax_query) ? v.tax_query : []) {
		if (!t?.taxonomy || !Array.isArray(t.terms) || !t.terms.length) continue;
		await terms(t.taxonomy, t.field === 'slug' ? 'slug' : 'term_id', t.terms, t.operator);
	}

	// Search: each term in the title, excerpt or content; ordered by relevance.
	let search_order = '';
	if (v.s) {
		const parsed = search_terms(v.s);
		for (const term of parsed) {
			const exclude = term.startsWith('-') && term.length > 1;
			const t = exclude ? term.slice(1) : term;
			const [op, join] = exclude ? ['NOT LIKE', 'AND'] : ['LIKE', 'OR'];
			where.push(`(p.post_title ${op} ? ESCAPE '\\' ${join} p.post_excerpt ${op} ? ESCAPE '\\' ${join} p.post_content ${op} ? ESCAPE '\\')`);
			args.push(like_param(t), like_param(t), like_param(t));
		}
		if (!wp.user) where.push("p.post_password = ''");
		const titles = parsed.filter(t => !t.startsWith('-')).map(t => `p.post_title LIKE '${like_param(t).replace(/'/g, "''")}' ESCAPE '\\'`);
		if (parsed.length > 1) {
			const full = /(?:\s|^)-/.test(v.s) ? '' : like_param(v.s).replace(/'/g, "''");
			let cases = full ? `WHEN p.post_title LIKE '${full}' ESCAPE '\\' THEN 1 ` : '';
			if (titles.length < 7) cases += `WHEN ${titles.join(' AND ')} THEN 2 ` + (titles.length > 1 ? `WHEN ${titles.join(' OR ')} THEN 3 ` : '');
			if (full) cases += `WHEN p.post_excerpt LIKE '${full}' ESCAPE '\\' THEN 4 WHEN p.post_content LIKE '${full}' ESCAPE '\\' THEN 5 `;
			search_order = cases ? `(CASE ${cases}ELSE 6 END)` : '';
		} else if (titles.length) search_order = `${titles[0]} DESC`;
	}

	// Post types and statuses.
	const searchable = ['post', 'page'];
	const types = q.is_attachment ? ['attachment'] : post_type === 'any' ? searchable : Array.isArray(post_type) ? post_type : post_type ? [post_type] : [q.is_page ? 'page' : 'post'];
	if (v.post_status && !q.is_singular) {
		const statuses = (Array.isArray(v.post_status) ? v.post_status : String(v.post_status).split(',')).map((s: string) => s.trim());
		where.push(`p.post_type IN (${types.map(t => `'${t}'`).join(',')})`);
		const list = (st: string[]) => st.map((s: string) => `'${s.replace(/[^a-z0-9_-]/g, '')}'`).join(',');
		if (statuses.includes('any')) { /* every status */ }
		else if (v.perm === 'readable' && statuses.includes('private')) {
			// 'readable': private posts for those who may read them (read_private_posts of the one post type) or their author.
			const others = statuses.filter((s: string) => s !== 'private');
			const can = await current_user_can(wp, types.length === 1 && types[0] === 'page' ? 'read_private_pages' : 'read_private_posts');
			const clauses = [...(others.length ? [`(p.post_status IN (${list(others)}))`] : []), can ? "(p.post_status = 'private')" : `(p.post_author = ${uid} AND p.post_status = 'private')`];
			where.push(`(${clauses.join(' OR ')})`);
		} else where.push(`p.post_status IN (${list(statuses)})`);
	} else if (!q.is_singular) {
		const clauses: string[] = [];
		for (const t of [...types].sort()) {
			let c = `(p.post_type = '${t}' AND (p.post_status = 'publish'`;
			if (wp.user) c += (await current_user_can(wp, t === 'page' ? 'read_private_pages' : 'read_private_posts')) ? ` \nOR p.post_status = 'private'` : ` \nOR (p.post_author = ${uid} AND p.post_status = 'private')`;
			clauses.push(c + '))');
		}
		where.push(`(${clauses.join(' OR ')})`);
	} else where.push(`p.post_type IN (${types.map(t => `'${t}'`).join(',')})`);

	const column: Record<string, string> = { date: 'p.post_date', title: 'p.post_title', comment_count: 'p.comment_count', modified: 'p.post_modified', ID: 'p.ID', author: 'p.post_author', name: 'p.post_name', parent: 'p.post_parent', menu_order: 'p.menu_order' };
	const order = String(v.order ?? '').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
	let order_by = v.orderby && column[v.orderby] ? `${column[v.orderby]} ${order}` : `p.post_date ${order}`;
	// (equal dates in ID order: MySQL scans the table for a search, and its sort keeps that order)
	if (v.s && !v.orderby && search_order) order_by = `${search_order}, p.post_date DESC, p.ID ASC`;

	const sql_where = where.join(' AND ');
	let limit = '';
	const page = Math.max(1, v.paged || 1);
	if (!v.nopaging && !q.is_singular) {
		const offset = v.offset !== undefined && v.offset !== '' && !isNaN(Number(v.offset)) ? absint(v.offset) : (page - 1) * v.posts_per_page;
		limit = ` LIMIT ${v.posts_per_page} OFFSET ${offset}`;
	}
	q.posts = (await wp.db.prepare(`SELECT p.* FROM wp_posts p WHERE ${sql_where} ORDER BY ${order_by}, p.ID DESC${limit}`).bind(...args).all<Post>()).results;
	// @ports wp-includes/class-wp-query.php WP_Query::set_found_posts 7.2
	if (limit) {
		q.found_posts = (await wp.db.prepare(`SELECT COUNT(*) n FROM wp_posts p WHERE ${sql_where}`).bind(...args).first<{ n: number }>())?.n ?? 0;
		q.max_num_pages = Math.ceil(q.found_posts / v.posts_per_page);
	} else { q.found_posts = q.posts.length; q.max_num_pages = q.posts.length ? 1 : 0; }

	// A single post that is not published: drafts only for those who may edit them (preview), private for readers.
	if (q.posts.length && (q.is_single || q.is_page)) {
		const post = q.posts[0];
		if (post.post_type === 'attachment' && !post.post_parent) { q.is_page = false; q.is_single = true; q.is_attachment = true; }
		const status = post.post_type === 'attachment' ? await get_post_status(wp, post) : post.post_status; // an attachment has its parent's status
		if (status !== 'publish') {
			const type = post.post_type === 'page' ? 'page' : 'post';
			if (!wp.user) q.posts = [];
			else if (['draft', 'pending', 'future', 'auto-draft'].includes(status)) {
				if (!(await can_post(wp, post, 'edit'))) q.posts = [];
				else { q.is_preview = true; if (status !== 'future') q.posts[0] = { ...post, post_date: current_mysql(wp) }; }
			} else if (status === 'private') { if (post.post_author !== uid && !(await current_user_can(wp, `read_private_${type}s`))) q.posts = []; }
			else if (!['inherit'].includes(status)) q.posts = [];
		}
	}

	// Sticky posts first on the home page.
	const sticky = (maybe_unserialize(wp.options.get('sticky_posts') ?? 'a:0:{}') as unknown as number[]) ?? [];
	let stickies = (Array.isArray(sticky) ? sticky : Object.values(sticky)).map(Number);
	if (q.is_home && page <= 1 && stickies.length && !v.ignore_sticky_posts) {
		let offset = 0;
		for (let i = 0; i < q.posts.length; i++) {
			if (!stickies.includes(q.posts[i].ID)) continue;
			const [p] = q.posts.splice(i, 1);
			q.posts.splice(offset++, 0, p);
			stickies = stickies.filter(id => id !== p.ID);
		}
		if (stickies.length && Array.isArray(v.post__not_in)) stickies = stickies.filter(id => !v.post__not_in.includes(id));
		if (stickies.length) {
			const t = types.length === 1 ? types[0] : 'post';
			const { results } = await wp.db.prepare(`SELECT * FROM wp_posts WHERE ID IN (${stickies.join(',')}) AND post_type = ? AND post_status = 'publish' ORDER BY post_date DESC`).bind(t).all<Post>();
			for (const p of results) q.posts.splice(offset++, 0, p);
		}
	}
	q.post_count = q.posts.length;
	if (q.is_singular && q.posts.length && !q.queried_object) { q.queried_object = q.posts[0]; q.queried_object_id = q.posts[0].ID; }
}

const current_mysql = (wp: WP) => new Date(Date.now() + Number(wp.options.get('gmt_offset') ?? 0) * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
// @ports wp-includes/formatting.php sanitize_title_for_query 7.2
const sanitize_title_for_query = (s: string) => decodeURIComponent(s).toLowerCase();

// @ports wp-includes/class-wp-query.php WP_Query::fill_query_vars 7.2
const FILL_KEYS = ['error', 'm', 'p', 'post_parent', 'subpost', 'subpost_id', 'attachment', 'attachment_id', 'name', 'pagename', 'page_id', 'second', 'minute', 'hour', 'day',
	'monthnum', 'year', 'w', 'category_name', 'tag', 'cat', 'tag_id', 'author', 'author_name', 'feed', 'tb', 'paged', 'meta_key', 'meta_value', 'preview', 's', 'sentence',
	'title', 'fields', 'menu_order', 'embed'];
const FILL_ARRAY_KEYS = ['category__in', 'category__not_in', 'category__and', 'post__in', 'post__not_in', 'post_name__in', 'tag__in', 'tag__not_in', 'tag__and',
	'tag_slug__in', 'tag_slug__and', 'post_parent__in', 'post_parent__not_in', 'author__in', 'author__not_in', 'search_columns'];
// The flags json_encode() prints, in the order WP_Query declares them.
const JSON_FLAGS = ['is_single', 'is_preview', 'is_page', 'is_archive', 'is_date', 'is_year', 'is_month', 'is_day', 'is_time', 'is_author', 'is_category', 'is_tag',
	'is_tax', 'is_search', 'is_feed', 'is_comment_feed', 'is_trackback', 'is_home', 'is_privacy_policy', 'is_404', 'is_embed', 'is_paged', 'is_admin', 'is_attachment',
	'is_singular', 'is_robots', 'is_favicon', 'is_sitemap', 'is_random', 'is_posts_page', 'is_post_type_archive'];
// The query vars wp_query_json() follows through parse_query() and get_posts(); another one throws.
const JSON_VARS = new Set(['posts_per_page', 'post_type', 'post_status', 'perm', 'paged', 'offset', 'orderby', 'order', 'nopaging', 'post__not_in', 'et_is_home', 'tax_query', 'cat']);
// get_post_stati(): the statuses in their registration order.
const POST_STATI = ['publish', 'future', 'draft', 'pending', 'private', 'trash', 'auto-draft', 'inherit'];
// WP_Query::parse_orderby()'s columns for the orderby values wp_query_json() follows.
const ORDERBY_COLUMNS: Record<string, string> = {
	post_name: 'post_name', post_author: 'post_author', post_date: 'post_date', post_title: 'post_title', post_modified: 'post_modified', post_parent: 'post_parent',
	post_type: 'post_type', name: 'post_name', author: 'post_author', date: 'post_date', title: 'post_title', modified: 'post_modified', parent: 'post_parent',
	type: 'post_type', ID: 'ID', menu_order: 'menu_order', comment_count: 'comment_count',
};
const php_int = (v: unknown) => (typeof v === 'number' ? Math.trunc(v) : typeof v === 'boolean' ? Number(v) : parseInt(String(v ?? ''), 10) || 0);
const php_empty = (v: unknown) => v === undefined || v === null || v === false || v === '' || v === 0 || v === '0' || (Array.isArray(v) && !v.length);

// ---- WP_Tax_Query as wp_query_json() prints it, for the clauses Divi's modules give (tax_query, cat) ----
type TaxClause = Record<string, unknown>;
// urldecode()
const urldecode = (s: string) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s.replace(/\+/g, ' '); } };
// @ports wp-includes/class-wp-query.php WP_Query::parse_tax_query 7.2 (a tax_query given and cat: what wp_query_json() follows)
function json_parse_tax_query(qv: Record<string, unknown>): TaxClause[] {
	const tax_query: TaxClause[] = Array.isArray(qv.tax_query) && qv.tax_query.length ? [...qv.tax_query as TaxClause[]] : [];
	// If query string 'cat' is an array, implode it.
	if (Array.isArray(qv.cat)) qv.cat = qv.cat.join(',');
	// Category stuff.
	if (!php_empty(qv.cat)) {
		const cat_array = urldecode(String(qv.cat)).split(/[,\s]+/).map(c => php_int(c)).sort((a, b) => a - b);
		qv.cat = cat_array.join(',');
		const cat_in = cat_array.filter(c => c > 0), cat_not_in = cat_array.filter(c => c < 0).map(Math.abs);
		if (cat_in.length) tax_query.push({ taxonomy: 'category', terms: cat_in, field: 'term_id', include_children: true });
		if (cat_not_in.length) tax_query.push({ taxonomy: 'category', terms: cat_not_in, field: 'term_id', operator: 'NOT IN', include_children: true });
	}
	return tax_query;
}
// @ports wp-includes/class-wp-tax-query.php WP_Tax_Query::__construct 7.2
// @ports wp-includes/class-wp-tax-query.php WP_Tax_Query::sanitize_query 7.2 (first-order clauses; nested ones and a relation throw)
// @ports wp-includes/class-wp-tax-query.php WP_Tax_Query::is_first_order_clause 7.2
function wp_tax_query(clauses: TaxClause[]): { queries: TaxClause[]; relation: string; queried_terms: Record<string, Record<string, unknown>> } {
	const defaults = { taxonomy: '', terms: [] as unknown[], field: 'term_id', operator: 'IN', include_children: true };
	const queries: TaxClause[] = [];
	const queried_terms: Record<string, Record<string, unknown>> = {};
	for (const query of clauses) {
		const first_order = query && typeof query === 'object' && !Array.isArray(query)
			&& (!Object.keys(query).length || ['terms', 'taxonomy', 'include_children', 'field', 'operator'].some(k => k in query));
		if (!first_order) throw new Error("BINA's WP_Query object with a nested tax_query (or a relation) is not ported yet.");
		const cleaned: TaxClause = { ...defaults, ...query };
		cleaned.terms = Array.isArray(cleaned.terms) ? cleaned.terms : cleaned.terms === null || cleaned.terms === undefined ? [] : [cleaned.terms]; // (array)
		queries.push(cleaned);
		// The queried terms: each taxonomy's first terms and field, when not excluded.
		if (!php_empty(cleaned.taxonomy) && cleaned.operator !== 'NOT IN') {
			const taxonomy = String(cleaned.taxonomy);
			const q = (queried_terms[taxonomy] ??= {});
			if (!php_empty(cleaned.terms) && !('terms' in q)) q.terms = cleaned.terms;
			if (!php_empty(cleaned.field) && !('field' in q)) q.field = cleaned.field;
		}
	}
	return { queries, relation: 'AND', queried_terms };
}
// @ports wp-includes/taxonomy.php _get_term_hierarchy 7.2
async function _get_term_hierarchy(wp: WP, taxonomy: string): Promise<Record<string, number[]>> {
	const saved = maybe_unserialize(wp.options.get(`${taxonomy}_children`) ?? null);
	if (saved && typeof saved === 'object') return Object.fromEntries(Object.entries(saved).map(([k, v]) => [k, Object.values(v as Record<string, unknown>).map(Number)]));
	const { results } = await wp.db.prepare('SELECT term_id, parent FROM wp_term_taxonomy WHERE taxonomy = ? ORDER BY term_id').bind(taxonomy).all<{ term_id: number; parent: number }>();
	const children: Record<string, number[]> = {};
	for (const r of results) if (r.parent > 0) (children[r.parent] ??= []).push(r.term_id);
	return children;
}
// @ports wp-includes/taxonomy.php get_term_children 7.2
async function get_term_children(wp: WP, term_id: number, taxonomy: string): Promise<number[]> {
	const terms = await _get_term_hierarchy(wp, taxonomy);
	if (!terms[term_id]) return [];
	let children = [...terms[term_id]];
	for (const child of terms[term_id]) {
		if (child === term_id) continue;
		if (terms[child]) children = [...children, ...(await get_term_children(wp, child, taxonomy))];
	}
	return children;
}
// @ports wp-includes/class-wp-tax-query.php WP_Tax_Query::transform_query 7.2 (the terms by term_id or term_taxonomy_id; the
// terms found as WP_Term_Query finds them with no order: by their term_taxonomy_id)
async function transform_query(wp: WP, query: TaxClause, resulting_field: 'term_id' | 'term_taxonomy_id'): Promise<void> {
	const terms_in = query.terms as unknown[];
	if (!terms_in.length || query.field === resulting_field) return;
	const terms = terms_in.filter(t => !php_empty(t));
	if (!terms.length) { query.terms = []; query.field = resulting_field; return; }
	const by = query.field === 'slug' ? 't.slug' : query.field === 'name' ? 't.name' : query.field === 'term_taxonomy_id' ? 'tt.term_taxonomy_id' : 't.term_id';
	const values = by === 't.slug' || by === 't.name' ? terms.map(String) : [...new Set(terms.map(t => Math.abs(php_int(t))))];
	const { results } = values.length ? await wp.db.prepare(`SELECT t.term_id, tt.term_taxonomy_id FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = ? AND ${by} IN (${values.map(() => '?').join(',')}) ORDER BY tt.term_taxonomy_id`)
		.bind(String(query.taxonomy), ...values).all<{ term_id: number; term_taxonomy_id: number }>() : { results: [] };
	if (query.operator === 'AND' && results.length < terms_in.length) throw new Error("BINA's WP_Query object with a tax_query AND of terms that do not all exist is not ported yet.");
	query.terms = results.map(r => r[resulting_field]);
	query.field = resulting_field;
}
// @ports wp-includes/class-wp-tax-query.php WP_Tax_Query::get_sql 7.2 (primary table wp_posts, its ID)
// @ports wp-includes/class-wp-tax-query.php WP_Tax_Query::get_sql_for_query 7.2 (one level, AND)
// @ports wp-includes/class-wp-tax-query.php WP_Tax_Query::get_sql_for_clause 7.2 (IN and NOT IN; AND, EXISTS and NOT EXISTS throw)
// @ports wp-includes/class-wp-tax-query.php WP_Tax_Query::clean_query 7.2
// @ports wp-includes/class-wp-tax-query.php WP_Tax_Query::find_compatible_table_alias 7.2 (an AND relation: none)
async function tax_query_sql(wp: WP, queries: TaxClause[]): Promise<{ join: string; where: string }> {
	const { get_taxonomy } = await import('./taxonomy');
	const joins: string[] = [], wheres: string[] = [];
	let aliases = 0;
	for (const original of queries) {
		const clause: TaxClause = { ...original }; // (get_sql_clauses() works on a copy of the queries)
		const no_results = () => { joins.push(''); wheres.push('0 = 1'); };
		// clean_query()
		const taxonomy = get_taxonomy(wp, String(clause.taxonomy));
		if (php_empty(clause.taxonomy) || !taxonomy) {
			if (php_empty(clause.taxonomy) && clause.field === 'term_taxonomy_id') throw new Error("BINA's WP_Query object with a tax_query of term_taxonomy_ids without a taxonomy is not ported yet.");
			no_results(); continue;
		}
		clause.terms = clause.field === 'slug' || clause.field === 'name' ? [...new Set((clause.terms as unknown[]).map(String))] : [...new Set((clause.terms as unknown[]).filter(t => ['string', 'number', 'boolean'].includes(typeof t)).map(t => Math.abs(php_int(t))))];
		if (taxonomy.hierarchical && clause.include_children) {
			await transform_query(wp, clause, 'term_id');
			let children: number[] = [];
			for (const term of clause.terms as number[]) { children = [...children, ...(await get_term_children(wp, term, String(clause.taxonomy)))]; children.push(term); }
			clause.terms = children;
		}
		await transform_query(wp, clause, 'term_taxonomy_id');
		const terms = clause.terms as number[];
		const operator = String(clause.operator).toUpperCase();
		if (operator === 'IN') {
			if (!terms.length) { no_results(); continue; }
			const i = aliases++;
			const alias = i ? `tt${i}` : 'wp_term_relationships';
			joins.push(` LEFT JOIN wp_term_relationships${i ? ` AS ${alias}` : ''} ON (wp_posts.ID = ${alias}.object_id)`);
			wheres.push(`${alias}.term_taxonomy_id IN (${terms.join(',')})`);
		} else if (operator === 'NOT IN') {
			if (!terms.length) { wheres.push(''); continue; }
			wheres.push(`wp_posts.ID NOT IN (\n\t\t\t\tSELECT object_id\n\t\t\t\tFROM wp_term_relationships\n\t\t\t\tWHERE term_taxonomy_id IN (${terms.join(',')})\n\t\t\t)`);
		} else throw new Error(`BINA's WP_Query object with a tax_query ${operator} clause is not ported yet.`);
	}
	const join = [...new Set(joins.filter(Boolean))].join(' ');
	const where_chunks = wheres.filter(Boolean);
	return { join, where: where_chunks.length ? ` AND ( \n  ${where_chunks.join(' \n  AND \n  ')}\n)` : '' };
}

// @ports wp-includes/class-wp-query.php WP_Query::get_queried_object 7.2 (as wp_query_json() prints it: a category's term, with
// _make_cat_compat()'s properties, or another taxonomy's first queried term; nothing for the home page)
// @ports wp-includes/category.php _make_cat_compat 7.2
async function json_queried_object(wp: WP, flags: Record<string, boolean>, qv: Record<string, unknown>, tax: ReturnType<typeof wp_tax_query>): Promise<Record<string, unknown>> {
	if (!(flags.is_category || flags.is_tag || flags.is_tax)) return { queried_object: null, queried_object_id: null };
	const term_row = async (taxonomy: string, by: string, value: unknown) => wp.db.prepare(`SELECT t.term_id, t.name, t.slug, t.term_group, tt.term_taxonomy_id, tt.taxonomy, tt.description, tt.parent, tt.count FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = ? AND ${by} = ?`)
		.bind(taxonomy, value as string | number).first<Record<string, unknown>>();
	let term: Record<string, unknown> | null = null;
	if (flags.is_category) {
		if (!php_empty(qv.cat)) term = await term_row('category', 't.term_id', php_int(qv.cat));
		else if (!php_empty(qv.category_name)) term = await term_row('category', 't.slug', String(qv.category_name));
	} else if (flags.is_tag) throw new Error("BINA's WP_Query object queried for a tag is not ported yet.");
	else {
		const [matched_taxonomy] = Object.keys(tax.queried_terms);
		const query = matched_taxonomy ? tax.queried_terms[matched_taxonomy] : null;
		const first = (query?.terms as unknown[] | undefined)?.[0];
		if (query && first !== undefined) {
			const by = query.field === 'term_id' || query.field === 'id' ? 't.term_id' : query.field === 'slug' ? 't.slug' : query.field === 'name' ? 't.name' : 'tt.term_taxonomy_id';
			// (get_term() for term_id; get_term_by() for the others, which reads 'id' as term_id)
			term = await term_row(matched_taxonomy, by, by === 't.slug' || by === 't.name' ? String(first) : php_int(first));
		}
	}
	if (!term) return {};
	const out: Record<string, unknown> = { ...term, filter: 'raw' };
	if (flags.is_category && out.taxonomy === 'category') {
		Object.assign(out, { cat_ID: out.term_id, category_count: out.count, category_description: out.description, cat_name: out.name, category_nicename: out.slug, category_parent: out.parent });
	}
	return { queried_object: out, queried_object_id: out.term_id };
}

// @ports wp-includes/class-wp-query.php WP_Query::parse_query 7.2 (what its query vars and flags become for the vars of JSON_VARS)
// @ports wp-includes/class-wp-query.php WP_Query::get_posts 7.2 (its query vars, the request it makes (the split query of IDs when
// there are limits under 500 posts) and its found posts, for the vars of JSON_VARS: a post type and explicit statuses)
// @ports wp-includes/class-wp-query.php WP_Query::set_found_posts 7.2
// @ports wp-includes/class-wp-query.php WP_Query::parse_order 7.2
// @ports wp-includes/class-wp-query.php WP_Query::parse_orderby 7.2 (the columns of ORDERBY_COLUMNS)
// What json_encode() prints for a WP_Query (the Visual Builder's computed fields send the queries of Divi's modules whole): its
// public properties as PHP's parse_query() and get_posts() leave them. `q` is the query new_wp_query() ran on `q.query`, which
// gives the posts and their count; `posts` the posts as the module's loop left them (each WP_Post object, wp_post_json(), with
// what the module added); `global_query` that the loop ran with the query as the global $wp_query (generate_postdata() then asks
// for its queried object). `extra`: the properties the module added to the query.
export async function wp_query_json(wp: WP, q: WP_Query, o: { posts: Record<string, unknown>[]; global_query: boolean }, extra: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
	// (a tax_query clause's `hierarchical` is ours: new_wp_query()'s, where WordPress asks the taxonomy)
	const query = Array.isArray(q.query.tax_query)
		? { ...q.query, tax_query: (q.query.tax_query as TaxClause[]).map(({ hierarchical: _h, ...clause }) => clause) }
		: q.query;
	for (const key of Object.keys(query)) if (!JSON_VARS.has(key)) throw new Error(`BINA's WP_Query object for the query var ${key} is not ported yet.`);
	const qv: Record<string, unknown> = { ...query };
	const fill = () => {
		for (const key of FILL_KEYS) qv[key] ??= '';
		for (const key of FILL_ARRAY_KEYS) qv[key] ??= [];
	};
	// parse_query()
	fill();
	qv.p = php_int(qv.p);
	for (const key of ['page_id', 'year', 'monthnum', 'day', 'w', 'paged', 'attachment_id']) qv[key] = Math.abs(php_int(qv[key]));
	const flags: Record<string, boolean> = Object.fromEntries(JSON_FLAGS.map(f => [f, false]));
	const post_type_obj = typeof qv.post_type === 'string' && qv.post_type !== '' ? get_post_type_object(wp, qv.post_type) : null;
	// parse_tax_query(): a category, a tag or another taxonomy queried (not excluded) makes the query that archive.
	let tax = wp_tax_query(json_parse_tax_query(qv));
	for (const clause of tax.queries) {
		if (clause.operator === 'NOT IN') continue;
		if (clause.taxonomy === 'category') flags.is_category = true; else if (clause.taxonomy === 'post_tag') flags.is_tag = true; else flags.is_tax = true;
	}
	if (post_type_obj?.has_archive) flags.is_post_type_archive = true;
	if (flags.is_post_type_archive || flags.is_category || flags.is_tag || flags.is_tax) flags.is_archive = true;
	if (qv.paged !== '' && php_int(qv.paged) > 1) flags.is_paged = true;
	if (is_admin(wp)) flags.is_admin = true;
	if (!(flags.is_singular || flags.is_archive || flags.is_search || flags.is_feed || flags.is_trackback || flags.is_404 || flags.is_admin || flags.is_robots || flags.is_favicon || flags.is_sitemap)) flags.is_home = true;
	if (flags.is_home && wp.options.get('show_on_front') === 'page' && Number(wp.options.get('page_on_front') ?? 0)) throw new Error("BINA's WP_Query object with a static front page is not ported yet.");
	if (typeof qv.post_type === 'string' && qv.post_type !== '') qv.post_type = qv.post_type.toLowerCase().replace(/[^a-z0-9_-]/g, ''); // sanitize_key()
	if (!php_empty(qv.post_status)) {
		qv.post_status = Array.isArray(qv.post_status) ? [...new Set((qv.post_status as string[]).map(s => String(s).toLowerCase().replace(/[^a-z0-9_-]/g, '')))].sort() : String(qv.post_status).replace(/[^a-z0-9_,-]/g, '');
	}
	// pre_get_posts: Divi's modules mark their query as the home page's (et_is_home), as it is on the front end without categories.
	if (qv.et_is_home === true) flags.is_home = true;
	// get_posts()
	fill();
	qv.ignore_sticky_posts ??= false;
	qv.suppress_filters ??= false;
	qv.cache_results ??= true;
	qv.update_post_term_cache ??= true;
	qv.update_menu_item_cache ??= false;
	if (!('lazy_load_term_meta' in qv)) qv.lazy_load_term_meta = qv.update_post_term_cache;
	else if (qv.lazy_load_term_meta) qv.update_post_term_cache = true;
	qv.update_post_meta_cache ??= true;
	if (!('post_type' in qv)) qv.post_type = flags.is_search ? 'any' : '';
	const post_type = qv.post_type as string;
	if (php_empty(qv.posts_per_page)) qv.posts_per_page = wp.options.get('posts_per_page') ?? '10';
	if (!('nopaging' in qv)) qv.nopaging = php_int(qv.posts_per_page) === -1;
	qv.posts_per_page = php_int(qv.posts_per_page);
	if ((qv.posts_per_page as number) < -1) qv.posts_per_page = Math.abs(qv.posts_per_page as number);
	else if (qv.posts_per_page === 0) qv.posts_per_page = 1;
	if (!('comments_per_page' in qv) || php_int(qv.comments_per_page) === 0) qv.comments_per_page = wp.options.get('comments_per_page') ?? '50';
	qv.no_found_rows = 'no_found_rows' in qv ? !!qv.no_found_rows : false;
	if (qv.fields === '') qv.fields = 'all';
	// Taxonomies (not for a singular query): the tax query again, its SQL, then what the back-compat query vars take from it.
	let tax_sql = { join: '', where: '' };
	if (!flags.is_singular) {
		tax = wp_tax_query(json_parse_tax_query(qv));
		tax_sql = await tax_query_sql(wp, tax.queries);
	}
	if (flags.is_tax && php_empty(qv.post_type)) throw new Error("BINA's WP_Query object of a taxonomy without a post type is not ported yet.");
	if (Object.keys(tax.queried_terms).length) {
		if (!('taxonomy' in qv)) {
			for (const [queried_taxonomy, items] of Object.entries(tax.queried_terms)) {
				const first = (items.terms as unknown[] | undefined)?.[0];
				if (php_empty(first)) continue;
				if (!['category', 'post_tag'].includes(queried_taxonomy)) {
					qv.taxonomy = queried_taxonomy;
					if (items.field === 'slug') qv.term = first; else qv.term_id = first;
					break; // Take the first one we find.
				}
			}
		}
		// 'cat', 'category_name', 'tag_id'.
		for (const [queried_taxonomy, items] of Object.entries(tax.queried_terms)) {
			const first = (items.terms as unknown[] | undefined)?.[0];
			if (php_empty(first)) continue;
			if (queried_taxonomy === 'post_tag') throw new Error("BINA's WP_Query object queried for a tag is not ported yet.");
			if (queried_taxonomy === 'category') {
				const by = items.field === 'slug' ? 't.slug' : items.field === 'name' ? 't.name' : items.field === 'term_taxonomy_id' ? 'tt.term_taxonomy_id' : 't.term_id';
				const the_cat = await wp.db.prepare(`SELECT t.term_id, t.slug FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = 'category' AND ${by} = ?`).bind(by === 't.slug' || by === 't.name' ? String(first) : php_int(first)).first<{ term_id: number; slug: string }>();
				if (the_cat) { qv.cat = the_cat.term_id; qv.category_name = the_cat.slug; }
			}
		}
	}
	const rand = qv.orderby === 'rand';
	if (!('order' in qv)) qv.order = rand ? '' : 'DESC';
	else qv.order = rand ? '' : String(qv.order).toUpperCase() === 'ASC' ? 'ASC' : 'DESC'; // parse_order()
	let where = '';
	if (!php_empty(qv.post__not_in)) {
		qv.post__not_in = [...(qv.post__not_in as number[])].sort((a, b) => a - b);
		where += ` AND wp_posts.ID NOT IN (${(qv.post__not_in as number[]).map(id => Math.abs(php_int(id))).join(',')})`;
	}
	where += tax_sql.where;
	const groupby = tax.queries.length ? 'GROUP BY wp_posts.ID' : '';
	// Order by.
	let orderby: string;
	if (php_empty(qv.orderby)) orderby = `wp_posts.post_date ${qv.order}`;
	else if (qv.orderby === 'none') orderby = '';
	else {
		const orderby_array: string[] = [];
		for (const key of String(qv.orderby).split(' ')) {
			if (key === 'rand') { orderby_array.push('RAND()'); continue; }
			if (!ORDERBY_COLUMNS[key]) throw new Error(`BINA's WP_Query object ordered by "${key}" is not ported yet.`);
			orderby_array.push(`wp_posts.${ORDERBY_COLUMNS[key]}`);
		}
		orderby = orderby_array.join(` ${qv.order}, `);
		if (orderby === '') orderby = `wp_posts.post_date ${qv.order}`;
		else if (qv.order !== '') orderby += ` ${qv.order}`;
	}
	// The post type and its statuses.
	let post_type_where: string, post_type_object;
	if (post_type === 'any' || Array.isArray(post_type)) throw new Error("BINA's WP_Query object for several post types is not ported yet.");
	else if (post_type !== '') { post_type_where = ` AND wp_posts.post_type = '${post_type.replace(/'/g, "\\'")}'`; post_type_object = get_post_type_object(wp, post_type); }
	else { post_type_where = " AND wp_posts.post_type = 'post'"; post_type_object = get_post_type_object(wp, 'post'); }
	const read_private_cap = post_type_object ? post_type_object.cap.read_private_posts : `read_private_${post_type}s`;
	if (php_empty(qv.post_status)) throw new Error("BINA's WP_Query object without explicit statuses is not ported yet.");
	where += post_type_where;
	const q_status = (Array.isArray(qv.post_status) ? [...(qv.post_status as string[])] : String(qv.post_status).split(',')).sort();
	if (q_status.includes('any')) throw new Error("BINA's WP_Query object for any status is not ported yet.");
	let r_status: string[] = [];
	let p_status: string[] = [];
	for (const status of POST_STATI) if (q_status.includes(status)) (status === 'private' ? p_status : r_status).push(`wp_posts.post_status = '${status}'`);
	if (php_empty(qv.perm) || qv.perm !== 'readable') { r_status = [...r_status, ...p_status]; p_status = []; }
	const statuswheres: string[] = [];
	if (r_status.length) {
		if (qv.perm === 'editable') throw new Error("BINA's WP_Query object for editable posts is not ported yet.");
		statuswheres.push(`(${r_status.join(' OR ')})`);
	}
	if (p_status.length) {
		statuswheres.push(qv.perm === 'readable' && !(await current_user_can(wp, read_private_cap)) ? `(wp_posts.post_author = ${wp.user?.ID ?? 0} AND (${p_status.join(' OR ')}))` : `(${p_status.join(' OR ')})`);
	}
	if (statuswheres.length) where += ` AND (${statuswheres.join(' OR ')})`;
	// Paging.
	let limits = '';
	if (php_empty(qv.nopaging) && !flags.is_singular) {
		const page = Math.abs(php_int(qv.paged)) || 1;
		let pgstrt: string;
		// If 'offset' is provided, it takes precedence over 'paged'.
		if ('offset' in qv && qv.offset !== '' && qv.offset !== null && !isNaN(Number(qv.offset))) {
			qv.offset = Math.abs(php_int(qv.offset));
			pgstrt = `${qv.offset}, `;
		} else pgstrt = `${Math.abs((page - 1) * (qv.posts_per_page as number))}, `;
		limits = `LIMIT ${pgstrt}${qv.posts_per_page}`;
	}
	const found_rows = !qv.no_found_rows && limits ? 'SQL_CALC_FOUND_ROWS' : '';
	// The split query (the IDs first, then their posts) when there are limits under 500 posts.
	const fields = limits && (qv.posts_per_page as number) < 500 ? 'wp_posts.ID' : 'wp_posts.*';
	const request = `SELECT ${found_rows}  ${fields}\n\t\t\t\t\t FROM wp_posts ${tax_sql.join}\n\t\t\t\t\t WHERE 1=1 ${where}\n\t\t\t\t\t ${groupby}\n\t\t\t\t\t ${orderby ? `ORDER BY ${orderby}` : ''}\n\t\t\t\t\t ${limits}`;
	// set_found_posts(): FOUND_ROWS() with limits, else the posts fetched (before the sticky posts); none for no posts.
	let found_posts = 0, max_num_pages = 0;
	if (!qv.no_found_rows && q.posts.length) {
		found_posts = q.found_posts;
		if (limits) max_num_pages = Math.max(0, Math.ceil(found_posts / (qv.posts_per_page as number)));
	}
	if (o.global_query && flags.is_post_type_archive) throw new Error("BINA's WP_Query object queried for its post type archive is not ported yet.");
	return {
		query, query_vars: qv,
		tax_query: { queries: tax.queries, relation: tax.relation, queried_terms: Object.keys(tax.queried_terms).length ? tax.queried_terms : [], primary_table: flags.is_singular ? null : 'wp_posts', primary_id_column: flags.is_singular ? null : 'ID' },
		meta_query: { queries: [], relation: null, meta_table: null, meta_id_column: null, primary_table: null, primary_id_column: null },
		date_query: false,
		// (generate_postdata(): get_queried_object() on the module's query, nothing for the home page)
		...(o.global_query ? await json_queried_object(wp, flags, qv, tax) : {}),
		request, posts: o.posts, post_count: o.posts.length, current_post: -1, before_loop: false, in_the_loop: false,
		...(o.posts.length ? { post: o.posts[0] } : {}),
		comment_count: 0, current_comment: -1, found_posts, max_num_pages, max_num_comment_pages: 0,
		...flags, thumbnails_cached: !!q.thumbnails_cached,
		...extra,
	};
}

// @ports wp-includes/class-wp-query.php WP_Query::query 7.2
export async function new_wp_query(wp: WP, query: QV, main = false): Promise<WP_Query> {
	const q = await parse_query(wp, query, main);
	await get_posts(wp, q);
	return q;
}

// @ports wp-includes/class-wp-query.php WP_Query::get_queried_object 7.2
export async function get_queried_object(wp: WP, q: WP_Query): Promise<Post | Term | WP_User | null> {
	if (q.queried_object) return q.queried_object;
	const v = q.query_vars;
	if (q.is_category || q.is_tag || q.is_tax) {
		const taxonomy = q.is_category ? 'category' : 'post_tag';
		const slug = q.is_category ? (v.category_name ? String(v.category_name).split('/').filter(Boolean).pop() : null) : String(v.tag).split(/[,+]/)[0];
		const id = q.is_category && v.cat ? Number(String(v.cat).split(',')[0]) : null;
		const term = await wp.db.prepare(`SELECT t.term_id, t.name, t.slug, tt.term_taxonomy_id, tt.taxonomy, tt.parent, tt.count, tt.description FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = ? AND ${id ? 't.term_id = ?' : 't.slug = ?'}`)
			.bind(taxonomy, id ?? slug).first<Term>();
		if (term) { q.queried_object = term; q.queried_object_id = term.term_id; }
	} else if (q.is_author) {
		const user = await get_user_by(wp.db, 'id', Number(String(v.author).split(',')[0]));
		if (user) { q.queried_object = user; q.queried_object_id = user.ID; }
	} else if (q.is_singular && q.posts[0]) { q.queried_object = q.posts[0]; q.queried_object_id = q.posts[0].ID; }
	return q.queried_object;
}

// The classic loop over the main query (have_posts / the_post), with its position in wp.globals.loop_index.
// @ports wp-includes/query.php have_posts 7.2
export function have_posts(wp: WP): boolean {
	const q = wp.globals.wp_query;
	if (!q) return false;
	if (wp.globals.loop_index + 1 < q.posts.length) return true;
	// loop_end, rewind_posts(): the query's own post back to its first (WP_Query::$post); the global $post stays the last one
	if (wp.globals.in_the_loop) { wp.globals.in_the_loop = false; wp.globals.loop_index = -1; }
	return false;
}
// @ports wp-includes/query.php the_post 7.2 (setup_postdata: the global post)
export function the_post(wp: WP): Post {
	const q = wp.globals.wp_query!;
	wp.globals.in_the_loop = true;
	wp.globals.before_loop = false; // loop_start
	wp.globals.loop_index++;
	wp.globals.post = q.posts[wp.globals.loop_index];
	return wp.globals.post;
}

// What setup_postdata() sets up for get_the_content(): the page asked for, $more, the post's pages and whether it has several.
export type PostData = { page: number; more: boolean; pages: string[]; multipage: boolean };
// @ports wp-includes/class-wp-query.php WP_Query::generate_postdata 7.2 (the content globals: $page, $more, $pages, $multipage;
// $authordata, $currentday, $currentmonth and $numpages are not read here)
export async function generate_postdata(wp: WP, q: WP_Query, post: Post): Promise<PostData> {
	let page = absint(q.query_vars.page);
	if (!page) page = 1;
	// Force full post content when viewing the permalink for the $post,
	// or when on an RSS feed. Otherwise respect the 'more' tag.
	// (get_queried_object_id() reads the global $wp_query)
	const main = wp.globals.wp_query;
	if (main) await get_queried_object(wp, main);
	let more = ((main?.queried_object_id ?? 0) === post.ID && (q.is_page || q.is_single)) || q.is_feed;
	let content = post.post_content;
	let pages: string[];
	if (content.includes('<!--nextpage-->')) {
		content = content.replaceAll('\n<!--nextpage-->\n', '<!--nextpage-->');
		content = content.replaceAll('\n<!--nextpage-->', '<!--nextpage-->');
		content = content.replaceAll('<!--nextpage-->\n', '<!--nextpage-->');
		// Remove the nextpage block delimiters, to avoid invalid block structures in the split content.
		content = content.replaceAll('<!-- wp:nextpage -->', '');
		content = content.replaceAll('<!-- /wp:nextpage -->', '');
		// Ignore nextpage at the beginning of the content.
		if (content.startsWith('<!--nextpage-->')) content = content.slice(15);
		pages = content.split('<!--nextpage-->');
	} else {
		pages = [post.post_content];
	}
	pages = await apply_filters(wp, 'content_pagination', pages, post);
	const numpages = pages.length;
	let multipage = false;
	if (numpages > 1) {
		if (page > 1) more = true;
		multipage = true;
	}
	return { page, more, pages, multipage };
}
