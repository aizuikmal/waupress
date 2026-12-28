// ← wp-content/themes/Divi/index.php: the blog loop (the posts page, archives, search).
import { esc_url } from '../../../wp-includes/formatting';
import type { WP } from '../../../wp-settings';
import { generate_postdata, have_posts, the_post } from '../../../wp-includes/class-wp-query';
import { get_the_title, the_content } from '../../../wp-includes/post-template';
import { get_permalink } from '../../../wp-includes/link-template';
import { get_post_meta } from '../../../wp-includes/post';
import { apply_filters } from '../../../wp-includes/plugin';
import { get_footer, get_header, get_sidebar, get_template_part } from '..';
import { et_get_option, get_thumbnail, print_thumbnail, strval, truncate_post } from './epanel/custom_functions';
import { et_divi_post_meta } from './functions';
import { et_divi_post_format_content, et_get_first_video, et_pb_gallery_images, et_pb_post_format } from './includes/builder/functions';
import { post_class } from './post-class';

// @ports wp-content/themes/Divi/index.php 4.27.6 (no WP-PageNavi)
export async function index_php(wp: WP): Promise<string> {
	let out = await get_header(wp);
	out += '\n<div id="main-content">\n\t<div class="container">\n\t\t<div id="content-area" class="clearfix">\n\t\t\t<div id="left-area">\n\t\t';
	if (have_posts(wp)) {
		while (have_posts(wp)) {
			const post = the_post(wp);
			const post_format = await et_pb_post_format(wp);
			out += `\n\t\t\t\t\t<article id="post-${post.ID}" ${await post_class(wp, 'et_pb_post')}>\n\n\t\t\t\t`;
			const width = Math.trunc(Number(await apply_filters(wp, 'et_pb_index_blog_image_width', 1080))) || 0;
			const height = Math.trunc(Number(await apply_filters(wp, 'et_pb_index_blog_image_height', 675))) || 0;
			const titletext = get_the_title(post);
			const thumbnail = await get_thumbnail(wp, 'Blogimage');
			out += await et_divi_post_format_content(wp);
			const format = post_format || '';
			const link = esc_url(get_permalink(wp, post)); // the_permalink()
			if (!['link', 'audio', 'quote'].includes(format)) {
				let first_video: string | false = false;
				if (format === 'video' && (first_video = await et_get_first_video(wp)) !== false) {
					out += `<div class="et_main_video_container">
									${first_video}
								</div>`;
				} else if (format !== 'gallery' && (await et_get_option(wp, 'divi_thumbnails_index', 'on')) === 'on' && thumbnail.thumb !== '') {
					out += `\t\t\t\t\t\t\t<a class="entry-featured-image-url" href="${link}">\n\t\t\t\t\t\t\t\t${await print_thumbnail(wp, thumbnail.thumb, titletext, width, height)}\t\t\t\t\t\t\t</a>\n\t\t\t\t\t`;
				} else if (format === 'gallery') {
					out += await et_pb_gallery_images(wp);
				}
			}
			out += '\n\t\t\t\t';
			if (!['link', 'audio', 'quote'].includes(format)) {
				out += '\t\t\t\t\t';
				if (!['link', 'audio'].includes(format)) out += `\t\t\t\t\t\t<h2 class="entry-title"><a href="${link}">${titletext}</a></h2>\n\t\t\t\t\t`;
				out += '\n\t\t\t\t\t';
				out += await et_divi_post_meta(wp);
				const search_builder = !!wp.globals.wp_query?.is_search && strval(await get_post_meta(wp, post.ID, '_et_pb_use_builder')) === 'on';
				if ((await et_get_option(wp, 'divi_blog_style', 'false')) !== 'on' || search_builder) out += await truncate_post(wp, 270);
				else out += await the_content(wp, post, await generate_postdata(wp, wp.globals.wp_query!, post)); // (the_post()'s setup_postdata())
				out += '\t\t\t\t';
			}
			out += '\n\t\t\t\t\t</article>\n\t\t\t';
		}
		out += await get_template_part(wp, 'includes/navigation', 'index'); // no WP-PageNavi
	} else out += await get_template_part(wp, 'includes/no-results', 'index');
	out += '\t\t\t</div>\n\n\t\t\t';
	out += await get_sidebar(wp);
	out += '\t\t</div>\n\t</div>\n</div>\n\n';
	out += await get_footer(wp);
	return out;
}
