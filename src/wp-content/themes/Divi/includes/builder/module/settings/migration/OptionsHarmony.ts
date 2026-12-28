// ← wp-content/themes/Divi/includes/builder/module/settings/migration/OptionsHarmony.php: ET_Builder_Module_Settings_Migration_OptionsHarmony
// (3.0.74), the options harmonized across modules: top and bottom paddings as full paddings, the section's "keep padding on
// mobile" and transparent background, the "hide / remove" switches turned into "show" ones, and other renamed settings.
// (The builder plugin is not active: et_is_builder_plugin_active() is false.)
import type { Migration, MigrationFields } from '../Migration';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/OptionsHarmony.php ET_Builder_Module_Settings_Migration_OptionsHarmony::get_modules 4.27.6
function get_modules(attr = ''): string[] {
	const modules: string[] = [];
	// Section
	if (['', 'section'].includes(attr)) modules.push('et_pb_section');
	// Post title & Fullwidth post title migration settings
	if (['', 'post_title'].includes(attr)) modules.push('et_pb_post_title', 'et_pb_fullwidth_post_title');
	// Blurb migration setting
	if (['', 'blurb'].includes(attr)) modules.push('et_pb_blurb');
	// Fullwidth Header
	if (['', 'fullwidth_header'].includes(attr)) modules.push('et_pb_fullwidth_header');
	if (attr === 'reset_max_width') modules.push('et_pb_blurb', 'et_pb_fullwidth_header');
	if (['', 'text_orientation'].includes(attr)) modules.push('et_pb_text', 'et_pb_search');
	// Social media follow item migration settings
	if (['', 'social_media_follow_network'].includes(attr)) modules.push('et_pb_social_media_follow_network');
	// Bar Counters
	if (['', 'bar_counters'].includes(attr)) modules.push('et_pb_counters');
	// Bar Counter Item
	if (['', 'bar_counter'].includes(attr)) modules.push('et_pb_counter');
	// Slider
	if (['', 'slider'].includes(attr)) modules.push('et_pb_post_slider', 'et_pb_fullwidth_post_slider', 'et_pb_slider', 'et_pb_fullwidth_slider');
	// Slide Item
	if (['', 'slide'].includes(attr)) modules.push('et_pb_slide');
	// Divider
	if (['', 'divider'].includes(attr)) modules.push('et_pb_divider');
	// Post Nav
	if (['', 'post_nav'].includes(attr)) modules.push('et_pb_post_nav');
	// Pricing Tables
	if (['', 'pricing_table'].includes(attr)) modules.push('et_pb_pricing_tables');
	// Search
	if (['', 'search'].includes(attr)) modules.push('et_pb_search');
	// Sidebar
	if (['', 'sidebar'].includes(attr)) modules.push('et_pb_sidebar');
	// Video Slider
	if (['', 'video_slider'].includes(attr)) modules.push('et_pb_video_slider');
	// Image
	if (['', 'image'].includes(attr)) modules.push('et_pb_image');
	return modules;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/OptionsHarmony.php ET_Builder_Module_Settings_Migration_OptionsHarmony::get_fields 4.27.6
function get_fields(): MigrationFields {
	return {
		parallax: { affected_fields: { parallax_effect: get_modules('post_title') } },
		parallax_method: { affected_fields: { parallax_effect: get_modules('post_title'), parallax_method: get_modules('slide') }, values: { off: 'on', on: 'off' } },
		background_color: { affected_fields: { module_bg_color: get_modules('post_title'), field_bg: get_modules('search'), bg_color: get_modules('social_media_follow_network'),
			transparent_background: get_modules('section'), transparent_background_fb: get_modules('section') } },
		custom_padding: { affected_fields: { bar_top_padding: get_modules('bar_counters'), bar_bottom_padding: get_modules('bar_counters'), top_padding: get_modules('slider'),
			bottom_padding: get_modules('slider'), custom_padding: get_modules('section') } },
		custom_padding_tablet: { affected_fields: { bar_top_padding_tablet: get_modules('bar_counters'), bar_bottom_padding_tablet: get_modules('bar_counters'),
			top_padding_tablet: get_modules('slider'), bottom_padding_tablet: get_modules('slider'), padding_mobile: get_modules('section') } },
		custom_padding_phone: { affected_fields: { bar_top_padding_phone: get_modules('bar_counters'), bar_bottom_padding_phone: get_modules('bar_counters'),
			top_padding_phone: get_modules('slider'), bottom_padding_phone: get_modules('slider') } },
		custom_padding_last_edited: { affected_fields: { bar_top_padding_last_edited: get_modules('bar_counters'), bar_bottom_padding_last_edited: get_modules('bar_counters'),
			top_padding_last_edited: get_modules('slider'), bottom_padding_last_edited: get_modules('slider'), padding_mobile: get_modules('section') } },
		background_video_mp4: { affected_fields: { video_bg_mp4: get_modules('slide') } },
		background_video_webm: { affected_fields: { video_bg_webm: get_modules('slide') } },
		background_video_width: { affected_fields: { video_bg_width: get_modules('slide') } },
		background_video_height: { affected_fields: { video_bg_height: get_modules('slide') } },
		disabled_on: { affected_fields: { hide_on_mobile: get_modules('divider') } },
		show_prev: { affected_fields: { hide_prev: get_modules('post_nav') } },
		show_next: { affected_fields: { hide_next: get_modules('post_nav') } },
		show_inner_shadow: { affected_fields: { remove_inner_shadow: get_modules('slider') } },
		show_featured_drop_shadow: { affected_fields: { remove_featured_drop_shadow: get_modules('pricing_table') } },
		show_button: { affected_fields: { hide_button: get_modules('search') } },
		show_border: { affected_fields: { remove_border: get_modules('sidebar') } },
		show_image_overlay: { affected_fields: { show_image_overlay: get_modules('video_slider') } },
		show_content_on_mobile: { affected_fields: { hide_content_on_mobile: get_modules('slider') } },
		show_cta_on_mobile: { affected_fields: { hide_cta_on_mobile: get_modules('slider') } },
		show_bottom_space: { affected_fields: { sticky: get_modules('image') } },
		image_max_width: { affected_fields: { max_width: get_modules('blurb') } },
		content_max_width: { affected_fields: { max_width: get_modules('fullwidth_header') } },
		max_width: { affected_fields: { max_width: get_modules('reset_max_width') } },
		title_text_color: { affected_fields: { label_color: get_modules('bar_counter') } },
		percent_text_color: { affected_fields: { percentage_color: get_modules('bar_counter') } },
		module_alignment: { affected_fields: { text_orientation: get_modules('text_orientation') } },
	};
}
const fields = get_fields();

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/OptionsHarmony.php ET_Builder_Module_Settings_Migration_OptionsHarmony::migrate_spacing 4.27.6
// (the spacings as a PHP array: implode() joins the keys that are set, in the order they were set)
function migrate_spacing(current_value: string, saved_value: string, location: string, saved_field_name = '', module_slug = ''): string {
	const locations = ['top', 'right', 'bottom', 'left'];
	const location_index = locations.indexOf(location);
	let spacings = new Map<number, string>([[0, ''], [1, ''], [2, ''], [3, '']]);
	if (location_index === -1) return current_value; // (array_search() never returns -1: every location is found)
	if (saved_value !== '') {
		spacings = new Map(saved_value.split('|').map((v, i) => [i, v]));
		spacings.set(location_index, saved_value);
	}
	spacings.set(location_index, current_value);
	// Automatically add zero pixel to padding-right & padding-left of slider & post slider if custom top/bottom padding exist
	if (current_value !== '' && ['top_padding', 'bottom_padding'].includes(saved_field_name) && ['et_pb_slider', 'et_pb_post_slider'].includes(module_slug)) {
		spacings.set(1, '0px');
		spacings.set(3, '0px');
	}
	return [...spacings.values()].join('|');
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/OptionsHarmony.php ET_Builder_Module_Settings_Migration_OptionsHarmony::migrate_remap_value 4.27.6
function migrate_remap_value(value: string, map: Record<string, string> = {}, default_value = 'on'): string {
	const merged: Record<string, string> = { '': 'on', off: 'on', on: 'off', ...map }; // wp_parse_args()
	return Object.hasOwn(merged, value) ? merged[value] : default_value;
}

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_OptionsHarmony',
	version: '3.0.74',
	get_fields,
	get_modules: () => get_modules(),
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/OptionsHarmony.php ET_Builder_Module_Settings_Migration_OptionsHarmony::migrate 4.27.6
	migrate(_wp, field_name, current_value, module_slug, saved_value, saved_field_name, attrs) {
		// Padding top & bottom migration to full paddings
		if (['et_pb_counters', 'et_pb_post_slider', 'et_pb_fullwidth_post_slider', 'et_pb_slider', 'et_pb_fullwidth_slider'].includes(module_slug)) {
			const top_padding_selectors = ['bar_top_padding', 'bar_top_padding_tablet', 'bar_top_padding_phone', 'top_padding', 'top_padding_tablet', 'top_padding_phone'];
			if (top_padding_selectors.includes(saved_field_name)) return migrate_spacing(current_value, saved_value, 'top', saved_field_name, module_slug);
			const bottom_padding_selectors = ['bar_bottom_padding', 'bar_bottom_padding_tablet', 'bar_bottom_padding_phone', 'bottom_padding', 'bottom_padding_tablet', 'bottom_padding_phone'];
			if (bottom_padding_selectors.includes(saved_field_name)) return migrate_spacing(current_value, saved_value, 'bottom', saved_field_name, module_slug);
			if (['bar_top_padding_last_edited', 'bar_bottom_padding_last_edited'].includes(saved_field_name)) {
				const last_edited_current_value = current_value === '' ? ['', ''] : current_value.split('|');
				const last_edited_saved_value = saved_value === '' ? ['', ''] : saved_value.split('|');
				const last_edited_responsive = [last_edited_current_value[0], last_edited_saved_value[0]].includes('on') ? 'on' : 'off';
				// array_filter(): the empty ones (and a missing second part, null) dropped
				const last_edited_tabs = [last_edited_current_value[1], last_edited_saved_value[1]].filter(t => t !== undefined && t !== '' && t !== '0');
				const last_edited_tab = !last_edited_tabs.length ? 'desktop' : last_edited_tabs[last_edited_tabs.length - 1];
				return `${last_edited_responsive}|${last_edited_tab}`;
			}
		}
		// Section's padding related migration
		if (module_slug === 'et_pb_section') {
			// Migrating two side paddings (prior to Divi v2.4) into full paddings
			if (field_name === 'custom_padding' && saved_field_name === 'custom_padding') {
				const padding_sides = current_value.split('|');
				if (padding_sides.length === 2) return [padding_sides[0], '', padding_sides[1], ''].join('|');
			}
			// Translating "Keep padding on mobile" options into *_last_edited value
			if (field_name === 'custom_padding_last_edited' && saved_field_name === 'padding_mobile') {
				if (current_value === 'off' && saved_value === '') return 'on|desktop';
				return saved_value;
			}
			// Translating "Keep padding on mobile" options into custom_padding_tablet value
			if (field_name === 'custom_padding_tablet' && saved_field_name === 'padding_mobile') {
				// Keep padding on mobile is disabled
				if (saved_value === '' && current_value === 'off') return '50px|0|50px|0';
				// Keep padding on mobile is enabled and custom padding is defined. If no custom_padding value is defined,
				// the value is expected to be empty string, which makes letting $saved_value to be returned is ok
				if (saved_value === '' && current_value === 'on' && attrs.custom_padding !== undefined) return attrs.custom_padding;
				return saved_value;
			}
			// Translating transparent_background into background_color
			if (field_name === 'background_color' && ['transparent_background', 'transparent_background_fb'].includes(saved_field_name)) {
				// Transparent is default for Builder Plugin, but not for theme
				if (current_value === 'on') return 'rgba(255,255,255,0)';
				return saved_value;
			}
		}
		// Divider's hide_on_mobile migration
		if (module_slug === 'et_pb_divider' && field_name === 'disabled_on') {
			// Set disabled_on if it is previously empty and hide_on_mobile is empty / on (its default value is on)
			if (['', 'on'].includes(current_value) && saved_value === '') return 'on|on|off';
			// Translate hide_on_mobile into disabled_on if hide_on_mobile is empty / on and saved_value isn't empty
			if (['', 'on'].includes(current_value) && saved_value !== '') {
				const disabled_on_array = saved_value.split('|');
				disabled_on_array[0] = 'on';
				disabled_on_array[1] = 'on';
				return disabled_on_array.join('|');
			}
			// Otherwise, return saved value
			return saved_value;
		}
		if (field_name === 'parallax_method') {
			// Reverse post title and fullwidth post title's parallax_method value because its previous select option values (on = CSS, off = True)
			// were reversed compared to background UI's parallax_method select options values (on = True, off = CSS)
			const values = fields[field_name]?.values as Record<string, string> | undefined;
			if (get_modules('post_title').includes(module_slug) && values && Object.hasOwn(values, saved_value)) return values[saved_value];
			// Previous version of slide item has parallax_method options order reversed which causing CSS Parallax can't be rendered.
			// If the attribute has been saved, it will be rendered just fine
			// $saved_value reflects the correct value, now it inherits value from Slider / Fullwidth Slider module
			if (get_modules('slide').includes(module_slug) && current_value === '') return saved_value;
		}
		// Normalizing video slider's display image overlay's hide/show & select-based field into yes_no_button + on/off-based option
		if (module_slug === 'et_pb_video_slider' && field_name === 'show_image_overlay') return migrate_remap_value(current_value, { hide: 'off', show: 'on', '': 'off' }, 'off');
		// Search's input background migration
		if (module_slug === 'et_pb_search' && field_name === 'background_color') {
			if (saved_value !== '' && current_value === '') return saved_value;
		}
		// Only Text & Search module's text_orientation = center that is being migrated to each module's module_alignment attribute
		// If module's text_orientation has different value, let it be. This is needed because on previous version, .et_pb_text_align_center class
		// set text-align: center; AND margin: 0 auto; margin: 0 auto; belongs to module alignment now, hence the migration
		if (get_modules('text_orientation').includes(module_slug) && saved_field_name === 'text_orientation' && field_name === 'module_alignment') {
			if (current_value === 'center' && saved_value === '') return current_value;
			return saved_value;
		}
		// Normalizing "remove_*" & "hide_*" option, to ensure that "Yes" === "Show".
		// saved value needs to be reversed / remapped, off == on, vice versa
		const is_slider_remove = get_modules('slider').includes(module_slug) && ['remove_inner_shadow', 'hide_content_on_mobile', 'hide_cta_on_mobile'].includes(saved_field_name);
		const is_post_nav_hides = module_slug === 'et_pb_post_nav' && ['hide_prev', 'hide_next'].includes(saved_field_name);
		const is_pricing_tables_remove = module_slug === 'et_pb_pricing_tables' && ['remove_featured_drop_shadow'].includes(saved_field_name);
		const is_search_hide = module_slug === 'et_pb_search' && ['hide_button'].includes(saved_field_name);
		const is_sidebar_remove = module_slug === 'et_pb_sidebar' && ['remove_border'].includes(saved_field_name);
		const is_image_sticky = module_slug === 'et_pb_image' && ['sticky'].includes(saved_field_name);
		if (is_slider_remove || is_post_nav_hides || is_pricing_tables_remove || is_search_hide || is_sidebar_remove || is_image_sticky) return migrate_remap_value(current_value);
		// Blurb's max_width needs to be removed, since older max_width is new image_max_width
		if (get_modules('reset_max_width').includes(module_slug) && field_name === 'max_width' && saved_field_name === 'max_width') return '';
		return current_value;
	},
};
export default migration;
