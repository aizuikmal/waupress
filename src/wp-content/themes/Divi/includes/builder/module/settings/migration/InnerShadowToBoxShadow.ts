// ← wp-content/themes/Divi/includes/builder/module/settings/migration/InnerShadowToBoxShadow.php: ET_Builder_Module_Settings_Migration_InnerShadowToBoxShadow
// (3.0.99), the sliders' inner shadow switch as an inset box shadow.
import type { Migration, MigrationFields } from '../Migration';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/InnerShadowToBoxShadow.php ET_Builder_Module_Settings_Migration_InnerShadowToBoxShadow::get_modules 4.27.6
const get_modules = () => ['et_pb_slider', 'et_pb_fullwidth_slider', 'et_pb_post_slider', 'et_pb_fullwidth_post_slider'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/InnerShadowToBoxShadow.php ET_Builder_Module_Settings_Migration_InnerShadowToBoxShadow::get_fields 4.27.6
const get_fields = (): MigrationFields => ({
	box_shadow_horizontal: { affected_fields: { box_shadow_style: get_modules() } },
	box_shadow_vertical: { affected_fields: { box_shadow_style: get_modules() } },
	box_shadow_blur: { affected_fields: { box_shadow_style: get_modules() } },
	box_shadow_spread: { affected_fields: { box_shadow_style: get_modules() } },
	box_shadow_position: { affected_fields: { box_shadow_style: get_modules() } },
	box_shadow_color: { affected_fields: { box_shadow_style: get_modules() } },
	box_shadow_style: { affected_fields: { show_inner_shadow: get_modules() } },
});

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_InnerShadowToBoxShadow',
	version: '3.0.99',
	get_fields,
	get_modules,
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/InnerShadowToBoxShadow.php ET_Builder_Module_Settings_Migration_InnerShadowToBoxShadow::migrate 4.27.6
	migrate(_wp, field_name, current_value, _module_slug, saved_value) {
		switch (field_name) {
			case 'box_shadow_style': return saved_value !== 'none' || current_value === 'off' ? saved_value : 'preset6';
			case 'box_shadow_blur': return current_value === 'none' ? '10px' : saved_value;
			case 'box_shadow_position': return current_value === 'none' ? 'inner' : saved_value;
			case 'box_shadow_color': return current_value === 'none' ? 'rgba(0,0,0,0.1)' : saved_value;
			case 'box_shadow_horizontal':
			case 'box_shadow_vertical':
			case 'box_shadow_spread':
				return current_value === 'none' ? '0px' : saved_value;
		}
		return saved_value;
	},
};
export default migration;
