// ← wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php: ET_Builder_Module_Helper_ResponsiveOptions,
// a setting's desktop, tablet and phone values (its _tablet, _phone and _last_edited attributes) and the CSS for them.
// (create() and generate_responsive_fields() make the field definitions: those come from the dump, module-fields.json;
// get_video_background() is the Visual Builder's computed video field: its video per mode from ET_Builder_Element's)
import type { WP } from '../../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../../html';
import { get_media_query, get_video_background as element_video_background, set_style } from '../../class-et-builder-element';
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
// (the video values, an array in PHP, are get_inheritance_background_video_value()'s, below)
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
	if (base_setting === `video_${background_base}_values`) throw new Error("BINA's video background values go through get_inheritance_background_video_value().");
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

// The video markup per mode a module collected (its "video_{$background_base}_values" attribute): get_video_background()'s, false
// when a mode has no video.
export type VideoValues = Partial<Record<'desktop' | 'hover' | 'tablet' | 'phone', string | false>>;
export type VideoStatus = { display: string; video: string };
// ET_Builder_Module_Helper_ResponsiveOptions::get_inheritance_background_value( $attrs, "video_{$background_base}_values", … ): the BG
// Video branch, which returns whether a mode shows its own video ('self'), the wider mode's ('inherit') or none ('hide'), and
// its markup. (`videos` is the attribute's array; the enable fields' default is their field definition in PHP, never 'off')
export function get_inheritance_background_video_value(attrs: Attrs, videos: VideoValues, preview_mode: string, background_base = 'background'): VideoStatus | '' {
	// Empty string is slug for desktop.
	const map_slugs: Record<string, string[]> = { desktop: [''], hover: ['__hover', ''], sticky: ['__sticky', ''], tablet: ['_tablet', ''], phone: ['_phone', '_tablet', ''] };
	// Bail early if setting name is different.
	if (!map_slugs[preview_mode]) return '';
	let new_value: VideoStatus | '' = '';
	type Origin = { mode?: string; video_value?: string; video_background?: string | false; display?: string };
	let origin_mp4_enabled = '', origin_webm_enabled = '';
	let origin_mp4_data: Origin = {}, origin_webm_data: Origin = {};
	for (const slug of map_slugs[preview_mode]) {
		const base_slug = slug.replace(/[_]+/g, '');
		const current_mode = base_slug !== '' ? base_slug : 'desktop';
		// Video markup.
		const video_background = videos[current_mode as keyof VideoValues] ?? '';
		// MP4.
		const enable_mp4_value = get_any_value(attrs, `${background_base}_enable_video_mp4${slug}`, '', true);
		const is_mp4_enabled = enable_mp4_value !== 'off';
		let video_mp4_value = get_any_value(attrs, `${background_base}_video_mp4`);
		if (current_mode === 'hover') {
			const video_mp4_hover_value = attrs[`${background_base}_video_mp4__hover`] ?? '';
			video_mp4_value = video_mp4_hover_value !== '' ? video_mp4_hover_value : video_mp4_value;
		} else {
			video_mp4_value = get_any_value(attrs, `${background_base}_video_mp4${slug}`, '', true);
		}
		// Check MP4 enabled and data status.
		if (origin_mp4_enabled === '') {
			if (video_mp4_value !== '' && is_mp4_enabled) {
				origin_mp4_enabled = 'enabled';
				origin_mp4_data = { mode: current_mode, video_value: video_mp4_value, video_background, display: !empty(video_background) ? 'self' : 'inherit' };
			} else if (!is_mp4_enabled) {
				origin_mp4_enabled = 'disabled';
				origin_mp4_data = {};
			}
		} else if (origin_mp4_enabled === 'enabled') {
			if ('video_background' in origin_mp4_data && empty(origin_mp4_data.video_background)) origin_mp4_data.video_background = video_background;
		}
		// Webm.
		const enable_webm_value = get_any_value(attrs, `${background_base}_enable_video_webm${slug}`, '', true);
		const is_webm_enabled = enable_webm_value !== 'off';
		let video_webm_value = get_any_value(attrs, `${background_base}_video_webm`);
		if (current_mode === 'hover') {
			const video_webm_hover_value = attrs[`${background_base}_video_webm__hover`] ?? '';
			video_webm_value = video_webm_hover_value !== '' ? video_webm_hover_value : enable_webm_value; // (sic: the enable value)
		} else {
			video_webm_value = get_any_value(attrs, `${background_base}_video_webm${slug}`, '', true);
		}
		// Check Webm enabled and data status.
		if (origin_webm_enabled === '') {
			if (video_webm_value !== '' && is_webm_enabled) {
				origin_webm_enabled = 'enabled';
				origin_webm_data = { mode: current_mode, video_value: video_webm_value, video_background, display: !empty(video_background) ? 'self' : 'inherit' };
			} else if (!is_webm_enabled) {
				origin_webm_enabled = 'disabled';
				origin_webm_data = {};
			}
		} else if (origin_webm_enabled === 'enabled') {
			if ('video_background' in origin_webm_data && empty(origin_webm_data.video_background)) origin_webm_data.video_background = video_background;
		}
		// Continue if current mode is not desktop.
		if (slug !== '') continue;
		// Decide to display the video or not.
		if (origin_mp4_enabled === 'disabled' && origin_webm_enabled === 'disabled') {
			new_value = { display: 'hide', video: '' };
		} else {
			// MP4 display and video status.
			const mp4_enabled_display = origin_mp4_data.display ?? '';
			const mp4_video_background = preview_mode === (origin_mp4_data.mode ?? '') ? origin_mp4_data.video_background || '' : '';
			// Webm display and video status.
			const webm_enabled_display = origin_webm_data.display ?? '';
			const webm_video_background = preview_mode === (origin_webm_data.mode ?? '') ? origin_webm_data.video_background || '' : '';
			// Set display current video or not.
			let new_video_display = 'hide';
			if (mp4_enabled_display !== '') new_video_display = mp4_enabled_display;
			else if (webm_enabled_display !== '') new_video_display = webm_enabled_display;
			// Set video markup.
			let new_video_background = '';
			if (mp4_video_background !== '') new_video_background = mp4_video_background;
			else if (webm_video_background !== '') new_video_background = webm_video_background;
			new_value = { display: new_video_display, video: new_video_background };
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

// @ports wp-content/themes/Divi/includes/builder/module/helpers/ResponsiveOptions.php ET_Builder_Module_Helper_ResponsiveOptions::get_video_background 4.27.6
// The computed __video_background field (et_pb_process_computed_property): the background video's markup per mode, from the
// module's video settings (`args`, its depends_on values); the conditional tags and current page are not read.
// (none: PHP's empty array, [] as JSON)
export async function get_video_background(wp: WP, args: Record<string, unknown> = {}): Promise<Record<string, string> | []> {
	const computed = args.computed_variables as { base_name?: string } | undefined;
	const base_name = computed && typeof computed === 'object' && computed.base_name !== undefined ? computed.base_name : 'background';
	const attr_prefix = `${base_name}_`;
	// Build custom args, per mode.
	const mode_args = (suffix: string, device?: string) => {
		const out: Record<string, unknown> = {};
		for (const name of ['video_mp4', 'video_webm', 'video_width', 'video_height']) out[`${attr_prefix}${name}${suffix}`] = args[`${attr_prefix}${name}${suffix}`] ?? '';
		out.computed_variables = device ? { base_name, device } : { base_name };
		return out;
	};
	const video_backgrounds: Record<string, string> = {};
	// Get video background markup.
	for (const [mode, suffix, device] of [['desktop', '', undefined], ['hover', '__hover', '_hover'], ['tablet', '_tablet', 'tablet'], ['phone', '_phone', 'phone']] as const) {
		const video = await element_video_background(wp, mode_args(suffix, device));
		if (video && video !== '0') video_backgrounds[mode] = video;
	}
	return Object.keys(video_backgrounds).length ? video_backgrounds : [];
}
