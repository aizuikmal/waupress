// ← wp-content/themes/Divi/includes/builder/module/settings/migration/RowZeroGutter.php: ET_Builder_Module_Settings_Migration_RowZeroGutter
// (3.22.3), a fullwidth row (or specialty section) with a zero gutter made 100% wide.
import type { Migration, MigrationFields } from '../Migration';
import { et_builder_module_prop } from '../../../functions';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/RowZeroGutter.php ET_Builder_Module_Settings_Migration_RowZeroGutter::get_modules 4.27.6
const get_modules = () => ['et_pb_row', 'et_pb_section'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/RowZeroGutter.php ET_Builder_Module_Settings_Migration_RowZeroGutter::to_fields 4.27.6
const to_fields = (field: string) => [field, `${field}_tablet`, `${field}_phone`];
// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/RowZeroGutter.php ET_Builder_Module_Settings_Migration_RowZeroGutter::get_keys 4.27.6
const get_keys = () => [...to_fields('width'), ...to_fields('max_width')];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/RowZeroGutter.php ET_Builder_Module_Settings_Migration_RowZeroGutter::get_fields 4.27.6
function get_fields(): MigrationFields {
	const fields: MigrationFields = {};
	for (const module of get_modules()) {
		for (const key of get_keys()) {
			const field = module === 'et_pb_section' ? `inner_${key}` : key;
			fields[field] = { affected_fields: { [field]: [module] } };
		}
	}
	return fields;
}

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_RowZeroGutter',
	version: '3.22.3',
	get_fields,
	get_modules,
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/RowZeroGutter.php ET_Builder_Module_Settings_Migration_RowZeroGutter::migrate 4.27.6
	migrate(_wp, field_name, _current_value, _module_slug, saved_value, _saved_field_name, attrs) {
		const raw_field = field_name.replaceAll('inner_', '');
		const gutter = et_builder_module_prop('gutter_width', attrs, '');
		const classes = et_builder_module_prop('module_class', attrs, '').split(' ').map(c => c.trim());
		const is_fw = classes.includes('et_pb_row_fullwidth') || classes.includes('et_pb_specialty_fullwidth');
		if (gutter === '0' && is_fw) {
			switch (raw_field) {
				case 'width_tablet':
				case 'max_width_tablet':
					return saved_value === '80%' ? '100%' : saved_value;
				case 'width':
				case 'max_width':
					return saved_value === '89%' ? '100%' : saved_value;
			}
		}
		return saved_value;
	},
};
export default migration;
