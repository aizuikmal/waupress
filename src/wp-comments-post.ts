// ← wp-comments-post.php and wp-includes/comment.php: a visitor's comment from the comment form.
import type { Context } from 'hono';
import type { WP } from './wp-settings';
import { client_ip, nocache_headers } from './wp-settings';
import { raw } from './html';
import { can_post, current_user_can } from './wp-includes/capabilities';
import { get_comment, type Comment } from './wp-includes/comment';
import { comments_open, get_comment_link } from './wp-includes/comment-template';
import { esc_url, is_email } from './wp-includes/formatting';
import { current_time_mysql, wp_die } from './wp-includes/functions';
import { COOKIEHASH, wp_hash } from './wp-includes/pluggable';
import { get_post } from './wp-includes/post';
import { post_password_required } from './wp-includes/post-template';
import { get_user_by } from './wp-includes/user';

type Error = { code: string; message?: string; status?: number };
const error = (code: string, message?: string, status?: number): Error => ({ code, message, status });

// @ports wp-includes/kses.php wp_filter_kses 7.2 (the tags a comment may use: allowed_tags)
const ALLOWED = ['a', 'abbr', 'acronym', 'b', 'blockquote', 'cite', 'code', 'del', 'em', 'i', 'q', 's', 'strike', 'strong'];
const wp_filter_kses = (s: string) => s.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/g, (tag, name: string) => (ALLOWED.includes(name.toLowerCase()) ? tag : ''));

// @ports wp-includes/comment.php check_comment 7.2 (moderation, link limit, moderation keys, previously approved)
async function check_comment(wp: WP, d: Record<string, string | number>): Promise<boolean> {
	if (wp.options.get('comment_moderation') === '1') return false;
	const max_links = Number(wp.options.get('comment_max_links') ?? 0);
	if (max_links && (String(d.comment_content).match(/<a [^>]*href/gi) ?? []).length >= max_links) return false;
	const keys = (wp.options.get('moderation_keys') ?? '').trim();
	for (const word of keys.split('\n').map(w => w.trim()).filter(Boolean)) {
		const re = new RegExp(word.replace(/[.*+?^${}()|[\]\\#]/g, '\\$&'), 'iu');
		if ([d.comment_author, d.comment_author_email, d.comment_author_url, d.comment_content, d.comment_author_IP, d.comment_agent].some(v => re.test(String(v)))) return false;
	}
	if (wp.options.get('comment_previously_approved') === '1') {
		if (d.comment_author === '' || d.comment_author_email === '') return false;
		const user = await get_user_by(wp.db, 'email', String(d.comment_author_email));
		const ok = user
			? await wp.db.prepare("SELECT 1 FROM wp_comments WHERE user_id = ? AND comment_approved = '1' LIMIT 1").bind(user.ID).first()
			: await wp.db.prepare("SELECT 1 FROM wp_comments WHERE comment_author = ? AND comment_author_email = ? AND comment_approved = '1' LIMIT 1").bind(d.comment_author, d.comment_author_email).first();
		return !!ok && (!keys || !String(d.comment_author_email).includes(keys));
	}
	return true;
}

// @ports wp-includes/comment.php wp_check_comment_data 7.2 (and wp_check_comment_disallowed_list)
async function wp_check_comment_data(wp: WP, d: Record<string, string | number>): Promise<string> {
	if (d.user_id) {
		const post = await get_post(wp, Number(d.comment_post_ID));
		if (post?.post_author === d.user_id || (await current_user_can(wp, 'moderate_comments'))) return '1';
	}
	let approved = (await check_comment(wp, d)) ? '1' : '0';
	const disallowed = (wp.options.get('disallowed_keys') ?? '').trim();
	for (const word of disallowed.split('\n').map(w => w.trim()).filter(Boolean)) {
		const re = new RegExp(word.replace(/[.*+?^${}()|[\]\\#]/g, '\\$&'), 'iu');
		if ([d.comment_author, d.comment_author_email, d.comment_author_url, d.comment_content, d.comment_author_IP, d.comment_agent].some(v => re.test(String(v)))) approved = 'trash';
	}
	return approved;
}

// @ports wp-includes/comment.php wp_new_comment 7.2 (wp_allow_comment's duplicate and flood checks, wp_insert_comment)
async function wp_new_comment(wp: WP, d: Record<string, string | number>): Promise<number | Error> {
	d.comment_author_IP = client_ip(wp).replace(/[^0-9a-fA-F:., ]/g, '');
	d.comment_agent = (wp.req.headers.get('user-agent') ?? '').slice(0, 254);
	const gmt_offset = Number(wp.options.get('gmt_offset') ?? 0);
	d.comment_date = current_time_mysql(gmt_offset);
	d.comment_date_gmt = current_time_mysql();
	const dupe = await wp.db.prepare(`SELECT comment_ID FROM wp_comments WHERE comment_post_ID = ? AND comment_parent = ? AND comment_approved != 'trash' AND (comment_author = ? ${d.comment_author_email ? 'AND comment_author_email = ? ' : ''}) AND comment_content = ? LIMIT 1`)
		.bind(d.comment_post_ID, String(d.comment_parent), d.comment_author, ...(d.comment_author_email ? [d.comment_author_email] : []), d.comment_content).first();
	if (dupe) return error('comment_duplicate', 'Duplicate comment detected; it looks as though you&#8217;ve already said that!', 409);
	// @ports wp-includes/comment.php wp_check_comment_flood 7.2 (15 seconds between comments)
	if (!(await current_user_can(wp, 'manage_options')) && !(await current_user_can(wp, 'moderate_comments'))) {
		const hour_ago = new Date(Date.now() - 3600_000).toISOString().slice(0, 19).replace('T', ' ');
		const last = await wp.db.prepare(`SELECT comment_date_gmt FROM wp_comments WHERE comment_date_gmt >= ? AND (${wp.user ? 'user_id' : 'comment_author_IP'} = ? OR comment_author_email = ?) ORDER BY comment_date_gmt DESC LIMIT 1`)
			.bind(hour_ago, wp.user ? String(wp.user.ID) : d.comment_author_IP, d.comment_author_email).first<{ comment_date_gmt: string }>();
		if (last && Date.parse(String(d.comment_date_gmt).replace(' ', 'T') + 'Z') - Date.parse(last.comment_date_gmt.replace(' ', 'T') + 'Z') < 15_000) {
			return error('comment_flood', 'You are posting comments too quickly. Slow down.', 429);
		}
	}
	d.comment_author = String(d.comment_author).replace(/<[^>]*>/g, '');
	d.comment_author_url = esc_url(String(d.comment_author_url)).replace(/&#038;/g, '&');
	d.comment_content = wp_filter_kses(String(d.comment_content));
	const approved = await wp_check_comment_data(wp, d);
	// @ports wp-includes/comment.php wp_insert_comment 7.2
	const res = await wp.db.prepare(`INSERT INTO wp_comments (comment_post_ID, comment_author_IP, comment_author, comment_author_email, comment_author_url, comment_date, comment_date_gmt, comment_content, comment_karma, comment_approved, comment_agent, comment_type, comment_parent, user_id)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'comment', ?, ?)`)
		.bind(d.comment_post_ID, d.comment_author_IP, d.comment_author, d.comment_author_email, d.comment_author_url, d.comment_date, d.comment_date_gmt, d.comment_content, approved, d.comment_agent, d.comment_parent, d.user_id).run();
	// @ports wp-includes/comment.php wp_update_comment_count_now 7.2
	if (approved === '1') await wp.db.prepare("UPDATE wp_posts SET comment_count = (SELECT COUNT(*) FROM wp_comments WHERE comment_post_ID = ? AND comment_approved = '1' AND comment_type NOT IN ('note', 'reaction')) WHERE ID = ?").bind(d.comment_post_ID, d.comment_post_ID).run();
	return res.meta.last_row_id;
}

// @ports wp-includes/comment.php wp_handle_comment_submission 7.2
async function wp_handle_comment_submission(wp: WP, form: Record<string, unknown>): Promise<Comment | Error> {
	const str = (k: string) => (typeof form[k] === 'string' ? (form[k] as string) : undefined);
	const post_id = parseInt(str('comment_post_ID') ?? '0', 10) || 0;
	let author = (str('author') ?? '').replace(/<[^>]*>/g, '').trim(), email = (str('email') ?? '').trim(), url = (str('url') ?? '').trim();
	const content = (str('comment') ?? '').trim();
	let parent = 0;
	if (str('comment_parent') !== undefined) {
		parent = Math.abs(parseInt(str('comment_parent')!, 10) || 0);
		const p = parent ? await get_comment(wp, parent) : null;
		if (parent !== 0 && (!p || p.comment_approved === '0')) return error('comment_reply_to_unapproved_comment', 'Sorry, replies to unapproved comments are not allowed.', 403);
	}
	const post = await get_post(wp, post_id);
	if (!post?.comment_status) return error('comment_id_not_found');
	if (post.post_status === 'private' && !(await can_post(wp, post, 'edit'))) return error('comment_id_not_found');
	if (!comments_open(wp, post)) return error('comment_closed', 'Sorry, comments are closed for this item.', 403);
	if (post.post_status === 'trash') return error('comment_on_trash');
	if (!['publish', 'private'].includes(post.post_status)) return (await can_post(wp, post, 'edit')) ? error('comment_on_draft', 'Sorry, comments are not allowed for this item.', 403) : error('comment_on_draft');
	if (post_password_required(wp, post)) return error('comment_on_password_protected');
	let user_id = 0;
	if (wp.user) {
		author = wp.user.display_name || wp.user.user_login;
		email = wp.user.user_email;
		url = String((await wp.db.prepare('SELECT user_url FROM wp_users WHERE ID = ?').bind(wp.user.ID).first<{ user_url: string }>())?.user_url ?? '');
		user_id = wp.user.ID;
	} else if (wp.options.get('comment_registration') === '1') return error('not_logged_in', 'Sorry, you must be logged in to comment.', 403);
	if (wp.options.get('require_name_email') === '1' && !wp.user) {
		if (email === '' || author === '') return error('require_name_email', '<strong>Error:</strong> Please fill the required fields.', 200);
		if (!is_email(email)) return error('require_valid_email', '<strong>Error:</strong> Please enter a valid email address.', 200);
	}
	if (content === '') return error('require_valid_comment', '<strong>Error:</strong> Please type your comment text.', 200);
	// @ports wp-includes/comment.php wp_check_comment_data_max_lengths 7.2
	if (author.length > 245) return error('comment_author_column_length', '<strong>Error:</strong> Your name is too long.', 200);
	if (email.length > 100) return error('comment_author_email_column_length', '<strong>Error:</strong> Your email address is too long.', 200);
	if (url.length > 200) return error('comment_author_url_column_length', '<strong>Error:</strong> Your URL is too long.', 200);
	if (content.length > 65525) return error('comment_content_column_length', '<strong>Error:</strong> Your comment is too long.', 200);
	const id = await wp_new_comment(wp, { comment_post_ID: post_id, comment_author: author, comment_author_email: email, comment_author_url: url, comment_content: content, comment_type: 'comment', comment_parent: parent, user_id });
	if (typeof id !== 'number') return id;
	return (await get_comment(wp, id))!;
}

// @ports wp-comments-post.php 7.2
export async function wp_comments_post(c: Context, wp: WP): Promise<Response> {
	if (c.req.method !== 'POST') return new Response('', { status: 405, headers: { Allow: 'POST', 'Content-Type': 'text/plain' } });
	const form = await c.req.parseBody();
	const comment = await wp_handle_comment_submission(wp, form);
	if ('code' in comment) {
		if (comment.status) return wp_die(raw(`<p>${comment.message}</p>`), 'Comment Submission Failure', comment.status, true);
		return new Response('', { headers: nocache_headers });
	}
	const consent = form['wp-comment-cookies-consent'] !== undefined;
	// @ports wp-includes/comment.php wp_set_comment_cookies 7.2
	if (!wp.user) {
		const hash = COOKIEHASH(wp);
		const set = (name: string, value: string, expires: Date) => wp.cookies.push(`${name}_${hash}=${encodeURIComponent(value)}; Expires=${expires.toUTCString()}; Path=/`);
		if (!consent) for (const n of ['comment_author', 'comment_author_email', 'comment_author_url']) set(n, ' ', new Date(Date.now() - 365 * 86400_000));
		else {
			const year = new Date(Date.now() + 365 * 86400_000);
			set('comment_author', comment.comment_author, year); set('comment_author_email', comment.comment_author_email, year); set('comment_author_url', esc_url(comment.comment_author_url), year);
		}
	}
	const redirect_to = typeof form.redirect_to === 'string' ? form.redirect_to : '';
	let location = redirect_to ? `${redirect_to}#comment-${comment.comment_ID}` : await get_comment_link(wp, comment);
	if (!consent && comment.comment_approved === '0' && comment.comment_author_email) {
		const [base, hash = ''] = location.split('#');
		location = `${base}${base.includes('?') ? '&' : '?'}unapproved=${comment.comment_ID}&moderation-hash=${wp_hash(wp, comment.comment_date_gmt, 'nonce')}${hash ? '#' + hash : ''}`;
	}
	const headers = new Headers({ ...nocache_headers, Location: location });
	for (const ck of wp.cookies) headers.append('Set-Cookie', ck);
	return new Response(null, { status: 302, headers });
}
