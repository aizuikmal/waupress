// ← wp-includes/rest-api/endpoints/class-wp-rest-revisions-controller.php
// /wp/v2/posts/<id>/revisions: the saved copies of a post (the editor shows their count).
import type { WP } from '../../../wp-settings';
import { can_post } from '../../capabilities';
import type { Post } from '../../class-wp-query';
import { get_preview_post_link } from '../../link-template';
import { get_post } from '../../post';
import { wpautop } from '../../post-template';
import { rendered_content } from './class-wp-rest-posts-controller';
import {
	READABLE, filter_response_by_context, get_item_schema, mysql_to_rfc3339, rest_authorization_required_code, rest_ensure_response,
	rest_error, rest_url, route, type WP_REST_Request, type WP_REST_Response,
} from '../../rest-api';

const BASES: Record<string, string> = { post: 'posts', page: 'pages' };

// @ports wp-includes/rest-api/endpoints/class-wp-rest-revisions-controller.php WP_REST_Revisions_Controller::prepare_item_for_response 7.2
// @ports wp-includes/rest-api/endpoints/class-wp-rest-autosaves-controller.php WP_REST_Autosaves_Controller::prepare_item_for_response 7.2
export async function prepare_revision_for_response(wp: WP, rev: Post, parent: Post, ctx: string, autosave: boolean): Promise<WP_REST_Response> {
	const base = BASES[parent.post_type] ?? 'posts';
	const d: Record<string, unknown> = {
		author: Number(rev.post_author), date: mysql_to_rfc3339(rev.post_date), date_gmt: mysql_to_rfc3339(rev.post_date_gmt),
		id: rev.ID, modified: mysql_to_rfc3339(rev.post_modified), modified_gmt: mysql_to_rfc3339(rev.post_modified_gmt),
		parent: Number(rev.post_parent), slug: rev.post_name, guid: { rendered: rev.guid, raw: rev.guid },
		title: { raw: rev.post_title, rendered: rev.post_title },
		content: { raw: rev.post_content, rendered: await rendered_content(wp, rev) },
		excerpt: { raw: rev.post_excerpt, rendered: wpautop(rev.post_excerpt) },
		meta: { footnotes: '' },
	};
	if (autosave) d.preview_link = get_preview_post_link(wp, parent);
	filter_response_by_context(d, ctx, get_item_schema(`/wp/v2/${base}/{id}/${autosave ? 'autosaves' : 'revisions'}`));
	const res = rest_ensure_response(d);
	if (rev.post_parent) res.links = { parent: [{ href: rest_url(wp, `wp/v2/${base}/${rev.post_parent}`) }] };
	return res;
}

export async function get_parent(wp: WP, req: WP_REST_Request): Promise<Post | WP_REST_Response> {
	const parent = await get_post(wp, Number(req.params.parent ?? req.params.id));
	if (!parent || BASES[parent.post_type] !== req.params.base) return rest_error('rest_post_invalid_parent', 'Invalid post parent ID.', 404);
	return parent;
}

export async function get_items_permissions_check(wp: WP, req: WP_REST_Request) {
	const parent = await get_parent(wp, req);
	if ('status' in parent && typeof parent.status === 'number') return parent as WP_REST_Response;
	return (await can_post(wp, parent as Post, 'edit')) ? true as const
		: rest_error('rest_cannot_read', 'Sorry, you are not allowed to view revisions of this post.', rest_authorization_required_code(wp));
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-revisions-controller.php WP_REST_Revisions_Controller::get_items 7.2 (newest first, no paging)
async function get_items(wp: WP, req: WP_REST_Request) {
	const parent = (await get_parent(wp, req)) as Post;
	const rows = (await wp.db.prepare("SELECT * FROM wp_posts WHERE post_parent = ? AND post_type = 'revision' AND post_name NOT LIKE ? ORDER BY post_date DESC, ID DESC")
		.bind(parent.ID, `${parent.ID}-autosave%`).all<Post>()).results;
	const items = await Promise.all(rows.map(r => prepare_revision_for_response(wp, r, parent, String(req.params.context ?? 'view'), false)));
	return rest_ensure_response(items, { 'X-WP-Total': rows.length, 'X-WP-TotalPages': rows.length ? 1 : 0 });
}

export const routes = [
	route('/wp/v2/(?P<base>posts|pages)/(?P<parent>[\\d]+)/revisions', { methods: READABLE, callback: get_items, permission: get_items_permissions_check }),
];
