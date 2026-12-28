// ← wp-content/themes/Divi/includes/builder/module/settings/migration/FullwidthHeader.php: ET_Builder_Module_Settings_Migration_Fullwidth_Header
// (3.0.84), the Fullwidth Header's title, content and subhead font colors as text colors.
import type { Migration, MigrationFields } from '../Migration';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/FullwidthHeader.php ET_Builder_Module_Settings_Migration_Fullwidth_Header::get_modules 4.27.6
const get_modules = () => ['et_pb_fullwidth_header'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/FullwidthHeader.php ET_Builder_Module_Settings_Migration_Fullwidth_Header::get_fields 4.27.6
const get_fields = (): MigrationFields => ({
	title_text_color: { affected_fields: { title_font_color: get_modules() } },
	content_text_color: { affected_fields: { content_font_color: get_modules() } },
	subhead_text_color: { affected_fields: { subhead_font_color: get_modules() } },
});

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_Fullwidth_Header',
	version: '3.0.84',
	get_fields,
	get_modules,
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/FullwidthHeader.php ET_Builder_Module_Settings_Migration_Fullwidth_Header::migrate 4.27.6
	migrate(_wp, _field_name, current_value, _module_slug, saved_value) {
		if (current_value !== '') return current_value;
		return saved_value;
	},
};
export default migration;
