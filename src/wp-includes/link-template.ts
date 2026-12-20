// ← wp-includes/link-template.php (site_url, admin_url and home_url live in src/wp-settings.ts)
import { createHash } from 'node:crypto';
import { home_url, admin_url, type WP } from '../wp-settings';

export type PostRow = { ID: number; post_name: string; post_type: string; post_status: string; post_date: string; post_author: number; post_parent: number };

// @ports wp-includes/link-template.php get_permalink 7.2 (posts and pages; %category% and %author% later)
// leavename keeps %postname% in place (get_sample_permalink).
export function get_permalink(wp: WP, post: PostRow, leavename = false): string {
	const structure = wp.options.get('permalink_structure') ?? '';
	if (post.post_type === 'page') return structure ? home_url(wp, `${leavename ? '%pagename%' : post.post_name}/`) : home_url(wp, `?page_id=${post.ID}`);
	if (!structure || ['draft', 'pending', 'auto-draft', 'future'].includes(post.post_status)) return home_url(wp, `?p=${post.ID}`);
	const [y, m, d, h, i, s] = post.post_date.split(/[- :]/);
	const tags: Record<string, string> = { year: y, monthnum: m, day: d, hour: h, minute: i, second: s, post_id: String(post.ID) };
	if (!leavename) tags.postname = post.post_name;
	return home_url(wp, structure.replace(/%(\w+)%/g, (all, tag: string) => tags[tag] ?? all).replace(/^\//, ''));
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
