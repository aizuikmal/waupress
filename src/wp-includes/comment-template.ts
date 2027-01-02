// ← wp-includes/comment-template.php, comment.php
import type { WP } from '../wp-settings';
import type { Post } from './class-wp-query';
import { get_permalink } from './link-template';
import { esc_attr } from '../html';
import { apply_filters } from './plugin';
import { get_comment, type Comment } from './comment';
import { esc_url, wptexturize } from './formatting';
import { add_query_arg, mysql2date, remove_query_arg } from './functions';
import { COOKIEHASH, wp_create_nonce, wp_hash } from './pluggable';
import { can_post, current_user_can } from './capabilities';
import { current_theme_supports } from './theme';
import { wp_is_block_theme } from '../wp-content/themes';
import { get_post } from './post';
import { post_password_required, wp_trim_words, wpautop } from './post-template';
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
export const get_comments_number = async (wp: WP, post: Post): Promise<number> => Number(await apply_filters(wp, 'get_comments_number', Number(post.comment_count) || 0, post.ID)) || 0;

// @ports wp-includes/comment-template.php get_comments_link 7.2
export const get_comments_link = async (wp: WP, post: Post) => get_permalink(wp, post) + ((await get_comments_number(wp, post)) ? '#comments' : '#respond');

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

// @ports wp-includes/comment-template.php get_comment_excerpt 7.2 (no comment_excerpt_length or get_comment_excerpt filters)
// @ports wp-includes/comment-template.php comment_excerpt 7.2 (what it prints: the comment_excerpt filter's convert_chars)
export async function comment_excerpt(wp: WP, c: Comment): Promise<string> {
	const post = await get_post(wp, c.comment_post_ID);
	// strip_tags( str_replace( array( "\n", "\r" ), ' ', … ) )
	const comment_text = !post || !post_password_required(wp, post) ? c.comment_content.replace(/[\n\r]/g, ' ').replace(/<[^>]*>/g, '') : 'Password protected';
	const comment_excerpt = wp_trim_words(comment_text, 20, '&hellip;');
	return comment_excerpt.replace(/&([^#])(?![a-z1-4]{1,8};)/gi, '&#038;$1'); // convert_chars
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
	return apply_filters(wp, 'comment_class', classes.map(esc_attr), '', c.comment_ID, c, post);
}

// @ports wp-includes/comment-template.php get_comment_reply_link 7.2
export async function get_comment_reply_link(wp: WP, args: { depth: number; max_depth?: number; reply_text?: string }, c: Comment): Promise<string | null | false> {
	const max_depth = args.max_depth ?? 0;
	if (args.depth === 0 || max_depth <= args.depth) return null;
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
	return `<a rel="nofollow" class="comment-reply-link" href="${href}" ${data_string} aria-label="${esc_attr(`Reply to ${author}`)}">${args.reply_text ?? 'Reply'}</a>`;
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

export type CommentFormArgs = {
	label_submit?: string; title_reply?: string; title_reply_to?: string; class_submit?: string; submit_field?: string; class_container?: string;
	title_reply_before?: string; title_reply_after?: string; comment_notes_after?: string; id_submit?: string; name_submit?: string; submit_button?: string;
};

// @ports wp-includes/comment-template.php comment_form 7.2 (the fields WordPress makes; html5 when the theme supports it,
// as block themes do; the arguments themes pass for titles, the notes after the comment field and the submit button, and the
// comment_form_submit_button filter)
export async function comment_form(wp: WP, post: Post, args: CommentFormArgs = {}): Promise<string> {
	if (!comments_open(wp, post)) return '';
	const commenter = wp_get_current_commenter(wp);
	const req = wp.options.get('require_name_email') === '1';
	const identity = wp.user?.display_name ?? '';
	const html5 = wp_is_block_theme(wp) || current_theme_supports(wp, 'html5');
	const required = html5 ? ' required' : ' required="required"';
	const checked = html5 ? ' checked' : ' checked="checked"';
	const fields: Record<string, string> = {
		author: `<p class="comment-form-author"><label for="author">Name${req ? ' ' + REQUIRED : ''}</label> <input id="author" name="author" type="text" value="${esc_attr(commenter.comment_author)}" size="30" maxlength="245" autocomplete="name"${req ? required : ''} /></p>`,
		email: `<p class="comment-form-email"><label for="email">Email${req ? ' ' + REQUIRED : ''}</label> <input id="email" name="email" ${html5 ? 'type="email"' : 'type="text"'} value="${esc_attr(commenter.comment_author_email)}" size="30" maxlength="100" aria-describedby="email-notes" autocomplete="email"${req ? required : ''} /></p>`,
		url: `<p class="comment-form-url"><label for="url">Website</label> <input id="url" name="url" ${html5 ? 'type="url"' : 'type="text"'} value="${esc_attr(commenter.comment_author_url)}" size="30" maxlength="200" autocomplete="url" /></p>`,
	};
	if (wp.options.get('show_comments_cookies_opt_in') === '1') {
		fields.cookies = `<p class="comment-form-cookies-consent"><input id="wp-comment-cookies-consent" name="wp-comment-cookies-consent" type="checkbox" value="yes"${commenter.comment_author_email ? checked : ''} /> <label for="wp-comment-cookies-consent">Save my name, email, and website in this browser for the next time I comment.</label></p>`;
	}
	const a = {
		label_submit: 'Post Comment', title_reply: 'Leave a Reply', title_reply_to: 'Leave a Reply to %s', class_submit: 'submit', submit_field: '<p class="form-submit">%1$s %2$s</p>', class_container: 'comment-respond',
		title_reply_before: '<h3 id="reply-title" class="comment-reply-title">', title_reply_after: '</h3>', comment_notes_after: '', id_submit: 'submit', name_submit: 'submit',
		submit_button: '<input name="%1$s" type="submit" id="%2$s" class="%3$s" value="%4$s" />', ...args,
	};
	// comment_form_title()
	const reply_to = await _get_comment_reply_id(wp, post);
	let title = a.title_reply;
	if (reply_to) { const c = await get_comment(wp, reply_to); title = a.title_reply_to.replace('%s', `<a href="#comment-${reply_to}">${c ? await get_comment_author(wp, c) : ''}</a>`); }
	let out = `\t<div id="respond" class="${esc_attr(a.class_container)}">\n\t\t${a.title_reply_before}${title}`;
	if (wp.options.get('thread_comments') === '1') {
		const url = esc_url(remove_query_arg(['replytocom', 'unapproved', 'moderation-hash'], wp.url.pathname + wp.url.search)) + '#respond';
		out += ` <small><a rel="nofollow" id="cancel-comment-reply-link" href="${url}"${reply_to ? '' : ' style="display:none;"'}>Cancel reply</a></small>`;
	}
	out += a.title_reply_after;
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
		out += `<p class="comment-form-comment"><label for="comment">Comment ${REQUIRED}</label> <textarea id="comment" name="comment" cols="45" rows="8" maxlength="65525"${required}></textarea></p>${a.comment_notes_after}`;
		if (!wp.user) for (const f of Object.values(fields)) out += f + '\n';
		// get_comment_id_fields()
		const ids = `<input type='hidden' name='comment_post_ID' value='${post.ID}' id='comment_post_ID' />\n<input type='hidden' name='comment_parent' id='comment_parent' value='${reply_to}' />\n`;
		const button = await apply_filters(wp, 'comment_form_submit_button', a.submit_button.replace(/%([1-4])\$s/g, (_m, n: string) => esc_attr([a.name_submit, a.id_submit, a.class_submit, a.label_submit][Number(n) - 1])), a);
		out += a.submit_field.replace('%1$s', button).replace('%2$s', ids);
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

// @ports wp-includes/comment-template.php get_comment_time 7.2 (local time, the site's time format)
export const get_comment_time = (wp: WP, c: Comment, format = '') => mysql2date(format || (wp.options.get('time_format') ?? 'g:i a'), c.comment_date);

// @ports wp-includes/comment-template.php get_comments_number_text 7.2
// @ports wp-includes/comment-template.php comments_number 7.2 (what it prints)
export async function comments_number(wp: WP, post: Post, zero: string | false = false, one: string | false = false, more: string | false = false): Promise<string> {
	const n = await get_comments_number(wp, post);
	if (n > 1) return more === false ? `${n.toLocaleString('en-US')} Comments` : more.replace('%', n.toLocaleString('en-US'));
	if (n === 0) return zero === false ? 'No Comments' : zero;
	return one === false ? '1 Comment' : one;
}

// @ports wp-includes/comment-template.php get_comment_author_link 7.2 (links off the site are external and nofollow)
export async function get_comment_author_link(wp: WP, c: Comment): Promise<string> {
	const url = get_comment_author_url(c), author = await get_comment_author(wp, c);
	if (!url || url === 'http://') return author;
	const home = new URL(wp.options.get('home') ?? wp.siteurl).host;
	let internal = false;
	try { internal = new URL(url.replaceAll('&#038;', '&')).host === home; } catch { /* not a URL: external */ }
	return `<a href="${url}" class="url" rel="${internal ? 'ugc' : 'ugc external nofollow'}">${author}</a>`;
}

// @ports wp-includes/link-template.php edit_comment_link 7.2 (what it prints, for users who can edit the comment's post)
export async function edit_comment_link(wp: WP, c: Comment, text: string, before = '', after = ''): Promise<string> {
	const post = await get_post(wp, c.comment_post_ID);
	if (!post || !(await can_post(wp, post, 'edit'))) return '';
	return `${before}<a class="comment-edit-link" href="${esc_url(get_edit_comment_link(wp, c.comment_ID))}">${text}</a>${after}`;
}
