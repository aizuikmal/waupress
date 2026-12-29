// ← wp-content/themes/Divi/includes/builder/module/SocialMediaFollow.php: ET_Builder_Module_Social_Media_Follow, the Social
// Media Follow module; its networks (et_pb_social_media_follow_network) render inside it (SocialMediaFollowItem.ts) and
// read its link target and follow button. Ported with its settings (url_new_window, follow_button, the icon color and size,
// per device, hover and sticky; the design settings: the generic processors).
import type { WP } from '../../../../../../wp-settings';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, builder_state, generate_styles, get_parallax_image_background, get_text_orientation_classname,
	is_inside_sticky_module, module_classname, module_id, video_background, type Element,
} from '../class-et-builder-element';
import * as sticky_options from './helpers/StickyOptions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, get_values, has_value, render_attrs, type Mode } from './helpers/MultiViewOptions';

// global $et_pb_social_media_follow_link, $et_pb_social_media_follow_sticky (set by the module's before_render, read by its networks).
export const social_media_follow_globals = (wp: WP) => builder_state(wp).globals as {
	et_pb_social_media_follow_link?: { url_new_window: string; follow_button: Partial<Record<Mode, string>> }; et_pb_social_media_follow_sticky?: boolean;
};

// @ports wp-content/themes/Divi/includes/builder/module/SocialMediaFollow.php ET_Builder_Module_Social_Media_Follow::before_render 4.27.6
function before_render(wp: WP, el: Element) {
	const g = social_media_follow_globals(wp);
	g.et_pb_social_media_follow_link = { url_new_window: el.props.url_new_window, follow_button: get_values(et_pb_multi_view_options(el), 'follow_button') };
	g.et_pb_social_media_follow_sticky = sticky_options.is_sticky_module(el.props, is_inside_sticky_module(wp));
}

// @ports wp-content/themes/Divi/includes/builder/module/SocialMediaFollow.php ET_Builder_Module_Social_Media_Follow::render 4.27.6
// (default settings and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	const use_icon_font_size = el.props.use_icon_font_size;
	// Icon Color.
	await generate_styles(wp, el, { base_attr_name: 'icon_color', selector: '%%order_class%% li.et_pb_social_icon a.icon:before', selector_wrapper: '%%order_class%% li a.icon',
		hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix', css_property: 'color', render_slug, type: 'color' });
	// Icon Size.
	if (use_icon_font_size !== 'off') {
		// Calculate icon size + its wrapper dimension. (processed attr value can't be directly assigned to single css property so
		// custom processor is needed to render this attr.)
		await generate_styles(wp, el, { base_attr_name: 'icon_font_size', selector: '%%order_class%% li a.icon:before', selector_wrapper: '%%order_class%% li a.icon',
			hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix', render_slug, type: 'range', css_property: 'right',
			processor: 'process_social_media_icon_font_size' });
	}
	// Module classnames
	add_classname(el, ['clearfix', get_text_orientation_classname(el)]);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	if (has_value(multi_view, 'follow_button', 'on')) add_classname(el, 'has_follow_button');
	const data_background_layout = get_background_layout_attrs(el.props);
	const muti_view_data_attr = await render_attrs(wp, multi_view, { classes: { has_follow_button: { follow_button: 'on' } } });
	return `<ul${module_id(el)} class="${module_classname(el)}"${data_background_layout}${muti_view_data_attr}>\n\t\t\t\t${parallax_image_background}\n\t\t\t\t${video}\n`
		+ `\t\t\t\t${background_pattern(el)}\n\t\t\t\t${background_mask(el)}\n\t\t\t\t${el.content}\n\t\t\t</ul>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_social_media_follow', (wp, atts, content) => _render(wp, 'et_pb_social_media_follow', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { url_new_window: ['on', 'off'], follow_button: ['on', 'off'], icon_color: null, use_icon_font_size: ['on', 'off'], icon_font_size: null,
		text_orientation: ['left', 'center', 'right'], background_layout: ['light', 'dark'] },
	responsive: ['icon_color', 'icon_font_size', 'text_orientation', 'background_layout'], hover: ['icon_color', 'icon_font_size', 'background_layout'],
	sticky: ['icon_color', 'icon_font_size', 'background_layout'],
	defaults: { url_new_window: 'on', follow_button: 'off', icon_color: '', use_icon_font_size: 'off', icon_font_size: '', text_orientation: '', background_layout: 'light', module_id: '' },
	before_render,
}), THEME);
