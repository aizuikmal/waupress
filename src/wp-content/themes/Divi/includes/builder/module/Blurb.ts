// ← wp-content/themes/Divi/includes/builder/module/Blurb.php: ET_Builder_Module_Blurb, the Blurb module: a title, the content and
// an icon or image, with its placement, alignment, sizes and colors per device, on hover and sticky, and the image's filters.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, generate_styles, get_parallax_image_background, get_text_orientation_classname, module_classname,
	module_id, set_style, video_background, type Element,
	generate_css_filters,
} from '../class-et-builder-element';
import { et_builder_accent_color, et_pb_get_responsive_status, et_pb_process_header_level } from '../functions';
import * as sticky_options from './helpers/StickyOptions';
import { generate_responsive_css, get_any_value, get_property_values, is_responsive_enabled } from './helpers/ResponsiveOptions';
import { et_pb_get_extended_font_icon_value } from '../feature/icon-manager/ExtendedFontIcons';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, get_values, render_element, type MultiView } from './helpers/MultiViewOptions';
import { get_image_attachment_class } from './Image';

// @ports wp-content/themes/Divi/includes/builder/module/Blurb.php ET_Builder_Module_Blurb::multi_view_filter_value 4.27.6
const filter_value = (wp: WP) => async (raw_value: string, args: { name?: string }, mv: MultiView) => {
	if (raw_value && args.name === 'font_icon') return et_pb_get_extended_font_icon_value(wp, raw_value, true);
	if (raw_value && args.name === 'button_text') return _esc_attr(mv.el, 'button_text', 'none', raw_value);
	return raw_value;
};

// @ports wp-content/themes/Divi/includes/builder/module/Blurb.php ET_Builder_Module_Blurb::render 4.27.6 (is_rtl(): the site's
// locale is left to right)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el, filter_value(wp));
	const p = el.props;
	const is_sticky_module = el.is_sticky_module;
	const { url, image, url_new_window, use_icon, header_level } = p;
	const alt = _esc_attr(el, 'alt');
	const content_max_width = p.content_max_width ?? '';
	const content_max_width_sticky = sticky_options.get_value('content_max_width', p, '') ?? '';
	const content_max_width_tablet = p.content_max_width_tablet ?? '';
	const content_max_width_phone = p.content_max_width_phone ?? '';
	const content_max_width_last_edited = p.content_max_width_last_edited ?? '';
	const icon_placement = p.icon_placement ?? '';
	const icon_placement_values = get_property_values(p, 'icon_placement');
	const icon_placement_tablet = p.icon_placement_tablet ?? '';
	const icon_placement_phone = p.icon_placement_phone ?? '';
	const is_icon_placement_responsive = is_responsive_enabled(p, 'icon_placement');
	const is_icon_placement_top = !is_icon_placement_responsive ? icon_placement === 'top' : Object.values(icon_placement_values).includes('top');
	const image_icon_width_sticky = p.image_icon_width !== undefined ? sticky_options.get_value('image_icon_width', p, '') ?? '' : '';
	let image_icon_width = p.image_icon_width ?? '';
	const image_icon_width_tablet = p.image_icon_width_tablet ?? '';
	const image_icon_width_phone = p.image_icon_width_phone ?? '';
	const image_icon_width_last_edited = p.image_icon_width_last_edited ?? '';
	// pathinfo( $image )'s extension.
	const basename = image.slice(image.lastIndexOf('/') + 1);
	const is_image_svg = basename.includes('.') && basename.slice(basename.lastIndexOf('.') + 1) === 'svg';
	const icon_selector = '%%order_class%% .et-pb-icon';
	// Icon/image alignment is only rendered if icon/image placement is set to `top`. Note: due to responsive option, icon placement
	// can be set to `left` on desktop but `top` on tablet; this case is considered truthy for $is_icon_placement_top
	if (is_icon_placement_top) {
		const is_icon = use_icon === 'on';
		const icon_alignment = p.icon_alignment ?? '';
		const icon_alignment_values = get_property_values(p, 'icon_alignment');
		const icon_alignment_last_edited = p.icon_alignment_last_edited ?? '';
		const icon_alignment_margins: Record<string, string> = { left: 'auto auto auto 0', center: 'auto', right: 'auto 0 auto auto' };
		// Icon and image use different method of aligning and DOM structure. However, if the image's width is less than the wrapper
		// width, it'll need icon's text-align style to align it. Hence icon's alignment styling is always being outputted, while
		// image is only when needed
		const icon_alignment_selector = '%%order_class%% .et_pb_blurb_content';
		const image_alignment_selector = '%%order_class%%.et_pb_blurb .et_pb_image_wrap';
		if (et_pb_get_responsive_status(icon_alignment_last_edited) && Object.values(icon_alignment_values).join('') !== '') {
			// Icon and less than wrapper width image alignment style
			generate_responsive_css(wp, icon_alignment_values, icon_alignment_selector, 'text-align', render_slug, '', 'align');
			// Image alignment style
			if (!is_icon) {
				const image_alignment_values: Record<string, string> = {};
				for (const [breakpoint, alignment] of Object.entries(icon_alignment_values)) image_alignment_values[breakpoint] = icon_alignment_margins[alignment] ?? '';
				generate_responsive_css(wp, image_alignment_values, image_alignment_selector, 'margin', render_slug, '', 'align');
			}
		} else if (['left', 'right'].includes(icon_alignment)) {
			// Let default css handle the alignment if it isn't left or right
			// Icon and less than wrapper width image alignment style
			set_style(wp, render_slug, { selector: icon_alignment_selector, declaration: `text-align: ${esc_html(icon_alignment)};` });
			// Image alignment style
			if (!is_icon) set_style(wp, render_slug, { selector: image_alignment_selector, declaration: `margin: ${esc_html(icon_alignment_margins[icon_alignment] ?? '')};` });
		}
	}
	if (use_icon !== 'off') {
		await generate_styles(wp, el, { base_attr_name: 'image_icon_width', selector: icon_selector, css_property: 'font-size', render_slug, type: 'range' });
	} else {
		// Hover image.
		const image_icon_width_selector = icon_placement === 'top' && is_image_svg ? '%%order_class%% .et_pb_main_blurb_image' : '%%order_class%% .et_pb_main_blurb_image .et_pb_image_wrap';
		const image_icon_width_prop = is_image_svg || image_icon_width.includes('px') ? 'width' : 'max-width';
		await generate_styles(wp, el, { base_attr_name: 'image_icon_width', selector: image_icon_width_selector, css_property: image_icon_width_prop, render_slug, type: 'input', sticky: false, responsive: false });
	}
	// Hover content.
	await generate_styles(wp, el, { base_attr_name: 'content_max_width', selector: '%%order_class%% .et_pb_blurb_content', css_property: 'max-width', render_slug, type: 'input', sticky: false, responsive: false });
	if (use_icon === 'off' && (image_icon_width_tablet !== '' || image_icon_width_phone !== '' || image_icon_width !== '' || image_icon_width_sticky !== '' || is_image_svg)) {
		// If size is given in px, we want to override parent width
		const is_size_px = image_icon_width.includes('px') || image_icon_width_tablet.includes('px') || image_icon_width_phone.includes('px');
		// SVG image overwrite. SVG image needs its value to be explicit
		if (image_icon_width === '' && is_image_svg) image_icon_width = '100%';
		// Image max width selector.
		const image_icon_width_selectors: Record<string, string> = {};
		const image_icon_width_reset_selectors: Record<string, string> = {};
		const image_icon_width_reset_values: Record<string, Record<string, string>> = {};
		const image_icon_width_selector = icon_placement === 'top' && is_image_svg ? '%%order_class%% .et_pb_main_blurb_image' : '%%order_class%% .et_pb_main_blurb_image .et_pb_image_wrap';
		for (const device of ['tablet', 'phone']) {
			const device_icon_placement = device === 'tablet' ? icon_placement_tablet : icon_placement_phone;
			if (php_empty(device_icon_placement)) continue;
			image_icon_width_selectors[device] = device_icon_placement === 'top' && is_image_svg ? '%%order_class%% .et_pb_main_blurb_image' : '%%order_class%% .et_pb_main_blurb_image .et_pb_image_wrap';
			const prev_icon_placement = device === 'tablet' ? icon_placement : icon_placement_tablet;
			if (php_empty(prev_icon_placement) || prev_icon_placement === device_icon_placement || !is_image_svg) continue;
			// Image/icon placement setting is related to image width setting. In some cases, user uses different image/icon placement
			// settings for each devices. We need to reset previous device image width styles to make it works with current style.
			image_icon_width_reset_selectors[device] = '%%order_class%% .et_pb_main_blurb_image';
			image_icon_width_reset_values[device] = { width: '32px' };
			if (device_icon_placement === 'top') {
				image_icon_width_reset_selectors[device] = '%%order_class%% .et_pb_main_blurb_image .et_pb_only_image_mode_wrap';
				image_icon_width_reset_values[device] = { width: 'auto' };
			}
		}
		// Add image max width desktop selector if user sets different image/icon placement setting.
		const has_device_selectors = Object.keys(image_icon_width_selectors).length > 0;
		if (has_device_selectors) image_icon_width_selectors.desktop = image_icon_width_selector;
		const image_icon_width_property = is_image_svg || is_size_px ? 'width' : 'max-width';
		const image_icon_width_responsive_active = et_pb_get_responsive_status(image_icon_width_last_edited);
		const image_icon_width_values: Record<string, string> = {
			desktop: image_icon_width,
			tablet: image_icon_width_responsive_active ? image_icon_width_tablet : '',
			phone: image_icon_width_responsive_active ? image_icon_width_phone : '',
		};
		let main_image_icon_width_selector: string | Record<string, string> = image_icon_width_selector;
		// Overwrite image max width if there are image max width selectors for different devices.
		if (has_device_selectors) {
			main_image_icon_width_selector = image_icon_width_selectors;
			for (const device of ['tablet', 'phone']) {
				if (!php_empty(image_icon_width_selectors[device]) && php_empty(image_icon_width_values[device])) {
					image_icon_width_values[device] = image_icon_width_responsive_active ? esc_attr(get_any_value(p, `image_icon_width_${device}`, '100%', true)) : esc_attr(image_icon_width);
				}
			}
		}
		generate_responsive_css(wp, image_icon_width_values, main_image_icon_width_selector, image_icon_width_property, render_slug);
		// Reset custom image max width styles.
		const has_reset_selectors = Object.keys(image_icon_width_reset_selectors).length > 0;
		if (has_device_selectors && has_reset_selectors) generate_responsive_css(wp, image_icon_width_reset_values, image_icon_width_reset_selectors, image_icon_width_property, render_slug, '', 'input');
		// Sticky styles.
		if (!php_empty(image_icon_width_sticky)) {
			const sticky_image_icon_width_property = is_image_svg || image_icon_width_sticky.includes('px') ? 'width' : 'max-width';
			const sticky_main_image_icon_width_selector = typeof main_image_icon_width_selector === 'object'
				? Object.fromEntries(Object.entries(main_image_icon_width_selector).map(([device, selector]) => [device, sticky_options.add_sticky_to_selectors(selector, is_sticky_module)]))
				: sticky_options.add_sticky_to_selectors(main_image_icon_width_selector, is_sticky_module);
			const sticky_image_icon_width_reset_selectors = Object.fromEntries(Object.entries(image_icon_width_reset_selectors).map(([device, selector]) => [device, sticky_options.add_sticky_to_selectors(selector, is_sticky_module)]));
			generate_responsive_css(wp, { desktop: image_icon_width_sticky, phone: image_icon_width_sticky, tablet: image_icon_width_sticky }, sticky_main_image_icon_width_selector, sticky_image_icon_width_property, render_slug);
			if (Object.keys(image_icon_width_reset_values).length && Object.keys(sticky_image_icon_width_reset_selectors).length) {
				generate_responsive_css(wp, image_icon_width_reset_values, sticky_image_icon_width_reset_selectors, sticky_image_icon_width_property, render_slug, '', 'input');
			}
		}
	}
	if (content_max_width_tablet !== '' || content_max_width_phone !== '' || content_max_width !== '') {
		const content_max_width_responsive_active = et_pb_get_responsive_status(content_max_width_last_edited);
		const content_max_width_values = {
			desktop: content_max_width,
			tablet: content_max_width_responsive_active ? content_max_width_tablet : '',
			phone: content_max_width_responsive_active ? content_max_width_phone : '',
		};
		generate_responsive_css(wp, content_max_width_values, '%%order_class%% .et_pb_blurb_content', 'max-width', render_slug);
	}
	// Sticky Content Width.
	if (!php_empty(content_max_width_sticky)) {
		set_style(wp, render_slug, { selector: sticky_options.add_sticky_to_selectors('%%order_class%% .et_pb_blurb_content', is_sticky_module), declaration: `max-width: ${esc_html(content_max_width_sticky)};` });
	}
	const title_tag = url !== '' ? 'a' : 'span';
	const title_attrs: Record<string, string> = {};
	if (title_tag === 'a') {
		title_attrs.href = url;
		if (url_new_window === 'on') title_attrs.target = '_blank';
	}
	let title = await render_element(wp, multi_view, { tag: title_tag, content: '{{title}}', attrs: title_attrs });
	if (title !== '') title = `<${et_pb_process_header_level(header_level, 'h4')} class="et_pb_module_header">${title}</${et_pb_process_header_level(header_level, 'h4')}>`;
	const image_classes = ['et-waypoint', `et_pb_animation_${get_values(multi_view, 'animation').desktop ?? 'top'}`];
	for (const [mode, animation] of Object.entries(get_values(multi_view, 'animation', false))) {
		if (mode !== 'tablet' && mode !== 'phone') continue;
		image_classes.push(`et_pb_animation_${animation}_${mode}`);
	}
	await generate_styles(wp, el, {
		base_attr_name: 'image_icon_background_color', css_property: 'background-color', render_slug, type: 'color',
		selector: '%%order_class%% .et_pb_main_blurb_image .et_pb_only_image_mode_wrap, %%order_class%% .et_pb_main_blurb_image .et-pb-icon',
	});
	const image_attachment_class = await get_image_attachment_class(wp, p, 'image');
	if (image_attachment_class) image_classes.push(esc_attr(image_attachment_class));
	let image_html = '';
	if (use_icon === 'off') {
		image_html = await render_element(wp, multi_view, { tag: 'img', attrs: { src: '{{image}}', class: image_classes.join(' '), alt }, required: 'image' });
	} else if (use_icon === 'on') {
		await generate_styles(wp, el, { base_attr_name: 'icon_color', selector: icon_selector, css_property: 'color', render_slug, type: 'color' });
		image_classes.push('et-pb-icon');
		const use_circle = (!php_empty(p.border_radii_image) && p.border_radii_image === 'on|100%|100%|100%|100%') || p.use_circle === 'on';
		const use_circle_border = use_circle && (!php_empty(p.border_width_all_image) || p.use_circle_border === 'on');
		// We decided to leave these classes for icons since users can declare special css-styles for them throw "custom css" options.
		if (use_circle) image_classes.push('et-pb-icon-circle');
		if (use_circle_border) image_classes.push('et-pb-icon-circle-border');
		// Font Icon Styles.
		await generate_styles(wp, el, { utility_arg: 'icon_font_family', render_slug, base_attr_name: 'font_icon', important: true, selector: icon_selector, processor: 'process_extended_icon' });
		image_html = await render_element(wp, multi_view, { content: '{{font_icon}}', attrs: { class: image_classes.join(' ') } });
	}
	// Images: Add CSS Filters and Mix Blend Mode rules (if set)
	const generate_css_image_filters = image_html ? generate_css_filters(wp, el, render_slug, 'child_', '%%order_class%% .et_pb_main_blurb_image') : '';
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
	add_classname(el, get_background_layout_class(p));
	if (!php_empty(icon_placement_tablet)) add_classname(el, `et_pb_blurb_position_${icon_placement_tablet}_tablet`);
	if (!php_empty(icon_placement_phone)) add_classname(el, `et_pb_blurb_position_${icon_placement_phone}_phone`);
	// Background layout data attributes.
	const data_background_layout = get_background_layout_attrs(p);
	const content = await render_element(wp, multi_view, { tag: 'div', content: '{{content}}', attrs: { class: 'et_pb_blurb_description' } });
	return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}>\n\t\t\t\t${parallax_image_background}\n\t\t\t\t${video}\n\t\t\t\t${background_pattern(el)}\n\t\t\t\t${background_mask(el)}\n`
		+ `\t\t\t\t<div class="et_pb_blurb_content">\n\t\t\t\t\t${image_out}\n\t\t\t\t\t<div class="et_pb_blurb_container">\n\t\t\t\t\t\t${title}\n\t\t\t\t\t\t${content}\n\t\t\t\t\t</div>\n\t\t\t\t</div>\n\t\t\t</div>`;
}

const php_empty = (v: string | undefined) => v === undefined || v === '' || v === '0';
// The settings render() prints (any value, every device, hover and sticky).
const OWN = ['title', 'header_level', 'url', 'url_new_window', 'use_icon', 'font_icon', 'icon_color', 'image_icon_background_color', 'image', 'alt', 'icon_placement', 'image_icon_width', 'icon_alignment',
	'content_max_width', 'animation', 'child_filter_hue_rotate', 'child_filter_saturate', 'child_filter_brightness', 'child_filter_contrast', 'child_filter_invert', 'child_filter_sepia',
	'child_filter_opacity', 'child_filter_blur', 'child_mix_blend_mode', 'use_circle', 'use_circle_border'];

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders (icon_color's default is the accent
// color, read per request).
add_shortcode('et_pb_blurb', async (wp, atts, content) => _render(wp, 'et_pb_blurb', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: Object.fromEntries(OWN.map(name => [name, null])),
	responsive: OWN, hover: OWN, sticky: OWN,
	defaults: {
		title: '', url: '', url_new_window: 'off', image: '', alt: '', use_icon: 'off', font_icon: '', icon_color: await et_builder_accent_color(wp), image_icon_background_color: '',
		icon_placement: 'top', icon_alignment: 'center', image_icon_width: '', content_max_width: '', header_level: 'h4', animation: 'top', text_orientation: 'left',
		background_layout: 'light', module_id: '',
	},
}), THEME);
