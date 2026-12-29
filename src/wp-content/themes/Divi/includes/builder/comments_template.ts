// ← wp-content/themes/Divi/includes/builder/comments_template.php: the comments section the builder's Comments module prints
// (its 'comments_template' filter): the count heading at the module's level, the comments, Divi's comment form (its title
// at the module's form title level, the module's submit button).
import type { WP } from '../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../html';
import { comment_form, comments_number, get_next_comments_link, get_previous_comments_link } from '../../../../../wp-includes/comment-template';
import { get_comment_pages_count, have_comments, separate_comments, wp_list_comments } from '../../../../../wp-includes/class-walker-comment';
import { post_password_required } from '../../../../../wp-includes/post-template';
import { et_get_safe_localization } from '../../core/functions';
import { et_custom_comments_display } from '../../comments';
import { et_pb_process_header_level } from './functions';
import { et_comment_count } from '../../epanel/custom_functions';

// @ports wp-content/themes/Divi/includes/builder/comments_template.php 4.27.6 (no trackbacks or pingbacks are listed here: they are
// never received)
// The globals $et_comments_header_level and $et_comments_form_title_level are the module's.
export async function builder_comments_template(wp: WP, header_level: string, form_title_level: string): Promise<string> {
	const post = wp.globals.post!;
	if (post_password_required(wp, post)) return `\n<p class="nocomments container">${esc_html('This post is password protected. Enter the password to view comments.')}</p>\n\t`;
	const header = header_level !== '' ? et_pb_process_header_level(header_level, 'h1') : 'h1';
	const state = wp.globals.comments!;
	const by_type = Object.keys(state.by_type).length ? state.by_type : separate_comments(state.list);
	const paged = get_comment_pages_count(wp) > 1 && wp.options.get('page_comments') === '1';
	const navigation = (where: string) => `\t\t\t<div class="comment_navigation_${where} clearfix">\n`
		+ `\t\t\t\t<div class="nav-previous">${get_previous_comments_link(wp, et_get_safe_localization('<span class="meta-nav">&larr;</span> Older Comments'), null, '') ?? ''}</div>\n`
		+ `\t\t\t\t<div class="nav-next">${get_next_comments_link(wp, et_get_safe_localization('Newer Comments <span class="meta-nav">&rarr;</span>'), state.max_pages, null, '') ?? ''}</div>\n\t\t\t</div>\n\t\t`;
	// (comments_number() counts with Divi's filter on get_comments_number: et_comment_count)
	let out = `\n\n<section id="comment-wrap">\n\t<${header} id="comments" class="page_title">${comments_number({ ...post, comment_count: await et_comment_count(wp, post) }, esc_html('0 Comments'), esc_html('1 Comment'), `% ${esc_html('Comments')}`)}</${header}>\n\t`;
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
	} else {
		// (the same blank lines whether the comments are open or closed)
		out += '\t   <div id="comment-section" class="nocomments">\n\t\t  \n\t\t  \t   </div>\n\t';
	}
	out += '\t';
	if (post.comment_status === 'open') {
		// Comment submit content title level.
		const et_comments_form_title_level_processed = form_title_level !== '' ? et_pb_process_header_level(form_title_level, 'h3') : 'h3';
		const et_comments_form_title_level_escaped = et_comments_form_title_level_processed;
		out += '\t\t';
		out += await comment_form(wp, post, {
			label_submit: esc_attr('Submit Comment'),
			title_reply: `<span>${esc_attr('Submit a Comment')}</span>`,
			title_reply_to: esc_attr('Leave a Reply to %s'),
			title_reply_before: `<${et_comments_form_title_level_escaped} id="reply-title" class="comment-reply-title">`,
			title_reply_after: `</${et_comments_form_title_level_escaped}>`,
			class_submit: 'submit et_pb_button',
			comment_notes_after: '',
			id_submit: 'et_pb_submit',
		});
		out += '\t';
	} else out += '\n\t';
	out += '</section>\n';
	return out;
}
