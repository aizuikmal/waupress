// ← wp-content/themes/Divi/includes/builder/module/FullwidthCode.php: ET_Builder_Module_Fullwidth_Code, the Code module of a
// fullwidth section: its content printed raw (use_raw_content). Ported with its default settings (its position and z-index
// defaults print nothing).
import type { WP } from '../../../../../../wp-settings';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, get_parallax_image_background, get_text_orientation_classname, module_classname, module_id,
	video_background, type Element,
} from '../class-et-builder-element';
import { fix_wptexturized_scripts } from './Code';
import { et_pb_multi_view_options, render_element } from './helpers/MultiViewOptions';

// @ports wp-content/themes/Divi/includes/builder/module/FullwidthCode.php ET_Builder_Module_Fullwidth_Code::multi_view_filter_value 4.27.6 (desktop)
const filter_value = (raw_value: string, args: { name?: string }) => (raw_value && args.name === 'raw_content' ? fix_wptexturized_scripts(raw_value) : raw_value);

// @ports wp-content/themes/Divi/includes/builder/module/FullwidthCode.php ET_Builder_Module_Fullwidth_Code::render 4.27.6
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, _render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el, filter_value);
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	add_classname(el, get_text_orientation_classname(el));
	const raw_content = await render_element(wp, multi_view, { tag: 'div', content: '{{raw_content}}', attrs: { class: 'et_pb_code_inner' } });
	return `<div${module_id(el)} class="${module_classname(el)}">\n\t\t\t\t${parallax_image_background}\n\t\t\t\t${video}\n\t\t\t\t${background_pattern(el)}\n\t\t\t\t${background_mask(el)}\n\t\t\t\t${raw_content}\n\t\t\t</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_fullwidth_code', (wp, atts, content) => _render(wp, 'et_pb_fullwidth_code', atts, content ?? '', render,
	{ is_structure_element: false, use_raw_content: true, allowed: {}, defaults: { text_orientation: '', module_id: '' } }), THEME);
