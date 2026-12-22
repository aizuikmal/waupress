// ← wp-content/themes/Divi/includes/builder/module/Slider.php: ET_Builder_Module_Slider, the Slider module; its slides
// (et_pb_slide) render inside it (SliderItem.ts) and read what it passes them. Ported with its default settings (its
// overflow, hidden) and its main attributes (show_arrows, show_pagination, auto, auto_speed, auto_ignore_hover): no
// background, parallax, custom button, overlays or navigation colors, one value for every device.
import type { WP } from '../../../../../../wp-settings';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { _render, add_classname, builder_state, module_classname, module_id, set_style, type Element } from '../class-et-builder-element';
import { et_pb_multi_view_options, has_value } from './helpers/MultiViewOptions';
import { generate_responsive_css, get_property_values } from './helpers/ResponsiveOptions';

// What the Slider passes its slides (global $et_pb_slider_item_num, $et_pb_slider_show_mobile, $et_pb_slider_custom_icon,
// $et_pb_slider_button_rel, $et_pb_slider: the module's settings the slides inherit).
export type SliderGlobals = {
	et_pb_slider_item_num?: number;
	et_pb_slider_show_mobile?: { show_content_on_mobile: string; show_cta_on_mobile: string };
	et_pb_slider_custom_icon?: string;
	et_pb_slider_button_rel?: string;
	et_pb_slider?: Record<string, string>;
};
export const slider_globals = (wp: WP) => builder_state(wp).globals as SliderGlobals;

// @ports wp-content/themes/Divi/includes/builder/module/Slider.php ET_Builder_Module_Slider::before_render 4.27.6 (default
// settings: no custom button icon; of the settings the slides inherit, the background color and its toggle, which are
// the only ones a slide's render reads with default settings)
function before_render(wp: WP, el: Element) {
	const g = slider_globals(wp);
	g.et_pb_slider_item_num = 0;
	g.et_pb_slider_show_mobile = { show_content_on_mobile: el.props.show_content_on_mobile, show_cta_on_mobile: el.props.show_cta_on_mobile };
	g.et_pb_slider_custom_icon = ''; // 'on' === custom_button ? the button icon : '' (custom_button is not ported yet)
	g.et_pb_slider_button_rel = el.props.button_rel;
	g.et_pb_slider = { background_enable_color: el.props.background_enable_color, background_color: el.props.background_color };
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_overflow_options 4.27.6
// (desktop: the Slider's overflow default, hidden, differs from the overflow fields' own default, so it prints; no hover
// or sticky values)
function process_overflow_options(wp: WP, el: Element, function_name: string) {
	for (const field of ['overflow-x', 'overflow-y']) {
		generate_responsive_css(wp, get_property_values(el.props, field, ''), '%%order_class%%.et_pb_slider', field, function_name, '', 'overflow');
	}
}

// @ports wp-content/themes/Divi/includes/builder/module/Slider.php ET_Builder_Module_Slider::render 4.27.6 (default settings
// and the main attributes: see the top of this file)
// @ports wp-content/themes/Divi/includes/builder/module/Slider.php ET_Builder_Module_Slider::inner_shadow_back_compatibility 4.27.6
// (a builder version from 3.0.99 on: nothing)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	const { parallax, auto, auto_speed, auto_ignore_hover, show_image_video_mobile, background_position, background_size } = el.props;
	const content = el.content;
	// The slides' background position and size (cleared: they equal the global settings, center and cover).
	if (background_position !== '' && background_position !== 'default' && parallax === 'off') {
		set_style(wp, render_slug, { selector: '%%order_class%% .et_pb_slide', declaration: `background-position: ${background_position.replaceAll('_', ' ')};` });
	}
	if (background_size !== '' && background_size !== 'default' && parallax === 'off') throw new Error("BINA's Slider background size is not ported yet.");
	// Module classnames
	add_classname(el, 'et_pb_slider_fullwidth_off');
	if (!has_value(multi_view, 'show_arrows', 'on')) add_classname(el, 'et_pb_slider_no_arrows');
	if (!has_value(multi_view, 'show_pagination', 'on')) add_classname(el, 'et_pb_slider_no_pagination');
	if (parallax === 'on') add_classname(el, 'et_pb_slider_parallax');
	if (auto === 'on') add_classname(el, ['et_slider_auto', `et_slider_speed_${auto_speed}`]);
	if (auto_ignore_hover === 'on') add_classname(el, 'et_slider_auto_ignore_hover');
	if (show_image_video_mobile === 'on') add_classname(el, 'et_pb_slider_show_image');
	// The arrows' and dots' colors: no values with default settings.
	const multi_view_data_attr = ''; // render_attrs( classes ): one view
	const output = `<div${module_id(el)} class="${module_classname(el)}"${multi_view_data_attr}>\n\t\t\t\t<div class="et_pb_slides">\n\t\t\t\t\t${content}\n\t\t\t\t</div>\n\t\t\t\t${''}\n\t\t\t</div>\n\t\t\t`;
	// Reset passed slider item value
	slider_globals(wp).et_pb_slider = {};
	return output;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_slider', (wp, atts, content) => _render(wp, 'et_pb_slider', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { show_arrows: ['on', 'off'], show_pagination: ['on', 'off'], auto: ['on', 'off'], auto_speed: null, auto_ignore_hover: ['on', 'off'] },
	defaults: {
		show_arrows: 'on', show_pagination: 'on', show_content_on_mobile: 'on', show_cta_on_mobile: 'on', show_image_video_mobile: 'off', auto: 'off', auto_speed: '7000',
		auto_ignore_hover: 'off', parallax: 'off', parallax_method: 'off', button_rel: '', custom_button: 'off', background_color: '', background_enable_color: 'on',
		background_position: 'center', background_size: 'cover', 'overflow-x': 'hidden', 'overflow-y': 'hidden', module_id: '',
	},
	// ET_Global_Settings: et_pb_slider-background_size, et_pb_slider-background_position.
	global_defaults: { background_size: 'cover', background_position: 'center' },
	before_render,
	// The background color is "fields_only" (the slides print it); the overflow prints.
	process_additional_options: process_overflow_options,
}), THEME);
