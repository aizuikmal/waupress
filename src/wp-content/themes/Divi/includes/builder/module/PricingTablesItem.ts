// ← wp-content/themes/Divi/includes/builder/module/PricingTablesItem.php: ET_Builder_Module_Pricing_Tables_Item, a Pricing
// Tables module's table (et_pb_pricing_table). Ported with its default settings and its main attributes (featured, title,
// subtitle, currency, per, sum, button_text, button_url, url_new_window, the content: lines that start with + (included)
// or - (excluded)) and its bullet, header and price area colors (per device, hover and sticky: the header's in a sticky Pricing
// Tables): no custom button or button rel.
import type { WP } from '../../../../../../wp-settings';
import { esc_html } from '../../../../../../html';
import { add_shortcode, do_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, generate_styles, get_parallax_image_background, module_classname, remove_classname,
	render_button, video_background, type Element,
	get_media_query, set_style, type StyleArgs,
} from '../class-et-builder-element';
import { et_pb_extract_items, et_pb_fix_shortcodes, et_pb_process_header_level } from '../functions';
import { et_pb_multi_view_options, has_value, render_attrs, render_element, type FilterArgs, type MultiView } from './helpers/MultiViewOptions';
import { get_property_values } from './helpers/ResponsiveOptions';
import { pricing_tables_globals } from './PricingTables';

// @ports wp-content/themes/Divi/includes/builder/module/PricingTablesItem.php ET_Builder_Module_Pricing_Tables_Item::multi_view_filter_value 4.27.6
// (the content's items are made before the render, which cannot wait)
const filter_value = (items: string) => (raw_value: string, args: FilterArgs, mv: MultiView): string => {
	const name = args.name ?? '';
	if (raw_value && raw_value !== '0' && name === 'content' && args.context === 'content') return items;
	if (raw_value && raw_value !== '0' && args.context === 'content' && ['title', 'subtitle', 'currency', 'per', 'sum', 'button_text'].includes(name)) {
		return _esc_attr(mv.el, name, 'none', raw_value);
	}
	return raw_value;
};

// @ports wp-content/themes/Divi/includes/builder/module/PricingTablesItem.php ET_Builder_Module_Pricing_Tables_Item::maybe_inherit_values 4.27.6
// Module item has no sticky option so we can go ahead and inherit parent's sticky attr.
const maybe_inherit_values = (wp: WP, el: Element) => { el.props.sticky_transition = pricing_tables_globals(wp).et_pb_pricing_tables_sticky_transition ?? ''; };

// @ports wp-content/themes/Divi/includes/builder/module/PricingTablesItem.php ET_Builder_Module_Pricing_Tables_Item::render 4.27.6
// (default settings and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const g = pricing_tables_globals(wp);
	// The content's lines, as the filter makes them: do_shortcode( et_pb_fix_shortcodes( et_pb_extract_items( $raw_value ) ) ).
	const raw_content = el.props.content || el.content;
	const items = raw_content && raw_content !== '0' ? await do_shortcode(wp, et_pb_fix_shortcodes(await et_pb_extract_items(wp, raw_content))) : '';
	const multi_view = et_pb_multi_view_options(el, filter_value(items));
	const { featured, url_new_window } = el.props;
	let button_url = el.props.button_url;
	let button_rel = el.props.button_rel;
	const button_text = _esc_attr(el, 'button_text', 'limited');
	const button_custom = el.props.custom_button;
	let header_level = el.props.header_level;
	const body_text_align_values = get_property_values(el.props, 'body_text_align');
	const custom_icon_values = get_property_values(el.props, 'button_icon');
	// Overwrite button rel with pricin tables' button_rel if needed
	if (['', 'off|off|off|off|off'].includes(button_rel) && (g.et_pb_pricing_tables_button_rel ?? '') !== '') button_rel = g.et_pb_pricing_tables_button_rel!;
	g.et_pb_pricing_tables_num = (g.et_pb_pricing_tables_num ?? 0) + 1;
	const custom_table_icon = button_custom === 'on' && custom_icon_values.desktop !== '' ? custom_icon_values.desktop : g.et_pb_pricing_tables_icon ?? '';
	const custom_table_icon_tablet = button_custom === 'on' && custom_icon_values.tablet !== '' ? custom_icon_values.tablet : g.et_pb_pricing_tables_icon_tablet ?? '';
	const custom_table_icon_phone = button_custom === 'on' && custom_icon_values.phone !== '' ? custom_icon_values.phone : g.et_pb_pricing_tables_icon_phone ?? '';
	// Bullet color. (Selector begins with current module item selector so this will never be sticky.)
	await generate_styles(wp, el, { base_attr_name: 'bullet_color', selector: '%%order_class%% .et_pb_pricing_content ul.et_pb_pricing li span:before',
		hover_selector: '%%order_class%% .et_pb_pricing_content ul.et_pb_pricing:hover li span:before', css_property: 'border-color', render_slug, type: 'color', is_sticky_module: false });
	// Header Background Color. In the parent item, header BG color doesn't has higher selector because it uses .et_pb_pricing_table as
	// hover location. So, we should append the same parent class here because there is no class can be used to make current selector
	// higher. (Selector begins with parent module selector so this should use value inherited from the parent module for accuracy.)
	await generate_styles(wp, el, { base_attr_name: 'header_background_color', selector: '.et_pb_pricing %%order_class%%.et_pb_pricing_table .et_pb_pricing_heading',
		hover_selector: '.et_pb_pricing %%order_class%%.et_pb_pricing_table:hover .et_pb_pricing_heading', sticky_pseudo_selector_location: 'prefix', css_property: 'background-color',
		important: true, render_slug, type: 'color', is_sticky_module: !!g.et_pb_pricing_tables_sticky });
	// Pricing Area Background Color. (Selector begins with current module item selector so this will never be sticky.)
	await generate_styles(wp, el, { base_attr_name: 'price_background_color', selector: '%%order_class%%.et_pb_pricing_table .et_pb_pricing_content_top',
		hover_selector: '%%order_class%%.et_pb_pricing_table:hover .et_pb_pricing_content_top', css_property: 'background-color', render_slug, type: 'color', is_sticky_module: false });
	// Custom Padding Left On Center.
	for (const [body_text_align_device, body_text_align_value] of Object.entries(body_text_align_values)) {
		if (body_text_align_value !== 'center') continue;
		const padding_left_style: StyleArgs = { selector: '%%order_class%%.et_pb_pricing_table .et_pb_pricing li', declaration: esc_html('padding-left: 0;') };
		if (body_text_align_device !== 'desktop') {
			const current_media_query = body_text_align_device === 'tablet' ? 'max_width_980' : 'max_width_767';
			padding_left_style.media_query = get_media_query(current_media_query);
		}
		set_style(wp, render_slug, padding_left_style);
	}
	button_url = button_url.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
	const button = await render_button(wp, {
		button_classname: ['et_pb_pricing_table_button'],
		button_custom: custom_table_icon !== '' || custom_table_icon_tablet !== '' || custom_table_icon_phone !== '' ? 'on' : 'off',
		button_rel, button_text, button_text_escaped: true, button_url, custom_icon: custom_table_icon, custom_icon_tablet: custom_table_icon_tablet,
		custom_icon_phone: custom_table_icon_phone, url_new_window, display_button: button_url !== '' && has_value(multi_view, 'button_text'),
		multi_view_data: await render_attrs(wp, multi_view, { content: '{{button_text}}', visibility: { button_text: '__not_empty', button_url: '__not_empty' } }),
	});
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// inherit header level from parent settings
	header_level = header_level === '' && (g.et_pb_pricing_tables_header_level ?? '') !== '' ? g.et_pb_pricing_tables_header_level! : header_level;
	const title = await render_element(wp, multi_view, { tag: et_pb_process_header_level(header_level, 'h2'), content: '{{title}}', attrs: { class: 'et_pb_pricing_title' } });
	const subtitle = await render_element(wp, multi_view, { content: '{{subtitle}}', attrs: { class: 'et_pb_best_value' } });
	const currency = await render_element(wp, multi_view, { content: '{{currency}}', attrs: { class: 'et_pb_dollar_sign' } });
	const per = await render_element(wp, multi_view, { content: '<span class="et_pb_frequency_slash">/</span>{{per}}', attrs: { class: 'et_pb_frequency' } });
	const sum = await render_element(wp, multi_view, { content: '{{sum}}', attrs: { class: 'et_pb_sum' } });
	// Module classnames
	if (featured !== 'off') add_classname(el, 'et_pb_featured_table');
	// Remove automatically added classnames
	remove_classname(el, ['et_pb_module']);
	const content = await render_element(wp, multi_view, { tag: 'ul', content: '{{content}}', attrs: { class: 'et_pb_pricing' } });
	return `<div class="${module_classname(el)}">
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				<div class="et_pb_pricing_heading">
					${title}
					${subtitle}
				</div>
				<div class="et_pb_pricing_content_top">
					<span class="et_pb_et_price">${currency}${sum}${per}</span>
				</div>
				<div class="et_pb_pricing_content">
					${content}
				</div>
				${button}
			</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders (a child module's advanced-field defaults
// are cleared: its header level is empty, so it takes the Pricing Tables').
const COLORS = ['bullet_color', 'price_background_color', 'header_background_color'];
add_shortcode('et_pb_pricing_table', (wp, atts, content) => _render(wp, 'et_pb_pricing_table', atts, content ?? '', render, {
	is_structure_element: false, child: true,
	allowed: {
		featured: ['on', 'off'], text_orientation: ['left', 'center', 'right', 'justified'], header_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'], title: null, subtitle: null, currency: null, per: null, sum: null, button_url: null, url_new_window: ['on', 'off'], button_text: null,
		bullet_color: null, price_background_color: null, header_background_color: null,
	},
	responsive: [...COLORS, 'text_orientation'], hover: COLORS, sticky: COLORS,
	defaults: {
		featured: 'off', title: '', subtitle: '', currency: '', per: '', sum: '', button_url: '', url_new_window: 'off', button_text: '', button_rel: '', custom_button: '',
		button_icon: '', header_level: '', body_text_align: '', bullet_color: '', price_background_color: '', header_background_color: '', module_id: '',
	},
	maybe_inherit_values,
}), THEME);
