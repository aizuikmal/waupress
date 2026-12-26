// ← wp-content/themes/Divi/includes/builder/module/helpers/Font.php: ET_Builder_Module_Helper_Font, a font setting's family per
// device and the media query its desktop font is limited to when a smaller device goes back to the default font.
import { get_breakpoint_by_device, get_property_value } from './ResponsiveOptions';

type Attrs = Record<string, string>;

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Font.php ET_Builder_Module_Helper_Font::get_font_value 4.27.6
export function get_font_value(attrs: Attrs, name: string, device = 'desktop'): string {
	const value = get_property_value(attrs, name, '', device, true);
	return value !== '' && value !== '0' ? value.split('|')[0] : '';
}
// @ports wp-content/themes/Divi/includes/builder/module/helpers/Font.php ET_Builder_Module_Helper_Font::is_font_default 4.27.6
export const is_font_default = (attrs: Attrs, name: string, device = 'desktop') => get_font_value(attrs, name, device) === 'Default';
// @ports wp-content/themes/Divi/includes/builder/module/helpers/Font.php ET_Builder_Module_Helper_Font::is_font_empty 4.27.6
export const is_font_empty = (attrs: Attrs, name: string, device = 'desktop') => get_font_value(attrs, name, device) === '';

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Font.php ET_Builder_Module_Helper_Font::get_breakpoint_by_font_value 4.27.6
export function get_breakpoint_by_font_value(attrs: Attrs, name: string, device = 'desktop', default_breakpoint = ''): string {
	// Bail early if current $device value is default or empty.
	if (is_font_default(attrs, name, device) || is_font_empty(attrs, name, device)) return default_breakpoint;
	// Phone - There is no smaller $device than phone, no need to check.
	if (device === 'phone') return default_breakpoint;
	const is_phone_default = is_font_default(attrs, name, 'phone');
	const is_tablet_default = is_font_default(attrs, name, 'tablet');
	// Tablet: return breakpoint for tablet only if phone uses default, otherwise return default.
	if (device === 'tablet') return is_phone_default ? get_breakpoint_by_device('tablet_only') : default_breakpoint;
	// Desktop.
	if (is_tablet_default) return get_breakpoint_by_device('desktop_only');
	if (is_phone_default) return get_breakpoint_by_device('desktop_tablet_only');
	return default_breakpoint;
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Font.php ET_Builder_Module_Helper_Font::get_font_selector 4.27.6
// (not the builder plugin: no limited_main)
export function get_font_selector(option_settings: { css?: Record<string, unknown> }, main_css_element: string): string {
	let main_selector = (option_settings.css?.main ?? main_css_element) as string | string[];
	const font_selector = option_settings.css?.font as string | string[] | undefined;
	if (font_selector && font_selector !== '0' && !(Array.isArray(font_selector) && !font_selector.length)) main_selector = font_selector;
	return Array.isArray(main_selector) ? main_selector.join(', ') : main_selector;
}
