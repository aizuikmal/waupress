// ← wp-content/themes/Divi/includes/builder/module/settings/migration/DividerHeight.php: ET_Builder_Module_Settings_Migration_DividerHeight
// (3.23.4), the Divider's unitless height given its px unit.
import type { Migration, MigrationFields } from '../Migration';
import { et_sanitize_input_unit } from '../../../functions';
import { is_numeric } from '../../../frontend-builder/theme-builder/theme-builder';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/DividerHeight.php ET_Builder_Module_Settings_Migration_DividerHeight::get_modules 4.27.6
const get_modules = () => ['et_pb_divider'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/DividerHeight.php ET_Builder_Module_Settings_Migration_DividerHeight::get_fields 4.27.6
const get_fields = (): MigrationFields => ({
	height: { affected_fields: { height: get_modules() } },
});

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_DividerHeight',
	version: '3.23.4',
	get_fields,
	get_modules,
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/DividerHeight.php ET_Builder_Module_Settings_Migration_DividerHeight::migrate 4.27.6
	migrate(_wp, _field_name, _current_value, _module_slug, saved_value) {
		// We need to sanitize only numeric values
		return is_numeric(saved_value) ? et_sanitize_input_unit(saved_value, false, 'px') : saved_value;
	},
};
export default migration;
