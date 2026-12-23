// ← wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php: ET_Builder_Global_Presets_Settings. Here its
// one-time migrations, which write et_divi: the presets' storage (when the class loads, at init PHP_INT_MIN), the Module
// Customizer's settings (ET_Global_Settings::init, wp_loaded / wp 9) and the old Custom Defaults (et_builder_ready 100).
import type { WP } from '../../../../../../../wp-settings';
import { PHP_CLASS, php_class, type PhpValue } from '../../../../../../../php';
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
