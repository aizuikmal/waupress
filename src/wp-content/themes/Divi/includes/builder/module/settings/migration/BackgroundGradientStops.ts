// ← wp-content/themes/Divi/includes/builder/module/settings/migration/BackgroundGradientStops.php:
// ET_Builder_Module_Settings_Migration_BackgroundGradientStops (4.16), the gradients' start and end colors and positions
// as gradient stops ("color position|color position"), and the "radial" gradient type as "circular", for the module
// backgrounds, the buttons and the Fullwidth Header's two buttons, in every view.
//
// PHP spells out its 70 fields and the 35 cases of migrateGradientStops(); they follow one pattern, built here: per view
// (desktop, tablet, phone, hover, sticky) the background's, the button's, button one's and button two's field, then the
// background's for the three columns of a row (_1, _2, _3); a view reads its own old setting, else the views it inherits
// from (tablet: desktop; phone: tablet, then desktop; hover and sticky: desktop).
import type { Migration, MigrationFields, Attrs } from '../Migration';
import { module_slugs } from '../../../class-et-builder-element';
import { et_global_settings_get_value } from '../../../module-fields';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BackgroundGradientStops.php ET_Builder_Module_Settings_Migration_BackgroundGradientStops::get_modules 4.27.6
function get_modules(attr = ''): string[] {
	const all_module_slugs = module_slugs; // ET_Builder_Element::get_all_module_slugs()
	let modules: string[] = [];
	const module_bg = [
		// Structure Elements.
		'et_pb_column_inner', 'et_pb_column_specialty', 'et_pb_column', 'et_pb_section_fullwidth', 'et_pb_section_specialty', 'et_pb_section', 'et_pb_row_inner', 'et_pb_row',
		// Divi Content Modules.
		'et_pb_accordion_item', 'et_pb_accordion', 'et_pb_audio', 'et_pb_blog', 'et_pb_blurb', 'et_pb_circle_counter', 'et_pb_code', 'et_pb_comments', 'et_pb_contact_field',
		'et_pb_contact_form', 'et_pb_countdown_timer', 'et_pb_counter', 'et_pb_counters', 'et_pb_cta', 'et_pb_divider', 'et_pb_filterable_portfolio', 'et_pb_gallery', 'et_pb_icon',
		'et_pb_image', 'et_pb_login', 'et_pb_map', 'et_pb_menu', 'et_pb_number_counter', 'et_pb_portfolio', 'et_pb_post_content', 'et_pb_post_nav', 'et_pb_post_slider',
		'et_pb_post_title', 'et_pb_pricing_table', 'et_pb_pricing_tables', 'et_pb_search', 'et_pb_shop', 'et_pb_sidebar', 'et_pb_signup_custom_field', 'et_pb_signup',
		'et_pb_slide_fullwidth', 'et_pb_slide', 'et_pb_slider', 'et_pb_social_media_follow', 'et_pb_tab', 'et_pb_tabs', 'et_pb_team_member', 'et_pb_testimonial', 'et_pb_text',
		'et_pb_toggle', 'et_pb_video_slider', 'et_pb_video', 'et_pb_fullwidth_code', 'et_pb_fullwidth_header', 'et_pb_fullwidth_image', 'et_pb_fullwidth_map',
		'et_pb_fullwidth_menu', 'et_pb_fullwidth_portfolio', 'et_pb_fullwidth_post_content', 'et_pb_fullwidth_post_slider', 'et_pb_fullwidth_post_title', 'et_pb_fullwidth_slider',
		// WooCommerce Modules.
		'et_pb_wc_add_to_cart', 'et_pb_wc_additional_info', 'et_pb_wc_breadcrumb', 'et_pb_wc_cart_notice', 'et_pb_wc_description', 'et_pb_wc_gallery', 'et_pb_wc_images',
		'et_pb_wc_meta', 'et_pb_wc_price', 'et_pb_wc_rating', 'et_pb_wc_related_products', 'et_pb_wc_reviews', 'et_pb_wc_stock', 'et_pb_wc_tabs', 'et_pb_wc_title', 'et_pb_wc_upsells',
	];
	const button_bg = [
		// Divi Content Modules.
		'et_pb_button', 'et_pb_comments', 'et_pb_contact_form', 'et_pb_cta', 'et_pb_login', 'et_pb_post_slider', 'et_pb_pricing_table', 'et_pb_pricing_tables', 'et_pb_signup',
		'et_pb_slide_fullwidth', 'et_pb_slide', 'et_pb_slider', 'et_pb_social_media_follow', 'et_pb_fullwidth_slider',
		// WooCommerce Modules.
		'et_pb_wc_add_to_cart', 'et_pb_wc_cart_notice', 'et_pb_wc_reviews',
	];
	const fw_header_button_bg = [
		// Divi Content Modules.
		'et_pb_fullwidth_header',
	];
	// Any modules not caught by the preceding lists (generally this will be 3rd-party modules).
	const module_catchall = all_module_slugs.filter(slug => !module_bg.includes(slug) && !button_bg.includes(slug) && !fw_header_button_bg.includes(slug));
	// Background.
	if (['', 'module_bg'].includes(attr)) modules = [...modules, ...module_bg, ...module_catchall];
	// Button BG.
	if (['', 'button_bg'].includes(attr)) modules = [...modules, ...button_bg, ...module_catchall];
	// Fullwidth Header Button One/Two BG.
	if (['', 'fw_header_button_bg'].includes(attr)) modules = [...modules, ...fw_header_button_bg, ...module_catchall];
	// In the event that no match was made, pass *only* the filtered modules.
	if (!modules.length) modules = module_catchall;
	return modules;
}

// The views, and each one's fallbacks (the views it inherits from), in the order PHP lists them.
const VIEWS: [string, string[]][] = [['', ['']], ['_tablet', ['_tablet', '']], ['_phone', ['_phone', '_tablet', '']], ['__hover', ['__hover', '']], ['__sticky', ['__sticky', '']]];
// The gradients: their prefix and get_modules() group.
const GRADIENTS: [string, string][] = [['background', 'module_bg'], ['button_bg', 'button_bg'], ['button_one_bg', 'fw_header_button_bg'], ['button_two_bg', 'fw_header_button_bg']];
// One kind's fields ('stops' or 'type'), in PHP's order, with the old settings' prefix, view and column suffix.
function kind_fields(kind: string): { name: string; prefix: string; view: string; column: string; group: string }[] {
	const list: { name: string; prefix: string; view: string; column: string; group: string }[] = [];
	for (const [view] of VIEWS) {
		for (const [prefix, group] of GRADIENTS) list.push({ name: `${prefix}_color_gradient_${kind}${view}`, prefix: `${prefix}_color_gradient`, view, column: '', group });
		for (const column of ['_1', '_2', '_3']) list.push({ name: `background_color_gradient_${kind}${view}${column}`, prefix: 'background_color_gradient', view, column, group: 'module_bg' });
	}
	return list;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BackgroundGradientStops.php ET_Builder_Module_Settings_Migration_BackgroundGradientStops::get_fields 4.27.6
function get_fields(): MigrationFields {
	const fields: MigrationFields = {};
	// Gradient Stops fields, then Gradient Type fields.
	for (const kind of ['stops', 'type']) for (const f of kind_fields(kind)) fields[f.name] = { affected_fields: { [f.name]: get_modules(f.group) } };
	return fields;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BackgroundGradientStops.php ET_Builder_Module_Settings_Migration_BackgroundGradientStops::gradientTypeFields 4.27.6
const gradientTypeFields = () => kind_fields('type').map(f => f.name);

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BackgroundGradientStops.php ET_Builder_Module_Settings_Migration_BackgroundGradientStops::existsAndIsNotEmpty 4.27.6
function existsAndIsNotEmpty(key: string, array: Attrs): boolean {
	if (!Object.hasOwn(array, key)) return false;
	const v = array[key];
	return !(v === undefined || v === '' || v === '0');
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BackgroundGradientStops.php ET_Builder_Module_Settings_Migration_BackgroundGradientStops::migrateGradientType 4.27.6
function migrateGradientType(current_value: string): string {
	switch (current_value) {
		case 'radial': return 'circular';
		default: return current_value;
	}
}

// floatval(): a string's leading number (0 when there is none).
const floatval = (s: string) => Number(/^[ \t\n\r\v\f]*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/.exec(s)?.[0] ?? 0);
// round(): half away from zero; the float printed as PHP does ("-0" for a negative zero).
const php_round = (n: number) => Math.sign(n) * Math.round(Math.abs(n));
const float_string = (n: number) => (Object.is(n, -0) ? '-0' : String(n));
// trim( $s, ',. 0..9' ): commas, dots, spaces and digits off both ends.
const trim_number = (s: string) => s.replace(/^[,. 0-9]+|[,. 0-9]+$/g, '');

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BackgroundGradientStops.php ET_Builder_Module_Settings_Migration_BackgroundGradientStops::migrateGradientStops 4.27.6
// (its switch as the pattern above)
async function migrateGradientStops(wp: Parameters<Migration['migrate']>[0], field_name: string, current_value: string, attrs: Attrs): Promise<string | null> {
	// Grab system defaults to insert where needed (due to empty values).
	const default_settings: Record<string, string | false> = {
		start_color: await et_global_settings_get_value(wp, 'all_background_gradient_start'),
		start_position: await et_global_settings_get_value(wp, 'all_background_gradient_start_position'),
		end_color: await et_global_settings_get_value(wp, 'all_background_gradient_end'),
		end_position: await et_global_settings_get_value(wp, 'all_background_gradient_end_position'),
	};
	// This array will be populated with values from the old fields.
	const old_values: Record<string, string | false> = { start_color: '', start_position: '', end_color: '', end_position: '' };
	// This is used to avoid polluting with unnecessary settings.
	const is_inherited: Record<string, boolean> = { start_color: false, start_position: false, end_color: false, end_position: false };
	// Collect the old gradient settings.
	const field = kind_fields('stops').find(f => f.name === field_name);
	// Bail, nothing to process.
	if (!field) return current_value;
	const fallbacks = VIEWS.find(([view]) => view === field.view)![1];
	const old_names: Record<string, string> = { start_color: 'start', start_position: 'start_position', end_color: 'end', end_position: 'end_position' };
	for (const [key, old_name] of Object.entries(old_names)) {
		// If the view's own setting is not found, check for the settings it inherits from (if found).
		for (const [i, view] of fallbacks.entries()) {
			const attr = `${field.prefix}_${old_name}${view}${field.column}`;
			if (!existsAndIsNotEmpty(attr, attrs)) continue;
			old_values[key] = attrs[attr]!;
			if (i > 0) is_inherited[key] = true;
			break;
		}
	}
	// If we didn't find *any* old values, then bail--there's nothing to process here.
	const joined = Object.values(old_values).join('');
	if (joined === '' || joined === '0') return current_value; // empty( implode() )
	// If *all* settings have been inherited, then return `null` to unset this attribute (don't pollute).
	if (is_inherited.start_color && is_inherited.start_position && is_inherited.end_color && is_inherited.end_position) return null;
	const empty = (v: string | false) => v === false || v === '' || v === '0';
	// If colors or positions aren't defined, use the system default settings.
	if (empty(old_values.start_color)) old_values.start_color = default_settings.start_color;
	if (empty(old_values.start_position)) old_values.start_position = default_settings.start_position;
	if (empty(old_values.end_color)) old_values.end_color = default_settings.end_color;
	if (empty(old_values.end_position)) old_values.end_position = default_settings.end_position;
	const str = (v: string | false) => (v === false ? '' : v);
	// Strip percent signs and round to nearest int for our calculations.
	const pos_start = php_round(floatval(str(old_values.start_position)));
	const pos_start_unit = trim_number(str(old_values.start_position));
	let pos_end = php_round(floatval(str(old_values.end_position)));
	const pos_end_unit = trim_number(str(old_values.end_position));
	// Our sliders use percent values, but pixel values might be manually set.
	const pos_units_match = pos_start_unit === pos_end_unit;
	// If (and ONLY if) both values use the same unit of measurement,
	// adjust the end position value to be no smaller than the start.
	if (pos_units_match && pos_end < pos_start) pos_end = pos_start;
	// Prepare to receive the new gradient settings.
	const new_values = {
		start: `${str(old_values.start_color)} ${float_string(pos_start)}${pos_start_unit}`,
		end: `${str(old_values.end_color)} ${float_string(pos_end)}${pos_end_unit}`,
	};
	// Compile and return the migrated value for the Gradient Stops attribute.
	return [new_values.start, new_values.end].join('|');
}

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_BackgroundGradientStops',
	version: '4.16',
	add_missing_fields: true,
	get_fields,
	get_modules: () => get_modules(),
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/BackgroundGradientStops.php ET_Builder_Module_Settings_Migration_BackgroundGradientStops::migrate 4.27.6
	async migrate(wp, _to_field_name, affected_field_value, _module_slug, to_field_value, affected_field_name, module_attrs) {
		let value: string | null = to_field_value;
		// Migrate the gradient type.
		if (gradientTypeFields().includes(affected_field_name)) value = migrateGradientType(affected_field_value);
		// Migrate gradient stops.
		else value = await migrateGradientStops(wp, affected_field_name, affected_field_value, module_attrs);
		return value;
	},
};
export default migration;
