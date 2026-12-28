// ← wp-content/themes/Divi/includes/builder/module/Blog.php: ET_Builder_Module_Blog, the Blog module: its own post loop
// (query_posts over the site's posts, as the theme's index lists them) in a list (fullwidth) or a grid. Ported with its
// default settings and its main attributes (layout, number of posts, categories, offset, the date format, the elements
// shown, the excerpt length, the title level, pagination, the post type, the overlay, the images' filters): standard posts
// (other post formats throw), excerpts or the post content (the content of a post with builder modules, a
// custom hover icon and the posts of the current page on an archive, Theme Builder's loop, throw), the first page (the
// module's own pages, ?et_blog, throw).
import type { WP } from '../../../../../../wp-settings';
import { esc_html } from '../../../../../../html';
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
import { php_intval } from '../../../../../../wp-includes/class-wp-customize-manager';
import { THEME } from '../../../theme';
import { get_thumbnail, print_thumbnail, truncate_post } from '../../../epanel/custom_functions';
import { et_get_safe_localization } from '../../../core/functions';
import { et_divi_post_format_content } from '../../../functions';
import { navigation_php, no_results_php } from '../../navigation';
import { post_class } from '../../../post-class';
import {
	_render, add_classname, background_mask, background_pattern, builder_state, generate_css_filters, generate_styles, get_parallax_image_background,
	get_text_orientation_classname, module_classname, module_id, port_setting, remove_classname, video_background, type Element,
} from '../class-et-builder-element';
import { et_builder_get_the_term_list, et_delete_post_first_video, et_pb_get_the_author_posts_link, et_pb_post_format, et_pb_process_header_level, et_strip_shortcodes } from '../functions';
import { et_pb_is_pagebuilder_used } from '../core';
import { get_background_layout_attrs } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, get_value, has_value, render_element, set_custom_prop, type FilterArgs, type Mode, type MultiView } from './helpers/MultiViewOptions';
import { render_overlay } from './helpers/Overlay';
import { get_property_values } from './helpers/ResponsiveOptions';
import * as sticky_options from './helpers/StickyOptions';

// The settings render() prints with generate_styles() (the masonry tiles' background, the overlay's icon and background colors,
// the hover icon's font: only with the overlay) and the images' own CSS filters and blend mode (child_*), which render() passes
// generate_css_filters() for the module's image selector: any value and any variant.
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
const get_no_results_template = async (heading_tag: string) => (await no_results_php()).replace('<h1 class="not-found-title">', `<${heading_tag} class="not-found-title">`)
	.replace('</h1>', `</${heading_tag}>`);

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
			if (post.post_excerpt !== '' && post.post_excerpt !== '0' && use_manual_excerpt !== 'off') return apply_filters(wp, 'the_excerpt', await get_the_excerpt(wp, post));
			// truncate_post() is given the setting as it is, compares it with the text's length and adds 1 to it: with PHP 8, a value
			// that is not a whole number compares as a string, warns, or stops the page (a TypeError, for a non-numeric one).
			if (!/^\d+$/.test(excerpt_length)) throw new Error(`BINA's [et_pb_blog] excerpt_length="${excerpt_length}" (not a whole number: PHP's string comparison, warning or TypeError in truncate_post()) is not ported yet.`);
			const amount = Number(excerpt_length);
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
	const { fullwidth, posts_number, include_categories, show_author, show_date, show_categories, show_comments, offset_number, use_overlay } = el.props;
	let background_layout = el.props.background_layout;
	const hover_icon = el.props.hover_icon;
	const hover_icon_values = get_property_values(el.props, 'hover_icon');
	const hover_icon_tablet = hover_icon_values.tablet ?? '';
	const hover_icon_phone = hover_icon_values.phone ?? '';
	const hover_icon_sticky = sticky_options.get_value('hover_icon', el.props) ?? '';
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
		overlay_output = render_overlay({ icon: hover_icon, icon_tablet: hover_icon_tablet, icon_phone: hover_icon_phone, icon_sticky: hover_icon_sticky });
		// Overlay Icon Styles.
		await generate_styles(wp, el, { hover: false, utility_arg: 'icon_font_family', render_slug, base_attr_name: 'hover_icon', important: true, selector: '%%order_class%% .et_overlay:before', processor: 'process_extended_icon' });
	}
	const overlay_class = use_overlay === 'on' ? ' et_pb_has_overlay' : '';
	if (fullwidth !== 'on') {
		wp_enqueue_script(wp, 'salvattore');
		background_layout = 'light';
	}
	// ($wp_query: an empty query when there is no main one, as on a REST request)
	const main_query = wp.globals.wp_query ?? empty_wp_query();
	const args: QV = { posts_per_page: php_intval(posts_number), post_status: ['publish', 'private', 'inherit'], perm: 'readable', post_type };
	const et_paged = Number(main_query.is_front_page ? main_query.query_vars.page : main_query.query_vars.paged) || 0;
	args.cat = (await filter_include_categories(wp, include_categories)).join(',');
	args.paged = et_paged;
	if (offset_number !== '' && offset_number !== '0') {
		if (et_paged > 1) throw new Error("BINA's Blog module pages with an offset are not ported yet.");
		args.offset = php_intval(offset_number);
	}
	const main_query_post = main_query.post_count ? main_query.posts[0] : null; // ET_Post_Stack::get_main_post()
	if (main_query_post && main_query.is_singular) args.post__not_in = [main_query_post.ID];
	// Images: Add CSS Filters and Mix Blend Mode rules (if set)
	add_classname(el, generate_css_filters(wp, el, render_slug, 'child_', '%%order_class%% img, %%order_class%% .et_pb_slides, %%order_class%% .et_pb_video_overlay'));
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
			query.found_posts = Math.max(0, query.found_posts - php_intval(offset_number));
			const number = php_intval(posts_number);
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
	const data_background_layout = get_background_layout_attrs({ ...el.props, background_layout });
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
		background_layout: ['light', 'dark'],
	},
	defaults: {
		fullwidth: 'on', use_current_loop: 'off', post_type: 'post', posts_number: '10', include_categories: '', meta_date: 'M j, Y', show_thumbnail: 'on',
		show_content: 'off', use_manual_excerpt: 'on', excerpt_length: '270', show_more: 'off', show_author: 'on', show_date: 'on', show_categories: 'on',
		show_comments: 'off', show_excerpt: 'on', show_pagination: 'on', offset_number: '0', use_overlay: 'off', overlay_icon_color: '', hover_overlay_color: '',
		hover_icon: '', masonry_tile_background_color: '', header_level: 'h2', background_layout: 'light', text_orientation: '', module_id: '',
	},
}), THEME);
