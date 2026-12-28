// ← wp-content/themes/Divi/includes/builder/module/FullwidthImage.php: ET_Builder_Module_Fullwidth_Image, an image across a
// fullwidth section. Ported with its default settings and its main attributes (src, alt, title_text, url, url_new_window)
// and the overlay of a linked image (use_overlay, its colors and hover icon): no lightbox or animation (a media library image
// gets its wp-image class and srcset).
import type { WP } from '../../../../../../wp-settings';
import { esc_attr } from '../../../../../../html';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, generate_styles, get_parallax_image_background, module_classname, module_id, port_setting, video_background,
	type Element,
} from '../class-et-builder-element';
import { featured_image_alt_and_title, get_image_attachment_class } from './Image';
import { et_pb_multi_view_options, render_element } from './helpers/MultiViewOptions';
import { render_overlay } from './helpers/Overlay';
import * as sticky_options from './helpers/StickyOptions';

// The overlay's settings render() prints (any value, any variant): its icon color, background color and hover icon.
port_setting((name, _field, slug) => slug === 'et_pb_fullwidth_image' && ['overlay_icon_color', 'hover_overlay_color', 'hover_icon'].includes(name));

// @ports wp-content/themes/Divi/includes/builder/module/FullwidthImage.php ET_Builder_Module_Fullwidth_Image::render 4.27.6 (default
// settings and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	const { url, url_new_window, show_in_lightbox, use_overlay } = el.props;
	const hover_icon = el.props.hover_icon ?? '';
	const hover_icon_tablet = el.props.hover_icon_tablet ?? '';
	const hover_icon_phone = el.props.hover_icon_phone ?? '';
	const hover_icon_sticky = sticky_options.get_value('hover_icon', el.props);
	const animation_style = el.props.animation_style ?? '';
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	const [alt, title_text] = await featured_image_alt_and_title(wp, el, el.props.alt, el.props.title_text);
	// overlay can be applied only if image has link or if lightbox enabled
	const is_overlay_applied = use_overlay === 'on' && (show_in_lightbox === 'on' || (show_in_lightbox === 'off' && url !== '')) ? 'on' : 'off';
	let overlay_output = '';
	if (is_overlay_applied === 'on') {
		await generate_styles(wp, el, { hover: false, base_attr_name: 'overlay_icon_color', selector: '%%order_class%% .et_overlay:before', css_property: 'color', render_slug, important: true, type: 'color' });
		await generate_styles(wp, el, { hover: false, base_attr_name: 'hover_overlay_color', selector: '%%order_class%% .et_overlay', css_property: 'background-color', render_slug, type: 'color' });
		overlay_output = await render_overlay(wp, { icon: hover_icon, icon_tablet: hover_icon_tablet, icon_phone: hover_icon_phone, icon_sticky: hover_icon_sticky });
		// Overlay Icon Styles.
		await generate_styles(wp, el, { hover: false, utility_arg: 'icon_font_family', render_slug, base_attr_name: 'hover_icon', important: true, selector: '%%order_class%% .et_overlay:before', processor: 'process_extended_icon' });
	}
	const image_attrs: Record<string, string> = { src: '{{src}}', alt: esc_attr(alt), title: esc_attr(title_text) };
	const image_attachment_class = await get_image_attachment_class(wp, el.props, 'src');
	if (image_attachment_class) image_attrs.class = esc_attr(image_attachment_class);
	const image_html = await render_element(wp, multi_view, { tag: 'img', attrs: image_attrs, required: 'src' });
	let output = `${image_html}\n\t\t\t${is_overlay_applied === 'on' ? overlay_output : ''}`;
	if (url !== '') output = `<a href="${esc_url(url)}"${url_new_window === 'on' ? ' target="_blank"' : ''}>${output}</a>`;
	// Module classnames
	if (!['', 'none'].includes(animation_style)) add_classname(el, 'et-waypoint');
	if (is_overlay_applied === 'on') add_classname(el, 'et_pb_has_overlay');
	return `<div${module_id(el)} class="${module_classname(el)}">\n\t\t\t\t${parallax_image_background}\n\t\t\t\t${video}\n\t\t\t\t${background_pattern(el)}\n\t\t\t\t${background_mask(el)}\n\t\t\t\t${output}\n\t\t\t</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_fullwidth_image', (wp, atts, content) => _render(wp, 'et_pb_fullwidth_image', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { src: null, alt: null, title_text: null, url: null, url_new_window: ['on', 'off'], show_in_lightbox: ['off'], use_overlay: ['on', 'off'] },
	defaults: { src: '', alt: '', title_text: '', show_in_lightbox: 'off', url: '', url_new_window: 'off', use_overlay: 'off', hover_icon: '', module_id: '' },
}), THEME);
