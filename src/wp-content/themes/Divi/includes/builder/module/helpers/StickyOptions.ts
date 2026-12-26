// ← wp-content/themes/Divi/includes/builder/module/helpers/StickyOptions.php: ET_Builder_Module_Helper_Sticky_Options, a setting's
// sticky value (its __sticky attribute, when __sticky_enabled is on), whether a module sticks (sticky_position) and the
// .et_pb_sticky selectors.
import { get_checked_property_value } from './ResponsiveOptions';

type Attrs = Record<string, string>;

// @ports wp-content/themes/Divi/includes/builder/module/helpers/StickyOptions.php ET_Builder_Module_Helper_Sticky_Options::get_field_base_name 4.27.6
export const get_field_base_name = (name: string) => name.replace(/(.*)(__sticky|__sticky_enabled)$/s, '$1');
// @ports wp-content/themes/Divi/includes/builder/module/helpers/StickyOptions.php ET_Builder_Module_Helper_Sticky_Options::get_valid_sticky_positions 4.27.6
const VALID_STICKY_POSITIONS = ['top', 'bottom', 'top_bottom'];

// @ports wp-content/themes/Divi/includes/builder/module/helpers/StickyOptions.php ET_Builder_Module_Helper_Sticky_Options::is_enabled 4.27.6
export function is_enabled(setting: string, attrs: Attrs): boolean {
	const name = setting === 'background_color' ? 'background' : setting;
	const value = attrs[get_sticky_enabled_field(name)] || '';
	return value !== '' && value !== '0' && value.startsWith('on');
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/StickyOptions.php ET_Builder_Module_Helper_Sticky_Options::get_incompatible_fields 4.27.6
const INCOMPATIBLE_FIELDS: Record<string, string[]> = {
	positioning: ['absolute', 'fixed'], // Position Options.
	scroll_vertical_motion_enable: ['on'], scroll_horizontal_motion_enable: ['on'], scroll_fade_enable: ['on'], // Motion Effects.
	scroll_scaling_enable: ['on'], scroll_rotating_enable: ['on'], scroll_blur_enable: ['on'],
};
// @ports wp-content/themes/Divi/includes/builder/module/helpers/StickyOptions.php ET_Builder_Module_Helper_Sticky_Options::has_incompatible_attrs 4.27.6
export const has_incompatible_attrs = (attrs: Attrs) => Object.entries(INCOMPATIBLE_FIELDS).some(([name, options]) => !!attrs[name] && attrs[name] !== '0' && options.includes(attrs[name]));

// @ports wp-content/themes/Divi/includes/builder/module/helpers/StickyOptions.php ET_Builder_Module_Helper_Sticky_Options::is_sticky_module 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/StickyOptions.php ET_Builder_Module_Helper_Sticky_Options::is_inside_sticky_module 4.27.6
// (`inside`: global $is_inside_sticky_module, as _render sets it)
export function is_sticky_module(attrs: Attrs, inside: boolean): boolean {
	// No nested sticky element.
	if (inside) return false;
	// Bail if there is fields which its selected value are incompatible to sticky mechanism.
	if (has_incompatible_attrs(attrs)) return false;
	const sticky_position = get_checked_property_value(attrs, 'sticky_position', 'none', true);
	if (typeof sticky_position === 'string') return VALID_STICKY_POSITIONS.includes(sticky_position);
	return Object.values(sticky_position).some(position => VALID_STICKY_POSITIONS.includes(position));
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/StickyOptions.php ET_Builder_Module_Helper_Sticky_Options::get_sticky_field 4.27.6
export const get_sticky_field = (setting: string) => `${get_field_base_name(setting)}__sticky`;
// @ports wp-content/themes/Divi/includes/builder/module/helpers/StickyOptions.php ET_Builder_Module_Helper_Sticky_Options::get_sticky_enabled_field 4.27.6
export const get_sticky_enabled_field = (setting: string) => `${get_field_base_name(setting)}__sticky_enabled`;
// @ports wp-content/themes/Divi/includes/builder/module/helpers/StickyOptions.php ET_Builder_Module_Helper_Sticky_Options::get_raw_value 4.27.6
export const get_raw_value = (setting: string, attrs: Attrs, default_value: string | null = null): string | null => attrs[get_sticky_field(setting)] ?? default_value;
// @ports wp-content/themes/Divi/includes/builder/module/helpers/StickyOptions.php ET_Builder_Module_Helper_Sticky_Options::get_value 4.27.6
export const get_value = (setting: string, attrs: Attrs, default_value: string | null = null): string | null =>
	(is_enabled(setting, attrs) ? get_raw_value(setting, attrs, default_value) : default_value);
// @ports wp-content/themes/Divi/includes/builder/module/helpers/StickyOptions.php ET_Builder_Module_Helper_Sticky_Options::get_compose_value 4.27.6
export const get_compose_value = (setting: string, option: string, attrs: Attrs, default_value: string | null = null): string | null =>
	(is_enabled(option, attrs) ? get_raw_value(setting, attrs, default_value) : default_value);

// @ports wp-content/themes/Divi/includes/builder/module/helpers/StickyOptions.php ET_Builder_Module_Helper_Sticky_Options::add_sticky_to_selectors 4.27.6
// (a sticky module's own selector gets the class directly; inside one, it is an ancestor)
export function add_sticky_to_selectors(selector: string | string[], is_sticky = true): string {
	const selectors = Array.isArray(selector) ? selector : selector.split(',');
	const prefix = `.et_pb_sticky${is_sticky ? '' : ' '}`;
	return selectors.map(s => prefix + s.trim()).join(', ');
}
// @ports wp-content/themes/Divi/includes/builder/module/helpers/StickyOptions.php ET_Builder_Module_Helper_Sticky_Options::add_sticky_to_order_class 4.27.6
export const add_sticky_to_order_class = (selector: string, is_sticky = true) =>
	selector.split(',').map(s => `.et_pb_sticky${is_sticky ? '' : ' '}${s.trim()}`).join(', ');
