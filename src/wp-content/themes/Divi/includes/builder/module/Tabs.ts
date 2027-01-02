// ← wp-content/themes/Divi/includes/builder/module/Tabs.php: ET_Builder_Module_Tabs, the Tabs module; its tabs
// (et_pb_tab) render first (TabsItem.ts) and leave their titles and classes for the controls. Ported with its default
// settings and the tab colors (per device, hover and sticky).
import type { WP } from '../../../../../../wp-settings';
import { esc_attr } from '../../../../../../html';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, builder_state, generate_styles, get_parallax_image_background, get_text_orientation_classname,
	module_classname, module_id, video_background, type Element,
} from '../class-et-builder-element';
import { et_pb_multi_view_options, render_element, type Values } from './helpers/MultiViewOptions';

// global $et_pb_tab_titles, $et_pb_tab_classes (filled by the tabs as they render).
export const tabs_globals = (wp: WP) => {
	const g = builder_state(wp).globals as { et_pb_tab_titles?: Values[]; et_pb_tab_classes?: string[] };
	g.et_pb_tab_titles ??= [];
	g.et_pb_tab_classes ??= [];
	return g as { et_pb_tab_titles: Values[]; et_pb_tab_classes: string[] };
};

// @ports wp-content/themes/Divi/includes/builder/module/Tabs.php ET_Builder_Module_Tabs::get_tabs_nav 4.27.6
async function get_tabs_nav(wp: WP, el: Element): Promise<string> {
	const g = tabs_globals(wp);
	let tabs = '';
	for (const [index, tab_title] of g.et_pb_tab_titles.entries()) {
		const i = index + 1;
		const link = await render_element(wp, et_pb_multi_view_options(el), { tag: 'a', content: '{{tab_title}}', attrs: { href: '#' }, custom_props: { tab_title } });
		tabs += `<li class="${esc_attr(g.et_pb_tab_classes[i - 1].replace(/^[ \t\n\r\0\x0B]+/, ''))}${i === 1 ? ' et_pb_tab_active' : ''}">${link}</li>`;
	}
	return tabs;
}

// @ports wp-content/themes/Divi/includes/builder/module/Tabs.php ET_Builder_Module_Tabs::render 4.27.6 (default settings)
// @ports wp-content/themes/Divi/includes/builder/module/Tabs.php ET_Builder_Module_Tabs::get_tabs_content 4.27.6
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const all_tabs_content = el.content;
	// Inactive Tab Background Color.
	await generate_styles(wp, el, { base_attr_name: 'inactive_tab_background_color', selector: '%%order_class%% .et_pb_tabs_controls li', hover_pseudo_selector_location: 'suffix',
		sticky_pseudo_selector_location: 'prefix', css_property: 'background-color', render_slug, type: 'color' });
	// Active Tab Background Color.
	await generate_styles(wp, el, { base_attr_name: 'active_tab_background_color', selector: '%%order_class%% .et_pb_tabs_controls li.et_pb_tab_active', hover_pseudo_selector_location: 'suffix',
		sticky_pseudo_selector_location: 'prefix', css_property: 'background-color', render_slug, type: 'color' });
	// Active Text Color
	await generate_styles(wp, el, { base_attr_name: 'active_tab_text_color', selector: '%%order_class%%.et_pb_tabs .et_pb_tabs_controls li.et_pb_tab_active a',
		hover_selector: '%%order_class%% .et_pb_tabs_controls li.et_pb_tab_active:hover a', sticky_pseudo_selector_location: 'prefix', css_property: 'color', important: true, render_slug, type: 'color' });
	const tabs = await get_tabs_nav(wp, el);
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	const g = tabs_globals(wp);
	g.et_pb_tab_titles = [];
	g.et_pb_tab_classes = [];
	// Module classnames
	add_classname(el, [get_text_orientation_classname(el)]);
	return `<div${module_id(el)} class="${module_classname(el)}" ${''}>\n\t\t\t\t${parallax_image_background}\n\t\t\t\t${video}\n\t\t\t\t${background_pattern(el)}\n\t\t\t\t${background_mask(el)}\n`
		+ `\t\t\t\t<ul class="et_pb_tabs_controls clearfix">\n\t\t\t\t\t${tabs}\n\t\t\t\t</ul>\n\t\t\t\t<div class="et_pb_all_tabs">\n\t\t\t\t\t${all_tabs_content}\n\t\t\t\t</div>\n\t\t\t</div>`;
}

// The colors render prints (generate_styles: per device, hover and sticky).
const COLOR_NAMES = ['inactive_tab_background_color', 'active_tab_background_color', 'active_tab_text_color'];
const COLOR_SETTINGS = { allowed: Object.fromEntries(COLOR_NAMES.map(n => [n, null])), responsive: COLOR_NAMES, hover: COLOR_NAMES, sticky: COLOR_NAMES };

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_tabs', (wp, atts, content) => _render(wp, 'et_pb_tabs', atts, content ?? '', render, {
	is_structure_element: false,
	...COLOR_SETTINGS,
	defaults: { inactive_tab_background_color: '', active_tab_background_color: '', active_tab_text_color: '', module_id: '' },
}), THEME);
