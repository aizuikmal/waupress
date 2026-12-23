// ← wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php: the icon picker's values
// ("&#xe08e;||divi||400": the glyph, its font and its weight) and what they print. Ported for the extended values; the
// older ones ("%%index%%" or a bare glyph, from the et_pb_get_font_icon_symbols list) are not ported yet.
import type { WP } from '../../../../../../../wp-settings';
import { html_entity_decode } from '../../../../../../../wp-includes/class-wp-scripts';

type Icon = { unicode: string; decoded_unicode: string };

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_extended_font_icon_symbols 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_decoded_extended_font_icon_symbols 4.27.6
// The full icon list (the theme's full_icons_list.json, read once per Worker), with the glyphs decoded.
let icons: Promise<Icon[]> | null = null;
function et_pb_get_decoded_extended_font_icon_symbols(wp: WP): Promise<Icon[]> {
	icons ??= wp.env.ASSETS.fetch(new Request(`${wp.siteurl}/wp-content/themes/Divi/includes/builder/feature/icon-manager/full_icons_list.json`))
		.then(r => (r.ok ? r.json() : Promise.reject(new Error('Divi\'s full_icons_list.json is missing.'))))
		.then(list => (list as { unicode: string }[]).map(i => ({ unicode: i.unicode, decoded_unicode: et_pb_get_decode_extended_font_icon_symbol(i.unicode) })));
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
// (an extended value)
export async function et_pb_get_extended_font_icon_value(wp: WP, icon_data: string, do_decode = false, return_raw_unicode = false): Promise<string> {
	if (!et_pb_maybe_extended_icon(icon_data)) throw new Error(`BINA's older font icon values ("${icon_data}") are not ported yet.`);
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

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_build_extended_font_icon_value 4.27.6
// (an unextended value that is not one of the old formats: those throw)
function et_pb_build_extended_font_icon_value(icon_value: string, icon_type: string | false = false, font_weight: string | false = false): string {
	if (et_pb_maybe_extended_icon(icon_value)) return icon_value;
	if (/^%%\d+%%$/.test(icon_value) || [...icon_value].length === 1) throw new Error(`BINA's older font icon values ("${icon_value}") are not ported yet.`);
	return `${icon_value}||${icon_type || 'divi'}||${font_weight || '400'}`; // et_pb_get_normal_font_weight_value()
}

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_check_and_convert_icon_raw_value 4.27.6
export async function et_pb_check_and_convert_icon_raw_value(wp: WP, icon: string): Promise<string> {
	const icon_type = et_pb_get_extended_icon_data(icon, 'icon_type');
	const font_weight = et_pb_get_extended_icon_data(icon, 'font_weight');
	const raw = await et_pb_get_extended_font_icon_value(wp, icon, false, true);
	if (raw && (icon_type === 'fa' || icon_type === 'divi') && [400, 900].includes(Math.trunc(Number(font_weight)))) {
		return et_pb_build_extended_font_icon_value(raw, icon_type, font_weight || false);
	}
	return '';
}

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_icon_font_family 4.27.6
export const et_pb_get_icon_font_family = (icon: string) => (et_pb_maybe_fa_font_icon(icon) ? 'FontAwesome' : 'ETmodules');

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_icon_font_weight 4.27.6
export const et_pb_get_icon_font_weight = (icon: string) => (Math.trunc(Number(et_pb_get_extended_icon_data(icon, 'font_weight'))) === 900 ? 900 : 400);

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_extended_icon_value_for_css 4.27.6
export async function et_pb_get_extended_icon_value_for_css(wp: WP, icon_data: string): Promise<string> {
	const icon_value = (await et_pb_get_extended_font_icon_value(wp, icon_data)).replaceAll('&amp;#x', '\\').replaceAll('&#x', '\\').toLowerCase().replaceAll(';', '');
	return `"${icon_value}"`;
}
