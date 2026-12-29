// ← wp-content/themes/Divi/includes/builder/module/TabsItem.php: ET_Builder_Module_Tabs_Item, a Tabs module's tab: its
// content, and its title and class left for the Tabs' controls (Tabs.ts). Ported with its default settings (no
// WooCommerce product tabs).
import type { WP } from '../../../../../../wp-settings';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, get_module_order_class, get_parallax_image_background, get_text_orientation_classname, module_classname,
	remove_classname, video_background, type Element,
} from '../class-et-builder-element';
import { et_pb_multi_view_options, get_values, render_element, set_default_value } from './helpers/MultiViewOptions';
import { tabs_globals } from './Tabs';

// @ports wp-content/themes/Divi/includes/builder/module/TabsItem.php ET_Builder_Module_Tabs_Item::render 4.27.6
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const g = tabs_globals(wp);
	const multi_view = et_pb_multi_view_options(el);
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	set_default_value(multi_view, 'title', 'Tab');
	g.et_pb_tab_titles.push(get_values(multi_view, 'title'));
	g.et_pb_tab_classes.push(get_module_order_class(wp, render_slug) || '');
	// Module classnames
	add_classname(el, ['clearfix', get_text_orientation_classname(el)]);
	if (g.et_pb_tab_titles.length === 1) add_classname(el, 'et_pb_active_content');
	// Remove automatically added classnames
	remove_classname(el, ['et_pb_module']);
	const content = await render_element(wp, multi_view, { tag: 'div', content: '{{content}}', attrs: { class: 'et_pb_tab_content' } });
	return `<div class="${module_classname(el)}">\n\t\t\t\t${parallax_image_background}\n\t\t\t\t${video}\n\t\t\t\t${background_pattern(el)}\n\t\t\t\t${background_mask(el)}\n\t\t\t\t${content}\n\t\t\t</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_tab', (wp, atts, content) => _render(wp, 'et_pb_tab', atts, content ?? '', render,
	{ is_structure_element: false, child: true, allowed: { title: null }, defaults: { title: '', module_id: '' } }), THEME);
