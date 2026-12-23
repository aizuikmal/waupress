// ← wp-content/themes/Divi/core/functions.php: Elegant Themes' shared core (the common front-end script, the stylesheet
// and Google Fonts switches).
import { admin_url, site_url, type WP } from '../../../../wp-settings';
import { esc_url } from '../../../../wp-includes/formatting';
import { wp_upload_dir } from '../../../../wp-includes/functions';
import { WP_VERSION } from '../../../../wp-admin/admin-header';
import { wp_dequeue, wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style } from '../../../../wp-includes/class-wp-scripts';
import { sanitize_text_field } from '../../../../wp-includes/formatting';
import { get_option } from '../../../../wp-includes/option';
import { add_action, add_filter } from '../../../../wp-includes/plugin';
import { et_get_option, php_empty } from '../epanel/custom_functions';
import { wp_roles } from '../../../../wp-includes/user';
import { et_pb_is_pagebuilder_used } from '../includes/builder/core';
import { THEME } from '../theme';
import { apply_dumped_assets } from './dumped-assets';
import EPANEL_DUMP from '../epanel/epanel.json' with { type: 'json' };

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

// @ports wp-content/themes/Divi/core/functions.php et_code_snippets_admin_enqueue_scripts 4.27.6 (the Code Snippets app,
// ET_Code_Snippets_App::load_js, as the reference registers it: epanel.json; on Theme Options only for now: the Theme Builder,
// the Divi Library list and the backend builder come with their own steps)
add_action('admin_enqueue_scripts', 'et_code_snippets_admin_enqueue_scripts', (wp: WP, hook_suffix: string) => {
	const is_templates_page = wp.url.searchParams.get('page') === 'et_theme_builder';
	const is_layouts_library_page = wp.url.pathname === '/wp-admin/edit.php' && wp.url.searchParams.get('post_type') === 'et_pb_layout';
	if (is_templates_page || is_layouts_library_page) throw new Error("BINA's Code Snippets app on the Theme Builder and the Divi Library is not ported yet.");
	if (hook_suffix !== 'toplevel_page_et_divi_options') return;
	apply_dumped_assets(wp, EPANEL_DUMP.code_snippets);
}, 10, THEME);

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

// @ports wp-content/themes/Divi/core/functions.php et_core_get_roles_by_capabilities 4.27.6 (the roles that have every one of
// the capabilities, in wp_user_roles' order; no et_core_get_roles_by_capabilities callbacks)
export async function et_core_get_roles_by_capabilities(wp: WP, capabilities: string[]): Promise<string[]> {
	const roles: string[] = [];
	for (const [role, details] of Object.entries(await wp_roles(wp))) {
		const caps = (details.capabilities ?? {}) as Record<string, unknown>;
		if (capabilities.every(capability => !php_empty(caps[capability] ?? false))) roles.push(role);
	}
	return roles;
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

// ---- Images by URL ----

// @ports wp-content/themes/Divi/core/functions.php et_attachment_normalize_url 4.27.6
// An image URL made absolute (a path in uploads or wp-content on this site), or false when it is not an image URL.
export function et_attachment_normalize_url(wp: WP, url: string): string | false {
	// Remove URL query and string after
	url = url.split('?')[0];
	// Fixes the issue with x symbol between width and height values in the filename.
	url = url.replaceAll('&#215;', 'x');
	// Set as full path URL.
	if (!url.startsWith('http')) {
		const wp_upload_dir_ = wp_upload_dir(wp);
		const upload_dir = wp_upload_dir_.baseurl.replace(site_url(wp, '/'), '');
		const url_trimmed = url.replace(/^\/+/, '');
		url = url_trimmed.startsWith(upload_dir) || url_trimmed.startsWith('wp-content') ? site_url(wp, url_trimmed) : `${wp_upload_dir_.baseurl}/${url_trimmed}`;
	}
	// Validate URL format and file extension (filter_var( FILTER_VALIDATE_URL )).
	let valid = false;
	try { valid = /^[a-z][a-z0-9+.-]*:\/\/[^/?#\s]+/i.test(url) && !!new URL(url); } catch { valid = false; }
	if (!valid || !/^(.+)\.(jpg|jpeg|gif|png|svg|webp)$/.test(url)) return false;
	return esc_url(url);
}

// @ports wp-content/themes/Divi/core/functions.php et_core_is_uploads_dir_url 4.27.6
const et_core_is_uploads_dir_url = (wp: WP, url: string) => url.startsWith(wp_upload_dir(wp).baseurl);

// @ports wp-content/themes/Divi/core/functions.php et_get_attachment_id_by_url_sql 4.27.6 (the query, run)
async function attachment_id_by_guid(wp: WP, normalized_url: string): Promise<number> {
	const cleaned_url = normalized_url.replace(/^https?:/i, '');
	const fallback_url = cleaned_url.replace(/-(\d+)x(\d+)\.(jpg|jpeg|gif|png|svg|webp)$/, '.$3');
	const urls = cleaned_url === fallback_url ? [`https:${cleaned_url}`, `http:${cleaned_url}`] : [`https:${cleaned_url}`, `https:${fallback_url}`, `http:${cleaned_url}`, `http:${fallback_url}`];
	const row = await wp.db.prepare(`SELECT ID AS id FROM wp_posts WHERE post_type = 'attachment' AND guid IN (${urls.map(() => '?').join(', ')}) ORDER BY LENGTH(guid) DESC`)
		.bind(...urls).first<{ id: number }>();
	return row ? Number(row.id) : 0;
}

// @ports wp-content/themes/Divi/core/functions.php et_get_attachment_id_by_url 4.27.6 (no filters)
// An image's attachment ID: 0 for an image that is not in the media library. A media library image (its wp-image-<id>
// class, the et-cache file of found IDs, its srcset) is not ported yet.
export async function et_get_attachment_id_by_url(wp: WP, url: string): Promise<number> {
	const normalized_url = et_attachment_normalize_url(wp, url);
	// Bail early if the url is invalid.
	if (!normalized_url) return 0;
	const not_ported = () => new Error(`BINA's images from the media library (${normalized_url}) are not ported yet.`);
	if (et_core_is_uploads_dir_url(wp, normalized_url)) throw not_ported(); // ET_Core_Cache_File, the _wp_attached_file lookup
	let attachment_id = await attachment_id_by_guid(wp, normalized_url);
	if (!attachment_id && normalized_url.includes('-scaled.')) attachment_id = await attachment_id_by_guid(wp, normalized_url.replace('-scaled.', '.'));
	if (attachment_id) throw not_ported();
	return 0;
}

// @ports wp-content/themes/Divi/core/functions.php et_get_image_srcset_sizes 4.27.6 (an image outside the media library: none)
export async function et_get_image_srcset_sizes(wp: WP, url: string): Promise<{ srcset?: string; sizes?: string }> {
	if (!et_attachment_normalize_url(wp, url)) return {};
	await et_get_attachment_id_by_url(wp, url);
	return {};
}

// @ports wp-content/themes/Divi/core/functions.php et_is_responsive_images_enabled 4.27.6
export const et_is_responsive_images_enabled = async (wp: WP) => (await et_get_option(wp, 'divi_enable_responsive_images', 'on')) === 'on';

// @ports wp-content/themes/Divi/core/functions.php et_get_allowed_localization_html_elements 4.27.6 (no filters)
const LOCALIZATION_HTML: Record<string, string[]> = Object.fromEntries(Object.entries({
	a: ['href', 'title', 'target', 'rel'], b: [], br: [], em: [], p: [], span: [], div: [], strong: [], code: [],
}).map(([tag, attrs]) => [tag, [...attrs, 'id', 'class', 'style']]));

// @ports wp-content/themes/Divi/core/functions.php et_get_safe_localization 4.27.6 (no et_get_safe_localization filters)
// wp_kses() with the allowed localization elements: a string already in kses's own form (allowed tags and attributes,
// double-quoted values, http(s) links, no bare ampersands) comes back with each tag's attributes in sorted order, as 7.2's
// HTML API sanitizer rebuilds them (wp_sanitize_html_kses: the updates at one place are ordered by their text); anything
// else wp_kses would change throws.
export function et_get_safe_localization(string: string): string {
	const not_ported = () => new Error(`Divi's et_get_safe_localization (wp_kses) of "${string}" is not ported yet.`);
	const tag = /<(\/?)([a-z0-9]+)((?:\s+[a-z-]+="[^"<>]*")*)\s*(\/?)>/gi;
	let last = 0, out = '';
	for (const m of string.matchAll(tag)) {
		const text = string.slice(last, m.index);
		if (/[<>]|&(?![a-z][a-z0-9]*;|#\d+;|#x[0-9a-f]+;)/i.test(text)) throw not_ported();
		out += text;
		last = m.index! + m[0].length;
		const allowed = LOCALIZATION_HTML[m[2].toLowerCase()];
		if (!allowed || m[2] !== m[2].toLowerCase()) throw not_ported();
		for (const [, name, value] of m[3].matchAll(/\s+([a-z-]+)="([^"]*)"/g)) {
			if (!allowed.includes(name) || /&(?![a-z][a-z0-9]*;|#\d+;|#x[0-9a-f]+;)/i.test(value)) throw not_ported();
			if (name === 'href' && !/^(https?:\/\/|\/|#)/.test(value)) throw not_ported();
			if (name === 'style') throw not_ported();
		}
		if (m[4]) throw not_ported();
		const attrs = [...m[3].matchAll(/\s+([a-z-]+="[^"]*")/g)].map(a => ` ${a[1]}`).sort();
		out += m[1] ? `</${m[2]}>` : `<${m[2]}${attrs.join('')}>`;
	}
	if (/[<>]|&(?![a-z][a-z0-9]*;|#\d+;|#x[0-9a-f]+;)/i.test(string.slice(last))) throw not_ported();
	return out + string.slice(last);
}
