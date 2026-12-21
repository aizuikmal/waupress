// ← wp-includes/fonts.php, fonts/class-wp-font-face-resolver.php, fonts/class-wp-font-face.php:
// the @font-face rules for the fonts in theme.json (and in the theme's style variations, for the editors).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { _wp_to_kebab_case } from './functions';
import { empty, is_array } from './class-wp-theme-json';

type FontFace = Record<string, any>;

// @ports wp-includes/fonts/class-wp-font-face-resolver.php WP_Font_Face_Resolver::get_fonts_from_theme_json 7.2
export function get_fonts_from_theme_json(settings: any, theme_uri: string): FontFace[][] {
	if (empty(settings?.typography?.fontFamilies)) return [];
	return parse_settings(settings, theme_uri);
}
// @ports wp-includes/fonts/class-wp-font-face-resolver.php WP_Font_Face_Resolver::get_fonts_from_style_variations 7.2
export function get_fonts_from_style_variations(variations: any[], theme_uri: string): FontFace[][] {
	let fonts: any[] = [];
	for (const v of variations) if (!empty(v?.settings?.typography?.fontFamilies?.theme)) fonts = [...fonts, ...Object.values(v.settings.typography.fontFamilies.theme)];
	return parse_settings({ typography: { fontFamilies: { theme: fonts } } }, theme_uri);
}
// @ports wp-includes/fonts/class-wp-font-face-resolver.php WP_Font_Face_Resolver::parse_settings 7.2
function parse_settings(settings: any, theme_uri: string): FontFace[][] {
	const fonts: FontFace[][] = [];
	for (const families of Object.values(settings.typography.fontFamilies) as any[]) {
		for (const def of Object.values(families ?? {}) as any[]) {
			if (empty(def?.fontFace) || empty(def.fontFamily)) continue;
			// maybe_parse_name_from_comma_separated_list
			const name = String(def.fontFamily).split(',')[0].replace(/^["']+|["']+$/g, '');
			if (empty(name)) continue;
			fonts.push((Object.values(def.fontFace) as any[]).map(face => {
				const f: FontFace = { ...face, 'font-family': name };
				if (!empty(f.src)) f.src = (Array.isArray(f.src) ? f.src : [f.src]).map((u: string) => (u.startsWith('file:./') ? `${theme_uri}/${u.replace('file:./', '')}` : u));
				// to_kebab_case: a renamed key goes to the end, or replaces the kebab-case key in place.
				const out: FontFace = { ...f };
				for (const [k, v] of Object.entries(f)) {
					const kk = _wp_to_kebab_case(k);
					out[kk] = v;
					if (kk !== k) delete out[k];
				}
				return out;
			}));
		}
	}
	return fonts;
}

const DEFAULTS: FontFace = { 'font-family': '', 'font-style': 'normal', 'font-weight': '400', 'font-display': 'fallback' };
const VALID = ['ascent-override', 'descent-override', 'font-display', 'font-family', 'font-stretch', 'font-style', 'font-weight', 'font-variant', 'font-feature-settings', 'font-variation-settings', 'line-gap-override', 'size-adjust', 'src', 'unicode-range'];
const DISPLAY = ['auto', 'block', 'fallback', 'swap', 'optional'];

// @ports wp-includes/fonts/class-wp-font-face.php WP_Font_Face::validate_font_face_declarations 7.2
function validate(face: FontFace): FontFace | false {
	const f: FontFace = { ...DEFAULTS, ...face };
	if (empty(f['font-family']) || typeof f['font-family'] !== 'string') return false;
	if (empty(f.src) || (typeof f.src !== 'string' && !is_array(f.src))) return false;
	for (const s of Array.isArray(f.src) ? f.src : [f.src]) if (empty(s) || typeof s !== 'string') return false;
	if (typeof f['font-weight'] !== 'string' && !Number.isInteger(f['font-weight'])) return false;
	if (!DISPLAY.includes(f['font-display'])) f['font-display'] = DEFAULTS['font-display'];
	for (const k of Object.keys(f)) if (!VALID.includes(k)) delete f[k];
	return f;
}
// @ports wp-includes/fonts/class-wp-font-face.php WP_Font_Face::order_src 7.2
function order_src(face: FontFace): FontFace {
	const src: Record<string, string> = {};
	const ordered: { url: string; format: string }[] = [];
	for (const url of Array.isArray(face.src) ? face.src : [face.src]) {
		if (url.trim().startsWith('data:')) { ordered.push({ url, format: 'data' }); continue; }
		const base = url.split('/').pop()!;
		src[base.includes('.') ? base.split('.').pop()! : ''] = url;
	}
	for (const [ext, format] of [['woff2', 'woff2'], ['woff', 'woff'], ['ttf', 'truetype'], ['eot', 'embedded-opentype'], ['otf', 'opentype']]) {
		if (!empty(src[ext])) ordered.push({ url: src[ext], format });
	}
	return { ...face, src: ordered };
}
// @ports wp-includes/fonts/class-wp-font-face.php WP_Font_Face::build_font_face_css 7.2
function build_font_face_css(face: FontFace): string {
	let css = '';
	const family = face['font-family'];
	if (family.includes(' ') && !family.includes('"') && !family.includes("'")) face = { ...face, 'font-family': `"${family}"` };
	for (let [k, v] of Object.entries(face)) {
		if (k === 'src') v = (v as { url: string; format: string }[]).map(i => (i.format === 'data' ? `url(${i.url})` : `url('${i.url}') format('${i.format}')`)).join(', ');
		if (k === 'font-variation-settings' && is_array(v)) v = Object.entries(v).map(([tag, x]) => `"${tag}" ${x}`).join(', ');
		if (!empty(v)) css += `${k}:${v};`;
	}
	return css;
}

// @ports wp-includes/fonts.php wp_print_font_faces 7.2
// @ports wp-includes/fonts/class-wp-font-face.php WP_Font_Face::generate_and_print 7.2
export function wp_print_font_faces(fonts: FontFace[][]): string {
	const valid = fonts.flat().map(validate).filter((f): f is FontFace => f !== false);
	if (!valid.length) return '';
	const css = valid.map(f => `@font-face{${build_font_face_css(order_src(f))}}`).join('\n').replace(/<[^>]*>/g, '').trim();
	if (!css) return '';
	return `<style class="wp-fonts-local">\n${css}\n</style>\n`;
}
