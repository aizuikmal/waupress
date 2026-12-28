// ← wp-content/themes/Divi/includes/builder/module/settings/migration/FullwidthHeader2.php: ET_Builder_Module_Settings_Migration_Fullwidth_Header2
// (3.0.102), the Fullwidth Header's justified text orientation as centered.
import type { Migration, MigrationFields } from '../Migration';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/FullwidthHeader2.php ET_Builder_Module_Settings_Migration_Fullwidth_Header2::get_modules 4.27.6
const get_modules = () => ['et_pb_fullwidth_header'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/FullwidthHeader2.php ET_Builder_Module_Settings_Migration_Fullwidth_Header2::get_fields 4.27.6
const get_fields = (): MigrationFields => ({
	text_orientation: { affected_fields: { text_orientation: get_modules() }, map: { justified: 'center' } },
});
const map = get_fields().text_orientation.map as Record<string, string>;

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_Fullwidth_Header2',
	version: '3.0.102',
	get_fields,
	get_modules,
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/FullwidthHeader2.php ET_Builder_Module_Settings_Migration_Fullwidth_Header2::migrate 4.27.6
	migrate(_wp, field_name, current_value, module_slug, saved_value) {
		// Migrate Fullwidth Header's text orientation justified to center
		if (module_slug === 'et_pb_fullwidth_header' && field_name === 'text_orientation' && Object.hasOwn(map, current_value)) return map[current_value];
		return saved_value;
	},
};
export default migration;
