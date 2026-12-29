// ← wp-content/themes/Divi/single.php: a single post (title, meta, featured image, content, comments, the sidebar).
import { esc_attr, esc_html } from '../../../html';
import type { WP } from '../../../wp-settings';
import { have_posts, the_post } from '../../../wp-includes/class-wp-query';
import { comments_open, get_comments_number } from '../../../wp-includes/comment-template';
import { comments_template } from '../../../wp-includes/class-walker-comment';
import { esc_url } from '../../../wp-includes/formatting';
import { get_post_meta } from '../../../wp-includes/post';
import { get_the_title, post_password_required, the_content, wp_link_pages } from '../../../wp-includes/post-template';
import { apply_filters, do_action } from '../../../wp-includes/plugin';
import { get_footer, get_header, get_sidebar } from '..';
import { et_get_option, get_thumbnail, print_thumbnail, strval } from './epanel/custom_functions';
import { et_divi_post_meta } from './functions';
import { et_pb_post_format } from './includes/builder/functions';
import { et_pb_is_pagebuilder_used } from './includes/builder/core';
import { post_class } from './post-class';

// @ports wp-content/themes/Divi/single.php 4.27.6 (no Product Tour; the video, gallery, audio, quote and link formats
// come later)
export async function single_php(wp: WP): Promise<string> {
	let out = await get_header(wp);
	const post_id = wp.globals.post?.ID ?? 0;
	const show_default_title = strval(await get_post_meta(wp, post_id, '_et_pb_show_title'));
	const is_page_builder_used = await et_pb_is_pagebuilder_used(wp, post_id);
	out += '\n<div id="main-content">\n\t';
	out += '\t<div class="container">\n\t\t<div id="content-area" class="clearfix">\n\t\t\t<div id="left-area">\n\t\t\t';
	while (have_posts(wp)) {
		const post = the_post(wp);
		out += '\t\t\t\t';
		out += await do_action(wp, 'et_before_post');
		out += `\t\t\t\t<article id="post-${post.ID}" ${await post_class(wp, 'et_pb_post')}>\n\t\t\t\t\t`;
		if ((show_default_title !== 'off' && is_page_builder_used) || !is_page_builder_used) {
			out += `\t\t\t\t\t\t<div class="et_post_meta_wrapper">\n\t\t\t\t\t\t\t<h1 class="entry-title">${get_the_title(post)}</h1>\n\n\t\t\t\t\t\t`;
			if (!post_password_required(wp, post)) {
				out += await et_divi_post_meta(wp);
				const width = Math.trunc(Number(await apply_filters(wp, 'et_pb_index_blog_image_width', 1080))) || 0;
				const height = Math.trunc(Number(await apply_filters(wp, 'et_pb_index_blog_image_height', 675))) || 0;
				const alttext = strval(await get_post_meta(wp, Number(await get_post_meta(wp, post.ID, '_thumbnail_id')) || 0, '_wp_attachment_image_alt'));
			const thumbnail = await get_thumbnail(wp, 'Blogimage');
				const post_format = await et_pb_post_format(wp);
				if (post_format && ['video', 'gallery', 'audio', 'quote', 'link'].includes(post_format)) throw new Error(`Divi's ${post_format} post format is not ported yet.`);
				if ((await et_get_option(wp, 'divi_thumbnails', 'on')) === 'on' && thumbnail.thumb !== '') out += await print_thumbnail(wp, thumbnail.thumb, alttext, width, height);
			}
			out += '\t\t\t\t\t</div>\n\t\t\t\t';
		}
		out += '\n\t\t\t\t\t<div class="entry-content">\n\t\t\t\t\t';
		out += await do_action(wp, 'et_before_content');
		out += await the_content(wp, post);
		out += await wp_link_pages(wp, post, { before: `<div class="page-links">${esc_html('Pages:')}`, after: '</div>' });
		out += '\t\t\t\t\t</div>\n\t\t\t\t\t<div class="et_post_meta_wrapper">\n\t\t\t\t\t';
		if ((await et_get_option(wp, 'divi_468_enable')) === 'on') {
			out += '<div class="et-single-post-ad">';
			if ((await et_get_option(wp, 'divi_468_adsense')) !== '') throw new Error("Divi's single post AdSense code is not ported yet.");
			out += `\t\t\t\t\t\t\t<a href="${esc_url(strval(await et_get_option(wp, 'divi_468_url')))}"><img src="${esc_attr(strval(await et_get_option(wp, 'divi_468_image')))}" alt="468" class="foursixeight" /></a>\n\t\t\t\t`;
			out += '</div>';
		}
		out += await do_action(wp, 'et_after_post');
		if ((comments_open(wp, post) || (await get_comments_number(wp, post))) && (await et_get_option(wp, 'divi_show_postcomments', 'on')) === 'on') out += await comments_template(wp, post);
		out += '\t\t\t\t\t</div>\n\t\t\t\t</article>\n\n\t\t\t';
	}
	out += `\t\t\t</div>\n\n\t\t\t${await get_sidebar(wp)}\t\t</div>\n\t</div>\n\t`;
	out += '</div>\n\n';
	out += await get_footer(wp);
	return out;
}
