// ← wp-content/themes/Divi/includes/builder/module/settings/migration/TextAlignment.php: ET_Builder_Module_Settings_Migration_TextAlignment
// (3.27.4), the Text module's text_text_align as its text orientation.
import type { Migration, MigrationFields } from '../Migration';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/TextAlignment.php ET_Builder_Module_Settings_Migration_TextAlignment::get_modules 4.27.6
const get_modules = () => ['et_pb_text'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/TextAlignment.php ET_Builder_Module_Settings_Migration_TextAlignment::get_fields 4.27.6
const get_fields = (): MigrationFields => ({
	// Text Alignment of Text module.
	text_orientation: { affected_fields: { text_text_align: get_modules() } },
});

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_TextAlignment',
	version: '3.27.4',
	get_fields,
	get_modules,
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/TextAlignment.php ET_Builder_Module_Settings_Migration_TextAlignment::migrate 4.27.6
	migrate(_wp, _field_name, current_value, _module_slug, saved_value) {
		// Don't migrate empty value.
		return current_value !== '' && current_value !== '0' ? current_value : saved_value;
	},
};
export default migration;
