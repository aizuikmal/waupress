// ← wp-content/themes/Divi/includes/builder/module/Blurb.php: ET_Builder_Module_Blurb, the Blurb module. Ported with its
// default settings and its main attributes (title, url, url_new_window, image and alt or use_icon and font_icon, the
// content): icon on top, centered, no icon or image sizes, an image outside the media library and not an SVG.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr } from '../../../../../../html';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, generate_styles, get_parallax_image_background, get_text_orientation_classname, module_classname,
	module_id, set_style, video_background, type Element,
} from '../class-et-builder-element';
import { et_builder_accent_color, et_pb_process_header_level } from '../functions';
import { et_pb_get_extended_font_icon_value, et_pb_maybe_fa_font_icon } from '../feature/icon-manager/ExtendedFontIcons';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, get_value, render_element, type MultiView } from './helpers/MultiViewOptions';
import { get_image_attachment_class } from './Image';

// @ports wp-content/themes/Divi/includes/builder/module/Blurb.php ET_Builder_Module_Blurb::multi_view_filter_value 4.27.6
// (the font icon's glyph is looked up in the icon list: done before the render, which cannot wait)
const filter_value = (icon_glyph: string) => (raw_value: string, args: { name?: string }, mv: MultiView) => {
	if (raw_value && args.name === 'font_icon') return icon_glyph;
	if (raw_value && args.name === 'button_text') return _esc_attr(mv.el, 'button_text', 'none', raw_value);
	return raw_value;
};

// @ports wp-content/themes/Divi/includes/builder/module/Blurb.php ET_Builder_Module_Blurb::render 4.27.6 (default settings and
// the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const { url, image, url_new_window, use_icon, icon_placement } = el.props;
	if (use_icon === 'on' && et_pb_maybe_fa_font_icon(el.props.font_icon)) throw new Error("BINA's Font Awesome icons (et_pb_blurb) are not ported yet.");
	const glyph = use_icon === 'on' && el.props.font_icon ? await et_pb_get_extended_font_icon_value(wp, el.props.font_icon, true) : '';
	const multi_view = et_pb_multi_view_options(el, filter_value(glyph));
	const alt = _esc_attr(el, 'alt');
	const header_level = el.props.header_level;
	// pathinfo( $image )'s extension.
	const basename = image.slice(image.lastIndexOf('/') + 1);
	const is_image_svg = basename.includes('.') && basename.slice(basename.lastIndexOf('.') + 1) === 'svg';
	const icon_selector = '%%order_class%% .et-pb-icon';
	// Icon/image alignment is only rendered if icon/image placement is set to `top`.
	if (icon_placement === 'top') {
		const is_icon = use_icon === 'on';
		const icon_alignment = el.props.icon_alignment;
		const icon_alignment_margins: Record<string, string> = { left: 'auto auto auto 0', center: 'auto', right: 'auto 0 auto auto' };
		// Let default css handle the alignment if it isn't left or right
		if (['left', 'right'].includes(icon_alignment)) {
			set_style(wp, render_slug, { selector: '%%order_class%% .et_pb_blurb_content', declaration: `text-align: ${icon_alignment};` });
			if (!is_icon) set_style(wp, render_slug, { selector: '%%order_class%%.et_pb_blurb .et_pb_image_wrap', declaration: `margin: ${icon_alignment_margins[icon_alignment]};` });
		}
	}
	if (use_icon !== 'off') {
		await generate_styles(wp, el, { base_attr_name: 'image_icon_width', selector: icon_selector, css_property: 'font-size', render_slug, type: 'range' });
	}
	// Hover image and content widths: no hover values (generate_styles( responsive: false )).
	// An image's width: an SVG gets an explicit one.
	if (use_icon === 'off' && (el.props.image_icon_width !== '' || is_image_svg)) throw new Error("BINA's Blurb image widths (and SVG images) are not ported yet.");
	if (el.props.content_max_width !== '') throw new Error("BINA's Blurb content width is not ported yet.");
	const title_tag = url !== '' ? 'a' : 'span';
	const title_attrs: Record<string, string> = {};
	if (title_tag === 'a') {
		title_attrs.href = url;
		if (url_new_window === 'on') title_attrs.target = '_blank';
	}
	let title = await render_element(wp, multi_view, { tag: title_tag, content: '{{title}}', attrs: title_attrs });
	if (title !== '') title = `<${et_pb_process_header_level(header_level, 'h4')} class="et_pb_module_header">${title}</${et_pb_process_header_level(header_level, 'h4')}>`;
	// The image's animation classes: desktop, then each device's (every mode has the desktop value).
	const animation = get_value(multi_view, 'animation');
	const image_classes = ['et-waypoint', `et_pb_animation_${animation}`, `et_pb_animation_${animation}_tablet`, `et_pb_animation_${animation}_phone`];
	await generate_styles(wp, el, {
		base_attr_name: 'image_icon_background_color', css_property: 'background-color', render_slug, type: 'color',
		selector: '%%order_class%% .et_pb_main_blurb_image .et_pb_only_image_mode_wrap, %%order_class%% .et_pb_main_blurb_image .et-pb-icon',
	});
	const image_attachment_class = await get_image_attachment_class(wp, el.props, 'image');
	if (image_attachment_class) image_classes.push(esc_attr(image_attachment_class));
	let image_html = '';
	if (use_icon === 'off') {
		image_html = await render_element(wp, multi_view, { tag: 'img', attrs: { src: '{{image}}', class: image_classes.join(' '), alt }, required: 'image' });
	} else if (use_icon === 'on') {
		await generate_styles(wp, el, { base_attr_name: 'icon_color', selector: icon_selector, css_property: 'color', render_slug, type: 'color' });
		image_classes.push('et-pb-icon');
		// Font Icon Styles.
		await generate_styles(wp, el, { utility_arg: 'icon_font_family', render_slug, base_attr_name: 'font_icon', important: true, selector: icon_selector, processor: 'process_extended_icon' });
		image_html = await render_element(wp, multi_view, { content: '{{font_icon}}', attrs: { class: image_classes.join(' ') } });
	}
	// Images: CSS filters and mix blend mode (none with default settings).
	const generate_css_image_filters = '';
	const image_icon_container = use_icon === 'off' ? '<span class="et_pb_image_wrap et_pb_only_image_mode_wrap">%1$s</span>' : '<span class="et_pb_image_wrap">%1$s</span>';
	let image_out = image_html ? image_icon_container.replace('%1$s', image_html) : '';
	if (image_out) {
		const inner = url !== '' ? `<a href="${esc_attr(url)}"${url_new_window === 'on' ? ' target="_blank"' : ''}>${image_out}</a>` : image_out;
		image_out = `<div class="et_pb_main_blurb_image${esc_attr(generate_css_image_filters)}">${inner}</div>`;
	}
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// Module classnames
	add_classname(el, [get_text_orientation_classname(el), ` et_pb_blurb_position_${esc_attr(icon_placement)}`]);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	const data_background_layout = get_background_layout_attrs(el.props);
	const content = await render_element(wp, multi_view, { tag: 'div', content: '{{content}}', attrs: { class: 'et_pb_blurb_description' } });
	return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}>\n\t\t\t\t${parallax_image_background}\n\t\t\t\t${video}\n\t\t\t\t${background_pattern(el)}\n\t\t\t\t${background_mask(el)}\n`
		+ `\t\t\t\t<div class="et_pb_blurb_content">\n\t\t\t\t\t${image_out}\n\t\t\t\t\t<div class="et_pb_blurb_container">\n\t\t\t\t\t\t${title}\n\t\t\t\t\t\t${content}\n\t\t\t\t\t</div>\n\t\t\t\t</div>\n\t\t\t</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders (icon_color's default is the accent
// color, read per request).
add_shortcode('et_pb_blurb', async (wp, atts, content) => _render(wp, 'et_pb_blurb', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { title: null, url: null, url_new_window: ['on', 'off'], image: null, alt: null, use_icon: ['on', 'off'], font_icon: null, icon_color: null, icon_placement: ['top'] },
	defaults: {
		title: '', url: '', url_new_window: 'off', image: '', alt: '', use_icon: 'off', font_icon: '', icon_color: await et_builder_accent_color(wp), image_icon_background_color: '',
		icon_placement: 'top', icon_alignment: 'center', image_icon_width: '', content_max_width: '', header_level: 'h4', animation: 'top', text_orientation: 'left',
		background_layout: 'light', module_id: '',
	},
}), THEME);
