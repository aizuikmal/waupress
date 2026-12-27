// ← wp-content/themes/Divi/includes/builder/module/settings/migration/UIImprovements.php: ET_Builder_Module_Settings_Migration_UIImprovement
// (3.2), the defaults the UI improvements changed kept as they were: the Testimonial's and Fullwidth Header's background
// layout, the slides' and post sliders' background colors, the Divider's color and visibility.
// (The builder plugin is not active: et_is_builder_plugin_active() is false.)
import type { Migration, MigrationFields } from '../Migration';
import { et_builder_accent_color } from '../../../functions';
import { et_get_option } from '../../../../../epanel/custom_functions';
import { is_admin } from '../../../../../../../../wp-settings';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/UIImprovements.php ET_Builder_Module_Settings_Migration_UIImprovement::get_modules 4.27.6
function get_modules(group = ''): string[] {
	const modules: string[] = [];
	if (['', 'testimonial', 'background_layout', 'version'].includes(group)) modules.push('et_pb_testimonial');
	if (['', 'slide', 'background_color'].includes(group)) modules.push('et_pb_slide');
	if (['', 'post_slider', 'background_color'].includes(group)) modules.push('et_pb_post_slider', 'et_pb_fullwidth_post_slider');
	if (['', 'fullwidth_header', 'background_layout', 'background_color', 'version'].includes(group)) modules.push('et_pb_fullwidth_header');
	if (['', 'divider', 'version'].includes(group)) modules.push('et_pb_divider');
	return modules;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/UIImprovements.php ET_Builder_Module_Settings_Migration_UIImprovement::get_fields 4.27.6
const get_fields = (): MigrationFields => ({
	background_layout: { affected_fields: { background_layout: get_modules('background_layout') } },
	background_color: { affected_fields: { background_color: get_modules('background_color') } },
	color: { affected_fields: { color: get_modules('divider') } },
	show_divider: { affected_fields: { show_divider: get_modules('divider') } },
	_builder_version: { affected_fields: { _builder_version: get_modules('version') } },
});

const VERSION = '3.2';

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_UIImprovement',
	version: VERSION,
	get_fields,
	get_modules: () => get_modules(),
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/UIImprovements.php ET_Builder_Module_Settings_Migration_UIImprovement::migrate 4.27.6
	async migrate(wp, field_name, current_value, module_slug, saved_value, _saved_field_name, attrs) {
		const is_current_value_empty = current_value === '';
		if (is_current_value_empty) {
			// Background Layout
			if (field_name === 'background_layout') {
				// Testimonial
				if (module_slug === 'et_pb_testimonial') current_value = 'dark';
				if (module_slug === 'et_pb_fullwidth_header') current_value = 'light';
			}
			// Background Color
			if (field_name === 'background_color') {
				if (get_modules('slide').includes(module_slug)) {
					current_value = '#ffffff';
					if ((await et_builder_accent_color(wp)) === saved_value) current_value = '#ffffff';
					else current_value = saved_value;
				}
				if (get_modules('post_slider').includes(module_slug)) {
					if (attrs.background_layout === 'light') current_value = '#f5f5f5';
					else current_value = '#2ea3f2';
				}
				// Migrated value cannot be empty string because it'll be filled by default on visual builder.
				// Thus for empty value, use rgba-based transparent white color
				if (get_modules('fullwidth_header').includes(module_slug)) current_value = 'rgba(255, 255, 255, 0)';
			}
			// Divider
			if (get_modules('divider').includes(module_slug)) {
				if (field_name === 'color') current_value = '#ffffff';
				// Divider visibility was automatically set to visible when module customizer for divider visibility is turned on in theme
				// Thus the migration only took effect on theme when module customizer for divider visibility isn't turn on
				const is_theme_module_customizer_unmodified = (await et_get_option(wp, 'et_pb_divider-show_divider', false)) === true;
				if (field_name === 'show_divider' && !is_theme_module_customizer_unmodified) current_value = 'off';
			}
		}
		// Bump _builder_version if migrate() is called for visual builder data retrieval. This needs to be done
		// due to shortcode trimming. Migration originally added with migrating attribute value from a field_name to
		// different field_name in mind. When data is migrated to the same field_name and the value gets trimmed
		// due to it being identical to default value, what ends up happening is unexpected layout change when
		// layout is saved in VB because the builder version remains but the data changed and gets trimmed
		// because it is migrated to default value and it gets migrated again on the next round (due to builder
		// version remains to its original value)
		if (field_name === '_builder_version' && is_admin(wp) && wp.url.pathname.endsWith('/admin-ajax.php')) current_value = VERSION; // DOING_AJAX
		return current_value;
	},
};
export default migration;
