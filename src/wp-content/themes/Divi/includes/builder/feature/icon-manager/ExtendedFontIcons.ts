// ← wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php: the icon picker's values
// ("&#xe08e;||divi||400": the glyph, its font and its weight) and what they print. The older values ("%%index%%" or a
// bare glyph, from the et_pb_get_font_icon_symbols list) are made extended by et_pb_build_extended_font_icon_value() (the
// IconManager settings migration, and before their value is printed).
import type { WP } from '../../../../../../../wp-settings';
import { esc_attr } from '../../../../../../../html';
import { html_entity_decode } from '../../../../../../../wp-includes/class-wp-scripts';
import { et_pb_get_font_icon_symbols } from '../../functions';
import { et_pb_process_font_icon, php_html_entity_decode } from '../../class-et-builder-element';

type Icon = { unicode: string; decoded_unicode: string; is_divi_icon: boolean };

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_extended_font_icon_symbols 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_decoded_extended_font_icon_symbols 4.27.6
// The full icon list (the theme's full_icons_list.json, read once per Worker), with the glyphs decoded.
let icons: Promise<Icon[]> | null = null;
function et_pb_get_decoded_extended_font_icon_symbols(wp: WP): Promise<Icon[]> {
	icons ??= wp.env.ASSETS.fetch(new Request(`${wp.siteurl}/wp-content/themes/Divi/includes/builder/feature/icon-manager/full_icons_list.json`))
		.then(r => (r.ok ? r.json() : Promise.reject(new Error('Divi\'s full_icons_list.json is missing.'))))
		.then(list => (list as { unicode: string; is_divi_icon: boolean }[]).map(i => ({ unicode: i.unicode, decoded_unicode: et_pb_get_decode_extended_font_icon_symbol(i.unicode), is_divi_icon: i.is_divi_icon })));
	return icons;
}

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_decode_extended_font_icon_symbol 4.27.6
export const et_pb_get_decode_extended_font_icon_symbol = (value: string) => html_entity_decode(value);

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_maybe_extended_icon 4.27.6
export const et_pb_maybe_extended_icon = (icon: string) => !!icon && icon !== '0' && icon.includes('||');

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_maybe_fa_font_icon 4.27.6
export const et_pb_maybe_fa_font_icon = (icon: string) => et_pb_maybe_extended_icon(icon) && et_pb_get_extended_icon_data(icon, 'icon_type') === 'fa';

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_extended_icon_data 4.27.6
export function et_pb_get_extended_icon_data(icon_data: string, type: 'icon_value' | 'icon_type' | 'font_weight'): string | false | undefined {
	if (!et_pb_maybe_extended_icon(icon_data)) return undefined;
	const data = icon_data.split('||');
	const value = data[{ icon_value: 0, icon_type: 1, font_weight: 2 }[type]];
	return value && value !== '0' ? value : false;
}

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_extended_font_icon_value 4.27.6
export async function et_pb_get_extended_font_icon_value(wp: WP, icon_data: string, do_decode = false, return_raw_unicode = false): Promise<string> {
	if (!et_pb_maybe_extended_icon(icon_data)) icon_data = await et_pb_build_extended_font_icon_value(wp, icon_data);
	const icon_value = et_pb_get_extended_icon_data(icon_data, 'icon_value');
	if (!icon_value) return '';
	for (const font_icon of await et_pb_get_decoded_extended_font_icon_symbols(wp)) {
		if (font_icon.unicode === icon_value || icon_value.replaceAll('&amp;', '&') === font_icon.unicode
			|| et_pb_get_decode_extended_font_icon_symbol(icon_value) === font_icon.decoded_unicode || font_icon.decoded_unicode === icon_value) {
			if (return_raw_unicode) return font_icon.unicode;
			return do_decode ? et_pb_get_decode_extended_font_icon_symbol(icon_value) : icon_value;
		}
	}
	return '';
}

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_decoded_divi_icons 4.27.6
// The Divi icons (the list's first ones, up to the first that is not), their glyphs decoded.
async function et_pb_get_decoded_divi_icons(wp: WP): Promise<string[]> {
	const decoded_divi_icons: string[] = [];
	for (const font_icon of await et_pb_get_decoded_extended_font_icon_symbols(wp)) {
		if (!font_icon.is_divi_icon) break;
		decoded_divi_icons.push(font_icon.decoded_unicode);
	}
	return decoded_divi_icons;
}

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_maybe_old_single_utf_divi_icon 4.27.6
// (mb_convert_encoding( …, 'ISO-8859-1' ) makes one byte of each character: one byte is one character)
export const et_pb_maybe_old_single_utf_divi_icon = async (wp: WP, icon_value: string) => [...icon_value].length === 1 && (await et_pb_get_decoded_divi_icons(wp)).includes(icon_value);

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_maybe_old_divi_font_icon 4.27.6
export const et_pb_maybe_old_divi_font_icon = async (wp: WP, icon_value: string, check_single_utf_value = true) =>
	/^%%[0-9]{1,3}%%$/.test(icon_value.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '')) || (check_single_utf_value && await et_pb_maybe_old_single_utf_divi_icon(wp, icon_value));

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_maybe_divi_font_icon 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_extended_font_icon_type 4.27.6
export const et_pb_maybe_divi_font_icon = async (wp: WP, icon_data: string) =>
	(et_pb_maybe_extended_icon(icon_data) && et_pb_get_extended_icon_data(icon_data, 'icon_type') === 'divi') || await et_pb_maybe_old_divi_font_icon(wp, icon_data);

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_font_icon_field_names 4.27.6
// The font icon fields with the `select_icon` option.
export const et_pb_get_font_icon_field_names = () => ['font_icon', 'button_icon', 'hover_icon', 'scroll_down_icon', 'open_toggle_icon', 'toggle_icon', 'button_one_icon', 'button_two_icon'];

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_normal_font_weight_value 4.27.6
const et_pb_get_normal_font_weight_value = () => 400;

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_build_extended_font_icon_value 4.27.6
export async function et_pb_build_extended_font_icon_value(wp: WP, icon_value: string, icon_type: string | false | null = null, font_weight: string | number | false | null = null, decode_amp = false): Promise<string> {
	if (et_pb_maybe_extended_icon(icon_value)) return icon_value;
	if (!icon_type) icon_type = 'divi';
	if (!font_weight || font_weight === '0') font_weight = et_pb_get_normal_font_weight_value();
	if (await et_pb_maybe_old_divi_font_icon(wp, icon_value, false)) {
		// the font icon value is saved in the following format: %%index_number%%.
		const icon_index = Number(/^\s*[+-]?\d+/.exec(icon_value.replaceAll('%', ''))?.[0] ?? 0); // (int)
		const icon_symbols = et_pb_get_font_icon_symbols();
		icon_value = icon_symbols[icon_index] ?? '';
	} else if (await et_pb_maybe_old_single_utf_divi_icon(wp, icon_value)) {
		const index = (await et_pb_get_decoded_divi_icons(wp)).indexOf(icon_value);
		const font_icons = await et_pb_get_decoded_extended_font_icon_symbols(wp);
		// (array_search()'s index 0 is false)
		if (index > 0 && font_icons[index]?.unicode) icon_value = font_icons[index].unicode;
	}
	if (decode_amp) icon_value = icon_value.replaceAll('&amp;', '&');
	return `${icon_value}||${icon_type}||${font_weight}`;
}

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_font_icon_modules 4.27.6
// The modules whose icon settings the IconManager migration reads, by group (every select_icon module without one; null for
// another group).
export function et_pb_get_font_icon_modules(group: string | false = false): string[] | null {
	const font_icon_modules_used_in_migrations: Record<string, string[]> = {
		button: ['et_pb_button', 'et_pb_comments', 'et_pb_contact_form', 'et_pb_cta', 'et_pb_fullwidth_header', 'et_pb_fullwidth_post_slider', 'et_pb_login', 'et_pb_post_slider',
			'et_pb_pricing_tables', 'et_pb_pricing_table', 'et_pb_signup', 'et_pb_slider', 'et_pb_slide', 'et_pb_wc_add_to_cart', 'et_pb_wc_cart_notice'],
		blurb: ['et_pb_blurb'],
		overlay: ['et_pb_blog', 'et_pb_filterable_portfolio', 'et_pb_fullwidth_image', 'et_pb_fullwidth_portfolio', 'et_pb_gallery', 'et_pb_image', 'et_pb_portfolio', 'et_pb_shop',
			'et_pb_wc_related_products', 'et_pb_wc_upsells'],
		toggle: ['et_pb_toggle'],
	};
	const other_select_icon_modules: Record<string, string[]> = {
		select_icon: ['et_pb_icon', 'et_pb_video', 'et_pb_video_slider', 'et_pb_video_slider_item', 'et_pb_testimonial', 'et_pb_accordion', 'et_pb_accordion_item'],
	};
	// Return all modules that use select_icon.
	if (group === false) return Object.values({ ...font_icon_modules_used_in_migrations, ...other_select_icon_modules }).flat();
	// Return certain modules list by $group flag.
	if (Object.hasOwn(font_icon_modules_used_in_migrations, group)) return font_icon_modules_used_in_migrations[group];
	return null;
}

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_check_and_convert_icon_raw_value 4.27.6
export async function et_pb_check_and_convert_icon_raw_value(wp: WP, icon: string): Promise<string> {
	const icon_type = et_pb_get_extended_icon_data(icon, 'icon_type');
	const font_weight = et_pb_get_extended_icon_data(icon, 'font_weight');
	const raw = await et_pb_get_extended_font_icon_value(wp, icon, false, true);
	if (raw && (icon_type === 'fa' || icon_type === 'divi') && [400, 900].includes(Math.trunc(Number(font_weight)))) {
		return et_pb_build_extended_font_icon_value(wp, raw, icon_type, font_weight || false);
	}
	return '';
}

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_icon_font_family 4.27.6
export const et_pb_get_icon_font_family = (icon: string) => (et_pb_maybe_fa_font_icon(icon) ? 'FontAwesome' : 'ETmodules');

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_icon_font_weight 4.27.6
export const et_pb_get_icon_font_weight = (icon: string) => (Math.trunc(Number(et_pb_get_extended_icon_data(icon, 'font_weight'))) === 900 ? 900 : 400);

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_extended_process_font_icon 4.27.6
// The icon as a data-icon attribute prints it: an extended icon's glyph decoded, an older value's (et_pb_process_font_icon) escaped.
export async function et_pb_extended_process_font_icon(wp: WP, icon: string): Promise<string> {
	return et_pb_maybe_extended_icon(icon) ? et_pb_get_extended_font_icon_value(wp, icon, true) : esc_attr(php_html_entity_decode(await et_pb_process_font_icon(wp, icon)));
}

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_extended_icon_value_for_css 4.27.6
export async function et_pb_get_extended_icon_value_for_css(wp: WP, icon_data: string): Promise<string> {
	const icon_value = (await et_pb_get_extended_font_icon_value(wp, icon_data)).replaceAll('&amp;#x', '\\').replaceAll('&#x', '\\').toLowerCase().replaceAll(';', '');
	return `"${icon_value}"`;
}
