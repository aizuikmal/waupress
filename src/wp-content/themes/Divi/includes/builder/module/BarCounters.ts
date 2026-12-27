// ← wp-content/themes/Divi/includes/builder/module/BarCounters.php: ET_Builder_Module_Bar_Counters, the Bar Counters module;
// its bars (et_pb_counter) render inside it (BarCountersItem.ts) and read what it passes them. Ported with its default
// settings (the accent color bars, light background layout) and its main attribute (use_percentages): no bar or background
// colors, one value for every device. Its background's parallax image, video, pattern and mask render in each bar
// (BarCountersItem.ts).
import type { WP } from '../../../../../../wp-settings';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { _render, add_classname, builder_state, generate_styles, get_text_orientation_classname, module_classname, module_id, type Element } from '../class-et-builder-element';
import { et_builder_accent_color } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, get_values, type Mode } from './helpers/MultiViewOptions';
import { get_property_values } from './helpers/ResponsiveOptions';

// What the Bar Counters pass their bars (global $et_pb_counters_settings: the module's background settings, which a bar
// without a background of its own renders (its parallax image, video, pattern and mask); its bar color; whether the
// percentages show).
export type CountersSettings = Record<string, string | boolean | Partial<Record<Mode, string>>>;
export const counters_globals = (wp: WP) => builder_state(wp).globals as { et_pb_counters_settings?: CountersSettings };

// The background settings the Bar Counters pass their bars, each with its tablet, phone and hover values (in Divi's order).
const PASSED_BACKGROUND = [
	'background_color', 'background_enable_color', 'use_background_color_gradient', 'background_color_gradient_type', 'background_color_gradient_direction',
	'background_color_gradient_direction_radial', 'background_color_gradient_start', 'background_color_gradient_end', 'background_color_gradient_start_position',
	'background_color_gradient_end_position', 'background_color_gradient_overlays_image', 'background_enable_image', 'background_image', 'background_size',
	'background_position', 'background_repeat', 'background_blend', 'parallax', 'parallax_method', 'background_enable_video_mp4', 'background_enable_video_webm',
	'background_video_mp4', 'background_video_webm', 'background_video_width', 'background_video_height',
	// (then background_video_pause_outside_viewport and allow_player_pause, desktop only)
	'background_pattern_style', 'background_pattern_color', 'background_pattern_transform', 'background_pattern_size', 'background_pattern_width',
	'background_pattern_height', 'background_pattern_repeat_origin', 'background_pattern_horizontal_offset', 'background_pattern_vertical_offset',
	'background_pattern_repeat', 'background_pattern_blend_mode', 'background_enable_pattern_style', 'background_mask_style', 'background_mask_color',
	'background_mask_transform', 'background_mask_aspect_ratio', 'background_mask_size', 'background_mask_width', 'background_mask_height',
	'background_mask_position', 'background_mask_horizontal_offset', 'background_mask_vertical_offset', 'background_mask_blend_mode', 'background_enable_mask_style',
];

// @ports wp-content/themes/Divi/includes/builder/module/BarCounters.php ET_Builder_Module_Bar_Counters::before_render 4.27.6
// (not sticky)
function before_render(wp: WP, el: Element) {
	const bar_bg_color_values = get_property_values(el.props, 'bar_bg_color');
	const p = (name: string) => el.props[name] ?? '';
	const passed: Record<string, string> = { background_last_edited: p('background_last_edited'), background__hover_enabled: p('background__hover_enabled') };
	for (const base of PASSED_BACKGROUND) {
		for (const view of ['', '_tablet', '_phone', '__hover']) passed[base + view] = p(base + view);
		if (base === 'background_video_height') Object.assign(passed, { background_video_pause_outside_viewport: p('background_video_pause_outside_viewport'), allow_player_pause: p('allow_player_pause') });
	}
	counters_globals(wp).et_pb_counters_settings = {
		...passed,
		bar_bg_color: bar_bg_color_values.desktop, bar_bg_color_tablet: bar_bg_color_values.tablet, bar_bg_color_phone: bar_bg_color_values.phone,
		use_percentages: get_values(et_pb_multi_view_options(el), 'use_percentages'),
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
