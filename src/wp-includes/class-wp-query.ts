// ← wp-includes/class-wp-query.php: the part of WP_Query the admin lists use so far.
import type { WP } from '../wp-settings';
import { current_user_can } from './capabilities';

export type Post = {
	ID: number; post_author: number; post_date: string; post_date_gmt: string; post_content: string; post_title: string;
	post_excerpt: string; post_status: string; comment_status: string; ping_status: string; post_password: string;
	post_name: string; post_modified: string; post_modified_gmt: string; post_parent: number; guid: string;
	menu_order: number; post_type: string; post_mime_type: string; comment_count: number;
};

export type QueryVars = {
	post_type: string;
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
	posts_per_page: number;
	post__in?: number[];
};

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
	const where: string[] = ['p.post_type = ?'];
	const args: unknown[] = [q.post_type];
	const uid = wp.user?.ID ?? 0;
	const readPrivate = await current_user_can(wp, q.post_type === 'page' ? 'read_private_pages' : 'read_private_posts');

	if (q.post_status) {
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
	if (q.m) { where.push("substr(p.post_date, 1, 7) = ?"); args.push(`${String(q.m).slice(0, 4)}-${String(q.m).slice(4, 6)}`); }

	// Categories include their children, as WordPress's tax query does.
	const termFilter = async (taxonomy: string, by: 'id' | 'slug', value: number | string) => {
		const { results } = await wp.db.prepare(`SELECT tt.term_id, tt.parent, tt.term_taxonomy_id, t.slug FROM wp_term_taxonomy tt JOIN wp_terms t ON t.term_id = tt.term_id WHERE tt.taxonomy = ?`)
			.bind(taxonomy).all<{ term_id: number; parent: number; term_taxonomy_id: number; slug: string }>();
		const root = results.find(r => (by === 'id' ? r.term_id === value : r.slug === value));
		const ids = new Set<number>(root ? [root.term_id] : []);
		if (taxonomy === 'category') for (let grew = true; grew;) { grew = false; for (const r of results) if (ids.has(r.parent) && !ids.has(r.term_id)) { ids.add(r.term_id); grew = true; } }
		const tts = results.filter(r => ids.has(r.term_id)).map(r => r.term_taxonomy_id);
		where.push(`p.ID IN (SELECT object_id FROM wp_term_relationships WHERE term_taxonomy_id IN (${tts.join(',') || '0'}))`);
	};
	if (q.cat) await termFilter('category', 'id', q.cat);
	if (q.category_name) await termFilter('category', 'slug', q.category_name);
	if (q.tag) await termFilter('post_tag', 'slug', q.tag);

	// @ports wp-includes/class-wp-query.php WP_Query::parse_search 7.2
	// @ports wp-includes/class-wp-query.php WP_Query::parse_search_order 7.2
	let searchOrder = '';
	if (q.s) {
		const terms = search_terms(q.s);
		for (const term of terms) {
			const exclude = term.startsWith('-');
			const t = exclude ? term.slice(1) : term;
			const [op, join] = exclude ? ['NOT LIKE', 'AND'] : ['LIKE', 'OR'];
			where.push(`(p.post_title ${op} ? ESCAPE '\\' ${join} p.post_excerpt ${op} ? ESCAPE '\\' ${join} p.post_content ${op} ? ESCAPE '\\')`);
			args.push(like(t), like(t), like(t));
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

	const column: Record<string, string> = { date: 'p.post_date', title: 'p.post_title', comment_count: 'p.comment_count', modified: 'p.post_modified', ID: 'p.ID', author: 'p.post_author', name: 'p.post_name', parent: 'p.post_parent' };
	const order = (q.order ?? '').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
	let orderBy = q.orderby && column[q.orderby] ? `${column[q.orderby]} ${order}` : `p.post_date ${order}`;
	if (q.s && !q.orderby && searchOrder) orderBy = `${searchOrder}, p.post_date DESC`;

	const sqlWhere = where.join(' AND ');
	const found = (await wp.db.prepare(`SELECT COUNT(*) n FROM wp_posts p WHERE ${sqlWhere}`).bind(...args).first<{ n: number }>())?.n ?? 0;
	const page = Math.max(1, q.paged ?? 1);
	const { results } = await wp.db.prepare(`SELECT p.* FROM wp_posts p WHERE ${sqlWhere} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
		.bind(...args, q.posts_per_page, (page - 1) * q.posts_per_page).all<Post>();
	return { posts: results, found_posts: found };
}

// @ports wp-includes/post.php wp_count_posts 7.2 ('readable': others' private posts only with read_private_posts)
export async function wp_count_posts(wp: WP, type: string): Promise<Record<string, number>> {
	const readPrivate = await current_user_can(wp, type === 'page' ? 'read_private_pages' : 'read_private_posts');
	const { results } = await wp.db.prepare(`SELECT post_status s, COUNT(*) n FROM wp_posts WHERE post_type = ?${readPrivate ? '' : " AND (post_status != 'private' OR post_author = ?)"} GROUP BY post_status`)
		.bind(...(readPrivate ? [type] : [type, wp.user?.ID ?? 0])).all<{ s: string; n: number }>();
	return Object.fromEntries(results.map(r => [r.s, r.n]));
}
