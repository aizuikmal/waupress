// ← wp-content/themes/Divi/includes/builder/module/settings/migration/EmailOptinContent.php: ET_Builder_Module_Settings_Migration_EmailOptinContent
// (3.4), the Email Optin's content as its description.
import type { Migration, MigrationFields } from '../Migration';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/EmailOptinContent.php ET_Builder_Module_Settings_Migration_EmailOptinContent::get_modules 4.27.6
const get_modules = () => ['et_pb_signup'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/EmailOptinContent.php ET_Builder_Module_Settings_Migration_EmailOptinContent::get_fields 4.27.6
const get_fields = (): MigrationFields => ({
	description: { affected_fields: { content: ['et_pb_signup'] } },
});

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_EmailOptinContent',
	version: '3.4',
	get_fields,
	get_modules,
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/EmailOptinContent.php ET_Builder_Module_Settings_Migration_EmailOptinContent::migrate 4.27.6
	migrate(_wp, _field_name, current_value, _module_slug, saved_value, _saved_field_name, _attrs, content) {
		if (current_value === '' && saved_value === '' && content !== '') return content;
		if (current_value === '' && saved_value !== '') return saved_value;
		return current_value;
	},
};
export default migration;
