// ← wp-content/themes/Divi/includes/builder/module/settings/migration/Animation.php: ET_Builder_Module_Settings_Migration_Animation
// (3.0.72), the Image and Fullwidth Image modules' legacy `animation` setting as the animation UI's style, direction,
// duration and intensity.
import type { Migration, MigrationFields } from '../Migration';
import { et_global_settings_get_value } from '../../../module-fields';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/Animation.php ET_Builder_Module_Settings_Migration_Animation::get_modules 4.27.6
function get_modules(group = ''): string[] {
	const modules: string[] = [];
	if (['', 'image'].includes(group)) modules.push('et_pb_image', 'et_pb_fullwidth_image');
	return modules;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/Animation.php ET_Builder_Module_Settings_Migration_Animation::get_fields 4.27.6
function get_fields(): MigrationFields {
	return {
		animation_style: { affected_fields: { animation: get_modules('image') }, map: { off: 'none', fade_in: 'fade' } },
		animation_duration: { affected_fields: { animation: get_modules('image') } },
		animation_intensity_slide: { affected_fields: { animation: get_modules('image') } },
		animation_direction: { affected_fields: { animation: get_modules('image') }, map: { off: '', fade_in: 'center', '': 'left' } },
	};
}
const fields = get_fields();
const map_of = (field: string) => fields[field].map as Record<string, string>;

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_Animation',
	version: '3.0.72',
	get_fields,
	get_modules: () => get_modules(),
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/Animation.php ET_Builder_Module_Settings_Migration_Animation::migrate 4.27.6
	async migrate(wp, field_name, current_value, module_slug, saved_value, saved_field_name) {
		// Image & Fullwidth Image modules migration setting
		if (get_modules('image').includes(module_slug)) {
			// Migrate 'animation' attribute value to new animation UI attributes.
			// The following migration setting is basically default value for image module's legacy animation setting
			if (saved_field_name === 'animation') {
				// Image module specific override
				if (module_slug === 'et_pb_image') {
					// Overwrite default animation if global setting is modified via customizer
					const global_animation_direction = await et_global_settings_get_value(wp, 'et_pb_image-animation');
					const default_animation = global_animation_direction && global_animation_direction !== '0' && global_animation_direction !== '' ? global_animation_direction : 'left';
					if (current_value === '') current_value = default_animation;
				}
				// Animation is set to off on legacy animation setting
				const is_animation_off = current_value === 'off';
				// Set animation duration to 500ms
				if (field_name === 'animation_duration' && !is_animation_off) return '500ms';
				// Set animation intensity to 10%
				if (field_name === 'animation_intensity_slide' && !is_animation_off) return '10%';
				// Map animation style to provided configuration, otherwise it is 'slide' style
				if (field_name === 'animation_style') return Object.hasOwn(map_of('animation_style'), current_value) ? map_of('animation_style')[current_value] : 'slide';
				// Map animation direction to provided configuration, otherwise keep current value
				if (field_name === 'animation_direction') return Object.hasOwn(map_of('animation_direction'), current_value) ? map_of('animation_direction')[current_value] : current_value;
			}
		}
		return saved_value;
	},
};
export default migration;
