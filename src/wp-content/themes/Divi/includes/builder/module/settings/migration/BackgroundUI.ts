// ← wp-content/themes/Divi/includes/builder/module/settings/migration/BackgroundUI.php: ET_Builder_Module_Settings_Migration_BackgroundUI
// (3.0.48), the background UI: the Fullwidth Header's background_url as background_image, and the old defaults of the
// background position, repeat and size kept where they were not set.
import type { Migration, MigrationFields } from '../Migration';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BackgroundUI.php ET_Builder_Module_Settings_Migration_BackgroundUI::get_modules 4.27.6
function get_modules(for_affected_fields = false): string[] {
	const modules = ['et_pb_audio', 'et_pb_blurb', 'et_pb_countdown_timer', 'et_pb_cta', 'et_pb_filterable_portfolio', 'et_pb_fullwidth_portfolio', 'et_pb_number_counter',
		'et_pb_team_member', 'et_pb_portfolio', 'et_pb_row', 'et_pb_tab', 'et_pb_tabs', 'et_pb_testimonial', 'et_pb_text', 'et_pb_toggle'];
	if (!for_affected_fields) modules.push('et_pb_fullwidth_header');
	return modules;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BackgroundUI.php ET_Builder_Module_Settings_Migration_BackgroundUI::get_fields 4.27.6
function get_fields(): MigrationFields {
	return {
		background_image: { affected_fields: { background_url: ['et_pb_fullwidth_header'] } },
		background_position: { affected_fields: { background_position: get_modules(true) }, defaults: { new: 'center', old: 'top_left' } },
		background_repeat: { affected_fields: { background_repeat: get_modules(true) }, defaults: { new: 'no-repeat', old: 'repeat' } },
		background_size: { affected_fields: { background_size: get_modules(true) }, defaults: { new: 'cover', old: 'initial' } },
	};
}
const fields = get_fields();

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_BackgroundUI',
	version: '3.0.48',
	get_fields,
	get_modules: () => get_modules(),
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BackgroundUI.php ET_Builder_Module_Settings_Migration_BackgroundUI::migrate 4.27.6
	migrate(_wp, field_name, current_value) {
		if (current_value !== '' || field_name === 'background_image') return current_value;
		return (fields[field_name].defaults as { old: string }).old;
	},
};
export default migration;
