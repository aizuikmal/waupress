// ← wp-content/themes/Divi/includes/builder/module/Toggle.php: ET_Builder_Module_Toggle, the Toggle module, whose render
// also prints an Accordion's items (its additional shortcode et_pb_accordion_item: AccordionItem.php's module has no
// render of its own). Ported with the default settings, the main attributes (title, open, the content, an item's
// toggle_level), the toggle colors (per device, hover and sticky), the toggle icons and the icon sizes.
import type { WP } from '../../../../../../wp-settings';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, builder_state, generate_styles, get_parallax_image_background, get_text_orientation_classname,
	module_classname, module_id, video_background, type Element, type GenerateStylesArgs,
} from '../class-et-builder-element';
import { php_empty } from '../../../epanel/custom_functions';
import { et_pb_process_header_level } from '../functions';
import { et_pb_multi_view_options, render_attrs, render_element, type MultiView } from './helpers/MultiViewOptions';


// global $et_pb_accordion_item_number, $et_pb_accordion_header_level (set by the Accordion's before_render).
export const accordion_globals = (wp: WP) => builder_state(wp).globals as { et_pb_accordion_item_number?: number; et_pb_accordion_header_level?: string };

// @ports wp-content/themes/Divi/includes/builder/module/Toggle.php ET_Builder_Module_Toggle::multi_view_filter_value 4.27.6
const filter_value = (raw_value: string, args: { name?: string }, mv: MultiView) => (raw_value && args.name === 'title' ? _esc_attr(mv.el, 'title', 'none', raw_value) : raw_value);

// @ports wp-content/themes/Divi/includes/builder/module/Toggle.php ET_Builder_Module_Toggle::render 4.27.6 (default settings and
// the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el, filter_value);
	let open = el.props.open;
	let header_level = el.props.title_level;
	const accordion_item_class = render_slug === 'et_pb_accordion_item' ? '.et_pb_accordion_item' : '';
	const color = (base_attr_name: string, selector: string, css_property: string, extra: Partial<GenerateStylesArgs> = {}) =>
		generate_styles(wp, el, { base_attr_name, selector, css_property, render_slug, type: 'color', ...extra });
	const titles = (state: string) => ['h5', 'h1', 'h2', 'h3', 'h4', 'h6'].map(h => `${accordion_item_class}%%order_class%%.et_pb_toggle.et_pb_toggle_${state} ${h}.et_pb_toggle_title`).join(', ');
	const suffix: Partial<GenerateStylesArgs> = { hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix' };
	await color('open_toggle_background_color', `${accordion_item_class}%%order_class%%.et_pb_toggle.et_pb_toggle_open`, 'background-color', suffix);
	await color('closed_toggle_background_color', `${accordion_item_class}%%order_class%%.et_pb_toggle.et_pb_toggle_close`, 'background-color', suffix);
	await color('open_toggle_text_color', titles('open'), 'color', { ...suffix, important: true });
	await color('closed_toggle_text_color', titles('close'), 'color', { ...suffix, important: true });
	const icon_font_size = (base_attr_name: string, selector: string) => generate_styles(wp, el, { base_attr_name, selector, ...suffix, render_slug, type: 'range', css_property: 'font-size',
		processor: 'process_toggle_title_icon_font_size' });
	// Icon Size.
	if (!php_empty(el.props.open_use_icon_font_size) && el.props.open_use_icon_font_size !== 'off') {
		// Calculate icon font size and its right position.
		await icon_font_size('open_icon_font_size', `${accordion_item_class}%%order_class%%.et_pb_toggle_open .et_pb_toggle_title:before`);
	}
	await color('open_icon_color', `${accordion_item_class}%%order_class%%.et_pb_toggle_open .et_pb_toggle_title:before`, 'color');
	await generate_styles(wp, el, { utility_arg: 'icon_font_family_and_content', render_slug, base_attr_name: 'open_toggle_icon', important: true,
		selector: `${accordion_item_class}%%order_class%%.et_pb_toggle_open .et_pb_toggle_title:before`, processor: 'process_extended_icon' });
	// Closed Icon Size.
	if (!php_empty(el.props.use_icon_font_size) && el.props.use_icon_font_size !== 'off') {
		// Calculate icon font size and its right position.
		await icon_font_size('icon_font_size', `${accordion_item_class}%%order_class%%.et_pb_toggle_close .et_pb_toggle_title:before`);
	}
	await color('icon_color', `${accordion_item_class}%%order_class%%.et_pb_toggle_close .et_pb_toggle_title:before`, 'color');
	await generate_styles(wp, el, { utility_arg: 'icon_font_family_and_content', render_slug, base_attr_name: 'toggle_icon', important: true,
		selector: `${accordion_item_class}%%order_class%%.et_pb_toggle_close .et_pb_toggle_title:before`, processor: 'process_extended_icon' });
	if (render_slug === 'et_pb_accordion_item') {
		const g = accordion_globals(wp);
		open = g.et_pb_accordion_item_number === 1 ? 'on' : 'off';
		g.et_pb_accordion_item_number = (g.et_pb_accordion_item_number ?? 0) + 1; // null++ is 1 in PHP
		// Respect the individual level first; if individual tag is not there choose global.
		header_level = el.props.toggle_level !== '' ? el.props.toggle_level : (g.et_pb_accordion_header_level ?? '');
		add_classname(el, 'et_pb_accordion_item');
	}
	// Adding "_item" class for toggle module for customizer targetting.
	if (render_slug === 'et_pb_toggle') add_classname(el, 'et_pb_toggle_item');
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	const heading = await render_element(wp, multi_view, { tag: et_pb_process_header_level(header_level, 'h5'), content: '{{title}}', attrs: { class: 'et_pb_toggle_title' }, required: false });
	const multi_view_content = await render_attrs(wp, multi_view, { content: '{{content}}' });
	// Module classnames.
	add_classname(el, [get_text_orientation_classname(el)]);
	add_classname(el, open === 'on' ? 'et_pb_toggle_open' : 'et_pb_toggle_close');
	return `<div${module_id(el)} class="${module_classname(el)}">\n\t\t\t\t${parallax_image_background}\n\t\t\t\t${video}\n\t\t\t\t${background_pattern(el)}\n\t\t\t\t${background_mask(el)}\n`
		+ `\t\t\t\t${heading}\n\t\t\t\t<div class="et_pb_toggle_content clearfix"${multi_view_content}>${el.content}</div>\n\t\t\t</div>`;
}

const COLORS = {
	open_toggle_background_color: '', closed_toggle_background_color: '', open_toggle_text_color: '', closed_toggle_text_color: '', open_icon_color: '', icon_color: '',
	open_toggle_icon: '', toggle_icon: '',
};

// The colors render prints (generate_styles: per device, hover and sticky).
const COLOR_NAMES = ['open_toggle_background_color', 'closed_toggle_background_color', 'open_toggle_text_color', 'closed_toggle_text_color', 'open_icon_color', 'icon_color'];
const COLOR_SETTINGS = { allowed: Object.fromEntries(COLOR_NAMES.map(n => [n, null])), responsive: COLOR_NAMES, hover: COLOR_NAMES, sticky: COLOR_NAMES };
const HEADINGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

// ET_Builder_Element::__construct: the shortcodes, with the attributes BINA renders.
add_shortcode('et_pb_toggle', (wp, atts, content) => _render(wp, 'et_pb_toggle', atts, content ?? '', render, {
	is_structure_element: false,
	...COLOR_SETTINGS, allowed: { title: null, open: ['on', 'off'], title_level: HEADINGS, ...COLOR_SETTINGS.allowed },
	defaults: { title: '', open: 'off', title_level: 'h5', text_orientation: '', ...COLORS, module_id: '' },
}), THEME);
// The Accordion's items: the toggle's render with the item's defaults merged in (resolve_conditional_defaults()).
add_shortcode('et_pb_accordion_item', (wp, atts, content) => _render(wp, 'et_pb_accordion_item', atts, content ?? '', render, {
	is_structure_element: false, slug: 'et_pb_toggle',
	...COLOR_SETTINGS, allowed: { title: null, open: ['on', 'off'], toggle_level: ['', ...HEADINGS], ...COLOR_SETTINGS.allowed },
	defaults: { title: '', open: 'off', title_level: 'h5', toggle_level: 'h5', text_orientation: '', ...COLORS, module_id: '' },
}), THEME);
