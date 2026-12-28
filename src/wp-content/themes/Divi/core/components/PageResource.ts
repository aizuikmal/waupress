// ← wp-content/themes/Divi/core/components/PageResource.php: ET_Core_PageResource, CSS Divi generates for a page and
// serves as a static file in et-cache (here in R2), or inline when it cannot (previews, protected posts): the Customizer's
// CSS (et-divi-customizer-global) and a singular page's unified styles (et-core-unified-<id>: the builder's styles, and
// on a builder page the Customizer's CSS too).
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

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_get_page_custom_css 4.27.6 (the page settings that print
// CSS, when they differ from their defaults: not ported yet)
async function et_pb_get_page_custom_css(wp: WP, post_id: number): Promise<string> {
	const defaults: Record<string, string> = {
		_et_pb_custom_css: '', _et_pb_light_text_color: '#ffffff', _et_pb_dark_text_color: '#666666', _et_pb_content_area_background_color: 'rgba(255,255,255,0)',
		_et_pb_section_background_color: '#ffffff', _et_pb_page_z_index: '', '_et_pb_overflow-x': '', '_et_pb_overflow-y': '',
	};
	for (const [key, value] of Object.entries(defaults)) {
		const saved = strval(await get_post_meta(wp, post_id, key));
		if (saved !== '' && saved !== value) throw new Error(`BINA's page settings CSS (${key}) is not ported yet.`);
	}
	return '';
}

// The unified resources of a builder page's first view, whose files the footer writes (per request).
const first_views = new WeakMap<WP, { post: Post; keys: string[][]; customizer: string; builder: string }>();
// The views whose unified files exist (the builder's styles are not written again).
const cached_views = new WeakSet<WP>();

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

// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::_maybe_create_static_resources 4.27.6 (a
// resource written where it is output, head-late; the file rewritten when its CSS changes, as for the global Customizer CSS)
// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::_enqueue_style 4.27.6 (after
// wp_print_scripts: the link printed; no et_core_page_resource_tag filters here, Critical CSS is off in the Visual Builder)
// A builder page in the Visual Builder: et_divi_add_customizer_css's resource is "unified-vb" (et-core-unified-vb-<id>), with the
// Customizer's CSS only: the builder's own styles manager is not set up there (ET_Builder_Element::set_style skips it when
// et_fb_is_enabled()). Its file is written in the head and linked from the first view on.
// A custom post type's (a Theme Builder layout's) is "unified-cpt-vb", its selectors wrapped (customizer-css.ts); a layout's slug
// names the main post it is edited for (et_theme_builder_decorate_page_resource_slug: "-tb-for-<id>", here the layout itself).
async function unified_vb_styles_output(wp: WP, post: Post): Promise<string> {
	const cpt = await et_builder_should_wrap_styles(wp);
	const { et_theme_builder_is_layout_post_type } = await import('../../includes/builder/frontend-builder/theme-builder/theme-builder');
	if (cpt && !et_theme_builder_is_layout_post_type(post.post_type)) throw new Error("BINA's unified styles of a custom post type (unified-cpt-vb) are not ported yet.");
	const data = await customizer_css_resource_data(wp);
	if (!data) return ''; // no data: moved on to the footer, empty there too
	const main_post_id = wp.globals.wp_query?.posts[0]?.ID ?? post.ID; // ET_Post_Stack::get_main_post_id()
	const filename = `et-core-unified${cpt ? '-cpt' : ''}-vb${et_theme_builder_is_layout_post_type(post.post_type) ? `-tb-for-${main_post_id}` : ''}-${post.ID}`;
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
		// The other places Divi prints the builder's styles (the module-design resource: previews, protected posts, static
		// CSS off, a page that is not a builder page) are not ported yet.
		if (!cached_views.has(wp) && (get_style(wp) || get_style(wp, true))) {
			throw new Error("BINA's builder styles outside a builder page's unified styles (et-builder-module-design) are not ported yet.");
		}
		return '';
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
	const q = wp.globals.wp_query!;
	let used = false;
	for (const p of q.posts) if (strval(await get_post_meta(wp, p.ID, '_et_pb_use_builder')) === 'on') { used = true; break; }
	if (used && !q.is_singular) used = (await et_get_option(wp, 'divi_blog_style', 'false')) === 'on';
	return used;
}

// @ports wp-content/themes/Divi/functions.php et_divi_add_customizer_css 4.27.6 (the resource: global, inline in previews)
// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::head_late_output_cb 4.27.6 (create
// the file, link it, or print it inline)
// Divi writes the file once and serves it until the cache is cleared; here the CSS is made on every request and the
// file rewritten when it changes, so it is never stale.
add_action('wp_head', 'ET_Core_PageResource::head_late_output_cb', async (wp: WP) => {
	// (imported here: frontend-builder/ loads after this file, so a static import would move other modules' callbacks)
	const in_vb = await (await import('../../includes/builder/frontend-builder/init')).ET_FB_ENABLED(wp);
	const q = wp.globals.wp_query!;
	const post = wp.globals.post;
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
	const { et_theme_builder_is_layout_post_type } = await import('../../includes/builder/frontend-builder/theme-builder/theme-builder');
	const editing_layout = !!post && et_theme_builder_is_layout_post_type(post.post_type); // the Visual Builder of the Theme Builder
	if (unified_styles && tb_layouts.length && !(in_vb && editing_layout)) throw new Error("BINA's unified styles of a builder page with Theme Builder layouts are not ported yet.");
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
	// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::setup_advanced_styles_manager 4.27.6
	// @ports wp-content/themes/Divi/includes/builder/feature/CriticalCSS.php ET_Builder_Critical_CSS::builder_style_tag 4.27.6
	// A singular page's builder styles (et-core-unified-<id>, priority 40), with Critical CSS on: the above-the-fold
	// part printed inline, the deferred part (empty) left out. Divi prints them once their et-cache files exist,
	// from a page's second view on; without builder modules both are empty.
	// (not in the Visual Builder: its builder styles manager is not set up there)
	if (is_singular && post && !in_vb && !builder_inline && !builder_in_footer && await et_builder_is_critical_enabled(wp)) {
		// The page's unified style files in et-cache (the styles and their deferred part): made (empty) on the first view,
		// printed from the next one on, and gone when Divi clears the page's files: everything (switch_theme,
		// customize_save_after), or the post's own when it is saved (save_post_cb: another post_modified_gmt).
		// With Theme Builder layouts the slug names them (et_theme_builder_decorate_page_resource_slug: unified-tb-<id>…).
		const slug = `unified${tb_layouts.map(id => `-tb-${id}`).join('')}`;
		const keys = [`et-core-${slug}-${post.ID}`, `et-core-${slug}-deferred-${post.ID}`].map(f => [f, `wp-content/et-cache/${post.ID}/${f}.min.css`]);
		const stamp = post.post_modified_gmt;
		const file = await wp.env.UPLOADS.head(keys[0][1]);
		if (file?.customMetadata?.stamp !== stamp) {
			// (not written by the Customizer's preview: no dynamic assets there)
			if (!is_customize_preview(wp)) for (const [, key] of keys) await wp.env.UPLOADS.put(key, '', { httpMetadata: { contentType: 'text/css' }, customMetadata: { stamp } });
		} else if (!is_customize_preview(wp)) out += '<style id="et-critical-inline-css"></style>\n';
		else {
			// ET_Builder_Critical_CSS::enable_builder: no dynamic assets in the preview, so Critical CSS is off and both files
			// link (?ver=: when the file was written).
			for (const [f, key] of keys) {
				const at = (await wp.env.UPLOADS.head(key))?.uploaded ?? file.uploaded;
				out += `<link rel="stylesheet" id="${f}-cached-inline-styles" href="${esc_attr(`${wp.siteurl}/${key}?ver=${Math.floor(at.getTime() / 1000)}`)}" />`;
			}
		}
	}
	// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_enqueue_styles 4.27.6
	// Off a singular page, each Theme Builder layout's own styles manager (unified-cpt-<layout id>, made at template_include):
	// its (empty: a layout's module styles are not ported) files are written on the first view, printed from the next one on.
	const { layout_styles_managers } = await import('../../includes/builder/frontend-builder/theme-builder/frontend');
	for (const layout_id of layout_styles_managers.get(wp) ?? []) {
		if (builder_inline || builder_in_footer || !(await et_builder_is_critical_enabled(wp))) throw new Error("BINA's Theme Builder layout styles without Critical CSS are not ported yet.");
		const keys = [`et-core-unified-cpt-${layout_id}`, `et-core-unified-cpt-deferred-${layout_id}`].map(f => `wp-content/et-cache/${layout_id}/${f}.min.css`);
		const { get_post } = await import('../../../../../wp-includes/post');
		const stamp = (await get_post(wp, layout_id))?.post_modified_gmt ?? '';
		const file = await wp.env.UPLOADS.head(keys[0]);
		const deferred = await wp.env.UPLOADS.head(keys[1]);
		if (file?.customMetadata?.stamp === stamp && deferred?.customMetadata?.stamp === stamp) out += `<style id="et-critical-inline-css">${await (await wp.env.UPLOADS.get(keys[0]))!.text()}</style>\n`;
		else for (const key of keys) await wp.env.UPLOADS.put(key, '', { httpMetadata: { contentType: 'text/css' }, customMetadata: { stamp } });
	}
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
add_action('switch_theme', 'et_core_page_resource_auto_clear', remove_all_static_resources, 10, THEME);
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
	await delete_option(wp, '_et_builder_gf_feature_cache'); // ET_Builder_Google_Fonts_Feature::purge_cache()
	await delete_option(wp, '_et_builder_da_feature_cache'); // ET_Builder_Dynamic_Assets_Feature::purge_cache()
	// ET_Builder_Module_Features::purge_cache() and the post meta caches (delete_post_meta_by_key).
	for (const key of ['et_enqueued_post_fonts', '_et_dynamic_cached_shortcodes', '_et_dynamic_cached_attributes', '_et_builder_module_features_cache']) {
		await wp.db.prepare('DELETE FROM wp_postmeta WHERE meta_key = ?').bind(key).run();
	}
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
// layout that is a global module, row or section clears every page's resources: all of et-cache, as remove_static_resources)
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
		if (scope.includes('global') && types.some(t => ['module', 'row', 'section'].includes(t))) return remove_all_static_resources(wp);
	}
	await remove_post_static_resources(wp, post_id);
}, 10, THEME);
// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::customize_save_after_cb 4.27.6
add_action('customize_save_after', 'ET_Core_PageResource::customize_save_after_cb', remove_all_static_resources, 10, THEME);
