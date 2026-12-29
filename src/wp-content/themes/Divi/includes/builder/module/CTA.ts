// ← wp-content/themes/Divi/includes/builder/module/CTA.php: ET_Builder_Module_CTA, the Call To Action module. Ported with
// its default settings (the accent color background, centered light text on dark) and its main attributes (title,
// button_text, button_url, url_new_window, the content): no custom button, no other background.
import type { WP } from '../../../../../../wp-settings';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, get_parallax_image_background, get_text_orientation_classname, module_classname, module_id,
	remove_classname, render_button, video_background, type Element,
	custom_icons,
} from '../class-et-builder-element';
import { et_builder_accent_color, et_pb_process_header_level } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, has_value, render_attrs, render_element } from './helpers/MultiViewOptions';
import { get_composite_property_values, get_field_name } from './helpers/ResponsiveOptions';
import { get_compose_value } from './helpers/HoverOptions';

// @ports wp-content/themes/Divi/includes/builder/module/CTA.php ET_Builder_Module_CTA::render 4.27.6 (default settings and the
// main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, _render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	const title = await render_element(wp, multi_view, { tag: et_pb_process_header_level(el.props.header_level, 'h2'), content: '{{title}}', attrs: { class: 'et_pb_module_header' } });
	const button_url = el.props.button_url.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
	const button_text = _esc_attr(el, 'button_text', 'limited');
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// Module classnames
	add_classname(el, ['et_pb_promo', get_text_orientation_classname(el)]);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	// Background color class.
	for (const [mode, value] of Object.entries(get_composite_property_values(el.props, 'background', 'use_background_color'))) {
		// Ensure value is not empty.
		if (!value) continue;
		const is_value_on = value === 'on';
		// Desktop doesn't need has background class.
		if (mode === 'desktop' && is_value_on) continue;
		add_classname(el, get_field_name(`et_pb_${is_value_on ? 'has' : 'no'}_bg`, mode));
	}
	const use_background_color_hover = get_compose_value('use_background_color', 'background', el.props, '');
	// (Divi's: "on", not "no", when hover is off)
	if (use_background_color_hover) add_classname(el, `et_pb_${use_background_color_hover === 'on' ? 'has' : 'on'}_bg_hover`);
	// Remove automatically added classname
	remove_classname(el, 'et_pb_cta');
	const button = await render_button(wp, {
		button_classname: ['et_pb_promo_button'], button_custom: el.props.custom_button, button_rel: el.props.button_rel, button_text, button_text_escaped: true, button_url, ...custom_icons(el.props, 'button_icon'),
		url_new_window: el.props.url_new_window, display_button: button_url !== '' && has_value(multi_view, 'button_text'),
		multi_view_data: await render_attrs(wp, multi_view, { content: '{{button_text}}', visibility: { button_text: '__not_empty', button_url: '__not_empty' } }),
	});
	const data_background_layout = get_background_layout_attrs(el.props);
	const content = await render_element(wp, multi_view, { tag: 'div', content: '{{content}}' });
	const content_wrapper = await render_element(wp, multi_view, {
		tag: 'div', content: `${title}${content}`, attrs: { class: 'et_pb_promo_description' }, classes: { et_multi_view_hidden: { title: '__empty', content: '__empty' } },
	});
	return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}>\n\t\t\t\t${parallax_image_background}\n\t\t\t\t${video}\n\t\t\t\t${background_pattern(el)}\n\t\t\t\t${background_mask(el)}\n\t\t\t\t${content_wrapper}\n\t\t\t\t${button}\n\t\t\t</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders (the background color's default is the
// accent color, read per request).
add_shortcode('et_pb_cta', async (wp, atts, content) => _render(wp, 'et_pb_cta', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { title: null, button_text: null, button_url: null, url_new_window: ['on', 'off'], header_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] },
	defaults: {
		title: '', button_url: '', button_rel: '', button_text: '', url_new_window: 'off', custom_button: 'off', header_level: 'h2', background_color: await et_builder_accent_color(wp),
		use_background_color: 'on', text_orientation: 'center', background_layout: 'dark', module_id: '',
	},
}), THEME);
