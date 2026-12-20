// ← wp-includes/comment-template.php, comment.php
import type { WP } from '../wp-settings';
import type { Post } from './class-wp-query';
import { get_permalink } from './link-template';
import { esc_attr } from '../html';
import { get_comment, type Comment } from './comment';
import { esc_url, wptexturize } from './formatting';
import { add_query_arg, mysql2date, remove_query_arg } from './functions';
import { COOKIEHASH, wp_create_nonce, wp_hash } from './pluggable';
import { current_user_can } from './capabilities';
import { get_post } from './post';
import { wpautop } from './post-template';
import { get_user_by } from './user';

// @ports wp-includes/comment-template.php comments_open 7.2 (with _close_comments_for_old_post)
export function comments_open(wp: WP, post: Post): boolean {
	if (post.comment_status !== 'open') return false;
	if (wp.options.get('close_comments_for_old_posts') === '1' && post.post_type === 'post') {
		const days = Number(wp.options.get('close_comments_days_old') ?? 14);
		if (days && Date.parse(post.post_date_gmt.replace(' ', 'T') + 'Z') < Date.now() - days * 86400_000) return false;
	}
	return true;
}

// @ports wp-includes/comment-template.php get_comments_number 7.2
export const get_comments_number = (post: Post) => Number(post.comment_count) || 0;

// @ports wp-includes/comment-template.php get_comments_link 7.2
export const get_comments_link = (wp: WP, post: Post) => get_permalink(wp, post) + (get_comments_number(post) ? '#comments' : '#respond');

// Per request: the comment loop's counters (globals $comment_alt, $comment_depth, $comment_thread_alt).
const loop = new WeakMap<WP, { alt: number; depth: number; thread_alt: number }>();
export const comment_loop = (wp: WP) => loop.get(wp) ?? loop.set(wp, { alt: 0, depth: 1, thread_alt: 0 }).get(wp)!;

// @ports wp-includes/comment.php wp_get_current_commenter 7.2
export function wp_get_current_commenter(wp: WP) {
	const cookies = Object.fromEntries((wp.req.headers.get('cookie') ?? '').split(/;\s*/).filter(Boolean).map(c => { const i = c.indexOf('='); return [c.slice(0, i), safe_decode(c.slice(i + 1))]; }));
	const hash = COOKIEHASH(wp);
	return { comment_author: cookies[`comment_author_${hash}`] ?? '', comment_author_email: cookies[`comment_author_email_${hash}`] ?? '', comment_author_url: cookies[`comment_author_url_${hash}`] ?? '' };
}
const safe_decode = (s: string) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; } };

// @ports wp-includes/comment.php wp_get_unapproved_comment_author_email 7.2
// The link after posting (?unapproved=&moderation-hash=) shows the author their pending comment for 10 minutes.
export async function wp_get_unapproved_comment_author_email(wp: WP): Promise<string> {
	const id = parseInt(wp.url.searchParams.get('unapproved') ?? '', 10), hash = wp.url.searchParams.get('moderation-hash');
	if (id && hash) {
		const comment = await get_comment(wp, id);
		if (comment && hash === wp_hash(wp, comment.comment_date_gmt) && Date.now() < Date.parse(comment.comment_date_gmt.replace(' ', 'T') + 'Z') + 600_000) return comment.comment_author_email;
	}
	return wp_get_current_commenter(wp).comment_author_email;
}

// @ports wp-includes/comment-template.php get_comment_author 7.2
export async function get_comment_author(wp: WP, c: Comment): Promise<string> {
	if (c.comment_author) return c.comment_author;
	const user = c.user_id ? await get_user_by(wp.db, 'id', c.user_id) : null;
	return user ? user.display_name : 'Anonymous';
}

// @ports wp-includes/comment-template.php get_comment_author_url 7.2
export const get_comment_author_url = (c: Comment) => (c.comment_author_url === 'http://' ? '' : esc_url(c.comment_author_url ?? ''));

// @ports wp-includes/comment-template.php get_comment_date 7.2
export const get_comment_date = (wp: WP, format: string, c: Comment) => mysql2date(format || (wp.options.get('date_format') ?? 'F j, Y'), c.comment_date);

// @ports wp-includes/comment-template.php get_comment_link 7.2 (comment pages: page 1 of oldest-first has no comment-page-1)
export async function get_comment_link(wp: WP, c: Comment): Promise<string> {
	const post = await get_post(wp, c.comment_post_ID);
	let link = post ? get_permalink(wp, post) : '';
	let cpage = 0;
	if (wp.options.get('page_comments') === '1' && Number(wp.options.get('comments_per_page')) > 0) cpage = Number(wp.globals.wp_query?.query_vars.cpage) || 1;
	if (wp.options.get('default_comments_page') === 'oldest' && cpage === 1) cpage = 0;
	if (cpage) link = link.replace(/\/?$/, '/') + `comment-page-${cpage}`;
	if (wp.options.get('permalink_structure')?.endsWith('/') && cpage) link += '/';
	return `${link}#comment-${c.comment_ID}`;
}

// @ports wp-includes/comment-template.php get_comment_text 7.2 (and the comment_text filters: wptexturize, convert_chars, wpautop)
export function get_comment_text(c: Comment): string {
	return wpautop(wptexturize(c.comment_content).replace(/&(?![a-zA-Z#][a-zA-Z0-9]*;)/g, '&#038;'));
}

// @ports wp-includes/comment-template.php get_comment_class 7.2
export async function get_comment_class(wp: WP, c: Comment, post: Post | null): Promise<string[]> {
	const l = comment_loop(wp);
	const classes = [c.comment_type ? c.comment_type : 'comment'];
	const user = c.user_id ? await get_user_by(wp.db, 'id', c.user_id) : null;
	if (user) {
		classes.push('byuser', `comment-author-${user.user_nicename.replace(/[^A-Za-z0-9_-]/g, '') || user.ID}`);
		if (post && c.user_id === post.post_author) classes.push('bypostauthor');
	}
	if (l.alt % 2) classes.push('odd', 'alt'); else classes.push('even');
	l.alt++;
	if (l.depth === 1) { if (l.thread_alt % 2) classes.push('thread-odd', 'thread-alt'); else classes.push('thread-even'); l.thread_alt++; }
	classes.push(`depth-${l.depth}`);
	return classes;
}

// @ports wp-includes/comment-template.php get_comment_reply_link 7.2
export async function get_comment_reply_link(wp: WP, args: { depth: number; max_depth: number }, c: Comment): Promise<string | null | false> {
	if (args.depth === 0 || args.max_depth <= args.depth) return null;
	const post = await get_post(wp, c.comment_post_ID);
	if (!post || !comments_open(wp, post)) return false;
	const permalink = wp.options.get('page_comments') === '1' ? (await get_comment_link(wp, c)).replace(`#comment-${c.comment_ID}`, '') : get_permalink(wp, post);
	const author = await get_comment_author(wp, c);
	if (wp.options.get('comment_registration') === '1' && !wp.user) {
		return `<a rel="nofollow" class="comment-reply-login" href="${esc_url(`${wp.siteurl}/wp-login.php?redirect_to=${encodeURIComponent(get_permalink(wp, post))}`)}">Log in to Reply</a>`;
	}
	const data = { commentid: c.comment_ID, postid: post.ID, belowelement: `comment-${c.comment_ID}`, respondelement: 'respond', replyto: `Reply to ${author}` };
	const data_string = Object.entries(data).map(([k, v]) => `data-${k}="${esc_attr(String(v))}"`).join(' ');
	const href = esc_url(add_query_arg({ replytocom: c.comment_ID }, permalink)) + '#respond';
	return `<a rel="nofollow" class="comment-reply-link" href="${href}" ${data_string} aria-label="${esc_attr(`Reply to ${author}`)}">Reply</a>`;
}

// @ports wp-includes/link-template.php get_edit_comment_link 7.2
export const get_edit_comment_link = (wp: WP, id: number) => `${wp.siteurl}/wp-admin/comment.php?action=editcomment&amp;c=${id}`;

// @ports wp-includes/comment-template.php _get_comment_reply_id 7.2
async function _get_comment_reply_id(wp: WP, post: Post): Promise<number> {
	const id = Number(wp.url.searchParams.get('replytocom'));
	if (!id) return 0;
	const c = await get_comment(wp, id);
	return c && c.comment_approved !== '0' && c.comment_post_ID === post.ID ? id : 0;
}

// @ports wp-includes/general-template.php wp_required_field_indicator 7.2
const REQUIRED = '<span class="required">*</span>';
// @ports wp-includes/general-template.php wp_required_field_message 7.2
const REQUIRED_MESSAGE = `<span class="required-field-message">Required fields are marked ${REQUIRED}</span>`;

// @ports wp-includes/comment-template.php comment_form 7.2 (html5, the block theme's submit button)
export async function comment_form(wp: WP, post: Post): Promise<string> {
	if (!comments_open(wp, post)) return '';
	const commenter = wp_get_current_commenter(wp);
	const req = wp.options.get('require_name_email') === '1';
	const identity = wp.user?.display_name ?? '';
	const fields: Record<string, string> = {
		author: `<p class="comment-form-author"><label for="author">Name${req ? ' ' + REQUIRED : ''}</label> <input id="author" name="author" type="text" value="${esc_attr(commenter.comment_author)}" size="30" maxlength="245" autocomplete="name"${req ? ' required' : ''} /></p>`,
		email: `<p class="comment-form-email"><label for="email">Email${req ? ' ' + REQUIRED : ''}</label> <input id="email" name="email" type="email" value="${esc_attr(commenter.comment_author_email)}" size="30" maxlength="100" aria-describedby="email-notes" autocomplete="email"${req ? ' required' : ''} /></p>`,
		url: `<p class="comment-form-url"><label for="url">Website</label> <input id="url" name="url" type="url" value="${esc_attr(commenter.comment_author_url)}" size="30" maxlength="200" autocomplete="url" /></p>`,
	};
	if (wp.options.get('show_comments_cookies_opt_in') === '1') {
		fields.cookies = `<p class="comment-form-cookies-consent"><input id="wp-comment-cookies-consent" name="wp-comment-cookies-consent" type="checkbox" value="yes"${commenter.comment_author_email ? ' checked' : ''} /> <label for="wp-comment-cookies-consent">Save my name, email, and website in this browser for the next time I comment.</label></p>`;
	}
	const reply_to = await _get_comment_reply_id(wp, post);
	let title = 'Leave a Reply';
	if (reply_to) { const c = await get_comment(wp, reply_to); title = `Leave a Reply to <a href="#comment-${reply_to}">${c ? await get_comment_author(wp, c) : ''}</a>`; }
	let out = `\t<div id="respond" class="comment-respond">\n\t\t<h3 id="reply-title" class="comment-reply-title">${title}`;
	if (wp.options.get('thread_comments') === '1') {
		const url = esc_url(remove_query_arg(['replytocom', 'unapproved', 'moderation-hash'], wp.url.pathname + wp.url.search)) + '#respond';
		out += ` <small><a rel="nofollow" id="cancel-comment-reply-link" href="${url}"${reply_to ? '' : ' style="display:none;"'}>Cancel reply</a></small>`;
	}
	out += '</h3>';
	if (wp.options.get('comment_registration') === '1' && !wp.user) {
		out += `<p class="must-log-in">You must be <a href="${wp.siteurl}/wp-login.php?redirect_to=${encodeURIComponent(get_permalink(wp, post))}">logged in</a> to post a comment.</p>`;
	} else {
		out += `<form action="${wp.siteurl}/wp-comments-post.php" method="post" id="commentform" class="comment-form">`;
		if (wp.user) {
			// @ports wp-includes/general-template.php wp_logout_url 7.2 (wp_nonce_url escapes & as &amp;)
			const logout = `${wp.siteurl}/wp-login.php?action=logout&amp;redirect_to=${encodeURIComponent(get_permalink(wp, post))}&amp;_wpnonce=${wp_create_nonce(wp, 'log-out')}`;
			out += `<p class="logged-in-as">Logged in as ${identity}. <a href="${wp.siteurl}/wp-admin/profile.php">Edit your profile</a>. <a href="${logout}">Log out?</a> ${REQUIRED_MESSAGE}</p>`;
		}
		else out += `<p class="comment-notes"><span id="email-notes">Your email address will not be published.</span> ${REQUIRED_MESSAGE}</p>`;
		out += `<p class="comment-form-comment"><label for="comment">Comment ${REQUIRED}</label> <textarea id="comment" name="comment" cols="45" rows="8" maxlength="65525" required></textarea></p>`;
		if (!wp.user) for (const f of Object.values(fields)) out += f + '\n';
		const ids = `<input type='hidden' name='comment_post_ID' value='${post.ID}' id='comment_post_ID' />\n<input type='hidden' name='comment_parent' id='comment_parent' value='${reply_to}' />\n`;
		out += `<p class="form-submit wp-block-button"><input name="submit" type="submit" id="submit" class="wp-block-button__link wp-element-button" value="Post Comment" /> ${ids}</p>`;
		// @ports wp-includes/comment-template.php wp_comment_form_unfiltered_html_nonce 7.2 (the comment_form action)
		if (await current_user_can(wp, 'unfiltered_html')) {
			out += `<input type="hidden" id="_wp_unfiltered_html_comment_disabled" name="_wp_unfiltered_html_comment_disabled" value="${wp_create_nonce(wp, `unfiltered-html-comment_${post.ID}`)}" />`;
			out += "<script>\n(function(){if(window===window.parent){document.getElementById('_wp_unfiltered_html_comment_disabled').name='_wp_unfiltered_html_comment';}})();\n//# sourceURL=wp_comment_form_unfiltered_html_nonce\n</script>\n";
		}
		out += '</form>';
	}
	return out + '\t</div><!-- #respond -->\n\t';
}

// @ports wp-includes/link-template.php get_comments_pagenum_link 7.2
export function get_comments_pagenum_link(wp: WP, pagenum: number, max_page = 0): string {
	const post = wp.globals.post;
	let result = post ? get_permalink(wp, post) : '';
	const paged = (wp.options.get('default_comments_page') === 'newest' && pagenum !== max_page) || (wp.options.get('default_comments_page') !== 'newest' && pagenum > 1);
	if (paged) result = result.replace(/\/?$/, '/') + `comment-page-${pagenum}` + ((wp.options.get('permalink_structure') ?? '').endsWith('/') ? '/' : '');
	return result + '#comments';
}

// @ports wp-includes/link-template.php get_next_comments_link 7.2
export function get_next_comments_link(wp: WP, label: string, max_page: number, page: number | null, attr: string): string | null {
	if (!wp.globals.wp_query?.is_singular) return null;
	const p = page ?? (Number(wp.globals.wp_query.query_vars.cpage) || 1);
	if (p + 1 > max_page) return null;
	return `<a href="${esc_url(get_comments_pagenum_link(wp, p + 1, max_page))}" ${attr}>${label.replace(/&([^#])(?![a-z]{1,8};)/gi, '&#038;$1')}</a>`;
}

// @ports wp-includes/link-template.php get_previous_comments_link 7.2
export function get_previous_comments_link(wp: WP, label: string, page: number | null, attr: string): string | null {
	if (!wp.globals.wp_query?.is_singular) return null;
	const p = page ?? Number(wp.globals.wp_query.query_vars.cpage ?? 0);
	if (p <= 1) return null;
	return `<a href="${esc_url(get_comments_pagenum_link(wp, p - 1))}" ${attr}>${label.replace(/&([^#])(?![a-z]{1,8};)/gi, '&#038;$1')}</a>`;
}
