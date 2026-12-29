// ← wp-content/themes/Divi/includes/builder/module/PostSlider.php and FullwidthPostSlider.php: the Post Slider modules, the site's
// posts as slides (their title, meta, excerpt and read more button). Ported with their default settings (the accent color
// background, the background overlay, light centered text) and their main attributes (posts_number, include_categories, orderby,
// offset_number, the elements shown, more_text, excerpt_length, use_manual_excerpt, header_level, the slider's arrows, controls
// and rotation): standard excerpts, the featured images (the slide background, or the_post_thumbnail beside, above or below
// the text, or a parallax background), one value for every device. Throws: the post content, manual excerpts, the current
// loop, a random order, text overlays and custom buttons.
import type { WP } from '../../../../../../wp-settings';
import { esc_html } from '../../../../../../html';
import { empty_wp_query, new_wp_query, wp_post_json, wp_query_json, type Post, type QV, type WP_Query } from '../../../../../../wp-includes/class-wp-query';
import { get_the_category_list } from '../../../../../../wp-includes/category-template';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { number_format_i18n } from '../../../../../../wp-includes/functions';
import { get_the_date } from '../../../../../../wp-includes/general-template';
import { get_author_posts_url, get_permalink } from '../../../../../../wp-includes/link-template';
import { get_term_link, get_the_terms } from '../../../../../../wp-includes/taxonomy';
import { get_user_by } from '../../../../../../wp-includes/user';
import { apply_the_content, get_the_excerpt, get_the_title } from '../../../../../../wp-includes/post-template';
import { get_post_thumbnail_id, get_the_post_thumbnail, has_post_thumbnail } from '../../../../../../wp-includes/post-thumbnail-template';
import { get_post, wp_get_attachment_url } from '../../../../../../wp-includes/post';
import { add_shortcode, strip_shortcodes, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { et_get_safe_localization } from '../../../core/functions';
import { et_comment_count, php_empty, truncate_post } from '../../../epanel/custom_functions';
import { no_results_php } from '../../navigation';
import {
	_render, add_classname, background_mask, background_pattern, builder_state, generate_css_filters, generate_image_css_filters, generate_styles, get_parallax_image_background, module_classname,
	module_id, php_intval, render_button, video_background, type Element,
} from '../class-et-builder-element';
import { et_builder_accent_color, et_pb_get_the_author_posts_link, et_pb_process_header_level, et_strip_shortcodes } from '../functions';
import { get_gradient_properties, get_gradient_style, reapply_module_background_on_slide } from './helpers/Background';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, get_value, has_value, render_attrs, render_element, set_custom_prop, type FilterArgs, type MultiView } from './helpers/MultiViewOptions';
import { filter_include_categories, get_no_results_template, is_processing_computed_prop } from './Blog';

// ET_Builder_Element::HIDE_ON_MOBILE
const HIDE_ON_MOBILE = 'et-hide-mobile';

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Slider.php ET_Builder_Module_Helper_Slider::get_arrows_selector 4.27.6
export const get_arrows_selector = (prefix = '%%order_class%%') => [`${prefix} .et-pb-slider-arrows .et-pb-arrow-prev`, `${prefix} .et-pb-slider-arrows .et-pb-arrow-next`].join(',');
// @ports wp-content/themes/Divi/includes/builder/module/helpers/Slider.php ET_Builder_Module_Helper_Slider::get_dots_selector 4.27.6
export const get_dots_selector = (prefix = '%%order_class%%') => `${prefix} .et-pb-controllers a, ${prefix} .et-pb-controllers .et-pb-active-control`;

// A post of the slider's query, with what get_blog_posts() adds to it (its post_content: the slide's content).
type SlidePost = Post & {
	has_post_thumbnail: boolean; post_thumbnail: string; post_featured_image: string; post_permalink: string; post_author_url: string; post_author_name: string;
	post_date_readable: string; categories: { id: number; label: string; permalink: string }[]; post_comment_popup: string; internal_styles?: string;
};

// @ports wp-content/themes/Divi/includes/builder/module/PostSlider.php ET_Builder_Module_Post_Slider::get_blog_posts 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthPostSlider.php ET_Builder_Module_Fullwidth_Post_Slider::get_blog_posts 4.27.6
// (excerpts: content_source on or both throws; a random order throws)
// The slider's query and its posts with what the slides show; for the Visual Builder's computed field (an ajax request), each
// post's internal styles, and without posts the "No Results" template ('' while a Post Slider renders a post that has one).
export async function get_blog_posts(wp: WP, fullwidth: boolean, args: Record<string, unknown> = {}, _conditional_tags: Record<string, unknown> = {}, _current_page: Record<string, unknown> = {}, is_ajax_request = true):
	Promise<{ query: WP_Query; posts: SlidePost[] } | { posts: string } | ''> {
	const s = builder_state(wp);
	// We are trying to render a Post Slider module while a Post Slider module is already being rendered (an infinite recursion).
	if (!fullwidth && s.globals.post_slider_rendering) return '';
	const defaults: Record<string, string> = {
		use_current_loop: 'off', posts_number: '', include_categories: '', orderby: '', content_source: '', use_manual_excerpt: '', excerpt_length: '', offset_number: '',
	};
	const a = { ...defaults, ...args } as Record<string, string>; // wp_parse_args()
	// Include query args that we don't control.
	const query_args: QV = {
		...Object.fromEntries(Object.entries(a).filter(([k]) => !(k in defaults))),
		posts_per_page: php_intval(a.posts_number), post_status: ['publish', 'private'], perm: 'readable',
	};
	if (a.use_current_loop === 'on') {
		// Reset loop-affecting values to their defaults to simulate the current loop.
		for (const key of ['include_categories', 'orderby']) a[key] = defaults[key];
	}
	if (a.include_categories !== '') query_args.cat = a.include_categories;
	// WP_Query doesn't return sticky posts when it performed via Ajax: et_is_home (pre_get_posts sets is_home with it, as on
	// the front end without categories).
	if (php_empty(query_args.cat)) query_args.et_is_home = true;
	if (a.orderby !== 'date_desc') {
		if (a.orderby === 'date_asc') Object.assign(query_args, { orderby: 'date', order: 'ASC' });
		else if (a.orderby === 'title_asc') Object.assign(query_args, { orderby: 'title', order: 'ASC' });
		else if (a.orderby === 'title_desc') Object.assign(query_args, { orderby: 'title', order: 'DESC' });
		else if (a.orderby === 'rand') throw new Error("BINA's Post Slider modules ordered at random are not ported yet.");
	}
	// global $paged: 0 outside the main query's pages (Offset + pagination don't play well: manual offset calculation).
	if (a.offset_number !== '' && !php_empty(a.offset_number)) query_args.offset = php_intval(a.offset_number);
	if (!fullwidth) {
		// ET_Post_Stack::get_main_post(): the main query's post, left out on its own page (none in admin-ajax.php).
		const main_query = wp.globals.wp_query;
		const main_query_post = main_query?.post_count ? main_query.posts[0] : null;
		if (main_query_post && main_query!.is_singular && !('post__not_in' in query_args)) query_args.post__not_in = [main_query_post.ID];
	}
	if (a.content_source === 'on' || a.content_source === 'both') throw new Error(`BINA's Post Slider modules showing the post content (content_source="${a.content_source}") are not ported yet.`);
	const query = await new_wp_query(wp, query_args);
	// Turn page's $wp_query into this module's query (the loop below sets the global post).
	const stash = { wp_query: wp.globals.wp_query, post: wp.globals.post };
	if (!fullwidth) s.globals.post_slider_rendering = true;
	const posts: SlidePost[] = [];
	try {
		wp.globals.wp_query = query;
		for (const post of query.posts) {
			wp.globals.post = post; // $query->the_post(), ET_Post_Stack::replace()
			const categories: SlidePost['categories'] = [];
			for (const category of (await get_the_terms(wp, [post.ID], 'category')).get(post.ID) ?? []) {
				categories.push({ id: category.term_id, label: category.name, permalink: await get_term_link(wp, category) });
			}
			const has_thumbnail = await has_post_thumbnail(wp, post.ID);
			const thumbnail = has_thumbnail ? await get_post(wp, await get_post_thumbnail_id(wp, post.ID)) : null;
			const author = await get_user_by(wp.db, 'id', Number(post.post_author));
			const count = await et_comment_count(wp, post); // (get_comments_number(), Divi's filter on it)
			// has_excerpt(): a manual excerpt, through the_content (not the Divi Builder plugin)
			const post_content = !php_empty(post.post_excerpt) && a.use_manual_excerpt !== 'off'
				? await apply_the_content(wp, et_strip_shortcodes(wp, await get_the_excerpt(wp, post), true))
				: await strip_shortcodes(wp, await truncate_post(wp, php_intval(a.excerpt_length), true));
			posts.push({
				...post, post_content, has_post_thumbnail: has_thumbnail, post_thumbnail: has_thumbnail ? await get_the_post_thumbnail(wp, post) : '',
				post_featured_image: thumbnail ? esc_url((await wp_get_attachment_url(wp, thumbnail)) || '') : '', post_permalink: get_permalink(wp, post),
				post_author_url: author ? get_author_posts_url(wp, author) : '', post_author_name: author?.display_name ?? '', post_date_readable: get_the_date(wp, '', post),
				categories, post_comment_popup: esc_html((count === 1 ? '%s Comment' : '%s Comments').replace('%s', number_format_i18n(count))),
				// (the internal styles of the modules the content renders: an excerpt renders none)
				...(is_ajax_request ? { internal_styles: '' } : {}),
			});
		}
	} finally {
		Object.assign(wp.globals, stash);
		if (!fullwidth) s.globals.post_slider_rendering = false;
	}
	if (!posts.length && is_processing_computed_prop(wp)) {
		// This is for the VB
		return { posts: `<div class="${fullwidth ? 'et_pb_row ' : ''}et_pb_no_results">${await get_no_results_template()}</div>` };
	}
	return { query, posts };
}

// get_blog_posts() as the Visual Builder's computed field: the query as json_encode() prints the WP_Query, its posts with what
// get_blog_posts() added (post_content in its place), or the "No Results" array.
export async function get_blog_posts_computed(wp: WP, fullwidth: boolean, args: Record<string, unknown>, conditional_tags: Record<string, unknown>, current_page: Record<string, unknown>) {
	const result = await get_blog_posts(wp, fullwidth, args, conditional_tags, current_page);
	if (result === '' || !('query' in result)) return result;
	const posts = result.posts.map(({ has_post_thumbnail: has, post_thumbnail, post_featured_image, post_permalink, post_author_url, post_author_name, post_date_readable, categories, post_comment_popup, internal_styles, ...post }) => ({
		...wp_post_json(post as Post), has_post_thumbnail: has, post_thumbnail, post_featured_image, post_permalink, post_author_url, post_author_name, post_date_readable,
		categories, post_comment_popup, ...(internal_styles !== undefined ? { internal_styles } : {}),
	}));
	return wp_query_json(wp, result.query, { posts, global_query: true });
}

// @ports wp-content/themes/Divi/includes/builder/module/PostSlider.php ET_Builder_Module_Post_Slider::multi_view_filter_value 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthPostSlider.php ET_Builder_Module_Fullwidth_Post_Slider::multi_view_filter_value 4.27.6
// (the slide content: excerpts only, content_source_both is false)
function filter_value(raw_value: string, args: FilterArgs, mv: MultiView): string {
	if (args.name === 'content_source') return get_value(mv, 'post_content');
	return raw_value;
}

// @ports wp-content/themes/Divi/includes/builder/module/PostSlider.php ET_Builder_Module_Post_Slider::render 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthPostSlider.php ET_Builder_Module_Fullwidth_Post_Slider::render 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/PostSlider.php ET_Builder_Module_Post_Slider::inner_shadow_back_compatibility 4.27.6
// (a builder version from 3.0.99 on: nothing; default settings and the main attributes: see the top of this file)
function make_render(fullwidth: boolean) {
	return async (wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> => {
		const s = builder_state(wp);
		const rendering_key = fullwidth ? 'fullwidth_post_slider_rendering' : 'post_slider_rendering';
		// A Post Slider inside a post this Post Slider renders: an infinite recursion.
		if (!fullwidth && s.globals[rendering_key]) return '';
		const multi_view = et_pb_multi_view_options(el, filter_value);
		const { show_arrows, show_pagination, auto, auto_speed, auto_ignore_hover, show_content_on_mobile, show_cta_on_mobile, show_image_video_mobile, posts_number,
			include_categories, more_text, image_placement, use_bg_overlay, orderby, use_manual_excerpt, button_rel, header_level, offset_number, excerpt_length, parallax, parallax_method,
			background_blend = '' } = el.props;
		const use_gradient_options = el.props.use_background_color_gradient;
		const gradient_overlays_image = el.props.background_color_gradient_overlays_image;
		const gradient_properties = get_gradient_properties(el.props, 'background', '');
		const background_gradient_style = get_gradient_style(wp, gradient_properties);
		let is_gradient_on = false;
		if (use_gradient_options === 'on' && gradient_overlays_image === 'on' && parallax === 'on') is_gradient_on = background_gradient_style !== '';
		if (use_bg_overlay === 'on') {
			// Background Overlay color: no value with default settings.
			await generate_styles(wp, el, { base_attr_name: 'bg_overlay_color', selector: '%%order_class%% .et_pb_slide .et_pb_slide_overlay_container', css_property: 'background-color', render_slug, type: 'color' });
		}
		// Text Overlay Border Radius, Arrow Custom Color, Dot Navigation Custom Color: no values with default settings.
		await generate_styles(wp, el, { hover: false, base_attr_name: 'text_border_radius', selector: '%%order_class%%.et_pb_slider_with_text_overlay .et_pb_text_overlay_wrapper', css_property: 'border-radius', render_slug, type: 'range' });
		await generate_styles(wp, el, { base_attr_name: 'arrows_custom_color', selector: get_arrows_selector(), css_property: 'color', render_slug, type: 'color' });
		await generate_styles(wp, el, { base_attr_name: 'dot_nav_custom_color', selector: get_dots_selector(), css_property: 'background-color', render_slug, type: 'color' });
		const video = await video_background(wp, el);
		const parallax_image_background = await get_parallax_image_background(wp, el);
		const is_show_image = has_value(multi_view, 'show_image', 'on');
		const is_show_meta = has_value(multi_view, 'show_meta', 'on');
		const multi_view_attrs_show_meta = await render_attrs(wp, multi_view, { visibility: { show_meta: 'on' } });
		const multi_view_attrs_show_image = await render_attrs(wp, multi_view, { visibility: { show_image: 'on' } });
		// Background layout class names.
		const background_layout_class_names = get_background_layout_class(el.props);
		const args: Record<string, unknown> = { posts_number, include_categories: (await filter_include_categories(wp, include_categories)).join(','), orderby, content_source: el.props.content_source, use_manual_excerpt, excerpt_length, offset_number };
		if (!fullwidth) {
			// ET_Post_Stack::get_main_post(): the main query's post, left out on its own page.
			const main_query = wp.globals.wp_query ?? empty_wp_query();
			const main_query_post = main_query.post_count ? main_query.posts[0] : null;
			if (main_query_post && main_query.is_singular) args.post__not_in = [main_query_post.ID];
		}
		const result = await get_blog_posts(wp, fullwidth, args, {}, {}, false);
		const posts = result !== '' && 'query' in result ? result.posts : [];
		if (!fullwidth) s.globals[rendering_key] = true;
		let content = '';
		const stash_post = wp.globals.post;
		try {
			for (const post of posts) {
				wp.globals.post = post; // $query->the_post(), ET_Post_Stack::replace()
				const has_thumbnail = post.has_post_thumbnail;
				set_custom_prop(multi_view, 'post_content', post.post_content);
				let slide_class = el.props.show_image !== 'off' && ['left', 'right'].includes(image_placement) && has_thumbnail ? ' et_pb_slide_with_image et_pb_media_alignment_center' : '';
				slide_class += el.props.show_image !== 'off' && !has_thumbnail ? ' et_pb_slide_with_no_image' : '';
				slide_class += ` ${background_layout_class_names.join(' ')}`;
				// Reapply module background on slide item with featured image
				slide_class += ` et_pb_post_slide-${post.ID}`;
				await reapply_module_background_on_slide(wp, el, { slide_post_id: post.ID, post_featured_image: post.post_featured_image, render_slug });
				// The wrapper's per-view background image and classes follow show_image's views, which the settings check refuses (not
				// ported): one view, no attributes.
				const multi_view_attrs_wrapper = '';
				const should_apply_bg_image = is_show_image && image_placement === 'background';
				const inline_background = should_apply_bg_image && post.post_featured_image ? `style="background-image: url(${esc_url(post.post_featured_image)});"` : '';
				// The parallax image: the featured image (its per-view styles follow show_image's views, refused: no attributes).
				const multi_view_attrs_parallax_bg = '';
				const gradient = is_gradient_on
					? `<span class="et_parallax_gradient" style="background-image: ${esc_html(background_gradient_style)};${background_blend !== '' && background_blend !== 'normal' ? `mix-blend-mode: ${esc_html(background_blend)};` : ''}"></span>`
					: '';
				const parallax_bg = parallax === 'on' && should_apply_bg_image
					? '\t\t\t\t\t<div class="et_parallax_bg_wrap">\n\t\t\t\t\t\t<div class="et_parallax_bg\n\t\t\t\t\t\t'
						+ `${parallax_method === 'off' ? ' et_pb_parallax_css' : ''}\t\t\t\t\t\t" style="background-image: url(${esc_url(post.post_featured_image)});"${multi_view_attrs_parallax_bg}></div>\n`
						+ `\t\t\t\t\t\t${gradient}\t\t\t\t\t</div>\n\t\t\t\t`
					: '';
				// the_post_thumbnail(): the featured image beside, above or below the text.
				const thumbnail = has_thumbnail && is_show_image && image_placement !== 'background' ? await get_the_post_thumbnail(wp, post) : '';
				const slide_image = `\t\t\t\t\t\t\t<div class="et_pb_slide_image"${multi_view_attrs_show_image}>\n\t\t\t\t\t\t\t\t${thumbnail}\t\t\t\t\t\t\t</div>\n\t\t\t\t\t\t`;
				const level = et_pb_process_header_level(header_level, 'h2');
				let meta = '';
				if (is_show_meta) {
					const count = await et_comment_count(wp, post); // (get_comments_number(), Divi's filter on it)
					meta = `<p class="post-meta"${multi_view_attrs_show_meta}>${et_get_safe_localization(`by <span class="author vcard">${await et_pb_get_the_author_posts_link(wp, post)}</span>`)} | `
						+ `${et_get_safe_localization(`<span class="published">${esc_html(get_the_date(wp, '', post))}</span>`)} | ${await get_the_category_list(wp, post.ID, ', ')} | `
						+ `${esc_html((count === 1 ? '%s Comment' : '%s Comments').replace('%s', number_format_i18n(count)))}</p>`;
				}
				const slide_body = await render_element(wp, multi_view, { tag: 'div', content: '{{content_source}}' });
				const button_classname = ['et_pb_more_button'];
				if (show_cta_on_mobile !== 'on') button_classname.push(HIDE_ON_MOBILE);
				const button = await render_button(wp, {
					button_classname, button_custom: el.props.custom_button, button_rel, button_text: more_text, button_url: get_permalink(wp, post), custom_icon: '',
					display_button: has_value(multi_view, 'show_more_button', 'on') && has_value(multi_view, 'more_text'), 
					multi_view_data: await render_attrs(wp, multi_view, { content: '{{more_text}}', visibility: { more_text: '__not_empty', show_more_button: 'on' } }),
				});
				content += `${fullwidth ? '\t\t\t' : '\t\t\t\t'}<div class="et_pb_slide${slide_class}" ${multi_view_attrs_wrapper} ${inline_background}>\n`
					+ `\t\t\t\t${parallax_bg}`
					+ `\t\t\t\t${use_bg_overlay === 'on' ? '\t\t\t\t\t<div class="et_pb_slide_overlay_container"></div>\n\t\t\t\t' : ''}`
					+ '\t\t\t\t<div class="et_pb_container clearfix">\n\t\t\t\t\t<div class="et_pb_slider_container_inner">\n\t\t\t\t\t\t'
					+ (has_thumbnail && is_show_image && !['background', 'bottom'].includes(image_placement) ? slide_image : '')
					+ '\t\t\t\t\t\t<div class="et_pb_slide_description">\n\t\t\t\t\t\t\t' // (no text overlay)
					+ `\t\t\t\t\t\t\t\t<${level} class="et_pb_slide_title"><a href="${esc_url(get_permalink(wp, post))}">${get_the_title(post, wp)}</a></${level}>\n`
					+ `\t\t\t\t\t\t\t\t<div class="et_pb_slide_content\n\t\t\t\t\t\t\t\t${show_content_on_mobile !== 'on' ? HIDE_ON_MOBILE : ''}\t\t\t\t\t\t\t\t">\n`
					+ `\t\t\t\t\t\t\t\t\t${meta}${slide_body}\t\t\t\t\t\t\t\t</div>\n`
					+ '\t\t\t\t\t\t\t' // (no text overlay)
					+ `\t\t\t\t\t\t\t${button}\t\t\t\t\t\t</div>\n`
					+ '\t\t\t\t\t\t'
					+ (has_thumbnail && is_show_image && image_placement === 'bottom' ? slide_image : '')
					+ '\t\t\t\t\t</div>\n\t\t\t\t</div>\n\t\t\t</div>\n\t\t\t\t';
			}
		} finally {
			wp.globals.post = stash_post; // ET_Post_Stack::reset()
			if (!fullwidth) s.globals[rendering_key] = false;
		}
		if (!content) content = `<div class="${fullwidth ? 'et_pb_row ' : ''}et_pb_no_results">${await no_results_php()}</div>`;
		// Images: Add CSS Filters and Mix Blend Mode rules (if set)
		add_classname(el, generate_image_css_filters(wp, el, render_slug));
		// Module classnames
		add_classname(el, fullwidth ? ['et_pb_slider', 'et_pb_post_slider', `et_pb_post_slider_image_${image_placement}`] : ['et_pb_slider', `et_pb_post_slider_image_${image_placement}`]);
		if (!fullwidth) add_classname(el, 'et_pb_slider_fullwidth_off');
		if (fullwidth ? show_arrows !== 'on' : show_arrows === 'off') add_classname(el, 'et_pb_slider_no_arrows');
		if (fullwidth ? show_pagination !== 'on' : show_pagination === 'off') add_classname(el, 'et_pb_slider_no_pagination');
		if (parallax === 'on') add_classname(el, 'et_pb_slider_parallax');
		if (auto === 'on') add_classname(el, ['et_slider_auto', `et_slider_speed_${auto_speed}`]);
		if (auto_ignore_hover === 'on') add_classname(el, 'et_slider_auto_ignore_hover');
		if (show_image_video_mobile === 'on') add_classname(el, 'et_pb_slider_show_image');
		if (use_bg_overlay === 'on') add_classname(el, 'et_pb_slider_with_overlay');
		const data_background_layout = get_background_layout_attrs(el.props);
		const muti_view_data_attr = await render_attrs(wp, multi_view, { classes: {
			et_pb_slider_no_arrows: { show_arrows: 'off' }, et_pb_slider_no_pagination: { show_pagination: 'off' }, et_pb_post_slider_image_background: { image_placement: 'background' },
			et_pb_post_slider_image_left: { image_placement: 'left' }, et_pb_post_slider_image_right: { image_placement: 'right' }, et_pb_post_slider_image_top: { image_placement: 'top' },
			et_pb_post_slider_image_bottom: { image_placement: 'bottom' },
		} });
		return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}${muti_view_data_attr}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				<div class="et_pb_slides">
					${content}
				</div>
				${''}
			</div>
			`;
	};
}

const ON_OFF = ['on', 'off'];
const ALLOWED: Record<string, string[] | null> = {
	posts_number: null, include_categories: null, orderby: ['date_desc', 'date_asc', 'title_asc', 'title_desc'], show_arrows: ON_OFF, show_pagination: ON_OFF,
	show_more_button: ON_OFF, more_text: null, content_source: ['off'], use_manual_excerpt: ON_OFF, excerpt_length: null, show_meta: ON_OFF, show_image: ON_OFF,
	image_placement: ['background', 'left', 'right', 'top', 'bottom'], use_bg_overlay: ON_OFF, show_content_on_mobile: ON_OFF, show_cta_on_mobile: ON_OFF,
	show_image_video_mobile: ON_OFF, offset_number: null, header_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'], auto: ON_OFF, auto_speed: null, auto_ignore_hover: ON_OFF,
	background_color: null,
};
const DEFAULTS: Record<string, string> = {
	use_current_loop: 'off', posts_number: '', include_categories: '', orderby: 'date_desc', show_arrows: 'on', show_pagination: 'on', show_more_button: 'on',
	more_text: 'Read More', content_source: 'off', use_manual_excerpt: 'on', excerpt_length: '270', show_meta: 'on', show_image: 'on', image_placement: 'background',
	use_bg_overlay: 'on', bg_overlay_color: '', use_text_overlay: '', show_content_on_mobile: 'on', show_cta_on_mobile: 'on', show_image_video_mobile: 'off',
	text_border_radius: '', arrows_custom_color: '', dot_nav_custom_color: '', offset_number: '0', header_level: 'h2', parallax: 'off', parallax_method: 'off', auto: 'off',
	auto_speed: '7000', auto_ignore_hover: 'off', custom_button: 'off', button_rel: '', use_background_color: 'on', text_orientation: 'center', background_layout: 'dark',
	module_id: '',
};
const before_render = (_wp: WP, el: Element) => {
	// (int) casts of the counts: a value PHP would read as another number is not ported.
	for (const key of ['posts_number', 'offset_number', 'excerpt_length']) {
		if (el.props[key] !== '' && !/^\d+$/.test(el.props[key])) throw new Error(`BINA's [${el.slug}] ${key}="${el.props[key]}" is not ported yet.`);
	}
};

// ET_Builder_Element::__construct: the shortcodes, with the attributes BINA renders (the background color's default is the
// accent color, read per request).
add_shortcode('et_pb_post_slider', async (wp, atts, content) => _render(wp, 'et_pb_post_slider', atts, content ?? '', make_render(false), {
	is_structure_element: false, allowed: ALLOWED, before_render,
	defaults: { ...DEFAULTS, background_color: await et_builder_accent_color(wp) },
}), THEME);

add_shortcode('et_pb_fullwidth_post_slider', async (wp, atts, content) => _render(wp, 'et_pb_fullwidth_post_slider', atts, content ?? '', make_render(true), {
	is_structure_element: false, allowed: ALLOWED, before_render,
	defaults: { ...DEFAULTS, background_color: await et_builder_accent_color(wp) },
}), THEME);
