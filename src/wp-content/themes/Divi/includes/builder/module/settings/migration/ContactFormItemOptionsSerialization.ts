// ← wp-content/themes/Divi/includes/builder/module/settings/migration/ContactFormItemOptionsSerialization.php:
// ET_Builder_Module_Settings_Migration_ContactFormItemOptionsSerialization (3.6, no $version of its own), the contact
// field's checkbox, radio and select options made valid JSON: the double quotes inside an option's value escaped.
import type { Migration, MigrationFields } from '../Migration';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/ContactFormItemOptionsSerialization.php ET_Builder_Module_Settings_Migration_ContactFormItemOptionsSerialization::get_modules 4.27.6
const get_modules = () => ['et_pb_contact_field'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/ContactFormItemOptionsSerialization.php ET_Builder_Module_Settings_Migration_ContactFormItemOptionsSerialization::get_fields 4.27.6
const get_fields = (): MigrationFields => ({
	checkbox_options: { affected_fields: { checkbox_options: get_modules() } },
	radio_options: { affected_fields: { radio_options: get_modules() } },
	select_options: { affected_fields: { select_options: get_modules() } },
});

// json_decode( $value ) as a condition: null for invalid JSON; false, 0, "", "0" and an empty array are falsy, an object
// (even an empty one) truthy.
function json_decode_truthy(value: string): boolean {
	let decoded: unknown;
	try { decoded = JSON.parse(value); } catch { return false; }
	if (Array.isArray(decoded)) return decoded.length > 0;
	if (decoded && typeof decoded === 'object') return true;
	return !(decoded === null || decoded === false || decoded === 0 || decoded === '' || decoded === '0');
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/ContactFormItemOptionsSerialization.php ET_Builder_Module_Settings_Migration_ContactFormItemOptionsSerialization::escape_quotes 4.27.6
const escape_quotes = (_m: string, m1: string, m2: string, m3: string, m4: string) => `{${m1}${m2.replace(/(?<!\\)"/g, '\\"')}${m3}${m4}}`;

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_ContactFormItemOptionsSerialization',
	version: null,
	get_fields,
	get_modules,
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/ContactFormItemOptionsSerialization.php ET_Builder_Module_Settings_Migration_ContactFormItemOptionsSerialization::migrate 4.27.6
	migrate(_wp, _field_name, _current_value, _module_slug, saved_value) {
		if (json_decode_truthy(saved_value)) return saved_value;
		// /\{("value":")(.*?)(",)("checked":.,?.*?)\}/ix (the x flag's whitespace left out)
		const pattern = /\{("value":")(.*?)(",)("checked":.,?.*?)\}/gi;
		return saved_value.replace(pattern, escape_quotes);
	},
};
export default migration;
