// ← wp-content/themes/Divi/includes/builder/module/settings/migration/ContactFormUniqueID.php: ET_Builder_Module_Settings_Migration_ContactFormUniqueID
// (4.13.1), a unique id for the Contact Form, given only while the Visual Builder is open.
import type { Migration, MigrationFields } from '../Migration';
import { et_fb_is_enabled } from '../../../frontend-builder/init';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/ContactFormUniqueID.php ET_Builder_Module_Settings_Migration_ContactFormUniqueID::get_modules 4.27.6
const get_modules = () => ['et_pb_contact_form'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/ContactFormUniqueID.php ET_Builder_Module_Settings_Migration_ContactFormUniqueID::get_fields 4.27.6
const get_fields = (): MigrationFields => ({
	// Unique ID of Contact Form module.
	_unique_id: { affected_fields: { _unique_id: get_modules() } },
});

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_ContactFormUniqueID',
	version: '4.13.1',
	get_fields,
	get_modules,
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/ContactFormUniqueID.php ET_Builder_Module_Settings_Migration_ContactFormUniqueID::migrate 4.27.6
	async migrate(wp, field_name, current_value) {
		// Setup unique ID for Contact Form module. Only do this when the current page is
		// builder and not on the FE because it mays create incorrect unique ID.
		if (field_name === '_unique_id' && await et_fb_is_enabled(wp)) return crypto.randomUUID(); // ET_Core_Data_Utils::uuid_v4()
		return current_value;
	},
};
export default migration;
