// ← wp-content/themes/Divi/includes/builder/module/Divider.php: ET_Builder_Module_Divider, the Divider module. Ported with
// its default settings and its main attributes (show_divider, color, the line's style, weight and position). The line's
// defaults are Divi's global settings (ET_Global_Settings: solid, 1, top), which _render clears from the props
// (_maybe_remove_global_default_values_from_props), so they print no style; one value for every device.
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
import { generate_responsive_css } from './helpers/ResponsiveOptions';

// ET_Builder_Module_Divider::$defaults: the global settings' values.
const DEFAULTS = { divider_style: 'solid', divider_position: 'top', divider_weight: '1' };

// @ports wp-content/themes/Divi/includes/builder/module/Divider.php ET_Builder_Module_Divider::render 4.27.6 (default settings
// and the main attributes: see the top of this file; one value for every device)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const show_divider = el.props.show_divider;
	const divider_position_customizer = String(await et_get_option(wp, 'et_pb_divider-divider_position', 'top'));
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	const color = el.props.color;
	const { divider_style, divider_weight, divider_position } = el.props;
	// Desktop color is the key to display divider style and weight and set the position class.
	if (show_divider === 'on') {
		if (color !== '' && color !== '0') {
			generate_responsive_css(wp, {
				desktop: {
					'border-top-color': esc_attr(color), 'border-top-style': esc_attr(divider_style),
					'border-top-width': divider_weight !== '' && divider_weight !== '0' ? esc_attr(et_sanitize_input_unit(divider_weight)) : '',
				},
			}, '%%order_class%%:before', '', render_slug, '', 'border');
			// Divider Position Class.
			if (DEFAULTS.divider_position !== divider_position) add_classname(el, `et_pb_divider_position_${divider_position}`);
			else if (DEFAULTS.divider_position !== divider_position_customizer) add_classname(el, [`et_pb_divider_position_${divider_position_customizer}`, 'customized_et_pb_divider_position']);
		}
	}
	// Hover & sticky styles: none (generate_styles( responsive: false )).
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
	return `<div${module_id(el)} class="${module_classname(el)}">${parallax_image_background}${video}${background_pattern(el)}${background_mask(el)}<div class="et_pb_divider_internal"></div></div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders. The props equal to their global
// setting are cleared (_maybe_remove_global_default_values_from_props): style, weight and position.
add_shortcode('et_pb_divider', async (wp, atts, content) => _render(wp, 'et_pb_divider', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { show_divider: ['on', 'off'], color: null, divider_style: null, divider_weight: null, divider_position: ['top', 'center', 'bottom'] },
	defaults: { show_divider: 'on', color: await et_builder_accent_color(wp), ...DEFAULTS, module_id: '' },
}), THEME);
