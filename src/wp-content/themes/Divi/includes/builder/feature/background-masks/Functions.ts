// ← wp-content/themes/Divi/includes/builder/feature/background-masks/BackgroundPatternOptions.php and BackgroundMaskOptions.php:
// a background pattern's or mask's SVG, as the data URL a background-image takes. The styles' settings (each pattern and mask
// file's width, height, viewBox and SVG content) are dumped from the reference into styles.json (`npm run upstream
// bina-backgrounds`), served beside the theme's files and read through ASSETS: too big for the Worker's bundle.
import type { WP } from '../../../../../../../wp-settings';
import { esc_attr } from '../../../../../../../html';
import { et_builder_get_global_color_info } from '../../core';

type PatternStyle = { width?: string; height?: string; svgContent: Record<string, string> };
type MaskStyle = { viewBox?: Record<string, string>; svgContent: Record<string, Record<string, string>> };
type Styles = { patterns: Record<string, PatternStyle>; masks: Record<string, MaskStyle> };

let styles: Styles | null = null;
let loading: Promise<Styles> | null = null;

// The styles' settings, once per isolate (they are the theme's, the same for every site).
export async function load_background_styles(wp: WP): Promise<void> {
	if (styles) return;
	loading ??= wp.env.ASSETS.fetch(new Request(`${wp.siteurl}/wp-content/themes/Divi/includes/builder/feature/background-masks/styles.json`))
		.then(async res => {
			if (!res.ok) throw new Error(`BINA's background patterns and masks (styles.json) are missing: ${res.status}. Run: npm run upstream bina-backgrounds`);
			return (await res.json()) as Styles;
		});
	try {
		styles = await loading;
	} finally {
		loading = null;
	}
}
const loaded = (): Styles => {
	if (!styles) throw new Error('load_background_styles() first');
	return styles;
};

// ET_Core_Data_Utils::get_svg_attrs()
const get_svg_attrs = (props: Record<string, string>) => Object.entries({ ...props, xmlns: 'http://www.w3.org/2000/svg' }).map(([k, v]) => ` ${k}="${v}"`).join('');
// base64_encode() of the SVG's bytes
const base64 = (text: string) => { let bin = ''; for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b); return btoa(bin); };
const php_int = (v: string) => { const m = /^\s*([+-]?\d+)/.exec(v); return m ? Number(m[1]) : 0; };

// A global color id's color (et_builder_get_global_color_info( $color )['color']: none for an unknown id).
const global_color = (wp: WP, color: string): string => (color.startsWith('gcid-') ? et_builder_get_global_color_info(wp, color)?.color ?? '' : color);

// @ports wp-content/themes/Divi/includes/builder/feature/background-masks/BackgroundPatternOptions.php ET_Builder_Background_Pattern_Options::get_svg 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/background-masks/BackgroundPatternOptions.php ET_Builder_Background_Pattern_Options::get_svg_content 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/background-masks/BackgroundPatternOptions.php ET_Builder_Background_Pattern_Options::get_value 4.27.6
export function pattern_svg(wp: WP, name: string, color: string, type: string, rotated = false, inverted = false): string {
	color = global_color(wp, color);
	const settings = loaded().patterns[name] ?? { svgContent: {} };
	let svg_type = rotated ? 'rotated' : type;
	svg_type = inverted ? `${svg_type}-inverted` : svg_type;
	const content = settings.svgContent[svg_type] ?? '';
	const width = settings.width ?? '', height = settings.height ?? '';
	// When rotated, the width and height swap.
	const props = get_svg_attrs({
		fill: esc_attr(color), height: esc_attr(rotated ? width : height), width: esc_attr(rotated ? height : width),
		viewBox: esc_attr(rotated ? `0 0 ${php_int(height)} ${php_int(width)}` : `0 0 ${php_int(width)} ${php_int(height)}`), preserveAspectRatio: 'none',
	});
	return `url( data:image/svg+xml;base64,${base64(`<svg ${props}>${content}</svg>`)} )`;
}

// ET_Builder_Background_Mask_Options::view_box_settings()
const VIEW_BOX: Record<string, string> = { landscape: '0 0 1920 1440', portrait: '0 0 1920 2560', square: '0 0 1920 1920', thumbnail: '0 0 1920 1440' };

// @ports wp-content/themes/Divi/includes/builder/feature/background-masks/BackgroundMaskOptions.php ET_Builder_Background_Mask_Options::get_svg 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/background-masks/BackgroundMaskOptions.php ET_Builder_Background_Mask_Options::get_svg_content 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/background-masks/BackgroundMaskOptions.php ET_Builder_Background_Mask_Options::get_view_box 4.27.6
// (no thumbnails: the builder's)
export function mask_svg(wp: WP, name: string, color: string, type: string, rotated: boolean, inverted: boolean, size: string): string {
	color = global_color(wp, color);
	const settings = loaded().masks[name] ?? { svgContent: {} };
	const is_stretch = size === 'stretch' || size === '';
	let svg_group = rotated ? 'rotated' : 'default';
	svg_group = inverted ? `${svg_group}-inverted` : svg_group;
	const content = settings.svgContent[svg_group]?.[type] ?? '';
	const view_box = settings.viewBox?.[type] ?? VIEW_BOX[type] ?? '';
	const props = get_svg_attrs({ fill: esc_attr(color), viewBox: esc_attr(view_box), preserveAspectRatio: is_stretch ? 'none' : 'xMinYMin slice' });
	return `url( data:image/svg+xml;base64,${base64(`<svg ${props}>${content}</svg>`)} )`;
}
