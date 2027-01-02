// ← wp-content/themes/Divi/includes/builder/module/CircleCounter.php: ET_Builder_Module_Circle_Counter, the Circle Counter
// module (title, number, percent sign; the bar and circle colors and the circle's opacity, per device, on hover and sticky,
// as data attributes). The circle is drawn by the theme's scripts (easypiechart, from dynamic assets).
import type { WP } from '../../../../../../wp-settings';
import { esc_attr } from '../../../../../../html';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { is_inside_sticky_module,
	_esc_attr, _render, add_classname, background_mask, background_pattern, get_parallax_image_background, get_sticky_id,
	get_text_orientation_classname, module_classname, module_id, port_setting, video_background, type Element,
} from '../class-et-builder-element';
import { et_builder_accent_color, et_pb_process_header_level } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import * as hover_options from './helpers/HoverOptions';
import { et_pb_multi_view_options, get_value, render_attrs, render_element, type FilterArgs, type MultiView } from './helpers/MultiViewOptions';
import { get_inheritance_background_value, get_property_values, is_responsive_enabled } from './helpers/ResponsiveOptions';
import * as sticky_options from './helpers/StickyOptions';

// The bar and circle colors and the circle's opacity, which render() prints as data attributes for every value and variant
// (tablet, phone, hover, sticky).
port_setting((name, _field, slug) => slug === 'et_pb_circle_counter' && ['bar_bg_color', 'circle_color', 'circle_color_alpha'].includes(name));

// @ports wp-content/themes/Divi/includes/builder/module/CircleCounter.php ET_Builder_Module_Circle_Counter::multi_view_filter_value 4.27.6
function filter_value(raw_value: string, args: FilterArgs, mv: MultiView): string {
	const name = args.name ?? '';
	if (name === 'number') raw_value = raw_value.replaceAll('%', '');
	else if (name === 'percent_sign') raw_value = raw_value === 'on' ? '%' : '&nbsp;';
	if (raw_value && raw_value !== '0' && name === 'title') return _esc_attr(mv.el, name, 'none', raw_value);
	return raw_value;
}

// @ports wp-content/themes/Divi/includes/builder/module/CircleCounter.php ET_Builder_Module_Circle_Counter::render 4.27.6
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el, filter_value);
	let number = get_value(multi_view, 'number');
	const title = await render_element(wp, multi_view, { tag: et_pb_process_header_level(el.props.title_level, 'h3'), content: '{{title}}', attrs: { class: 'et_pb_module_header' } });
	// (custom_padding, its tablet and phone values and title_level are read into variables render() does not use.)

	const bar_bg_color = el.props.bar_bg_color;
	const bar_bg_color_values = get_property_values(el.props, 'bar_bg_color');
	const bar_bg_color_tablet = bar_bg_color_values.tablet ?? '';
	const bar_bg_color_phone = bar_bg_color_values.phone ?? '';
	const bar_bg_color_hover = hover_options.get_value('bar_bg_color', el.props, '') ?? '';
	const bar_bg_color_hover_enabled = hover_options.is_enabled('bar_bg_color', el.props); // et_builder_is_hover_enabled()
	const bar_bg_color_sticky = sticky_options.get_value('bar_bg_color', el.props, '') ?? '';

	const circle_color = el.props.circle_color;
	const circle_color_values = get_property_values(el.props, 'circle_color');
	const circle_color_tablet = circle_color_values.tablet ?? '';
	const circle_color_phone = circle_color_values.phone ?? '';
	const circle_color_hover = hover_options.get_value('circle_color', el.props, '') ?? '';
	const circle_color_hover_enabled = hover_options.is_enabled('circle_color', el.props);
	const circle_color_sticky = sticky_options.get_value('circle_color', el.props, '') ?? '';

	const circle_color_alpha = el.props.circle_color_alpha;
	const circle_color_alpha_values = get_property_values(el.props, 'circle_color_alpha');
	const circle_color_alpha_tablet = circle_color_alpha_values.tablet ?? '';
	const circle_color_alpha_phone = circle_color_alpha_values.phone ?? '';
	const circle_color_alpha_hover = hover_options.get_value('circle_color_alpha', el.props, '') ?? '';
	const circle_color_alpha_hover_enable = hover_options.is_enabled('circle_color_alpha', el.props);
	const circle_color_alpha_sticky = sticky_options.get_value('circle_color_alpha', el.props, '') ?? '';

	number = number.replace(/%/gi, ''); // str_ireplace( '%', '', $number )

	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);

	const bar_bg_color_data_tablet = bar_bg_color_tablet !== '' ? ` data-bar-bg-color-tablet="${esc_attr(bar_bg_color_tablet)}"` : '';
	const bar_bg_color_data_phone = bar_bg_color_phone !== '' ? ` data-bar-bg-color-phone="${esc_attr(bar_bg_color_phone)}"` : '';
	const bar_bg_color_data_hover = bar_bg_color_hover !== '' && bar_bg_color_hover_enabled ? ` data-bar-bg-color-hover="${esc_attr(bar_bg_color_hover)}"` : '';
	const bar_bg_color_data_sticky = bar_bg_color_sticky !== '' ? ` data-bar-bg-color-sticky="${esc_attr(bar_bg_color_sticky)}"` : '';

	const circle_color_data = circle_color !== '' ? ` data-color="${esc_attr(circle_color)}"` : '';
	const circle_color_data_tablet = circle_color_tablet !== '' ? ` data-color-tablet="${esc_attr(circle_color_tablet)}"` : '';
	const circle_color_data_phone = circle_color_phone !== '' ? ` data-color-phone="${esc_attr(circle_color_phone)}"` : '';
	const circle_color_data_hover = circle_color_hover !== '' && circle_color_hover_enabled ? ` data-color-hover="${esc_attr(circle_color_hover)}"` : '';
	const circle_color_data_sticky = circle_color_sticky !== '' ? ` data-color-sticky="${esc_attr(circle_color_sticky)}"` : '';

	const circle_color_alpha_data = circle_color_alpha !== '' ? ` data-alpha="${esc_attr(circle_color_alpha)}"` : '';
	const circle_color_alpha_data_tablet = circle_color_alpha_tablet !== '' ? ` data-alpha-tablet="${esc_attr(circle_color_alpha_tablet)}"` : '';
	const circle_color_alpha_data_phone = circle_color_alpha_phone !== '' ? ` data-alpha-phone="${esc_attr(circle_color_alpha_phone)}"` : '';
	const circle_color_alpha_data_hover = circle_color_alpha_hover !== '' && circle_color_alpha_hover_enable ? ` data-alpha-hover="${esc_attr(circle_color_alpha_hover)}"` : '';
	const circle_color_alpha_data_sticky = circle_color_alpha_sticky !== '' ? ` data-alpha-sticky="${esc_attr(circle_color_alpha_sticky)}"` : '';

	// Sticky id. (is_sticky_module() reads the global $is_inside_sticky_module: by now the value its last child left)
	const data_sticky_id = sticky_options.is_sticky_module(el.props, is_inside_sticky_module(wp)) ? ` data-sticky-id="${esc_attr(get_sticky_id(wp, render_slug) || '')}"` : '';

	// Background layout data attributes.
	const data_background_layout = get_background_layout_attrs(el.props);

	const multi_view_data_attr = await render_attrs(wp, multi_view, { attrs: { 'data-number-value': '{{number}}', 'data-percent-sign': '{{percent_sign}}' }, classes: { et_pb_with_title: { title: '__not_empty' } } });

	// Module classnames
	add_classname(el, ['container-width-change-notify', get_text_orientation_classname(el)]);

	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));

	if (title !== '') add_classname(el, 'et_pb_with_title');

	// Check Background Image.
	const is_background_responsive = is_responsive_enabled(el.props, 'background');
	let background_image = el.props.background_image ?? '';
	let counter_inner_classname = '';

	if (background_image === '' && is_background_responsive) {
		const background_image_tablet = get_inheritance_background_value(el.props, 'background_image', 'tablet');
		const background_image_phone = get_inheritance_background_value(el.props, 'background_image', 'phone');
		background_image = background_image_tablet !== '' ? background_image_tablet : background_image_phone;
	}

	// We need to add et_pb_with_background class for the et_pb_circle_counter_inner element,
	// when Background Image is used, so that would apply default styles for background image.
	if ((video !== '' && video !== '0') || background_image !== '') {
		counter_inner_classname = ' et_pb_with_background';
	}

	return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}>
				<div class="et_pb_circle_counter_inner${esc_attr(counter_inner_classname)}" data-number-value="${esc_attr(number)}" data-bar-bg-color="${esc_attr(bar_bg_color)}"${circle_color_data}${circle_color_alpha_data}${bar_bg_color_data_tablet}${bar_bg_color_data_phone}${circle_color_data_tablet}${circle_color_data_phone}${circle_color_alpha_data_tablet}${circle_color_alpha_data_phone}${bar_bg_color_data_hover}${circle_color_data_hover}${circle_color_alpha_data_hover}${multi_view_data_attr}${bar_bg_color_data_sticky}${circle_color_data_sticky}${circle_color_alpha_data_sticky}${data_sticky_id}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
					<div class="percent"${circle_color_data_hover}><p><span class="percent-value"></span><span class="percent-sign">${get_value(multi_view, 'percent_sign') === 'on' ? '%' : ''}</span></p></div>
					${title}
				</div>
			</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders (the bar color's default is the accent
// color, read per request).
add_shortcode('et_pb_circle_counter', async (wp, atts, content) => _render(wp, 'et_pb_circle_counter', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { title: null, number: null, percent_sign: ['on', 'off'], title_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] },
	defaults: {
		title: '', number: '0', percent_sign: 'on', bar_bg_color: await et_builder_accent_color(wp), circle_color: '', circle_color_alpha: '', title_level: 'h3',
		custom_margin: '0px|auto|30px|auto|false|false', custom_padding: '', text_orientation: 'center', background_layout: 'light', module_id: '',
	},
}), THEME);
