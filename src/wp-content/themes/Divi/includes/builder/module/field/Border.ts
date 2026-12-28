// ← wp-content/themes/Divi/includes/builder/module/field/Border.php: ET_Builder_Module_Field_Border, a module's border radii and
// border styles (width, style, color per edge; per device, hover and sticky) and the et_pb_with_border class. (get_fields() makes
// the fields: those come from the dump, module-fields.json, which gives each border's radii default and styles composite.)
import type { WP } from '../../../../../../../wp-settings';
import { esc_html } from '../../../../../../../html';
import { et_builder_process_range_value } from '../../functions';
import type { ModuleDefinition } from '../../module-fields';
import * as hover_options from '../helpers/HoverOptions';
import * as sticky_options from '../helpers/StickyOptions';
import { get_any_value, is_responsive_enabled } from '../helpers/ResponsiveOptions';

type Props = Record<string, string>;

// self::$_no_border_reset
const NO_BORDER_RESET = ['et_pb_accordion', 'et_pb_accordion_item', 'et_pb_pricing_table', 'et_pb_tabs', 'et_pb_toggle', 'et_pb_social_media_follow'];

// self::$_is_default: the border settings the last get_borders_style() call found at their defaults (a static: it carries over
// to the next module's checks on the page, as in PHP).
const is_default_lists = new WeakMap<WP, string[]>();
const is_default = (wp: WP) => is_default_lists.get(wp) ?? [];

const php_empty = (v: unknown) => v === undefined || v === null || v === '' || v === '0' || v === false;
// et_()->array_get( $advanced_fields, "border{$suffix}.css.important" )
const border_important = (advanced_fields: Record<string, unknown>, key: string): unknown => {
	const border = advanced_fields[key] as { css?: { important?: unknown } } | undefined;
	return border && typeof border === 'object' ? border.css?.important : undefined;
};

// @ports wp-content/themes/Divi/includes/builder/module/field/Border.php ET_Builder_Module_Field_Border::get_radii_style 4.27.6
// (not the builder plugin; the border's radii default from the module's border_radii field, as the rebuilt option template gives it)
export function get_radii_style(definition: ModuleDefinition, atts: Props, suffix = '', overflow: boolean | string = true, is_hover = false, device = 'desktop', is_sticky = false): string {
	const advanced_fields = definition.advanced_fields as Record<string, unknown>;
	let important = '';
	// Backward compatibility. Use `border` settings as default if exists.
	const borders_fields = (advanced_fields.borders ?? { default: advanced_fields.border ?? [] }) as { css?: { important?: unknown } };
	if (borders_fields && typeof borders_fields === 'object' && borders_fields.css?.important !== undefined && borders_fields.css?.important !== null) {
		// 'plugin_only': et_builder_has_limitation( 'force_use_global_important' ), false for the theme (not the limited builder).
		important = borders_fields.css.important === 'plugin_only' ? '' : '!important';
	}
	const is_desktop = device === 'desktop';
	const value_suffix = is_sticky ? '__sticky' : is_hover ? '__hover' : !is_desktop ? `_${device}` : '';
	const settings_default = definition.fields[`border_radii${suffix}`]?.default;
	const radii_value = atts[`border_radii${suffix}${value_suffix}`];
	// Bail early if current device value doesn't exist.
	if (radii_value === undefined || php_empty(radii_value)) return '';
	// Bail early if current device is tablet/phone and responsive is disabled.
	if (!is_desktop && !is_responsive_enabled(atts, `border_radii${suffix}`)) return '';
	// We need the default radius value: desktop's is the default, tablet's is desktop's, phone's is tablet's.
	let default_radii = settings_default === undefined || settings_default === null ? 'on||||' : String(settings_default);
	if (!is_desktop) {
		const radii_previous = atts[`border_radii${suffix}${device === 'phone' ? '_tablet' : ''}`];
		if (radii_previous && radii_previous !== '0') default_radii = radii_previous;
	}
	if (default_radii === radii_value) return '';
	const radii = radii_value.split('|');
	if (radii.length !== 5) return '';
	const r = (v: string) => (php_empty(v) ? '0' : esc_html(v));
	let style = `border-radius: ${r(radii[1])} ${r(radii[2])} ${r(radii[3])} ${r(radii[4])}${important};`;
	if (overflow === true || overflow === 'overflow-x' || overflow === 'overflow-y') {
		// $overflow can be either a boolean or a string: 'overflow-x' / 'overflow-y'.
		style += `${overflow === true ? 'overflow' : overflow}: hidden${important};`;
	}
	return style;
}

// @ports wp-content/themes/Divi/includes/builder/module/field/Border.php ET_Builder_Module_Field_Border::get_borders_style 4.27.6
export function get_borders_style(wp: WP, definition: ModuleDefinition, attrs: Props, suffix = '', is_hover = false, device = 'desktop', is_sticky = false): string {
	const advanced_fields = definition.advanced_fields as Record<string, unknown>;
	const is_desktop = device === 'desktop';
	const device_suffix = !is_desktop ? `_${device}` : '';
	const defaults: string[] = [];
	is_default_lists.set(wp, defaults);
	const important_setting = border_important(advanced_fields, `border${suffix}`);
	// 'plugin_only': et_builder_has_limitation( 'force_use_global_important' ), false for the theme (not the limited builder).
	const important = !php_empty(important_setting) && important_setting !== 'plugin_only' ? '!important' : '';
	// The border's styles: a composite field (the rebuilt option template's border_styles{suffix}).
	if (definition.fields[`border_styles${suffix}`]?.type !== 'composite') return '';
	const styles: Record<string, Record<string, string>> = {};
	// Individual edge tabs get their default values from the all edges tab.
	const value_suffix = is_sticky ? '__sticky' : is_hover ? '__hover' : '';
	for (const edge of ['top', 'right', 'bottom', 'left']) {
		for (const property of ['width', 'style', 'color']) {
			const all_edges_key = `border_${property}_all${suffix}`;
			const all_edges_key_device = `border_${property}_all${suffix}${device_suffix}`;
			const edge_key = `border_${property}_${edge}${suffix}`;
			const edge_key_device = `border_${property}_${edge}${suffix}${device_suffix}`;
			const is_all_edges_responsive = is_responsive_enabled(attrs, all_edges_key);
			const is_edge_responsive = is_responsive_enabled(attrs, edge_key);
			const all_edges_desktop_value = get_any_value(attrs, all_edges_key);
			const edge_desktop_value = get_any_value(attrs, edge_key);
			// Don't output styles for default values unless the default value is actually a custom value from the all edges tab.
			let value: string | false | null = false;
			if (is_hover) value = hover_options.get_value(edge_key, attrs, hover_options.is_enabled(edge_key, attrs) ? edge_desktop_value : null) ?? false;
			else if (is_sticky) value = sticky_options.get_value(edge_key, attrs, sticky_options.is_enabled(edge_key, attrs) ? edge_desktop_value : null) ?? false;
			else if (!is_desktop) value = is_edge_responsive ? get_any_value(attrs, edge_key_device, '', true) : get_any_value(attrs, edge_key);
			else value = edge_desktop_value;
			if (php_empty(value)) {
				// If specific edge value doesn't exist, get from all active device.
				value = false;
				if (is_hover) value = hover_options.get_value(all_edges_key, attrs, hover_options.is_enabled(all_edges_key, attrs) ? all_edges_desktop_value : null) ?? false;
				else if (is_sticky) value = sticky_options.get_value(all_edges_key, attrs, sticky_options.is_enabled(all_edges_key, attrs) ? all_edges_desktop_value : null) ?? false;
				else if (is_desktop || is_all_edges_responsive) value = get_any_value(attrs, all_edges_key_device);
				if (php_empty(value)) {
					defaults.push(`${edge_key}${value_suffix}`, `${all_edges_key}${value_suffix}`);
					continue;
				}
			}
			// Don't output wrongly migrated border-color value.
			if (property === 'color' && value === 'off') continue;
			styles[property] ??= {};
			styles[property][edge] = esc_html(property === 'width' ? et_builder_process_range_value(String(value)) : String(value));
		}
	}
	let style = '';
	for (const [prop, edges] of Object.entries(styles)) {
		const all_values = Object.values(edges);
		const all_edges = all_values.length === 4;
		if (all_edges && new Set(all_values).size === 1) style += `border-${prop}:${all_values[0]}${important};`; // All edges have the same value.
		else if (all_edges && edges.top === edges.bottom && edges.left === edges.right) style += `border-${prop}:${edges.top} ${edges.left}${important};`;
		else if (all_edges) style += `border-${prop}:${edges.top} ${edges.right} ${edges.bottom} ${edges.left}${important};`;
		else for (const [edge, value] of Object.entries(edges)) style += `border-${edge}-${prop}:${value}${important};`;
	}
	return style;
}

// @ports wp-content/themes/Divi/includes/builder/module/field/Border.php ET_Builder_Module_Field_Border::needs_border_reset_class 4.27.6
export function needs_border_reset_class(wp: WP, module_slug: string, attrs: Props): boolean {
	if (NO_BORDER_RESET.includes(module_slug)) return false;
	const defaults = is_default(wp);
	return Object.entries(attrs).some(([attr, value]) => !!value && value !== '0' && !attr.startsWith('border_radii')
		&& attr.startsWith('border_') && attr.split('_').length - 1 > 1 && !defaults.includes(attr));
}

// @ports wp-content/themes/Divi/includes/builder/module/field/Border.php ET_Builder_Module_Field_Border::has_any_border_attrs 4.27.6
export function has_any_border_attrs(wp: WP, attrs: Props): boolean {
	const defaults = is_default(wp);
	return Object.entries(attrs).some(([attr, value]) => !!value && value !== '0'
		&& attr.startsWith('border_') && (attr === 'border_radii' || attr.split('_').length - 1 > 1) && !defaults.includes(attr));
}
