// ← wp-content/themes/Divi/includes/builder/module/settings/migration/WooTextOG.php: ET_Builder_Module_Settings_Migration_WooTextOG
// (4.14.0, no $version of its own), the WooCommerce Cart Notice's and Add To Cart's old text option group (body_*) as
// their title and field label options. Only data: it runs for those modules, which BINA does not render yet.
import type { Migration, MigrationFields } from '../Migration';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/WooTextOG.php ET_Builder_Module_Settings_Migration_WooTextOG::get_modules 4.27.6
const get_modules = () => ['et_pb_wc_cart_notice', 'et_pb_wc_add_to_cart'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/WooTextOG.php ET_Builder_Module_Settings_Migration_WooTextOG::get_fields 4.27.6
function get_fields(): MigrationFields {
	return {
		// Migration 01: Cart Notice.
		// Text Font, weight & style.
		title_font: { affected_fields: { body_font: ['et_pb_wc_cart_notice'] } },
		title_font_last_edited: { affected_fields: { body_font_last_edited: ['et_pb_wc_cart_notice'] } },
		title_font_tablet: { affected_fields: { body_font_tablet: ['et_pb_wc_cart_notice'] } },
		title_font_phone: { affected_fields: { body_font_phone: ['et_pb_wc_cart_notice'] } },
		// Text Color.
		title_text_color: { affected_fields: { body_text_color: ['et_pb_wc_cart_notice'] } },
		title_text_color_last_edited: { affected_fields: { body_text_color_last_edited: ['et_pb_wc_cart_notice'] } },
		title_text_color_tablet: { affected_fields: { body_text_color_tablet: ['et_pb_wc_cart_notice'] } },
		title_text_color_phone: { affected_fields: { body_text_color_phone: ['et_pb_wc_cart_notice'] } },
		title_text_color__hover_enabled: { affected_fields: { body_text_color__hover_enabled: ['et_pb_wc_cart_notice'] } },
		title_text_color__hover: { affected_fields: { body_text_color__hover: ['et_pb_wc_cart_notice'] } },
		// Text Size.
		title_font_size: { affected_fields: { body_font_size: ['et_pb_wc_cart_notice'] } },
		title_font_size_last_edited: { affected_fields: { body_font_size_last_edited: ['et_pb_wc_cart_notice'] } },
		title_font_size_tablet: { affected_fields: { body_font_size_tablet: ['et_pb_wc_cart_notice'] } },
		title_font_size_phone: { affected_fields: { body_font_size_phone: ['et_pb_wc_cart_notice'] } },
		title_font_size__hover_enabled: { affected_fields: { body_font_size__hover_enabled: ['et_pb_wc_cart_notice'] } },
		title_font_size__hover: { affected_fields: { body_font_size__hover: ['et_pb_wc_cart_notice'] } },
		// Text Letter spacing.
		title_letter_spacing: { affected_fields: { body_letter_spacing: ['et_pb_wc_cart_notice'] } },
		title_letter_spacing_last_edited: { affected_fields: { body_letter_spacing_last_edited: ['et_pb_wc_cart_notice'] } },
		title_letter_spacing_tablet: { affected_fields: { body_letter_spacing_tablet: ['et_pb_wc_cart_notice'] } },
		title_letter_spacing_phone: { affected_fields: { body_letter_spacing_phone: ['et_pb_wc_cart_notice'] } },
		title_letter_spacing__hover_enabled: { affected_fields: { body_letter_spacing__hover_enabled: ['et_pb_wc_cart_notice'] } },
		title_letter_spacing__hover: { affected_fields: { body_letter_spacing__hover: ['et_pb_wc_cart_notice'] } },
		// Text Line height.
		title_line_height: { affected_fields: { body_line_height: ['et_pb_wc_cart_notice'] } },
		title_line_height_last_edited: { affected_fields: { body_line_height_last_edited: ['et_pb_wc_cart_notice'] } },
		title_line_height_tablet: { affected_fields: { body_line_height_tablet: ['et_pb_wc_cart_notice'] } },
		title_line_height_phone: { affected_fields: { body_line_height_phone: ['et_pb_wc_cart_notice'] } },
		title_line_height__hover_enabled: { affected_fields: { body_line_height__hover_enabled: ['et_pb_wc_cart_notice'] } },
		title_line_height__hover: { affected_fields: { body_line_height__hover: ['et_pb_wc_cart_notice'] } },
		// Text horizontal shadow.
		title_text_shadow_style: { affected_fields: { body_text_shadow_style: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_horizontal_length: { affected_fields: { body_text_shadow_horizontal_length: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_horizontal_length_last_edited: { affected_fields: { body_text_shadow_horizontal_length_last_edited: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_horizontal_length_tablet: { affected_fields: { body_text_shadow_horizontal_length_tablet: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_horizontal_length_phone: { affected_fields: { body_text_shadow_horizontal_length_phone: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_horizontal_length__hover_enabled: { affected_fields: { body_text_shadow_horizontal_length__hover_enabled: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_horizontal_length__hover: { affected_fields: { body_text_shadow_horizontal_length__hover: ['et_pb_wc_cart_notice'] } },
		// Text vertical shadow.
		title_text_shadow_vertical_length: { affected_fields: { body_text_shadow_vertical_length: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_vertical_length_last_edited: { affected_fields: { body_text_shadow_vertical_length_last_edited: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_vertical_length_tablet: { affected_fields: { body_text_shadow_vertical_length_tablet: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_vertical_length_phone: { affected_fields: { body_text_shadow_vertical_length_phone: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_vertical_length__hover_enabled: { affected_fields: { body_text_shadow_vertical_length__hover_enabled: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_vertical_length__hover: { affected_fields: { body_text_shadow_vertical_length__hover: ['et_pb_wc_cart_notice'] } },
		// Text Blur strength.
		title_text_shadow_blur_strength: { affected_fields: { body_text_shadow_blur_strength: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_blur_strength_last_edited: { affected_fields: { body_text_shadow_blur_strength_last_edited: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_blur_strength_tablet: { affected_fields: { body_text_shadow_blur_strength_tablet: ['et_pb_wc_cart_notice'] } },
		title_body_text_shadow_blur_strength_phone: { affected_fields: { body_text_shadow_blur_strength_phone: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_blur_strength__hover_enabled: { affected_fields: { body_text_shadow_blur_strength__hover_enabled: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_blur_strength__hover: { affected_fields: { body_text_shadow_blur_strength__hover: ['et_pb_wc_cart_notice'] } },
		// Text Shadow color.
		title_text_shadow_color: { affected_fields: { body_text_shadow_color: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_color_last_edited: { affected_fields: { body_text_shadow_color_last_edited: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_color_tablet: { affected_fields: { body_text_shadow_color_tablet: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_color_phone: { affected_fields: { body_text_shadow_color_phone: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_color__hover_enabled: { affected_fields: { body_text_shadow_color__hover_enabled: ['et_pb_wc_cart_notice'] } },
		title_text_shadow_color__hover: { affected_fields: { body_text_shadow_color__hover: ['et_pb_wc_cart_notice'] } },
		// Migration 01: Add to Cart.
		// Text Font, weight & style.
		field_label_font: { affected_fields: { body_font: ['et_pb_wc_add_to_cart'] } },
		field_label_font_last_edited: { affected_fields: { body_font_last_edited: ['et_pb_wc_add_to_cart'] } },
		field_label_font_tablet: { affected_fields: { body_font_tablet: ['et_pb_wc_add_to_cart'] } },
		field_label_font_phone: { affected_fields: { body_font_phone: ['et_pb_wc_add_to_cart'] } },
		// Text Color.
		field_label_text_color: { affected_fields: { body_text_color: ['et_pb_wc_add_to_cart'] } },
		field_label_text_color_last_edited: { affected_fields: { body_text_color_last_edited: ['et_pb_wc_add_to_cart'] } },
		field_label_text_color_tablet: { affected_fields: { body_text_color_tablet: ['et_pb_wc_add_to_cart'] } },
		field_label_text_color_phone: { affected_fields: { body_text_color_phone: ['et_pb_wc_add_to_cart'] } },
		field_label_text_color__hover_enabled: { affected_fields: { body_text_color__hover_enabled: ['et_pb_wc_add_to_cart'] } },
		field_label_text_color__hover: { affected_fields: { body_text_color__hover: ['et_pb_wc_add_to_cart'] } },
		// Text Size.
		field_label_font_size: { affected_fields: { body_font_size: ['et_pb_wc_add_to_cart'] } },
		field_label_font_size_last_edited: { affected_fields: { body_font_size_last_edited: ['et_pb_wc_add_to_cart'] } },
		field_label_font_size_tablet: { affected_fields: { body_font_size_tablet: ['et_pb_wc_add_to_cart'] } },
		field_label_font_size_phone: { affected_fields: { body_font_size_phone: ['et_pb_wc_add_to_cart'] } },
		field_label_font_size__hover_enabled: { affected_fields: { body_font_size__hover_enabled: ['et_pb_wc_add_to_cart'] } },
		field_label_font_size__hover: { affected_fields: { body_font_size__hover: ['et_pb_wc_add_to_cart'] } },
		// Text Letter spacing.
		field_label_letter_spacing: { affected_fields: { body_letter_spacing: ['et_pb_wc_add_to_cart'] } },
		field_label_letter_spacing_last_edited: { affected_fields: { body_letter_spacing_last_edited: ['et_pb_wc_add_to_cart'] } },
		field_label_letter_spacing_tablet: { affected_fields: { body_letter_spacing_tablet: ['et_pb_wc_add_to_cart'] } },
		field_label_letter_spacing_phone: { affected_fields: { body_letter_spacing_phone: ['et_pb_wc_add_to_cart'] } },
		field_label_letter_spacing__hover_enabled: { affected_fields: { body_letter_spacing__hover_enabled: ['et_pb_wc_add_to_cart'] } },
		field_label_letter_spacing__hover: { affected_fields: { body_letter_spacing__hover: ['et_pb_wc_add_to_cart'] } },
		// Text Line height.
		field_label_line_height: { affected_fields: { body_line_height: ['et_pb_wc_add_to_cart'] } },
		field_label_line_height_last_edited: { affected_fields: { body_line_height_last_edited: ['et_pb_wc_add_to_cart'] } },
		field_label_line_height_tablet: { affected_fields: { body_line_height_tablet: ['et_pb_wc_add_to_cart'] } },
		field_label_line_height_phone: { affected_fields: { body_line_height_phone: ['et_pb_wc_add_to_cart'] } },
		field_label_line_height__hover_enabled: { affected_fields: { body_line_height__hover_enabled: ['et_pb_wc_add_to_cart'] } },
		field_label_line_height__hover: { affected_fields: { body_line_height__hover: ['et_pb_wc_add_to_cart'] } },
		// Text horizontal shadow.
		field_label_text_shadow_style: { affected_fields: { body_text_shadow_style: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_horizontal_length: { affected_fields: { body_text_shadow_horizontal_length: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_horizontal_length_last_edited: { affected_fields: { body_text_shadow_horizontal_length_last_edited: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_horizontal_length_tablet: { affected_fields: { body_text_shadow_horizontal_length_tablet: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_horizontal_length_phone: { affected_fields: { body_text_shadow_horizontal_length_phone: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_horizontal_length__hover_enabled: { affected_fields: { body_text_shadow_horizontal_length__hover_enabled: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_horizontal_length__hover: { affected_fields: { body_text_shadow_horizontal_length__hover: ['et_pb_wc_add_to_cart'] } },
		// Text vertical shadow.
		field_label_text_shadow_vertical_length: { affected_fields: { body_text_shadow_vertical_length: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_vertical_length_last_edited: { affected_fields: { body_text_shadow_vertical_length_last_edited: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_vertical_length_tablet: { affected_fields: { body_text_shadow_vertical_length_tablet: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_vertical_length_phone: { affected_fields: { body_text_shadow_vertical_length_phone: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_vertical_length__hover_enabled: { affected_fields: { body_text_shadow_vertical_length__hover_enabled: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_vertical_length__hover: { affected_fields: { body_text_shadow_vertical_length__hover: ['et_pb_wc_add_to_cart'] } },
		// Text Blur strength.
		field_label_text_shadow_blur_strength: { affected_fields: { body_text_shadow_blur_strength: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_blur_strength_last_edited: { affected_fields: { body_text_shadow_blur_strength_last_edited: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_blur_strength_tablet: { affected_fields: { body_text_shadow_blur_strength_tablet: ['et_pb_wc_add_to_cart'] } },
		field_label_body_text_shadow_blur_strength_phone: { affected_fields: { body_text_shadow_blur_strength_phone: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_blur_strength__hover_enabled: { affected_fields: { body_text_shadow_blur_strength__hover_enabled: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_blur_strength__hover: { affected_fields: { body_text_shadow_blur_strength__hover: ['et_pb_wc_add_to_cart'] } },
		// Text Shadow color.
		field_label_text_shadow_color: { affected_fields: { body_text_shadow_color: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_color_last_edited: { affected_fields: { body_text_shadow_color_last_edited: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_color_tablet: { affected_fields: { body_text_shadow_color_tablet: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_color_phone: { affected_fields: { body_text_shadow_color_phone: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_color__hover_enabled: { affected_fields: { body_text_shadow_color__hover_enabled: ['et_pb_wc_add_to_cart'] } },
		field_label_text_shadow_color__hover: { affected_fields: { body_text_shadow_color__hover: ['et_pb_wc_add_to_cart'] } },
	};
}

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_WooTextOG',
	version: null,
	get_fields,
	get_modules,
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/WooTextOG.php ET_Builder_Module_Settings_Migration_WooTextOG::migrate 4.27.6
	migrate(_wp, _field_name, current_value, _module_slug, saved_value) {
		// Don't migrate empty value.
		if (current_value !== '' && current_value !== '0') return current_value;
		return saved_value;
	},
};
export default migration;
