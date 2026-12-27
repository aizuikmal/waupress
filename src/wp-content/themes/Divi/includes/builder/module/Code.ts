// ← wp-content/themes/Divi/includes/builder/module/Code.php: ET_Builder_Module_Code, the Code module: its content printed
// raw (use_raw_content: the line breaks and paragraphs et_pb_prep_code_module_for_wpautop protected from wpautop are
// put back). Ported with its default settings.
import type { WP } from '../../../../../../wp-settings';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, get_parallax_image_background, get_text_orientation_classname, module_classname, module_id,
	video_background, type Element,
} from '../class-et-builder-element';
import { et_pb_multi_view_options, render_element } from './helpers/MultiViewOptions';

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::fix_wptexturized_scripts 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::fix_wptexturized_script 4.27.6
// Fix wptexturize ampersand bug.
export const fix_wptexturized_scripts = (content: string) => content.replace(/<script.*?>(.*?)<\/script>/gis, m => m.replaceAll('&#038;', '&'));

// @ports wp-content/themes/Divi/includes/builder/module/Code.php ET_Builder_Module_Code::multi_view_filter_value 4.27.6 (desktop)
const filter_value = (raw_value: string, args: { name?: string }) => (raw_value && args.name === 'raw_content' ? fix_wptexturized_scripts(raw_value) : raw_value);

// @ports wp-content/themes/Divi/includes/builder/module/Code.php ET_Builder_Module_Code::render 4.27.6
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, _render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el, filter_value);
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// Module classnames
	add_classname(el, get_text_orientation_classname(el));
	const raw_content = await render_element(wp, multi_view, { tag: 'div', content: '{{raw_content}}', attrs: { class: 'et_pb_code_inner' } });
	return `<div${module_id(el)} class="${module_classname(el)}">\n\t\t\t\t${parallax_image_background}\n\t\t\t\t${video}\n\t\t\t\t${background_pattern(el)}\n\t\t\t\t${background_mask(el)}\n\t\t\t\t${raw_content}\n\t\t\t</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_code', (wp, atts, content) => _render(wp, 'et_pb_code', atts, content ?? '', render,
	{ is_structure_element: false, use_raw_content: true, allowed: {}, defaults: { text_orientation: '', module_id: '' } }), THEME);
