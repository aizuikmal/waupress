// ← wp-content/themes/Divi/includes/builder/module/CircleCounter.php: ET_Builder_Module_Circle_Counter, the Circle Counter
// module. Ported with its default settings (the accent color bar, its margin: 0 auto 30px, centered, light background
// layout) and its main attributes (title, number, percent_sign): no circle colors or opacity, no background image or
// video, one value for every device. The circle is drawn by the theme's scripts (easypiechart, from dynamic assets).
import type { WP } from '../../../../../../wp-settings';
import { esc_attr } from '../../../../../../html';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, get_parallax_image_background, get_text_orientation_classname, module_classname, module_id,
	process_advanced_custom_margin_options, video_background, type Element,
} from '../class-et-builder-element';
import { et_builder_accent_color, et_pb_process_header_level } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, get_value, render_element, type FilterArgs, type MultiView } from './helpers/MultiViewOptions';

// @ports wp-content/themes/Divi/includes/builder/module/CircleCounter.php ET_Builder_Module_Circle_Counter::multi_view_filter_value 4.27.6
function filter_value(raw_value: string, args: FilterArgs, mv: MultiView): string {
	const name = args.name ?? '';
	if (name === 'number') raw_value = raw_value.replaceAll('%', '');
	else if (name === 'percent_sign') raw_value = raw_value === 'on' ? '%' : '&nbsp;';
	if (raw_value && raw_value !== '0' && name === 'title') return _esc_attr(mv.el, name, 'none', raw_value);
	return raw_value;
}

// @ports wp-content/themes/Divi/includes/builder/module/CircleCounter.php ET_Builder_Module_Circle_Counter::render 4.27.6 (default
// settings and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el, filter_value);
	let number = get_value(multi_view, 'number');
	const title = await render_element(wp, multi_view, { tag: et_pb_process_header_level(el.props.title_level, 'h3'), content: '{{title}}', attrs: { class: 'et_pb_module_header' } });
	// The bar color; the circle's color and opacity (no values with default settings) and the tablet, phone, hover and sticky
	// ones (not ported yet: one value for every device) add no data attributes.
	const bar_bg_color = el.props.bar_bg_color, circle_color = el.props.circle_color, circle_color_alpha = el.props.circle_color_alpha;
	number = number.replace(/%/gi, ''); // str_ireplace( '%', '', $number )
	const video = video_background(el);
	const parallax_image_background = get_parallax_image_background(el);
	const circle_color_data = circle_color !== '' ? ` data-color="${esc_attr(circle_color)}"` : '';
	const circle_color_alpha_data = circle_color_alpha !== '' ? ` data-alpha="${esc_attr(circle_color_alpha)}"` : '';
	// Background layout data attributes.
	const data_background_layout = get_background_layout_attrs(el.props);
	const multi_view_data_attr = ''; // render_attrs(): one view
	// Module classnames
	add_classname(el, ['container-width-change-notify', get_text_orientation_classname(el)]);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	if (title !== '') add_classname(el, 'et_pb_with_title');
	// No background image or video: the inner element has no et_pb_with_background class.
	const counter_inner_classname = '';
	const hover = ''; // the hover data attributes: none
	return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}>
				<div class="et_pb_circle_counter_inner${esc_attr(counter_inner_classname)}" data-number-value="${esc_attr(number)}" data-bar-bg-color="${esc_attr(bar_bg_color)}"${circle_color_data}${circle_color_alpha_data}${hover}${multi_view_data_attr}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
					<div class="percent"${hover}><p><span class="percent-value"></span><span class="percent-sign">${get_value(multi_view, 'percent_sign') === 'on' ? '%' : ''}</span></p></div>
					${title}
				</div>
			</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders (the bar color's default is the accent
// color, read per request).
add_shortcode('et_pb_circle_counter', async (wp, atts, content) => _render(wp, 'et_pb_circle_counter', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { title: null, number: null, percent_sign: ['on', 'off'] },
	defaults: {
		title: '', number: '0', percent_sign: 'on', bar_bg_color: await et_builder_accent_color(wp), circle_color: '', circle_color_alpha: '', title_level: 'h3',
		custom_margin: '0px|auto|30px|auto|false|false', custom_padding: '', text_orientation: 'center', background_layout: 'light', module_id: '',
	},
	// process_advanced_custom_margin_options(): the module's default margin, on its main element.
	process_additional_options: (wp, el, render_slug) => process_advanced_custom_margin_options(wp, el, render_slug,
		{ main_css_element: '%%order_class%%.et_pb_circle_counter', important: ['custom_margin'] }),
}), THEME);
