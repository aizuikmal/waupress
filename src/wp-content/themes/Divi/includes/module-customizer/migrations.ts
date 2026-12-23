// ← wp-content/themes/Divi/includes/module-customizer/migrations.php: ET_Module_Customizer_Migrations, the old Module
// Customizer's settings (et_divi keys "<module>-<setting>", e.g. et_pb_gallery-title_font_size) moved into Custom Defaults
// once (ET_Builder_Global_Presets_Settings::migrate_customizer_settings).
import type { WP } from '../../../../../wp-settings';
import type { PhpValue } from '../../../../../php';
import { get_option } from '../../../../../wp-includes/option';

// @ports wp-content/themes/Divi/includes/module-customizer/migrations.php ET_Module_Customizer_Migrations::migrate 4.27.6 (with no
// Module Customizer settings saved: nothing to move. Only keys with a "-" can move (the rest are skipped), so a saved one
// (not '' nor false) throws: their migration map is not ported yet)
export async function et_module_customizer_migrate(wp: WP): Promise<[Record<string, PhpValue>, Record<string, PhpValue>]> {
	const options = await get_option(wp, 'et_divi', false);
	if (options && typeof options === 'object') {
		for (const [key, value] of Object.entries(options)) {
			if (key.includes('-') && value !== '' && value !== false) throw new Error(`Divi's Module Customizer migration (et_divi's ${key}) is not ported yet.`);
		}
	}
	return [{}, {}];
}
