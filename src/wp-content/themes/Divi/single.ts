// ← wp-content/themes/Divi/single.php: a single post (title, meta, featured image, content, comments, the sidebar).
import { esc_attr, esc_html } from '../../../html';
import type { WP } from '../../../wp-settings';
import { generate_postdata, have_posts, the_post } from '../../../wp-includes/class-wp-query';
import { comments_open, get_comments_number } from '../../../wp-includes/comment-template';
import { comments_template } from '../../../wp-includes/class-walker-comment';
import { esc_url } from '../../../wp-includes/formatting';
import { get_post_meta } from '../../../wp-includes/post';
import { get_the_title, post_password_required, the_content, wp_link_pages } from '../../../wp-includes/post-template';
import { apply_filters, do_action } from '../../../wp-includes/plugin';
import { get_footer, get_header, get_sidebar } from '..';
import { et_get_option, get_thumbnail, print_thumbnail, strval } from './epanel/custom_functions';
import { et_divi_post_meta } from './functions';
import { et_divi_get_post_bg_inline_style, et_divi_get_post_text_color, et_get_blockquote_in_content, et_get_first_video, et_get_link_url, et_pb_gallery_images, et_pb_get_audio_player, et_pb_post_format } from './includes/builder/functions';
import { et_pb_is_pagebuilder_used } from './includes/builder/core';
import { post_class } from './post-class';
import { et_core_fix_unclosed_html_tags } from './core/components/data/init';

// @ports wp-content/themes/Divi/single.php 4.27.6 (no Product Tour)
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
				let first_video: string | false = false;
				if (post_format === 'video' && (first_video = await et_get_first_video(wp)) !== false) {
					out += `<div class="et_main_video_container">
											${first_video}
										</div>`;
				} else if (!['gallery', 'link', 'quote'].includes(post_format || '') && (await et_get_option(wp, 'divi_thumbnails', 'on')) === 'on' && thumbnail.thumb !== '') {
					out += await print_thumbnail(wp, thumbnail.thumb, alttext, width, height);
				} else if (post_format === 'gallery') {
					out += await et_pb_gallery_images(wp);
				}
				out += '\n\n\t\t\t\t\t\t\t';
				const text_color_class = await et_divi_get_post_text_color(wp);
				const inline_style = await et_divi_get_post_bg_inline_style(wp);
				switch (post_format) {
					case 'audio': {
						const audio_player = await et_pb_get_audio_player(wp);
						if (audio_player) {
							out += `<div class="et_audio_content${esc_attr(text_color_class)}"${inline_style}>
													${audio_player}
												</div>`;
						}
						break;
					}
					case 'quote':
						out += `<div class="et_quote_content${esc_attr(text_color_class)}"${inline_style}>
												${strval(await et_get_blockquote_in_content(wp))}
											</div>`;
						break;
					case 'link':
						out += `<div class="et_link_content${esc_attr(text_color_class)}"${inline_style}>
												<a href="${esc_url(await et_get_link_url(wp))}" class="et_link_main_url">${esc_html(await et_get_link_url(wp))}</a>
											</div>`;
						break;
				}
			}
			out += '\t\t\t\t\t</div>\n\t\t\t\t';
		}
		out += '\n\t\t\t\t\t<div class="entry-content">\n\t\t\t\t\t';
		out += await do_action(wp, 'et_before_content');
		const elements = await generate_postdata(wp, wp.globals.wp_query!, post); // the_post()'s setup_postdata()
		out += await the_content(wp, post, elements);
		out += await wp_link_pages(wp, post, elements, { before: `<div class="page-links">${esc_html('Pages:')}`, after: '</div>' });
		out += '\t\t\t\t\t</div>\n\t\t\t\t\t<div class="et_post_meta_wrapper">\n\t\t\t\t\t';
		if ((await et_get_option(wp, 'divi_468_enable')) === 'on') {
			out += '<div class="et-single-post-ad">';
			if ((await et_get_option(wp, 'divi_468_adsense')) !== '') out += et_core_fix_unclosed_html_tags(strval(await et_get_option(wp, 'divi_468_adsense'))); // et_core_intentionally_unescaped
			else out += `\t\t\t\t\t\t\t<a href="${esc_url(strval(await et_get_option(wp, 'divi_468_url')))}"><img src="${esc_attr(strval(await et_get_option(wp, 'divi_468_image')))}" alt="468" class="foursixeight" /></a>\n\t\t\t\t`;
			out += '</div>';
		}
		out += await do_action(wp, 'et_after_post');
		if ((comments_open(wp, post) || get_comments_number(post)) && (await et_get_option(wp, 'divi_show_postcomments', 'on')) === 'on') out += await comments_template(wp, post);
		out += '\t\t\t\t\t</div>\n\t\t\t\t</article>\n\n\t\t\t';
	}
	out += `\t\t\t</div>\n\n\t\t\t${await get_sidebar(wp)}\t\t</div>\n\t</div>\n\t`;
	out += '</div>\n\n';
	out += await get_footer(wp);
	return out;
}
