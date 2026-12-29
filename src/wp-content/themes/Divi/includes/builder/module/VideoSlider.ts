// ← wp-content/themes/Divi/includes/builder/module/VideoSlider.php and VideoSliderItem.php: the Video Slider module and its videos
// (et_pb_video_slider_item): video files (src, src_webm: the browser's own <video> player, Divi's markup) or a YouTube / Vimeo
// URL (the provider's oEmbed iframe and its thumbnail, et_builder_get_oembed) and an overlay image_src per view, the slider's
// arrows, thumbnails, image overlay and controls' color, the play icons, their colors and sizes and the thumbnails' overlay
// color.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr } from '../../../../../../html';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { wp_enqueue_script, wp_enqueue_style } from '../../../../../../wp-includes/class-wp-scripts';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, background_mask, background_pattern, builder_state, generate_styles, get_parallax_image_background, add_classname, is_inside_sticky_module, module_classname,
	module_id, remove_classname, video_background, type Element,
	php_intval,
} from '../class-et-builder-element';
import { can_post } from '../../../../../../wp-includes/capabilities';
import { get_post } from '../../../../../../wp-includes/post';
import { et_builder_parse_dynamic_content, get_the_ID } from '../feature/dynamic-content';
import {
	add_et_pb_video_oembed_data_parse, et_builder_get_oembed, et_pb_check_oembed_provider, et_pb_normalize_youtube_url, et_pb_set_video_oembed_thumbnail_resolution, et_pb_validate_youtube_url,
	remove_et_pb_video_oembed_data_parse,
} from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, get_modes, get_value, get_values, render_attrs, render_element, set_custom_prop, type Values } from './helpers/MultiViewOptions';

// PHP's truthiness of a view's value (null: none).
const php_truthy = (v: string | undefined) => v !== undefined && v !== '' && v !== '0';
import * as sticky_options from './helpers/StickyOptions';

// What the slider passes its videos (global $et_pb_slider_image_overlay: its values per view; $et_pb_video_slider_sticky).
const video_slider_globals = (wp: WP) => builder_state(wp).globals as { et_pb_slider_image_overlay?: Values; et_pb_video_slider_sticky?: boolean };

// @ports wp-content/themes/Divi/includes/builder/module/VideoSlider.php ET_Builder_Module_Video_Slider::before_render 4.27.6
function before_render(wp: WP, el: Element) {
	video_slider_globals(wp).et_pb_slider_image_overlay = get_values(et_pb_multi_view_options(el), 'show_image_overlay');
	video_slider_globals(wp).et_pb_video_slider_sticky = sticky_options.is_sticky_module(el.props, is_inside_sticky_module(wp));
}

// @ports wp-content/themes/Divi/includes/builder/module/VideoSlider.php ET_Builder_Module_Video_Slider::render 4.27.6 (default
// settings and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const { show_arrows, show_thumbnails, controls_color } = el.props;
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// Play Icon color.
	await generate_styles(wp, el, {
		base_attr_name: 'play_icon_color', selector: '%%order_class%% .et_pb_video_play, %%order_class%% .et_pb_carousel .et_pb_video_play', hover_pseudo_selector_location: 'suffix',
		sticky_pseudo_selector_location: 'prefix', css_property: 'color', important: true, render_slug, type: 'color',
	});
	await generate_styles(wp, el, {
		utility_arg: 'icon_font_family_and_content', render_slug, base_attr_name: 'font_icon', important: true,
		selector: '%%order_class%% .et_pb_video_play:before, %%order_class%% .et_pb_carousel .et_pb_video_play:before', processor: 'process_extended_icon',
	});
	// Icon Size.
	if (el.props.use_icon_font_size !== 'off') {
		// Icon Font Size.
		await generate_styles(wp, el, {
			base_attr_name: 'icon_font_size', selector: '%%order_class%% .et_pb_video_wrap .et_pb_video_play, %%order_class%% .et_pb_video_wrap .et_pb_carousel .et_pb_video_play',
			hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix', render_slug, type: 'range', processor: 'process_overlay_icon_font_size',
		});
	}
	await generate_styles(wp, el, {
		hover: false, base_attr_name: 'thumbnail_overlay_color',
		selector: '%%order_class%% .et_pb_carousel_item .et_pb_video_overlay_hover:hover, %%order_class%%.et_pb_video_slider .et_pb_slider:hover .et_pb_video_overlay_hover, %%order_class%% .et_pb_carousel_item.et-pb-active-control .et_pb_video_overlay_hover',
		sticky_pseudo_selector_location: 'prefix', css_property: 'background-color', render_slug, type: 'color',
	});
	const multi_view = et_pb_multi_view_options(el);
	let slider_classname = '';
	slider_classname += show_arrows === 'off' ? ' et_pb_slider_no_arrows' : '';
	slider_classname += show_thumbnails === 'on' ? ' et_pb_slider_carousel et_pb_slider_no_pagination' : '';
	slider_classname += show_thumbnails === 'off' ? ' et_pb_slider_dots' : '';
	slider_classname += ` et_pb_controls_${controls_color}`;
	const multi_view_data_attr = await render_attrs(wp, multi_view, { classes: { et_pb_slider_no_arrows: { show_arrows: 'off' }, et_pb_slider_carousel: { show_thumbnails: 'on' }, et_pb_slider_no_pagination: { show_thumbnails: 'on' }, et_pb_slider_dots: { show_thumbnails: 'off' } } });
	return `<div${module_id(el)} class="${module_classname(el)}">
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				<div class="et_pb_slider et_pb_preload${esc_attr(slider_classname)}"${multi_view_data_attr}>
					<div class="et_pb_slides">
						${el.content}
					</div>
				</div>
			</div>
			`;
}

const ON_OFF = ['on', 'off'];

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_video_slider', (wp, atts, content) => _render(wp, 'et_pb_video_slider', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { show_image_overlay: ON_OFF, show_arrows: ON_OFF, show_thumbnails: ON_OFF, play_icon_color: null, thumbnail_overlay_color: null, controls_color: ['light', 'dark'] },
	// The colors through generate_styles: their tablet, phone, hover and sticky values print (the overlay color: no hover).
	responsive: ['play_icon_color', 'thumbnail_overlay_color'], hover: ['play_icon_color'], sticky: ['play_icon_color', 'thumbnail_overlay_color'],
	defaults: {
		show_image_overlay: 'off', show_arrows: 'on', show_thumbnails: 'on', play_icon_color: '', font_icon: '', use_icon_font_size: 'off', icon_font_size: '',
		thumbnail_overlay_color: '', controls_color: '', module_id: '',
	},
	before_render,
}), THEME);

// @ports wp-content/themes/Divi/includes/builder/module/VideoSliderItem.php ET_Builder_Module_Video_Slider_Item::get_video 4.27.6
// The video: an oEmbed provider's embed for its URL (false: none), or the browser's player for video files.
async function get_video(wp: WP, args: { src: string; src_webm: string }): Promise<string | false> {
	let video_src: string | false = '';
	if (et_pb_check_oembed_provider(wp, esc_url(args.src)) !== false) {
		video_src = await et_builder_get_oembed(wp, esc_url(args.src));
	} else if (et_pb_validate_youtube_url(esc_url(args.src)) !== false) {
		args.src = et_pb_normalize_youtube_url(esc_url(args.src));
		video_src = await et_builder_get_oembed(wp, esc_url(args.src));
	} else {
		video_src = `
				 <video controls>
					 ${args.src !== '' ? `<source type="video/mp4" src="${esc_url(args.src)}" />` : ''}
					 ${args.src_webm !== '' ? `<source type="video/webm" src="${esc_url(args.src_webm)}" />` : ''}
				 </video>`;
		wp_enqueue_style(wp, 'wp-mediaelement');
		wp_enqueue_script(wp, 'wp-mediaelement');
	}
	return video_src;
}

// The oEmbed thumbnail of a URL: et_builder_get_oembed( $src, 'image' ) with et_pb_video_oembed_data_parse on.
async function oembed_image(wp: WP, src: string): Promise<string | false> {
	add_et_pb_video_oembed_data_parse(wp);
	// Save thumbnail.
	const thumbnail_track_output = await et_builder_get_oembed(wp, esc_url(src), 'image', true);
	// Set back to normal.
	remove_et_pb_video_oembed_data_parse(wp);
	return thumbnail_track_output;
}

// @ports wp-content/themes/Divi/includes/builder/module/VideoSliderItem.php ET_Builder_Module_Video_Slider_Item::resolve_oembed_thumbnail 4.27.6
// A dynamic thumbnail (@ET-DC@…), resolved for a user who may edit the post.
async function resolve_oembed_thumbnail(wp: WP, src: string, post_id: number): Promise<string> {
	const dynamic_value = et_builder_parse_dynamic_content(src);
	const post = dynamic_value.is_dynamic() ? await get_post(wp, post_id) : null;
	if (post && await can_post(wp, post, 'edit')) return dynamic_value.resolve(wp, post_id); // current_user_can( 'edit_post', $post_id )
	return src;
}

// @ports wp-content/themes/Divi/includes/builder/module/VideoSliderItem.php ET_Builder_Module_Video_Slider_Item::get_oembed_thumbnail 4.27.6
// The thumbnail: image_src (in YouTube's high resolution when there is one), or the oEmbed provider's for the URL; also the
// Visual Builder's computed field (the post: current_page's, else the main post, self::get_current_post_id()).
export async function get_oembed_thumbnail(wp: WP, args: Record<string, unknown> = {}, _conditional_tags: Record<string, unknown> = {}, current_page: Record<string, unknown> = {}): Promise<string | false> {
	const post_id = 'id' in current_page ? php_intval(current_page.id) : get_the_ID(wp);
	const a = { image_src: '', src: '', ...args } as Record<string, string>; // wp_parse_args()
	if (a.image_src !== '') return et_pb_set_video_oembed_thumbnail_resolution(wp, await resolve_oembed_thumbnail(wp, a.image_src, post_id), 'high');
	if (et_pb_check_oembed_provider(wp, esc_url(a.src)) !== false) return oembed_image(wp, a.src);
	if (et_pb_validate_youtube_url(esc_url(a.src)) !== false) return oembed_image(wp, et_pb_normalize_youtube_url(esc_url(a.src)));
	return '';
}

// @ports wp-content/themes/Divi/includes/builder/module/VideoSliderItem.php ET_Builder_Module_Video_Slider_Item::is_oembed 4.27.6
// The oEmbed provider of the URL (a YouTube URL normalised first), false for none: the Visual Builder's computed field.
export function is_oembed(wp: WP, args: Record<string, unknown> = {}): string | false {
	// (its defaults are array( 'src' ): no src key, which wp_parse_args() then leaves unset: null, '' once escaped)
	let src = String(args.src ?? '');
	if (et_pb_validate_youtube_url(esc_url(src)) !== false) src = et_pb_normalize_youtube_url(esc_url(src));
	return et_pb_check_oembed_provider(wp, esc_url(src));
}

// @ports wp-content/themes/Divi/includes/builder/module/VideoSliderItem.php ET_Builder_Module_Video_Slider_Item::get_oembed 4.27.6
// The URL's oEmbed, as a thumbnail ('image' group), the Visual Builder's computed field.
export async function get_oembed(wp: WP, args: Record<string, unknown> = {}): Promise<string | false> {
	let src = String(args.src ?? '');
	if (et_pb_validate_youtube_url(esc_url(src)) !== false) src = et_pb_normalize_youtube_url(esc_url(src));
	// Save thumbnail.
	return et_builder_get_oembed(wp, esc_url(src), 'image', true);
}

// @ports wp-content/themes/Divi/includes/builder/module/VideoSliderItem.php ET_Builder_Module_Video_Slider_Item::render 4.27.6
// (default settings and the main attributes: see the top of this file)
async function render_item(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	set_custom_prop(multi_view, 'show_image_overlay', video_slider_globals(wp).et_pb_slider_image_overlay ?? '');
	// Play Icon color.
	await generate_styles(wp, el, { base_attr_name: 'play_icon_color', selector: '%%order_class%%.et_pb_slide .et_pb_video_play', hover_pseudo_selector_location: 'suffix',
		sticky_pseudo_selector_location: 'prefix', css_property: 'color', important: true, render_slug, type: 'color' });
	// The play icon's font and size.
	await generate_styles(wp, el, {
		utility_arg: 'icon_font_family_and_content', render_slug, base_attr_name: 'font_icon', important: true, selector: '%%order_class%%.et_pb_slide .et_pb_video_play:before',
		processor: 'process_extended_icon',
	});
	// Icon Size.
	if (el.props.use_icon_font_size !== 'off') {
		// Icon Font Size.
		await generate_styles(wp, el, {
			base_attr_name: 'icon_font_size', selector: '.et_pb_video_slider %%order_class%%.et_pb_slide .et_pb_video_wrap .et_pb_video_overlay .et_pb_video_play',
			hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix', render_slug, type: 'range',
			is_sticky_module: !!video_slider_globals(wp).et_pb_video_slider_sticky, processor: 'process_overlay_icon_font_size',
		});
	}
	// (each view's values: a view without its own has none, null in PHP; the loop leaves the last view's, hover, for below)
	let src: string | undefined, src_webm: string | undefined, image_src: string | undefined;
	const video_srcs: Values = {}, image_srcs: Values = {};
	// (false: the provider gave none; the multi view's value is then false, which prints as '' but is not '')
	let image_srcs_desktop: string | false | undefined;
	for (const mode of get_modes()) {
		src = get_values(multi_view, 'src')[mode];
		src_webm = get_values(multi_view, 'src_webm')[mode];
		image_src = get_values(multi_view, 'image_src')[mode];
		if (php_truthy(src) || php_truthy(src_webm)) video_srcs[mode] = (await get_video(wp, { src: src ?? '', src_webm: src_webm ?? '' })) || '';
		if (php_truthy(src) || php_truthy(image_src)) {
			const thumbnail = await get_oembed_thumbnail(wp, { src: src ?? '', image_src: image_src ?? '' });
			if (mode === 'desktop') image_srcs_desktop = thumbnail;
			image_srcs[mode] = thumbnail || '';
		}
	}
	if (Object.keys(video_srcs).length) set_custom_prop(multi_view, 'video_srcs', video_srcs);
	if (Object.keys(image_srcs).length) set_custom_prop(multi_view, 'image_srcs', image_srcs);
	const video_src = await render_element(wp, multi_view, { tag: 'div', content: '{{video_srcs}}', attrs: { class: 'et_pb_video_box' } });
	const video_overlay = await render_element(wp, multi_view, {
		tag: 'div', content: '<div class="et_pb_video_overlay_hover"><a href="#" class="et_pb_video_play"></a></div>', attrs: { class: 'et_pb_video_overlay' },
		styles: { 'background-image': 'url({{image_srcs}})' }, visibility: { show_image_overlay: 'on' },
	});
	const video_output = await render_element(wp, multi_view, { tag: 'div', content: `${video_src}${video_overlay}`, attrs: { class: 'et_pb_video_wrap' }, required: 'video_srcs' });
	// (the thumbnail track's and the overlay's image, which the output does not use: the same calls, answered from the caches)
	if (image_src !== '') {
		if (image_src !== undefined) await et_pb_set_video_oembed_thumbnail_resolution(wp, image_src, 'high');
	} else if (et_pb_check_oembed_provider(wp, esc_url(src ?? '')) !== false) {
		await oembed_image(wp, src ?? '');
	} else if (et_pb_validate_youtube_url(esc_url(src ?? '')) !== false) {
		src = et_pb_normalize_youtube_url(esc_url(src ?? ''));
		await oembed_image(wp, src);
	}
	// Module classnames
	add_classname(el, ['et_pb_slide']);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	// Remove automatically added classnames.
	remove_classname(el, ['et_pb_module', render_slug]);
	const data_background_layout = get_background_layout_attrs(el.props);
	const multi_view_image_srcs_data_attr = await render_attrs(wp, multi_view, { attrs: { 'data-image': '{{image_srcs}}' } });
	const image_srcs_value = image_srcs_desktop === false ? false : get_value(multi_view, 'image_srcs');
	return `<div class="${module_classname(el)}"${image_srcs_value !== '' ? ` data-image="${esc_attr(image_srcs_value || '')}"` : ''}${data_background_layout}${multi_view_image_srcs_data_attr}>
				${video_output !== '' ? video_output : ''}
			</div>
			`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders (the arrows' color, background_layout, keeps
// its default on a child: default_on_child).
add_shortcode('et_pb_video_slider_item', (wp, atts, content) => _render(wp, 'et_pb_video_slider_item', atts, content ?? '', render_item, {
	is_structure_element: false, child: true,
	allowed: { admin_title: null, src: null, src_webm: null, image_src: null, play_icon_color: null },
	// (the sources per view: the multi view data, MULTI_VIEW_FIELDS)
	responsive: ['play_icon_color'], hover: ['play_icon_color'], sticky: ['play_icon_color'],
	defaults: { admin_title: '', src: '', src_webm: '', image_src: '', play_icon_color: '', use_icon_font_size: 'off', icon_font_size: '', font_icon: '', background_layout: 'dark' },
}), THEME);
