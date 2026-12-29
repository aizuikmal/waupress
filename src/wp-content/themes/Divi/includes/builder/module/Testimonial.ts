// ← wp-content/themes/Divi/includes/builder/module/Testimonial.php: ET_Builder_Module_Testimonial, the Testimonial module: the
// quote with its author, job title, company and portrait, the quote icon's colors, icon and size, per device, hover and sticky.
import type { WP } from '../../../../../../wp-settings';
import { esc_html } from '../../../../../../html';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, generate_styles, get_parallax_image_background, get_text_orientation_classname,
	module_classname, module_id, set_style, video_background, type Element,
	generate_css_filters, get_hover_value,
} from '../class-et-builder-element';
import * as hover_options from './helpers/HoverOptions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, has_value, render_attrs, render_element, type FilterArgs, type MultiView } from './helpers/MultiViewOptions';


// @ports wp-content/themes/Divi/includes/builder/module/Testimonial.php ET_Builder_Module_Testimonial::multi_view_filter_value 4.27.6
function filter_value(raw_value: string, args: FilterArgs, mv: MultiView): string {
	const el = mv.el;
	const url = el.props.url;
	const link_target = el.props.url_new_window === 'on' ? 'target="_blank"' : '';
	if (!raw_value) return raw_value;
	if (args.context === 'content' && ['author', 'job_title', 'company_name'].includes(args.name ?? '')) {
		raw_value = _esc_attr(el, args.name!, 'none', raw_value);
		if (url && raw_value) {
			if (args.name === 'author' && !_esc_attr(el, 'company_name')) raw_value = `<a href="${esc_url(url)}" ${link_target}>${raw_value}</a>`;
			else if (args.name === 'company_name') raw_value = `<a href="${esc_url(url)}" ${link_target}>${raw_value}</a>`;
		}
	}
	return raw_value;
}

// @ports wp-content/themes/Divi/includes/builder/module/Testimonial.php ET_Builder_Module_Testimonial::render 4.27.6 (default
// settings and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el, filter_value);
	const { use_background_color, background_color } = el.props;
	const background_color_hover = get_hover_value(el, 'background_color');
	// Potrait Width, Potrait Height.
	for (const [base_attr_name, css_property] of [['portrait_width', 'width'], ['portrait_height', 'height']]) {
		await generate_styles(wp, el, { hover: false, base_attr_name, selector: '%%order_class%% .et_pb_testimonial_portrait', sticky_pseudo_selector_location: 'prefix', css_property, important: true, render_slug, type: 'range' });
	}
	// Quote Icon Color, Quote Icon Background Color.
	for (const [base_attr_name, css_property] of [['quote_icon_color', 'color'], ['quote_icon_background_color', 'background-color']]) {
		await generate_styles(wp, el, { base_attr_name, selector: '%%order_class%%.et_pb_testimonial:before', hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix', css_property, render_slug, type: 'color' });
	}
	await generate_styles(wp, el, { utility_arg: 'icon_font_family_and_content', render_slug, base_attr_name: 'font_icon', important: true, selector: '%%order_class%%.et_pb_testimonial:before', processor: 'process_extended_icon' });
	// Icon Size.
	if (el.props.quote_icon !== 'off' && el.props.use_icon_font_size !== 'off') {
		// Icon Font Size.
		await generate_styles(wp, el, { base_attr_name: 'icon_font_size', selector: '%%order_class%%:before', hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix',
			render_slug, type: 'range', processor_declaration_format: 'font-size:%1$s; border-radius:%1$s; top:-%2$s; margin-left:-%2$s;', processor: 'process_overlay_icon_font_size' });
	}
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	const portrait_image = await render_element(wp, multi_view, { tag: 'div', attrs: { class: 'et_pb_testimonial_portrait' }, styles: { 'background-image': 'url({{portrait_url}})' }, required: 'portrait_url' });
	const metas: string[] = [];
	const job_title = await render_element(wp, multi_view, { content: '{{job_title}}', attrs: { class: 'et_pb_testimonial_position' } });
	if (job_title) metas.push(job_title);
	const company_name = await render_element(wp, multi_view, { content: '{{company_name}}', attrs: { class: 'et_pb_testimonial_company' } });
	if (company_name) metas.push(company_name);
	const author = await render_element(wp, multi_view, { tag: 'span', content: '{{author}}', attrs: { class: 'et_pb_testimonial_author' } });
	// Images: Add CSS Filters and Mix Blend Mode rules (if set)
	add_classname(el, generate_css_filters(wp, el, render_slug, 'child_', '%%order_class%% .et_pb_testimonial_portrait'));
	// Module classnames
	add_classname(el, ['clearfix', get_text_orientation_classname(el)]);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	if (!has_value(multi_view, 'quote_icon', 'on')) add_classname(el, 'et_pb_icon_off');
	// (Divi passes the mode where the value to compare goes: the portrait never matches "desktop".)
	if (!has_value(multi_view, 'portrait_url', 'desktop')) add_classname(el, 'et_pb_testimonial_no_image');
	if (use_background_color === 'off') add_classname(el, 'et_pb_testimonial_no_bg');
	const data_background_layout = get_background_layout_attrs(el.props);
	if (use_background_color === 'on') {
		set_style(wp, render_slug, { selector: '%%order_class%%.et_pb_testimonial', declaration: `background-color: ${esc_html(background_color)};` });
		if (hover_options.is_enabled('background_color', el.props)) {
			set_style(wp, render_slug, { selector: hover_options.add_hover_to_order_class('%%order_class%%.et_pb_testimonial'), declaration: `background-color: ${esc_html(background_color_hover ?? '')};` });
		}
	}
	const testimonial_content = await render_element(wp, multi_view, { tag: 'div', content: '{{content}}', attrs: { class: 'et_pb_testimonial_content' } });
	const multi_view_icon_off_data_attr = await render_attrs(wp, multi_view, { classes: { et_pb_icon_off: { quote_icon: 'off' }, et_pb_testimonial_no_image: { portrait_url: '__empty' } } });
	// Added span wrapper for comma between Job Title and Company Title
	const metas_string = metas.join('<span class="et_pb_testimonial_separator">,</span> ');
	return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}${multi_view_icon_off_data_attr}>\n\t\t\t\t${parallax_image_background}\n\t\t\t\t${video}\n`
		+ `\t\t\t\t${background_pattern(el)}\n\t\t\t\t${background_mask(el)}\n\t\t\t\t${portrait_image}\n\t\t\t\t<div class="et_pb_testimonial_description">\n`
		+ `\t\t\t\t\t<div class="et_pb_testimonial_description_inner">${testimonial_content}</div>\n\t\t\t\t\t${author}\n\t\t\t\t\t<p class="et_pb_testimonial_meta">${metas_string}</p>\n\t\t\t\t</div>\n\t\t\t</div>`;
}

// The settings render() prints (any value, every device, hover and sticky).
const OWN = ['author', 'job_title', 'company_name', 'url', 'url_new_window', 'portrait_url', 'quote_icon', 'portrait_width', 'portrait_height', 'quote_icon_color',
	'quote_icon_background_color', 'font_icon', 'use_icon_font_size', 'icon_font_size', 'child_filter_hue_rotate', 'child_filter_saturate', 'child_filter_brightness', 'child_filter_contrast',
	'child_filter_invert', 'child_filter_sepia', 'child_filter_opacity', 'child_filter_blur', 'child_mix_blend_mode'];

// ET_Builder_Element::__construct: the shortcode, with the settings its render prints.
add_shortcode('et_pb_testimonial', (wp, atts, content) => _render(wp, 'et_pb_testimonial', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: Object.fromEntries(OWN.map(name => [name, null])),
	responsive: OWN, hover: OWN, sticky: OWN,
	defaults: {
		author: '', job_title: '', company_name: '', url: '', url_new_window: 'off', portrait_url: '', quote_icon: 'on', use_background_color: 'on', background_color: '#f5f5f5',
		portrait_width: '', portrait_height: '', quote_icon_color: '', quote_icon_background_color: '', font_icon: '', use_icon_font_size: 'off', text_orientation: 'left',
		background_layout: 'light', module_id: '',
	},
}), THEME);
