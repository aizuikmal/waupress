// ← wp-includes/rest-api/endpoints/class-wp-rest-comments-controller.php
// /wp/v2/comments: the editor asks for a post's notes (type=note). Listing only, for now.
import type { WP } from '../../../wp-settings';
import { current_user_can } from '../../capabilities';
import { CREATABLE, READABLE, not_yet, rest_ensure_response, route, type WP_REST_Request } from '../../rest-api';

// @ports wp-includes/rest-api/endpoints/class-wp-rest-comments-controller.php WP_REST_Comments_Controller::get_items 7.2 (post + type; notes are not stored yet)
async function get_items(wp: WP, req: WP_REST_Request) {
	const type = String(req.params.type ?? 'comment');
	const post = Number(req.params.post) || 0;
	const n = type === 'note' ? 0 : (await wp.db.prepare("SELECT COUNT(*) n FROM wp_comments WHERE comment_post_ID = ? AND comment_approved = '1'").bind(post).first<{ n: number }>())!.n;
	// WordPress sends these two headers as strings here (the comments query's found_comments).
	return rest_ensure_response([], { 'X-WP-Total': String(n), 'X-WP-TotalPages': String(n ? 1 : 0) });
}

export const routes = [
	route('/wp/v2/comments',
		{ methods: READABLE, callback: get_items },
		{ methods: CREATABLE, callback: not_yet, permission: async wp => (await current_user_can(wp, 'read')) || not_yet() }),
];
