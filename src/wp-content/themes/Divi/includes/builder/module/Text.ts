// ← wp-content/themes/Divi/includes/builder/module/Text.php: ET_Builder_Module_Text, the Text module. Ported with its
// default settings (left aligned, light background layout, no list, quote or design options: those throw "not ported
// yet" in class-et-builder-element.ts).
import type { WP } from '../../../../../../wp-settings';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, get_parallax_image_background, get_text_orientation_classname, module_classname, module_id,
	video_background, type Element,
} from '../class-et-builder-element';

// @ports wp-content/themes/Divi/includes/builder/module/helpers/BackgroundLayout.php ET_Builder_Module_Helper_Background_Layout::get_background_layout_class 4.27.6
// (one layout for every device)
const get_background_layout_class = (props: Record<string, string>) => [`et_pb_bg_layout_${props.background_layout}`];
// @ports wp-content/themes/Divi/includes/builder/module/helpers/BackgroundLayout.php ET_Builder_Module_Helper_Background_Layout::get_background_layout_attrs 4.27.6
// (no hover or sticky layout)
const get_background_layout_attrs = (_props: Record<string, string>) => '';

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::render_element 4.27.6
// (one value for every device: '{{content}}' is the content prop, and nothing renders without it)
const render_element = (el: Element, tag: string, class_name: string) => (el.props.content ? `<${tag} class="${class_name}">${el.props.content}</${tag}>` : '');

// @ports wp-content/themes/Divi/includes/builder/module/Text.php ET_Builder_Module_Text::render 4.27.6 (default settings:
// no list, quote or responsive styles. Its changes to $this->content (code entities, Gutenberg comments and embeds) do
// not show: the element prints the content prop)
async function render(_wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, _render_slug: string): Promise<string> {
	// Module classnames
	add_classname(el, [get_text_orientation_classname(el)]);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	const data_background_layout = get_background_layout_attrs(el.props);
	const content = render_element(el, 'div', 'et_pb_text_inner');
	return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}>
				${get_parallax_image_background(el)}
				${video_background(el)}
				${background_pattern(el)}
				${background_mask(el)}
				${content}
			</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders (the common ones only).
add_shortcode('et_pb_text', (wp, atts, content) => _render(wp, 'et_pb_text', atts, content ?? '', render,
	{ is_structure_element: false, allowed: {}, defaults: { text_orientation: 'left', background_layout: 'light', module_id: '' } }), THEME);
