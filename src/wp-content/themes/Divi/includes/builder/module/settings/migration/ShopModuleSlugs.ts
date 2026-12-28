// ← wp-content/themes/Divi/includes/builder/module/settings/migration/ShopModuleSlugs.php: ET_Builder_Module_Settings_Migration_ShopModuleSlugs
// (3.0.92, no $version of its own), the Shop module's category slugs as term ids. Without WooCommerce (BINA has none:
// class_exists( 'WooCommerce' ) is false) it keeps the values as they are.
import type { Migration, MigrationFields } from '../Migration';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/ShopModuleSlugs.php ET_Builder_Module_Settings_Migration_ShopModuleSlugs::get_modules 4.27.6
const get_modules = () => ['et_pb_shop'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/ShopModuleSlugs.php ET_Builder_Module_Settings_Migration_ShopModuleSlugs::get_fields 4.27.6
const get_fields = (): MigrationFields => ({
	include_categories: { affected_fields: { include_categories: get_modules() } },
	_builder_version: { affected_fields: { _builder_version: get_modules() } },
});

// class_exists( 'WooCommerce' )
const WOOCOMMERCE = false;

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_ShopModuleSlugs',
	version: null,
	get_fields,
	get_modules,
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/ShopModuleSlugs.php ET_Builder_Module_Settings_Migration_ShopModuleSlugs::migrate 4.27.6
	// (without WooCommerce)
	migrate(_wp, _field_name, current_value) {
		if (!WOOCOMMERCE) return current_value;
		throw new Error("BINA's Shop module category migration (ShopModuleSlugs, with WooCommerce) is not ported yet.");
	},
};
export default migration;
