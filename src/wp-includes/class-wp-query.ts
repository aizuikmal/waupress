// ← wp-includes/class-wp-query.php: the part of WP_Query the admin lists use so far.
import { apply_filters, do_action } from './plugin';
import type { WP } from '../wp-settings';
import { can_post, current_user_can } from './capabilities';
import { get_post_status } from './post';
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
	orderby?: string;            // date | title | comment_count | modified
	order?: string;              // ASC | DESC
	paged?: number;
	offset?: number;             // in place of the page's
	posts_per_page: number;      // -1: all
	post__in?: number[];
	// a taxonomy's query var (?project_category=slug), or a tax_query clause: slugs IN / NOT IN (children of hierarchical terms included)
	tax_query?: { taxonomy: string; slug?: string; terms?: string[]; operator?: 'IN' | 'NOT IN'; hierarchical: boolean }[];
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
	const termFilter = async (taxonomy: string, by: 'id' | 'slug', value: number | string | string[], hierarchical = false, not = false) => {
		const { results } = await wp.db.prepare(`SELECT tt.term_id, tt.parent, tt.term_taxonomy_id, t.slug FROM wp_term_taxonomy tt JOIN wp_terms t ON t.term_id = tt.term_id WHERE tt.taxonomy = ?`)
			.bind(taxonomy).all<{ term_id: number; parent: number; term_taxonomy_id: number; slug: string }>();
		const values = [value].flat();
		const ids = new Set<number>(results.filter(r => values.includes(by === 'id' ? r.term_id : r.slug)).map(r => r.term_id));
		if (taxonomy === 'category' || hierarchical) for (let grew = true; grew;) { grew = false; for (const r of results) if (ids.has(r.parent) && !ids.has(r.term_id)) { ids.add(r.term_id); grew = true; } }
		const tts = results.filter(r => ids.has(r.term_id)).map(r => r.term_taxonomy_id);
		where.push(`p.ID ${not ? 'NOT ' : ''}IN (SELECT object_id FROM wp_term_relationships WHERE term_taxonomy_id IN (${tts.join(',') || '0'}))`);
	};
	if (q.cat) await termFilter('category', 'id', q.cat);
	if (q.category_name) await termFilter('category', 'slug', q.category_name);
	if (q.tag) await termFilter('post_tag', 'slug', q.tag);
	for (const t of q.tax_query ?? []) await termFilter(t.taxonomy, 'slug', t.terms ?? t.slug ?? '', t.hierarchical, t.operator === 'NOT IN');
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
		if (v.offset !== undefined && v.offset !== '' && !isNaN(Number(v.offset))) q.found_posts = Math.max(0, q.found_posts - absint(v.offset) + (page - 1) * 0);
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
	if (wp.globals.in_the_loop) { wp.globals.in_the_loop = false; wp.globals.loop_index = -1; wp.globals.post = q.posts[0] ?? null; } // loop_end, rewind_posts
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
