// ← wp-content/themes/Divi/single-project.php: a single project (title, project categories, featured image, content, the
// Skills / Posted on box, the previous and next project, comments, the sidebar).
import { esc_html } from '../../../html';
import type { WP } from '../../../wp-settings';
import { have_posts, the_post } from '../../../wp-includes/class-wp-query';
import { comments_open } from '../../../wp-includes/comment-template';
import { comments_template } from '../../../wp-includes/class-walker-comment';
import { get_the_date } from '../../../wp-includes/general-template';
import { get_adjacent_post_link } from '../../../wp-includes/link-template';
import { get_post_meta } from '../../../wp-includes/post';
import { get_the_title, the_content, wp_link_pages } from '../../../wp-includes/post-template';
import { apply_filters } from '../../../wp-includes/plugin';
import { get_the_term_list } from '../../../wp-includes/taxonomy';
import { get_footer, get_header, get_sidebar } from '..';
import { et_get_option, get_thumbnail, print_thumbnail, strval } from './epanel/custom_functions';
import { et_get_safe_localization } from './core/functions';
import { et_pb_is_pagebuilder_used } from './includes/builder/core';
import { post_class } from './post-class';

// @ports wp-content/themes/Divi/functions.php et_pb_portfolio_meta_box 4.27.6
async function et_pb_portfolio_meta_box(wp: WP): Promise<string> {
	const post = wp.globals.post!;
	return ` \n\t<div class="et_project_meta">\n\t\t<strong class="et_project_meta_title">Skills</strong>\n\t\t<p>${await get_the_term_list(wp, post.ID, 'project_tag', '', ', ')}</p>\n\n`
		+ `\t\t<strong class="et_project_meta_title">Posted on</strong>\n\t\t<p>${get_the_date(wp, '', post)}</p>\n\t</div>\n`;
}

// @ports wp-content/themes/Divi/single-project.php 4.27.6
export async function single_project_php(wp: WP): Promise<string> {
	let out = await get_header(wp);
	const post_id = wp.globals.post?.ID ?? 0;
	const is_page_builder_used = await et_pb_is_pagebuilder_used(wp, post_id);
	const show_navigation = strval(await get_post_meta(wp, post_id, '_et_pb_project_nav'));
	out += '\n<div id="main-content">\n\n';
	if (!is_page_builder_used) out += '\n\t<div class="container">\n\t\t<div id="content-area" class="clearfix">\n\t\t\t<div id="left-area">\n\n';
	out += '\n\t\t\t';
	let page_layout = '';
	while (have_posts(wp)) {
		const post = the_post(wp);
		out += `\n\t\t\t\t<article id="post-${post.ID}" ${await post_class(wp, '')}>\n\n\t\t\t\t`;
		if (!is_page_builder_used) {
			out += `\n\t\t\t\t\t<div class="et_main_title">\n\t\t\t\t\t\t<h1 class="entry-title">${get_the_title(post)}</h1>\n`
				+ `\t\t\t\t\t\t<span class="et_project_categories">${await get_the_term_list(wp, post.ID, 'project_category', '', ', ')}</span>\n\t\t\t\t\t</div>\n\n\t\t\t\t`;
			const width = Math.trunc(Number(await apply_filters(wp, 'et_pb_portfolio_single_image_width', 1080))) || 0;
			const height = Math.trunc(Number(await apply_filters(wp, 'et_pb_portfolio_single_image_height', 9999))) || 0;
			const alttext = strval(await get_post_meta(wp, Number(await get_post_meta(wp, post.ID, '_thumbnail_id')) || 0, '_wp_attachment_image_alt'));
			const thumbnail = await get_thumbnail(wp, 'Projectimage');
			page_layout = strval(await get_post_meta(wp, post.ID, '_et_pb_page_layout'));
			if (thumbnail.thumb !== '') out += await print_thumbnail(wp, thumbnail.thumb, alttext, width, height);
			out += '\n\n\t\t\t\t';
		}
		out += '\n\t\t\t\t\t<div class="entry-content">\n\t\t\t\t\t';
		out += await the_content(wp, post);
		if (!is_page_builder_used) out += await wp_link_pages(wp, post, { before: `<div class="page-links">${esc_html('Pages:')}`, after: '</div>' });
		out += '\t\t\t\t\t</div>\n\n\t\t\t\t';
		if (!is_page_builder_used) {
			out += '\n\t\t\t\t\t';
			if (!['et_full_width_page', 'et_no_sidebar'].includes(page_layout)) out += await et_pb_portfolio_meta_box(wp);
			out += '\n\t\t\t\t';
		}
		out += '\n\t\t\t\t';
		if (!is_page_builder_used || (is_page_builder_used && show_navigation === 'on')) {
			const prev = await get_adjacent_post_link(wp, post, '%link', `<span class="meta-nav">${et_get_safe_localization('&larr;')}</span> %title`, true);
			const next = await get_adjacent_post_link(wp, post, '%link', `%title <span class="meta-nav">${et_get_safe_localization('&rarr;')}</span>`, false);
			out += `\n\t\t\t\t\t<div class="nav-single clearfix">\n\t\t\t\t\t\t<span class="nav-previous">${prev}</span>\n\t\t\t\t\t\t<span class="nav-next">${next}</span>\n\t\t\t\t\t</div>\n\n\t\t\t\t`;
		}
		out += '\n\t\t\t\t</article>\n\n\t\t\t';
		if (!is_page_builder_used && comments_open(wp, post) && (await et_get_option(wp, 'divi_show_postcomments', 'on')) === 'on') out += await comments_template(wp, post);
		out += '\t\t\t';
	}
	out += '\n';
	if (!is_page_builder_used) {
		out += '\n\t\t\t</div>\n\n\t\t\t';
		if (['et_full_width_page', 'et_no_sidebar'].includes(page_layout)) out += await et_pb_portfolio_meta_box(wp);
		out += `\n\n\t\t\t${await get_sidebar(wp)}\t\t</div>\n\t</div>\n\n`;
	}
	out += '\n</div>\n\n';
	out += await get_footer(wp);
	return out;
}
