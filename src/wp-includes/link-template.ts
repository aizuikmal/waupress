// ← wp-includes/link-template.php (site_url, admin_url and home_url live in src/wp-settings.ts)
import { createHash } from 'node:crypto';
import { home_url, admin_url, type WP } from '../wp-settings';

export type PostRow = { ID: number; post_name: string; post_type: string; post_status: string; post_date: string; post_author: number; post_parent: number };

// @ports wp-includes/link-template.php get_permalink 7.2 (posts and pages; %category% and %author% later)
// leavename keeps %postname% in place (get_sample_permalink).
export function get_permalink(wp: WP, post: PostRow, leavename = false): string {
	const structure = wp.options.get('permalink_structure') ?? '';
	// @ports wp-includes/link-template.php _get_page_link 7.2 (drafts and pending pages keep ?page_id=)
	if (post.post_type === 'page') return structure && !['draft', 'pending', 'auto-draft'].includes(post.post_status) ? home_url(wp, `${leavename ? '%pagename%' : get_page_uri(wp, post)}/`) : home_url(wp, `?page_id=${post.ID}`);
	if (!structure || ['draft', 'pending', 'auto-draft', 'future'].includes(post.post_status)) return home_url(wp, `?p=${post.ID}`);
	const [y, m, d, h, i, s] = post.post_date.split(/[- :]/);
	const tags: Record<string, string> = { year: y, monthnum: m, day: d, hour: h, minute: i, second: s, post_id: String(post.ID) };
	if (!leavename) tags.postname = post.post_name;
	return home_url(wp, structure.replace(/%(\w+)%/g, (all, tag: string) => tags[tag] ?? all).replace(/^\//, ''));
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

// @ports wp-includes/link-template.php get_pagenum_link 7.2 (pretty permalinks: …/page/N/ keeps the query string)
export function get_pagenum_link(wp: WP, pagenum = 1): string {
	const home = (wp.options.get('home') ?? wp.siteurl).replace(/\/$/, '');
	let request = wp.url.pathname.replace(/^\/+/, '');
	const qs = new URLSearchParams(wp.url.search);
	qs.delete('paged');
	const query_string = qs.toString() ? '?' + qs.toString().replace(/%2F/g, '/') : '';
	if (!wp.options.get('permalink_structure')) {
		const base = `${home}/${request}`;
		return pagenum > 1 ? add_query_arg_raw(base + query_string, 'paged', pagenum) : base + query_string;
	}
	request = request.replace(/page\/\d+\/?$/, '').replace(/^index\.php/i, '').replace(/^\/+/, '');
	const parts = [home, request.replace(/\/+$/, ''), ...(pagenum > 1 ? ['page', String(pagenum)] : [])].filter(Boolean);
	let result = parts.join('/');
	if ((wp.options.get('permalink_structure') ?? '').endsWith('/')) result = result.replace(/\/?$/, '/'); // user_trailingslashit
	return esc_url_link(result + query_string);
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
		const parentlink = get_permalink(wp, parent);
		const name = /^\d+$/.test(post.post_name) || (wp.options.get('permalink_structure') ?? '').includes('%category%') ? `attachment/${post.post_name}` : post.post_name;
		if (!parentlink.includes('?')) link = `${parentlink.replace(/\/+$/, '')}/${leavename ? '%postname%' : name}/`;
	} else if (permalinks && !leavename) link = home_url(wp, `${post.post_name}/`);
	return link || home_url(wp, `?attachment_id=${post.ID}`);
}
