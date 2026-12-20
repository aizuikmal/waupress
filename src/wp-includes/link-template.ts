// ← wp-includes/link-template.php (site_url, admin_url and home_url live in src/wp-settings.ts)
import { home_url, admin_url, type WP } from '../wp-settings';

export type PostRow = { ID: number; post_name: string; post_type: string; post_status: string; post_date: string; post_author: number; post_parent: number };

// @ports wp-includes/link-template.php get_permalink 7.2 (posts and pages; %category% and %author% later)
export function get_permalink(wp: WP, post: PostRow): string {
	const structure = wp.options.get('permalink_structure') ?? '';
	if (post.post_type === 'page') return structure ? home_url(wp, `${post.post_name}/`) : home_url(wp, `?page_id=${post.ID}`);
	if (!structure || ['draft', 'pending', 'auto-draft', 'future'].includes(post.post_status)) return home_url(wp, `?p=${post.ID}`);
	const [y, m, d, h, i, s] = post.post_date.split(/[- :]/);
	const tags: Record<string, string> = { year: y, monthnum: m, day: d, hour: h, minute: i, second: s, postname: post.post_name, post_id: String(post.ID) };
	return home_url(wp, structure.replace(/%(\w+)%/g, (all, tag: string) => tags[tag] ?? all).replace(/^\//, ''));
}

// @ports wp-includes/link-template.php get_edit_post_link 7.2
export const get_edit_post_link = (wp: WP, id: number) => admin_url(wp, `post.php?post=${id}&amp;action=edit`);
