// ← wp-content/themes/Divi/includes/builder/module/Accordion.php: ET_Builder_Module_Accordion, the Accordion module: its
// items (et_pb_accordion_item) render with the Toggle's render (Toggle.ts), the first one open. Ported with its default
// settings, the toggle colors (per device, hover and sticky), the toggle icon and the icon sizes.
import type { WP } from '../../../../../../wp-settings';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, generate_styles, get_parallax_image_background, get_text_orientation_classname, module_classname, module_id,
	video_background, DEFAULT_PRIORITY, type Element,
} from '../class-et-builder-element';
import { accordion_globals } from './Toggle';

// @ports wp-content/themes/Divi/includes/builder/module/Accordion.php ET_Builder_Module_Accordion::before_render 4.27.6
function before_render(wp: WP, el: Element) {
	const g = accordion_globals(wp);
	g.et_pb_accordion_item_number = 1;
	g.et_pb_accordion_header_level = el.props.toggle_level;
}

// @ports wp-content/themes/Divi/includes/builder/module/Accordion.php ET_Builder_Module_Accordion::render 4.27.6 (default settings)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	const titles = (state: string) => ['h5', 'h1', 'h2', 'h3', 'h4', 'h6'].map(h => `%%order_class%%.et_pb_accordion .et_pb_toggle_${state} ${h}.et_pb_toggle_title`).join(', ');
	await generate_styles(wp, el, { type: 'color', render_slug, base_attr_name: 'open_toggle_background_color', css_property: 'background-color', selector: '%%order_class%% .et_pb_toggle_open' });
	await generate_styles(wp, el, { type: 'color', render_slug, base_attr_name: 'closed_toggle_background_color', css_property: 'background-color', selector: '%%order_class%% .et_pb_toggle_close' });
	const hover_titles = (state: string) => ['h5', 'h1', 'h2', 'h3', 'h4', 'h6'].map(h => `%%order_class%%:hover .et_pb_toggle_${state} ${h}.et_pb_toggle_title`).join(', ');
	await generate_styles(wp, el, { type: 'color', render_slug, base_attr_name: 'open_toggle_text_color', css_property: 'color', important: true, selector: titles('open'), hover_selector: hover_titles('open') });
	await generate_styles(wp, el, { type: 'color', render_slug, base_attr_name: 'closed_toggle_text_color', css_property: 'color', important: true, selector: titles('close'), hover_selector: hover_titles('close') });
	// Icon Size.
	if (el.props.use_icon_font_size !== 'off') {
		// Calculate icon font size and its right position.
		await generate_styles(wp, el, { base_attr_name: 'icon_font_size', selector: '%%order_class%% .et_pb_toggle_title:before', hover_pseudo_selector_location: 'suffix',
			sticky_pseudo_selector_location: 'prefix', render_slug, type: 'range', css_property: 'font-size', processor: 'process_toggle_title_icon_font_size' });
	}
	// Icon Color.
	await generate_styles(wp, el, { type: 'color', render_slug, base_attr_name: 'icon_color', css_property: 'color', selector: '%%order_class%% .et_pb_toggle_title:before',
		hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix', priority: DEFAULT_PRIORITY });
	// Module classnames.
	add_classname(el, get_text_orientation_classname(el));
	await generate_styles(wp, el, { utility_arg: 'icon_font_family_and_content', render_slug, base_attr_name: 'toggle_icon', important: true,
		selector: '%%order_class%% .et_pb_toggle_title:before', processor: 'process_extended_icon' });
	return `<div${module_id(el)} class="${module_classname(el)}">\n\t\t\t\t${parallax_image_background}\n\t\t\t\t${video}\n\t\t\t\t${background_pattern(el)}\n\t\t\t\t${background_mask(el)}\n\t\t\t\t${el.content}\n\t\t\t</div>`;
}

// The colors render prints (generate_styles: per device, hover and sticky).
const COLOR_NAMES = ['open_toggle_background_color', 'closed_toggle_background_color', 'open_toggle_text_color', 'closed_toggle_text_color', 'icon_color'];

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_accordion', (wp, atts, content) => _render(wp, 'et_pb_accordion', atts, content ?? '', render, {
	is_structure_element: false, before_render,
	allowed: { toggle_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'], ...Object.fromEntries(COLOR_NAMES.map(n => [n, null])) },
	responsive: COLOR_NAMES, hover: COLOR_NAMES, sticky: COLOR_NAMES,
	defaults: {
		toggle_level: 'h5', text_orientation: '', use_icon_font_size: 'off', open_toggle_background_color: '', closed_toggle_background_color: '', open_toggle_text_color: '', closed_toggle_text_color: '',
		icon_color: '', toggle_icon: '', module_id: '',
	},
}), THEME);
