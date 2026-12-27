// ← wp-content/themes/Divi/includes/builder/module/field/Position.php: ET_Builder_Module_Field_Position, a module's z-index and
// position (none/relative/absolute/fixed, its origin and offsets; per device, hover and sticky). (get_fields() makes the fields:
// those come from the dump; get_layout_block_settings() is for the block editor's layout preview, not ported.)
import type { WP } from '../../../../../../../wp-settings';
import { esc_attr } from '../../../../../../../html';
import { get_media_query as element_media_query, is_inside_sticky_module, set_style, type Element } from '../../class-et-builder-element';
import type { ModuleDefinition } from '../../module-fields';
import * as hover_options from '../helpers/HoverOptions';
import * as sticky_options from '../helpers/StickyOptions';
import { get_any_value, get_default_value, get_responsive_status, is_responsive_enabled } from '../helpers/ResponsiveOptions';

type Props = Record<string, string>;

// @ports wp-content/themes/Divi/includes/builder/module/field/Position.php ET_Builder_Module_Field_Position::get_media_query 4.27.6
const media_query_of = (view: string) => (view === 'tablet' ? { media_query: element_media_query('max_width_980') } : view === 'phone' ? { media_query: element_media_query('max_width_767') } : {});

// @ports wp-content/themes/Divi/includes/builder/module/field/Position.php ET_Builder_Module_Field_Position::get_default 4.27.6
function get_default(attrs: Props, name: string, desktop_default = '', view = 'desktop'): string {
	if (view === 'hover') return attrs[name] ?? desktop_default;
	return get_default_value(attrs, `${name}${view === 'tablet' || view === 'phone' ? `_${view}` : ''}`, desktop_default);
}

// @ports wp-content/themes/Divi/includes/builder/module/field/Position.php ET_Builder_Module_Field_Position::get_value 4.27.6
function get_value(attrs: Props, name: string, default_value = '', view = 'desktop', force_return = false): string {
	if (view === 'sticky') return sticky_options.get_value(name, attrs, default_value) ?? '';
	const is_hover = view === 'hover';
	return get_any_value(attrs, is_hover ? hover_options.get_hover_field(name) : name, is_hover ? attrs[name] ?? default_value : default_value, force_return, is_hover ? 'desktop' : view);
}

// @ports wp-content/themes/Divi/includes/builder/module/field/Position.php ET_Builder_Module_Field_Position::is_used 4.27.6
export const is_used = (attrs: Props) => Object.entries(attrs).some(([attr, value]) => {
	if (!value || value === '0') return false;
	if (attr === 'positioning' && value === 'relative') return false; // (defaults are ignored)
	if (['position_origin_a', 'position_origin_f', 'position_origin_r'].includes(attr) && value === 'top_left') return false;
	if (attr === 'z_index' && value === 'auto') return false;
	return attr.includes('z_index') || attr.includes('positioning') || attr.includes('position_origin') || attr === 'vertical_offset' || attr === 'horizontal_offset';
});

// @ports wp-content/themes/Divi/includes/builder/module/field/Position.php ET_Builder_Module_Field_Position::process 4.27.6
// Returns the position locations (set_position_locations()), which the transforms read.
export function process(wp: WP, el: Element, definition: ModuleDefinition, function_name: string): Record<string, string> {
	const advanced_fields = definition.advanced_fields as Record<string, unknown>;
	const position_config = advanced_fields.position_fields ?? [];
	const z_index_config = advanced_fields.z_index ?? [];
	const props = el.props;
	const priority = el.style_priority;
	const is_array = (v: unknown) => !!v && typeof v === 'object' || (Array.isArray(v));
	if (!is_array(z_index_config) && !is_array(position_config)) return {};
	const cfg = (o: unknown, path: string, d: unknown) => { let v = o; for (const k of path.split('.')) { if (!v || typeof v !== 'object' || !(k in (v as object))) return d; v = (v as Record<string, unknown>)[k]; } return v ?? d; };
	let has_z_index = false, has_position = false;
	const position_origins: Record<string, string> = {};
	if (is_array(z_index_config)) {
		const z_index_selector = cfg(z_index_config, 'css.main', '%%order_class%%') as string;
		const z_index_default = String(cfg(z_index_config, 'default', ''));
		let z_important = cfg(z_index_config, 'important', false) !== false ? ' !important' : '';
		const views = ['desktop'];
		if (hover_options.is_enabled('z_index', props)) views.push('hover');
		if (is_responsive_enabled(props, 'z_index')) views.push('tablet', 'phone');
		// A sticky module (or one inside one) gets its sticky state's z-index, !important over the sticky script's inline 10000.
		const sticky_module = sticky_options.is_sticky_module(props, is_inside_sticky_module(wp));
		if (sticky_module || is_inside_sticky_module(wp)) views.push('sticky');
		for (const type of views) {
			let value = get_value(props, 'z_index', z_index_default, type, false);
			if (type === 'sticky') {
				value = sticky_options.get_value('z_index', props, get_value(props, 'z_index', z_index_default, 'desktop', false)) ?? '';
				z_important = ' !important';
			}
			if (value === '') continue;
			const type_selector = type === 'hover' ? hover_options.add_hover_to_selectors(z_index_selector) : type === 'sticky' ? sticky_options.add_sticky_to_selectors(z_index_selector, sticky_module) : z_index_selector;
			set_style(wp, function_name, { selector: type_selector, declaration: `z-index: ${value}${z_important};`, priority, ...media_query_of(type) });
			has_z_index = true;
		}
	}
	if (is_array(position_config)) {
		const position_selector = cfg(position_config, 'css.main', '%%order_class%%') as string;
		const position_default = String(cfg(position_config, 'default', 'none'));
		const position_important = cfg(position_config, 'important', false) !== false ? ' !important' : '';
		const views = ['desktop'];
		if (hover_options.is_enabled('positioning', props)) views.push('hover');
		if (is_responsive_enabled(props, 'positioning')) views.push('tablet', 'phone');
		if (is_inside_sticky_module(wp) && sticky_options.is_enabled('positioning', props)) views.push('sticky');
		for (const type of views) {
			const value = get_value(props, 'positioning', position_default, type, true);
			const default_value = get_default(props, 'positioning', position_default, type);
			let important = ['fixed', 'absolute'].includes(value) || type !== 'desktop' ? ' !important' : position_important;
			let position_value = value;
			const is_parallax_on = get_value(props, 'parallax') === 'on';
			const is_divider_set = props.top_divider_style !== undefined || props.bottom_divider_style !== undefined;
			// With parallax or a divider on, a position of none stays relative.
			if (value === 'none' && (is_parallax_on || is_divider_set)) continue;
			if (value === 'none') {
				position_value = 'static'; // none is interpreted as static in FE.
				important = ' !important';
				position_origins[type] = 'none';
			} else position_origins[type] = get_value(props, `position_origin_${value.slice(0, 1)}`, 'top_left', type, true);
			if (default_value === value) position_origins[type] += '_is_default';
			if (!position_origins[type].includes('_is_default')) {
				set_style(wp, function_name, { selector: type === 'hover' ? `${position_selector}:hover` : position_selector, declaration: `position: ${position_value}${important};`, priority, ...media_query_of(type) });
				has_position = true;
			}
		}
		const resp_status = { horizontal: get_responsive_status(props.horizontal_offset_last_edited), vertical: get_responsive_status(props.vertical_offset_last_edited) };
		const hover_status = { horizontal: hover_options.is_enabled('horizontal_offset', props), vertical: hover_options.is_enabled('vertical_offset', props) };
		const sticky_status = {
			horizontal: is_inside_sticky_module(wp) ? sticky_options.is_enabled('horizontal_offset', props) : false,
			vertical: is_inside_sticky_module(wp) ? sticky_options.is_enabled('vertical_offset', props) : false,
		};
		if (resp_status.horizontal || resp_status.vertical) {
			position_origins.tablet ??= position_origins.desktop;
			position_origins.phone ??= position_origins.desktop;
		}
		if ((hover_status.horizontal || hover_status.vertical) && position_origins.hover === undefined) position_origins.hover = position_origins.desktop;
		if ((sticky_status.horizontal || sticky_status.vertical) && position_origins.sticky === undefined) position_origins.sticky = position_origins.desktop;
		for (const [type, origin] of Object.entries(position_origins)) {
			if (origin === undefined) continue;
			const type_selector = type === 'hover' ? hover_options.add_hover_to_selectors(position_selector) : type === 'sticky' ? sticky_options.add_sticky_to_selectors(position_selector, false) : position_selector;
			const default_strpos = origin.indexOf('_is_default');
			const is_default_position = default_strpos !== -1;
			const active_origin = is_default_position ? origin.slice(0, default_strpos) : origin;
			if (active_origin === 'none') {
				if (!is_default_position) set_style(wp, function_name, { selector: type_selector, declaration: 'top:0px; right:auto; bottom:auto; left:0px;', priority, ...media_query_of(type) });
				continue;
			}
			for (const offset_slug of ['vertical', 'horizontal'] as const) {
				const field_slug = `${offset_slug}_offset`;
				const is_hover = type === 'hover' && hover_status[offset_slug];
				const is_sticky = type === 'sticky';
				const is_responsive = (type === 'tablet' || type === 'phone') && resp_status[offset_slug];
				const offset_view = is_hover || is_sticky || is_responsive ? type : 'desktop';
				let value = esc_attr(get_value(props, field_slug, '0px', offset_view, true));
				if ((offset_view === 'desktop' || offset_view === 'sticky') && is_default_position && active_origin === 'top_left' && value === '0px') continue;
				const origin_array = active_origin.split('_');
				let property = 'left', inverse_property = 'right';
				if (offset_slug === 'horizontal') {
					if (origin_array[1] === 'center') value = '50%';
					else if (origin_array[1] === 'right') { property = 'right'; inverse_property = 'left'; }
				} else {
					property = 'top'; inverse_property = 'bottom';
					if (origin_array[0] === 'center') value = '50%';
					else if (origin_array[0] === 'bottom') { property = 'bottom'; inverse_property = 'top'; }
				}
				// add the adminbar height offset to avoid overflow of fixed elements.
				const active_position = get_value(props, 'positioning', position_default, type, true);
				const custom_css = props.custom_css_main_element ?? '';
				const has_negative_position = custom_css.indexOf('top: -') > 0 || custom_css.indexOf('top:-') > 0; // (strpos(): found at 0 is falsy)
				if (property === 'top') {
					let admin_bar_declaration = `${property}: ${value}`;
					if (active_position === 'fixed') admin_bar_declaration = `${property}: calc(${value} + ${type === 'phone' ? '46px' : '32px'});`;
					if (!has_negative_position && (type !== 'desktop' || active_position === 'fixed')) {
						set_style(wp, function_name, { selector: `body.logged-in.admin-bar ${type_selector}`, declaration: admin_bar_declaration, priority, ...media_query_of(type) });
					}
				}
				if (inverse_property === 'top' && (type !== 'desktop' || active_position === 'fixed')) {
					set_style(wp, function_name, { selector: `body.logged-in.admin-bar ${type_selector}`, declaration: `${inverse_property}: auto`, priority, ...media_query_of(type) });
				}
				set_style(wp, function_name, { selector: type_selector, declaration: `${property}: ${value};`, priority, ...media_query_of(type) });
				set_style(wp, function_name, { selector: type_selector, declaration: `${inverse_property}: auto;`, priority, ...media_query_of(type) });
			}
		}
	}
	// Backwards compatibility. Before this feature if z-index was set, position got defaulted as relative.
	if (has_z_index && (!is_array(position_config) || !has_position)) set_style(wp, function_name, { selector: '%%order_class%%', declaration: 'position: relative;', priority });
	return position_origins;
}
