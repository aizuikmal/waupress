// ← wp-content/themes/Divi/includes/builder/module/Divider.php: ET_Builder_Module_Divider, the Divider module: show_divider,
// the line's color, style, weight and position per device, its color and weight on hover and sticky. The line's defaults are
// Divi's global settings (ET_Global_Settings: solid, 1, top), which _render clears from the props
// (_maybe_remove_global_default_values_from_props), so they print no style.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr } from '../../../../../../html';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { et_get_option } from '../../../epanel/custom_functions';
import {
	_render, add_classname, get_media_query, set_style, background_mask, background_pattern, generate_styles, get_parallax_image_background, module_classname, module_id, remove_classname,
	video_background, type Element,
} from '../class-et-builder-element';
import { et_builder_accent_color, et_sanitize_input_unit } from '../functions';
import { generate_responsive_css, get_property_values } from './helpers/ResponsiveOptions';
import { et_pb_multi_view_options, render_attrs } from './helpers/MultiViewOptions';

// ET_Builder_Module_Divider::$defaults: the global settings' values.
const DEFAULTS = { divider_style: 'solid', divider_position: 'top', divider_weight: '1' };

// @ports wp-content/themes/Divi/includes/builder/module/Divider.php ET_Builder_Module_Divider::render 4.27.6
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	const show_divider = el.props.show_divider;
	const divider_position_customizer = String(await et_get_option(wp, 'et_pb_divider-divider_position', 'top'));
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	const filled = (v: string) => v !== '' && v !== '0'; // ! empty()
	const color = el.props.color;
	const { tablet: color_tablet, phone: color_phone } = get_property_values(el.props, 'color');
	const divider_style = el.props.divider_style;
	const { tablet: divider_style_tablet, phone: divider_style_phone } = get_property_values(el.props, 'divider_style');
	const divider_weight = el.props.divider_weight;
	const { tablet: divider_weight_tablet, phone: divider_weight_phone } = get_property_values(el.props, 'divider_weight');
	const divider_position = el.props.divider_position;
	const { tablet: divider_position_tablet, phone: divider_position_phone } = get_property_values(el.props, 'divider_position');
	// In Divider module, divider color is really important: the divider won't be displayed, unless we set divider color for
	// Desktop. Desktop Color is not empty: render divider style and weight, and the position class, for all devices.
	if (show_divider === 'on') {
		// Responsive Color, Divider Style, and Divider Weight.
		const divider_styles_values: Record<string, Record<string, string>> = {};
		for (const device of ['desktop', 'tablet', 'phone'] as const) {
			const is_desktop = device === 'desktop';
			// Get divider color and set general color variables.
			const divider_color_value = is_desktop ? color : device === 'tablet' ? color_tablet : color_phone;
			// Ensure color value is not empty. At least desktop color.
			if (!filled(color) && !filled(divider_color_value)) continue;
			const divider_style_value = is_desktop ? divider_style : device === 'tablet' ? divider_style_tablet : divider_style_phone;
			const divider_weight_value = is_desktop ? divider_weight : device === 'tablet' ? divider_weight_tablet : divider_weight_phone;
			divider_styles_values[device] = {
				'border-top-color': esc_attr(divider_color_value), 'border-top-style': esc_attr(divider_style_value),
				'border-top-width': filled(divider_weight_value) ? esc_attr(et_sanitize_input_unit(divider_weight_value)) : '',
			};
		}
		generate_responsive_css(wp, divider_styles_values, '%%order_class%%:before', '', render_slug, '', 'border');
		// Divider Position Class.
		if (filled(color)) {
			if (DEFAULTS.divider_position !== divider_position) add_classname(el, `et_pb_divider_position_${divider_position}`);
			else if (DEFAULTS.divider_position !== divider_position_customizer) add_classname(el, [`et_pb_divider_position_${divider_position_customizer}`, 'customized_et_pb_divider_position']);
		}
		if (filled(divider_position_tablet) && (filled(color) || filled(color_tablet))) add_classname(el, `et_pb_divider_position_${divider_position_tablet}_tablet`);
		if (filled(divider_position_phone) && (filled(color) || filled(color_phone))) add_classname(el, `et_pb_divider_position_${divider_position_phone}_phone`);
	}
	// Hover & sticky styles.
	await generate_styles(wp, el, { responsive: false, base_attr_name: 'color', selector: '%%order_class%%:before', css_property: 'border-top-color', render_slug, type: 'color' });
	await generate_styles(wp, el, { responsive: false, base_attr_name: 'divider_weight', selector: '%%order_class%%:before', css_property: 'border-top-width', render_slug, type: 'range' });
	// The line follows the custom padding (each device's).
	for (const [suffix, media] of [['', null], ['_tablet', 'max_width_980'], ['_phone', 'max_width_767']] as const) {
		const custom_padding = el.props[`custom_padding${suffix}`] ?? '';
		if (custom_padding === '' || custom_padding === '|||') continue;
		const spacing = (corner: number) => { const v = custom_padding.split('|')[corner]; return v !== undefined && v !== '' ? v : '0px'; }; // et_pb_get_spacing()
		set_style(wp, render_slug, {
			selector: '%%order_class%%:before',
			declaration: `width: auto; top: ${esc_attr(spacing(0))}; right: ${esc_attr(spacing(1))}; left: ${esc_attr(spacing(3))};`,
			...(media ? { media_query: get_media_query(media) } : {}),
		});
	}
	// Module classnames
	add_classname(el, 'et_pb_space');
	if (show_divider !== 'on') {
		remove_classname(el, 'et_pb_divider');
		add_classname(el, 'et_pb_divider_hidden');
	}
	const multi_view_data_attr = await render_attrs(wp, multi_view, { classes: { et_pb_divider: { show_divider: 'on' }, et_pb_divider_hidden: { show_divider: 'off' } } });
	return `<div${module_id(el)} class="${module_classname(el)}"${multi_view_data_attr}>${parallax_image_background}${video}${background_pattern(el)}${background_mask(el)}<div class="et_pb_divider_internal"></div></div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders. The props equal to their global
// setting are cleared (_maybe_remove_global_default_values_from_props): style, weight and position.
add_shortcode('et_pb_divider', async (wp, atts, content) => _render(wp, 'et_pb_divider', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { show_divider: ['on', 'off'], color: null, divider_style: null, divider_weight: null, divider_position: ['top', 'center', 'bottom'] },
	// The color, style, weight and position per device; the color and weight on hover and sticky (generate_styles).
	responsive: ['color', 'divider_style', 'divider_weight', 'divider_position'], hover: ['color', 'divider_weight'], sticky: ['color', 'divider_weight'],
	defaults: { show_divider: 'on', color: await et_builder_accent_color(wp), ...DEFAULTS, module_id: '' },
}), THEME);
