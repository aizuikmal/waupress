// ← wp-content/themes/Divi/includes/builder/module/settings/migration/DropShadowToBoxShadow.php: ET_Builder_Module_Settings_Migration_DropShadowToBoxShadow
// (3.0.94), the grid Blog's drop shadow switch as a box shadow.
import type { Migration, MigrationFields } from '../Migration';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/DropShadowToBoxShadow.php ET_Builder_Module_Settings_Migration_DropShadowToBoxShadow::get_modules 4.27.6
const get_modules = () => ['et_pb_blog'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/DropShadowToBoxShadow.php ET_Builder_Module_Settings_Migration_DropShadowToBoxShadow::get_fields 4.27.6
const get_fields = (): MigrationFields => ({
	box_shadow_horizontal: { affected_fields: { box_shadow_style: get_modules() } },
	box_shadow_vertical: { affected_fields: { box_shadow_style: get_modules() } },
	box_shadow_blur: { affected_fields: { box_shadow_style: get_modules() } },
	box_shadow_spread: { affected_fields: { box_shadow_style: get_modules() } },
	box_shadow_color: { affected_fields: { box_shadow_style: get_modules() } },
	box_shadow_style: { affected_fields: { use_dropshadow: get_modules() } },
});

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_DropShadowToBoxShadow',
	version: '3.0.94',
	get_fields,
	get_modules,
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/DropShadowToBoxShadow.php ET_Builder_Module_Settings_Migration_DropShadowToBoxShadow::migrate 4.27.6
	migrate(_wp, field_name, current_value, _module_slug, saved_value, _saved_field_name, attrs) {
		if (attrs.use_dropshadow !== 'on' || attrs.fullwidth !== 'off') return saved_value;
		switch (field_name) {
			case 'box_shadow_style': return saved_value !== 'none' ? saved_value : 'preset1';
			case 'box_shadow_blur': return current_value === 'none' ? '5px' : saved_value;
			case 'box_shadow_horizontal': return current_value === 'none' ? '0px' : saved_value;
			case 'box_shadow_vertical': return current_value === 'none' ? '1px' : saved_value;
			case 'box_shadow_spread': return current_value === 'none' ? '0px' : saved_value;
			case 'box_shadow_color': return current_value === 'none' ? 'rgba(0,0,0,.1)' : saved_value;
		}
		return saved_value;
	},
};
export default migration;
