// ← wp-content/themes/Divi/includes/builder/module/PostsNavigation.php: ET_Builder_Module_Posts_Navigation, the Post Navigation
// module: links to the previous and next post (or page) of the same type (get_adjacent_post), within the same term or not, with
// their texts (%title, %date and %link). The Theme Builder's preview is not ported yet.
import type { WP } from '../../../../../../wp-settings';
import { esc_html } from '../../../../../../html';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { mysql2date } from '../../../../../../wp-includes/functions';
import { get_adjacent_post, get_permalink } from '../../../../../../wp-includes/link-template';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, get_parallax_image_background, module_classname, module_id, remove_classname, video_background,
	type Element,
} from '../class-et-builder-element';
import { et_pb_multi_view_options, has_value, render_attrs } from './helpers/MultiViewOptions';

type Link = { title: string; permalink: string } | null;

// @ports wp-content/themes/Divi/includes/builder/module/PostsNavigation.php ET_Builder_Module_Posts_Navigation::get_posts_navigation 4.27.6
// (the global post: no Visual Builder request or current page passed)
async function get_posts_navigation(wp: WP, args: { in_same_term: string; taxonomy_name: string; prev_text: string; next_text: string }): Promise<{ next: Link; prev: Link }> {
	// taxonomy name overwrite if in_same_term option is set to off and no taxonomy name defined
	if (args.taxonomy_name === '' || args.in_same_term !== 'on') {
		const q = wp.globals.wp_query;
		const is_singular_project = !!q?.is_singular && (q.queried_object as { post_type?: string } | null)?.post_type === 'project'; // is_singular( 'project' )
		args.taxonomy_name = is_singular_project ? 'project_category' : 'category';
	}
	const in_same_term = !(!args.in_same_term || args.in_same_term === 'off');
	const post = wp.globals.post;
	if (!post) return { next: null, prev: null };
	const link = async (adjacent_post: Awaited<ReturnType<typeof get_adjacent_post>>, text: string, fallback: string): Promise<Link> => {
		if (!adjacent_post) return null;
		const title = adjacent_post.post_title !== undefined ? esc_html(adjacent_post.post_title) : esc_html(fallback);
		const date = mysql2date(wp.options.get('date_format') ?? 'F j, Y', adjacent_post.post_date);
		const permalink = esc_url(get_permalink(wp, adjacent_post));
		// process WordPress' wildcards
		const processed_title = (text === '' ? '%title' : text).replaceAll('%title', title).replaceAll('%date', date).replaceAll('%link', permalink);
		return { title: processed_title, permalink };
	};
	return {
		next: await link(await get_adjacent_post(wp, post, false, in_same_term, args.taxonomy_name), args.next_text, 'Next Post'), // get_next_post()
		prev: await link(await get_adjacent_post(wp, post, true, in_same_term, args.taxonomy_name), args.prev_text, 'Previous Post'), // get_previous_post()
	};
}

// @ports wp-content/themes/Divi/includes/builder/module/PostsNavigation.php ET_Builder_Module_Posts_Navigation::render 4.27.6 (default
// settings and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	// do not output anything if both prev and next links are disabled
	if (!has_value(multi_view, 'show_prev', 'on') && !has_value(multi_view, 'show_next', 'on')) return '';
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	const posts_navigation = await get_posts_navigation(wp, { in_same_term: el.props.in_same_term, taxonomy_name: el.props.taxonomy_name, prev_text: el.props.prev_text, next_text: el.props.next_text });
	const background_classname = [...(video !== '' ? ['et_pb_section_video', 'et_pb_preload'] : []), ...(parallax_image_background !== '' ? ['et_pb_section_parallax'] : [])];
	const background_class_attr = background_classname.length ? ` class="${background_classname.join(' ')}"` : '';
	const backgrounds = `${parallax_image_background}${video}${background_pattern(el)}${background_mask(el)}`;
	let page_links = '';
	if (has_value(multi_view, 'show_prev', 'on') && posts_navigation.prev?.permalink) {
		page_links += `\t\t\t\t<span class="nav-previous"\n\t\t\t\t${await render_attrs(wp, multi_view, { visibility: { show_prev: 'on' } })}\t\t\t\t\t>\n\t\t\t\t\t<a href="${esc_url(posts_navigation.prev.permalink)}" rel="prev"${background_class_attr}>\n\t\t\t\t\t\t${backgrounds}`
			+ `\t\t\t\t\t\t<span class="meta-nav">&larr; </span><span class="nav-label"${await render_attrs(wp, multi_view, { content: '{{prev_text}}' })}>${esc_html(posts_navigation.prev.title)}</span>\n\t\t\t\t\t</a>\n\t\t\t\t</span>\n\t\t\t`;
	}
	if (has_value(multi_view, 'show_next', 'on') && posts_navigation.next?.permalink) {
		page_links += `\t\t\t\t<span class="nav-next"\n\t\t\t\t${await render_attrs(wp, multi_view, { visibility: { show_next: 'on' } })}\t\t\t\t\t>\n\t\t\t\t\t<a href="${esc_url(posts_navigation.next.permalink)}" rel="next"${background_class_attr}>\n\t\t\t\t\t\t${backgrounds}`
			+ `\t\t\t\t\t\t<span class="nav-label"${await render_attrs(wp, multi_view, { content: '{{next_text}}' })}>${esc_html(posts_navigation.next.title)}</span><span class="meta-nav"> &rarr;</span>\n\t\t\t\t\t</a>\n\t\t\t\t</span>\n\t\t\t`;
	}
	// Module classname
	add_classname(el, ['et_pb_posts_nav', 'nav-single']);
	// Remove automatically added module classname
	remove_classname(el, [render_slug, 'et_pb_section_video', 'et_pb_preload', 'et_pb_section_parallax']);
	return `<div class="${module_classname(el)}"${module_id(el)}>\n\t\t\t\t${page_links}\n\t\t\t</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_post_nav', (wp, atts, content) => _render(wp, 'et_pb_post_nav', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { in_same_term: ['on', 'off'], taxonomy_name: null, show_prev: ['on', 'off'], show_next: ['on', 'off'], prev_text: null, next_text: null },
	defaults: { in_same_term: 'off', taxonomy_name: '', show_prev: 'on', show_next: 'on', prev_text: '', next_text: '', module_id: '' },
}), THEME);
