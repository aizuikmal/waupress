// ← wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php: ET_Builder_Module_Helper_ResponsiveOptions,
// a setting's desktop, tablet and phone values (its _tablet, _phone and _last_edited attributes) and the CSS for them.
import type { WP } from '../../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../../html';
import { get_media_query, set_style } from '../../class-et-builder-element';
import { et_builder_process_range_value } from '../../functions';

export type DeviceValues = Partial<Record<'desktop' | 'tablet' | 'phone' | 'desktop_only', string | Record<string, string>>>;

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get 4.27.6
const get = (attrs: Record<string, string>, name: string, default_value = '', force_return = false) => {
	const value = attrs[name] ?? default_value;
	return force_return ? (value !== '' ? value : default_value) : value;
};
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_field_base_name 4.27.6
export const get_field_base_name = (name: string) => name.replace(/(.*)(_tablet|_phone)$/, '$1');
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_device_name 4.27.6
const get_device_name = (name: string) => { const m = /(tablet|phone)$/.exec(name); return m ? m[1] : 'desktop'; };
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_responsive_status 4.27.6
export const get_responsive_status = (last_edited: string | undefined) => !!last_edited && last_edited.split('|')[0] === 'on';
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::is_responsive_enabled 4.27.6
export const is_responsive_enabled = (attrs: Record<string, string>, name: string) => get_responsive_status(attrs[`${name}_last_edited`]);

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_default_value 4.27.6
function get_default_value(attrs: Record<string, string>, name: string, default_value = ''): string {
	const base_name = get_field_base_name(name);
	const device = get_device_name(name);
	if (device === 'desktop') return default_value;
	const desktop_value = get(attrs, base_name, default_value, true);
	if (device === 'tablet') return desktop_value;
	return get(attrs, `${base_name}_tablet`, desktop_value, true);
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_any_value 4.27.6
// (a device's value unless it is the previous device's or the default given)
export function get_any_value(attrs: Record<string, string>, name: string, default_value = '', force_return = false, device = 'desktop'): string {
	if (device !== 'desktop') name = `${get_field_base_name(name)}_${device}`;
	const current_value = get(attrs, name, '');
	const prev_value = get_default_value(attrs, name, default_value);
	if (force_return) return current_value !== '' && current_value !== '0' ? current_value : prev_value;
	return current_value === prev_value ? '' : current_value;
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_property_values 4.27.6
export function get_property_values(attrs: Record<string, string>, name: string, default_value = '', force_return = false): Record<'desktop' | 'tablet' | 'phone', string> {
	default_value = esc_attr(default_value);
	const values = { desktop: default_value, tablet: default_value, phone: default_value };
	if (!Object.keys(attrs).length || name === '') return values;
	values.desktop = esc_html(get_any_value(attrs, name, default_value, force_return));
	if (is_responsive_enabled(attrs, name)) {
		values.tablet = esc_html(get_any_value(attrs, `${name}_tablet`, default_value, force_return));
		values.phone = esc_html(get_any_value(attrs, `${name}_phone`, default_value, force_return));
	}
	return values;
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::generate_responsive_css 4.27.6
// (range values processed by et_builder_process_range_value)
export function generate_responsive_css(wp: WP, values_array: DeviceValues, css_selector: string | Partial<Record<string, string>>, css_property: string | string[],
	function_name: string, additional_css = '', type = 'range', priority: number | string = '') {
	for (const [device, current_value] of Object.entries(values_array)) {
		if (!current_value || current_value === '0' || (typeof current_value === 'object' && !Object.keys(current_value).length)) continue; // empty()
		// There are some cases where selector is an object contains specific selector for each devices.
		const selector = typeof css_selector === 'object' ? (css_selector[device] ?? '') : css_selector;
		if (!selector) continue;
		const end = additional_css !== '' ? additional_css : ';';
		const valid = (value: string, property: string) => esc_html(type === 'range' ? et_builder_process_range_value(value, property) : value);
		let declaration = '';
		if (typeof current_value === 'object') {
			for (const [property, value] of Object.entries(current_value)) {
				if (!property || property === '0' || value === '') continue;
				declaration += `${property}: ${valid(value, property)}${end}`;
			}
		} else if (Array.isArray(css_property)) {
			for (const property of css_property) if (property) declaration += `${property}: ${valid(current_value, property)}${end}`;
		} else if (css_property) {
			declaration = `${css_property}: ${valid(current_value, css_property)}${end}`;
		}
		if (declaration === '') continue;
		const media_query = device === 'desktop_only' ? get_media_query('min_width_981') : device !== 'desktop' ? get_media_query(device === 'tablet' ? 'max_width_980' : 'max_width_767') : undefined;
		set_style(wp, function_name, { selector, declaration, ...(media_query ? { media_query } : {}), ...(priority !== '' ? { priority } : {}) });
	}
}
