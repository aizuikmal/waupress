// ← wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php: ET_Builder_Module_Helper_ResponsiveOptions,
// a setting's desktop, tablet and phone values (its _tablet, _phone and _last_edited attributes) and the CSS for them.
// (create() and generate_responsive_fields() make the field definitions: those come from the dump, module-fields.json;
// get_video_background() and get_inheritance_background_value() are ported with the background, module/helpers/Background.ts)
import type { WP } from '../../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../../html';
import { get_media_query, set_style } from '../../class-et-builder-element';
import { et_builder_process_range_value } from '../../functions';

export type Device = 'desktop' | 'tablet' | 'phone';
export type DeviceValues = Partial<Record<'desktop' | 'tablet' | 'phone' | 'desktop_only' | 'hover' | 'sticky', string | Record<string, string>>>;
type Attrs = Record<string, string>;

// PHP's empty() for a setting's value.
const empty = (v: unknown) => v === undefined || v === null || v === '' || v === '0' || v === false || (typeof v === 'object' && !Object.keys(v).length);

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get 4.27.6
function get(list: Attrs, key: string, default_value = '', default_on_empty = false): string {
	let value = list[key] ?? default_value;
	// Return default if we need non empty value to be used.
	if (default_on_empty && empty(value)) value = default_value;
	return value;
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_responsive_status 4.27.6
// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_get_responsive_status 4.27.6
export const get_responsive_status = (last_edited: string | undefined) => !empty(last_edited) && last_edited!.split('|')[0] === 'on';
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::is_responsive_enabled 4.27.6
export const is_responsive_enabled = (attrs: Attrs, name: string) => get_responsive_status(get(attrs, `${name}_last_edited`, ''));
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::is_any_responsive_enabled 4.27.6
export const is_any_responsive_enabled = (attrs: Attrs, list: string[]) => list.some(name => is_responsive_enabled(attrs, name));

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_field_base_name 4.27.6
export const get_field_base_name = (name: string) => name.replace(/(.*)(_tablet|_phone)$/s, '$1');
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_field_name 4.27.6
export const get_field_name = (name: string, device = 'desktop') => (!name ? name : (device || 'desktop') !== 'desktop' ? `${name}_${device}` : name);
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_device_name 4.27.6
export const get_device_name = (name: string): Device => { const m = /(tablet|phone)$/.exec(name); return m ? (m[1] as Device) : 'desktop'; };

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_single_value 4.27.6
export function get_single_value(attrs: Attrs, name = '', default_value = '', device = 'desktop'): string {
	device ||= 'desktop';
	if (device !== 'desktop') name = `${get_field_base_name(name)}_${device}`;
	return get(attrs, name, default_value, true);
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_any_value 4.27.6
// (a device's value unless it is the previous device's or the default given)
export function get_any_value(attrs: Attrs, name = '', default_value = '', force_return = false, device = 'desktop'): string {
	device ||= 'desktop';
	if (device !== 'desktop') name = `${get_field_base_name(name)}_${device}`;
	const current_value = get(attrs, name, '');
	const prev_value = get_default_value(attrs, name, default_value);
	if (force_return) return !empty(current_value) ? current_value : prev_value;
	return current_value === prev_value ? '' : current_value;
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_property_value 4.27.6
export function get_property_value(attrs: Attrs, name: string, default_value = '', device = 'desktop', force_return = false): string {
	default_value = esc_attr(default_value);
	device ||= 'desktop';
	if (!Object.keys(attrs).length || name === '') return default_value;
	const is_enabled = device !== 'desktop' ? is_responsive_enabled(attrs, name) : true;
	const suffix = device !== 'desktop' ? `_${device}` : '';
	return esc_attr(is_enabled ? get_any_value(attrs, `${name}${suffix}`, default_value, force_return) : default_value);
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_property_values 4.27.6
export function get_property_values(attrs: Attrs, name: string, default_value = '', force_return = false): Record<Device, string> {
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

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_checked_property_value 4.27.6
export const get_checked_property_value = (attrs: Attrs, name: string, default_value = '', force_return = false): string | Record<Device, string> =>
	(is_responsive_enabled(attrs, name) ? get_property_values(attrs, name, default_value, force_return) : get_property_value(attrs, name, default_value, 'desktop', force_return));

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_composite_property_value 4.27.6
export function get_composite_property_value(attrs: Attrs, composite_name: string, name: string, default_value = '', device = 'desktop', force_return = false): string {
	default_value = esc_attr(default_value);
	device ||= 'desktop';
	if (!Object.keys(attrs).length || composite_name === '' || name === '') return default_value;
	const is_enabled = device !== 'desktop' ? is_responsive_enabled(attrs, composite_name) : true;
	const suffix = device !== 'desktop' ? `_${device}` : '';
	return esc_attr(is_enabled ? get_any_value(attrs, `${name}${suffix}`, default_value, force_return) : default_value);
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_composite_property_values 4.27.6
export function get_composite_property_values(attrs: Attrs, composite_name: string, name: string, default_value = '', force_return = false): Record<Device, string> {
	default_value = esc_attr(default_value);
	const values = { desktop: default_value, tablet: default_value, phone: default_value };
	if (!Object.keys(attrs).length || composite_name === '' || name === '') return values;
	values.desktop = esc_attr(get_any_value(attrs, name, default_value, force_return));
	if (is_responsive_enabled(attrs, composite_name)) {
		values.tablet = esc_attr(get_any_value(attrs, `${name}_tablet`, default_value, force_return));
		values.phone = esc_attr(get_any_value(attrs, `${name}_phone`, default_value, force_return));
	}
	return values;
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_any_responsive_values 4.27.6
export function get_any_responsive_values(attrs: Attrs, list: Record<string, string>, force_return = false, device = 'desktop'): Record<string, string> {
	device ||= 'desktop';
	const values: Record<string, string> = {};
	for (const [field_key, field_value] of Object.entries(list)) {
		if (device !== 'desktop' && !is_responsive_enabled(attrs, field_key)) continue;
		const value = get_any_value(attrs, field_key, field_value, force_return, device);
		if (!force_return && empty(value)) continue;
		values[field_key] = value;
	}
	return values;
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_default_value 4.27.6
export function get_default_value(attrs: Attrs, name = '', default_value = ''): string {
	const base_name = get_field_base_name(name);
	const device = get_device_name(name);
	if (device === 'desktop') return default_value;
	const desktop_value = get(attrs, base_name, default_value, true);
	if (device === 'tablet') return desktop_value;
	return get(attrs, `${base_name}_tablet`, desktop_value, true);
}

const MODES: Device[] = ['desktop', 'tablet', 'phone'];
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::validate_mode 4.27.6
const validate_mode = (mode: string | null | undefined): Device | false => (MODES.includes(String(mode ?? '').toLowerCase() as Device) ? String(mode).toLowerCase() as Device : false);
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_wider_mode 4.27.6
export function get_wider_mode(mode: string): Device | null {
	const key = MODES.indexOf(validate_mode(mode) as Device);
	return key > 0 ? MODES[key - 1] : null; // (false != $key: desktop's 0 and not found both give null)
}
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_narrower_mode 4.27.6
export function get_narrower_mode(mode: string): Device | null {
	const key = MODES.indexOf(validate_mode(mode) as Device);
	return key !== -1 && MODES[key + 1] ? MODES[key + 1] : null;
}
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_field 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::mode_field 4.27.6
export const get_field = (setting: string, mode: string) => { const m = validate_mode(mode); return setting + (m === 'desktop' ? '' : `_${m || ''}`); };
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_last_edited_field 4.27.6
export const get_last_edited_field = (setting: string) => `${setting}_last_edited`;
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::is_enabled 4.27.6
export const is_enabled = (setting: string, props: Attrs) => get_responsive_status(props[get_last_edited_field(get_field_base_name(setting))] ?? '');
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_inheritance_background_value 4.27.6
// (no video backgrounds: those throw)
// A background setting's value in a mode, inherited from the wider modes (phone from tablet from desktop; hover and sticky
// from desktop), unless the mode switched that background tab off.
export function get_inheritance_background_value(attrs: Attrs, base_setting: string, preview_mode: string, background_base = 'background',
	fields: Record<string, { default?: unknown }> = {}, value = ''): string {
	const enable_fields: Record<string, string> = {
		[`${background_base}_color`]: `${background_base}_enable_color`, use_background_color_gradient: 'use_background_color_gradient',
		[`${background_base}_use_color_gradient`]: `${background_base}_use_color_gradient`, [`${background_base}_image`]: `${background_base}_enable_image`,
		[`video_${background_base}_values`]: `video_${background_base}_values`, [`${background_base}_pattern_style`]: `${background_base}_enable_pattern_style`,
		[`${background_base}_mask_style`]: `${background_base}_enable_mask_style`,
	};
	// Empty string is slug for desktop.
	const map_slugs: Record<string, string[]> = { desktop: [''], hover: ['__hover', ''], sticky: ['__sticky', ''], tablet: ['_tablet', ''], phone: ['_phone', '_tablet', ''] };
	// Bail early if setting name is different.
	if (empty(enable_fields[base_setting]) || !map_slugs[preview_mode]) return value;
	if (base_setting === `video_${background_base}_values`) throw new Error("BINA's video backgrounds are not ported yet.");
	let new_value = '';
	for (const slug of map_slugs[preview_mode]) {
		if ([`${background_base}_color`, `${background_base}_image`, `${background_base}_pattern_style`, `${background_base}_mask_style`].includes(base_setting)) {
			// BG Color, BG Image, BG Pattern, BG Mask.
			const base_type = base_setting.replace(`${background_base}_`, '');
			const enable_key = `${background_base}_enable_${base_type}${slug}`;
			const enable_default = !empty(fields[enable_key]?.default) ? String(fields[enable_key].default) : '';
			const enable_value = !empty(attrs[enable_key]) ? attrs[enable_key] : enable_default;
			const setting_value = !empty(attrs[`${background_base}_${base_type}${slug}`]) ? attrs[`${background_base}_${base_type}${slug}`] : '';
			const is_tab_enabled = enable_value !== 'off';
			if (setting_value !== '' && is_tab_enabled) { new_value = setting_value; break; }
			else if (!is_tab_enabled) { new_value = ''; break; }
		} else {
			// BG Gradient.
			new_value = 'off';
			const field_value = base_setting === 'use_background_color_gradient' ? `use_background_color_gradient${slug}` : `${background_base}_use_color_gradient${slug}`;
			const field_start = `${background_base}_color_gradient_start${slug}`, field_end = `${background_base}_color_gradient_end${slug}`;
			const field_stops = `${background_base}_color_gradient_stops${slug}`;
			let use_gradient_value = get_any_value(attrs, field_value, 'off', true);
			let gradient_start_value = get_any_value(attrs, field_start, '', true);
			let gradient_end_value = get_any_value(attrs, field_end, '', true);
			let gradient_stops_value = get_any_value(attrs, field_stops, '', true);
			// Set value from attrs, otherwise, assign value from desktop.
			if (slug === '__hover' || slug === '__sticky') {
				if (!empty(attrs[field_value])) use_gradient_value = attrs[field_value];
				if (!empty(attrs[field_start])) gradient_start_value = attrs[field_start];
				if (!empty(attrs[field_end])) gradient_end_value = attrs[field_end];
				if (!empty(attrs[field_stops])) gradient_stops_value = attrs[field_stops];
			}
			const is_gradient_enabled = use_gradient_value !== 'off';
			if ((gradient_stops_value !== '' || gradient_start_value !== '' || gradient_end_value !== '') && is_gradient_enabled) { new_value = 'on'; break; }
			else if (!is_gradient_enabled) { new_value = 'off'; break; }
		}
	}
	return new_value;
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_value 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_mode_or_default 4.27.6
export function get_value(setting: string, props: Attrs, mode: string | null = null, default_value: string | null = ''): string | null {
	const m = validate_mode(mode) || 'desktop';
	if (m !== 'desktop' && !is_enabled(setting, props)) return default_value;
	return props[get_field(setting, m)] ?? default_value; // et_builder_module_prop()
}
export const get_desktop_value = (setting: string, props: Attrs, default_value: string | null = null) => get_value(setting, props, 'desktop', default_value);
export const get_tablet_value = (setting: string, props: Attrs, default_value: string | null = null) => get_value(setting, props, 'tablet', default_value);
export const get_phone_value = (setting: string, props: Attrs, default_value: string | null = null) => get_value(setting, props, 'phone', default_value);
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_last_edited 4.27.6
export function get_last_edited(setting: string, props: Attrs): Device {
	const mode = (props[get_last_edited_field(setting)] ?? '').split('|')[1];
	return validate_mode(mode) ? (mode as Device) : 'desktop';
}
// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_breakpoint_by_device 4.27.6
export function get_breakpoint_by_device(device = 'desktop'): string {
	return ({ desktop_only: 'min_width_981', tablet: 'max_width_980', tablet_only: '768_980', desktop_tablet_only: 'min_width_768', phone: 'max_width_767' } as Record<string, string>)[device] ?? 'general';
}

// The media query of a device's styles (desktop_only, tablet, phone; none for desktop).
const device_media_query = (device: string) => (device === 'desktop_only' ? get_media_query('min_width_981')
	: device !== 'desktop' ? get_media_query(device === 'tablet' ? 'max_width_980' : 'max_width_767') : false);

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::generate_responsive_css 4.27.6
export function generate_responsive_css(wp: WP, values_array: DeviceValues, css_selector: string | Partial<Record<string, string>>, css_property: string | string[],
	function_name: string, additional_css = '', type = 'range', priority: number | string = '') {
	for (const [device, current_value] of Object.entries(values_array)) {
		if (empty(current_value)) continue;
		// There are some cases where selector is an object contains specific selector for each devices.
		const selector = typeof css_selector === 'object' ? (css_selector[device] || '') : css_selector;
		if (empty(selector)) continue;
		const end = additional_css !== '' ? additional_css : ';';
		let declaration = '';
		if (typeof current_value === 'object') {
			for (const [property, value] of Object.entries(current_value)) {
				if (empty(property) || value === '') continue;
				declaration += `${property}: ${esc_html(type === 'range' ? et_builder_process_range_value(value, property) : value)}${end}`;
			}
		} else if (Array.isArray(css_property)) {
			let valid_value = current_value as string;
			for (const property of css_property) {
				if (empty(property)) continue;
				if (type === 'range') valid_value = et_builder_process_range_value(current_value as string, property);
				declaration += `${property}: ${esc_html(valid_value)}${end}`;
			}
		} else if (!empty(css_property)) {
			declaration = `${css_property}: ${esc_html(type === 'range' ? et_builder_process_range_value(current_value as string, css_property) : current_value as string)}${end}`;
		}
		if (declaration === '') continue;
		const media_query = device_media_query(device);
		set_style(wp, function_name, { selector: selector as string, declaration, ...(media_query ? { media_query } : {}), ...(priority !== '' ? { priority } : {}) });
	}
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::declare_responsive_css 4.27.6
export function declare_responsive_css(wp: WP, values_array: DeviceValues, css_selector: string, function_name: string, priority: number | string = '') {
	for (const [device, declaration] of Object.entries(values_array)) {
		if (empty(declaration)) continue;
		const media_query = device_media_query(device);
		set_style(wp, function_name, { selector: css_selector, declaration: declaration as string, ...(media_query ? { media_query } : {}), ...(priority !== '' ? { priority } : {}) });
	}
}
