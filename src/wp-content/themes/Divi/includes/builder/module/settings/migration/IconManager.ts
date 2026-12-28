// ← wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php: ET_Builder_Module_Settings_Migration_IconManager
// (4.13.0), the icon manager: old font icon values as extended ones ("glyph||divi||400"), the Blurb's icon circle, circle
// border and icon size as its image/icon width, padding, background, border and radii, the Toggle's icon settings as its
// open toggle's.
import type { Migration, MigrationFields, Attrs } from '../Migration';
import { migration_state } from '../Migration';
import { et_builder_accent_color } from '../../../functions';
import { et_pb_build_extended_font_icon_value, et_pb_get_font_icon_modules } from '../../../feature/icon-manager/ExtendedFontIcons';

const _responsive_modes_suffixes = ['', '_tablet', '_phone', '__hover', '__hover_enabled', '_last_edited'];
const _responsive_modes = ['', '_tablet', '_phone'];
const _icon_placement_migration_values: Record<string, Record<string, string>> = {
	image_icon_width: { left: '16px', top: '48px' },
	image_icon_custom_padding: { left: '8px|8px|8px|8px|false|false', top: '25px|25px|25px|25px|false|false' },
	border_width_all_image: { left: '2px', top: '3px' },
};
const _circle_border_radii_value = 'on|100%|100%|100%|100%';
const _sticky_suffixes = ['__sticky_enabled', '__sticky'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_get_blurb_modules 4.27.6
const _get_blurb_modules = () => et_pb_get_font_icon_modules('blurb')!;
// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_get_button_modules 4.27.6
const _get_button_modules = () => et_pb_get_font_icon_modules('button')!;
// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_get_overlay_modules 4.27.6
const _get_overlay_modules = () => et_pb_get_font_icon_modules('overlay')!;
// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_get_toggle_modules 4.27.6
const _get_toggle_modules = () => et_pb_get_font_icon_modules('toggle')!;

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_get_blurb_fields 4.27.6
function _get_blurb_fields(maybe_global_presets_migration: boolean): MigrationFields {
	// The order of the array keys and the order of the field names in the values is important when
	// executing the migration logic, since it uses the "return early" principle.
	const migration_options: Record<string, string[]> = maybe_global_presets_migration
		// Migrations rules for the Global Presets migrations case.
		? {
			icon_font_size: ['image_icon_width'],
			border_color_all_image: ['border_color_all_image'],
			border_width_all_image: ['border_width_all_image'],
			font_icon: ['font_icon'],
			image_max_width: ['image_icon_width'],
			circle_border_color: ['border_color_all_image'],
			circle_color: ['image_icon_background_color'],
			use_circle_border: ['border_color_all_image'],
			use_circle: ['image_icon_custom_padding', 'border_color_all_image', 'border_radii_image', 'image_icon_background_color', 'border_width_all_image'],
			icon_placement: ['image_icon_width', 'border_width_all_image'],
		}
		: {
			icon_font_size: ['image_icon_width'],
			border_color_all_image: ['border_color_all_image'],
			border_width_all_image: ['border_width_all_image'],
			font_icon: ['font_icon'],
			image_max_width: ['image_icon_width'],
			circle_border_color: ['border_color_all_image'],
			circle_color: ['image_icon_background_color'],
			use_circle_border: ['border_color_all_image'],
			use_circle: ['border_color_all_image', 'border_radii_image', 'image_icon_background_color', 'border_width_all_image'],
			icon_placement: ['image_icon_width', 'image_icon_custom_padding', 'border_width_all_image'],
		};
	const sticky_options = ['circle_color', 'circle_border_color', 'image_max_width', 'icon_font_size'];
	const result_fields_keys: MigrationFields = {};
	const modes_with_sticky = [..._responsive_modes_suffixes, ..._sticky_suffixes];
	for (const [saved_field_name, field_names] of Object.entries(migration_options)) {
		for (const mode_suffix of modes_with_sticky) {
			const maybe_border_width_all_image_saved_field = saved_field_name === 'border_width_all_image' && ['__hover', '__hover_enabled'].includes(mode_suffix);
			const maybe_use_circle_border_saved_field = saved_field_name === 'use_circle_border' && ['_tablet', '_phone', '__hover', '__hover_enabled', '_last_edited'].includes(mode_suffix);
			const maybe_use_circle_responsive = saved_field_name === 'use_circle' && mode_suffix !== '';
			const maybe_icon_placement_in_hover = saved_field_name === 'icon_placement' && ['__hover', '__hover_enabled'].includes(mode_suffix);
			const maybe_not_sticky_option_when_sticky_mode = _sticky_suffixes.includes(mode_suffix) && !sticky_options.includes(saved_field_name);
			if (maybe_icon_placement_in_hover || maybe_border_width_all_image_saved_field || maybe_use_circle_border_saved_field || maybe_use_circle_responsive || maybe_not_sticky_option_when_sticky_mode) continue;
			for (const field_name of field_names) {
				const affected_fields: Record<string, string[]> = saved_field_name === 'use_circle' ? { [saved_field_name]: _get_blurb_modules() } : { [saved_field_name + mode_suffix]: _get_blurb_modules() };
				// $affected_fields += the field's earlier affected fields (an array union: the new one first)
				const earlier = result_fields_keys[field_name + mode_suffix]?.affected_fields;
				if (earlier && Object.keys(earlier).length) for (const [k, v] of Object.entries(earlier)) if (!Object.hasOwn(affected_fields, k)) affected_fields[k] = v;
				result_fields_keys[field_name + mode_suffix] = { affected_fields };
			}
		}
	}
	return result_fields_keys;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_get_button_fields 4.27.6
function _get_button_fields(): MigrationFields {
	const result_button_fields: MigrationFields = {};
	const button_field_names_for_module: Record<string, string[]> = { et_pb_fullwidth_header: ['button_one_icon', 'button_two_icon'], one_button_modules: ['button_icon'] };
	for (const [field_module, field_names] of Object.entries(button_field_names_for_module)) {
		for (const field_name of field_names) {
			for (const mode_suffix of _responsive_modes) {
				const modules = field_module === 'et_pb_fullwidth_header' ? ['et_pb_fullwidth_header'] : _get_button_modules().filter(m => m !== 'et_pb_fullwidth_header');
				const full_field_name = field_name + mode_suffix;
				result_button_fields[full_field_name] = { affected_fields: { [full_field_name]: modules } };
			}
		}
	}
	return result_button_fields;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_get_overlay_modules_by_suffix 4.27.6
const _get_overlay_modules_by_suffix = (suffix: string) => (suffix === '' ? _get_overlay_modules() : _get_overlay_modules().filter(module => module !== 'et_pb_filterable_portfolio'));

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_get_overlay_fields 4.27.6
function _get_overlay_fields(): MigrationFields {
	const result_overlay_fields: MigrationFields = {};
	for (const mode_suffix of _responsive_modes) {
		const full_field_name = `hover_icon${mode_suffix}`;
		result_overlay_fields[full_field_name] = { affected_fields: { [full_field_name]: _get_overlay_modules_by_suffix(mode_suffix) } };
	}
	return result_overlay_fields;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_get_toggle_fields 4.27.6
function _get_toggle_fields(): MigrationFields {
	const result_overlay_fields: MigrationFields = {};
	for (const toggle_icon_field of ['use_icon_font_size', 'icon_color', 'icon_font_size']) {
		for (const mode_suffix of _responsive_modes_suffixes) {
			if (toggle_icon_field === 'use_icon_font_size' && mode_suffix !== '') continue;
			const full_field_name = toggle_icon_field + mode_suffix;
			result_overlay_fields[`open_${full_field_name}`] = { affected_fields: { [full_field_name]: _get_toggle_modules() } };
		}
	}
	return result_overlay_fields;
}

// The migrate() call's parameters (_init_params()) and the helpers that read them.
type Params = { field_name: string; current_value: string; saved_value: string; saved_field_name: string; attrs: Attrs };
const empty = (v: string | undefined) => v === undefined || v === '' || v === '0';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_maybe_on 4.27.6
const _maybe_on = (p: Params, attr_name: string) => !empty(p.attrs[attr_name]) && p.attrs[attr_name] === 'on';
// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_field_name_contains 4.27.6
const _field_name_contains = (p: Params, attr_name: string) => p.field_name.includes(attr_name);
// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_saved_name_contains 4.27.6
const _saved_name_contains = (p: Params, attr_name: string) => p.saved_field_name.includes(attr_name);

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_get_field_suffix 4.27.6
function _get_field_suffix(p: Params, use_sticky_suffixes = false): string {
	const suffixes = use_sticky_suffixes ? [..._sticky_suffixes, ..._responsive_modes_suffixes.slice().reverse()] : _responsive_modes_suffixes.slice().reverse();
	suffixes.pop();
	for (const suffix of suffixes) if (_field_name_contains(p, suffix)) return suffix;
	return '';
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_get_field_name_without_suffix 4.27.6
const _get_field_name_without_suffix = (p: Params) => { const suffix = _get_field_suffix(p); return suffix === '' ? p.field_name : p.field_name.replaceAll(suffix, ''); };

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_maybe_service_or_sticky_field 4.27.6
function _maybe_service_or_sticky_field(p: Params): boolean {
	const service_suffixes = [..._sticky_suffixes, '__hover_enabled', '_last_edited'];
	return service_suffixes.includes(_get_field_suffix(p, true)) && !empty(p.current_value);
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_get_attr 4.27.6
const _get_attr = (p: Params, attr_name: string) => (!empty(p.attrs[attr_name]) ? p.attrs[attr_name]! : '');

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_migrate_icon_placement 4.27.6
// (a placement without a value returns null: leave the attribute as it is)
function _migrate_icon_placement(p: Params, for_empty_current_value = ''): string | null {
	const result_values: Record<string, string> = { ...(_icon_placement_migration_values[_get_field_name_without_suffix(p)] ?? {}) };
	result_values[''] = for_empty_current_value;
	const current_icon_placement_value = _get_attr(p, `icon_placement${_get_field_suffix(p)}`);
	if (_get_field_suffix(p) === '' || !empty(current_icon_placement_value)) return result_values[current_icon_placement_value] ?? null;
	return '';
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_migrate_background_color_with_circle_color 4.27.6
async function _migrate_background_color_with_circle_color(wp: Parameters<Migration['migrate']>[0], p: Params): Promise<string> {
	if (empty(p.current_value) && _get_field_suffix(p) === '') return et_builder_accent_color(wp);
	return p.current_value;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_migrate_font_icon 4.27.6
async function _migrate_font_icon(wp: Parameters<Migration['migrate']>[0], p: Params): Promise<string> {
	if (empty(p.current_value)) return '';
	return et_pb_build_extended_font_icon_value(wp, p.current_value);
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_blurb_post_attrs_migration 4.27.6
async function _blurb_post_attrs_migration(wp: Parameters<Migration['migrate']>[0], p: Params): Promise<string | null> {
	// Determine the conditions for the migration of various options.
	const is_icon_mode = _maybe_on(p, 'use_icon');
	const maybe_set_border_color_all_image_as_is = !is_icon_mode && _field_name_contains(p, 'border_color_all_image') && !empty(p.attrs[p.field_name]);
	const migrate_font_icon = is_icon_mode && _field_name_contains(p, 'font_icon') && !_field_name_contains(p, '__hover_enabled') && !_field_name_contains(p, '_last_edited');
	const migrate_border_radii_image = is_icon_mode && _field_name_contains(p, 'border_radii_image') && _maybe_on(p, 'use_circle');
	const migrate_image_icon_custom_padding = is_icon_mode && _field_name_contains(p, 'image_icon_custom_padding') && _maybe_on(p, 'use_circle');
	const migrate_border_width_all_image_as_is = _field_name_contains(p, 'border_width_all_image') && _saved_name_contains(p, 'border_width_all_image');
	const migrate_border_width_all_image_with_circle_border = is_icon_mode && _field_name_contains(p, 'border_width_all_image') && _maybe_on(p, 'use_circle') && _maybe_on(p, 'use_circle_border');
	const migrate_border_color_all_image = !maybe_set_border_color_all_image_as_is && is_icon_mode && _field_name_contains(p, 'border_color_all_image') && _maybe_on(p, 'use_circle') && _maybe_on(p, 'use_circle_border');
	const migrate_image_icon_width_with_circle = is_icon_mode && _field_name_contains(p, 'image_icon_width') && _saved_name_contains(p, 'icon_placement') && _maybe_on(p, 'use_circle');
	const migrate_icon_font_size_as_is = is_icon_mode && _field_name_contains(p, 'image_icon_width') && _saved_name_contains(p, 'icon_font_size') && !empty(p.current_value);
	const migrate_background_color_with_circle_color = is_icon_mode && _field_name_contains(p, 'image_icon_background_color') && _saved_name_contains(p, 'circle_color') && _maybe_on(p, 'use_circle');
	const maybe_return_default_accent_color_for_default_border = empty(_get_attr(p, 'circle_border_color')) && empty(_get_attr(p, `circle_border_color${_get_field_suffix(p)}`))
		&& empty(_get_attr(p, 'border_color_all_image')) && empty(_get_attr(p, `border_color_all_image${_get_field_suffix(p)}`));
	const migrate_image_max_width_as_is = !is_icon_mode && _field_name_contains(p, 'image_icon_width') && _saved_name_contains(p, 'image_max_width');

	if (_maybe_service_or_sticky_field(p)) return p.current_value;
	if (maybe_set_border_color_all_image_as_is && !empty(p.saved_value)) return p.saved_value;
	if (migrate_icon_font_size_as_is) return p.current_value;
	if (migrate_background_color_with_circle_color) return _migrate_background_color_with_circle_color(wp, p);
	if (migrate_image_icon_width_with_circle) return _migrate_icon_placement(p);
	if (migrate_border_color_all_image && maybe_return_default_accent_color_for_default_border) return et_builder_accent_color(wp);
	if (migrate_font_icon) return _migrate_font_icon(wp, p);
	if (migrate_border_radii_image) return _circle_border_radii_value;
	if (migrate_image_icon_custom_padding) return _migrate_icon_placement(p);
	if (migrate_border_width_all_image_with_circle_border) return _migrate_icon_placement(p, _icon_placement_migration_values.border_width_all_image.top);
	if (migrate_border_width_all_image_as_is && is_icon_mode) return Object.values(_icon_placement_migration_values.border_width_all_image).includes(p.saved_value) ? p.saved_value : '';
	if (migrate_border_color_all_image) return p.current_value;
	if (migrate_image_max_width_as_is) return p.current_value;
	return p.saved_value;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_blurb_global_presets_attrs_migration 4.27.6
async function _blurb_global_presets_attrs_migration(wp: Parameters<Migration['migrate']>[0], p: Params): Promise<string | null> {
	// Determine the conditions for the migration of various options.
	const migrate_font_icon = _field_name_contains(p, 'font_icon') && !_field_name_contains(p, '__hover_enabled') && !_field_name_contains(p, '_last_edited');
	const migrate_border_radii_image = _field_name_contains(p, 'border_radii_image') && _maybe_on(p, 'use_circle');
	const migrate_image_icon_custom_padding = _field_name_contains(p, 'image_icon_custom_padding') && _maybe_on(p, 'use_circle');
	const migrate_border_width_all_image_as_is = _field_name_contains(p, 'border_width_all_image') && _saved_name_contains(p, 'border_width_all_image');
	const migrate_border_width_all_image_with_circle_border = !migrate_border_width_all_image_as_is && _field_name_contains(p, 'border_width_all_image') && _maybe_on(p, 'use_circle') && _maybe_on(p, 'use_circle_border');
	const migrate_no_border_width_all_image_field = !migrate_border_width_all_image_with_circle_border && _field_name_contains(p, 'border_width_all_image') && _maybe_on(p, 'use_circle');
	const migrate_border_color_all_image = _field_name_contains(p, 'border_color_all_image') && _maybe_on(p, 'use_circle') && _maybe_on(p, 'use_circle_border');
	const migrate_image_icon_width_with_circle = _field_name_contains(p, 'image_icon_width') && _saved_name_contains(p, 'icon_placement') && _maybe_on(p, 'use_circle');
	const migrate_icon_font_size_as_is = _field_name_contains(p, 'image_icon_width') && _saved_name_contains(p, 'icon_font_size') && !empty(p.current_value);
	const migrate_background_color_with_circle_color = _field_name_contains(p, 'image_icon_background_color') && _saved_name_contains(p, 'circle_color') && _maybe_on(p, 'use_circle');
	const migrate_default_background_color = !migrate_background_color_with_circle_color && _field_name_contains(p, 'image_icon_background_color') && _maybe_on(p, 'use_circle');
	const maybe_return_accent_color_for_default_border = empty(p.attrs[`circle_border_color${_get_field_suffix(p)}`]) && ['', '_tablet', '_phone', '__hover'].includes(_get_field_suffix(p));
	const migrate_circle_border_color_as_is = _field_name_contains(p, 'border_color_all_image') && _saved_name_contains(p, 'circle_border_color') && !empty(p.current_value);
	const migrate_image_max_width_as_is = _field_name_contains(p, 'image_icon_width') && _saved_name_contains(p, 'image_max_width');

	if (_maybe_service_or_sticky_field(p)) return p.current_value;
	if (migrate_icon_font_size_as_is) return p.current_value;
	if (migrate_default_background_color) return et_builder_accent_color(wp);
	if (migrate_background_color_with_circle_color) return _migrate_background_color_with_circle_color(wp, p);
	if (migrate_image_icon_width_with_circle) return _migrate_icon_placement(p);
	if (migrate_border_color_all_image && maybe_return_accent_color_for_default_border) return et_builder_accent_color(wp);
	if (migrate_font_icon) return _migrate_font_icon(wp, p);
	if (migrate_border_radii_image) return _circle_border_radii_value;
	if (migrate_image_icon_custom_padding) return _migrate_icon_placement(p, _icon_placement_migration_values.image_icon_custom_padding.top);
	if (migrate_border_width_all_image_with_circle_border) return _migrate_icon_placement(p, _icon_placement_migration_values.border_width_all_image.top);
	if (migrate_no_border_width_all_image_field) return Object.values(_icon_placement_migration_values.border_width_all_image).includes(p.saved_value) ? p.saved_value : '';
	if (migrate_border_color_all_image || migrate_circle_border_color_as_is) return p.current_value;
	if (migrate_image_max_width_as_is) return p.current_value;
	return p.saved_value;
}

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_IconManager',
	version: '4.13.0',
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::get_fields 4.27.6
	get_fields: wp => ({ ..._get_blurb_fields(migration_state(wp).maybe_global_presets_migration), ..._get_button_fields(), ..._get_overlay_fields(), ..._get_toggle_fields() }),
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::get_modules 4.27.6
	get_modules: () => [..._get_blurb_modules(), ..._get_overlay_modules(), ..._get_button_modules(), ..._get_toggle_modules()],
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::migrate 4.27.6
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/IconManager.php ET_Builder_Module_Settings_Migration_IconManager::_init_params 4.27.6
	async migrate(wp, field_name, current_value, module_slug, saved_value, saved_field_name, attrs) {
		// Initialize migration params from received args.
		const p: Params = { field_name, current_value, saved_value, saved_field_name, attrs };
		// For the non Blurb modules we only migarte `font_icon` option.
		if (!_get_blurb_modules().includes(module_slug)) {
			// Simple migrate filed names for toggle icons.
			if (_get_toggle_modules().includes(module_slug)) return current_value;
			return _migrate_font_icon(wp, p);
		}
		// Run different scripts depending on the type of migration.
		return migration_state(wp).maybe_global_presets_migration ? _blurb_global_presets_attrs_migration(wp, p) : _blurb_post_attrs_migration(wp, p);
	},
};
export default migration;
