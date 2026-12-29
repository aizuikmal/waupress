// ← wp-content/themes/Divi/page-template-blank.php: the Blank Page template (a page without the header and footer: header.php
// and footer.php check the template), as page.php without its title's entry-title class.
import { esc_html } from '../../../html';
import type { WP } from '../../../wp-settings';
import { have_posts, the_post } from '../../../wp-includes/class-wp-query';
import { comments_open } from '../../../wp-includes/comment-template';
import { get_the_title, the_content, wp_link_pages } from '../../../wp-includes/post-template';
import { apply_filters } from '../../../wp-includes/plugin';
import { get_footer, get_header, get_sidebar } from '..';
import { comments_template } from '../../../wp-includes/class-walker-comment';
import { et_get_option, get_thumbnail, print_thumbnail } from './epanel/custom_functions';
import { et_pb_is_pagebuilder_used } from './includes/builder/core';
import { post_class } from './post-class';

// @ports wp-content/themes/Divi/page-template-blank.php 4.27.6
export async function page_template_blank_php(wp: WP): Promise<string> {
	let out = await get_header(wp);
	const post_id = wp.globals.post?.ID ?? 0;
	const is_page_builder_used = await et_pb_is_pagebuilder_used(wp, post_id);
	const container_tag = wp.globals.post?.post_type === 'product' ? 'div' : 'article';
	out += '\n    <div id="main-content">\n\n';
	if (!is_page_builder_used) out += '\n\t<div class="container">\n\t\t<div id="content-area" class="clearfix">\n\t\t\t<div id="left-area">\n\n';
	out += '\n\t\t\t';
	while (have_posts(wp)) {
		const post = the_post(wp);
		out += `\n\t\t\t\t<${container_tag} id="post-${post.ID}" ${await post_class(wp, '')}>\n\n\t\t\t\t`;
		if (!is_page_builder_used) {
			out += `\n\t\t\t\t\t<h1 class="main_title">${get_the_title(post)}</h1>\n\t\t\t\t`;
			const width = Math.trunc(Number(await apply_filters(wp, 'et_pb_index_blog_image_width', 1080))) || 0;
			const height = Math.trunc(Number(await apply_filters(wp, 'et_pb_index_blog_image_height', 675))) || 0;
			const titletext = get_the_title(post);
			const thumbnail = await get_thumbnail(wp, 'Blogimage');
			// print_thumbnail's alt is the title here (page.php passes the image's alt text)
			if ((await et_get_option(wp, 'divi_page_thumbnails', 'false')) === 'on' && thumbnail.thumb !== '') {
				out += await print_thumbnail(wp, thumbnail.thumb, titletext, width, height);
			}
			out += '\n\t\t\t\t';
		}
		out += '\n\t\t\t\t\t<div class="entry-content">\n\t\t\t\t\t';
		out += await the_content(wp, post);
		if (!is_page_builder_used) out += await wp_link_pages(wp, post, { before: `<div class="page-links">${esc_html('Pages:')}`, after: '</div>' });
		out += '\t\t\t\t\t</div>\n\n\t\t\t\t';
		if (!is_page_builder_used && comments_open(wp, post) && (await et_get_option(wp, 'divi_show_pagescomments', 'false')) === 'on') out += await comments_template(wp, post);
		out += `\n\t\t\t\t</${container_tag}>\n\n\t\t\t`;
	}
	out += '\n';
	if (!is_page_builder_used) out += `\n\t\t\t</div>\n\n\t\t\t${await get_sidebar(wp)}\t\t</div>\n\t</div>\n\n`;
	out += '\n</div>\n\n';
	out += await get_footer(wp);
	return out;
}
