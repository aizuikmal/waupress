// ← wp-content/themes/Divi/includes/builder/module/settings/migration/FilterOptions.php: ET_Builder_Module_Settings_Migration_FilterOptions
// (3.0.91), the maps' Google Maps grayscale amount as a CSS saturate() filter.
import type { Migration, MigrationFields } from '../Migration';
import { intval } from '../../../frontend-builder/theme-builder/theme-builder';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/FilterOptions.php ET_Builder_Module_Settings_Migration_FilterOptions::get_modules 4.27.6
const get_modules = () => ['et_pb_map', 'et_pb_fullwidth_map'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/FilterOptions.php ET_Builder_Module_Settings_Migration_FilterOptions::get_fields 4.27.6
const get_fields = (): MigrationFields => ({
	child_filter_saturate: { affected_fields: { grayscale_filter_amount: get_modules() } },
});

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_FilterOptions',
	version: '3.0.91',
	get_fields,
	get_modules,
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/FilterOptions.php ET_Builder_Module_Settings_Migration_FilterOptions::migrate 4.27.6
	migrate(_wp, _field_name, current_value, _module_slug, saved_value) {
		// Convert saved Google Maps JS API `stylers->saturation` values to CSS `filter: saturate()` format
		if (intval(current_value) !== 0) return `${100 - intval(current_value)}%`;
		return saved_value;
	},
};
export default migration;
