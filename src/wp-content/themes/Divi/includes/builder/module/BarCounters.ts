// ← wp-content/themes/Divi/includes/builder/module/BarCounters.php: ET_Builder_Module_Bar_Counters, the Bar Counters module;
// its bars (et_pb_counter) render inside it (BarCountersItem.ts) and read what it passes them. Ported with its settings
// (use_percentages, the bar color, text orientation and background layout per device, hover and sticky; the design settings:
// the generic processors). Its background's parallax image, video, pattern and mask render in each bar
// (BarCountersItem.ts).
import type { WP } from '../../../../../../wp-settings';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { _render, add_classname, builder_state, generate_styles, get_text_orientation_classname, is_inside_sticky_module, module_classname, module_id, type Element } from '../class-et-builder-element';
import { et_builder_accent_color } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, get_values, type Mode } from './helpers/MultiViewOptions';
import { get_property_values } from './helpers/ResponsiveOptions';
import * as sticky_options from './helpers/StickyOptions';

// What the Bar Counters pass their bars (global $et_pb_counters_settings: its background settings, its bar color, whether
// the percentages show, whether it sticks).
export type CountersSettings = Record<string, string | boolean | Partial<Record<Mode, string>>>;
export const counters_globals = (wp: WP) => builder_state(wp).globals as { et_pb_counters_settings?: CountersSettings };

// The background settings passed with their tablet, phone and hover values (Background Color, Gradient, Image, Parallax,
// Video, Pattern, Mask, in before_render()'s order).
const BACKGROUND_SETTINGS = [
	'background_color', 'background_enable_color', 'use_background_color_gradient', 'background_color_gradient_type',
	'background_color_gradient_direction', 'background_color_gradient_direction_radial', 'background_color_gradient_start',
	'background_color_gradient_end', 'background_color_gradient_start_position', 'background_color_gradient_end_position',
	'background_color_gradient_overlays_image', 'background_enable_image', 'background_image', 'background_size', 'background_position',
	'background_repeat', 'background_blend', 'parallax', 'parallax_method', 'background_enable_video_mp4', 'background_enable_video_webm',
	'background_video_mp4', 'background_video_webm', 'background_video_width', 'background_video_height', 'background_pattern_style',
	'background_pattern_color', 'background_pattern_transform', 'background_pattern_size', 'background_pattern_width',
	'background_pattern_height', 'background_pattern_repeat_origin', 'background_pattern_horizontal_offset',
	'background_pattern_vertical_offset', 'background_pattern_repeat', 'background_pattern_blend_mode', 'background_enable_pattern_style',
	'background_mask_style', 'background_mask_color', 'background_mask_transform', 'background_mask_aspect_ratio', 'background_mask_size',
	'background_mask_width', 'background_mask_height', 'background_mask_position', 'background_mask_horizontal_offset',
	'background_mask_vertical_offset', 'background_mask_blend_mode', 'background_enable_mask_style',
];

// @ports wp-content/themes/Divi/includes/builder/module/BarCounters.php ET_Builder_Module_Bar_Counters::before_render 4.27.6
function before_render(wp: WP, el: Element) {
	const bar_bg_color_values = get_property_values(el.props, 'bar_bg_color');
	const settings: CountersSettings = {
		background_last_edited: el.props.background_last_edited ?? '',
		background__hover_enabled: el.props.background__hover_enabled ?? '',
	};
	for (const name of BACKGROUND_SETTINGS) {
		for (const suffix of ['', '_tablet', '_phone', '__hover']) settings[`${name}${suffix}`] = el.props[`${name}${suffix}`] ?? '';
		if (name === 'background_video_height') {
			settings.background_video_pause_outside_viewport = el.props.background_video_pause_outside_viewport ?? '';
			settings.allow_player_pause = el.props.allow_player_pause ?? '';
		}
	}
	Object.assign(settings, {
		bar_bg_color: bar_bg_color_values.desktop ?? '', bar_bg_color_tablet: bar_bg_color_values.tablet ?? '', bar_bg_color_phone: bar_bg_color_values.phone ?? '',
		use_percentages: get_values(et_pb_multi_view_options(el), 'use_percentages'),
		// Sticky Element.
		is_sticky_module: sticky_options.is_sticky_module(el.props, is_inside_sticky_module(wp)),
	});
	counters_globals(wp).et_pb_counters_settings = settings;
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
	// Sticky & Hover style rendering.
	await generate_styles(wp, el, { responsive: false, render_slug, base_attr_name: 'background_color', css_property: 'background-color', hover_pseudo_selector_location: 'suffix',
		sticky_pseudo_selector_location: 'prefix', selector: '%%order_class%% .et_pb_counter_container' });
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
	allowed: { use_percentages: ['on', 'off'], bar_bg_color: null, text_orientation: ['left', 'center', 'right', 'justified'], background_layout: ['light', 'dark'] },
	responsive: ['bar_bg_color', 'use_percentages', 'text_orientation', 'background_layout'], hover: ['bar_bg_color', 'use_percentages', 'background_layout'],
	sticky: ['bar_bg_color', 'background_layout'],
	defaults: {
		bar_bg_color: await et_builder_accent_color(wp), use_percentages: 'on', background_color: '', background_enable_color: 'on', use_background_color_gradient: 'off',
		background_image: '', text_orientation: '', background_layout: 'light', module_id: '',
	},
	before_render,
}), THEME);
