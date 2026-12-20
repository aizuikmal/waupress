// ← wp-includes/rest-api/endpoints/class-wp-rest-search-controller.php and
//   class-wp-rest-post-search-handler.php: the link inserter's "search or type URL" box.
import type { WP } from '../../../wp-settings';
import type { Post } from '../../class-wp-query';
import { get_permalink } from '../../link-template';
import { READABLE, rest_ensure_response, rest_url, route, type WP_REST_Request, type WP_REST_Response } from '../../rest-api';

const TYPES: Record<string, string> = { post: 'posts', page: 'pages' };

// @ports wp-includes/rest-api/search/class-wp-rest-post-search-handler.php WP_REST_Post_Search_Handler::search_items 7.2
// Published posts and pages; title matches first, then the newest (WP_Query's search order, simplified).
async function get_items(wp: WP, req: WP_REST_Request) {
	const p = req.params;
	const per_page = Math.min(100, Math.max(1, Number(p.per_page) || 10)), page = Math.max(1, Number(p.page) || 1);
	const subtype = String(p.subtype ?? 'any');
	const types = subtype === 'any' ? Object.keys(TYPES) : subtype.split(',').filter(t => t in TYPES);
	const s = `%${String(p.search ?? '')}%`;
	const where = `post_status = 'publish' AND post_type IN (${types.map(() => '?').join(',')}) AND (post_title LIKE ? OR post_excerpt LIKE ? OR post_content LIKE ?)`;
	const args = [...types, s, s, s];
	const total = (await wp.db.prepare(`SELECT COUNT(*) n FROM wp_posts WHERE ${where}`).bind(...args).first<{ n: number }>())!.n;
	const rows = (await wp.db.prepare(`SELECT * FROM wp_posts WHERE ${where} ORDER BY (post_title LIKE ?) DESC, post_date DESC LIMIT ? OFFSET ?`)
		.bind(...args, s, per_page, (page - 1) * per_page).all<Post>()).results;
	const items: WP_REST_Response[] = rows.map(post => ({
		status: 200, headers: {},
		data: { id: post.ID, title: post.post_title, url: get_permalink(wp, post), type: 'post', subtype: post.post_type },
		links: {
			self: [{ embeddable: true, href: rest_url(wp, `wp/v2/${TYPES[post.post_type]}/${post.ID}`) }],
			about: [{ href: rest_url(wp, `wp/v2/types/${post.post_type}`) }],
			collection: [{ href: rest_url(wp, 'wp/v2/search') }],
		},
	}));
	return rest_ensure_response(items, { 'X-WP-Total': total, 'X-WP-TotalPages': Math.ceil(total / per_page) });
}

export const routes = [route('/wp/v2/search', { methods: READABLE, callback: get_items })];
