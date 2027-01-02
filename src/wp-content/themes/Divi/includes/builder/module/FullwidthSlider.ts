// ← wp-content/themes/Divi/includes/builder/module/FullwidthSlider.php: ET_Builder_Module_Fullwidth_Slider, the Slider in a
// fullwidth section; its slides are the Slider's (et_pb_slide, SliderItem.ts), which read what it passes them (Slider.ts's
// before_render). Ported as the Slider is: its main attributes, background, overlays, header level and button icons (passed to
// its slides) and its navigation colors.
import type { WP } from '../../../../../../wp-settings';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { esc_html } from '../../../../../../html';
import { _render, add_classname, generate_responsive_hover_style, module_classname, module_id, remove_classname, set_style, type Element } from '../class-et-builder-element';
import { et_pb_multi_view_options, render_attrs } from './helpers/MultiViewOptions';
import { get_arrows_selector, get_dots_selector } from './helpers/Slider';
import { before_render, SLIDER_ALLOWED, slider_globals } from './Slider';

// @ports wp-content/themes/Divi/includes/builder/module/FullwidthSlider.php ET_Builder_Module_Fullwidth_Slider::render 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthSlider.php ET_Builder_Module_Fullwidth_Slider::inner_shadow_back_compatibility 4.27.6
// (a builder version from 3.0.99 on: nothing)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	const { show_arrows, show_pagination, parallax, auto, auto_speed, auto_ignore_hover, show_image_video_mobile, background_position, background_size } = el.props;
	const content = el.content;
	if (background_position !== '' && background_position !== 'default' && parallax === 'off') {
		set_style(wp, render_slug, { selector: '%%order_class%% .et_pb_slide', declaration: `background-position: ${esc_html(background_position.replaceAll('_', ' '))};` });
	}
	if (background_size !== '' && background_size !== 'default' && parallax === 'off') {
		set_style(wp, render_slug, { selector: '%%order_class%% .et_pb_slide', declaration: `-moz-background-size: ${esc_html(background_size)};\n\t\t\t\t\t-webkit-background-size: ${esc_html(background_size)};\n\t\t\t\t\tbackground-size: ${esc_html(background_size)};` });
	}
	// Module classnames
	add_classname(el, render_slug);
	add_classname(el, 'et_pb_slider');
	// ($et_pb_slider_has_video: never set by the slides, no et_pb_preload)
	if (show_arrows === 'off') add_classname(el, 'et_pb_slider_no_arrows');
	if (show_pagination === 'off') add_classname(el, 'et_pb_slider_no_pagination');
	if (parallax === 'on') add_classname(el, 'et_pb_slider_parallax');
	if (auto === 'on') add_classname(el, ['et_slider_auto', `et_slider_speed_${auto_speed}`]);
	if (auto_ignore_hover === 'on') add_classname(el, 'et_slider_auto_ignore_hover');
	if (show_image_video_mobile === 'on') add_classname(el, 'et_pb_slider_show_image');
	generate_responsive_hover_style(wp, el, 'arrows_custom_color', get_arrows_selector(), 'color');
	generate_responsive_hover_style(wp, el, 'dot_nav_custom_color', get_dots_selector(), 'background-color');
	// Remove automatically added classnames
	remove_classname(el, 'et_pb_fullwidth_slider');
	const multi_view_data_attr = await render_attrs(wp, multi_view, { classes: { et_pb_slider_no_arrows: { show_arrows: 'off' }, et_pb_slider_no_pagination: { show_pagination: 'off' } } });
	const output = `<div${module_id(el)} class="${module_classname(el)}"${multi_view_data_attr}>\n\t\t\t\t<div class="et_pb_slides">\n\t\t\t\t\t${content}\n\t\t\t\t</div>\n\t\t\t\t${''}\n\t\t\t</div>\n\t\t\t`;
	// Reset passed slider item value
	slider_globals(wp).et_pb_slider = {};
	return output;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_fullwidth_slider', (wp, atts, content) => _render(wp, 'et_pb_fullwidth_slider', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: SLIDER_ALLOWED,
	defaults: {
		show_arrows: 'on', show_pagination: 'on', show_content_on_mobile: 'on', show_cta_on_mobile: 'on', show_image_video_mobile: 'off', auto: 'off', auto_speed: '7000',
		auto_ignore_hover: 'off', parallax: 'off', parallax_method: 'off', button_rel: '', custom_button: 'off', background_color: '', background_enable_color: 'on',
		background_position: 'center', background_size: 'cover', module_id: '',
	},
	before_render,
}), THEME);
