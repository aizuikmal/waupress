// ← wp-content/themes/Divi/core/components/PageResource.php: ET_Core_PageResource, CSS Divi generates for a page and
// serves as a static file in et-cache (here in R2), or inline when it cannot (previews, protected posts): the Customizer's
// CSS (et-divi-customizer-global) and a singular page's unified styles (et-core-unified-<id>: the builder's styles, and
// on a builder page the Customizer's CSS too); the builder's styles managers (a page's, with its Theme Builder layouts' styles,
// or off a singular page each layout's own).
import type { WP } from '../../../../../wp-settings';
import type { Post } from '../../../../../wp-includes/class-wp-query';
import { esc_attr } from '../../../../../html';
import { esc_url } from '../../../../../wp-includes/formatting';
import { get_style } from '../../includes/builder/class-et-builder-element';
import { is_customize_preview } from '../../../../../wp-includes/customize-preview';
import { get_post_meta } from '../../../../../wp-includes/post';
import { post_password_required } from '../../../../../wp-includes/post-template';
import { add_action } from '../../../../../wp-includes/plugin';
import { et_get_option, strval } from '../../epanel/custom_functions';
import { et_divi_customizer_css } from '../../customizer-css';
import { et_builder_should_wrap_styles, et_pb_is_pagebuilder_used } from '../../includes/builder/core';
import { et_builder_is_critical_enabled } from '../../includes/builder/framework';
import { THEME } from '../../theme';
import { et_core_data_utils_minify_css } from './data/Utils';

// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::set_data 4.27.6
// The CSS minified, empty media queries dropped, and the "\n"s implode() put between the parts taken out.
function set_data(css: string): string {
	css = et_core_data_utils_minify_css(css).replace(/@media\s+([\w\s]+)?\([\w-]+:[\w\d-]+\)\{\s*\}/g, '');
	return css.replaceAll('\\n', '').replace(/<[^>]*>/g, '').replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, ''); // trim( strip_tags( … ) )
}

// The Customizer CSS as the resource keeps it.
export const customizer_css_resource_data = async (wp: WP) => set_data(await et_divi_customizer_css(wp));

// A file in et-cache (R2), written when its contents change. Its version: when it was written (filemtime).
export async function et_cache_file(wp: WP, key: string, contents: string): Promise<number> {
	const body = new TextEncoder().encode(contents);
	const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-1', body))].map(x => x.toString(16).padStart(2, '0')).join('');
	const head = await wp.env.UPLOADS.head(key);
	if (head && head.customMetadata?.sha === sha) return Math.floor(head.uploaded.getTime() / 1000);
	const put = await wp.env.UPLOADS.put(key, body, { httpMetadata: { contentType: 'text/css' }, customMetadata: { sha } });
	return Math.floor(put!.uploaded.getTime() / 1000);
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_get_page_custom_css 4.27.6 (the page's custom CSS; the
// other page settings that print CSS, when they differ from their defaults, are not ported yet)
export async function et_pb_get_page_custom_css(wp: WP, post_id: number): Promise<string> {
	const defaults: Record<string, string> = {
		_et_pb_light_text_color: '#ffffff', _et_pb_dark_text_color: '#666666', _et_pb_content_area_background_color: 'rgba(255,255,255,0)',
		_et_pb_section_background_color: '#ffffff', _et_pb_page_z_index: '', '_et_pb_overflow-x': '', '_et_pb_overflow-y': '',
	};
	for (const [key, value] of Object.entries(defaults)) {
		const saved = strval(await get_post_meta(wp, post_id, key));
		if (saved !== '' && saved !== value) throw new Error(`BINA's page settings CSS (${key}) is not ported yet.`);
	}
	return strval(await get_post_meta(wp, post_id, '_et_pb_custom_css'));
}

// ---- The builder's styles managers (ET_Builder_Element::setup_advanced_styles_manager) ----

// A styles manager (the `core` owner's unified resource of a post, its slug decorated with the Theme Builder's layouts) and,
// with Critical CSS, its deferred part: their files in et-cache, whether each was there when the manager was made (a file
// written for an older version of the post, another post_modified_gmt, is not), and what set_data() gave each (priority 40).
// A manager forced inline (`forced_inline`: the module-design resource of the builder's preview page) has no files: its data
// prints in the footer under its first slug.
// A builder page's (with Theme Builder layouts: et_divi_add_customizer_css's unified resource is the same) also has the Customizer's
// CSS at priority 10 (`customizer`): first in its file, printed in the head on the first view.
export type StylesManager = {
	post_id: number; slugs: [string, string]; keys: [string, string]; stamp: string; exists: [boolean, boolean]; data: [string[], string[]]; forced_inline?: boolean; customizer?: string;
};
// The request's managers (et_core_page_resource_get keeps one per slug), in the order they were made, and the one the Critical
// CSS feature last saw (ET_Builder_Critical_CSS::enable_builder on et_builder_module_style_manager: $_builder_styles).
type Managers = { by_slug: Map<string, StylesManager>; builder_styles: StylesManager | null };
const managers = new WeakMap<WP, Managers>();
const request_managers = (wp: WP) => { let m = managers.get(wp); if (!m) managers.set(wp, m = { by_slug: new Map(), builder_styles: null }); return m; };

// The request's current post for its resources (et_core_page_resource_get_the_ID(): get_the_ID() the first time it is asked, at
// the latest in the head: the singular post, or an archive's first post), kept by the head (head_late_output_cb below).
const resource_ids = new WeakMap<WP, number>();
const et_core_page_resource_get_the_ID = (wp: WP) => resource_ids.get(wp) ?? (wp.globals.post?.ID ?? 0);

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::setup_advanced_styles_manager 4.27.6
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_decorate_page_resource_slug 4.27.6
// (a post's static unified files with Critical CSS on; or the styles forced inline in the footer: post 0 off a singular page, the
// builder's preview page, the styles in the footer, static CSS files off (the module-design resource), a password protected post
// (its unified resource, inline); WordPress's post previews (where Critical CSS turns itself off midway) throw; no WP Editor
// templates; not a layout edited in the Visual Builder: -tb-for-)
export async function setup_advanced_styles_manager(wp: WP, post_id = 0): Promise<StylesManager> {
	const q = wp.globals.wp_query!;
	// It doesn't matter if post id is 0 because we're going to force inline styles.
	if (post_id === 0 && q.is_singular) post_id = q.queried_object_id || (wp.globals.post?.ID ?? 0); // et_core_page_resource_get_the_ID()
	const { get_post } = await import('../../../../../wp-includes/post');
	const post = post_id ? await get_post(wp, post_id) : null;
	const { is_et_pb_preview } = await import('../../includes/builder/core');
	if (q.is_preview) throw new Error("BINA's builder styles in a post preview (the module-design resource, Critical CSS turned off by it) are not ported yet.");
	const is_preview = is_et_pb_preview(wp);
	// (the builder's preview page turns Critical CSS off: et_builder_critical_css_enabled)
	const is_critical_enabled = !is_preview && await et_builder_is_critical_enabled(wp);
	const setting = async (name: string) => { const v = strval(await get_post_meta(wp, post_id, `_${name}`)); return v !== '' ? v : strval(await et_get_option(wp, name, '')); }; // et_builder_setting_is_on/off
	const forced_in_footer = !!post_id && (await setting('et_pb_css_in_footer')) === 'on';
	let forced_inline = !post_id || is_preview || forced_in_footer || (await setting('et_pb_static_css_file')) === 'off';
	const unified_styles = !forced_inline && !forced_in_footer;
	const { et_builder_post_is_of_custom_post_type } = await import('../../includes/builder/core');
	let resource_slug = unified_styles ? 'unified' : 'module-design';
	resource_slug += unified_styles && await et_builder_post_is_of_custom_post_type(wp, post_id) ? '-cpt' : '';
	const { et_theme_builder_decorate_page_resource_slug, et_theme_builder_is_layout_post_type } = await import('../../includes/builder/frontend-builder/theme-builder/theme-builder');
	if (q.is_singular && post && et_theme_builder_is_layout_post_type(post.post_type)) throw new Error("BINA's styles manager of a Theme Builder layout edited for a post (-tb-for-) is not ported yet.");
	resource_slug = await et_theme_builder_decorate_page_resource_slug(wp, post_id, resource_slug);
	// If the post is password protected and a password has not been provided yet, no content (including any custom style) will be
	// printed: its styles go inline.
	if (!forced_inline && post && post_password_required(wp, post)) forced_inline = true;
	// Don't let previews cause existing saved static css files to be modified.
	if (is_preview) resource_slug += '-preview';
	if (forced_inline || forced_in_footer) {
		// No files: inline in the footer (output location 'footer'), the deferred part beside it with Critical CSS.
		const owner = unified_styles ? 'core' : 'builder';
		const resource_post_id = post_id || et_core_page_resource_get_the_ID(wp);
		const files = [`et-${owner}-${resource_slug}-${resource_post_id || ''}`, `et-${owner}-${resource_slug}-deferred-${resource_post_id || ''}`];
		const m = request_managers(wp);
		let manager = m.by_slug.get(files[0]);
		if (!manager) {
			manager = { post_id: resource_post_id, slugs: [`${files[0]}-cached-inline-styles`, is_critical_enabled ? `${files[1]}-cached-inline-styles` : ''], keys: ['', ''], stamp: '', exists: [false, false], data: [[], []], forced_inline: true };
			m.by_slug.set(files[0], manager);
		}
		m.builder_styles = manager; // apply_filters( 'et_builder_module_style_manager' )
		return manager;
	}
	if (!post) throw new Error("BINA's styles manager of a post that does not exist is not ported yet.");
	if (!is_critical_enabled) throw new Error("BINA's builder styles without Critical CSS are not ported yet.");
	const m = request_managers(wp);
	let manager = m.by_slug.get(`${resource_slug}-${post_id}`);
	if (!manager) {
		const files = [`et-core-${resource_slug}-${post_id}`, `et-core-${resource_slug}-deferred-${post_id}`];
		const keys = files.map(f => `wp-content/et-cache/${post_id}/${f}.min.css`) as [string, string];
		const stamp = post.post_modified_gmt;
		const exists = await Promise.all(keys.map(async key => (await wp.env.UPLOADS.head(key))?.customMetadata?.stamp === stamp)) as [boolean, boolean];
		manager = { post_id, slugs: files.map(f => `${f}-cached-inline-styles`) as [string, string], keys, stamp, exists, data: [[], []] };
		m.by_slug.set(`${resource_slug}-${post_id}`, manager);
	}
	m.builder_styles = manager; // apply_filters( 'et_builder_module_style_manager' )
	return manager;
}

// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::set_data 4.27.6 (the manager, or its deferred part)
// (a manager forced inline without Critical CSS has no deferred part: its own)
export const styles_manager_set_data = (manager: StylesManager, deferred: boolean, data: string) => { manager.data[deferred && manager.slugs[1] !== '' ? 1 : 0].push(set_data(data)); };

// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::_maybe_enqueue_static_resources 4.27.6 (the
// styles managers' files that exist, head-late)
// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::_enqueue_style 4.27.6 (after wp_print_scripts)
// @ports wp-content/themes/Divi/includes/builder/feature/CriticalCSS.php ET_Builder_Critical_CSS::builder_style_tag 4.27.6
// The managers' files that exist: the Critical CSS feature's manager prints its file inline and preloads its deferred part
// (none when empty); any other manager's files are linked. In the Customizer's preview there are no dynamic assets, so the
// feature is off (ET_Builder_Critical_CSS::enable_builder): every file links.
const critical_feature_manager = (wp: WP) => (is_customize_preview(wp) ? null : request_managers(wp).builder_styles);
async function styles_managers_head_output(wp: WP): Promise<string> {
	const m = request_managers(wp), feature = critical_feature_manager(wp);
	let out = '';
	for (const manager of m.by_slug.values()) {
		if (manager.forced_inline) continue;
		for (const [i, key] of manager.keys.entries()) {
			if (!manager.exists[i]) continue;
			const head = (await wp.env.UPLOADS.head(key))!;
			const href = esc_url(`${wp.siteurl}/${key}?ver=${Math.floor(head.uploaded.getTime() / 1000)}`);
			if (manager !== feature) out += `<link rel="stylesheet" id="${esc_attr(manager.slugs[i])}" href="${href}" />`;
			else if (i === 0) out += `<style id="et-critical-inline-css">${await (await wp.env.UPLOADS.get(key))!.text()}</style>\n`;
			else if (head.size) out += `<link rel="preload" as="style" id="${esc_attr(manager.slugs[i])}" href="${href}" onload="this.onload=null;this.rel='stylesheet';" />`;
		}
	}
	return out;
}

// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::footer_output_cb 4.27.6 (the styles managers)
// @ports wp-content/themes/Divi/includes/builder/feature/CriticalCSS.php ET_Builder_Critical_CSS::force_resource_write 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::filter_page_resource_data 4.27.6
// The managers' files that were not there: written with their data (the Critical CSS feature's manager's even empty), and the
// data printed inline under the resource's id with "-2" (their output location is still head-late's).
async function styles_managers_footer_output(wp: WP): Promise<string> {
	const m = request_managers(wp), feature = critical_feature_manager(wp);
	let out = '';
	for (const manager of m.by_slug.values()) {
		if (manager.forced_inline) continue;
		for (const [i, key] of manager.keys.entries()) {
			if (manager.exists[i]) continue;
			const data = (i === 0 ? manager.customizer ?? '' : '') + manager.data[i].join('');
			if (manager !== feature && !data) continue;
			await wp.env.UPLOADS.put(key, data, { httpMetadata: { contentType: 'text/css' }, customMetadata: { stamp: manager.stamp } });
		}
	}
	for (const manager of m.by_slug.values()) {
		// (_maybe_output_inline_resources: a resource forced inline prints under its own slug)
		if (manager.forced_inline) {
			for (const i of [0, 1]) {
				const data = manager.data[i].join('');
				if (data) out += `<style id="${esc_attr(manager.slugs[i])}">${data.replace(/<[^>]*>/g, '').trim()}</style>`;
			}
			continue;
		}
		for (const i of [0, 1]) {
			const data = manager.data[i].join('');
			if (!manager.exists[i] && data) out += `<style id="${esc_attr(`${manager.slugs[i]}-2`)}">${data.replace(/<[^>]*>/g, '')}</style>`;
		}
	}
	return out;
}

// The builder's preview page's module design resource (ET_Builder_Element::$advanced_styles_manager, made when its first module
// rendered), whose styles ET_Builder_Element::set_advanced_styles passes on at wp_footer 19.
export const preview_managers = new WeakMap<WP, StylesManager>();

// The unified resources of a builder page's first view, whose files the footer writes (per request).
const first_views = new WeakMap<WP, { post: Post; keys: string[][]; customizer: string; builder: string }>();
// The views whose unified files exist (the builder's styles are not written again).
const cached_views = new WeakSet<WP>();
// A singular page's own styles manager (not a builder page's unified styles above), made in the head.
const page_managers = new WeakMap<WP, StylesManager>();

// @ports wp-content/themes/Divi/functions.php et_divi_add_customizer_css 4.27.6 (a builder page: the unified resource)
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::setup_advanced_styles_manager 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/CriticalCSS.php ET_Builder_Critical_CSS::builder_style_tag 4.27.6
// A builder page's unified styles (et-core-unified-<id>): the Customizer's CSS (priority 10) and the builder's critical
// styles (40), with Critical CSS the deferred styles beside it (et-core-unified-deferred-<id>). Once both files exist
// the critical file prints inline and a deferred file with content is preloaded. On the first view they do not exist
// yet: the Customizer's CSS prints inline under the resource's id, and the footer writes the files (the builder's styles
// are only known once the content has rendered) and prints the builder's parts inline (footer_output_cb).
async function unified_styles_output(wp: WP, post: Post): Promise<string> {
	if (await et_builder_should_wrap_styles(wp)) throw new Error("BINA's unified styles of a custom post type (unified-cpt) are not ported yet.");
	if (!(await et_builder_is_critical_enabled(wp))) throw new Error("BINA's builder styles without Critical CSS are not ported yet.");
	const customizer = await customizer_css_resource_data(wp);
	const builder = await et_pb_get_page_custom_css(wp, post.ID);
	const keys = [`et-core-unified-${post.ID}`, `et-core-unified-deferred-${post.ID}`].map(f => [f, `wp-content/et-cache/${post.ID}/${f}.min.css`]);
	const stamp = post.post_modified_gmt;
	const file = await wp.env.UPLOADS.head(keys[0][1]);
	const deferred = await wp.env.UPLOADS.head(keys[1][1]);
	if (file?.customMetadata?.stamp === stamp && deferred?.customMetadata?.stamp === stamp) {
		cached_views.add(wp);
		let out = `<style id="et-critical-inline-css">${await (await wp.env.UPLOADS.get(keys[0][1]))!.text()}</style>\n`;
		// _enqueue_style(): the deferred file, preloaded (et_core_page_resource_tag); no Mod PageSpeed.
		if (deferred.size) {
			const href = esc_url(`${wp.siteurl}/${keys[1][1]}?ver=${Math.floor(deferred.uploaded.getTime() / 1000)}`);
			out += `<link rel="preload" as="style" id="${esc_attr(`${keys[1][0]}-cached-inline-styles`)}" href="${href}" onload="this.onload=null;this.rel='stylesheet';" />`;
		}
		return out;
	}
	first_views.set(wp, { post, keys, customizer, builder });
	return customizer ? `<style id="${esc_attr(`${keys[0][0]}-cached-inline-styles`)}">${customizer.replace(/<[^>]*>/g, '')}</style>` : '';
}

// @ports wp-content/themes/Divi/functions.php et_divi_add_customizer_css 4.27.6 (a builder page with Theme Builder layouts: the unified
// resource, its slug decorated with the layouts, is the page's styles manager)
// The page's styles manager (et-core-unified-tb-<header>-tb-<body>-tb-<footer>-<id>) takes the Customizer's CSS too: when its
// files exist they print as any styles manager's do (the critical file inline, the deferred one preloaded); on the first view
// the Customizer's CSS prints inline under the resource's id and the footer writes the files with it first, the layouts' and the
// page's styles after (set_advanced_styles: with the page's custom CSS).
async function unified_tb_styles_output(wp: WP, post: Post): Promise<string> {
	if (await et_builder_should_wrap_styles(wp)) throw new Error("BINA's unified styles of a custom post type (unified-cpt) are not ported yet.");
	if (!(await et_builder_is_critical_enabled(wp))) throw new Error("BINA's builder styles without Critical CSS are not ported yet.");
	const manager = await setup_advanced_styles_manager(wp, post.ID);
	page_managers.set(wp, manager);
	if (manager.exists[0]) return styles_managers_head_output(wp); // (the static resource has already been created)
	manager.customizer = await customizer_css_resource_data(wp);
	return (await styles_managers_head_output(wp)) + (manager.customizer ? `<style id="${esc_attr(manager.slugs[0])}">${manager.customizer.replace(/<[^>]*>/g, '')}</style>` : '');
}

// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::_maybe_create_static_resources 4.27.6 (a
// resource written where it is output, head-late; the file rewritten when its CSS changes, as for the global Customizer CSS)
// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::_enqueue_style 4.27.6 (after
// wp_print_scripts: the link printed; no et_core_page_resource_tag filters here, Critical CSS is off in the Visual Builder)
// A builder page in the Visual Builder: et_divi_add_customizer_css's resource is "unified-vb" (et-core-unified-vb-<id>), with the
// Customizer's CSS only: the builder's own styles manager is not set up there (ET_Builder_Element::set_style skips it when
// et_fb_is_enabled()). Its file is written in the head and linked from the first view on.
// A custom post type's (a Theme Builder layout's) is "unified-cpt-vb", its selectors wrapped (customizer-css.ts); a layout's slug
// names the main post it is edited for (et_theme_builder_decorate_page_resource_slug: "-tb-for-<id>", here the layout itself); a
// page's names the Theme Builder layouts it has ("-tb-<id>" for each area the template overrides).
async function unified_vb_styles_output(wp: WP, post: Post): Promise<string> {
	const cpt = await et_builder_should_wrap_styles(wp);
	const { et_theme_builder_is_layout_post_type } = await import('../../includes/builder/frontend-builder/theme-builder/theme-builder');
	if (cpt && !et_theme_builder_is_layout_post_type(post.post_type)) throw new Error("BINA's unified styles of a custom post type (unified-cpt-vb) are not ported yet.");
	const data = await customizer_css_resource_data(wp);
	if (!data) return ''; // no data: moved on to the footer, empty there too
	const { et_theme_builder_decorate_page_resource_slug } = await import('../../includes/builder/frontend-builder/theme-builder/theme-builder');
	const filename = `et-core-${await et_theme_builder_decorate_page_resource_slug(wp, post.ID, `unified${cpt ? '-cpt' : ''}-vb`)}-${post.ID}`;
	const key = `wp-content/et-cache/${post.ID}/${filename}.min.css`;
	const version = await et_cache_file(wp, key, data);
	return `<link rel="stylesheet" id="${esc_attr(`${filename}-cached-inline-styles`)}" href="${esc_url(`${wp.siteurl}/${key}?ver=${version}`)}" />`;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::set_advanced_styles 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::filter_page_resource_data 4.27.6
// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::footer_output_cb 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/CriticalCSS.php ET_Builder_Critical_CSS::force_resource_write 4.27.6
// The footer of a builder page's first view: the builder's styles split into the critical ones (with the page's custom
// CSS, after the Customizer's in the unified file) and the deferred ones; both files written (even empty), and each
// part printed inline under its resource's id with "-2" (the head printed the Customizer's CSS under the first one).
add_action('wp_footer', 'ET_Core_PageResource::footer_output_cb', async (wp: WP) => {
	const first = first_views.get(wp);
	if (!first) {
		// ET_Builder_Element::set_advanced_styles (wp_footer 19): the page's styles go to the builder's own manager when its file is
		// not there: a singular page's, made in the head (a builder page's with its custom CSS), the builder's preview page's (made
		// as its first module rendered), else, when modules rendered off a singular page, post 0's (forced inline).
		const own = page_managers.get(wp) ?? preview_managers.get(wp);
		const has_styles = !!(get_style(wp) || get_style(wp, true));
		const manager = own ?? (!cached_views.has(wp) && has_styles ? await setup_advanced_styles_manager(wp, 0) : undefined);
		if (manager && !(manager.exists[0] && manager.exists[1])) {
			// (the page's custom CSS when a post of the request uses the builder: et_pb_get_page_custom_css() of the post, or of the
			// global post; before the critical styles, else before the others)
			const custom = await et_core_is_builder_used_on_current_request(wp) ? await et_pb_get_page_custom_css(wp, page_managers.has(wp) ? manager.post_id : wp.globals.post?.ID ?? 0) : '';
			const critical = get_style(wp, true), styles = get_style(wp);
			if (!critical) { if (custom + styles) styles_manager_set_data(manager, true, custom + styles); }
			else { styles_manager_set_data(manager, false, custom + critical); if (styles) styles_manager_set_data(manager, true, styles); }
		}
		return styles_managers_footer_output(wp);
	}
	const critical = get_style(wp, true), styles = get_style(wp);
	// set_advanced_styles(): no critical styles: everything is deferred.
	const critical_data = critical ? set_data(first.builder + critical) : '';
	const deferred_data = critical ? (styles ? set_data(styles) : '') : (first.builder + styles ? set_data(first.builder + styles) : '');
	const { post, keys } = first;
	const stamp = post.post_modified_gmt;
	await wp.env.UPLOADS.put(keys[0][1], first.customizer + critical_data, { httpMetadata: { contentType: 'text/css' }, customMetadata: { stamp } });
	await wp.env.UPLOADS.put(keys[1][1], deferred_data, { httpMetadata: { contentType: 'text/css' }, customMetadata: { stamp } });
	let out = '';
	for (const [i, data] of [critical_data, deferred_data].entries()) {
		if (data) out += `<style id="${esc_attr(`${keys[i][0]}-cached-inline-styles-2`)}">${data.replace(/<[^>]*>/g, '')}</style>`;
	}
	return out;
}, 20, THEME);

// @ports wp-content/themes/Divi/core/functions.php et_core_is_builder_used_on_current_request 4.27.6 (a post of the main query with
// the builder switched on: _et_pb_use_builder, which a Divi Library item made in its list does not have)
// @ports wp-content/themes/Divi/functions.php et_divi_filter_et_core_is_builder_used_on_current_request 4.27.6
async function et_core_is_builder_used_on_current_request(wp: WP): Promise<boolean> {
	const q = wp.globals.wp_query;
	if (!q) return false;
	let used = false;
	for (const p of q.posts ?? []) if (strval(await get_post_meta(wp, p.ID, '_et_pb_use_builder')) === 'on') { used = true; break; }
	if (used && !q.is_singular) used = (await et_get_option(wp, 'divi_blog_style', 'false')) === 'on';
	return used;
}

// @ports wp-content/themes/Divi/functions.php et_divi_add_customizer_css 4.27.6 (the resource: global, inline in previews)
// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::head_late_output_cb 4.27.6 (create
// the file, link it, or print it inline)
// Divi writes the file once and serves it until the cache is cleared; here the CSS is made on every request and the
// file rewritten when it changes, so it is never stale.
add_action('wp_head', 'ET_Core_PageResource::head_late_output_cb', async (wp: WP) => {
	// (et_divi_add_customizer_css runs on the wp action, which a REST request never reaches: no resource to print)
	if (wp.globals.rest_page) return '';
	// (imported here: frontend-builder/ loads after this file, so a static import would move other modules' callbacks)
	const in_vb = await (await import('../../includes/builder/frontend-builder/init')).ET_FB_ENABLED(wp);
	const q = wp.globals.wp_query!;
	const post = wp.globals.post;
	if (!resource_ids.has(wp) && post) resource_ids.set(wp, post.ID); // et_core_page_resource_get_the_ID()'s static
	const post_preview = q.is_preview || wp.url.searchParams.has('et_pb_preview_nonce');
	const is_preview = post_preview || is_customize_preview(wp);
	const is_singular = q.is_singular;
	const disabled_global = (await et_get_option(wp, 'et_pb_static_css_file', 'on')) === 'off';
	const disabled_post = disabled_global || (is_singular && !!post && strval(await get_post_meta(wp, post.ID, '_et_pb_static_css_file')) === 'off');
	const protected_post = !!post && post_password_required(wp, post);
	const forced_inline = is_preview || disabled_global || disabled_post || protected_post;
	// ET_Builder_Element::setup_advanced_styles_manager: the builder's styles, forced inline by a post preview only.
	const builder_inline = post_preview || disabled_global || disabled_post || protected_post;
	const builder_in_footer = (await et_get_option(wp, 'et_pb_css_in_footer', 'off')) === 'on';
	// et_divi_add_customizer_css: a builder page's Customizer CSS goes in its unified styles.
	const unified_styles = is_singular && !!post && !forced_inline && !builder_in_footer && await et_core_is_builder_used_on_current_request(wp);
	// The Theme Builder's layouts in use (their resource slugs: et_theme_builder_decorate_page_resource_slug).
	const { et_theme_builder_get_template_layouts } = await import('../../includes/builder/frontend-builder/theme-builder/theme-builder');
	const layouts = await et_theme_builder_get_template_layouts(wp);
	const tb_layouts = layouts ? (['et_header_layout', 'et_body_layout', 'et_footer_layout'] as const).filter(type => layouts[type].override).map(type => layouts[type].id) : [];
	// (in the Visual Builder the resource is the Customizer's CSS alone, its slug decorated: unified_vb_styles_output; on the site
	// the page's unified file also takes the layouts' styles: unified_tb_styles_output)
	if (unified_styles && tb_layouts.length && !in_vb) return unified_tb_styles_output(wp, post!);
	if (unified_styles && in_vb) return unified_vb_styles_output(wp, post!);
	if (unified_styles) return unified_styles_output(wp, post!);
	const filename = `et-divi-customizer${is_preview ? '-preview' : ''}${in_vb ? '-vb' : ''}-global`; // et-{owner}-{slug}-{post_id}
	const slug = `${filename}-cached-inline-styles`;
	const data = await customizer_css_resource_data(wp);
	// _maybe_enqueue_static_resources, then _maybe_output_inline_resources: the linked files first.
	let out = '', inline = '';
	// Nothing to write or print when there is no CSS (it would move on to the footer, empty there too).
	if (data && forced_inline) inline += `<style id="${esc_attr(slug)}">${data.replace(/<[^>]*>/g, '')}</style>`;
	else if (data) {
		const key = `wp-content/et-cache/global/${filename}.min.css`;
		const version = await et_cache_file(wp, key, data);
		// _enqueue_style(): wp_print_scripts has run, so the link prints here.
		out += `<link rel="stylesheet" id="${esc_attr(slug)}" href="${esc_attr(`${wp.siteurl}/${key}?ver=${version}`)}" />`;
	}
	// A singular page's builder styles: its styles manager (et-core-unified-<id>, with Theme Builder layouts -tb-<id>… in the
	// slug, priority 40), made where the builder loads its modules; with Critical CSS on, the above-the-fold part prints inline,
	// the deferred part is preloaded when not empty. The files are made on the first view (in the footer, with the styles of
	// the layouts and the page), printed from the next one on, and gone when Divi clears the page's files: everything
	// (switch_theme, customize_save_after), or the post's own when it is saved (save_post_cb: another post_modified_gmt).
	// With the styles in the footer, static CSS files off or a password protected post, the manager is forced inline: no files,
	// its styles printed in the footer (setup_advanced_styles_manager). (not in the Visual Builder: its builder styles manager is
	// not set up there; not in a post preview: not ported, it throws when styles are to be printed)
	if (is_singular && post && !in_vb && !q.is_preview && (builder_inline || builder_in_footer || await et_builder_is_critical_enabled(wp))) {
		page_managers.set(wp, await setup_advanced_styles_manager(wp, post.ID));
	}
	// Off a singular page, each Theme Builder layout's own styles manager (unified-cpt-<layout id>, or its module design resource
	// forced inline), made at template_include (et_theme_builder_frontend_enqueue_styles).
	const { layout_styles_managers } = await import('../../includes/builder/frontend-builder/theme-builder/frontend');
	for (const layout_id of layout_styles_managers.get(wp) ?? []) await setup_advanced_styles_manager(wp, layout_id);
	out += await styles_managers_head_output(wp);
	return out + inline;
}, 103, THEME);

// @ports wp-content/themes/Divi/core/components/init.php et_core_page_resource_auto_clear 4.27.6
// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::do_remove_static_resources 4.27.6 (all of et-cache)
export async function remove_all_static_resources(wp: WP) {
	let cursor: string | undefined;
	do {
		const page = await wp.env.UPLOADS.list({ prefix: 'wp-content/et-cache/', cursor });
		if (page.objects.length) await wp.env.UPLOADS.delete(page.objects.map(o => o.key));
		cursor = page.truncated ? page.cursor : undefined;
	} while (cursor);
}
// (on switch_theme the builder's classes autoload, so the feature caches and the post meta caches go too: post 'all' is no post)
add_action('switch_theme', 'et_core_page_resource_auto_clear', async (wp: WP) => {
	await remove_all_static_resources(wp);
	await purge_feature_caches(wp);
}, 10, THEME);
// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::do_remove_static_resources 4.27.6 (no post:
// the Google Fonts and dynamic assets feature caches, the builder's post meta caches)
async function purge_feature_caches(wp: WP) {
	const { delete_option } = await import('../../../../../wp-includes/option');
	await delete_option(wp, '_et_builder_gf_feature_cache'); // ET_Builder_Google_Fonts_Feature::purge_cache()
	await delete_option(wp, '_et_builder_da_feature_cache'); // ET_Builder_Dynamic_Assets_Feature::purge_cache()
	// ET_Builder_Module_Features::purge_cache() and the post meta caches (delete_post_meta_by_key).
	for (const key of ['et_enqueued_post_fonts', '_et_dynamic_cached_shortcodes', '_et_dynamic_cached_attributes', '_et_builder_module_features_cache']) {
		await wp.db.prepare('DELETE FROM wp_postmeta WHERE meta_key = ?').bind(key).run();
	}
}
// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::remove_static_resources 4.27.6 (for 'all'
// posts and owners, not forced unless asked: a user who can edit posts (not cron). Slug 'all' (after_setup_theme): all of
// et-cache; the builder's feature caches are not loaded yet there, and the remove-all flag goes when forced. Slug 'dynamic' (the
// Theme Builder's save, a request where the builder has loaded): the files its globs match, then the feature and post meta caches)
// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::do_remove_static_resources 4.27.6 (post 'all':
// the files its globs match for the slug; then, as for no post, the Google Fonts and dynamic assets feature caches and the
// builder's post meta caches go. Its DONOTCACHEPAGE marker file is for caching plugins: not written here)
export async function remove_static_resources(wp: WP, force = false, slug: 'all' | 'dynamic' = 'all') {
	// Dynamic imports: this file loads early, its static imports must not change which modules load first.
	const { current_user_can } = await import('../../../../../wp-includes/capabilities');
	if (!wp.user || !(await current_user_can(wp, 'edit_posts'))) return;
	const { delete_option } = await import('../../../../../wp-includes/option');
	if (slug === 'all') {
		await remove_all_static_resources(wp);
		if (force) await delete_option(wp, 'et_core_page_resource_remove_all');
		return;
	}
	const own = new RegExp(`^et-.*-${slug}`), dynamic = /^et-.*-dynamic/, tb_or_wpe = new RegExp(`^et-.*-${slug}-.*(tb|wpe)-`);
	const matches = (key: string) => {
		const dirs = key.slice('wp-content/et-cache/'.length).split('/');
		const file = dirs.pop()!;
		if (!dirs.length) return /^et-.*-/.test(file); // {cache}/et-*-*
		if (dirs.length === 1) return own.test(file); // {cache}/*/et-*-{slug}* (and the archive pages' dynamic files)
		if (dirs.length === 2 && dirs[0] === 'author' && dynamic.test(file)) return true;
		if (dirs.length === 3 && dirs[0] === 'taxonomy' && dynamic.test(file)) return true;
		return dirs.length <= 3 && tb_or_wpe.test(file); // the Theme Builder's and WP templates' files, up to three folders down
	};
	let cursor: string | undefined;
	do {
		const page = await wp.env.UPLOADS.list({ prefix: 'wp-content/et-cache/', cursor });
		const keys = page.objects.map(o => o.key).filter(matches);
		if (keys.length) await wp.env.UPLOADS.delete(keys);
		cursor = page.truncated ? page.cursor : undefined;
	} while (cursor);
	await purge_feature_caches(wp);
}

// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::do_remove_static_resources 4.27.6 (one post,
// every owner and slug: the files the globs name, from R2; the post's meta caches; DONOTCACHEPAGE. No cache plugins here)
async function remove_post_static_resources(wp: WP, post_id: number) {
	const dir = 'wp-content/et-cache';
	const g = (pattern: string) => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '[^/]*')}$`);
	const id = String(post_id);
	const globs = [
		`${dir}/et-*-*`, `${dir}/${id}/et-*-**`,
		`${dir}/*/et-*-*-*tb-${id}*`, `${dir}/*/*/et-*-*-*tb-${id}*`, `${dir}/*/*/*/et-*-*-*tb-${id}*`,
		`${dir}/*/et-*-*-*tb-for-${id}*`, `${dir}/*/*/et-*-*-*tb-for-${id}*`, `${dir}/*/*/*/et-*-*-*tb-for-${id}*`,
		`${dir}/taxonomy/*/*/et-*-dynamic*`, `${dir}/author/*/et-*-dynamic*`, `${dir}/archive/et-*-dynamic*`, `${dir}/search/et-*-dynamic*`,
		`${dir}/notfound/et-*-dynamic*`, `${dir}/home/et-*-dynamic*`,
		`${dir}/*/et-*-*-*wpe-${id}*`, `${dir}/*/*/et-*-*-*wpe-${id}*`, `${dir}/*/*/*/et-*-*-*wpe-${id}*`,
	].map(g);
	let cursor: string | undefined;
	do {
		const page = await wp.env.UPLOADS.list({ prefix: `${dir}/`, cursor });
		const doomed = page.objects.map(o => o.key).filter(k => globs.some(r => r.test(k)));
		if (doomed.length) await wp.env.UPLOADS.delete(doomed);
		cursor = page.truncated ? page.cursor : undefined;
	} while (cursor);
	const { delete_post_meta } = await import('../../../../../wp-includes/post');
	for (const key of ['et_enqueued_post_fonts', '_et_dynamic_cached_shortcodes', '_et_dynamic_cached_attributes', '_et_builder_module_features_cache']) await delete_post_meta(wp, post_id, key);
	await wp.env.UPLOADS.put(`${dir}/DONOTCACHEPAGE`, ''); // the next request is not cached
	const { do_action } = await import('../../../../../wp-includes/plugin');
	await do_action(wp, 'et_core_static_resources_removed', post_id);
}
// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::save_post_cb 4.27.6 (a Divi Library
// layout that is a global module, row or section clears every page's resources: all of et-cache, the feature caches and the
// post meta caches)
// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::remove_static_resources 4.27.6 (not during an
// autosave; a user who can edit posts)
add_action('save_post', 'ET_Core_PageResource::save_post_cb', async (wp: WP, post_id: number, post: Post) => {
	const { current_user_can } = await import('../../../../../wp-includes/capabilities');
	if (!(await current_user_can(wp, 'edit_posts'))) return;
	// A global module, row or section of the Divi Library: every post's resources (its content is in their styles)
	if (post.post_type === 'et_pb_layout') {
		const slugs = async (taxonomy: string) => (await wp.db.prepare(`SELECT t.slug FROM wp_term_relationships r JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id
			JOIN wp_terms t ON t.term_id = tt.term_id WHERE r.object_id = ? AND tt.taxonomy = ?`).bind(post_id, taxonomy).all<{ slug: string }>()).results.map(r => r.slug);
		const scope = await slugs('scope'), types = await slugs('layout_type');
		// (post 'all': absint() 0, so as for no post the feature caches and every post's meta caches go too)
		if (scope.includes('global') && types.some(t => ['module', 'row', 'section'].includes(t))) {
			await remove_all_static_resources(wp);
			return purge_feature_caches(wp);
		}
	}
	await remove_post_static_resources(wp, post_id);
}, 10, THEME);
// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::customize_save_after_cb 4.27.6
add_action('customize_save_after', 'ET_Core_PageResource::customize_save_after_cb', remove_all_static_resources, 10, THEME);
