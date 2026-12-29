// ← wp-content/themes/Divi/includes/builder/feature/global-presets/History.php: ET_Builder_Global_Presets_History. Here its
// one-time migrations: the history's storage and its split into records (the constructor, when History.php loads at init
// PHP_INT_MIN), and the old Custom Defaults' history (et_builder_ready 99).
import type { WP } from '../../../../../../../wp-settings';
import type { PhpValue } from '../../../../../../../php';
import { et_delete_option, et_get_option, et_get_product_setting, et_update_option, et_update_product_setting } from '../../../../epanel/custom_functions';
import { intval } from '../../frontend-builder/theme-builder/theme-builder';
import { are_custom_defaults_migrated, php_empty_value, std_class } from './Settings';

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

const GLOBAL_PRESETS_HISTORY_ITEM = 'builder_presets_history_item';
const GLOBAL_PRESETS_HISTORY_LENGTH = 100;

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/History.php ET_Builder_Global_Presets_History::get_global_history_index 4.27.6
async function get_global_history_index(wp: WP): Promise<PhpValue> {
	const history_meta = await et_get_product_setting(wp, GLOBAL_PRESETS_HISTORY_META, false);
	return history_meta && typeof history_meta === 'object' && !Array.isArray(history_meta) && (history_meta as Record<string, PhpValue>).index != null ? (history_meta as Record<string, PhpValue>).index : -1;
}

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/History.php ET_Builder_Global_Presets_History::_slide_history_records 4.27.6
async function _slide_history_records(wp: WP) {
	for (let i = 1; i <= GLOBAL_PRESETS_HISTORY_LENGTH; i++) {
		const history_record = await et_get_product_setting(wp, `${GLOBAL_PRESETS_HISTORY_ITEM}_${i}`, false);
		const new_index = i - 1;
		// Slide history records to the left.
		if (!php_empty_value(history_record)) await et_update_product_setting(wp, `${GLOBAL_PRESETS_HISTORY_ITEM}_${new_index}`, history_record);
		// Remove extra record (et_delete_option(): a key of et_divi, which it is not, so nothing changes but et_divi is written).
		if (i === GLOBAL_PRESETS_HISTORY_LENGTH) await et_delete_option(wp, `${GLOBAL_PRESETS_HISTORY_ITEM}_${i}`);
	}
}

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/History.php ET_Builder_Global_Presets_History::add_global_history_record 4.27.6
// (the presets after an import, recorded as "Imported From Layout")
export async function add_global_history_record(wp: WP, defaults: PhpValue) {
	if (php_empty_value(defaults)) return;
	const new_record = std_class({ settings: defaults, time: Math.floor(Date.now() / 1000) * 1000, label: 'Imported From Layout' });
	const history_index = intval(await get_global_history_index(wp));
	let new_index = history_index + 1;
	if (new_index >= GLOBAL_PRESETS_HISTORY_LENGTH) {
		await _slide_history_records(wp);
		new_index = Math.min(new_index, GLOBAL_PRESETS_HISTORY_LENGTH - 1);
	}
	await et_update_product_setting(wp, GLOBAL_PRESETS_HISTORY_META, { index: new_index });
	await et_update_product_setting(wp, `${GLOBAL_PRESETS_HISTORY_ITEM}_${new_index}`, new_record);
	const { remove_static_resources } = await import('../../../../core/components/PageResource');
	await remove_static_resources(wp, false, 'all');
}
