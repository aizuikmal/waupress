// ← wp-content/themes/Divi/includes/builder/module/settings/migration/HoverOptions.php: ET_Builder_Module_Settings_Migration_HoverOptions
// (3.16), the buttons' old "_hover" settings as hover values with their hover switch.
import type { Migration, MigrationFields } from '../Migration';
import { get_hover_enabled_field, get_hover_field } from '../../helpers/HoverOptions';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/HoverOptions.php ET_Builder_Module_Settings_Migration_HoverOptions::get_modules 4.27.6
// (`case $buttons:` compares the group with an array, never equal in PHP 8: 'buttons' gets every module)
function get_modules(group = ''): string[] {
	const button = ['et_pb_button', 'et_pb_comments', 'et_pb_contact_field', 'et_pb_cta', 'et_pb_fullwidth_post_slider', 'et_pb_fullwidth_slider', 'et_pb_login', 'et_pb_post_slider',
		'et_pb_pricing_tables', 'et_pb_pricing_table', 'et_pb_search', 'et_pb_signup', 'et_pb_slider', 'et_pb_slide'];
	const buttons = ['et_pb_fullwidth_header'];
	switch (group) {
		case 'button': return button;
		default: return [...buttons, ...button];
	}
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/HoverOptions.php ET_Builder_Module_Settings_Migration_HoverOptions::get_fields 4.27.6
function get_fields(): MigrationFields {
	const fields = ['text_size', 'text_color', 'text_color', 'border_width', 'border_color', 'border_radius', 'letter_spacing', 'bg_color'];
	const result: MigrationFields = {};
	for (const field of fields) {
		result[get_hover_enabled_field(`button_${field}`)] = { affected_fields: { [`button_${field}_hover`]: get_modules('button') } };
		result[get_hover_field(`button_${field}`)] = { affected_fields: { [`button_${field}_hover`]: get_modules('button') } };
		result[get_hover_enabled_field(`button_one_${field}`)] = { affected_fields: { [`button_one_${field}_hover`]: get_modules('buttons') } };
		result[get_hover_field(`button_one_${field}`)] = { affected_fields: { [`button_one_${field}_hover`]: get_modules('buttons') } };
		result[get_hover_enabled_field(`button_two_${field}`)] = { affected_fields: { [`button_two_${field}_hover`]: get_modules('buttons') } };
		result[get_hover_field(`button_two_${field}`)] = { affected_fields: { [`button_two_${field}_hover`]: get_modules('buttons') } };
	}
	return result;
}

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_HoverOptions',
	version: '3.16',
	get_fields,
	get_modules: () => get_modules(),
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/HoverOptions.php ET_Builder_Module_Settings_Migration_HoverOptions::migrate 4.27.6
	migrate(_wp, field_name, current_value) {
		if (field_name === get_hover_field(field_name)) return current_value.length ? current_value : null;
		return current_value.length ? 'on' : 'off';
	},
};
export default migration;
