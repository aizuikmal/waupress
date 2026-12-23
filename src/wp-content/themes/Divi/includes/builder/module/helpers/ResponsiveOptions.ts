// ← wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php: ET_Builder_Module_Helper_ResponsiveOptions,
// a setting's desktop, tablet and phone values and the CSS for them. Ported for settings without responsive values (the
// _tablet, _phone and _last_edited attributes are not ported yet): the desktop value only.
import type { WP } from '../../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../../html';
import { get_media_query, set_style } from '../../class-et-builder-element';
import { et_builder_process_range_value } from '../../functions';

export type DeviceValues = Partial<Record<'desktop' | 'tablet' | 'phone' | 'desktop_only', string | Record<string, string>>>;

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_any_value 4.27.6
// (desktop: the value unless it is the default given)
export function get_any_value(attrs: Record<string, string>, name: string, default_value = '', force_return = false): string {
	const current_value = attrs[name] ?? '';
	if (force_return) return current_value !== '' && current_value !== '0' ? current_value : default_value;
	return current_value === default_value ? '' : current_value;
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_property_values 4.27.6
// (responsive values are not ported: tablet and phone keep the default)
export function get_property_values(attrs: Record<string, string>, name: string, default_value = '', force_return = false): Record<'desktop' | 'tablet' | 'phone', string> {
	default_value = esc_attr(default_value);
	const values = { desktop: default_value, tablet: default_value, phone: default_value };
	if (!Object.keys(attrs).length || name === '') return values;
	values.desktop = esc_html(get_any_value(attrs, name, default_value, force_return));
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
