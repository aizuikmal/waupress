// ← wp-content/themes/Divi/includes/builder/module/Blog.php: ET_Builder_Module_Blog, the Blog module: its own post loop
// (query_posts over the site's posts, as the theme's index lists them) in a list (fullwidth) or a grid. Ported with its
// default settings and its main attributes (layout, number of posts, categories, offset, the date format, the elements
// shown, the excerpt length, the title level, pagination, the post type, the overlay, the images' filters): standard posts
// (other post formats throw), excerpts (manual ones too) or the post content (the content of a post with builder modules
// and the posts of the current page on an archive, Theme Builder's loop, throw), the first page (the module's own pages,
// ?et_blog, throw).
import { wp_doing_ajax, type WP } from '../../../../../../wp-settings';
import { esc_html } from '../../../../../../html';
import { intval } from '../../../../../../php';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { get_comments_number } from '../../../../../../wp-includes/comment-template';
import { empty_wp_query, generate_postdata, have_posts, new_wp_query, the_post, type Post, type QV } from '../../../../../../wp-includes/class-wp-query';
import { wp_enqueue_script, wp_enqueue_style } from '../../../../../../wp-includes/class-wp-scripts';
import { number_format_i18n, add_query_arg } from '../../../../../../wp-includes/functions';
import { get_the_date } from '../../../../../../wp-includes/general-template';
import { get_attachment_link, get_permalink, pagenum_link_filters } from '../../../../../../wp-includes/link-template';
import { apply_the_content, get_the_content, get_the_excerpt, get_the_title, post_password_required, wpautop } from '../../../../../../wp-includes/post-template';
import { apply_filters } from '../../../../../../wp-includes/plugin';
import { add_shortcode, strip_shortcodes, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { get_term } from '../../../../../../wp-includes/taxonomy';
import { THEME } from '../../../theme';
import { get_thumbnail, php_empty, print_thumbnail, truncate_post } from '../../../epanel/custom_functions';
import { et_get_safe_localization } from '../../../core/functions';
import { et_divi_post_format_content } from '../../../functions';
import { navigation_php, no_results_php } from '../../navigation';
import { post_class } from '../../../post-class';
import {
	_render, add_classname, background_mask, background_pattern, builder_state, fb_processing, generate_image_css_filters, generate_styles,
	get_parallax_image_background, get_text_orientation_classname, module_classname, module_id, php_intval, port_setting, remove_classname,
	video_background, type Element,
} from '../class-et-builder-element';
import { et_builder_get_the_term_list, et_delete_post_first_video, et_fb_conditional_tag, et_fb_is_computed_callback_ajax, et_pb_get_the_author_posts_link, et_pb_post_format, et_pb_process_header_level, et_strip_shortcodes } from '../functions';
import { et_pb_is_pagebuilder_used } from '../core';
import { get_background_layout_attrs } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, get_value, has_value, render_element, set_custom_prop, type FilterArgs, type Mode, type MultiView } from './helpers/MultiViewOptions';
import { render_overlay } from './helpers/Overlay';
import { get_property_values } from './helpers/ResponsiveOptions';
import * as sticky_options from './helpers/StickyOptions';

// The settings render() prints with generate_styles() (the masonry tiles' background, the overlay's icon and background colors,
// the hover icon's font: only with the overlay) and the images' own CSS filters and blend mode (child_*), which render() passes
// generate_image_css_filters() (the module's image selector): any value and any variant.
port_setting((name, _field, slug) => slug === 'et_pb_blog' && (/^(masonry_tile_background_color|overlay_icon_color|hover_overlay_color|hover_icon)$/.test(name)
	|| /^child_(filter_(hue_rotate|saturate|brightness|contrast|invert|sepia|opacity|blur)|mix_blend_mode)$/.test(name)));

// @ports wp-content/themes/Divi/includes/builder/module/type/PostBased.php ET_Builder_Module_Type_PostBased::filter_invalid_term_ids 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/type/PostBased.php ET_Builder_Module_Type_PostBased::filter_meta_categories 4.27.6
// (term ids; the "current" keyword throws)
// @ports wp-content/themes/Divi/includes/builder/module/type/PostBased.php ET_Builder_Module_Type_PostBased::filter_include_categories 4.27.6
export async function filter_include_categories(wp: WP, include_categories: string, taxonomy = 'category'): Promise<number[]> {
	if (include_categories === '' || include_categories === '0') return [];
	const raw_term_ids = include_categories.split(',');
	// If "All Categories" is selected return an empty array so it works for all terms.
	if (raw_term_ids.includes('all')) return [];
	if (raw_term_ids.includes('current')) throw new Error("BINA's Blog module with the current category is not ported yet.");
	const term_ids = [...new Set(raw_term_ids.map(v => Math.trunc(Number.parseInt(v, 10)) || 0).filter(Boolean))];
	const valid: number[] = [];
	for (const term_id of term_ids) if (await get_term(wp, term_id, taxonomy)) valid.push(term_id); // term_exists()
	return valid;
}

// @ports wp-content/themes/Divi/includes/builder/module/type/PostBased.php ET_Builder_Module_Type_PostBased::get_no_results_template 4.27.6
// (includes/no-results.php with $et_no_results_heading_tag)
export const get_no_results_template = async (heading_tag = 'h1') => (await no_results_php()).replace('<h1 class="not-found-title">', `<${heading_tag} class="not-found-title">`)
	.replace('</h1>', `</${heading_tag}>`);

// @ports wp-content/themes/Divi/includes/builder/module/type/PostBased.php ET_Builder_Module_Type_PostBased::is_processing_computed_prop 4.27.6
// The Visual Builder's data: its shortcode object, or a computed field (et_pb_process_computed_property).
export const is_processing_computed_prop = (wp: WP) => !!fb_processing(wp) || et_fb_is_computed_callback_ajax(wp);

// @ports wp-content/themes/Divi/includes/builder/module/Blog.php ET_Builder_Module_Blog::filter_pagination_url 4.27.6
// add_query_arg( 'et_blog', '', $result ): an empty value leaves the key alone.
const filter_pagination_url = (result: string) => add_query_arg({ et_blog: '' }, result).replace(/=(&|$)/g, '$1');

// @ports wp-content/themes/Divi/includes/builder/module/Blog.php ET_Builder_Module_Blog::render_pagination 4.27.6 (no WP-PageNavi)
async function render_pagination(wp: WP): Promise<string> {
	const filters = pagenum_link_filters.get(wp) ?? [];
	pagenum_link_filters.set(wp, [...filters, filter_pagination_url]);
	try {
		return await navigation_php(wp); // get_template_part( 'includes/navigation', 'index' )
	} finally {
		pagenum_link_filters.set(wp, filters);
	}
}

// @ports wp-content/themes/Divi/includes/builder/module/Blog.php ET_Builder_Module_Blog::multi_view_filter_value 4.27.6 (desktop:
// the excerpt, the post meta)
function filter_value(wp: WP, el: Element) {
	return async (raw_value: string, args: FilterArgs, mv: MultiView): Promise<string> => {
		const name = args.name ?? '';
		const post = wp.globals.post as Post;
		if (name === 'post_content' && args.context === 'content') {
			if (raw_value === 'on') {
				// $post_content = et_strip_shortcodes( et_delete_post_first_video( get_the_content() ), true ), with the globals the_post()
				// set up (setup_postdata(): $more is off in the module's loop, so a more tag cuts it)
				const elements = await generate_postdata(wp, wp.globals.wp_query!, post);
				const post_content = et_strip_shortcodes(wp, await et_delete_post_first_video(wp, await get_the_content(wp, post, null, false, elements)), true);
				// global $more
				let content: string;
				// page builder doesn't support more tag, so display the_content() in case of post made with page builder
				if (await et_pb_is_pagebuilder_used(wp, post.ID)) {
					wp.globals.more = true;
					content = post_content;
				} else {
					wp.globals.more = false; // $more = null
					content = await et_delete_post_first_video(wp, await get_the_content(wp, post, esc_html('read more...'), false, { ...elements, more: false }));
				}
				// $et_pb_rendering_column_content = true while it renders: builder modules in the post take the inner module order
				// classes and the internal module styles (ET_Builder_Element::$internal_modules_styles).
				if (content.includes('[et_pb_')) throw new Error("BINA's Blog module showing the content of a post with builder modules (inner module order classes and styles) is not ported yet.");
				return apply_the_content(wp, content);
			}
			const use_manual_excerpt = el.props.use_manual_excerpt ?? 'off';
			const excerpt_length = el.props.excerpt_length ?? '270';
			// has_excerpt(): ! empty( $post->post_excerpt )
			if (!php_empty(post.post_excerpt) && use_manual_excerpt !== 'off') return apply_filters(wp, 'the_excerpt', await get_the_excerpt(wp, post));
			// truncate_post() takes the setting as it is, a string (compared and added to as PHP does).
			const amount = excerpt_length;
			return wpautop(await et_delete_post_first_video(wp, await strip_shortcodes(wp, await truncate_post(wp, amount, true))));
		}
		if (name === 'show_content' && args.context === 'visibility') return has_value(mv, name, 'on') ? 'on' : raw_value;
		if (name === 'post_meta_removes' && args.context === 'content') {
			const keys = new Set(['show_author', 'show_date', 'show_categories', 'show_comments']);
			for (const remove of raw_value.split(',')) keys.delete(remove);
			const post_meta_datas: string[] = [];
			if (keys.has('show_author')) post_meta_datas.push(et_get_safe_localization(`by <span class="author vcard">${await et_pb_get_the_author_posts_link(wp, post)}</span>`));
			if (keys.has('show_date')) post_meta_datas.push(et_get_safe_localization(`<span class="published">${esc_html(get_the_date(wp, el.props.meta_date ?? '', post))}</span>`));
			if (keys.has('show_categories')) post_meta_datas.push(await et_builder_get_the_term_list(wp, post, ', '));
			if (keys.has('show_comments')) {
				const count = await get_comments_number(wp, post);
				post_meta_datas.push(esc_html(count === 1 ? '%s Comment' : '%s Comments').replace('%s', number_format_i18n(count))); // _nx()
			}
			return post_meta_datas.join(' | ');
		}
		return raw_value;
	};
}

// One post of the loop: the article, as Blog.php's template prints it.
async function render_post(wp: WP, el: Element, mv: MultiView, o: { fullwidth: string; header_level: string; show_thumbnail: boolean; blog_order: number; items_count: number; use_overlay: string; overlay_output: string; overlay_class: string }) {
	const post = wp.globals.post as Post;
	const post_format = await et_pb_post_format(wp);
	if (post_format === 'video' || post_format === 'gallery') throw new Error(`BINA's Blog module with ${post_format} posts is not ported yet.`);
	const width = o.fullwidth === 'on' ? 1080 : 400; // et_pb_blog_image_width
	const height = o.fullwidth === 'on' ? 675 : 250; // et_pb_blog_image_height
	const titletext = get_the_title(post, wp);
	const thumbnail = await get_thumbnail(wp, 'Blogimage');
	const thumb = thumbnail.thumb;
	const no_thumb_class = thumb === '' || !o.show_thumbnail ? ' et_pb_no_thumb' : '';
	const item_class = ` et_pb_blog_item_${o.blog_order}_${o.items_count}`;
	const password_required = post_password_required(wp, post);
	// get_permalink(): an attachment's is get_attachment_link()
	const permalink = post.post_type === 'attachment' ? await get_attachment_link(wp, post) : get_permalink(wp, post);
	let out = `\n\t\t\t<article id="post-${post.ID}" ${await post_class(wp, `et_pb_post clearfix${no_thumb_class}${o.overlay_class}${item_class}`)}>\n\n\t\t\t\t`;
	out += await et_divi_post_format_content(wp);
	if (!['link', 'audio', 'quote'].includes(post_format || '') || password_required) {
		if (thumb !== '' && o.show_thumbnail) {
			if (o.fullwidth !== 'on') out += '<div class="et_pb_image_container">';
			let thumbnail_output = await print_thumbnail(wp, thumb, titletext, width, height);
			if (o.use_overlay === 'on') thumbnail_output += o.overlay_output;
			if (thumbnail_output) {
				out += await render_element(wp, mv, {
					tag: 'a', content: thumbnail_output, attrs: { href: permalink, class: 'entry-featured-image-url' }, visibility: { show_thumbnail: 'on' },
					required: { show_thumbnail: 'on' }, hover_selector: '%%order_class%% .et_pb_post',
				});
			}
			if (o.fullwidth !== 'on') out += '</div>';
		}
	}
	out += '\n\t\t\t\t';
	if (o.fullwidth === 'off' || !['link', 'audio', 'quote'].includes(post_format || '') || password_required) {
		out += '\t\t\t\t\t';
		if (!['link', 'audio'].includes(post_format || '') || password_required) {
			// get_permalink() is never empty for a published post.
			out += `\t\t\t\t\t<${o.header_level} class="entry-title">\n\t\t\t\t\t\t\t\t\t\t\t\t\t<a href="${esc_url(permalink)}">${titletext}</a>\n\t\t\t\t\t\t\t\t\t\t\t</${o.header_level}>\n\t\t\t\t`;
		}
		out += '\n\t\t\t\t\t';
		const { show_author, show_date, show_categories, show_comments } = el.props;
		if ([show_author, show_date, show_categories, show_comments].includes('on')) {
			out += await render_element(wp, mv, { tag: 'p', content: '{{post_meta_removes}}', attrs: { class: 'post-meta' }, hover_selector: '%%order_class%% .et_pb_post' });
		}
		out += '<div class="post-content">';
		out += await render_element(wp, mv, {
			tag: 'div', content: '{{post_content}}', attrs: { class: 'post-content-inner' }, visibility: { show_excerpt: 'on' },
			classes: { et_pb_blog_show_content: { show_content: 'on' } }, hover_selector: '%%order_class%% .et_pb_post',
		});
		out += await render_element(wp, mv, {
			tag: 'a', content: esc_html('read more'), attrs: { class: 'more-link', href: esc_url(permalink) }, visibility: { show_content: 'off', show_more: 'on' },
			required: { show_content: 'off', show_more: 'on' }, hover_selector: '%%order_class%% .et_pb_post',
		});
		out += '</div>';
		out += '\t\t\t';
	}
	out += '\n\t\t\t</article>\n\t\t\t\t';
	return out;
}

// @ports wp-content/themes/Divi/includes/builder/module/Blog.php ET_Builder_Module_Blog::get_blog_posts 4.27.6 (video and gallery
// posts and posts with builder modules shown whole throw; no WP-PageNavi; the et_builder_blog_query filters: none)
// The Blog module's posts as the Visual Builder shows them (its computed field): each post's article (as Blog.php's template
// prints it), the pagination, or the "No Results" template.
export async function get_blog_posts(wp: WP, args: Record<string, unknown> = {}, conditional_tags: Record<string, unknown> = {}, current_page: Record<string, unknown> = {}): Promise<string> {
	const s = builder_state(wp);
	// We are trying to render a Blog module while a Blog module is already being rendered: an infinite recursion.
	if (s.globals.blog_rendering) return '';
	// Default params are combination of attributes that is used by et_pb_blog and conditional tags that need to be simulated (due
	// to AJAX nature) by passing args
	const defaults: Record<string, string> = {
		use_current_loop: 'off', post_type: '', fullwidth: '', posts_number: '', include_categories: '', meta_date: '', show_thumbnail: '', show_content: '', show_author: '',
		show_date: '', show_categories: '', show_comments: '', show_excerpt: '', use_manual_excerpt: '', excerpt_length: '', show_pagination: '', background_layout: '',
		show_more: '', offset_number: '', masonry_tile_background_color: '', overlay_icon_color: '', hover_overlay_color: '', hover_icon: '', hover_icon_tablet: '',
		hover_icon_phone: '', use_overlay: '', header_level: 'h2',
	};
	// WordPress' native conditional tag is only available during page load: rely to passed $conditional_tags for AJAX call
	const is_front_page = et_fb_conditional_tag(wp, 'is_front_page', conditional_tags);
	const is_single = et_fb_conditional_tag(wp, 'is_single', conditional_tags);
	// (remove_all_filters( 'wp_audio_shortcode…' ): none are added here)
	const a = { ...defaults, ...args } as Record<string, string>; // wp_parse_args()
	if (a.use_current_loop === 'on') {
		// Reset loop-affecting values to their defaults to simulate the current loop.
		for (const key of ['post_type', 'include_categories']) a[key] = defaults[key];
	}
	const processed_header_level = esc_html(et_pb_process_header_level(a.header_level, 'h2'));
	let overlay_output = '';
	if (a.use_overlay === 'on') overlay_output = await render_overlay(wp, { icon: a.hover_icon, icon_tablet: a.hover_icon_tablet, icon_phone: a.hover_icon_phone, icon_sticky: null });
	const overlay_class = a.use_overlay === 'on' ? ' et_pb_has_overlay' : '';
	const query_args: QV = { posts_per_page: php_intval(a.posts_number), post_status: ['publish', 'private', 'inherit'], perm: 'readable', post_type: a.post_type };
	// ($wp_query: an empty query when there is no main one, as in admin-ajax.php; global $paged)
	const main_query = wp.globals.wp_query ?? empty_wp_query();
	let paged: unknown = wp_doing_ajax(wp) && 'paged' in current_page ? php_intval(current_page.paged) : (is_front_page ? main_query.query_vars.page : main_query.query_vars.paged) ?? '';
	// support pagination in VB
	if ('__page' in a) paged = a.__page;
	// (filter_include_categories() is given current_page's post for the "current" category, which throws here)
	query_args.cat = (await filter_include_categories(wp, a.include_categories)).join(',');
	query_args.paged = paged;
	// WP_Query doesn't return sticky posts when it performed via Ajax: et_is_home (pre_get_posts sets is_home with it).
	if (php_empty(query_args.cat)) query_args.et_is_home = true;
	if (a.offset_number !== '' && !php_empty(a.offset_number)) {
		// Offset + pagination don't play well. Manual offset calculation required
		query_args.offset = php_intval(paged) > 1 ? ((php_intval(paged) - 1) * php_intval(a.posts_number)) + php_intval(a.offset_number) : php_intval(a.offset_number);
	}
	if (is_single) {
		const main_query_post = main_query.post_count ? main_query.posts[0] : null; // ET_Post_Stack::get_main_post()
		if (main_query_post) query_args.post__not_in = [main_query_post.ID];
	}
	// Get query; turn page's $wp_query into this module's query.
	const query = await new_wp_query(wp, query_args);
	const stash = { wp_query: wp.globals.wp_query, loop_index: wp.globals.loop_index, in_the_loop: wp.globals.in_the_loop, before_loop: wp.globals.before_loop, post: wp.globals.post };
	s.globals.blog_rendering = true;
	let posts = '';
	try {
		wp.globals.wp_query = query;
		wp.globals.loop_index = -1;
		wp.globals.in_the_loop = false;
		// Manually set the max_num_pages to make the `next_posts_link` work
		if (a.offset_number !== '' && !php_empty(a.offset_number)) {
			query.found_posts = Math.max(0, query.found_posts - php_intval(a.offset_number));
			const posts_number = php_intval(a.posts_number);
			query.max_num_pages = posts_number > 1 ? Math.ceil(query.found_posts / posts_number) : 1;
		}
		if (have_posts(wp)) {
			if (a.fullwidth !== 'on') posts += '<div class="et_pb_salvattore_content" data-columns>';
			while (have_posts(wp)) {
				const post = the_post(wp); // ET_Post_Stack::replace( $post )
				const width = a.fullwidth === 'on' ? 1080 : 400; // et_pb_blog_image_width
				const height = a.fullwidth === 'on' ? 675 : 250; // et_pb_blog_image_height
				const titletext = get_the_title(post, wp);
				const thumbnail = await get_thumbnail(wp, 'Blogimage');
				const thumb = thumbnail.thumb;
				const no_thumb_class = thumb === '' || a.show_thumbnail === 'off' ? ' et_pb_no_thumb' : '';
				const excerpt_length = a.excerpt_length !== '' ? php_intval(a.excerpt_length) : 270;
				const post_format = await et_pb_post_format(wp);
				if (post_format === 'video' || post_format === 'gallery') throw new Error(`BINA's Blog module's computed posts with ${post_format} posts are not ported yet.`);
				// get_permalink(): an attachment's is get_attachment_link()
				const permalink = post.post_type === 'attachment' ? await get_attachment_link(wp, post) : get_permalink(wp, post);
				// Print output (Blog.php's template: the text between its PHP tags, a newline after a closing tag dropped)
				posts += `\t\t\t\t\t<article id="" ${await post_class(wp, `et_pb_post clearfix${no_thumb_class}${overlay_class}`)}>\n\t\t\t\t\t\t`;
				posts += await et_divi_post_format_content(wp);
				if (!['link', 'audio', 'quote'].includes(post_format || '') && thumb !== '' && a.show_thumbnail === 'on') {
					if (a.fullwidth !== 'on') posts += '<div class="et_pb_image_container">';
					posts += `\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t<a href="${esc_url(permalink)}" class="entry-featured-image-url">\n\t\t\t\t\t\t\t\t\t\t`;
					posts += `\t\t\t\t\t\t\t\t\t\t\t${await print_thumbnail(wp, thumb, titletext, width, height)}\t\t\t\t\t\t\t\t\t\t\t${a.use_overlay === 'on' ? overlay_output : ''}`;
					posts += '\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t</a>\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t';
					if (a.fullwidth !== 'on') posts += '</div>';
				}
				posts += '\n\t\t\t\t\t\t';
				if (a.fullwidth === 'off' || !['link', 'audio', 'quote'].includes(post_format || '')) {
					posts += '\t\t\t\t\t\t\t';
					if (!['link', 'audio'].includes(post_format || '')) {
						// get_permalink() is never empty for a post.
						posts += `\t\t\t\t\t\t\t\t<${processed_header_level} class="entry-title">\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t<a href="${esc_url(permalink)}">${titletext}</a>\n`
							+ `\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t</${processed_header_level}>\n\t\t\t\t\t\t\t`;
					}
					posts += '\n\t\t\t\t\t\t\t';
					if ([a.show_author, a.show_date, a.show_categories, a.show_comments].includes('on')) {
						const author = a.show_author === 'on' ? et_get_safe_localization(`by <span class="author vcard">${await et_pb_get_the_author_posts_link(wp, post)}</span>`) : '';
						const author_separator = a.show_author === 'on' && a.show_date === 'on' ? ' | ' : '';
						const date = a.show_date === 'on' ? et_get_safe_localization(`<span class="published">${esc_html(get_the_date(wp, a.meta_date.replaceAll('\\\\', '\\'), post))}</span>`) : '';
						const date_separator = (a.show_author === 'on' || a.show_date === 'on') && a.show_categories === 'on' ? ' | ' : '';
						const categories = a.show_categories === 'on' ? await et_builder_get_the_term_list(wp, post, ', ') : '';
						const categories_separator = (a.show_author === 'on' || a.show_date === 'on' || a.show_categories === 'on') && a.show_comments === 'on' ? ' | ' : '';
						const count = await get_comments_number(wp, post);
						const comments = a.show_comments === 'on' ? esc_html(count === 1 ? '%s Comment' : '%s Comments').replace('%s', number_format_i18n(count)) : '';
						posts += `<p class="post-meta">${author} ${author_separator} ${date} ${date_separator} ${categories} ${categories_separator} ${comments}</p>`;
					}
					// $post_content = et_strip_shortcodes( et_delete_post_first_video( get_the_content() ), true ), with the globals
					// the_post() set up ($more is off in the module's loop, so a more tag cuts it)
					const elements = await generate_postdata(wp, query, post);
					const post_content = et_strip_shortcodes(wp, await et_delete_post_first_video(wp, await get_the_content(wp, post, null, false, elements)), true);
					// (clean_internal_modules_styles(): the content's modules give the internal styles below)
					posts += '<div class="post-content">';
					if (a.show_content === 'on') {
						let content: string;
						// page builder doesn't support more tag, so display the_content() in case of post made with page builder
						if (await et_pb_is_pagebuilder_used(wp, post.ID)) {
							wp.globals.more = true;
							content = post_content;
						} else {
							wp.globals.more = false; // $more = null
							content = await et_delete_post_first_video(wp, await get_the_content(wp, post, esc_html('read more...'), false, { ...elements, more: false }));
						}
						if (content.includes('[et_pb_')) throw new Error("BINA's Blog module's computed posts showing a post with builder modules (their internal styles) are not ported yet.");
						posts += await apply_the_content(wp, content);
					} else if (a.show_excerpt === 'on') {
						// the_excerpt()
						if (!php_empty(post.post_excerpt) && a.use_manual_excerpt !== 'off') posts += await apply_filters(wp, 'the_excerpt', await get_the_excerpt(wp, post));
						else if (post_content !== '') posts += wpautop(await et_delete_post_first_video(wp, await strip_shortcodes(wp, await truncate_post(wp, excerpt_length, true))));
					}
					// (the internal styles of the modules the content rendered: none here, no et_fb_blog_inner_content_styles)
					if (a.show_content !== 'on' && a.show_more === 'on') posts += ` <a href="${esc_url(permalink)}" class="more-link" >${esc_html('read more')}</a>`;
					posts += '</div>';
					posts += '\t\t\t\t\t\t';
				}
				posts += '\t\t\t\t\t</article>\n\t\t\t\t';
			}
			if (a.fullwidth !== 'on') posts += '</div>';
			// get_template_part( 'includes/navigation', 'index' ): Divi's (no WP-PageNavi, not the Divi Builder plugin)
			if (a.show_pagination === 'on') posts += await navigation_php(wp);
		}
	} finally {
		Object.assign(wp.globals, stash);
		s.globals.blog_rendering = false;
	}
	if (!posts) posts = await get_no_results_template(processed_header_level);
	return posts;
}

// @ports wp-content/themes/Divi/includes/builder/module/Blog.php ET_Builder_Module_Blog::render 4.27.6 (default settings and the
// main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const s = builder_state(wp);
	// We are trying to render a Blog module while a Blog module is already being rendered: an infinite recursion.
	if (s.globals.blog_rendering) return '';
	if (wp.url.searchParams.has('et_blog')) throw new Error("BINA's Blog module pages (?et_blog) are not ported yet.");
	const multi_view = et_pb_multi_view_options(el, filter_value(wp, el));
	const use_current_loop = el.props.use_current_loop ?? 'off';
	const post_type = el.props.post_type ?? 'post';
	const { fullwidth, posts_number, include_categories, show_author, show_date, show_categories, show_comments, offset_number } = el.props;
	const use_overlay = el.props.use_overlay;
	let background_layout = el.props.background_layout;
	const background_layout_values = get_property_values(el.props, 'background_layout');
	let background_layout_tablet = background_layout_values.tablet ?? '';
	let background_layout_phone = background_layout_values.phone ?? '';
	const hover_icon = el.props.hover_icon;
	const hover_icon_values = get_property_values(el.props, 'hover_icon');
	const hover_icon_tablet = hover_icon_values.tablet ?? '';
	const hover_icon_phone = hover_icon_values.phone ?? '';
	const hover_icon_sticky = sticky_options.get_value('hover_icon', el.props);
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	let container_is_closed = false;
	const processed_header_level = et_pb_process_header_level(el.props.header_level, 'h2');
	// some themes do not include these styles/scripts so we need to enqueue them in this module to support audio post format
	wp_enqueue_style(wp, 'wp-mediaelement');
	wp_enqueue_script(wp, 'wp-mediaelement');
	// (remove_all_filters( 'wp_audio_shortcode…' ): none are added here.)
	// Masonry Tile Background color, Overlay Icon Color, Hover Overlay Color.
	await generate_styles(wp, el, { base_attr_name: 'masonry_tile_background_color', selector: '%%order_class%% .et_pb_blog_grid .et_pb_post', css_property: 'background-color', render_slug, type: 'color' });
	await generate_styles(wp, el, { hover: false, base_attr_name: 'overlay_icon_color', selector: '%%order_class%% .et_overlay:before', css_property: 'color', render_slug, type: 'color' });
	await generate_styles(wp, el, { hover: false, base_attr_name: 'hover_overlay_color', selector: '%%order_class%% .et_overlay', css_property: 'background-color', render_slug, type: 'color' });
	let overlay_output = '';
	if (use_overlay === 'on') {
		overlay_output = await render_overlay(wp, { icon: hover_icon, icon_tablet: hover_icon_tablet, icon_phone: hover_icon_phone, icon_sticky: hover_icon_sticky });
		// Overlay Icon Styles.
		await generate_styles(wp, el, { hover: false, utility_arg: 'icon_font_family', render_slug, base_attr_name: 'hover_icon', important: true, selector: '%%order_class%% .et_overlay:before', processor: 'process_extended_icon' });
	}
	const overlay_class = use_overlay === 'on' ? ' et_pb_has_overlay' : '';
	if (fullwidth !== 'on') {
		wp_enqueue_script(wp, 'salvattore');
		background_layout = 'light';
		background_layout_tablet = !php_empty(background_layout_tablet) ? 'light' : '';
		background_layout_phone = !php_empty(background_layout_phone) ? 'light' : '';
	}
	// ($wp_query: an empty query when there is no main one, as on a REST request)
	const main_query = wp.globals.wp_query ?? empty_wp_query();
	const args: QV = { posts_per_page: intval(posts_number), post_status: ['publish', 'private', 'inherit'], perm: 'readable', post_type };
	const et_paged = Number(main_query.is_front_page ? main_query.query_vars.page : main_query.query_vars.paged) || 0;
	args.cat = (await filter_include_categories(wp, include_categories)).join(',');
	args.paged = et_paged;
	if (offset_number !== '' && offset_number !== '0') {
		if (et_paged > 1) throw new Error("BINA's Blog module pages with an offset are not ported yet.");
		args.offset = intval(offset_number);
	}
	const main_query_post = main_query.post_count ? main_query.posts[0] : null; // ET_Post_Stack::get_main_post()
	if (main_query_post && main_query.is_singular) args.post__not_in = [main_query_post.ID];
	// Images: Add CSS Filters and Mix Blend Mode rules (if set)
	add_classname(el, generate_image_css_filters(wp, el, render_slug));
	s.globals.blog_rendering = true;
	// $post_meta_removes: per view mode, the meta that are not shown ('none' first).
	const post_meta_remove_keys = ['show_author', 'show_date', 'show_categories', 'show_comments'];
	const post_meta_removes: Partial<Record<Mode, string>> = {};
	for (const mode of ['desktop', 'tablet', 'phone', 'hover'] as Mode[]) {
		post_meta_removes[mode] = ['none', ...post_meta_remove_keys.filter(key => !has_value(multi_view, key, 'on', mode, true))].join(',');
	}
	set_custom_prop(multi_view, 'post_meta_removes', post_meta_removes);
	set_custom_prop(multi_view, 'post_content', get_value(multi_view, 'show_content'));
	const show_thumbnail = has_value(multi_view, 'show_thumbnail', 'on');
	// Stash what wp_reset_query() and the loop change: the main query, its loop position, the global post.
	const stash = { wp_query: wp.globals.wp_query, loop_index: wp.globals.loop_index, in_the_loop: wp.globals.in_the_loop, before_loop: wp.globals.before_loop, post: wp.globals.post };
	let posts = '';
	let show_no_results_template = true;
	try {
		let query_args = args;
		if (use_current_loop !== 'off') {
			// (is_singular(): Force an empty result set in order to avoid loops over the current post.)
			if (!main_query.is_singular) throw new Error("BINA's Blog module with the posts of the current page (an archive's own query) is not ported yet.");
			query_args = { post__in: [0] };
			show_no_results_template = false;
		}
		// query_posts( $args ): a new loop.
		const query = await new_wp_query(wp, query_args);
		wp.globals.wp_query = query;
		wp.globals.loop_index = -1;
		wp.globals.in_the_loop = false;
		// Manually set the max_num_pages to make the `next_posts_link` work
		if (offset_number !== '' && offset_number !== '0') {
			query.found_posts = Math.max(0, query.found_posts - intval(offset_number));
			const number = intval(posts_number);
			query.max_num_pages = number > 1 ? Math.ceil(query.found_posts / number) : 1;
		}
		const blog_order = s.module_order.get(render_slug) ?? 0;
		let items_count = 0;
		if (have_posts(wp)) {
			if (fullwidth === 'off') posts += '<div class="et_pb_salvattore_content" data-columns>';
			while (have_posts(wp)) {
				the_post(wp);
				posts += await render_post(wp, el, multi_view, { fullwidth, header_level: processed_header_level, show_thumbnail, blog_order, items_count: items_count++, use_overlay, overlay_output, overlay_class });
			}
			if (fullwidth === 'off') posts += '</div>';
			if (has_value(multi_view, 'show_pagination', 'on')) {
				posts += await render_element(wp, multi_view, { tag: 'div', content: await render_pagination(wp), visibility: { show_pagination: 'on' }, hover_selector: '%%order_class%% .et_pb_post' });
				posts += '</div>';
				container_is_closed = true;
			}
		} else if (show_no_results_template) {
			posts += await get_no_results_template(processed_header_level);
		}
	} finally {
		Object.assign(wp.globals, stash);
		s.globals.blog_rendering = false;
	}
	void [show_author, show_date, show_categories, show_comments];
	// Remove automatically added classnames
	remove_classname(el, [render_slug]);
	// Background layout data attributes.
	const background_layout_props = { ...el.props, background_layout, background_layout_tablet, background_layout_phone };
	const data_background_layout = get_background_layout_attrs(background_layout_props);
	if (fullwidth !== 'on') {
		// Module classname
		add_classname(el, ['et_pb_blog_grid_wrapper', `et_pb_bg_layout_${background_layout}`]);
		// Remove auto-added classname for module wrapper because on grid mode these classnames are placed one level below module wrapper
		remove_classname(el, ['et_pb_section_video', 'et_pb_preload', 'et_pb_section_parallax']);
		// Inner module wrapper classname (get_text_orientation_classname() is imploded with its leading space).
		const inner_wrap_classname = ['et_pb_blog_grid', 'clearfix', get_text_orientation_classname(el)];
		// (the background layout's classes: array_merge()'s result is not kept)
		if (video !== '') inner_wrap_classname.push('et_pb_section_video', 'et_pb_preload');
		if (parallax_image_background !== '') inner_wrap_classname.push('et_pb_section_parallax');
		return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}>
					<div class="${inner_wrap_classname.join(' ')}">
					${parallax_image_background}
					${video}
					${background_pattern(el)}
					${background_mask(el)}
					<div class="et_pb_ajax_pagination_container">
						${posts}
					</div>
					${!container_is_closed ? '</div>' : ''} ${''}
				</div>`;
	}
	// Module classname
	add_classname(el, ['et_pb_posts', `et_pb_bg_layout_${background_layout}`, get_text_orientation_classname(el)]);
	if (!php_empty(background_layout_tablet)) add_classname(el, `et_pb_bg_layout_${background_layout_tablet}_tablet`);
	if (!php_empty(background_layout_phone)) add_classname(el, `et_pb_bg_layout_${background_layout_phone}_phone`);
	return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				<div class="et_pb_ajax_pagination_container">
					${posts}
				</div>
				${!container_is_closed ? '</div>' : ''} ${''}`;
}

const ON_OFF = ['on', 'off'];

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_blog', (wp, atts, content) => _render(wp, 'et_pb_blog', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: {
		fullwidth: ON_OFF, post_type: null, use_current_loop: ON_OFF, posts_number: null, include_categories: null, meta_date: null, show_thumbnail: ON_OFF,
		show_content: ON_OFF, use_manual_excerpt: ON_OFF, excerpt_length: null, show_more: ON_OFF, show_author: ON_OFF, show_date: ON_OFF, show_categories: ON_OFF,
		show_comments: ON_OFF, show_excerpt: ON_OFF, show_pagination: ON_OFF, offset_number: null, use_overlay: ON_OFF, header_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
	},
	defaults: {
		fullwidth: 'on', use_current_loop: 'off', post_type: 'post', posts_number: '10', include_categories: '', meta_date: 'M j, Y', show_thumbnail: 'on',
		show_content: 'off', use_manual_excerpt: 'on', excerpt_length: '270', show_more: 'off', show_author: 'on', show_date: 'on', show_categories: 'on',
		show_comments: 'off', show_excerpt: 'on', show_pagination: 'on', offset_number: '0', use_overlay: 'off', overlay_icon_color: '', hover_overlay_color: '',
		hover_icon: '', masonry_tile_background_color: '', header_level: 'h2', background_layout: 'light', text_orientation: '', module_id: '',
	},
}), THEME);
