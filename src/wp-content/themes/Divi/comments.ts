// ← wp-content/themes/Divi/comments.php, and the comment callback it lists comments with (et_custom_comments_display,
// includes/builder/functions.php).
import { esc_attr, esc_html } from '../../../html';
import type { WP } from '../../../wp-settings';
import type { Comment } from '../../../wp-includes/comment';
import {
	comment_form, comments_number, edit_comment_link, get_comment_author, get_comment_author_link, get_comment_class, get_comment_date,
	get_comment_reply_link, get_comment_text, get_comment_time, get_next_comments_link, get_previous_comments_link,
} from '../../../wp-includes/comment-template';
import { get_avatar } from '../../../wp-includes/admin-bar';
import { get_comment_pages_count, have_comments, separate_comments, wp_list_comments, type ListCommentsArgs } from '../../../wp-includes/class-walker-comment';
import { get_option } from '../../../wp-includes/option';
import { get_post } from '../../../wp-includes/post';
import { post_password_required } from '../../../wp-includes/post-template';
import { et_comment_count, strval } from './epanel/custom_functions';

// @ports wp-content/themes/Divi/includes/builder/functions.php et_custom_comments_display 4.27.6
export async function et_custom_comments_display(wp: WP, comment: Comment, args: ListCommentsArgs, depth: number): Promise<string> {
	const default_avatar = strval(await get_option(wp, 'avatar_default', '')) || 'mystery';
	const post = await get_post(wp, comment.comment_post_ID);
	const author = await get_comment_author(wp, comment);
	let out = `\t<li class="${esc_attr((await get_comment_class(wp, comment, post)).join(' '))}" id="li-comment-${comment.comment_ID}">\n\t\t<article id="comment-${comment.comment_ID}" class="comment-body clearfix">\n\t\t\t<div class="comment_avatar">\n\t\t\t\t\t`;
	out += await get_avatar(wp, comment.comment_author_email, 80, '', esc_attr(author), '', { default: esc_attr(default_avatar), name: author });
	out += '\t\t\t</div>\n\n\t\t\t<div class="comment_postinfo">\n\t\t\t\t\t';
	out += `<span class="fn">${await get_comment_author_link(wp, comment)}</span>`;
	out += '\t\t\t\t<span class="comment_date">\n\t\t\t\t\t';
	out += `on ${esc_html(get_comment_date(wp, '', comment))} at ${esc_html(get_comment_time(wp, comment))}`;
	out += '\t\t\t\t</span>\n\t\t\t\t\t';
	out += await edit_comment_link(wp, comment, esc_html('(Edit)'), ' ');
	out += '\t\t\t\t';
	const reply_link = await get_comment_reply_link(wp, { ...args, reply_text: esc_html('Reply'), depth, max_depth: args.max_depth }, comment);
	out += '\t\t\t</div>\n\n\t\t\t<div class="comment_area">\n\t\t\t\t';
	if (comment.comment_approved === '0') out += `\t\t\t\t\t<em class="moderation">${esc_html('Your comment is awaiting moderation.')}</em>\n\t\t\t\t\t<br />\n\t\t\t\t`;
	out += '\n\t\t\t\t<div class="comment-content clearfix">\n\t\t\t\t';
	out += get_comment_text(comment);
	if (reply_link) out += `<span class="reply-container">${reply_link}</span>`;
	out += '\t\t\t\t</div>\n\t\t\t</div>\n\t\t</article>\n\t\t';
	return out;
}

// @ports wp-content/themes/Divi/comments.php 4.27.6 (no trackbacks or pingbacks are listed here: they are never received)
export async function comments_php(wp: WP): Promise<string> {
	const post = wp.globals.post!;
	if (post_password_required(wp, post)) return `\n<p class="nocomments container">${esc_html('This post is password protected. Enter the password to view comments.')}</p>\n`;
	const state = wp.globals.comments!;
	const by_type = Object.keys(state.by_type).length ? state.by_type : separate_comments(state.list);
	const paged = get_comment_pages_count(wp) > 1 && wp.options.get('page_comments') === '1';
	const navigation = (where: string) => `\t\t\t<div class="comment_navigation_${where} clearfix">\n\t\t\t\t<div class="nav-previous">${get_previous_comments_link(wp, '<span class="meta-nav">&larr;</span> Older Comments', null, '') ?? ''}</div>\n\t\t\t\t<div class="nav-next">${get_next_comments_link(wp, 'Newer Comments <span class="meta-nav">&rarr;</span>', state.max_pages, null, '') ?? ''}</div>\n\t\t\t</div>\n\t\t`;
	let out = '\n\n<section id="comment-wrap">\n';
	// (comments_number() counts with Divi's filter on get_comments_number: et_comment_count)
	if (have_comments(wp) && by_type.comment?.length) out += `\t<h1 id="comments" class="page_title">${comments_number({ ...post, comment_count: await et_comment_count(wp, post) }, esc_html('0 Comments'), esc_html('1 Comment'), `% ${esc_html('Comments')}`)}</h1>\n`;
	out += '\t';
	if (have_comments(wp)) {
		out += '\t\t';
		if (paged) out += navigation('top');
		out += '\n\t\t';
		if (by_type.comment?.length) out += `\t\t\t<ol class="commentlist clearfix">\n\t\t\t\t${await wp_list_comments(wp, { type: 'comment', callback: et_custom_comments_display })}\t\t\t</ol>\n\t\t`;
		out += '\n\t\t';
		if (paged) out += navigation('bottom');
		out += '\n\t\t';
		if (by_type.pings?.length) throw new Error("Divi's trackback and pingback list (et_list_pings) is not ported yet.");
		out += '\t';
	} else out += '\t   <div id="comment-section" class="nocomments">\n\t\t  \n\t\t  \t   </div>\n\t';
	out += '\t';
	if (post.comment_status === 'open') {
		out += '\t\t';
		out += await comment_form(wp, post, { label_submit: esc_attr('Submit Comment'), title_reply: `<span>${esc_attr('Submit a Comment')}</span>`, title_reply_to: esc_attr('Leave a Reply to %s'), class_submit: 'submit et_pb_button' });
		out += '\t';
	} else out += '\n\t';
	out += '</section>';
	return out;
}
