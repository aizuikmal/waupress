// ← wp-content/themes/Divi/includes/builder/module/settings/migration/RowCustomWidthToSizing.php: ET_Builder_Module_Settings_Migration_RowCustomWidthToSizing
// (3.22), the rows' (and specialty sections' inner) custom width and "make fullwidth" as the sizing options' width and
// max width.
import type { Migration, MigrationFields } from '../Migration';
import { et_builder_module_prop } from '../../../functions';
import { intval } from '../../../frontend-builder/theme-builder/theme-builder';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/RowCustomWidthToSizing.php ET_Builder_Module_Settings_Migration_RowCustomWidthToSizing::get_modules 4.27.6
const get_modules = () => ['et_pb_row', 'et_pb_section'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/RowCustomWidthToSizing.php ET_Builder_Module_Settings_Migration_RowCustomWidthToSizing::to_fields 4.27.6
const to_fields = (field: string) => [field, `${field}_tablet`, `${field}_phone`, `${field}_last_edited`, `${field}__hover`, `${field}__hover_enabled`];
// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/RowCustomWidthToSizing.php ET_Builder_Module_Settings_Migration_RowCustomWidthToSizing::get_keys 4.27.6
const get_keys = () => [...to_fields('width'), ...to_fields('max_width')];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/RowCustomWidthToSizing.php ET_Builder_Module_Settings_Migration_RowCustomWidthToSizing::get_fields 4.27.6
function get_fields(): MigrationFields {
	const fields: MigrationFields = { module_class: { affected_fields: { make_fullwidth: get_modules() } } };
	for (const module of get_modules()) {
		for (const key of get_keys()) {
			const field = module === 'et_pb_section' ? `inner_${key}` : key;
			fields[field] = {
				affected_fields: {
					make_fullwidth: [module], use_custom_width: [module], width_unit: [module], custom_width_px: [module], custom_width_px__hover: [module],
					custom_width_px__hover_enabled: [module], custom_width_percent: [module], custom_width_percent__hover: [module], custom_width_percent__hover_enabled: [module],
				},
			};
		}
	}
	return fields;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/RowCustomWidthToSizing.php ET_Builder_Module_Settings_Migration_RowCustomWidthToSizing::get_width 4.27.6
function get_width(gutter: number): string {
	switch (gutter) {
		case 1: return '100%';
		case 2: return '94%';
		case 3: return '89%';
		case 4: return '86%';
		default: return '89%';
	}
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/RowCustomWidthToSizing.php ET_Builder_Module_Settings_Migration_RowCustomWidthToSizing::class_name 4.27.6
function class_name(module: string): string {
	switch (module) {
		case 'et_pb_row': return 'et_pb_row_fullwidth';
		case 'et_pb_section': return 'et_pb_specialty_fullwidth';
		default: return '';
	}
}

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_RowCustomWidthToSizing',
	version: '3.22',
	get_fields,
	get_modules,
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/RowCustomWidthToSizing.php ET_Builder_Module_Settings_Migration_RowCustomWidthToSizing::migrate 4.27.6
	migrate(_wp, field_name, _current_value, module_slug, saved_value, _saved_field_name, attrs) {
		const raw_field = field_name.replaceAll('inner_', '');
		if (et_builder_module_prop('use_custom_width', attrs, '') === 'on') {
			const percent = et_builder_module_prop('width_unit', attrs, '') === 'off';
			const field = percent ? 'custom_width_percent' : 'custom_width_px';
			switch (raw_field) {
				// If the field is set to % only the max-width is defined
				case 'width': return !percent ? saved_value : et_builder_module_prop(field, attrs, '');
				case 'width__hover': return !percent ? saved_value : et_builder_module_prop(`${field}__hover`, attrs, '');
				case 'width__hover_enabled': return !percent ? saved_value : et_builder_module_prop(`${field}__hover_enabled`, attrs, '');
				case 'max_width': return et_builder_module_prop(field, attrs, percent ? '80%' : '');
				case 'max_width__hover': return et_builder_module_prop(`${field}__hover`, attrs, '');
				case 'max_width__hover_enabled': return et_builder_module_prop(`${field}__hover_enabled`, attrs, '');
				default: return saved_value;
			}
		}
		if (et_builder_module_prop('make_fullwidth', attrs, '') === 'on') {
			let gutter = intval(et_builder_module_prop('gutter_width', attrs, ''));
			switch (raw_field) {
				case 'module_class': return `${saved_value} ${class_name(module_slug)}`;
				case 'width_last_edited':
				case 'max_width_last_edited':
					return 'on|desktop';
				case 'width_tablet':
				case 'max_width_tablet':
					return gutter === 1 ? '100%' : '80%';
				case 'width':
				case 'max_width':
					return get_width(gutter);
			}
			if (et_builder_module_prop('gutter_width__hover_enabled', attrs, '') === 'on') {
				gutter = intval(et_builder_module_prop('gutter_width__hover', attrs, ''));
				switch (raw_field) {
					case 'width__hover_enabled':
					case 'max_width__hover_enabled':
						return 'on';
					case 'width__hover':
					case 'max_width__hover':
						return get_width(gutter);
				}
			}
		}
		return saved_value;
	},
};
export default migration;
