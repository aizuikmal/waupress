// ← wp-content/themes/Divi/includes/builder/module/settings/migration/ShopOrderByDefault.php: ET_Builder_Module_Settings_Migration_ShopOrderByDefault
// (3.25.3), the Shop module's order left unset kept as the menu order.
import type { Migration, MigrationFields } from '../Migration';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/ShopOrderByDefault.php ET_Builder_Module_Settings_Migration_ShopOrderByDefault::get_modules 4.27.6
const get_modules = () => ['et_pb_shop'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/ShopOrderByDefault.php ET_Builder_Module_Settings_Migration_ShopOrderByDefault::get_fields 4.27.6
const get_fields = (): MigrationFields => ({
	orderby: { affected_fields: { orderby: get_modules() } },
});

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_ShopOrderByDefault',
	version: '3.25.3',
	get_fields,
	get_modules,
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/ShopOrderByDefault.php ET_Builder_Module_Settings_Migration_ShopOrderByDefault::migrate 4.27.6
	migrate(_wp, _field_name, current_value, _module_slug, saved_value) {
		return current_value === '' ? 'menu_order' : saved_value;
	},
};
export default migration;
