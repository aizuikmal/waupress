// ← wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php: ET_Builder_Global_Presets_Settings. Here its
// one-time migrations, which write et_divi: the presets' storage (when the class loads, at init PHP_INT_MIN), the Module
// Customizer's settings (ET_Global_Settings::init, wp_loaded / wp 9) and the old Custom Defaults (et_builder_ready 100).
import type { WP } from '../../../../../../../wp-settings';
import { json_decode, PHP_CLASS, php_class, php_of, PhpObject, type Php, type PhpValue } from '../../../../../../../php';
import { php_json } from '../../../../core/functions';
import { et_builder_get_all_global_colors } from '../../core';
import { et_get_option, et_get_product_setting, et_update_option, et_update_product_setting, php_empty } from '../../../../epanel/custom_functions';
import { et_module_customizer_migrate } from '../../../module-customizer/migrations';

const CUSTOM_DEFAULTS_OPTION = 'builder_custom_defaults';
const CUSTOM_DEFAULTS_UNMIGRATED_OPTION = 'builder_custom_defaults_unmigrated';
const CUSTOMIZER_SETTINGS_MIGRATED_FLAG = 'customizer_settings_migrated_flag';
const PRESETS_STORAGE_MIGRATED_FLAG = 'presets_storage_migrated_flag';
const GLOBAL_PRESETS_OPTION_LEGACY = 'builder_global_presets';
export const GLOBAL_PRESETS_OPTION = 'builder_global_presets_ng';
const CUSTOM_DEFAULTS_MIGRATED_FLAG = 'custom_defaults_migrated_flag';

// (object) array( … ): a stdClass with these properties.
export function std_class(props: Record<string, PhpValue> = {}): Record<string, PhpValue> {
	const o = { ...props };
	Object.defineProperty(o, PHP_CLASS, { value: 'stdClass', enumerable: false });
	return o;
}
// PHP's empty() and truthiness, where an object is never empty (php_empty() takes {} as an empty array).
export const php_empty_value = (v: PhpValue) => (php_class(v) !== undefined ? false : php_empty(v));

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::is_customizer_migrated 4.27.6
const is_customizer_migrated = async (wp: WP) => !php_empty_value(await et_get_option(wp, CUSTOMIZER_SETTINGS_MIGRATED_FLAG, false));
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::are_custom_defaults_migrated 4.27.6
export const are_custom_defaults_migrated = async (wp: WP) => !php_empty_value(await et_get_option(wp, CUSTOM_DEFAULTS_MIGRATED_FLAG, false));
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::is_presets_storage_migrated 4.27.6
const is_presets_storage_migrated = async (wp: WP) => !php_empty_value(await et_get_option(wp, PRESETS_STORAGE_MIGRATED_FLAG, false));

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::_migrate_presets_storage 4.27.6
// (the constructor's first step, when Settings.php loads: ET_Builder_Global_Presets_Settings::instance(). Moving legacy presets
// into their own row is not ported yet: it throws)
export async function migrate_presets_storage(wp: WP) {
	if (await is_presets_storage_migrated(wp)) return;
	const legacy = await et_get_option(wp, GLOBAL_PRESETS_OPTION_LEGACY, [], true);
	const ng = await et_get_product_setting(wp, GLOBAL_PRESETS_OPTION, [], true);
	// Nothing to migrate or presets already exist in new storage.
	if (php_empty_value(legacy) || !php_empty_value(ng)) {
		await et_update_option(wp, PRESETS_STORAGE_MIGRATED_FLAG, true);
		return;
	}
	throw new Error("Divi's migration of legacy presets (et_divi's builder_global_presets) is not ported yet.");
}

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::migrate_customizer_settings 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-global-settings.php ET_Global_Settings::init 4.27.6 (only its call of the
// migration: the defaults it builds are read by the modules from their own ports)
export async function et_builder_init_global_settings(wp: WP) {
	if (await is_customizer_migrated(wp)) return;
	const [custom_defaults, custom_defaults_unmigrated] = await et_module_customizer_migrate(wp);
	await et_update_option(wp, CUSTOM_DEFAULTS_OPTION, std_class(custom_defaults));
	await et_update_option(wp, CUSTOMIZER_SETTINGS_MIGRATED_FLAG, true);
	await et_update_option(wp, CUSTOM_DEFAULTS_UNMIGRATED_OPTION, php_empty(custom_defaults_unmigrated) ? false : std_class(custom_defaults_unmigrated));
}

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::migrate_custom_defaults 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::migrate_custom_defaults_to_global_presets 4.27.6
// (not the builder plugin; Custom Defaults with settings in them (each module's _initial preset, named after the module) are not
// ported yet: it throws)
export async function migrate_custom_defaults(wp: WP) {
	if (await are_custom_defaults_migrated(wp)) return;
	const custom_defaults = await et_get_option(wp, CUSTOM_DEFAULTS_OPTION, false);
	if (custom_defaults && typeof custom_defaults === 'object' && Object.keys(custom_defaults).length) {
		throw new Error("Divi's migration of Custom Defaults into Global Presets is not ported yet.");
	}
	await et_update_product_setting(wp, GLOBAL_PRESETS_OPTION, std_class());
	await et_update_option(wp, CUSTOM_DEFAULTS_MIGRATED_FLAG, true);
}

// ---- The presets: ET_Builder_Global_Presets_Settings::instance()'s ----
// As PHP holds them (Php values: objects are PhpObjects), once per request: what import_global_presets() changes in place is what
// the rest of the request reads, as with PHP's object handles.

export const GLOBAL_PRESETS_OPTION_TEMP = 'builder_global_presets_temp';
export const MODULE_PRESET_ATTRIBUTE = '_module_preset';
export const MODULE_INITIAL_PRESET_ID = '_initial';
const presets_settings = new WeakMap<WP, PhpObject>();

// isset( $object->name ): the property of a PHP object (an array's "property" is not set).
export const prop = (v: Php | undefined, name: string): Php | undefined => (v instanceof PhpObject ? v.get(name) ?? undefined : undefined);

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::instance 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::__construct 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::get_global_presets 4.27.6
export async function get_global_presets(wp: WP): Promise<PhpObject> {
	let settings = presets_settings.get(wp);
	if (!settings) {
		await migrate_presets_storage(wp);
		// Get option from product setting (last attr in args list).
		const global_presets = php_of(await et_get_product_setting(wp, GLOBAL_PRESETS_OPTION, std_class(), true));
		settings = await _normalize_global_presets(wp, global_presets);
		presets_settings.set(wp, settings);
	}
	return settings;
}

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::get_temp_presets 4.27.6
export const get_temp_presets = async (wp: WP): Promise<Php> => php_of(await et_get_option(wp, GLOBAL_PRESETS_OPTION_TEMP, [], true));

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::is_module_preset_exist 4.27.6
const is_module_preset_exist = async (wp: WP, module_slug: string, preset_id: string) =>
	prop(prop(prop(await get_global_presets(wp), module_slug), 'presets'), preset_id) != null;

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::get_module_default_preset_id 4.27.6
export async function get_module_default_preset_id(wp: WP, module_slug: string): Promise<Php> {
	return prop(prop(await get_global_presets(wp), module_slug), 'default') ?? MODULE_INITIAL_PRESET_ID;
}

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::get_module_preset_id 4.27.6
// The module's preset, or the default one when it has none or its preset is gone.
export async function get_module_preset_id(wp: WP, module_slug: string, module_attrs: Record<string, unknown>): Promise<Php> {
	const preset_id = module_attrs[MODULE_PRESET_ATTRIBUTE];
	if (!preset_id || preset_id === '0' || typeof preset_id !== 'string' || !(await is_module_preset_exist(wp, module_slug, preset_id))) return get_module_default_preset_id(wp, module_slug);
	return preset_id;
}

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::get_module_preset 4.27.6
// The preset, or an empty object.
export async function get_module_preset(wp: WP, module_slug: string, preset_id: Php): Promise<PhpObject> {
	const preset = typeof preset_id === 'string' || typeof preset_id === 'number' ? prop(prop(prop(await get_global_presets(wp), module_slug), 'presets'), String(preset_id)) : undefined;
	if (preset == null) return new PhpObject();
	if (preset instanceof PhpObject) return preset;
	throw new Error("BINA's (object) cast of a preset that is not an object is not ported yet.");
}

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::generate_module_initial_presets_structure 4.27.6
// (the modules' names are not dumped yet: it throws)
export function generate_module_initial_presets_structure(module_slug: string): PhpObject {
	throw new Error(`BINA's first preset of a module with none yet (${module_slug}: "<module name> Preset 1") is not ported yet.`);
}

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::_filter_global_presets_setting_value 4.27.6
const _filter_global_presets_setting_value = (value: Php) => !(Array.isArray(value) || value instanceof Map);

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::_normalize_global_presets 4.27.6
// (a preset without settings: PHP's fatal error, here thrown)
async function _normalize_global_presets(wp: WP, presets: Php): Promise<PhpObject> {
	const result = new PhpObject();
	const temp_preset = await get_temp_presets(wp);
	const entries = presets instanceof Map ? [...presets] : Array.isArray(presets) ? presets.map((v, i) => [String(i), v] as const) : [];
	for (const [module, preset_structure] of entries) {
		if (prop(preset_structure, 'presets') == null) continue;
		const module_result = new PhpObject();
		const module_presets = new PhpObject();
		module_result.set('presets', module_presets);
		result.set(module, module_result);
		const structure_presets = prop(preset_structure, 'presets');
		for (const [preset_id, preset] of structure_presets instanceof Map ? structure_presets : []) {
			const normalized = new PhpObject();
			module_presets.set(preset_id, normalized);
			normalized.set('name', prop(preset, 'name') ?? null);
			normalized.set('created', prop(preset, 'created') ?? null);
			normalized.set('updated', prop(preset, 'updated') ?? null);
			normalized.set('version', prop(preset, 'version') ?? null);
			const temp_module = temp_preset instanceof Map ? temp_preset.get(module) : undefined;
			const temp_presets = temp_module instanceof Map && !(temp_module instanceof PhpObject) ? temp_module.get('presets') : undefined;
			normalized.set('is_temp', temp_presets instanceof Map && !(temp_presets instanceof PhpObject) && temp_presets.get(preset_id) != null);

			const raw_settings = prop(preset, 'settings');
			if (raw_settings == null) throw new Error(`BINA's preset ${module} ${preset_id} without settings (PHP's fatal error in _normalize_global_presets) is not ported.`);
			const settings = new PhpObject();
			normalized.set('settings', settings);
			const settings_filtered = new Map((raw_settings instanceof Map ? [...raw_settings] : Array.isArray(raw_settings) ? raw_settings.map((v, i) => [String(i), v] as const) : [['scalar', raw_settings] as const])
				.filter(([, v]) => _filter_global_presets_setting_value(v)));
			// Since we still support PHP 5.2 we can't use `array_filter` with array keys, so use this to skip any empty key that's found.
			if (settings_filtered.has('')) continue;
			for (const [setting_name, value] of settings_filtered) settings.set(setting_name, value);

			// Look for settings in this module that use global colors.
			const gc = settings_filtered.get('global_colors_info');
			if (gc == null) continue;
			let module_global_colors_info = json_decode(String(gc), true);

			// Presets: Global Color injection. Find GCID references and replace them with their CSS color values.
			// Gather system-wide Global Colors info (including CSS color values and 'active' status).
			const all_global_colors_info = await et_builder_get_all_global_colors(wp, true);
			const fixed_global_colors_info = new Map<string, Php>();
			if (php_empty_php(module_global_colors_info)) module_global_colors_info = new Map();
			for (const [gcid, settings_that_use_this_gcid_raw] of module_global_colors_info instanceof Map ? module_global_colors_info : Array.isArray(module_global_colors_info) ? module_global_colors_info.map((v, i) => [String(i), v] as const) : []) {
				if (php_empty_php(settings_that_use_this_gcid_raw)) continue;
				// Fix possible issue with duplicated gc in global_colors_info field.
				const raw_list = Array.isArray(settings_that_use_this_gcid_raw) ? settings_that_use_this_gcid_raw : settings_that_use_this_gcid_raw instanceof Map ? [...settings_that_use_this_gcid_raw.values()] : null;
				if (!raw_list) throw new Error("BINA's array_unique() of a preset's global color settings that are not a list is not ported.");
				const settings_that_use_this_gcid = raw_list.filter((v, i) => raw_list.findIndex(x => String(x) === String(v)) === i);
				fixed_global_colors_info.set(gcid, settings_that_use_this_gcid);
				// Get the CSS color value assiciated with this GCID.
				const info = all_global_colors_info ? all_global_colors_info[gcid] : undefined;
				if (!info || php_empty(info.color) || info.active !== 'yes') continue; // We can't inject the CSS color value if we don't have record of it.
				const gcid_color_value = String(info.color);
				// For matching settings, replace CSS color values with their GCIDs.
				for (const uses_this_gcid of settings_that_use_this_gcid) {
					const settings_match = settings_filtered.get(String(uses_this_gcid));
					if (settings_match == null) continue;
					// Replace CSS color value with GCID wherever it's found within the settings string.
					// If string contains multiple values use strp_replace, otherwise just replace the value.
					const match = String(settings_match);
					const injected_gcid = !match.includes('|') ? gcid : match.replaceAll(gcid_color_value, gcid);
					// Pass the GCID-injected string back to the preset setting.
					settings.set(String(uses_this_gcid), injected_gcid);
				}
			}
			// Insert fixed global_colors_info into preset settings.
			if (fixed_global_colors_info.size) settings.set('global_colors_info', php_json(fixed_global_colors_info));
		}
		module_result.set('default', prop(preset_structure, 'default') ?? null);
	}
	return result;
}

// PHP's empty() of a Php value (an object is never empty).
export const php_empty_php = (v: Php | undefined) => v === undefined || v === null || v === false || v === '' || v === '0' || v === 0
	|| (Array.isArray(v) && !v.length) || (v instanceof Map && !(v instanceof PhpObject) && !v.size);

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::maybe_set_global_colors 4.27.6
// (on a preset's settings, an array: the global color ids its info names replaced by their colors)
export async function maybe_set_global_colors(wp: WP, attrs: Map<string, Php>): Promise<Map<string, Php>> {
	if (php_empty_php(attrs.get('global_colors_info'))) return attrs;
	const gc_info = json_decode(String(attrs.get('global_colors_info')), true);
	// Gather system-wide Global Colors info (including CSS color values and 'active' status).
	const all_global_colors_info = await et_builder_get_all_global_colors(wp, true);
	if (!(gc_info instanceof Map) && !Array.isArray(gc_info)) throw new Error("BINA's preset with global_colors_info that is not JSON (PHP's foreach over null) is not ported.");
	for (const [color_id, option_names] of gc_info instanceof Map ? gc_info : gc_info.map((v, i) => [String(i), v] as const)) {
		for (const option_name of Array.isArray(option_names) ? option_names : option_names instanceof Map ? [...option_names.values()] : []) {
			// Get the CSS color value assiciated with this GCID.
			const color = all_global_colors_info ? all_global_colors_info[color_id]?.color : undefined;
			if (php_empty(color) || attrs.get(String(option_name)) == null) continue; // We can't inject the CSS color value if we don't have record of it.
			// Replace CSS color value with GCID wherever it's found within the settings string.
			attrs.set(String(option_name), String(attrs.get(String(option_name))).replaceAll(color_id, String(color)));
		}
	}
	return attrs;
}
