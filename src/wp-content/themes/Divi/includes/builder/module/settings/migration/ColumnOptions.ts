// ← wp-content/themes/Divi/includes/builder/module/settings/migration/ColumnOptions.php: ET_Builder_Module_Settings_Migration_ColumnOptions
// (3.25), the column settings rows used to keep (module_id_1, bg_img_2, padding_top_3, …) moved onto the columns: the row's
// values are kept by its address as the row renders (and cleared from it), each column takes its own by its index in the row.
import type { Migration, MigrationFields } from '../Migration';
import { migration_state } from '../Migration';

const fieldsWithSuffix: Record<string, string[]> = {
	padding: ['tablet', 'phone', 'last_edited', '_hover', '_hover_enabled'],
	padding_top: ['_hover', '_hover_enabled'],
	padding_right: ['_hover', '_hover_enabled'],
	padding_bottom: ['_hover', '_hover_enabled'],
	padding_left: ['_hover', '_hover_enabled'],
	background_color: ['_hover', '_hover_enabled'],
	custom_css_before: ['_hover', '_hover_enabled'],
	custom_css_main: ['_hover', '_hover_enabled'],
	custom_css_after: ['_hover', '_hover_enabled'],
};

const fieldsWithSuffixAppended: Record<string, string> = {
	custom_padding: '__no_suffix__',
	custom_padding_tablet: 'custom_padding',
	custom_padding_phone: 'custom_padding',
	custom_padding_last_edited: 'custom_padding',
	custom_padding__hover: '__no_suffix__',
	custom_padding__hover_enabled: 'custom_padding',
	background_color__hover: 'background_color',
	background_color__hover_enabled: 'background_color',
	custom_css_before: '__no_suffix__',
	custom_css_main_element: '__no_suffix__',
	custom_css_after: '__no_suffix__',
	custom_css_before__hover: 'custom_css_before',
	custom_css_main_element__hover: 'custom_css_main_element',
	custom_css_after__hover: 'custom_css_after',
	custom_css_before__hover_enabled: 'custom_css_before',
	custom_css_main_element__hover_enabled: 'custom_css_main_element',
	custom_css_after__hover_enabled: 'custom_css_after',
};

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/ColumnOptions.php ET_Builder_Module_Settings_Migration_ColumnOptions::get_modules 4.27.6
const get_modules = () => ['et_pb_row', 'et_pb_column', 'et_pb_row_inner', 'et_pb_column_inner'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/ColumnOptions.php ET_Builder_Module_Settings_Migration_ColumnOptions::get_fields 4.27.6
function get_fields(): MigrationFields {
	const fields: MigrationFields = {};
	const fields_to_migrate = ['module_id', 'module_class', 'background_color', 'bg_img', 'background_size', 'background_position', 'background_repeat', 'background_blend',
		'padding_top', 'padding_right', 'padding_bottom', 'padding_left', 'padding', 'parallax', 'parallax_method', 'custom_css_before', 'custom_css_main', 'custom_css_after',
		'use_background_color_gradient', 'background_color_gradient_stops', 'background_color_gradient_type', 'background_color_gradient_direction',
		'background_color_gradient_direction_radial', 'background_color_gradient_overlays_image', 'background_color_gradient_start', 'background_color_gradient_end',
		'background_color_gradient_start_position', 'background_color_gradient_end_position', 'background_video_mp4', 'background_video_webm', 'background_video_width',
		'background_video_height', 'allow_player_pause', 'background_video_pause_outside_viewport'];
	for (const module of get_modules()) {
		for (const field_name_raw of fields_to_migrate) {
			let field_name = field_name_raw;
			if (['et_pb_row', 'et_pb_row_inner'].includes(module)) {
				const max_columns_number = module === 'et_pb_row_inner' ? 4 : 6;
				for (let i = 1; i <= max_columns_number; i++) {
					if (Object.hasOwn(fieldsWithSuffix, field_name_raw)) {
						for (const suffix of fieldsWithSuffix[field_name_raw]) {
							fields[`${field_name}_${i}_${suffix}`] = { affected_fields: { [`${field_name}_${i}_${suffix}`]: ['et_pb_row', 'et_pb_row_inner'] } };
						}
					}
					fields[`${field_name}_${i}`] = { affected_fields: { [`${field_name}_${i}`]: ['et_pb_row', 'et_pb_row_inner'] } };
				}
			}
			if (['et_pb_column', 'et_pb_column_inner'].includes(module)) {
				if (['padding_top', 'padding_right', 'padding_bottom', 'padding_left'].includes(field_name)) continue;
				switch (field_name) {
					case 'bg_img': field_name = 'background_image'; break;
					case 'padding': field_name = 'custom_padding'; break;
					case 'custom_css_main': field_name = 'custom_css_main_element'; break;
				}
				if (Object.hasOwn(fieldsWithSuffix, field_name_raw)) {
					for (const suffix of fieldsWithSuffix[field_name_raw]) {
						fields[`${field_name}_${suffix}`] = { affected_fields: { [`${field_name}_${suffix}`]: ['et_pb_column', 'et_pb_column_inner'] } };
					}
				}
				fields[field_name] = { affected_fields: { [field_name]: ['et_pb_column', 'et_pb_column_inner'] } };
			}
		}
	}
	return fields;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/ColumnOptions.php ET_Builder_Module_Settings_Migration_ColumnOptions::migrate_padding 4.27.6
function migrate_padding(columnSettingsFromRow: Record<string, Record<string, string>>, row_address: string, column_index: number, field_name: string, saved_value: string): string {
	const padding_sides = ['padding_top', 'padding_right', 'padding_bottom', 'padding_left'];
	const padding_combined: string[] = [];
	const suffix = field_name.replaceAll('padding', '');
	// If padding was migrated already, no need to process it again.
	if (saved_value !== '' && saved_value !== '0') return saved_value; // ! empty()
	for (const side of padding_sides) {
		const value = columnSettingsFromRow[row_address]?.[`${side}_${column_index}${suffix}`];
		padding_combined.push(value !== undefined ? value : '');
	}
	return padding_combined.join('|');
}

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_ColumnOptions',
	version: '3.25',
	add_missing_fields: true,
	get_fields,
	get_modules,
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/ColumnOptions.php ET_Builder_Module_Settings_Migration_ColumnOptions::migrate 4.27.6
	migrate(wp, field_name, _current_value, module_slug, saved_value, _saved_field_name, _attrs, _content, module_address) {
		const columnSettingsFromRow = migration_state(wp).column_settings_from_row;
		if (['et_pb_row', 'et_pb_row_inner'].includes(module_slug)) {
			(columnSettingsFromRow[module_address] ??= {})[field_name] = saved_value;
			return '';
		}
		if (['et_pb_column', 'et_pb_column_inner'].includes(module_slug)) {
			const row_level = module_slug === 'et_pb_column_inner' ? 3 : 2;
			const address_array = module_address.split('.');
			const parent_row = address_array.slice(0, row_level).join('.');
			const column_index = Number(/^\s*[+-]?\d+/.exec(address_array.slice(row_level, row_level + 1).join(''))?.[0] ?? 0) + 1; // (int)
			let row_field_name: string;
			if (Object.hasOwn(fieldsWithSuffixAppended, field_name)) {
				const field_name_without_suffix = fieldsWithSuffixAppended[field_name];
				let field_name_replacement = field_name_without_suffix;
				if (['custom_padding', 'custom_padding__hover'].includes(field_name)) field_name = field_name.replaceAll('custom_', '');
				if (field_name === 'custom_css_main_element') field_name = 'custom_css_main';
				if (['custom_padding_phone', 'custom_padding_tablet', 'custom_padding_last_edited', 'custom_padding__hover', 'custom_padding__hover_enabled'].includes(field_name)) field_name_replacement = 'padding';
				if (['custom_css_main_element__hover', 'custom_css_main_element__hover_enabled'].includes(field_name)) field_name_replacement = 'custom_css_main';
				// Insert the column index in the middle of field name right before suffix.
				row_field_name = field_name_without_suffix === '__no_suffix__' ? `${field_name}_${column_index}` : field_name.replaceAll(field_name_without_suffix, `${field_name_replacement}_${column_index}`);
			} else {
				row_field_name = field_name === 'background_image' ? `bg_img_${column_index}` : `${field_name}_${column_index}`;
			}
			if (['padding', 'padding__hover'].includes(field_name)) return migrate_padding(columnSettingsFromRow, parent_row, column_index, field_name, saved_value);
			const row_value = columnSettingsFromRow[parent_row]?.[row_field_name];
			if (row_value !== undefined && row_value !== '' && row_value !== '0') return row_value; // isset() && ! empty()
		}
		return saved_value;
	},
};
export default migration;
