// ← wp-content/themes/Divi/includes/builder/module/BarCounters.php: ET_Builder_Module_Bar_Counters, the Bar Counters module;
// its bars (et_pb_counter) render inside it (BarCountersItem.ts) and read what it passes them. Ported with its default
// settings (the accent color bars, light background layout) and its main attribute (use_percentages): no bar or background
// colors, one value for every device.
import type { WP } from '../../../../../../wp-settings';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { _render, add_classname, builder_state, generate_styles, get_text_orientation_classname, module_classname, module_id, type Element } from '../class-et-builder-element';
import { et_builder_accent_color } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, get_value } from './helpers/MultiViewOptions';
import { get_property_values } from './helpers/ResponsiveOptions';

// What the Bar Counters pass their bars (global $et_pb_counters_settings: of the module's background settings, the
// color and its toggle, the image and gradient the bars read; its bar color; whether the percentages show).
export type CountersSettings = Record<string, string | boolean>;
export const counters_globals = (wp: WP) => builder_state(wp).globals as { et_pb_counters_settings?: CountersSettings };

// @ports wp-content/themes/Divi/includes/builder/module/BarCounters.php ET_Builder_Module_Bar_Counters::before_render 4.27.6
// (no responsive, hover or sticky values; the background settings a bar reads with default settings)
function before_render(wp: WP, el: Element) {
	const bar_bg_color_values = get_property_values(el.props, 'bar_bg_color');
	counters_globals(wp).et_pb_counters_settings = {
		background_color: el.props.background_color, background_enable_color: el.props.background_enable_color,
		use_background_color_gradient: el.props.use_background_color_gradient, background_image: el.props.background_image,
		bar_bg_color: bar_bg_color_values.desktop, bar_bg_color_tablet: bar_bg_color_values.tablet, bar_bg_color_phone: bar_bg_color_values.phone,
		use_percentages: get_value(et_pb_multi_view_options(el), 'use_percentages'), // get_values(): every mode has the desktop value
		is_sticky_module: false,
	};
}

// @ports wp-content/themes/Divi/includes/builder/module/BarCounters.php ET_Builder_Module_Bar_Counters::render 4.27.6 (default
// settings: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	// Module classname
	add_classname(el, ['et-waypoint']);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	add_classname(el, get_text_orientation_classname(el));
	const data_background_layout = get_background_layout_attrs(el.props);
	// Sticky & Hover style rendering: none (generate_styles( responsive: false )).
	await generate_styles(wp, el, { responsive: false, render_slug, base_attr_name: 'background_color', css_property: 'background-color', selector: '%%order_class%% .et_pb_counter_container' });
	await generate_styles(wp, el, { responsive: false, render_slug, base_attr_name: 'bar_bg_color', css_property: 'background-color', selector: '%%order_class%% .et_pb_counter_amount' });
	const output = `<ul${module_id(el)} class="${module_classname(el)}"${data_background_layout}>
				${el.content}
			</ul>`;
	// Reset passed value.
	counters_globals(wp).et_pb_counters_settings = {};
	return output;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders (the bar color's default is the accent
// color, read per request).
add_shortcode('et_pb_counters', async (wp, atts, content) => _render(wp, 'et_pb_counters', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { use_percentages: ['on', 'off'] },
	defaults: {
		bar_bg_color: await et_builder_accent_color(wp), use_percentages: 'on', background_color: '', background_enable_color: 'on', use_background_color_gradient: 'off',
		background_image: '', text_orientation: '', background_layout: 'light', module_id: '',
	},
	before_render,
}), THEME);
