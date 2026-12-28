// ← wp-content/themes/Divi/core/functions.php: Elegant Themes' shared core (the common front-end script, the stylesheet
// and Google Fonts switches).
import { admin_url, site_url, type WP } from '../../../../wp-settings';
import { esc_url } from '../../../../wp-includes/formatting';
import { wp_upload_dir } from '../../../../wp-includes/functions';
import { wp_get_attachment_image_sizes, wp_get_attachment_image_srcset, wp_image_add_srcset_and_sizes } from '../../../../wp-includes/media';
import { get_post, wp_get_attachment_metadata } from '../../../../wp-includes/post';
import { WP_VERSION } from '../../../../wp-admin/admin-header';
import { wp_dequeue, wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style } from '../../../../wp-includes/class-wp-scripts';
import { sanitize_text_field } from '../../../../wp-includes/formatting';
import { get_option, update_option } from '../../../../wp-includes/option';
import { add_action, add_filter } from '../../../../wp-includes/plugin';
import { et_get_option, php_empty } from '../epanel/custom_functions';
import { wp_roles } from '../../../../wp-includes/user';
import { et_pb_is_pagebuilder_used } from '../includes/builder/core';
import { THEME } from '../theme';
import { current_user_can } from '../../../../wp-includes/capabilities';
import { wp_verify_nonce } from '../../../../wp-includes/pluggable';
import type { PhpValue } from '../../../../php';
import type { ThemeAjaxRequest } from '../../../../wp-admin/admin-ajax';
import { apply_dumped_assets } from './dumped-assets';
import EPANEL_DUMP from '../epanel/epanel.json' with { type: 'json' };
import LIBRARY_DUMP from '../includes/builder/feature/library.json' with { type: 'json' };
import { tb_dump } from '../includes/builder/frontend-builder/theme-builder/dump'; // (no hooks)

export const ET_CORE_VERSION = '4.27.6';

// ---- Divi's first request after an activation or an update ----
//
// Order on that request in PHP: et_setup_theme (after_setup_theme 10: et_core_maybe_set_updated), et_core_init
// (after_setup_theme 9999999), the builder's loading (init PHP_INT_MIN: framework.php's one-time migrations) and its init 1
// and 9 callbacks, then check_theme_switched (init 99: after_switch_theme), wp_loaded (wp-admin) or wp (the public site), and
// admin_init. Our bootstrap has no init before it finishes a theme switch, so it fires after_setup_theme right before, and
// the init callbacks that come before check_theme_switched run at the end of after_setup_theme, at ET_INIT( <their init
// priority> ) (theme.ts), in the same order.

// defined( 'ET_CORE_UPDATED' ): this request is the first with a new core version (or the first one at all).
const core_updated = new WeakSet<WP>();
export const ET_CORE_UPDATED = (wp: WP) => core_updated.has(wp);

// @ports wp-content/themes/Divi/core/functions.php et_core_maybe_set_updated 4.27.6 (et_core_setup calls it, from et_setup_theme)
add_action('after_setup_theme', 'et_core_maybe_set_updated', async (wp: WP) => {
	if ((await get_option(wp, 'et_core_version', '')) === ET_CORE_VERSION) return;
	await update_option(wp, 'et_core_version', ET_CORE_VERSION);
	core_updated.add(wp);
}, 10, THEME);

// @ports wp-content/themes/Divi/core/components/init.php et_core_init 4.27.6 (after_setup_theme 9999999, et_new_core_setup adds
// it; the spam providers, cache directory and compatibility warnings make no rows; the rewrite flush at shutdown has nothing
// to do: our rewrite rules are made on each request; DONOTCACHEPAGE: no page cache here)
add_action('after_setup_theme', 'et_core_init', async (wp: WP) => {
	if (ET_CORE_UPDATED(wp)) await update_option(wp, 'et_core_page_resource_remove_all', true);
	if (!(await get_option(wp, 'et_core_page_resource_remove_all'))) return;
	// Dynamic import: PageResource.ts adds hooks when it loads, which must keep their place (framework.ts loads it).
	const { remove_static_resources } = await import('./components/PageResource');
	await remove_static_resources(wp, true);
}, 9999999, THEME);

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
// ET_Code_Snippets_App::load_js, as the reference registers it: epanel.json on Theme Options; on the Divi Library list, after
// the Divi Cloud app (ET_Cloud_App::load_js): library.json, npm run upstream divi-library; on the Theme Builder: theme-builder.json,
// npm run upstream theme-builder; with the backend builder on, the editor's own step (BlockEditorIntegration.ts))
add_action('admin_enqueue_scripts', 'et_code_snippets_admin_enqueue_scripts', async (wp: WP, hook_suffix: string) => {
	const is_templates_page = wp.url.searchParams.get('page') === 'et_theme_builder';
	const is_layouts_library_page = wp.url.pathname === '/wp-admin/edit.php' && wp.url.searchParams.get('post_type') === 'et_pb_layout';
	if (is_templates_page) {
		apply_dumped_assets(wp, tb_dump().code_snippets);
		return;
	}
	if (is_layouts_library_page) {
		const dump = LIBRARY_DUMP as { code_snippets?: unknown };
		if (!dump.code_snippets) throw new Error('The Divi Library list needs its reference dump: npm run upstream divi-library.');
		apply_dumped_assets(wp, dump.code_snippets);
		return;
	}
	if (hook_suffix !== 'toplevel_page_et_divi_options') {
		// et_builder_bfb_enabled(): the backend builder is on (post.php, post-new.php): the same app there
		const { et_builder_bfb_enabled } = await import('../includes/builder/core');
		if (!(await et_builder_bfb_enabled(wp))) return;
		// (the editor's pages: their own step, from the editor's dump)
		const { et_code_snippets_editor_step } = await import('../includes/builder/feature/BlockEditorIntegration');
		if (['/wp-admin/post.php', '/wp-admin/post-new.php'].includes(wp.url.pathname)) return et_code_snippets_editor_step(wp);
		throw new Error("BINA's Code Snippets app with the backend builder in wp-admin's ajax is not ported yet.");
	}
	apply_dumped_assets(wp, EPANEL_DUMP.code_snippets);
}, 10, THEME);

// @ports wp-content/themes/Divi/core/functions.php et_save_to_cloud_modal 4.27.6
add_action('admin_footer', 'et_save_to_cloud_modal', (wp: WP) =>
	(wp.url.pathname === '/wp-admin/edit.php' && wp.url.searchParams.get('post_type') === 'et_pb_layout' ? '\t\t<div id="et-cloud-app--layouts"></div>\n\t' : ''), 10, THEME);
// @ports wp-content/themes/Divi/core/functions.php et_code_snippets_vb_enqueue_scripts 4.27.6 (ET_Code_Snippets_App::load_js in
// the Visual Builder, as the reference registers it there: its dump's step). Divi's core adds it after functions.php's own
// wp_enqueue_scripts callbacks (after et_divi_customizer_styles): functions.ts adds it there.
export function et_code_snippets_vb_hooks() {
	add_action('wp_enqueue_scripts', 'et_code_snippets_vb_enqueue_scripts', async (wp: WP) => {
		// (imported here: frontend-builder/ loads after this file, so a static import would move other modules' callbacks)
		if (!(await (await import('../includes/builder/frontend-builder/init')).et_core_is_fb_enabled(wp))) return;
		apply_dumped_assets(wp, (await import('../includes/builder/frontend-builder/dump')).vb_dump().steps.code_snippets);
	}, 10, THEME);
}

// @ports wp-content/themes/Divi/core/functions.php et_core_load_main_styles 4.27.6 (added in wp-admin by et_core_init; the editor's
// pages)
add_action('admin_enqueue_scripts', 'et_core_load_main_styles', (wp: WP, hook: string) => {
	if (hook === 'post.php' || hook === 'post-new.php') wp_enqueue_style(wp, 'et-core-admin');
}, 10, THEME);

// @ports wp-content/themes/Divi/core/functions.php et_ai_admin_enqueue_scripts 4.27.6 (in BlockEditorIntegration.ts, with the
// editor's dump; loaded here, as this file loads early)
add_action('admin_enqueue_scripts', 'et_ai_admin_enqueue_scripts', async (wp: WP) => {
	const { et_ai_admin_enqueue_scripts } = await import('../includes/builder/feature/BlockEditorIntegration');
	await et_ai_admin_enqueue_scripts(wp);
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


// @ports wp-content/themes/Divi/core/functions.php et_get_attachment_id_by_url_sql 4.27.6 (the query, run)
async function attachment_id_by_guid(wp: WP, normalized_url: string): Promise<number> {
	const cleaned_url = normalized_url.replace(/^https?:/i, '');
	const fallback_url = cleaned_url.replace(/-(\d+)x(\d+)\.(jpg|jpeg|gif|png|svg|webp)$/, '.$3');
	const urls = cleaned_url === fallback_url ? [`https:${cleaned_url}`, `http:${cleaned_url}`] : [`https:${cleaned_url}`, `https:${fallback_url}`, `http:${cleaned_url}`, `http:${fallback_url}`];
	const row = await wp.db.prepare(`SELECT ID AS id FROM wp_posts WHERE post_type = 'attachment' AND guid IN (${urls.map(() => '?').join(', ')}) ORDER BY LENGTH(guid) DESC`)
		.bind(...urls).first<{ id: number }>();
	return row ? Number(row.id) : 0;
}

// @ports wp-content/themes/Divi/core/functions.php et_get_attachment_id_by_url 4.27.6 (no filters; the et-cache file of found IDs,
// ET_Core_Cache_File, is not kept: the lookup gives the same IDs)
// An image's attachment ID: 0 for an image that is not in the media library.
export async function et_get_attachment_id_by_url(wp: WP, url: string): Promise<number> {
	const normalized_url = et_attachment_normalize_url(wp, url);
	// Bail early if the url is invalid.
	if (!normalized_url) return 0;
	let attachment_id = await attachment_id_by_guid(wp, normalized_url);
	// WordPress 5.3's big images: the "-scaled." copy is served, the GUID is the original's.
	if (!attachment_id && normalized_url.includes('-scaled.')) attachment_id = await attachment_id_by_guid(wp, normalized_url.replace('-scaled.', '.'));
	// The GUID may differ from the URL served for a featured image: the relative path in _wp_attached_file.
	if (!attachment_id) {
		const uploads_baseurl = `${wp_upload_dir(wp).baseurl}/`;
		if (normalized_url.startsWith(uploads_baseurl)) {
			const file_path = normalized_url.replace(uploads_baseurl, '');
			const file_path_no_resize = file_path.replace(/-(\d+)x(\d+)\.(jpg|jpeg|gif|png|svg|webp)$/, '.$3');
			const row = file_path === file_path_no_resize
				? await wp.db.prepare("SELECT post_id FROM wp_postmeta WHERE meta_key = '_wp_attached_file' AND meta_value = ?").bind(file_path).first<{ post_id: number }>()
				: await wp.db.prepare("SELECT post_id FROM wp_postmeta WHERE meta_key = '_wp_attached_file' AND meta_value IN (?, ?) ORDER BY LENGTH(meta_value) DESC").bind(file_path, file_path_no_resize).first<{ post_id: number }>();
			attachment_id = row ? Number(row.post_id) : 0;
		}
	}
	return attachment_id;
}

// @ports wp-content/themes/Divi/core/functions.php et_get_attachment_size_by_url 4.27.6 (no et-cache file)
// The image's size: the full size's [width, height], a sub-size's from its file name, or the default.
export async function et_get_attachment_size_by_url(wp: WP, url: string, default_size = 'full'): Promise<string | [number, number]> {
	if (!et_attachment_normalize_url(wp, url)) return default_size;
	const attachment_id = await et_get_attachment_id_by_url(wp, url);
	if (!attachment_id) return default_size;
	const metadata = await wp_get_attachment_metadata(wp, attachment_id);
	if (!metadata) return default_size;
	if (metadata.file && url.endsWith(metadata.file)) return [Number(metadata.width), Number(metadata.height)];
	const match = /-(\d+)x(\d+)\.(jpg|jpeg|gif|png|svg|webp)$/.exec(url);
	return match ? [Number(match[1]), Number(match[2])] : default_size;
}

// @ports wp-content/themes/Divi/core/functions.php et_get_image_srcset_sizes 4.27.6 (no et-cache file)
export async function et_get_image_srcset_sizes(wp: WP, url: string): Promise<{ srcset?: string; sizes?: string }> {
	if (!et_attachment_normalize_url(wp, url)) return {};
	const attachment_id = await et_get_attachment_id_by_url(wp, url);
	if (!attachment_id) return {};
	const image_size = await et_get_attachment_size_by_url(wp, url);
	if (!image_size) return {};
	const attachment = await get_post(wp, attachment_id);
	if (!attachment) return {};
	const srcset = await wp_get_attachment_image_srcset(wp, attachment, image_size);
	const sizes = await wp_get_attachment_image_sizes(wp, attachment, image_size);
	if (!srcset || !sizes) return {};
	return { srcset, sizes };
}

// @ports wp-content/themes/Divi/core/functions.php et_get_src_from_img_tag 4.27.6
const et_get_src_from_img_tag = (image: string) => /^<img.+src=['"](.+?)['"].*>/.exec(image)?.[1] ?? '';

// @ports wp-content/themes/Divi/core/functions.php et_image_add_srcset_and_sizes 4.27.6 (returned)
// Its static cache is the request's, keyed by the src: a later image with the same src comes back as the first one did.
const srcset_and_sizes_cached = new WeakMap<WP, Map<string, string>>();
export async function et_image_add_srcset_and_sizes(wp: WP, image: string): Promise<string> {
	// Check if option is enabled.
	if (!(await et_is_responsive_images_enabled(wp))) return image;
	const src = et_get_src_from_img_tag(image);
	const cache_key = src ? src : 'empty-src';
	if (!srcset_and_sizes_cached.has(wp)) srcset_and_sizes_cached.set(wp, new Map());
	const cached = srcset_and_sizes_cached.get(wp)!;
	if (cached.has(cache_key)) return cached.get(cache_key)!;
	// Only process if src attribute is not empty.
	if (src) {
		const attachment_id = await et_get_attachment_id_by_url(wp, src);
		const image_meta = attachment_id ? await wp_get_attachment_metadata(wp, attachment_id) : false;
		if (image_meta) image = wp_image_add_srcset_and_sizes(wp, image, image_meta);
	}
	cached.set(cache_key, image);
	return image;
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

// @ports wp-content/themes/Divi/core/functions.php et_core_get_et_account 4.27.6 (get_site_option: a single site's options)
export async function et_core_get_et_account(wp: WP): Promise<{ et_username: PhpValue; et_api_key: PhpValue; status: PhpValue }> {
	const options = await get_option(wp, 'et_automatic_updates_options', []);
	const o = options && typeof options === 'object' && !Array.isArray(options) ? options as Record<string, PhpValue> : {};
	return { et_username: o.username ?? '', et_api_key: o.api_key ?? '', status: await get_option(wp, 'et_account_status', 'not_active') };
}

// @ports wp-content/themes/Divi/core/functions.php et_core_get_post_builder_meta 4.27.6 (get_post_meta( $post_id ): the raw values,
// keys in the order their first row was added, each key's values in order; the builder's keys but its A/B testing ones)
export async function et_core_get_post_builder_meta(wp: WP, post_id: number): Promise<{ key: string; value: string }[]> {
	const { results } = await wp.db.prepare('SELECT meta_key, meta_value FROM wp_postmeta WHERE post_id = ? ORDER BY meta_id').bind(post_id).all<{ meta_key: string; meta_value: string }>();
	const by_key = new Map<string, string[]>();
	for (const row of results) by_key.set(row.meta_key, [...(by_key.get(row.meta_key) ?? []), row.meta_value]);
	const meta: { key: string; value: string }[] = [];
	for (const [key, values] of by_key) {
		if (!key.startsWith('_et_pb_') && !key.startsWith('_et_builder_')) continue;
		// Do not copy A/B meta as it is post-specific.
		if (key.startsWith('_et_pb_ab_')) continue;
		for (const value of values) meta.push({ key, value });
	}
	return meta;
}

// ---- Ajax answers ----

// wp_json_encode() of PHP values: a Map is a PHP array (a list when its keys are 0..n-1 in order, else an object in its key order,
// which a JavaScript object would not keep for integer keys), an array a list, a plain object a stdClass; slashes and non-ASCII
// escaped as PHP does.
export function php_json(v: unknown): string {
	if (v === null || v === undefined) return 'null';
	if (typeof v === 'string') return JSON.stringify(v).replace(/\//g, '\\/').replace(/[\u0080-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
	if (typeof v === 'number' || typeof v === 'boolean') return JSON.stringify(v);
	if (v instanceof Map) {
		const entries = [...v.entries()];
		if (entries.every(([k], i) => k === i || k === String(i))) return `[${entries.map(([, x]) => php_json(x)).join(',')}]`;
		return `{${entries.map(([k, x]) => `${php_json(String(k))}:${php_json(x)}`).join(',')}}`;
	}
	if (Array.isArray(v)) return `[${v.map(php_json).join(',')}]`;
	return `{${Object.entries(v as Record<string, unknown>).map(([k, x]) => `${php_json(k)}:${php_json(x)}`).join(',')}}`;
}

// An ajax callback's die( $body ), and wp_send_json_success / _error (application/json).
export const ajax_die = (r: ThemeAjaxRequest, body: string, status = 200) => { r.died = { status }; return body; };
export const wp_send_json = (r: ThemeAjaxRequest, response: unknown) => { r.died = { status: 200, json: true }; return php_json(response); };
export const wp_send_json_success = (r: ThemeAjaxRequest, data?: unknown) => wp_send_json(r, data === undefined ? { success: true } : { success: true, data });
export const wp_send_json_error = (r: ThemeAjaxRequest, data?: unknown) => wp_send_json(r, data === undefined ? { success: false } : { success: false, data });

// @ports wp-content/themes/Divi/core/functions.php et_core_security_check 4.27.6 (a capability and a nonce under $_POST[ $nonce_key ];
// on failure the caller answers et_core_die_json)
export async function et_core_security_check(wp: WP, r: ThemeAjaxRequest, user_can: string, nonce_action = '', nonce_key = ''): Promise<boolean> {
	if (!nonce_key) nonce_key = nonce_action.includes('_nonce') ? nonce_action : `${nonce_action}_nonce`;
	const nonce = r.post[nonce_key] as PhpValue | undefined;
	if (/^\d+(\.\d+)?$/.test(user_can)) return false; // numeric capabilities are not accepted
	if (nonce_action !== '' && (nonce === undefined || nonce === '' || nonce === '0')) return false;
	if (user_can === '' && nonce_action === '') return false;
	if (user_can !== '' && !(await current_user_can(wp, user_can))) return false;
	if (nonce_action !== '' && !wp_verify_nonce(wp, typeof nonce === 'string' ? nonce : null, nonce_action)) return false;
	return true;
}
// @ports wp-content/themes/Divi/core/functions.php et_core_die 4.27.6 (in an ajax request)
export const et_core_die = (r: ThemeAjaxRequest, message = '') => wp_send_json_error(r, { error: message !== '' ? message : 'Configuration Error' });
