// ← wp-content/themes/Divi/includes/builder/module/PostContent.php, FullwidthPostContent.php and type/PostContent.php: the Post
// Content modules, which print the post's content inside a Theme Builder body layout. Outside one (a builder page), they
// print an empty module (et_theme_builder_frontend_render_post_content: not a body layout). Ported with their default
// settings (their font and list defaults print nothing).
import type { WP } from '../../../../../../wp-settings';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { _render, background_mask, background_pattern, get_parallax_image_background, module_classname, module_id, video_background, type Element } from '../class-et-builder-element';

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_render_post_content 4.27.6
// (no Theme Builder layouts: "Prevent usage on non-body layouts.")
const et_theme_builder_frontend_render_post_content = () => '';

// @ports wp-content/themes/Divi/includes/builder/module/type/PostContent.php ET_Builder_Module_Type_PostContent::render 4.27.6 (no
// hover background layout, not the Visual Builder)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, _render_slug: string): Promise<string> {
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	const data_background_layout = '', data_background_layout_hover = '', data_remove_top_window_classname = '';
	return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}${data_background_layout_hover}${data_remove_top_window_classname}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				${et_theme_builder_frontend_render_post_content()}
			</div>`;
}

// ET_Builder_Element::__construct: the shortcodes, with the attributes BINA renders.
for (const slug of ['et_pb_post_content', 'et_pb_fullwidth_post_content']) {
	add_shortcode(slug, (wp, atts, content) => _render(wp, slug, atts, content ?? '', render, { is_structure_element: false, allowed: {}, defaults: { module_id: '' } }), THEME);
}
