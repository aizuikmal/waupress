// ← wp-content/themes/Divi/includes/builder/module/Image.php: ET_Builder_Module_Image, the Image module. Ported with its
// default settings and its main attributes (src, alt, title_text, url, url_new_window, align) and the overlay of a linked
// image (use_overlay, its colors and hover icon): no lightbox, force fullwidth, bottom space or animation; a media library
// image gets its wp-image class and srcset.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { et_get_attachment_id_by_url } from '../../../core/functions';
import {
	_render, add_classname, background_mask, background_pattern, generate_styles, get_parallax_image_background, module_classname, module_id, port_setting, set_style,
	video_background, type Element,
} from '../class-et-builder-element';
import { et_pb_get_alignment } from '../functions';
import { et_builder_parse_dynamic_content, et_builder_resolve_dynamic_content, get_the_ID } from '../feature/dynamic-content';
import { et_pb_multi_view_options, render_element } from './helpers/MultiViewOptions';
import { generate_responsive_css, get_any_value, get_property_values, is_responsive_enabled } from './helpers/ResponsiveOptions';
import { render_overlay } from './helpers/Overlay';
import * as sticky_options from './helpers/StickyOptions';

// The overlay's settings render() prints (any value, any variant): its icon color, background color and hover icon.
port_setting((name, _field, slug) => slug === 'et_pb_image' && ['overlay_icon_color', 'hover_overlay_color', 'hover_icon'].includes(name));

// @ports wp-content/themes/Divi/includes/builder/module/Image.php ET_Builder_Module_Image::get_alignment 4.27.6
function get_alignment(el: Element, device = 'desktop'): string {
	const is_desktop = device === 'desktop';
	const suffix = !is_desktop ? `_${device}` : '';
	let alignment = is_desktop && el.props.align !== undefined ? el.props.align : '';
	if (!is_desktop && is_responsive_enabled(el.props, 'align')) alignment = get_any_value(el.props, `align${suffix}`);
	return et_pb_get_alignment(alignment);
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Media.php ET_Builder_Module_Helper_Media::get_image_attachment_class 4.27.6
export async function get_image_attachment_class(wp: WP, attrs: Record<string, string>, source_key: string): Promise<string> {
	const attachment_id = source_key ? await et_get_attachment_id_by_url(wp, attrs[source_key] ?? '') : 0;
	return attachment_id > 0 ? `wp-image-${attachment_id}` : '';
}

// Load up Dynamic Content (if needed) to capture Featured Image objects. In this way we can process `alt` and `title` attributes
// defined in the WP Media Library when they haven't been specified by the user in Module Settings. (Part of the render of the
// Image and Fullwidth Image modules.)
export async function featured_image_alt_and_title(wp: WP, el: Element, alt: string, title_text: string): Promise<[string, string]> {
	const empty = (v: string) => !v || v === '0';
	if (empty(alt) || empty(title_text)) {
		const src_value = et_builder_parse_dynamic_content(el.attrs.get('src') ?? '');
		if (src_value.is_dynamic() && src_value.get_content() === 'post_featured_image') {
			// If there is no user-specified ALT attribute text, check the WP Media Library entry for text that may have been added there.
			if (empty(alt)) alt = await et_builder_resolve_dynamic_content(wp, 'post_featured_image_alt_text', {}, get_the_ID(wp), 'display');
			// If there is no user-specified TITLE attribute text, check the WP Media Library entry for text that may have been added there.
			if (empty(title_text)) title_text = await et_builder_resolve_dynamic_content(wp, 'post_featured_image_title_text', {}, get_the_ID(wp), 'display');
		}
	}
	return [alt, title_text];
}

// @ports wp-content/themes/Divi/includes/builder/module/Image.php ET_Builder_Module_Image::render 4.27.6 (default settings and
// the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	const { src, url, url_new_window, show_in_lightbox, use_overlay, show_bottom_space } = el.props;
	let { alt, title_text } = el.props;
	const align = get_alignment(el);
	const align_tablet = get_alignment(el, 'tablet');
	const align_phone = get_alignment(el, 'phone');
	const hover_icon = el.props.hover_icon ?? '';
	const hover_icon_tablet = el.props.hover_icon_tablet ?? '';
	const hover_icon_phone = el.props.hover_icon_phone ?? '';
	const hover_icon_sticky = sticky_options.get_value('hover_icon', el.props);
	const animation_style = el.props.animation_style ?? '';
	const box_shadow_style = el.props.box_shadow_style ?? '';
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// Handle svg image behaviour (pathinfo()'s extension).
	const basename = src.slice(src.lastIndexOf('/') + 1);
	const is_src_svg = basename.includes('.') && basename.slice(basename.lastIndexOf('.') + 1) === 'svg';
	// overlay can be applied only if image has link or if lightbox enabled
	const is_overlay_applied = use_overlay === 'on' && (show_in_lightbox === 'on' || (show_in_lightbox === 'off' && url !== '')) ? 'on' : 'off';
	// Responsive Image Alignment.
	// Set CSS properties and values for the image alignment.
	// 1. Text Align is necessary, just set it from current image alignment value.
	// 2. Margin {Side} is optional. Used to pull the image to right/left side.
	// 3. Margin Left and Right are optional. Used by Center to reset custom margin of point 2.
	const align_values: Record<string, Record<string, string>> = { desktop: { 'text-align': esc_html(align) } };
	align_values.desktop[`margin-${align}`] = align !== '' && align !== 'center' ? '0' : '';
	for (const [mode, value] of [['tablet', align_tablet], ['phone', align_phone]] as const) {
		if (value === '') continue;
		align_values[mode] = { 'text-align': esc_html(value), 'margin-left': value !== 'left' ? 'auto' : '', 'margin-right': value !== 'left' ? 'auto' : '' };
		align_values[mode][`margin-${value}`] = value !== 'center' ? '0' : '';
	}
	generate_responsive_css(wp, align_values, '%%order_class%%', '', render_slug, '', 'alignment');
	[alt, title_text] = await featured_image_alt_and_title(wp, el, alt, title_text);
	let overlay_output = '';
	if (is_overlay_applied === 'on') {
		await generate_styles(wp, el, { hover: false, base_attr_name: 'overlay_icon_color', selector: '%%order_class%% .et_overlay:before', css_property: 'color', render_slug, important: true, type: 'color' });
		await generate_styles(wp, el, { hover: false, base_attr_name: 'hover_overlay_color', selector: '%%order_class%% .et_overlay', css_property: 'background-color', render_slug, type: 'color' });
		overlay_output = await render_overlay(wp, { icon: hover_icon, icon_tablet: hover_icon_tablet, icon_phone: hover_icon_phone, icon_sticky: hover_icon_sticky });
		// Overlay Icon Styles.
		await generate_styles(wp, el, { hover: false, utility_arg: 'icon_font_family', render_slug, base_attr_name: 'hover_icon', important: true, selector: '%%order_class%% .et_overlay:before', processor: 'process_extended_icon' });
	}
	// Set display block for svg image to avoid disappearing svg image
	if (is_src_svg) set_style(wp, render_slug, { selector: '%%order_class%% .et_pb_image_wrap', declaration: 'display: block;' });
	const box_shadow_overlay_wrap_class = box_shadow_style !== 'none' ? 'has-box-shadow-overlay' : '';
	const box_shadow_overlay_element = box_shadow_style !== 'none' ? '<div class="box-shadow-overlay"></div>' : '';
	const image_attrs: Record<string, string> = { src: '{{src}}', alt: esc_attr(alt), title: esc_attr(title_text) };
	// Only if force fullwidth is not set: an image with only a height or max height set gets width: auto.
	// Each mode on its own (a mode with no value set reads '', so tablet and phone get it unless their max height is none).
	const width = get_property_values(el.props, 'width'), height = get_property_values(el.props, 'height');
	const max_height = get_property_values(el.props, 'max_height');
	const image_style_width: Record<string, Record<string, string>> = {};
	for (const mode of ['desktop', 'tablet', 'phone'] as const) {
		if ((width[mode] === 'auto' && height[mode] !== 'auto') || max_height[mode] !== 'none') image_style_width[mode] = { width: 'auto' };
	}
	generate_responsive_css(wp, image_style_width, '%%order_class%% .et_pb_image_wrap img', '', render_slug, '', '');
	const image_attachment_class = await get_image_attachment_class(wp, el.props, 'src');
	if (image_attachment_class) image_attrs.class = esc_attr(image_attachment_class);
	const image_html = await render_element(wp, multi_view, { tag: 'img', attrs: image_attrs, required: 'src' });
	let output = `<span class="et_pb_image_wrap ${box_shadow_overlay_wrap_class}">${box_shadow_overlay_element}${image_html}${is_overlay_applied === 'on' ? overlay_output : ''}</span>`;
	if (url !== '') output = `<a href="${esc_url(url)}"${url_new_window === 'on' ? ' target="_blank"' : ''}>${output}</a>`;
	// Module classnames
	if (!['', 'none'].includes(animation_style)) add_classname(el, 'et-waypoint');
	if (show_bottom_space !== 'on') add_classname(el, 'et_pb_image_sticky');
	if (is_overlay_applied === 'on') add_classname(el, 'et_pb_has_overlay');
	return `<div${module_id(el)} class="${module_classname(el)}">\n\t\t\t\t${parallax_image_background}\n\t\t\t\t${video}\n\t\t\t\t${background_pattern(el)}\n\t\t\t\t${background_mask(el)}\n\t\t\t\t${output}\n\t\t\t</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_image', (wp, atts, content) => _render(wp, 'et_pb_image', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { src: null, alt: null, title_text: null, url: null, url_new_window: ['on', 'off'], align: ['left', 'center', 'right'], show_in_lightbox: ['off'],
		use_overlay: ['on', 'off'], show_bottom_space: ['on'], force_fullwidth: ['off'] },
	responsive: ['align'],
	defaults: {
		src: '', alt: '', title_text: '', url: '', url_new_window: 'off', show_in_lightbox: 'off', use_overlay: 'off', show_bottom_space: 'on', align: 'left',
		force_fullwidth: 'off', box_shadow_style: 'none', width: 'auto', height: 'auto', max_height: 'none', module_id: '',
	},
}), THEME);
