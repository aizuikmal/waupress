// ← wp-content/themes/Divi/includes/builder/module/PricingTables.php: ET_Builder_Module_Pricing_Tables, the Pricing Tables
// module; its tables (et_pb_pricing_table) render inside it (PricingTablesItem.ts) and read what it passes them, and their
// feature lines are its additional shortcode (et_pb_pricing_item). Ported with its settings (show_bullet,
// show_featured_drop_shadow, the header level, the tables' colors per device, hover and sticky, the button its tables
// inherit; the design settings: the generic processors).
import type { WP } from '../../../../../../wp-settings';
import { esc_html } from '../../../../../../html';
import { add_shortcode, shortcode_atts, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, builder_state, generate_styles, get_parallax_image_background, is_inside_sticky_module, module_classname,
	module_id, remove_classname, video_background, type Element,
	get_media_query, set_style, type StyleArgs,
} from '../class-et-builder-element';
import * as sticky_options from './helpers/StickyOptions';
import { et_pb_multi_view_options, get_value, render_attrs } from './helpers/MultiViewOptions';
import { generate_responsive_css, get_property_values } from './helpers/ResponsiveOptions';

// What the Pricing Tables pass their tables (global $et_pb_pricing_tables_num, $et_pb_pricing_tables_icon (and its tablet and
// phone values), $et_pb_pricing_tables_button_rel, $et_pb_pricing_tables_header_level, $et_pb_pricing_tables_sticky,
// $et_pb_pricing_tables_sticky_transition).
export type PricingTablesGlobals = {
	et_pb_pricing_tables_num?: number; et_pb_pricing_tables_icon?: string; et_pb_pricing_tables_icon_tablet?: string; et_pb_pricing_tables_icon_phone?: string;
	et_pb_pricing_tables_button_rel?: string; et_pb_pricing_tables_header_level?: string; et_pb_pricing_tables_sticky?: boolean; et_pb_pricing_tables_sticky_transition?: string;
};
export const pricing_tables_globals = (wp: WP) => builder_state(wp).globals as PricingTablesGlobals;

// @ports wp-content/themes/Divi/includes/builder/module/PricingTables.php ET_Builder_Module_Pricing_Tables::before_render 4.27.6
// (no custom button: its icons are empty)
function before_render(wp: WP, el: Element) {
	const g = pricing_tables_globals(wp);
	const button_custom = el.props.custom_button;
	const custom_icon_values = get_property_values(el.props, 'button_icon');
	g.et_pb_pricing_tables_num = 0;
	g.et_pb_pricing_tables_icon = button_custom === 'on' ? custom_icon_values.desktop : '';
	g.et_pb_pricing_tables_icon_tablet = button_custom === 'on' ? custom_icon_values.tablet : '';
	g.et_pb_pricing_tables_icon_phone = button_custom === 'on' ? custom_icon_values.phone : '';
	g.et_pb_pricing_tables_button_rel = el.props.button_rel;
	g.et_pb_pricing_tables_header_level = el.props.header_level === 'h2' ? '' : el.props.header_level;
	// Pass down sticky module status for correct selector suffix placement.
	g.et_pb_pricing_tables_sticky = sticky_options.is_sticky_module(el.props, is_inside_sticky_module(wp));
	// Module item has no sticky options hence this needs to be inherited to setup transition.
	g.et_pb_pricing_tables_sticky_transition = el.props.sticky_transition ?? 'on';
}

// @ports wp-content/themes/Divi/includes/builder/module/PricingTables.php ET_Builder_Module_Pricing_Tables::get_featured_table 4.27.6
function get_featured_table(content: string): string {
	// Extract `et_pb_pricing_table` shortcode attributes
	const matches = [...content.matchAll(/\[et_pb_pricing_table([ \t\n\x0B\f\r]+[^\]]*)\]/g)].map(m => m[1]);
	if (!matches.length) return '';
	// Check if the shortcode has the `feature` attribute on
	const list = matches.map(match => /[ \t\n\x0B\f\r]featured=['|"]on['|"]/.test(match));
	// We need to know only the first 4 tables status, because in a row are maximum 4 tables
	const count = list.length > 4 ? 4 : list.length;
	for (let i = 0; i < count; i++) {
		if (list[i]) return ['', 'et_pb_second_featured', 'et_pb_third_featured', 'et_pb_fourth_featured'][i];
	}
	return 'et_pb_no_featured_in_first_row';
}

// @ports wp-content/themes/Divi/includes/builder/module/PricingTables.php ET_Builder_Module_Pricing_Tables::render 4.27.6 (default
// settings: see the top of this file)
// @ports wp-content/themes/Divi/includes/builder/module/PricingTables.php ET_Builder_Module_Pricing_Tables::keep_box_shadow_compatibility 4.27.6
// (a builder version from 3.0.97 on: nothing)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	const featured_table = get_featured_table(content);
	const show_featured_drop_shadow = el.props.show_featured_drop_shadow;
	// Not responsive: the tablet and phone values are empty.
	const show_featured_drop_shadow_values = get_property_values(el.props, 'show_featured_drop_shadow');
	const body_text_align_values = get_property_values(el.props, 'body_text_align');
	const g = pricing_tables_globals(wp);
	// Show Featured Drop Shadow.
	const disabled_shadow = 'none', reset_shadow = '0 0 12px rgba(0,0,0,0.1)';
	let featured_shadow = '', featured_shadow_tablet = '', featured_shadow_phone = '';
	if (show_featured_drop_shadow !== 'on') featured_shadow = 'none';
	const tablet = show_featured_drop_shadow_values.tablet, phone = show_featured_drop_shadow_values.phone;
	if (tablet !== '') {
		if (tablet !== 'on') featured_shadow_tablet = disabled_shadow;
		else if (featured_shadow !== 'on') featured_shadow_tablet = reset_shadow;
		if (featured_shadow_tablet === featured_shadow) featured_shadow_tablet = '';
	}
	if (phone !== '') {
		if (phone !== 'on') featured_shadow_phone = disabled_shadow;
		else if (featured_shadow_tablet !== 'on') featured_shadow_phone = reset_shadow;
		if (featured_shadow_phone === featured_shadow_tablet) featured_shadow_phone = '';
	}
	generate_responsive_css(wp, { desktop: featured_shadow, tablet: featured_shadow_tablet, phone: featured_shadow_phone }, '%%order_class%% .et_pb_featured_table',
		['-moz-box-shadow', '-webkit-box-shadow', 'box-shadow'], render_slug, '', 'shadow');
	const O = '%%order_class%%';
	// Featured Table Background Color.
	await generate_styles(wp, el, { base_attr_name: 'featured_table_background_color', selector: `${O} .et_pb_featured_table`, hover_pseudo_selector_location: 'suffix',
		sticky_pseudo_selector_location: 'prefix', css_property: 'background-color', render_slug, type: 'color' });
	// Header Background Color.
	await generate_styles(wp, el, { base_attr_name: 'header_background_color', selector: `${O} .et_pb_pricing_heading`, hover_selector: `${O} .et_pb_pricing_table:hover .et_pb_pricing_heading`,
		css_property: 'background-color', render_slug, type: 'color' });
	// Featured Table Header Background Color.
	await generate_styles(wp, el, { base_attr_name: 'featured_table_header_background_color', selector: `${O} .et_pb_featured_table .et_pb_pricing_heading`,
		hover_selector: `${O} .et_pb_featured_table:hover .et_pb_pricing_heading`, css_property: 'background-color', render_slug, type: 'color', important: true });
	// Featured Table Title Text Color.
	await generate_styles(wp, el, { base_attr_name: 'featured_table_header_text_color',
		selector: `${O} .et_pb_featured_table .et_pb_pricing_heading h2, ${O} .et_pb_featured_table .et_pb_pricing_heading .et_pb_pricing_title`,
		hover_selector: `${O} .et_pb_featured_table:hover .et_pb_pricing_heading h2, ${O} .et_pb_featured_table:hover .et_pb_pricing_heading .et_pb_pricing_title`,
		css_property: 'color', render_slug, type: 'color', important: true });
	// Featured Table Sutitle Text Color.
	await generate_styles(wp, el, { base_attr_name: 'featured_table_subheader_text_color', selector: `${O} .et_pb_featured_table .et_pb_best_value`,
		hover_selector: `${O} .et_pb_featured_table:hover .et_pb_best_value`, css_property: 'color', render_slug, type: 'color', important: true });
	// Featured Table Price Text Color.
	await generate_styles(wp, el, { base_attr_name: 'featured_table_price_color', selector: `${O} .et_pb_featured_table .et_pb_sum`,
		hover_selector: `${O} .et_pb_featured_table:hover .et_pb_sum`, css_property: 'color', render_slug, type: 'color', important: true });
	// Featured Table Body Text Color. (the theme: et_builder_has_limitation( 'use_additional_limiting_styles' ) and
	// et_is_builder_plugin_active() are false)
	await generate_styles(wp, el, { base_attr_name: 'featured_table_text_color', selector: `${O} .et_pb_featured_table .et_pb_pricing_content li`,
		hover_selector: `${O} .et_pb_featured_table:hover .et_pb_pricing_content li`, css_property: 'color', render_slug, type: 'color', important: true });
	// Bullet Color.
	await generate_styles(wp, el, { base_attr_name: 'bullet_color', selector: `${O} .et_pb_pricing li span:before`, hover_selector: `${O} .et_pb_pricing:hover li span:before`,
		css_property: 'border-color', render_slug, type: 'color' });
	// Featured Table Bullet Color.
	await generate_styles(wp, el, { base_attr_name: 'featured_table_bullet_color', selector: `${O} .et_pb_featured_table .et_pb_pricing li span:before`,
		hover_selector: `${O} .et_pb_featured_table:hover .et_pb_pricing li span:before`, css_property: 'border-color', render_slug, type: 'color' });
	// Featured Table Currency Frequency Text Color.
	await generate_styles(wp, el, { base_attr_name: 'featured_table_currency_frequency_text_color',
		selector: `${O} .et_pb_featured_table .et_pb_dollar_sign, ${O} .et_pb_featured_table .et_pb_frequency`,
		hover_selector: `${O} .et_pb_featured_table:hover .et_pb_dollar_sign, ${O} .et_pb_featured_table:hover .et_pb_frequency`,
		css_property: 'color', render_slug, type: 'color', important: true });
	// Featured Table Excluded Item Text Color.
	await generate_styles(wp, el, { base_attr_name: 'featured_table_excluded_text_color',
		selector: `${O} .et_pb_featured_table .et_pb_pricing li.et_pb_not_available, ${O} .et_pb_featured_table .et_pb_pricing li.et_pb_not_available span, ${O} .et_pb_featured_table .et_pb_pricing li.et_pb_not_available a`,
		hover_selector: `${O} .et_pb_featured_table:hover .et_pb_pricing li.et_pb_not_available, ${O} .et_pb_featured_table:hover .et_pb_pricing li.et_pb_not_available span, ${O} .et_pb_featured_table:hover .et_pb_pricing li.et_pb_not_available a`,
		css_property: 'color', render_slug, type: 'color', important: true });
	// Featured Table Price Background Color.
	await generate_styles(wp, el, { base_attr_name: 'featured_table_price_background_color', selector: `${O} .et_pb_featured_table .et_pb_pricing_content_top`,
		hover_selector: `${O} .et_pb_featured_table:hover .et_pb_pricing_content_top`, css_property: 'background-color', render_slug, type: 'color' });
	// Price Background Color.
	await generate_styles(wp, el, { base_attr_name: 'price_background_color', selector: `${O} .et_pb_pricing_content_top`, hover_selector: `${O}:hover .et_pb_pricing_content_top`,
		css_property: 'background-color', render_slug, type: 'color' });
	// Custom Padding Left On Center.
	for (const [body_text_align_device, body_text_align_value] of Object.entries(body_text_align_values)) {
		if (body_text_align_value !== 'center') continue;
		const padding_left_style: StyleArgs = { selector: '%%order_class%% .et_pb_pricing li', declaration: esc_html('padding-left: 0;') };
		if (body_text_align_device !== 'desktop') {
			const current_media_query = body_text_align_device === 'tablet' ? 'max_width_980' : 'max_width_767';
			padding_left_style.media_query = get_media_query(current_media_query);
		}
		set_style(wp, render_slug, padding_left_style);
	}
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// Module classnames
	add_classname(el, ['et_pb_pricing', 'clearfix', `et_pb_pricing_${g.et_pb_pricing_tables_num ?? 0}`, featured_table]);
	if (get_value(multi_view, 'show_bullet') === 'off') add_classname(el, 'et_pb_pricing_no_bullet');
	// Remove automatically added classnames
	remove_classname(el, [render_slug]);
	const multi_view_data_attr = await render_attrs(wp, multi_view, { classes: { et_pb_pricing_no_bullet: { show_bullet: 'off' } } });
	return `<div${module_id(el)} class="${module_classname(el)}"${multi_view_data_attr}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				<div class="et_pb_pricing_table_wrap">
					${el.content}
				</div>
			</div>`;
}

// @ports wp-content/themes/Divi/includes/builder/module/PricingTables.php ET_Builder_Module_Pricing_Tables::additional_render 4.27.6
// A feature line of a table (et_pb_pricing_item, made by et_pb_extract_items).
add_shortcode('et_pb_pricing_item', (_wp, atts, content) => {
	const attributes = shortcode_atts({ available: 'on' }, atts);
	return `<li${attributes.available !== 'on' ? ' class="et_pb_not_available"' : ''}><span>${content ?? ''}</span></li>`;
}, THEME);

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
const COLORS = ['featured_table_background_color', 'header_background_color', 'featured_table_header_background_color', 'featured_table_header_text_color',
	'featured_table_subheader_text_color', 'featured_table_price_color', 'featured_table_text_color', 'bullet_color', 'featured_table_bullet_color',
	'featured_table_currency_frequency_text_color', 'featured_table_excluded_text_color', 'featured_table_price_background_color', 'price_background_color'];
add_shortcode('et_pb_pricing_tables', (wp, atts, content) => _render(wp, 'et_pb_pricing_tables', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { show_bullet: ['on', 'off'], show_featured_drop_shadow: ['on', 'off'], header_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'], text_orientation: ['left', 'center', 'right', 'justified'], ...Object.fromEntries(COLORS.map(name => [name, null])) },
	responsive: [...COLORS, 'show_featured_drop_shadow', 'text_orientation'], hover: COLORS, sticky: COLORS,
	defaults: {
		show_bullet: 'on', show_featured_drop_shadow: 'on', custom_button: 'off', button_icon: '', button_rel: '', header_level: 'h2', body_text_align: '', module_id: '',
		featured_table_background_color: '', header_background_color: '', featured_table_header_background_color: '', featured_table_header_text_color: '',
		featured_table_subheader_text_color: '', featured_table_price_color: '', featured_table_text_color: '', bullet_color: '', featured_table_bullet_color: '',
		featured_table_currency_frequency_text_color: '', featured_table_excluded_text_color: '', featured_table_price_background_color: '', price_background_color: '',
	},
	before_render,
}), THEME);
