// ← wp-content/themes/Divi/includes/builder/module/settings/migration/BorderOptions.php: ET_Builder_Module_Settings_Migration_BorderOptions
// (3.0.87), the old border settings (use_border_color with a width, style and color; the border radii; the focus border)
// as the border options' "all sides" values and radii.
import type { Migration, MigrationFields } from '../Migration';
import { is_numeric } from '../../../frontend-builder/theme-builder/theme-builder';

// public $defaults: the old border defaults per module group.
const defaults: Record<string, Record<string, string>> = {
	all_modules: { width: '0px', color: '#ffffff', style: 'solid' },
	post_based: { width: '1px' },
	toggles_and_tabs: { width: '1px', color: '#d9d9d9', style: 'solid' },
	et_pb_contact_form: { width: '1px' },
	et_pb_contact_field: { width: '14px', color: '#bbb' },
	et_pb_blog: { width: '1px', color: '#d8d8d8', style: 'solid' },
	et_pb_signup: { width: '1px' },
};

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BorderOptions.php ET_Builder_Module_Settings_Migration_BorderOptions::_get_border_style_default 4.27.6
function _get_border_style_default(module_slug: string, field_name: string): string {
	field_name = field_name.replaceAll('border_', '');
	let default_key = 'all_modules';
	const toggles_and_tabs = ['et_pb_toggle', 'et_pb_accordion', 'et_pb_accordion_item', 'et_pb_tabs'];
	const post_based = ['et_pb_portfolio', 'et_pb_filterable_portfolio', 'et_pb_gallery'];
	if (toggles_and_tabs.includes(module_slug)) default_key = 'toggles_and_tabs';
	else if (post_based.includes(module_slug)) default_key = 'post_based';
	else if (defaults[module_slug]?.[field_name] !== undefined) default_key = module_slug;
	return defaults[default_key]?.[field_name] ?? defaults.all_modules[field_name];
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BorderOptions.php ET_Builder_Module_Settings_Migration_BorderOptions::get_modules 4.27.6
function get_modules(group = ''): string[] {
	const modules: string[] = [];
	if (['', 'border'].includes(group)) {
		modules.push('et_pb_accordion', 'et_pb_audio', 'et_pb_counters', 'et_pb_blog', 'et_pb_blurb', 'et_pb_cta', 'et_pb_comments', 'et_pb_contact_form', 'et_pb_contact_field',
			'et_pb_signup', 'et_pb_image', 'et_pb_login', 'et_pb_number_counter', 'et_pb_team_member', 'et_pb_post_nav', 'et_pb_post_title', 'et_pb_pricing_tables', 'et_pb_tabs',
			'et_pb_testimonial', 'et_pb_text', 'et_pb_toggle', 'et_pb_fullwidth_image', 'et_pb_fullwidth_post_title', 'et_pb_filterable_portfolio', 'et_pb_gallery', 'et_pb_portfolio');
	}
	if (['', 'border_fullwidth'].includes(group)) modules.push('et_pb_blog');
	if (['', 'image_border'].includes(group)) modules.push('et_pb_fullwidth_portfolio');
	if (['', 'border_radius'].includes(group)) modules.push('et_pb_counters');
	if (['', 'input_border_radius'].includes(group)) modules.push('et_pb_contact_form', 'et_pb_contact_field', 'et_pb_comments');
	if (['', 'portrait_border_radius'].includes(group)) modules.push('et_pb_testimonial');
	if (['', 'use_focus_border_color'].includes(group)) modules.push('et_pb_login', 'et_pb_signup');
	if (['', 'link_shape'].includes(group)) modules.push('et_pb_social_media_follow');
	return [...new Set(modules)]; // array_unique()
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BorderOptions.php ET_Builder_Module_Settings_Migration_BorderOptions::get_fields 4.27.6
const get_fields = (): MigrationFields => ({
	border_color_all: { affected_fields: { use_border_color: get_modules('border'), border_color: get_modules('border') } },
	border_width_all: { affected_fields: { border_width: get_modules('border') } },
	border_style_all: { affected_fields: { border_style: get_modules('border') } },
	border_color_all_fullwidth: { affected_fields: { use_border_color: get_modules('border_fullwidth'), border_color: get_modules('border_fullwidth') } },
	border_width_all_fullwidth: { affected_fields: { border_width: get_modules('border_fullwidth') } },
	border_style_all_fullwidth: { affected_fields: { border_style: get_modules('border_fullwidth') } },
	// migrate module image borders
	border_color_all_image: { affected_fields: { use_border_color: get_modules('image_border'), border_color: get_modules('image_border') } },
	border_width_all_image: { affected_fields: { border_width: get_modules('image_border') } },
	border_style_all_image: { affected_fields: { border_style: get_modules('image_border') } },
	// migrate focus border color
	border_color_all_fields_focus: { affected_fields: { use_focus_border_color: get_modules('use_focus_border_color'), use_border_color: get_modules('use_focus_border_color'),
		focus_border_color: get_modules('use_focus_border_color') } },
	border_width_all_fields_focus: { affected_fields: { use_focus_border_color: get_modules('use_focus_border_color') } },
	border_style_all_fields_focus: { affected_fields: { use_focus_border_color: get_modules('use_focus_border_color') } },
	border_radii: { affected_fields: { border_radius: get_modules('border_radius'), input_border_radius: get_modules('input_border_radius'), link_shape: get_modules('link_shape') } },
	border_radii_portrait: { affected_fields: { portrait_border_radius: get_modules('portrait_border_radius') } },
});

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BorderOptions.php ET_Builder_Module_Settings_Migration_BorderOptions::migrate_border_radius 4.27.6
function migrate_border_radius(radius_value: string): string {
	const value = is_numeric(radius_value) ? `${radius_value}px` : radius_value;
	return `on|${[value, value, value, value].join('|')}`;
}

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_BorderOptions',
	version: '3.0.87',
	get_fields,
	get_modules: () => get_modules(),
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BorderOptions.php ET_Builder_Module_Settings_Migration_BorderOptions::migrate 4.27.6
	migrate(_wp, field_name, current_value, module_slug, saved_value, saved_field_name, attrs) {
		// Border Radius setting migration setting
		if (get_modules('border_radius').includes(module_slug)) {
			if (saved_field_name === 'border_radius') return migrate_border_radius(current_value);
		}
		if (get_modules('input_border_radius').includes(module_slug)) {
			if (saved_field_name === 'input_border_radius') return migrate_border_radius(current_value);
		}
		if (get_modules('portrait_border_radius').includes(module_slug)) {
			if (saved_field_name === 'portrait_border_radius') {
				if (current_value !== '' && current_value !== '0') return migrate_border_radius(current_value); // ! empty()
			}
		}
		if (get_modules('link_shape').includes(module_slug)) {
			if (saved_field_name === 'link_shape') {
				if (current_value === 'circle') return 'on|100%|100%|100%|100%';
			}
		}
		const focus_fields = ['border_width_all_fields_focus', 'border_style_all_fields_focus', 'border_color_all_fields_focus'];
		if (focus_fields.includes(field_name) && get_modules('use_focus_border_color').includes(module_slug)) {
			if (saved_field_name !== 'use_focus_border_color') return saved_value;
			if (attrs.use_focus_border_color === 'on') {
				switch (field_name) {
					case 'border_width_all_fields_focus': current_value = '1px'; break;
					case 'border_style_all_fields_focus': current_value = 'solid'; break;
					case 'border_color_all_fields_focus': {
						let color = '#ffffff';
						if (attrs.focus_border_color !== undefined) color = attrs.focus_border_color;
						current_value = color;
						break;
					}
					default: current_value = '';
				}
				return current_value;
			}
		}
		if (['border_width', 'border_style', 'border_color'].includes(saved_field_name)) {
			if (attrs.use_border_color === 'on') {
				if (current_value === '' || current_value === 'default') current_value = _get_border_style_default(module_slug, saved_field_name);
				return current_value;
			}
			return '';
		}
		return saved_value;
	},
};
export default migration;
