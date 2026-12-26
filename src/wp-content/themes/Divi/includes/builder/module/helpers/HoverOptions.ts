// ← wp-content/themes/Divi/includes/builder/module/helpers/HoverOptions.php: ET_Builder_Module_Helper_Hover_Options, a setting's
// hover value (its __hover attribute, when __hover_enabled is on) and the :hover selectors.

// @ports wp-content/themes/Divi/includes/builder/module/helpers/HoverOptions.php ET_Builder_Module_Helper_Hover_Options::get_field_base_name 4.27.6
export const get_field_base_name = (name: string) => name.replace(/(.*)(__hover|__hover_enabled)$/, '$1');

// @ports wp-content/themes/Divi/includes/builder/module/helpers/HoverOptions.php ET_Builder_Module_Helper_Hover_Options::is_enabled 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/HoverOptions.php ET_Builder_Module_Helper_Hover_Options::get_hover_enabled_field 4.27.6
export function is_enabled(setting: string, attrs: Record<string, string>): boolean {
	const name = setting === 'background_color' || setting === 'background_image' ? 'background' : setting;
	const value = attrs[`${get_field_base_name(name)}__hover_enabled`] ?? '';
	return value !== '' && value !== '0' && value.startsWith('on');
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/HoverOptions.php ET_Builder_Module_Helper_Hover_Options::is_any_hover_enabled 4.27.6
export const is_any_hover_enabled = (attrs: Record<string, string>, list: string[]) => list.some(name => is_enabled(name, attrs));
// @ports wp-content/themes/Divi/includes/builder/module/helpers/HoverOptions.php ET_Builder_Module_Helper_Hover_Options::get_hover_field 4.27.6
export const get_hover_field = (setting: string) => `${get_field_base_name(setting)}__hover`;
// @ports wp-content/themes/Divi/includes/builder/module/helpers/HoverOptions.php ET_Builder_Module_Helper_Hover_Options::get_hover_enabled_field 4.27.6
export const get_hover_enabled_field = (setting: string) => `${get_field_base_name(setting)}__hover_enabled`;
// @ports wp-content/themes/Divi/includes/builder/module/helpers/HoverOptions.php ET_Builder_Module_Helper_Hover_Options::get_raw_value 4.27.6
export const get_raw_value = (setting: string, attrs: Record<string, string>, default_value: string | null = null): string | null => attrs[get_hover_field(setting)] ?? default_value;
// @ports wp-content/themes/Divi/includes/builder/module/helpers/HoverOptions.php ET_Builder_Module_Helper_Hover_Options::get_value 4.27.6
export const get_value = (setting: string, attrs: Record<string, string>, default_value: string | null = null): string | null =>
	(is_enabled(setting, attrs) ? get_raw_value(setting, attrs, default_value) : default_value);
// @ports wp-content/themes/Divi/includes/builder/module/helpers/HoverOptions.php ET_Builder_Module_Helper_Hover_Options::get_compose_value 4.27.6
export const get_compose_value = (setting: string, option: string, attrs: Record<string, string>, default_value: string | null = null): string | null =>
	(is_enabled(option, attrs) ? get_raw_value(setting, attrs, default_value) : default_value);

// @ports wp-content/themes/Divi/includes/builder/module/helpers/HoverOptions.php ET_Builder_Module_Helper_Hover_Options::add_hover_to_order_class 4.27.6
export const add_hover_to_order_class = (selector: string) =>
	selector.split(',').map(s => s.trim().replace(/^(.*%%order_class%%[^\s|^:]*)(.*)$/is, '$1:hover$2')).join(', ');

// @ports wp-content/themes/Divi/includes/builder/module/helpers/HoverOptions.php ET_Builder_Module_Helper_Hover_Options::add_hover_to_selectors 4.27.6
export const add_hover_to_selectors = (selector: string) =>
	selector.split(',').map(s => s.trim().replace(/^((?:.+\s)*)([^:]+)((?:::?[-|a-z|()[\]]+)+)?$/i, (_m, a: string, b: string, c?: string) => `${a ?? ''}${b}:hover${c ?? ''}`)).join(', ');
