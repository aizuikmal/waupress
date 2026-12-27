// ← wp-content/themes/Divi/includes/builder/module/settings/migration/OptionsHarmony2.php: ET_Builder_Module_Settings_Migration_OptionsHarmony2
// (3.23), the form fields' settings harmonized (background, focus and text colors, fonts, text shadows as form_field_*),
// the Image's "always center on mobile" as its tablet alignment, the Pricing Tables' excluded color and centered list items.
import type { Migration, MigrationFields } from '../Migration';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/OptionsHarmony2.php ET_Builder_Module_Settings_Migration_OptionsHarmony2::get_modules 4.27.6
function get_modules(attr = ''): string[] {
	const modules: string[] = [];
	// Comments.
	if (['', 'comments'].includes(attr)) modules.push('et_pb_comments');
	// Contact Form.
	if (['', 'contact_form'].includes(attr)) modules.push('et_pb_contact_form');
	// Contact Form Field.
	if (['', 'contact_form_field'].includes(attr)) modules.push('et_pb_contact_field');
	// Email Optin.
	if (['', 'email_optin'].includes(attr)) modules.push('et_pb_signup');
	// Email Optin Custom Field.
	if (['', 'email_optin_field'].includes(attr)) modules.push('et_pb_signup_custom_field');
	// Image.
	if (['', 'image'].includes(attr)) modules.push('et_pb_image');
	// Login.
	if (['', 'login'].includes(attr)) modules.push('et_pb_login');
	// Search.
	if (['', 'search'].includes(attr)) modules.push('et_pb_search');
	// Pricing Table.
	if (['', 'pricing_tables'].includes(attr)) modules.push('et_pb_pricing_tables');
	if (['', 'pricing_table'].includes(attr)) modules.push('et_pb_pricing_table');
	// Form BG Color options group.
	if (attr === 'form_bg_color') modules.push('et_pb_comments', 'et_pb_contact_form');
	// Form BG Color options group.
	if (attr === 'field_bg_color') modules.push('et_pb_signup_custom_field', 'et_pb_contact_field');
	// Form BG Color options group.
	if (['focus_bg_color', 'text_shadow'].includes(attr)) modules.push('et_pb_signup', 'et_pb_login');
	return modules;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/OptionsHarmony2.php ET_Builder_Module_Settings_Migration_OptionsHarmony2::get_fields 4.27.6
function get_fields(): MigrationFields {
	const search = (name: string) => ({ affected_fields: { [name]: get_modules('search') } });
	const shadow = (suffix: string) => ({ affected_fields: { [`fields_text_shadow_${suffix}`]: get_modules('text_shadow'), [`input_text_shadow_${suffix}`]: get_modules('search') } });
	return {
		// Form Field BG Color.
		form_field_background_color: { affected_fields: { form_background_color: get_modules('form_bg_color'), field_background_color: get_modules('field_bg_color') } },
		form_field_background_color__hover_enabled: { affected_fields: { form_background_color__hover_enabled: get_modules('contact_form'), field_background_color__hover_enabled: get_modules('contact_form_field') } },
		form_field_background_color__hover: { affected_fields: { form_background_color__hover: get_modules('contact_form'), field_background_color__hover: get_modules('contact_form_field') } },
		// Form Field Focus BG Color.
		form_field_focus_background_color: { affected_fields: { focus_background_color: get_modules('focus_bg_color') } },
		form_field_focus_background_color__hover_enabled: { affected_fields: { focus_background_color__hover_enabled: get_modules('login') } },
		form_field_focus_background_color__hover: { affected_fields: { focus_background_color__hover: get_modules('login') } },
		// Form Field Focus Text Color.
		form_field_focus_text_color: { affected_fields: { focus_text_color: get_modules('focus_bg_color') } },
		form_field_focus_text_color__hover_enabled: { affected_fields: { focus_text_color__hover_enabled: get_modules('login') } },
		form_field_focus_text_color__hover: { affected_fields: { focus_text_color__hover: get_modules('login') } },
		// Form Field Font.
		form_field_text_color: search('input_text_color'),
		form_field_text_color__hover_enabled: search('input_text_color__hover_enabled'),
		form_field_text_color__hover: search('input_text_color__hover'),
		form_field_font: search('input_font'),
		form_field_text_align: search('input_text_align'),
		form_field_font_size: search('input_font_size'),
		form_field_font_size_last_edited: search('input_font_size_last_edited'),
		form_field_font_size_tablet: search('input_font_size_tablet'),
		form_field_font_size_phone: search('input_font_size_phone'),
		form_field_font_size__hover_enabled: search('input_font_size__hover_enabled'),
		form_field_font_size__hover: search('input_font_size__hover'),
		form_field_letter_spacing: search('input_letter_spacing'),
		form_field_letter_spacing_last_edited: search('input_letter_spacing_last_edited'),
		form_field_letter_spacing_tablet: search('input_letter_spacing_tablet'),
		form_field_letter_spacing_phone: search('input_letter_spacing_phone'),
		form_field_letter_spacing__hover_enabled: search('input_letter_spacing__hover_enabled'),
		form_field_letter_spacing__hover: search('input_letter_spacing__hover'),
		form_field_line_height: search('input_line_height'),
		form_field_line_height_last_edited: search('input_line_height_last_edited'),
		form_field_line_height_tablet: search('input_line_height_tablet'),
		form_field_line_height_phone: search('input_line_height_phone'),
		form_field_line_height__hover_enabled: search('input_line_height__hover_enabled'),
		form_field_line_height__hover: search('input_line_height__hover'),
		// Form Field Text Shadow.
		form_field_text_shadow_horizontal_length: shadow('horizontal_length'),
		form_field_text_shadow_horizontal_length__hover_enabled: shadow('horizontal_length__hover_enabled'),
		form_field_text_shadow_horizontal_length__hover: shadow('horizontal_length__hover'),
		form_field_text_shadow_vertical_length: shadow('vertical_length'),
		form_field_text_shadow_vertical_length__hover_enabled: shadow('vertical_length__hover_enabled'),
		form_field_text_shadow_vertical_length__hover: shadow('vertical_length__hover'),
		form_field_text_shadow_blur_strength: shadow('blur_strength'),
		form_field_text_shadow_blur_strength__hover_enabled: shadow('blur_strength__hover_enabled'),
		form_field_text_shadow_blur_strength__hover: shadow('blur_strength__hover'),
		form_field_text_shadow_color: shadow('color'),
		form_field_text_shadow_color__hover_enabled: shadow('color__hover_enabled'),
		form_field_text_shadow_color__hover: shadow('color__hover'),
		form_field_text_shadow_style: shadow('style'),
		// Image.
		align_last_edited: { affected_fields: { always_center_on_mobile: get_modules('image') } },
		align_tablet: { affected_fields: { always_center_on_mobile: get_modules('image') } },
		// Price Excluded Color.
		excluded_text_color: { affected_fields: { pricing_item_excluded_color: get_modules('pricing_table') } },
		excluded_text_color__hover_enabled: { affected_fields: { pricing_item_excluded_color__hover_enabled: get_modules('pricing_table') } },
		excluded_text_color__hover: { affected_fields: { pricing_item_excluded_color__hover: get_modules('pricing_table') } },
		// Price Excluded Color.
		body_text_align: { affected_fields: { center_list_items: get_modules('pricing_tables') } },
	};
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/OptionsHarmony2.php ET_Builder_Module_Settings_Migration_OptionsHarmony2::get_form_field_text_shadow 4.27.6
function get_form_field_text_shadow(field_name = ''): string {
	const text_shadow_properties: Record<string, string> = {
		form_field_text_shadow_style: 'fields_text_shadow_style',
		form_field_text_shadow_horizontal_length: 'fields_text_shadow_horizontal_length',
		form_field_text_shadow_horizontal_length__hover_enabled: 'fields_text_shadow_horizontal_length__hover_enabled',
		form_field_text_shadow_horizontal_length__hover: 'fields_text_shadow_horizontal_length__hover',
		form_field_text_shadow_vertical_length: 'fields_text_shadow_vertical_length',
		form_field_text_shadow_vertical_length__hover_enabled: 'fields_text_shadow_vertical_length__hover_enabled',
		form_field_text_shadow_vertical_length__hover: 'fields_text_shadow_vertical_length__hover',
		form_field_text_shadow_blur_strength: 'fields_text_shadow_blur_strength',
		form_field_text_shadow_blur_strength__hover: 'fields_text_shadow_blur_strength__hover',
		form_field_text_shadow_blur_strength__hover_enabled: 'fields_text_shadow_blur_strength__hover_enabled',
		form_field_text_shadow_color: 'fields_text_shadow_color',
		form_field_text_shadow_color__hover_enabled: 'fields_text_shadow_color__hover_enabled',
		form_field_text_shadow_color__hover: 'fields_text_shadow_color__hover',
	};
	return text_shadow_properties[field_name] ?? '';
}

const empty = (v: string) => v === '' || v === '0';

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_OptionsHarmony2',
	version: '3.23',
	get_fields,
	get_modules: () => get_modules(),
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/OptionsHarmony2.php ET_Builder_Module_Settings_Migration_OptionsHarmony2::migrate 4.27.6
	migrate(_wp, field_name, current_value, module_slug, saved_value, _saved_field_name, attrs) {
		// Migrate Email Optin fields text shadow. There is a conflict on Fields & Email Optin. There
		// are two different Text Shadow settings. The first one under Fields settings, the second one
		// under Field Text. In the process, the second one has higher priority than the first one. And
		// it has the same prefix with current form field. So, we need to check if saved value (2nd) is
		// exist and not empty, return it and no need to migrate.
		if (module_slug === 'et_pb_signup') {
			const text_shadow_property_name = get_form_field_text_shadow(field_name);
			if (text_shadow_property_name !== '') {
				// If form_field_text_shadow_style value is not 'none', we need to return current saved
				// value or 2nd text shadow settings value (Field Text).
				const form_field_text_shadow_style = attrs.form_field_text_shadow_style ?? '';
				if (form_field_text_shadow_style !== '' && form_field_text_shadow_style !== 'none') return saved_value;
				return current_value;
			}
		}
		// Migrate Always Center Image on Mobile field as Image Alignment. If current value is
		// 'off', there is nothing we need to do here. But, if it's 'on', we need to set value
		// for align_tablet and align_last_edited.
		if (module_slug === 'et_pb_image') {
			// If always_center_on_mobile is on (the current value is ''), we need to set last
			// edited value as 'on|desktop'.
			if (field_name === 'align_last_edited' && current_value !== 'off') return 'on|desktop';
			// If always_center_on_mobile is on (the current value is ''), we need to set align
			// tablet value as center.
			else if (field_name === 'align_tablet' && current_value !== 'off') return 'center';
			return saved_value;
		}
		// Migrate Center List Items as Body Tetx Alignment. If current value is 'off', there is
		// nothing we need to do here. But, if it's 'on', we need to set value for body_text_align
		// as 'center'.
		if (module_slug === 'et_pb_pricing_tables') {
			// If center_list_items is on (the current value is 'on'), we need to set body text
			// align value as 'center'. However, only do this if current $saved_value is empty
			// because body_text_align has higher priority than center_list_items.
			if (field_name === 'body_text_align' && current_value === 'on' && empty(saved_value)) return 'center';
			return saved_value;
		}
		// Don't migrate empty value.
		if (!empty(current_value)) return current_value;
		return saved_value;
	},
};
export default migration;
