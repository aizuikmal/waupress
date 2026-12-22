// ← wp-content/themes/Divi/core/functions.php: Elegant Themes' shared core (the common front-end script, the stylesheet
// and Google Fonts switches).
import { admin_url, type WP } from '../../../../wp-settings';
import { WP_VERSION } from '../../../../wp-admin/admin-header';
import { wp_dequeue, wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style } from '../../../../wp-includes/class-wp-scripts';
import { sanitize_text_field } from '../../../../wp-includes/formatting';
import { get_option } from '../../../../wp-includes/option';
import { add_action, add_filter } from '../../../../wp-includes/plugin';
import { et_get_option } from '../epanel/custom_functions';
import { et_pb_is_pagebuilder_used } from '../includes/builder/core';
import { THEME } from '../theme';

export const ET_CORE_VERSION = '4.27.6';

// ET_CORE_URL: the core's folder in the theme.
export const ET_CORE_URL = (wp: WP) => `${wp.siteurl}/wp-content/themes/Divi/core/`;

// @ports wp-content/themes/Divi/core/functions.php et_core_register_common_assets 4.27.6
function et_core_register_common_assets(wp: WP) {
	wp_register_script(wp, 'et-core-common', `${ET_CORE_URL(wp)}admin/js/common.js`, ['jquery'], ET_CORE_VERSION, true);
	wp_enqueue_script(wp, 'et-core-common');
}
add_action('wp_enqueue_scripts', 'et_core_register_common_assets', et_core_register_common_assets, 15, THEME);

// @ports wp-content/themes/Divi/core/functions.php et_core_register_admin_assets 4.27.6 (each call localizes etCore
// again: the Support Center calls it a second time)
export function et_core_register_admin_assets(wp: WP) {
	wp_register_style(wp, 'et-core-admin', `${ET_CORE_URL(wp)}admin/css/core.css`, [], ET_CORE_VERSION);
	wp_register_script(wp, 'et-core-admin', `${ET_CORE_URL(wp)}admin/js/core.js`, ['jquery', 'jquery-ui-tabs', 'jquery-form'], ET_CORE_VERSION, true);
	wp_localize_script(wp, 'et-core-admin', 'etCore', { ajaxurl: admin_url(wp, 'admin-ajax.php'), wp_version: WP_VERSION, text: { modalTempContentCheck: 'Got it, thanks!' } });
	et_core_register_common_assets(wp);
}
add_action('admin_enqueue_scripts', 'et_core_register_admin_assets', et_core_register_admin_assets, 10, THEME);

// @ports wp-content/themes/Divi/core/functions.php et_core_is_inline_stylesheet_enabled 4.27.6 (Divi, not the builder plugin)
export const et_core_is_inline_stylesheet_enabled = async (wp: WP) => (await et_get_option(wp, 'divi_inline_stylesheet', 'on')) === 'on';

// @ports wp-content/themes/Divi/core/functions.php et_core_use_google_fonts 4.27.6
export async function et_core_use_google_fonts(wp: WP): Promise<boolean> {
	const settings = await get_option(wp, 'et_google_api_settings', false);
	const v = settings && typeof settings === 'object' && !Array.isArray(settings) ? (settings as Record<string, unknown>).use_google_fonts ?? 'on' : 'on';
	return v === 'on';
}

// @ports wp-content/themes/Divi/core/functions.php et_core_get_main_fonts 4.27.6 (in wp-admin: Google's Open Sans)
export const et_core_get_main_fonts = (wp: WP) =>
	`${wp.url.protocol === 'https:' ? 'https' : 'http'}://fonts.googleapis.com/css?family=Open+Sans:300italic,400italic,600italic,700italic,800italic,400,300,600,700,800&subset=latin,latin-ext`;

// @ports wp-content/themes/Divi/core/functions.php et_core_load_main_fonts 4.27.6
export function et_core_load_main_fonts(wp: WP) {
	wp_register_style(wp, 'et-core-main-fonts', et_core_get_main_fonts(wp), [], null);
	wp_enqueue_style(wp, 'et-core-main-fonts');
}

// ---- Fonts ----

export type EtFont = { styles: string; character_set: string; type: string; add_ms_version?: boolean; standard?: boolean };
// ksort() on font names (no numeric ones): byte order.
export const ksort = <T>(o: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

// @ports wp-content/themes/Divi/core/functions.php et_core_parse_google_fonts_json 4.27.6
export function et_core_parse_google_fonts_json(fonts_json: unknown): Record<string, EtFont> {
	if (!fonts_json || typeof fonts_json !== 'string') return {};
	let decoded: { items?: Record<string, unknown>[] } | null = null;
	try { decoded = JSON.parse(fonts_json); } catch { return {}; }
	if (!decoded || !decoded.items?.length) return {};
	const fonts: Record<string, EtFont> = {};
	for (const item of decoded.items) {
		const { family, variants, subsets, category } = item as { family?: string; variants?: string[]; subsets?: string[]; category?: string };
		if (family == null || variants == null || subsets == null || category == null) continue;
		fonts[sanitize_text_field(family)] = { styles: sanitize_text_field(variants.join(',')), character_set: sanitize_text_field(subsets.join(',')), type: sanitize_text_field(category) };
	}
	return ksort(fonts);
}

// @ports wp-content/themes/Divi/core/functions.php et_core_get_saved_google_fonts 4.27.6 (the theme's json-data/google-fonts.json,
// read through the assets; static: once per isolate)
let saved_google_fonts: Promise<Record<string, EtFont>> | undefined;
export function et_core_get_saved_google_fonts(wp: WP): Promise<Record<string, EtFont>> {
	saved_google_fonts ??= wp.env.ASSETS.fetch(new Request(`${ET_CORE_URL(wp)}json-data/google-fonts.json`))
		.then(async res => (res.ok ? et_core_parse_google_fonts_json(await res.text()) : {}));
	return saved_google_fonts;
}

// @ports wp-content/themes/Divi/core/functions.php et_core_get_websafe_fonts 4.27.6
export function et_core_get_websafe_fonts(): Record<string, EtFont> {
	const styles = '300italic,400italic,600italic,700italic,800italic,400,300,600,700,800';
	const fonts: Record<string, EtFont> = {
		Georgia: { styles, character_set: 'cyrillic,greek,latin', type: 'serif' },
		'Times New Roman': { styles, character_set: 'arabic,cyrillic,greek,hebrew,latin', type: 'serif' },
		Arial: { styles, character_set: 'arabic,cyrillic,greek,hebrew,latin', type: 'sans-serif' },
		Trebuchet: { styles, character_set: 'cyrillic,latin', type: 'sans-serif', add_ms_version: true },
		Verdana: { styles, character_set: 'cyrillic,latin', type: 'sans-serif' },
	};
	for (const name of Object.keys(fonts)) fonts[name].standard = true;
	return ksort(fonts);
}

// ---- The block library's stylesheet on builder pages ----

const deferred_block_css = new WeakSet<WP>();

// @ports wp-content/themes/Divi/core/functions.php et_dequeue_block_css 4.27.6 (a classic theme: no WP editor templates)
// A builder page's head goes without the block library's stylesheet...
add_action('wp_enqueue_scripts', 'et_dequeue_block_css', async (wp: WP) => {
	const post_id = wp.globals.post?.ID ?? 0;
	if (await et_pb_is_pagebuilder_used(wp, post_id) && (await et_get_option(wp, 'divi_defer_block_css', 'on')) === 'on') wp_dequeue(wp, 'styles', ['wp-block-library']);
}, 100, THEME);

// @ports wp-content/themes/Divi/core/functions.php et_enqueue_block_css 4.27.6
// ...and gets it back before the footer, deferred.
add_action('get_footer', 'et_enqueue_block_css', async (wp: WP) => {
	const post_id = wp.globals.post?.ID ?? 0;
	if (await et_pb_is_pagebuilder_used(wp, post_id) && (await et_get_option(wp, 'divi_defer_block_css', 'on')) === 'on') {
		deferred_block_css.add(wp); // add_filter( 'style_loader_tag', 'et_defer_gb_css' )
		wp_enqueue_style(wp, 'wp-block-library');
	}
}, 100, THEME);

// @ports wp-content/themes/Divi/core/functions.php et_defer_gb_css 4.27.6
add_filter('style_loader_tag', 'et_defer_gb_css', (wp: WP, html: string, handle: string) =>
	(deferred_block_css.has(wp) && handle === 'wp-block-library' ? html.replaceAll("media='all'", 'media=\'none\' onload="media=\'all\'"') : html), 10, THEME);
