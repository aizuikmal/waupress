// ← wp-content/themes/Divi/includes/builder/module/Heading.php: ET_Builder_Module_Heading, the Heading module. Ported with its
// default settings (an h1, no background layout: the module has no such setting, so its class is "et_pb_bg_layout_") and
// its main attributes (title, title_level, url, url_new_window): no fonts or background, one value for every device.
import type { WP } from '../../../../../../wp-settings';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, get_parallax_image_background, module_classname, module_id, video_background, type Element,
} from '../class-et-builder-element';
import { et_pb_process_header_level } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, render_element } from './helpers/MultiViewOptions';

// @ports wp-content/themes/Divi/includes/builder/module/Heading.php ET_Builder_Module_Heading::render 4.27.6 (default settings
// and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, _render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	// Allowing full html for backwards compatibility ($this->_esc_attr( 'title', 'full' ): not used below).
	const { title_level: header_level, url, url_new_window } = el.props;
	// (Divi gets the video background here and again below: the first call's classes come before the background layout's)
	await video_background(wp, el);
	let title = await render_element(wp, multi_view, { tag: et_pb_process_header_level(header_level, 'h1'), content: '{{title}}', attrs: { class: 'et_pb_module_heading' } });
	if (url !== '') title = `<a href="${esc_url(url)}"${url_new_window === 'on' ? ' target="_blank"' : ''}>${title}</a>`;
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// Background layout data attributes.
	const data_background_layout = get_background_layout_attrs(el.props);
	const content = await render_element(wp, multi_view, { tag: 'div', content: title, attrs: { class: 'et_pb_heading_container' } });
	return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				${content}
			</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_heading', (wp, atts, content) => _render(wp, 'et_pb_heading', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { title: null, title_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'], url: null, url_new_window: ['on', 'off'] },
	defaults: { title: '', title_level: 'h1', url: '', url_new_window: 'off', module_id: '' },
}), THEME);
