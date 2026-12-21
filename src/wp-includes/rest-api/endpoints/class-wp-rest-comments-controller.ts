// ← wp-includes/rest-api/endpoints/class-wp-rest-comments-controller.php
// /wp/v2/comments: a post's comments (the editors and the Site Editor's canvas list them), and notes (type=note,
// none stored yet). Reading only, for now.
import type { WP } from '../../../wp-settings';
import { current_user_can } from '../../capabilities';
import { get_comment, type Comment } from '../../comment';
import { get_comment_link, get_comment_text } from '../../comment-template';
import { rest_get_avatar_urls } from '../../link-template';
import { get_post } from '../../post';
import type { Post } from '../../class-wp-query';
import { check_read_permission as check_post_read_permission } from './class-wp-rest-posts-controller';
import {
	CREATABLE, DELETABLE, EDITABLE, READABLE, filter_response_by_context, get_item_schema, mysql_to_rfc3339, not_yet, rest_authorization_required_code,
	rest_ensure_response, rest_error, rest_url, route, wp_parse_id_list, type Link, type WP_REST_Request, type WP_REST_Response,
} from '../../rest-api';

const BASES: Record<string, string> = { post: 'posts', page: 'pages', attachment: 'media', wp_block: 'blocks', wp_navigation: 'navigation' };
const ctx = (req: WP_REST_Request) => String(req.params.context ?? 'view') || 'view';

// @ports wp-includes/rest-api/endpoints/class-wp-rest-comments-controller.php WP_REST_Comments_Controller::check_read_post_permission 7.2
async function check_read_post_permission(wp: WP, post: Post, req: WP_REST_Request): Promise<boolean> {
	// The password check passes for an editor asking for one post's comments (can_access_password_content).
	const one_post = req.params.post !== undefined && wp_parse_id_list(req.params.post).length === 1;
	if (post.post_password && !(one_post && ctx(req) === 'edit' && (await current_user_can(wp, 'edit_posts')))) return current_user_can(wp, 'edit_posts');
	return check_post_read_permission(wp, post);
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-comments-controller.php WP_REST_Comments_Controller::check_read_permission 7.2
async function check_read_permission(wp: WP, c: Comment, req: WP_REST_Request): Promise<boolean> {
	if (c.comment_post_ID) {
		const post = await get_post(wp, c.comment_post_ID);
		if (post && (await check_read_post_permission(wp, post, req)) && Number(c.comment_approved) === 1) return true;
	}
	if (!wp.user) return false;
	if (!c.comment_post_ID && !(await current_user_can(wp, 'moderate_comments'))) return false;
	if (c.user_id && wp.user.ID === Number(c.user_id)) return true;
	return current_user_can(wp, 'moderate_comments');
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-comments-controller.php WP_REST_Comments_Controller::prepare_status_response 7.2
const status_of = (approved: string) => (approved === '0' || approved === 'hold' ? 'hold' : approved === '1' || approved === 'approve' ? 'approved' : approved);

// @ports wp-includes/rest-api/endpoints/class-wp-rest-comments-controller.php WP_REST_Comments_Controller::prepare_item_for_response 7.2
// @ports wp-includes/rest-api/endpoints/class-wp-rest-comments-controller.php WP_REST_Comments_Controller::prepare_links 7.2
async function prepare_item_for_response(wp: WP, c: Comment, context: string): Promise<WP_REST_Response> {
	const d: Record<string, unknown> = {
		id: Number(c.comment_ID), post: Number(c.comment_post_ID), parent: Number(c.comment_parent), author: Number(c.user_id),
		author_name: c.comment_author, author_email: c.comment_author_email, author_url: c.comment_author_url, author_ip: c.comment_author_IP,
		author_user_agent: c.comment_agent, date: mysql_to_rfc3339(c.comment_date), date_gmt: mysql_to_rfc3339(c.comment_date_gmt),
		content: { rendered: get_comment_text(c), raw: c.comment_content }, link: await get_comment_link(wp, c),
		status: status_of(c.comment_approved), type: c.comment_type || 'comment', author_avatar_urls: await rest_get_avatar_urls(wp, c.comment_author_email), meta: { _wp_note_status: null },
	};
	filter_response_by_context(d, context, get_item_schema('/wp/v2/comments')!);
	const res = rest_ensure_response(d);
	const links: Record<string, Link[]> = {
		self: [{ href: rest_url(wp, `wp/v2/comments/${c.comment_ID}`) }],
		collection: [{ href: rest_url(wp, 'wp/v2/comments') }],
	};
	if (Number(c.user_id)) links.author = [{ embeddable: true, href: rest_url(wp, `wp/v2/users/${c.user_id}`) }];
	if (Number(c.comment_post_ID)) {
		const post = await get_post(wp, c.comment_post_ID);
		if (post && BASES[post.post_type]) links.up = [{ embeddable: true, post_type: post.post_type, href: rest_url(wp, `wp/v2/${BASES[post.post_type]}/${post.ID}`) }];
	}
	if (Number(c.comment_parent)) links['in-reply-to'] = [{ embeddable: true, href: rest_url(wp, `wp/v2/comments/${c.comment_parent}`) }];
	const children = await wp.db.prepare("SELECT COUNT(*) n FROM wp_comments WHERE comment_parent = ? AND comment_type != 'reaction'").bind(c.comment_ID).first<{ n: number }>();
	if (children?.n) links.children = [{ embeddable: true, href: `${rest_url(wp, 'wp/v2/comments')}?parent=${c.comment_ID}` }];
	// get_available_actions: in the edit context, the trash (EMPTY_TRASH_DAYS > 0).
	if (context === 'edit' && c.comment_approved !== 'trash' && (await current_user_can(wp, 'moderate_comments'))) links['https://api.w.org/action-trash'] = [{ href: rest_url(wp, `wp/v2/comments/${c.comment_ID}`) }];
	res.links = links;
	return res;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-comments-controller.php WP_REST_Comments_Controller::get_items_permissions_check 7.2 (no notes yet)
async function get_items_permissions_check(wp: WP, req: WP_REST_Request) {
	for (const id of wp_parse_id_list(req.params.post)) {
		const post = await get_post(wp, id);
		if (post && !(await check_read_post_permission(wp, post, req))) return rest_error('rest_cannot_read_post', 'Sorry, you are not allowed to read the post for this comment.', rest_authorization_required_code(wp));
	}
	if (ctx(req) === 'edit' && req.params.type !== 'note' && !(await current_user_can(wp, 'moderate_comments'))) return rest_error('rest_forbidden_context', 'Sorry, you are not allowed to edit comments.', rest_authorization_required_code(wp));
	return true as const;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-comments-controller.php WP_REST_Comments_Controller::get_items 7.2 (post, parent, status, type, include, exclude, author; newest first)
async function get_items(wp: WP, req: WP_REST_Request) {
	const p = req.params;
	const type = String(p.type ?? 'comment');
	const per_page = Math.min(100, Math.max(1, Number(p.per_page) || 10));
	const page = Math.max(1, Number(p.page) || 1);
	const where: string[] = [], args: unknown[] = [];
	const status = String(p.status ?? 'approve');
	if (status === 'approve') where.push("comment_approved = '1'");
	else if (status === 'hold') where.push("comment_approved = '0'");
	else if (status !== 'all') { where.push('comment_approved = ?'); args.push(status); }
	else where.push("comment_approved IN ('0', '1')");
	// type=comment: the comments people write ('comment' or the old empty type).
	if (type === 'comment') where.push("comment_type IN ('comment', '')");
	else { where.push('comment_type = ?'); args.push(type); }
	for (const [param, col, not] of [['post', 'comment_post_ID', false], ['parent', 'comment_parent', false], ['include', 'comment_ID', false], ['exclude', 'comment_ID', true], ['author', 'user_id', false]] as const) {
		const ids = wp_parse_id_list(p[param]);
		if (p[param] !== undefined && (ids.length || param === 'parent' || param === 'post')) {
			const list = ids.length ? ids : [0];
			where.push(`${col} ${not ? 'NOT ' : ''}IN (${list.map(() => '?').join(',')})`);
			args.push(...list);
		}
	}
	const order = String(p.order ?? 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
	const orderby = { date: 'comment_date', date_gmt: 'comment_date_gmt', id: 'comment_ID', parent: 'comment_parent', post: 'comment_post_ID' }[String(p.orderby ?? 'date_gmt')] ?? 'comment_date_gmt';
	const sql_where = where.length ? `WHERE ${where.join(' AND ')}` : '';
	const total = (await wp.db.prepare(`SELECT COUNT(*) n FROM wp_comments ${sql_where}`).bind(...args).first<{ n: number }>())?.n ?? 0;
	const rows = (await wp.db.prepare(`SELECT * FROM wp_comments ${sql_where} ORDER BY ${orderby} ${order}, comment_ID ${order} LIMIT ? OFFSET ?`).bind(...args, per_page, (page - 1) * per_page).all<Comment>()).results;
	const items: WP_REST_Response[] = [];
	for (const c of rows) if (await check_read_permission(wp, c, req)) items.push(await prepare_item_for_response(wp, c, ctx(req)));
	const pages = Math.ceil(total / per_page);
	// WordPress sends these two headers as strings here (the comments query's found_comments).
	return rest_ensure_response(items, { 'X-WP-Total': String(total), 'X-WP-TotalPages': String(pages) });
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-comments-controller.php WP_REST_Comments_Controller::get_item_permissions_check 7.2
async function get_item_permissions_check(wp: WP, req: WP_REST_Request) {
	const c = Number(req.params.id) > 0 ? await get_comment(wp, Number(req.params.id)) : null;
	if (!c) return rest_error('rest_comment_invalid_id', 'Invalid comment ID.', 404);
	const post = c.comment_post_ID ? await get_post(wp, c.comment_post_ID) : null;
	if (c.comment_post_ID && !post) return rest_error('rest_post_invalid_id', 'Invalid post ID.', 404);
	if (ctx(req) === 'edit' && !(await current_user_can(wp, 'moderate_comments'))) return rest_error('rest_forbidden_context', 'Sorry, you are not allowed to edit comments.', rest_authorization_required_code(wp));
	if (!(await check_read_permission(wp, c, req))) return rest_error('rest_cannot_read', 'Sorry, you are not allowed to read this comment.', rest_authorization_required_code(wp));
	if (post && !(await check_read_post_permission(wp, post, req))) return rest_error('rest_cannot_read_post', 'Sorry, you are not allowed to read the post for this comment.', rest_authorization_required_code(wp));
	return true as const;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-comments-controller.php WP_REST_Comments_Controller::get_item 7.2
async function get_item(wp: WP, req: WP_REST_Request) {
	return prepare_item_for_response(wp, (await get_comment(wp, Number(req.params.id)))!, ctx(req));
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-comments-controller.php WP_REST_Comments_Controller::create_item_permissions_check 7.2 (comments by logged-in users)
async function create_item_permissions_check(wp: WP, req: WP_REST_Request) {
	if (!wp.user) return rest_error('rest_comment_login_required', 'Sorry, you must be logged in to comment.', 401);
	if (!req.params.post) return rest_error('rest_comment_invalid_post_id', 'Sorry, you are not allowed to create this comment without a post.', 403);
	if (req.params.status !== undefined && !(await current_user_can(wp, 'moderate_comments'))) return rest_error('rest_comment_invalid_status', "Sorry, you are not allowed to edit 'status' for comments.", rest_authorization_required_code(wp));
	const post = await get_post(wp, Number(req.params.post));
	if (!post) return rest_error('rest_comment_invalid_post_id', 'Sorry, you are not allowed to create this comment without a post.', 403);
	if (post.post_status === 'draft') return rest_error('rest_comment_draft_post', 'Sorry, you are not allowed to create a comment on this post.', 403);
	return true as const;
}
// @ports wp-includes/rest-api/endpoints/class-wp-rest-comments-controller.php WP_REST_Comments_Controller::update_item_permissions_check 7.2
// @ports wp-includes/rest-api/endpoints/class-wp-rest-comments-controller.php WP_REST_Comments_Controller::delete_item_permissions_check 7.2
// check_edit_permission: moderators, or the comment's own author with edit_comment.
const edit_permission = (code: string, message: string) => async (wp: WP, req: WP_REST_Request) => {
	const c = Number(req.params.id) > 0 ? await get_comment(wp, Number(req.params.id)) : null;
	if (!c) return rest_error('rest_comment_invalid_id', 'Invalid comment ID.', 404);
	return (await current_user_can(wp, 'moderate_comments')) ? true as const : rest_error(code, message, rest_authorization_required_code(wp));
};

export const routes = [
	route('/wp/v2/comments',
		{ methods: READABLE, callback: get_items, permission: get_items_permissions_check },
		{ methods: CREATABLE, callback: not_yet, permission: create_item_permissions_check }),
	route('/wp/v2/comments/(?P<id>[\\d]+)',
		{ methods: READABLE, callback: get_item, permission: get_item_permissions_check },
		{ methods: EDITABLE, callback: not_yet, permission: edit_permission('rest_cannot_edit', 'Sorry, you are not allowed to edit this comment.') },
		{ methods: DELETABLE, callback: not_yet, permission: edit_permission('rest_cannot_delete', 'Sorry, you are not allowed to delete this comment.') }),
];
