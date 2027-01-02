// ← wp-content/themes/Divi/includes/builder/module/Slider.php: ET_Builder_Module_Slider, the Slider module; its slides
// (et_pb_slide) render inside it (SliderItem.ts) and read what it passes them. Ported with its default settings (its
// overflow, hidden), its main attributes (show_arrows, show_pagination, auto, auto_speed, auto_ignore_hover, what shows on
// phones), its background, overlays, header level and button icons (passed to its slides, with its parallax image and video)
// and its navigation colors.
import type { WP } from '../../../../../../wp-settings';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { esc_html } from '../../../../../../html';
import { _render, add_classname, builder_state, generate_responsive_hover_style, get_parallax_image_background, is_inside_sticky_module, module_classname, module_id, set_style, video_background, type Element } from '../class-et-builder-element';
import { et_pb_multi_view_options, has_value, render_attrs } from './helpers/MultiViewOptions';
import { generate_responsive_css, get_property_values } from './helpers/ResponsiveOptions';
import { get_hover_enabled_field, get_hover_field } from './helpers/HoverOptions';
import * as sticky_options from './helpers/StickyOptions';
import { get_arrows_selector, get_dots_selector } from './helpers/Slider';

// What the Slider passes its slides (global $et_pb_slider_item_num, $et_pb_slider_show_mobile, $et_pb_slider_custom_icon,
// $et_pb_slider_button_rel, $et_pb_slider: the module's settings the slides inherit).
export type SliderGlobals = {
	et_pb_slider_item_num?: number;
	et_pb_slider_show_mobile?: { show_content_on_mobile: string; show_cta_on_mobile: string };
	et_pb_slider_custom_icon?: string; et_pb_slider_custom_icon_tablet?: string; et_pb_slider_custom_icon_phone?: string;
	et_pb_slider_button_rel?: string;
	et_pb_slider?: Record<string, string>;
};
export const slider_globals = (wp: WP) => builder_state(wp).globals as SliderGlobals;

// The background settings the Slider passes its slides, each with its tablet, phone and hover values.
const PASSED_BACKGROUND = [
	'background_enable_color', 'background_color', 'use_background_color_gradient', 'background_color_gradient_repeat', 'background_color_gradient_type',
	'background_color_gradient_direction', 'background_color_gradient_direction_radial', 'background_color_gradient_stops', 'background_color_gradient_overlays_image',
	'background_color_gradient_start', 'background_color_gradient_end', 'background_color_gradient_start_position', 'background_color_gradient_end_position',
	'background_enable_image', 'background_image', 'background_size', 'background_position', 'background_repeat', 'background_blend', 'parallax', 'parallax_method',
	'background_enable_video_mp4', 'background_enable_video_webm', 'background_video_mp4', 'background_video_webm', 'background_video_width', 'background_video_height',
	'background_pattern_style', 'background_pattern_color', 'background_pattern_transform', 'background_pattern_size', 'background_pattern_width', 'background_pattern_height',
	'background_pattern_repeat_origin', 'background_pattern_horizontal_offset', 'background_pattern_vertical_offset', 'background_pattern_repeat', 'background_pattern_blend_mode',
	'background_enable_pattern_style', 'background_mask_style', 'background_mask_color', 'background_mask_transform', 'background_mask_aspect_ratio', 'background_mask_size',
	'background_mask_width', 'background_mask_height', 'background_mask_position', 'background_mask_horizontal_offset', 'background_mask_vertical_offset',
	'background_mask_blend_mode', 'background_enable_mask_style',
];

// @ports wp-content/themes/Divi/includes/builder/module/Slider.php ET_Builder_Module_Slider::before_render 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthSlider.php ET_Builder_Module_Fullwidth_Slider::before_render 4.27.6
// (the Fullwidth Slider's passes no gradient sticky values)
export function before_render(wp: WP, el: Element) {
	const g = slider_globals(wp);
	const p = (name: string) => el.props[name] ?? '';
	g.et_pb_slider_item_num = 0;
	g.et_pb_slider_show_mobile = { show_content_on_mobile: el.props.show_content_on_mobile, show_cta_on_mobile: el.props.show_cta_on_mobile };
	const custom_icon_values = get_property_values(el.props, 'button_icon');
	g.et_pb_slider_custom_icon = el.props.custom_button === 'on' ? custom_icon_values.desktop : '';
	g.et_pb_slider_custom_icon_tablet = el.props.custom_button === 'on' ? custom_icon_values.tablet : '';
	g.et_pb_slider_custom_icon_phone = el.props.custom_button === 'on' ? custom_icon_values.phone : '';
	g.et_pb_slider_button_rel = el.props.button_rel;
	// Pass Slider Module setting to Slide Item (in Divi's order: the background's last edited and hover toggles, then each
	// background setting with its views; the two gradient sticky values sit among them, which only key order tells apart).
	const passed: Record<string, string> = { background_last_edited: p('background_last_edited'), background__hover_enabled: p('background__hover_enabled') };
	for (const base of PASSED_BACKGROUND) {
		for (const view of ['', '_tablet', '_phone', '__hover']) passed[base + view] = p(base + view);
		if (el.slug === 'et_pb_slider' && (base === 'background_color_gradient_repeat' || base === 'background_color_gradient_stops')) passed[`${base}__sticky`] = p(`${base}__sticky`);
	}
	const values = (name: string) => get_property_values(el.props, name);
	Object.assign(passed, { header_level: p('header_level'), use_bg_overlay: p('use_bg_overlay') });
	for (const name of ['bg_overlay_color', 'text_overlay_color', 'text_border_radius', 'arrows_custom_color', 'dot_nav_custom_color']) {
		if (name === 'text_overlay_color') passed.use_text_overlay = p('use_text_overlay');
		const v = values(name);
		Object.assign(passed, {
			[name]: p(name), [`${name}_slider_last_edited`]: p(`${name}_last_edited`), [`${name}_tablet`]: v.tablet, [`${name}_phone`]: v.phone,
			[`${name}__sticky`]: sticky_options.get_value(name, el.props) ?? '',
		});
	}
	// Sticky classname position relies to slider's sticky status if the style selector begins with slider-level selector;
	// module item has no sticky options hence this needs to be inherited to setup transition. (true as '1': props are strings)
	passed.is_sticky_module = sticky_options.is_sticky_module(el.props, is_inside_sticky_module(wp)) ? '1' : '';
	passed.sticky_transition = el.props.sticky_transition ?? 'on';
	// Hover Options attribute doesn't have field definition and rendered on the fly
	passed[get_hover_enabled_field('background')] = p(get_hover_enabled_field('background'));
	passed[get_hover_field('background_color')] = p(get_hover_field('background_color'));
	g.et_pb_slider = passed;
}

// @ports wp-content/themes/Divi/includes/builder/module/Slider.php ET_Builder_Module_Slider::render 4.27.6 (default settings
// and the main attributes: see the top of this file)
// @ports wp-content/themes/Divi/includes/builder/module/Slider.php ET_Builder_Module_Slider::inner_shadow_back_compatibility 4.27.6
// (a builder version from 3.0.99 on: nothing)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	const { parallax, auto, auto_speed, auto_ignore_hover, show_image_video_mobile, background_position, background_size } = el.props;
	const content = el.content;
	// (their classes only: the Slider prints neither, its slides do)
	await video_background(wp, el);
	await get_parallax_image_background(wp, el);
	// The slides' background position and size (cleared: they equal the global settings, center and cover).
	if (background_position !== '' && background_position !== 'default' && parallax === 'off') {
		set_style(wp, render_slug, { selector: '%%order_class%% .et_pb_slide', declaration: `background-position: ${esc_html(background_position.replaceAll('_', ' '))};` });
	}
	// Handle slider's previous background size default value ("default") as well
	if (background_size !== '' && background_size !== 'default' && parallax === 'off') {
		set_style(wp, render_slug, { selector: '%%order_class%% .et_pb_slide', declaration: `-moz-background-size: ${esc_html(background_size)};\n\t\t\t\t\t-webkit-background-size: ${esc_html(background_size)};\n\t\t\t\t\tbackground-size: ${esc_html(background_size)};` });
	}
	// Module classnames
	add_classname(el, 'et_pb_slider_fullwidth_off');
	if (!has_value(multi_view, 'show_arrows', 'on')) add_classname(el, 'et_pb_slider_no_arrows');
	if (!has_value(multi_view, 'show_pagination', 'on')) add_classname(el, 'et_pb_slider_no_pagination');
	if (parallax === 'on') add_classname(el, 'et_pb_slider_parallax');
	if (auto === 'on') add_classname(el, ['et_slider_auto', `et_slider_speed_${auto_speed}`]);
	if (auto_ignore_hover === 'on') add_classname(el, 'et_slider_auto_ignore_hover');
	if (show_image_video_mobile === 'on') add_classname(el, 'et_pb_slider_show_image');
	generate_responsive_hover_style(wp, el, 'arrows_custom_color', get_arrows_selector(), 'color');
	generate_responsive_hover_style(wp, el, 'dot_nav_custom_color', get_dots_selector(), 'background-color');
	const multi_view_data_attr = await render_attrs(wp, multi_view, { classes: { et_pb_slider_no_arrows: { show_arrows: 'off' }, et_pb_slider_no_pagination: { show_pagination: 'off' } } });
	const output = `<div${module_id(el)} class="${module_classname(el)}"${multi_view_data_attr}>\n\t\t\t\t<div class="et_pb_slides">\n\t\t\t\t\t${content}\n\t\t\t\t</div>\n\t\t\t\t${''}\n\t\t\t</div>\n\t\t\t`;
	// Reset passed slider item value
	slider_globals(wp).et_pb_slider = {};
	return output;
}

// The attributes the Slider and the Fullwidth Slider render (beyond their design settings).
export const SLIDER_ALLOWED: Record<string, string[] | null> = {
	show_arrows: ['on', 'off'], show_pagination: ['on', 'off'], auto: ['on', 'off'], auto_speed: null, auto_ignore_hover: ['on', 'off'], show_content_on_mobile: ['on', 'off'],
	show_cta_on_mobile: ['on', 'off'], show_image_video_mobile: ['on', 'off'], use_bg_overlay: ['on', 'off'], use_text_overlay: ['on', 'off'], header_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
};

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_slider', (wp, atts, content) => _render(wp, 'et_pb_slider', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: SLIDER_ALLOWED,
	defaults: {
		show_arrows: 'on', show_pagination: 'on', show_content_on_mobile: 'on', show_cta_on_mobile: 'on', show_image_video_mobile: 'off', auto: 'off', auto_speed: '7000',
		auto_ignore_hover: 'off', parallax: 'off', parallax_method: 'off', button_rel: '', custom_button: 'off', background_color: '', background_enable_color: 'on',
		background_position: 'center', background_size: 'cover', 'overflow-x': 'hidden', 'overflow-y': 'hidden', module_id: '',
	},
	// ET_Global_Settings: et_pb_slider-background_size, et_pb_slider-background_position.
	before_render,
}), THEME);
