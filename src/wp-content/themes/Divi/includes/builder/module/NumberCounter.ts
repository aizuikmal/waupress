// ← wp-content/themes/Divi/includes/builder/module/NumberCounter.php: ET_Builder_Module_Number_Counter, the Number Counter
// module. Ported with its default settings (the number's accent color, centered, light background layout) and its main
// attributes (title, number, percent_sign): no counter colors or fonts, one value for every device. The count itself
// runs in the theme's scripts (easypiechart, from dynamic assets).
import type { WP } from '../../../../../../wp-settings';
import { esc_attr } from '../../../../../../html';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, get_parallax_image_background, get_text_orientation_classname, module_classname, module_id,
	process_advanced_fonts_options, video_background, type Element,
} from '../class-et-builder-element';
import { et_builder_accent_color, et_pb_process_header_level } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, get_value, render_element, type FilterArgs, type MultiView } from './helpers/MultiViewOptions';

// @ports wp-content/themes/Divi/includes/builder/module/NumberCounter.php ET_Builder_Module_Number_Counter::multi_view_filter_value 4.27.6
function filter_value(raw_value: string, args: FilterArgs, mv: MultiView): string {
	const name = args.name ?? '';
	if (name === 'number') {
		if (args.attr_key === 'data-number-separator') return raw_value.indexOf(',') > 0 ? ',' : '';
		return raw_value.replaceAll('%', '');
	} else if (name === 'percent_sign') {
		return raw_value === 'on' ? '%' : '&nbsp;';
	}
	if (raw_value && raw_value !== '0' && name === 'title') return _esc_attr(mv.el, name, 'none', raw_value);
	return raw_value;
}

// @ports wp-content/themes/Divi/includes/builder/module/NumberCounter.php ET_Builder_Module_Number_Counter::render 4.27.6 (default
// settings and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el, filter_value);
	let number = el.props.number;
	const title = await render_element(wp, multi_view, { tag: et_pb_process_header_level(el.props.title_level, 'h3'), content: '{{title}}', attrs: { class: 'title' } });
	const counter_color = el.props.counter_color;
	// et_builder_has_limitation( 'register_fittext_script' ): not the Divi Builder plugin.
	const separator = number.indexOf(',') > 0 ? ',' : '';
	number = number.replace(/%|,/gi, ''); // str_ireplace( array( '%', ',' ), '', $number )
	const video = video_background(el);
	const parallax_image_background = get_parallax_image_background(el);
	// Module classnames
	add_classname(el, [get_text_orientation_classname(el)]);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	if (title !== '') add_classname(el, 'et_pb_with_title');
	const data_background_layout = get_background_layout_attrs(el.props);
	const multi_view_data_attr = ''; // render_attrs(): one view
	return `<div${module_id(el)} class="${module_classname(el)}" data-number-value="${esc_attr(number)}" data-number-separator="${esc_attr(separator)}"${data_background_layout}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				<div class="percent" ${counter_color !== '' ? ` style="color:${esc_attr(counter_color)}"` : ''}${multi_view_data_attr}><p><span class="percent-value"></span><span class="percent-sign">${get_value(multi_view, 'percent_sign') === 'on' ? '%' : ''}</span></p></div>
				${title}
			</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders (the number's text color default is the
// accent color, read per request).
add_shortcode('et_pb_number_counter', async (wp, atts, content) => _render(wp, 'et_pb_number_counter', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { title: null, number: null, percent_sign: ['on', 'off'] },
	defaults: {
		title: '', number: '0', percent_sign: 'on', counter_color: '', title_level: 'h3', number_text_color: await et_builder_accent_color(wp), text_orientation: 'center',
		background_layout: 'light', module_id: '',
	},
	// process_advanced_fonts_options(): the number's text color (its default; the old counter_color option is empty).
	process_additional_options: async (wp, el, render_slug) => process_advanced_fonts_options(wp, el, render_slug, [
		{ name: 'title', main: '%%order_class%%.et_pb_number_counter h3, %%order_class%%.et_pb_number_counter h1.title, %%order_class%%.et_pb_number_counter h2.title, %%order_class%%.et_pb_number_counter h4.title, %%order_class%%.et_pb_number_counter h5.title, %%order_class%%.et_pb_number_counter h6.title' },
		{ name: 'number', main: '%%order_class%%.et_pb_number_counter .percent p', old_option_ref: 'counter_color', text_color_default: await et_builder_accent_color(wp) },
	]),
}), THEME);
