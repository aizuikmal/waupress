// Each builder module's settings as the front end reads them, as `npm run upstream bina-fields` dumps them (tools/upstream.ts)
// into module-fields.json:
// - `fields`: every field after ET_Builder_Element::_add_additional_fields() and the option templates' expansion (the advanced
//   fields: fonts, background, borders, box shadow, …), with its type, default, default_on_front, option keys, mobile_options /
//   hover / sticky, units and range settings; a composite field's controls listed as fields too (`composite_of`). The `_tablet`,
//   `_phone`, `_last_edited` and `__hover` copies (type skip) are not listed: they follow their field.
// - `default_props`: get_default_props(), what _render starts the props from.
// - `advanced_fields` (each group's css selectors, defaults and toggles, as the module class processed them) and
//   `custom_css_fields`: what process_additional_options() and process_custom_css_fields() walk.
import dumped from './module-fields.json' with { type: 'json' };
import type { WP } from '../../../../../wp-settings';
import { et_get_option, strval } from '../../epanel/custom_functions';

export type ModuleField = {
	type: string; default?: unknown; default_on_front?: unknown; default_tablet?: unknown; default_phone?: unknown; default_sticky?: unknown; options?: string[]; mobile_options?: boolean; responsive?: boolean;
	hover?: string | boolean; sticky?: boolean; allowed_units?: string[]; default_unit?: string; range_settings?: Record<string, string>;
	option_category?: string; toggle_slug?: string; tab_slug?: string; sub_toggle?: string; composite_type?: string;
	composite_of?: string; // a composite field's control (its own attribute): the composite field's name
	context?: string; validate_unit?: boolean; fixed_unit?: string;
};
export type ModuleDefinition = {
	slug: string; type: string; main_css_element: string; global_settings_slug: string | null; fields: Record<string, ModuleField>;
	wrapper_settings: { order_class_wrapper?: boolean } & Record<string, unknown>; // the module's own wrapper settings (not the defaults merged in)
	featured_image_background: boolean;
	advanced_fields: Record<string, unknown>; custom_css_fields: Record<string, unknown>;
	default_props: Record<string, unknown>; // get_default_props() (a conditional default as [depend field, { value: default }])
};

const { modules, global_settings } = dumped as unknown as { modules: Record<string, ModuleDefinition>; global_settings: Record<string, string | null> };

// The module's definition (the shortcode's own; et_pb_column_inner is a column, et_pb_row_inner a row as Divi registers it).
export function module_definition(slug: string): ModuleDefinition | undefined {
	return modules[slug] ?? (slug === 'et_pb_column_inner' ? modules.et_pb_column : undefined);
}

// A setting's variants: its tablet and phone values and their toggle, its hover value and toggle, its sticky value and toggle.
const VARIANT = /^(.+?)(_tablet|_phone|_last_edited|__hover_enabled|__hover|__sticky_enabled|__sticky)$/;
export function field_base_name(name: string): { base: string; variant: string } {
	const m = VARIANT.exec(name);
	return m ? { base: m[1], variant: m[2] } : { base: name, variant: '' };
}

// @ports wp-content/themes/Divi/includes/builder/class-et-global-settings.php ET_Global_Settings::get_value 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-global-settings.php ET_Global_Settings::set_values 4.27.6
// (each setting's default from the dump; a setting that is not a module's (no "<module>-" prefix) takes its Theme Customizer value
// when it has one, as 'actual'; no unmigrated custom defaults)
export async function et_global_settings_get_value(wp: WP, name: string, get_value: 'actual' | 'default' = 'actual'): Promise<string | false> {
	if (!(name in global_settings)) return false;
	if (get_value === 'actual' && !name.split('-')[1]) {
		const actual = strval(await et_get_option(wp, name, '', true)); // ((string) cast)
		if (actual !== '') return actual;
	}
	const v = global_settings[name];
	return v === null || v === undefined ? false : v;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_global_setting_name 4.27.6
export const get_global_setting_name = (definition: ModuleDefinition, option_slug: string) => `${definition.global_settings_slug ?? definition.slug}-${option_slug}`;

// ET_Global_Settings::get_value( $name, 'default' ): a setting's default ('' when there is none: false prints as '').
export const global_setting_default = (name: string): string => { const v = global_settings[name]; return v === null || v === undefined ? '' : String(v); };
