// ← wp-content/themes/Divi/includes/builder/class-et-builder-global-feature-base.php: a per-feature cache kept in one
// option, [index, {group: {key: value}}], dropped whenever the index (Divi's and WordPress's versions, the presets
// history) changes.
import type { WP } from '../../../../../wp-settings';
import { WP_VERSION } from '../../../../../wp-admin/admin-header';
import type { PhpValue } from '../../../../../php';
import { get_option, update_option } from '../../../../../wp-includes/option';
import { apply_filters } from '../../../../../wp-includes/plugin';

type Cache = Record<string, Record<string, PhpValue>>;

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/History.php ET_Builder_Global_Presets_History::get_global_history_index 4.27.6
async function get_global_history_index(wp: WP): Promise<PhpValue> {
	const meta = await get_option(wp, 'et_divi_builder_presets_history_meta', false);
	return meta && typeof meta === 'object' && !Array.isArray(meta) && (meta as Record<string, PhpValue>).index !== undefined ? (meta as Record<string, PhpValue>).index : -1;
}

export class ET_Builder_Global_Feature_Base {
	private cache: Cache = {};
	constructor(protected wp: WP, readonly cache_meta_key: string) {}

	// @ports wp-content/themes/Divi/includes/builder/class-et-builder-global-feature-base.php ET_Builder_Global_Feature_Base::_get_cache_index 4.27.6
	protected async cache_index_items(): Promise<Record<string, PhpValue>> {
		return apply_filters(this.wp, 'et_global_feature_cache_index_items', { gph: await get_global_history_index(this.wp), divi: '4.27.6', wp: WP_VERSION }, this.cache_meta_key);
	}
	async get_cache_index(): Promise<string> {
		return JSON.stringify(await this.cache_index_items()).replaceAll('/', '\\/'); // wp_json_encode
	}

	// @ports wp-content/themes/Divi/includes/builder/class-et-builder-global-feature-base.php ET_Builder_Global_Feature_Base::cache_prime 4.27.6
	async cache_prime() {
		const meta = await get_option(this.wp, this.cache_meta_key, false);
		if (Array.isArray(meta) && meta[1] !== undefined) {
			const [stored_index, cache] = meta;
			this.cache = String(await this.get_cache_index()) === stored_index && cache && typeof cache === 'object' ? cache as Cache : {};
		}
	}

	// @ports wp-content/themes/Divi/includes/builder/class-et-builder-global-feature-base.php ET_Builder_Global_Feature_Base::cache_get 4.27.6
	cache_get(key: string, group = 'default'): PhpValue | null {
		return this.cache[group]?.[key] ?? null;
	}

	// @ports wp-content/themes/Divi/includes/builder/class-et-builder-global-feature-base.php ET_Builder_Global_Feature_Base::cache_set 4.27.6
	// @ports wp-content/themes/Divi/includes/builder/class-et-builder-global-feature-base.php ET_Builder_Global_Feature_Base::cache_save 4.27.6
	// (saved right away rather than at shutdown)
	async cache_set(key: string, value: PhpValue, group = 'default') {
		(this.cache[group] ??= {})[key] = value;
		await update_option(this.wp, this.cache_meta_key, [await this.get_cache_index(), this.cache]);
	}

	// @ports wp-content/themes/Divi/includes/builder/class-et-builder-global-feature-base.php ET_Builder_Global_Feature_Base::get 4.27.6
	async get(key: string, cb: () => Promise<PhpValue>, group = 'default'): Promise<PhpValue> {
		let result = this.cache_get(key, group);
		if (result === null) {
			result = await cb();
			await this.cache_set(key, result, group);
		}
		return result;
	}
}
