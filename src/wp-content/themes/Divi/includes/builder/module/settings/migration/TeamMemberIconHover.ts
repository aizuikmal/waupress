// ← wp-content/themes/Divi/includes/builder/module/settings/migration/TeamMemberIconHover.php: ET_Builder_Module_Settings_Migration_TeamMemberIconHover
// (3.12.3), the Person module's icon hover color as the icon color's hover value.
import type { Migration, MigrationFields } from '../Migration';
import { get_hover_enabled_field, get_hover_field } from '../../helpers/HoverOptions';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/TeamMemberIconHover.php ET_Builder_Module_Settings_Migration_TeamMemberIconHover::get_modules 4.27.6
const get_modules = () => ['et_pb_team_member'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/TeamMemberIconHover.php ET_Builder_Module_Settings_Migration_TeamMemberIconHover::get_fields 4.27.6
const get_fields = (): MigrationFields => ({
	[get_hover_field('icon_color')]: { affected_fields: { icon_hover_color: get_modules() } },
	[get_hover_enabled_field('icon_color')]: { affected_fields: { icon_hover_color: get_modules() } },
});

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_TeamMemberIconHover',
	version: '3.12.3',
	get_fields,
	get_modules,
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/TeamMemberIconHover.php ET_Builder_Module_Settings_Migration_TeamMemberIconHover::migrate 4.27.6
	migrate(_wp, field_name, current_value, _module_slug, saved_value) {
		if (current_value === '' || current_value === '0') return saved_value; // empty()
		switch (field_name) {
			case get_hover_field('icon_color'): return current_value;
			case get_hover_enabled_field('icon_color'): return 'on';
		}
		return saved_value;
	},
};
export default migration;
