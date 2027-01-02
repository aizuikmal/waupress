// ← wp-includes/link-template.php (site_url, admin_url and home_url live in src/wp-settings.ts)
import { createHash } from 'node:crypto';
import { home_url, admin_url, is_admin, type WP } from '../wp-settings';
import { get_post_type_object } from './post';

export type PostRow = { ID: number; post_name: string; post_type: string; post_status: string; post_date: string; post_author: number; post_parent: number };

// @ports wp-includes/link-template.php get_permalink 7.2 (posts and pages; %category% and %author% later)
// leavename keeps %postname% in place (get_sample_permalink).
export function get_permalink(wp: WP, post: PostRow, leavename = false): string {
	const structure = wp.options.get('permalink_structure') ?? '';
	// @ports wp-includes/link-template.php _get_page_link 7.2 (drafts and pending pages keep ?page_id=)
	if (!['post', 'page', 'attachment'].includes(post.post_type) && get_post_type_object(wp, post.post_type)) return get_post_permalink(wp, post, leavename);
	if (post.post_type === 'page') return structure && !['draft', 'pending', 'auto-draft'].includes(post.post_status) ? home_url(wp, `${leavename ? '%pagename%' : get_page_uri(wp, post)}/`) : home_url(wp, `?page_id=${post.ID}`);
	if (!structure || ['draft', 'pending', 'auto-draft', 'future'].includes(post.post_status)) return home_url(wp, `?p=${post.ID}`);
	const [y, m, d, h, i, s] = post.post_date.split(/[- :]/);
	const tags: Record<string, string> = { year: y, monthnum: m, day: d, hour: h, minute: i, second: s, post_id: String(post.ID) };
	if (!leavename) tags.postname = post.post_name;
	return home_url(wp, structure.replace(/%(\w+)%/g, (all, tag: string) => tags[tag] ?? all).replace(/^\//, ''));
}

// @ports wp-includes/link-template.php get_post_permalink 7.2 (a theme's post type: its permastruct, else its query var)
function get_post_permalink(wp: WP, post: PostRow, leavename = false): string {
	const type = get_post_type_object(wp, post.post_type)!;
	const structure = wp.options.get('permalink_structure') ?? '';
	const force_plain = ['draft', 'pending', 'auto-draft', 'future', 'trash'].includes(post.post_status); // wp_force_plain_post_permalink (a status that is not viewable)
	const slug = type.hierarchical ? get_page_uri(wp, post) : post.post_name;
	if (structure && type.rewrite && !force_plain) {
		// add_permastruct: the front (the structure up to its first tag) or the root
		const front = type.rewrite.with_front ? structure.slice(0, structure.indexOf('%')) : '';
		let link = `${front}${type.rewrite.slug}/${leavename ? `%${post.post_type}%` : slug}`;
		if (structure.endsWith('/')) link += '/'; // user_trailingslashit
		return home_url(wp, link);
	}
	if (type.query_var && !force_plain) return home_url(wp, `?${type.query_var}=${slug}`);
	return home_url(wp, `?post_type=${post.post_type}&p=${post.ID}`);
}

// @ports wp-includes/link-template.php get_post_type_archive_link 7.2 (posts: the page for posts or the home page; a theme's type
// with an archive: its rewrite slug after the front, else ?post_type=)
export function get_post_type_archive_link(wp: WP, post_type: string): string | false {
	const type = get_post_type_object(wp, post_type);
	if (!type) return false;
	if (post_type === 'post') {
		const page_for_posts = Number(wp.options.get('page_for_posts') ?? 0);
		return wp.options.get('show_on_front') === 'page' && page_for_posts ? false : home_url(wp); // (the page for posts' permalink: not needed yet)
	}
	if (!type.has_archive) return false;
	const structure = wp.options.get('permalink_structure') ?? '';
	if (structure && type.rewrite) {
		const front = type.rewrite.with_front ? structure.slice(0, structure.indexOf('%')) : '';
		return home_url(wp, `${front}${type.rewrite.slug}${structure.endsWith('/') ? '/' : ''}`);
	}
	return home_url(wp, `?post_type=${post_type}`);
}

// @ports wp-includes/post.php get_page_uri 7.2 (the page's slug after its parents')
export function get_page_uri(wp: WP, page: PostRow & { post_parent?: number }): string {
	let uri = page.post_name;
	for (let parent = page.post_parent ?? wp.pages.get(page.ID)?.parent ?? 0, n = 0; parent && n < 100; n++) {
		const p = wp.pages.get(parent);
		if (!p) break;
		uri = `${p.name}/${uri}`;
		parent = p.parent;
	}
	return uri;
}

// @ports wp-includes/link-template.php get_edit_post_link 7.2
export const get_edit_post_link = (wp: WP, id: number) => admin_url(wp, `post.php?post=${id}&amp;action=edit`);

// @ports wp-includes/link-template.php get_preview_post_link 7.2
export const get_preview_post_link = (wp: WP, post: PostRow) =>
	`${get_permalink(wp, post)}${(wp.options.get('permalink_structure') && !['draft', 'pending', 'auto-draft', 'future'].includes(post.post_status)) ? '?' : '&'}preview=true`;

// @ports wp-includes/author-template.php get_author_posts_url 7.2
export const get_author_posts_url = (wp: WP, user: { ID: number; user_nicename: string }) =>
	wp.options.get('permalink_structure') ? home_url(wp, `author/${user.user_nicename}/`) : home_url(wp, `?author=${user.ID}`);

// @ports wp-includes/link-template.php get_avatar_url 7.2 (Gravatar)
export async function get_avatar_url(wp: WP, email: string, size: number): Promise<string> {
	const hash = createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
	const opt = wp.options.get('avatar_default') || 'mystery';
	const d = opt === 'mystery' ? 'mm' : opt;
	const r = (wp.options.get('avatar_rating') || 'G').toLowerCase();
	return `https://secure.gravatar.com/avatar/${hash}?s=${size}&d=${d}&r=${r}`;
}

// @ports wp-includes/rest-api.php rest_get_avatar_urls 7.2
export async function rest_get_avatar_urls(wp: WP, email: string): Promise<Record<string, string>> {
	const out: Record<string, string> = {};
	for (const size of [24, 48, 96]) out[size] = await get_avatar_url(wp, email, size);
	return out;
}

// apply_filters( 'get_pagenum_link', $result, $pagenum ): the callbacks added while something prints its pagination (a
// builder Blog module), in the order added.
export const pagenum_link_filters = new WeakMap<WP, ((result: string, pagenum: number) => string)[]>();
const filter_pagenum_link = (wp: WP, result: string, pagenum: number) => (pagenum_link_filters.get(wp) ?? []).reduce((r, f) => f(r, pagenum), result);

// @ports wp-includes/link-template.php get_pagenum_link 7.2 (pretty permalinks: …/page/N/ keeps the query string)
export function get_pagenum_link(wp: WP, pagenum = 1): string {
	const home = (wp.options.get('home') ?? wp.siteurl).replace(/\/$/, '');
	let request = wp.url.pathname.replace(/^\/+/, '');
	const qs = new URLSearchParams(wp.url.search);
	qs.delete('paged');
	const query_string = qs.toString() ? '?' + qs.toString().replace(/%2F/g, '/') : '';
	if (!wp.options.get('permalink_structure') || is_admin(wp)) {
		const base = `${home}/${request}`;
		return filter_pagenum_link(wp, pagenum > 1 ? add_query_arg_raw(base + query_string, 'paged', pagenum) : base + query_string, pagenum);
	}
	request = request.replace(/page\/\d+\/?$/, '').replace(/^index\.php/i, '').replace(/^\/+/, '');
	const parts = [home, request.replace(/\/+$/, ''), ...(pagenum > 1 ? ['page', String(pagenum)] : [])].filter(Boolean);
	let result = parts.join('/');
	if ((wp.options.get('permalink_structure') ?? '').endsWith('/')) result = result.replace(/\/?$/, '/'); // user_trailingslashit
	return esc_url_link(filter_pagenum_link(wp, result + query_string, pagenum));
}
const add_query_arg_raw = (url: string, key: string, value: number) => `${url}${url.includes('?') ? '&' : '?'}${key}=${value}`;
const esc_url_link = (url: string) => url.replace(/&(?!#038;)/g, '&#038;');

// @ports wp-includes/link-template.php get_next_posts_link 7.2
export function get_next_posts_link(wp: WP, label: string, max_page = 0, attr = ''): string | null {
	const q = wp.globals.wp_query;
	if (!q) return null;
	if (!max_page) max_page = q.max_num_pages;
	const paged = Number(q.query_vars.paged) || 1;
	if (q.is_single || paged + 1 > max_page) return null;
	return `<a href="${get_pagenum_link(wp, paged + 1)}" ${attr}>${label.replace(/&([^#])(?![a-z]{1,8};)/gi, '&#038;$1')}</a>`;
}

// @ports wp-includes/link-template.php get_previous_posts_link 7.2
export function get_previous_posts_link(wp: WP, label: string, attr = ''): string | null {
	const q = wp.globals.wp_query;
	const paged = Number(q?.query_vars.paged) || 0;
	if (!q || q.is_single || paged <= 1) return null;
	return `<a href="${get_pagenum_link(wp, Math.max(1, paged - 1))}" ${attr}>${label.replace(/&([^#])(?![a-z]{1,8};)/gi, '&#038;$1')}</a>`;
}

// @ports wp-includes/link-template.php get_attachment_link 7.2
// @ports wp-includes/link-template.php wp_force_plain_post_permalink 7.2 (viewable statuses)
export async function get_attachment_link(wp: WP, post: PostRow, leavename = false): Promise<string> {
	const { get_post, get_post_status } = await import('./post');
	let link = '';
	const status = await get_post_status(wp, post as Parameters<typeof get_post_status>[1]);
	const force_plain = !['publish', 'inherit'].includes(status) && !(status === 'private' && wp.user);
	const parent = post.post_parent ? await get_post(wp, post.post_parent) : null;
	const parent_valid = !post.post_parent || (post.post_parent !== post.ID && !!parent && ['post', 'page', 'attachment'].includes(parent.post_type));
	const permalinks = !!wp.options.get('permalink_structure');
	if (force_plain || !parent_valid) link = '';
	else if (permalinks && parent) {
		// get_permalink() of an attachment parent is its own attachment link (an image attached to an image: a cropped Site Icon)
		const parentlink = parent.post_type === 'attachment' ? await get_attachment_link(wp, parent) : get_permalink(wp, parent);
		const name = /^\d+$/.test(post.post_name) || (wp.options.get('permalink_structure') ?? '').includes('%category%') ? `attachment/${post.post_name}` : post.post_name;
		if (!parentlink.includes('?')) link = `${parentlink.replace(/\/+$/, '')}/${leavename ? '%postname%' : name}/`;
	} else if (permalinks && !leavename) link = home_url(wp, `${post.post_name}/`);
	return link || home_url(wp, `?attachment_id=${post.ID}`);
}

// @ports wp-includes/link-template.php get_adjacent_post 7.2 (posts read by their author or with read_private_posts)
export async function get_adjacent_post(wp: WP, post: PostRow & { post_title?: string }, previous = true, in_same_term = false, taxonomy = 'category'): Promise<(PostRow & { post_title: string }) | null> {
	const { current_user_can } = await import('./capabilities');
	let join = '', where = '';
	const binds: unknown[] = [];
	if (in_same_term) {
		const terms = (await wp.db.prepare('SELECT tt.term_id FROM wp_term_relationships tr JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = tr.term_taxonomy_id WHERE tr.object_id = ? AND tt.taxonomy = ?')
			.bind(post.ID, taxonomy).all<{ term_id: number }>()).results.map(t => t.term_id);
		if (!terms.length) return null;
		join = ' INNER JOIN wp_term_relationships AS tr ON p.ID = tr.object_id INNER JOIN wp_term_taxonomy AS tt ON tr.term_taxonomy_id = tt.term_taxonomy_id';
		where += ` AND tt.taxonomy = ? AND tt.term_id IN (${terms.join(',')})`;
		binds.push(taxonomy);
	}
	if (wp.user) {
		const cap = post.post_type === 'page' ? 'read_private_pages' : 'read_private_posts';
		where += await current_user_can(wp, cap) ? " AND ( p.post_status = 'publish' OR p.post_status = 'private' )" : " AND ( p.post_status = 'publish' OR (p.post_author = ? AND p.post_status = 'private') )";
		if (!(await current_user_can(wp, cap))) binds.push(wp.user.ID);
	} else where += " AND p.post_status = 'publish'";
	const op = previous ? '<' : '>', order = previous ? 'DESC' : 'ASC';
	const row = await wp.db.prepare(`SELECT p.* FROM wp_posts AS p${join} WHERE (p.post_date ${op} ? OR (p.post_date = ? AND p.ID ${op} ?)) AND p.post_type = ?${where} ORDER BY p.post_date ${order}, p.ID ${order} LIMIT 1`)
		.bind(post.post_date, post.post_date, post.ID, post.post_type, ...binds).first<PostRow & { post_title: string }>();
	return row ?? null;
}

// @ports wp-includes/link-template.php get_adjacent_post_link 7.2 (no attachments)
export async function get_adjacent_post_link(wp: WP, post: PostRow, format: string, link: string, previous = true, in_same_term = false, taxonomy = 'category'): Promise<string> {
	const { get_the_title } = await import('./post-template');
	const { mysql2date } = await import('./functions');
	const adjacent = await get_adjacent_post(wp, post, previous, in_same_term, taxonomy);
	if (!adjacent) return '';
	// The the_title filters on the bare title (no Protected:/Private: prefix).
	const title = get_the_title({ ...adjacent, post_title: adjacent.post_title || (previous ? 'Previous Post' : 'Next Post'), post_password: '', post_status: 'publish' } as never);
	const date = mysql2date(wp.options.get('date_format') ?? 'F j, Y', adjacent.post_date);
	const inlink = `<a href="${get_permalink(wp, adjacent)}" rel="${previous ? 'prev' : 'next'}">${link.replace('%title', title).replace('%date', date)}</a>`;
	return format.replace('%link', inlink);
}

// @ports wp-includes/class-wp-rewrite.php WP_Rewrite::get_date_permastruct 7.2
function get_date_permastruct(wp: WP): string {
	const structure = wp.options.get('permalink_structure') ?? '';
	if (!structure) return '';
	const date_endian = ['%year%/%monthnum%/%day%', '%day%/%monthnum%/%year%', '%monthnum%/%day%/%year%'].find(e => structure.includes(e)) ?? '%year%/%monthnum%/%day%';
	let front = structure.slice(0, structure.indexOf('%'));
	// Date tags and %post_id% may not overlap: the dates move to {front}date/.
	const tokens = structure.match(/%.+?%/g) ?? [];
	if (tokens.slice(0, 3).includes('%post_id%')) front += 'date/';
	return front + date_endian;
}
// user_trailingslashit(): a trailing slash when the permalink structure ends with one.
const user_trailingslashit = (wp: WP, s: string) => ((wp.options.get('permalink_structure') ?? '').endsWith('/') ? `${s.replace(/\/+$/, '')}/` : s.replace(/\/+$/, ''));
const zeroise = (n: number, w: number) => String(n).padStart(w, '0');

// @ports wp-includes/link-template.php get_year_link 7.2
export function get_year_link(wp: WP, year: number): string {
	const date = get_date_permastruct(wp);
	if (!date) return `${home_url(wp, '')}?m=${year}`;
	const yearlink = date.replace(/%monthnum%/, '').replace(/%day%/, '').replace(/\/+/g, '/').replace(/\/+$/, '');
	return home_url(wp, user_trailingslashit(wp, yearlink.replace('%year%', String(year))));
}
// @ports wp-includes/link-template.php get_month_link 7.2
export function get_month_link(wp: WP, year: number, month: number): string {
	const date = get_date_permastruct(wp);
	if (!date) return `${home_url(wp, '')}?m=${year}${zeroise(month, 2)}`;
	const monthlink = date.replace(/%day%/, '').replace(/\/+/g, '/').replace(/\/+$/, '');
	return home_url(wp, user_trailingslashit(wp, monthlink.replace('%year%', String(year)).replace('%monthnum%', zeroise(month, 2))));
}
// @ports wp-includes/link-template.php get_day_link 7.2
export function get_day_link(wp: WP, year: number, month: number, day: number): string {
	const date = get_date_permastruct(wp);
	if (!date) return `${home_url(wp, '')}?m=${year}${zeroise(month, 2)}${zeroise(day, 2)}`;
	return home_url(wp, user_trailingslashit(wp, date.replace('%year%', String(year)).replace('%monthnum%', zeroise(month, 2)).replace('%day%', zeroise(day, 2))));
}
