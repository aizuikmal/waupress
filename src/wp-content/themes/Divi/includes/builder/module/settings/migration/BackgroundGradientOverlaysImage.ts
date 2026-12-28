// ← wp-content/themes/Divi/includes/builder/module/settings/migration/BackgroundGradientOverlaysImage.php:
// ET_Builder_Module_Settings_Migration_BackgroundGradientOverlaysImage (4.15), a gradient that overlaid a parallax image
// turned off (per view: desktop, tablet, phone, hover, sticky), since a gradient and a parallax image no longer combine.
import type { Migration, MigrationFields, Attrs } from '../Migration';
import { et_global_settings_get_value } from '../../../module-fields';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BackgroundGradientOverlaysImage.php ET_Builder_Module_Settings_Migration_BackgroundGradientOverlaysImage::get_modules 4.27.6
function get_modules(attr = ''): string[] {
	const modules: string[] = [];
	// Background.
	if (['', 'module_bg'].includes(attr)) {
		modules.push(
			// Structure Elements.
			'et_pb_column_inner', 'et_pb_column_specialty', 'et_pb_column', 'et_pb_section_fullwidth', 'et_pb_section_specialty', 'et_pb_section', 'et_pb_row_inner', 'et_pb_row',
			// Divi Content Modules.
			'et_pb_accordion_item', 'et_pb_accordion', 'et_pb_audio', 'et_pb_blog', 'et_pb_blurb', 'et_pb_circle_counter', 'et_pb_code', 'et_pb_comments', 'et_pb_contact_field',
			'et_pb_contact_form', 'et_pb_countdown_timer', 'et_pb_counter', 'et_pb_counters', 'et_pb_cta', 'et_pb_divider', 'et_pb_filterable_portfolio', 'et_pb_gallery',
			'et_pb_image', 'et_pb_login', 'et_pb_map', 'et_pb_menu', 'et_pb_number_counter', 'et_pb_portfolio', 'et_pb_post_content', 'et_pb_post_nav', 'et_pb_post_slider',
			'et_pb_post_title', 'et_pb_pricing_table', 'et_pb_pricing_tables', 'et_pb_search', 'et_pb_shop', 'et_pb_sidebar', 'et_pb_signup_custom_field', 'et_pb_signup',
			'et_pb_slide_fullwidth', 'et_pb_slide', 'et_pb_slider', 'et_pb_social_media_follow', 'et_pb_tab', 'et_pb_tabs', 'et_pb_team_member', 'et_pb_testimonial',
			'et_pb_text', 'et_pb_toggle', 'et_pb_video_slider', 'et_pb_video', 'et_pb_fullwidth_code', 'et_pb_fullwidth_header', 'et_pb_fullwidth_image', 'et_pb_fullwidth_map',
			'et_pb_fullwidth_menu', 'et_pb_fullwidth_portfolio', 'et_pb_fullwidth_post_content', 'et_pb_fullwidth_post_slider', 'et_pb_fullwidth_post_title', 'et_pb_fullwidth_slider',
			// WooCommerce Modules.
			'et_pb_wc_add_to_cart', 'et_pb_wc_additional_info', 'et_pb_wc_breadcrumb', 'et_pb_wc_cart_notice', 'et_pb_wc_description', 'et_pb_wc_gallery', 'et_pb_wc_images',
			'et_pb_wc_meta', 'et_pb_wc_price', 'et_pb_wc_rating', 'et_pb_wc_related_products', 'et_pb_wc_reviews', 'et_pb_wc_stock', 'et_pb_wc_tabs', 'et_pb_wc_title', 'et_pb_wc_upsells',
		);
	}
	return modules;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BackgroundGradientOverlaysImage.php ET_Builder_Module_Settings_Migration_BackgroundGradientOverlaysImage::get_fields 4.27.6
const get_fields = (): MigrationFields => ({
	background_color_gradient_overlays_image: { affected_fields: { background_color_gradient_overlays_image: get_modules('module_bg') } },
	background_color_gradient_overlays_image_tablet: { affected_fields: { background_color_gradient_overlays_image_tablet: get_modules('module_bg') } },
	background_color_gradient_overlays_image_phone: { affected_fields: { background_color_gradient_overlays_image_phone: get_modules('module_bg') } },
	background_color_gradient_overlays_image__hover: { affected_fields: { background_color_gradient_overlays_image__hover: get_modules('module_bg') } },
	background_color_gradient_overlays_image__sticky: { affected_fields: { background_color_gradient_overlays_image__sticky: get_modules('module_bg') } },
});

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BackgroundGradientOverlaysImage.php ET_Builder_Module_Settings_Migration_BackgroundGradientOverlaysImage::_get_attr_value 4.27.6
const _get_attr_value = (field_name: string, module_attrs: Attrs) => (Object.hasOwn(module_attrs, field_name) ? module_attrs[field_name] ?? '' : '');

// Each view's affected field: its "Use Gradient", "Overlays Image" and "Parallax" settings.
const VIEWS: Record<string, [string, string, string]> = {
	// Desktop View.
	background_color_gradient_overlays_image: ['use_background_color_gradient', 'background_color_gradient_overlays_image', 'parallax'],
	// Tablet View.
	background_color_gradient_overlays_image_tablet: ['use_background_color_gradient_tablet', 'background_color_gradient_overlays_image_tablet', 'parallax_tablet'],
	// Phone View.
	background_color_gradient_overlays_image_phone: ['use_background_color_gradient_phone', 'background_color_gradient_overlays_image_phone', 'parallax_phone'],
	// Hover Mode.
	background_color_gradient_overlays_image__hover: ['use_background_color_gradient__hover', 'background_color_gradient_overlays_image__hover', 'parallax__hover'],
	// Sticky Mode.
	background_color_gradient_overlays_image__sticky: ['use_background_color_gradient__sticky', 'background_color_gradient_overlays_image__sticky', 'parallax__sticky'],
};

const empty = (v: string | false) => v === false || v === '' || v === '0';

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_BackgroundGradientOverlaysImage',
	version: '4.15',
	get_fields,
	get_modules: () => get_modules(),
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BackgroundGradientOverlaysImage.php ET_Builder_Module_Settings_Migration_BackgroundGradientOverlaysImage::migrate 4.27.6
	// (the switch on the affected field, one case per view, as the VIEWS table)
	async migrate(wp, _to_field_name, affected_field_value, _module_slug, _to_field_value, affected_field_name, module_attrs) {
		// Early exit if affected field ("Use Gradient" or "Parallax") is not "on".
		if (affected_field_value !== 'on') return affected_field_value;
		const default_settings: Record<string, string | false> = {
			use_gradient: 'off',
			overlays_image: await et_global_settings_get_value(wp, 'all_background_gradient_overlays_image'),
			parallax: 'off',
		};
		const old_values = { ...default_settings };
		// Collect the old settings.
		const view = VIEWS[affected_field_name];
		if (!view) return affected_field_value;
		if (module_attrs[affected_field_name] === undefined) return affected_field_value; // ! isset()
		old_values.use_gradient = _get_attr_value(view[0], module_attrs);
		old_values.overlays_image = _get_attr_value(view[1], module_attrs);
		old_values.parallax = _get_attr_value(view[2], module_attrs);
		// If overlays_image aren't defined, pull in global default settings.
		if (empty(old_values.use_gradient)) old_values.use_gradient = default_settings.use_gradient;
		if (empty(old_values.overlays_image)) old_values.overlays_image = default_settings.overlays_image;
		if (empty(old_values.parallax)) old_values.parallax = default_settings.parallax;
		// New value for overlays_image.
		return old_values.use_gradient === 'on' && old_values.overlays_image === 'on' && old_values.parallax === 'on' ? 'off' : affected_field_value;
	},
};
export default migration;
