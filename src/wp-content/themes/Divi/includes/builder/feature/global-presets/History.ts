// ← wp-content/themes/Divi/includes/builder/feature/global-presets/History.php: ET_Builder_Global_Presets_History. Here its
// one-time migrations: the history's storage and its split into records (the constructor, when History.php loads at init
// PHP_INT_MIN), and the old Custom Defaults' history (et_builder_ready 99).
import type { WP } from '../../../../../../../wp-settings';
import { et_get_option, et_get_product_setting, et_update_option, et_update_product_setting } from '../../../../epanel/custom_functions';
import { are_custom_defaults_migrated, php_empty_value } from './Settings';

const CUSTOM_DEFAULTS_HISTORY_OPTION = 'builder_custom_defaults_history';
const GLOBAL_PRESETS_HISTORY_OPTION_LEGACY = 'builder_global_presets_history';
const GLOBAL_PRESETS_HISTORY_OPTION = 'builder_global_presets_history_ng';
const GLOBAL_PRESETS_HISTORY_META = 'builder_presets_history_meta';
const HISTORY_STORAGE_MIGRATED_FLAG = 'builder_global_presets_history_migrated';

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/History.php ET_Builder_Global_Presets_History::_migrate_history_storage 4.27.6
// (moving a legacy history into its own row is not ported yet: it throws)
async function migrate_history_storage(wp: WP) {
	if (!php_empty_value(await et_get_option(wp, HISTORY_STORAGE_MIGRATED_FLAG, false))) return; // _is_history_storage_migrated
	const legacy = await et_get_option(wp, GLOBAL_PRESETS_HISTORY_OPTION_LEGACY, [], true);
	const ng = await et_get_product_setting(wp, GLOBAL_PRESETS_HISTORY_OPTION, [], true);
	// Nothing to migrate or history already exist in new storage.
	if (php_empty_value(legacy) || !php_empty_value(ng)) {
		await et_update_option(wp, HISTORY_STORAGE_MIGRATED_FLAG, true);
		return;
	}
	throw new Error("Divi's migration of the legacy presets history (et_divi's builder_global_presets_history) is not ported yet.");
}

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/History.php ET_Builder_Global_Presets_History::_split_history_storage 4.27.6
// (et_divi_builder_presets_history_meta = {index: -1, size: 0} when there is no history; splitting one is not ported yet)
async function split_history_storage(wp: WP) {
	if (!php_empty_value(await et_get_product_setting(wp, GLOBAL_PRESETS_HISTORY_META, false))) return; // _is_history_split
	const history = await et_get_product_setting(wp, GLOBAL_PRESETS_HISTORY_OPTION, [], true);
	if (php_empty_value(history)) {
		await et_update_product_setting(wp, GLOBAL_PRESETS_HISTORY_META, { index: -1, size: 0 });
		return;
	}
	throw new Error("Divi's split of the presets history into records is not ported yet.");
}

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/History.php ET_Builder_Global_Presets_History::__construct 4.27.6
// (its migrations; the ajax callbacks come with the Visual Builder)
export async function presets_history_instance(wp: WP) {
	await migrate_history_storage(wp);
	await split_history_storage(wp);
}

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/History.php ET_Builder_Global_Presets_History::migrate_custom_defaults_history 4.27.6
// (an old Custom Defaults history is not ported yet: it throws)
export async function migrate_custom_defaults_history(wp: WP) {
	if (await are_custom_defaults_migrated(wp)) return;
	if (!php_empty_value(await et_get_option(wp, CUSTOM_DEFAULTS_HISTORY_OPTION, false))) {
		throw new Error("Divi's migration of the Custom Defaults history is not ported yet.");
	}
}
