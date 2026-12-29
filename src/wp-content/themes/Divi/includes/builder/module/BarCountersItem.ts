// ← wp-content/themes/Divi/includes/builder/module/BarCountersItem.php: ET_Builder_Module_Bar_Counters_Item, a Bar Counters
// module's bar (et_pb_counter). Ported with its main attributes (percent, the content: its title), its bar and background
// colors (inherited from the Bar Counters, per device, hover and sticky: in a sticky Bar Counters) and its background pattern and mask (its own, or the Bar
// Counters' when it has no background of its own); its parallax image and video likewise.
import { is_admin, type WP } from '../../../../../../wp-settings';
import { et_fb_is_enabled } from '../frontend-builder/init';
import { esc_attr, esc_html } from '../../../../../../html';
import { sanitize_text_field } from '../../../../../../wp-includes/formatting';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, generate_styles, get_parallax_image_background, get_text_orientation_classname, module_classname,
	remove_classname, set_style, video_background, type Element,
} from '../class-et-builder-element';
import { et_builder_accent_color } from '../functions';
import { counters_globals, type CountersSettings } from './BarCounters';
import { et_pb_multi_view_options, get_value, has_value, render_attrs, set_custom_prop, type FilterArgs, type Mode } from './helpers/MultiViewOptions';
import * as hover_options from './helpers/HoverOptions';
import { generate_responsive_css, get_any_value, get_inheritance_background_value, is_responsive_enabled } from './helpers/ResponsiveOptions';

const settings = (wp: WP): CountersSettings => counters_globals(wp).et_pb_counters_settings ?? {};
const str = (value: unknown) => (typeof value === 'string' ? value : '');

const empty = (value: unknown) => value === undefined || value === null || value === '' || value === '0' || value === false;

// @ports wp-content/themes/Divi/includes/builder/module/BarCountersItem.php ET_Builder_Module_Bar_Counters_Item::_has_background 4.27.6
function _has_background(wp: WP, el: Element): boolean {
	const parent = settings(wp);
	const props = el.props;
	// Since background color might inherit from parent, checking for different value in child.
	const has_background_color = !empty(props.background_color) && (parent.background_color !== undefined && parent.background_color !== null && props.background_color !== parent.background_color);
	const has_background_gradient = props.use_background_color_gradient !== undefined && props.use_background_color_gradient === 'on';
	const has_background_image = !empty(props.background_image);
	const has_background_video_mp4 = !empty(props.background_video_mp4);
	const has_background_video_webm = !empty(props.background_video_webm);
	const has_background_pattern = props.background_enable_pattern_style !== undefined && props.background_enable_pattern_style === 'on' && !empty(props.background_pattern_style);
	const has_background_mask = props.background_enable_mask_style !== undefined && props.background_enable_mask_style === 'on' && !empty(props.background_mask_style);
	return has_background_color || has_background_gradient || has_background_image || has_background_video_mp4 || has_background_video_webm || has_background_pattern || has_background_mask;
}

// The background settings a bar renders: its own when it has a background, else the Bar Counters' (empty outside them: then
// its own, as get_parallax_image_background() and the pattern and mask fall back to the props).
const background_props = (wp: WP, el: Element): Record<string, string> => (_has_background(wp, el) ? el.props : settings(wp) as Record<string, string>);

// @ports wp-content/themes/Divi/includes/builder/module/BarCountersItem.php ET_Builder_Module_Bar_Counters_Item::get_background_parallax 4.27.6
// Parallax settings derived from parent if bar counter item has no background.
const get_background_parallax = (wp: WP, el: Element) => get_parallax_image_background(wp, el, 'background', background_props(wp, el));
// @ports wp-content/themes/Divi/includes/builder/module/BarCountersItem.php ET_Builder_Module_Bar_Counters_Item::get_background_video 4.27.6
// Video settings derived from parent if bar counter item has no background.
const get_background_video = (wp: WP, el: Element) => video_background(wp, el, background_props(wp, el));
// @ports wp-content/themes/Divi/includes/builder/module/BarCountersItem.php ET_Builder_Module_Bar_Counters_Item::get_background_pattern 4.27.6
// Pattern settings derived from parent if bar counter item has no background.
const get_background_pattern = (wp: WP, el: Element) => { const props = background_props(wp, el); return background_pattern(el, Object.keys(props).length ? props : undefined); };
// @ports wp-content/themes/Divi/includes/builder/module/BarCountersItem.php ET_Builder_Module_Bar_Counters_Item::get_background_mask 4.27.6
const get_background_mask = (wp: WP, el: Element) => { const props = background_props(wp, el); return background_mask(el, Object.keys(props).length ? props : undefined); };

// @ports wp-content/themes/Divi/includes/builder/module/BarCountersItem.php ET_Builder_Module_Bar_Counters_Item::maybe_inherit_values 4.27.6
// all inheritance process done here.
async function maybe_inherit_values(wp: WP, el: Element) {
	const parent = settings(wp);
	// To avoid unnecessary inheritance process, ensure to run this action on FE only.
	if (!Object.keys(parent).length || is_admin(wp) || await et_fb_is_enabled(wp)) return;
	const parent_props = parent as Record<string, string>;
	// Get parent and item background hover & responsive status.
	const is_background_hover = hover_options.is_enabled('background', el.props);
	const is_background_parent_hover = hover_options.is_enabled('background', parent_props);
	const is_background_responsive = is_responsive_enabled(el.props, 'background');
	const is_background_parent_responsive = is_responsive_enabled(parent_props, 'background');
	const is_inherit_parent_hover = !is_background_hover && is_background_parent_hover;
	const is_inherit_parent_responsive = !is_background_responsive && is_background_parent_responsive;
	// Background hover status.
	if (is_inherit_parent_hover) el.props.background__hover_enabled = str(parent.background__hover_enabled);
	// Background responsive status.
	if (is_inherit_parent_responsive) el.props.background_last_edited = str(parent.background_last_edited);
	// Background color and background color enable status.
	for (const field of ['background_color', 'background_enable_color']) {
		// Desktop. Simple inherit parent value if current item value is empty.
		const value = el.props[field] ?? '';
		el.props[field] = empty(value) ? str(parent[field]) : value;
		// Hover. Inherit parent value only if current item hover is disabled.
		if (is_inherit_parent_hover) el.props[`${field}__hover`] = str(parent[`${field}__hover`]);
		// Responsive. Inherit parent value only if current item responsive is disabled.
		if (is_inherit_parent_responsive) {
			el.props[`${field}_tablet`] = str(parent[`${field}_tablet`]);
			el.props[`${field}_phone`] = str(parent[`${field}_phone`]);
		}
	}
}

// @ports wp-content/themes/Divi/includes/builder/module/BarCountersItem.php ET_Builder_Module_Bar_Counters_Item::multi_view_filter_value 4.27.6
function filter_value(raw_value: string, args: FilterArgs): string {
	if (raw_value && raw_value !== '0' && args.name === 'percent' && !raw_value.trim().endsWith('%')) raw_value += '%';
	return raw_value;
}


// @ports wp-content/themes/Divi/includes/builder/module/BarCountersItem.php ET_Builder_Module_Bar_Counters_Item::render 4.27.6 (default
// settings and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, content: string, render_slug: string): Promise<string> {
	const parent = settings(wp);
	const multi_view = et_pb_multi_view_options(el, filter_value);
	set_custom_prop(multi_view, 'use_percentages', (parent.use_percentages ?? '') as Partial<Record<Mode, string>> | string);
	let percent = get_value(multi_view, 'percent');
	let bar_background_color = el.props.bar_background_color ?? '';
	bar_background_color = bar_background_color === '' || bar_background_color === '0' ? str(parent.bar_bg_color) : bar_background_color;
	// Background Color.
	const background_color = get_inheritance_background_value(el.props, 'background_color', 'desktop');
	const background_color_tablet = get_inheritance_background_value(el.props, 'background_color', 'tablet');
	const background_color_phone = get_inheritance_background_value(el.props, 'background_color', 'phone');
	// Bar background color responsive. First of all, check if value from bar counters item is exist and responsive enabled,
	// otherwise, fallback to the bar counters' value.
	const is_bar_background_color_responsive = is_responsive_enabled(el.props, 'bar_background_color');
	let bar_background_color_tablet = is_bar_background_color_responsive ? get_any_value(el.props, 'bar_background_color_tablet') : '';
	bar_background_color_tablet = bar_background_color_tablet === '' ? str(parent.bar_bg_color_tablet) : bar_background_color_tablet;
	let bar_background_color_phone = is_bar_background_color_responsive ? get_any_value(el.props, 'bar_background_color_phone') : '';
	bar_background_color_phone = bar_background_color_phone === '' ? str(parent.bar_bg_color_phone) : bar_background_color_phone;
	// Add % only if it hasn't been added to the attribute
	if (!percent.trim().endsWith('%')) percent += '%';
	const background_color_style = '', bar_bg_color_style = '';
	const background_image = el.props.background_image ?? '';
	const use_background_color_gradient = el.props.use_background_color_gradient ?? '';
	const parent_bg_image = str(parent.background_image);
	const parent_use_bg_gradient = parent.use_background_color_gradient !== undefined ? str(parent.use_background_color_gradient) : 'off';
	const parent_enable_bg_image = (parent_bg_image !== '' && parent_bg_image !== '0') || parent_use_bg_gradient === 'on';
	// In frontend, background color might inherit from parent.
	if (_has_background(wp, el) && el.props.background_color !== '' && parent_enable_bg_image) {
		// Need to override parent image that could be set, so inherited bg color can show up.
		if (empty(background_image) && use_background_color_gradient !== 'on') {
			set_style(wp, render_slug, { selector: '.et_pb_counters %%order_class%% .et_pb_counter_container', declaration: 'background-image: none !important;' });
		}
	}
	// Background color.
	generate_responsive_css(wp, { desktop: esc_html(background_color), tablet: esc_html(background_color_tablet), phone: esc_html(background_color_phone) },
		'.et_pb_counters %%order_class%% .et_pb_counter_container', 'background-color', render_slug, ' !important; ', 'color');
	// Bar background color.
	const accent = (await et_builder_accent_color(wp)).toLowerCase();
	const bar_background_color_values: Record<'desktop' | 'tablet' | 'phone', string> = {
		desktop: esc_html(bar_background_color), tablet: esc_html(bar_background_color_tablet), phone: esc_html(bar_background_color_phone),
	};
	for (const device of ['desktop', 'tablet', 'phone'] as const) {
		const value = bar_background_color_values[device];
		if (value !== '' && value !== '0') bar_background_color_values[device] = accent === value.toLowerCase() ? value : `${value} !important`;
	}
	generate_responsive_css(wp, bar_background_color_values, '%%order_class%% .et_pb_counter_amount', 'background-color', render_slug, '', 'color');
	generate_responsive_css(wp, bar_background_color_values, '%%order_class%% .et_pb_counter_amount.overlay', 'color', render_slug, '', 'color');
	// Extended (hover & sticky) style of bar and its background color.
	await generate_styles(wp, el, { responsive: false, render_slug, base_attr_name: 'background_color', css_property: 'background-color', selector: '.et_pb_counters %%order_class%% .et_pb_counter_container',
		hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix', is_sticky_module: !!parent.is_sticky_module });
	await generate_styles(wp, el, { responsive: false, render_slug, base_attr_name: 'bar_background_color', css_property: 'background-color', selector: '.et_pb_counters %%order_class%% .et_pb_counter_amount',
		hover_pseudo_selector_location: 'order_class', sticky_pseudo_selector_location: 'prefix', is_sticky_module: !!parent.is_sticky_module });
	await generate_styles(wp, el, { responsive: false, render_slug, base_attr_name: 'bar_background_color', css_property: 'color', selector: '.et_pb_counters %%order_class%% .et_pb_counter_amount.overlay',
		hover_pseudo_selector_location: 'order_class', sticky_pseudo_selector_location: 'prefix', is_sticky_module: !!parent.is_sticky_module });
	const video = await get_background_video(wp, el), parallax_image_background = await get_background_parallax(wp, el);
	const pattern_background = get_background_pattern(wp, el), mask_background = get_background_mask(wp, el);
	// Module classname
	add_classname(el, get_text_orientation_classname(el));
	// Remove automatically added classnames
	remove_classname(el, ['et_pb_module', render_slug]);
	const multi_view_data_title = await render_attrs(wp, multi_view, { content: '{{content}}' });
	const multi_view_data_percent_attrs = await render_attrs(wp, multi_view, { attrs: { 'data-width': '{{percent}}' }, target: '%%order_class%% .et_pb_counter_amount' });
	const multi_view_data_percent_content = await render_attrs(wp, multi_view, { content: '{{percent}}', visibility: { use_percentages: 'on' } });
	const number = has_value(multi_view, 'use_percentages', 'on') ? esc_html(percent) : '';
	return `<li class="et_pb_counter ${module_classname(el)}">
				<span class="et_pb_counter_title"${multi_view_data_title}>${sanitize_text_field(content)}</span>
				<span class="et_pb_counter_container"${background_color_style}${multi_view_data_percent_attrs}>
					${parallax_image_background}
					${video}
					${pattern_background}
					${mask_background}
					<span class="et_pb_counter_amount" style="${bar_bg_color_style}" data-width="${esc_attr(percent)}"><span class="et_pb_counter_amount_number"><span class="et_pb_counter_amount_number_inner"${multi_view_data_percent_content}>${number}</span></span></span>
					<span class="et_pb_counter_amount overlay" style="${bar_bg_color_style}" data-width="${esc_attr(percent)}"><span class="et_pb_counter_amount_number"><span class="et_pb_counter_amount_number_inner"${multi_view_data_percent_content}>${number}</span></span></span>
				</span>
			</li>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders (a child module's advanced-field defaults
// are cleared: its background color toggle is empty, so it inherits the Bar Counters').
add_shortcode('et_pb_counter', (wp, atts, content) => _render(wp, 'et_pb_counter', atts, content ?? '', render, {
	is_structure_element: false, child: true,
	allowed: { percent: null, bar_background_color: null, text_orientation: ['left', 'center', 'right', 'justified'] },
	responsive: ['bar_background_color', 'text_orientation'], hover: ['bar_background_color'], sticky: ['bar_background_color'],
	defaults: { content: '', percent: '0', bar_background_color: '', background_color: '', background_enable_color: '', text_orientation: '', module_id: '' },
	maybe_inherit_values,
}), THEME);
