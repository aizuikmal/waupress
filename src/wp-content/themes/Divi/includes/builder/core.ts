// ← wp-content/themes/Divi/includes/builder/core.php: the builder's helpers the theme's pages ask (is this post built
// with the builder, are its styles wrapped for a custom post type).
import type { PhpValue } from '../../../../../php';
import type { WP } from '../../../../../wp-settings';
import { get_option } from '../../../../../wp-includes/option';
import { add_action, add_filter } from '../../../../../wp-includes/plugin';
import { add_shortcode_condition } from '../../../../../wp-includes/shortcodes';
import { et_update_option } from '../../epanel/custom_functions';
import { get_post, get_post_meta, register_post_type } from '../../../../../wp-includes/post';
import { register_taxonomy } from '../../../../../wp-includes/taxonomy';
import { get_user_role } from '../../../../../wp-includes/user';
import { et_core_get_saved_google_fonts, et_core_get_websafe_fonts, et_core_parse_google_fonts_json, et_core_use_google_fonts, type EtFont } from '../../core/functions';
import { THEME } from '../../theme';

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_is_pagebuilder_used 4.27.6
export async function et_pb_is_pagebuilder_used(wp: WP, page_id: number): Promise<boolean> {
	if ((await get_post_meta(wp, page_id, '_et_pb_use_builder')) === 'on') return true;
	const type = page_id ? (await get_post(wp, page_id))?.post_type : undefined;
	return type === 'et_pb_layout' || type === 'layout';
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_default_post_types 4.27.6
const DEFAULT_POST_TYPES = ['post', 'page', 'project', 'et_pb_layout'];

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_should_wrap_styles 4.27.6 (no custom post types are
// registered here: only a post of another type built with the builder)
export async function et_builder_should_wrap_styles(wp: WP): Promise<boolean> {
	const post = wp.globals.post;
	if (!post || !wp.globals.wp_query?.is_singular || DEFAULT_POST_TYPES.includes(post.post_type)) return false;
	return et_pb_is_pagebuilder_used(wp, post.ID);
}

// @ports wp-content/themes/Divi/includes/builder/core.php wp_img_tag_add_auto_sizes 4.27.6 (Divi turns WordPress's
// auto-sizes off: it lazy-loads its own way)
add_filter('wp_img_tag_add_auto_sizes', '__return_false', () => false, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_register_posttypes 4.27.6 (the project post type and its
// two taxonomies: the labels and flags the admin menu, the toolbar and the Menus screen read)
register_post_type(THEME, {
	name: 'project', public: true, capability_type: 'post', hierarchical: false, has_archive: true, show_ui: true, show_in_nav_menus: true, menu_position: null,
	labels: { name: 'Projects', singular_name: 'Project', add_new_item: 'Add New Project', all_items: 'All Projects', search_items: 'Search Projects' },
});
register_taxonomy(THEME, {
	name: 'project_category', object_type: ['project'], hierarchical: true, show_ui: true,
	labels: { name: 'Project Categories', singular_name: 'Project Category', search_items: 'Search Categories', all_items: 'All Categories', menu_name: 'Categories' },
});
register_taxonomy(THEME, {
	name: 'project_tag', object_type: ['project'], hierarchical: false, show_ui: true,
	labels: { name: 'Project Tags', singular_name: 'Project Tag', search_items: 'Search Tags', all_items: 'All Tags', menu_name: 'Tags' },
});

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_get_role_settings 4.27.6
const et_pb_get_role_settings = async (wp: WP) => (await get_option(wp, 'et_pb_role_settings', {})) as Record<string, Record<string, string>>;

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_is_allowed 4.27.6 (the current user; no multisite)
export async function et_pb_is_allowed(wp: WP, capabilities: string | string[]): Promise<boolean> {
	const saved = await et_pb_get_role_settings(wp);
	const role = wp.user ? await get_user_role(wp.db, wp.user.ID) : ''; // et_pb_get_current_user_role
	if (!role) return false;
	const dangerous = ['theme_builder', 'read_dynamic_content_custom_fields'];
	const allowlist = ['administrator', 'et_support_elevated', 'et_support'];
	for (const capability of [capabilities].flat()) {
		if (saved?.[role]?.[capability]) return saved[role][capability] === 'on';
		if (dangerous.includes(capability) && !allowlist.includes(role)) return false;
	}
	return true;
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_portability_link 4.27.6 (`view`: as for et_core_portability_link)
export async function et_builder_portability_link(wp: WP, context: string, view: boolean, attributes: Record<string, string> = {}): Promise<string> {
	const caps: Record<string, string> = { et_builder: 'et_builder_portability', et_builder_layouts: 'et_builder_layouts_portability', et_divi_mods: 'et_divi_mods_portability', et_pb_roles: 'et_pb_roles_portability', epanel: 'epanel_portability' };
	const cap = caps[context] ?? '';
	if (cap && !(await et_pb_is_allowed(wp, cap))) return '';
	const { et_core_portability_link } = await import('../../core/components/Portability'); // (Portability.ts imports this file)
	return et_core_portability_link(wp, context, view, attributes);
}

// @ports wp-content/themes/Divi/includes/builder/framework.php et_builder_load_framework 4.27.6 (the builder's shortcodes, its
// modules and ab-testing.php's [et_pb_split_track], exist only when the framework loads: always outside wp-admin, on the
// wp-admin pages et_builder_should_load_framework lists. wp-admin has no init action yet: decided as the first
// admin_enqueue_scripts callback, before anything prints the shortcodes' names)
add_shortcode_condition(THEME, (wp, tag) => !tag.startsWith('et_pb_') || wp.globals.et_builder_framework_loaded !== false);
add_action('admin_enqueue_scripts', 'et_builder_load_framework', async (wp: WP) => { wp.globals.et_builder_framework_loaded = await et_builder_should_load_framework(wp); }, -1e9, THEME);

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_should_load_framework 4.27.6 (no WP-CLI, imports,
// WPML; the backend builder is off: et_bfb_settings is not ported)
export async function et_builder_should_load_framework(wp: WP): Promise<boolean> {
	const path = wp.url.pathname;
	if (!path.startsWith('/wp-admin/')) return true;
	const pagenow = path.slice('/wp-admin/'.length) || 'index.php';
	const q = wp.url.searchParams;
	const required = ['edit.php', 'post.php', 'post-new.php', 'admin.php', 'customize.php', 'edit-tags.php', 'admin-ajax.php', 'export.php', 'options-permalink.php', 'themes.php', 'revision.php', 'widgets.php', 'site-editor.php'];
	const specific = ['edit.php', 'post.php', 'post-new.php', 'admin.php', 'edit-tags.php'];
	if (!required.includes(pagenow)) return false;
	if (!specific.includes(pagenow)) return true;
	const post_id = Number(q.get('post') ?? 0) || 0;
	const post_type = post_id ? (await get_post(wp, post_id))?.post_type : undefined;
	const is_edit_library_page = ['edit.php', 'post.php', 'post-new.php'].includes(pagenow) && (q.get('post_type') === 'et_pb_layout' || post_type === 'et_pb_layout');
	const is_extra_builder = post_type === 'layout';
	const is_edit_page_not_bfb = ['post-new.php', 'post.php'].includes(pagenow);
	const page = q.get('page');
	const is_role_editor_page = pagenow === 'admin.php' && page === 'et_divi_role_editor';
	const is_theme_builder_page = pagenow === 'admin.php' && page === 'et_theme_builder';
	const is_import_page = pagenow === 'admin.php' && q.get('import') === 'wordpress';
	const is_edit_layout_category_page = pagenow === 'edit-tags.php' && ['layout_category', 'layout_tag', 'layout_pack'].includes(q.get('taxonomy') ?? '');
	return is_edit_library_page || is_role_editor_page || is_edit_layout_category_page || is_import_page || is_edit_page_not_bfb || is_extra_builder || is_theme_builder_page;
}

// ---- Fonts ----

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_websafe_fonts 4.27.6
export const et_builder_get_websafe_fonts = () => et_core_get_websafe_fonts();

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_font_weight_list 4.27.6
export const et_builder_get_font_weight_list = (): Record<string, string> => ({
	100: 'Thin', 200: 'Ultra Light', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semi Bold', 700: 'Bold', 800: 'Ultra Bold', 900: 'Heavy',
});

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_custom_fonts 4.27.6
export async function et_builder_get_custom_fonts(wp: WP): Promise<PhpValue> {
	const fonts = await get_option(wp, 'et_uploaded_fonts', []);
	return fonts && typeof fonts === 'object' ? fonts : [];
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_google_fonts 4.27.6 (et_builder_google_fonts_sync
// fetches the list only with a Google API key, which these sites don't have: the saved cache, else the theme's list)
export async function et_builder_get_google_fonts(wp: WP): Promise<Record<string, EtFont>> {
	if (!(await et_core_use_google_fonts(wp))) return {};
	const cached = await get_option(wp, 'et_google_fonts_cache', []);
	const cache = cached && typeof cached === 'object' ? cached as Record<string, EtFont> : et_core_parse_google_fonts_json(cached);
	if (Object.keys(cache).length) return cache;
	return et_core_get_saved_google_fonts(wp);
}

// ---- Post types ----

// @ports wp-content/themes/Divi/includes/builder/feature/theme-builder/theme-builder.php et_theme_builder_is_layout_post_type 4.27.6
const et_theme_builder_is_layout_post_type = (type: string) => ['et_header_layout', 'et_body_layout', 'et_footer_layout'].includes(type);

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_is_post_type_custom 4.27.6
const et_builder_is_post_type_custom = (type: string | undefined) => !!type && (!DEFAULT_POST_TYPES.includes(type) || et_theme_builder_is_layout_post_type(type));

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_post_is_of_custom_post_type 4.27.6
export async function et_builder_post_is_of_custom_post_type(wp: WP, post_id = 0): Promise<boolean> {
	if (post_id === 0) return !!wp.globals.wp_query?.is_singular && !DEFAULT_POST_TYPES.includes(wp.globals.post?.post_type ?? '');
	return et_builder_is_post_type_custom((await get_post(wp, post_id))?.post_type);
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_force_regenerate_templates 4.27.6 (et_fb_delete_builder_assets:
// no builder assets in et-cache yet, 10h; the term hooks it is also on are not fired here yet)
add_action('customize_save_after', 'et_pb_force_regenerate_templates', async (wp: WP) => { await et_update_option(wp, 'et_pb_clear_templates_cache', true); }, 10, THEME);

// ---- The wrappers around builder content ----

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_add_builder_inner_content_class 4.27.6 (the
// et_builder_inner_content_class filter)
async function et_builder_add_builder_inner_content_class(wp: WP, classes: string[]): Promise<string[]> {
	const page_custom_gutter = String(await get_post_meta(wp, wp.globals.post?.ID ?? 0, '_et_pb_gutter_width'));
	return [...classes, `et_pb_gutters${['1', '2', '3', '4'].includes(page_custom_gutter) ? page_custom_gutter : '3'}`];
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_builder_content_opening_wrapper 4.27.6 (no filters,
// not the builder plugin)
const et_builder_get_builder_content_opening_wrapper = () => '<div id="et-boc" class="et-boc">\n\t\t\t\n\t\t';
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_builder_content_closing_wrapper 4.27.6
const et_builder_get_builder_content_closing_wrapper = () => '\n\t\t\t\n\t\t</div>\n\t\t';

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_layout_opening_wrapper 4.27.6 (a post's layout: no
// Theme Builder layouts, no et_builder_layout_id / et_builder_layout_class filters)
export const et_builder_get_layout_opening_wrapper = async (wp: WP) =>
	`<div class="et-l et-l--post">\n\t\t\t<div class="${(await et_builder_add_builder_inner_content_class(wp, ['et_builder_inner_content'])).join(' ')}">\n\t\t`;
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_layout_closing_wrapper 4.27.6
export const et_builder_get_layout_closing_wrapper = () => '\n\t\t</div>\n\t</div>\n\t';

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_add_builder_content_wrapper 4.27.6 (no Theme Builder
// layouts, not the Visual Builder or the builder plugin)
add_filter('the_content', 'et_builder_add_builder_content_wrapper', async (wp: WP, content: string) => {
	const post = wp.globals.post;
	const post_id = post?.ID ?? 0;
	const is_bfb_new_page = wp.url.searchParams.get('is_new_page') === '1';
	if (wp.url.searchParams.has('et_pb_preview')) throw new Error("Divi's builder preview (is_et_pb_preview) is not ported yet.");
	if (post?.post_content.includes('<!-- wp:divi/layout')) throw new Error("BINA's Divi Layout block (has_block divi/layout) is not ported yet.");
	if (!(await et_pb_is_pagebuilder_used(wp, post_id)) && !is_bfb_new_page) return content;
	if (!wp.globals.wp_query?.is_singular && !is_bfb_new_page) return content;
	content = await et_builder_get_layout_opening_wrapper(wp) + content + et_builder_get_layout_closing_wrapper();
	// et_builder_add_outer_content_wrap: a custom post type's builder content.
	if (await et_builder_post_is_of_custom_post_type(wp, wp.globals.wp_query?.is_singular ? post_id : 0)) {
		content = et_builder_get_builder_content_opening_wrapper() + content + et_builder_get_builder_content_closing_wrapper();
	}
	return content;
}, 10, THEME);

// ---- The Code module and wpautop ----

// @ports wp-content/themes/Divi/includes/builder/core.php _et_pb_code_module_prep_content 4.27.6
function _et_pb_code_module_prep_content(content: string): string {
	// convert <br /> tags into placeholder so wpautop will leave them alone.
	content = content.replace(/<br[\s]?[/]?>/g, '<!–- [et_pb_br_holder] -–>');
	// convert <p> tag to <pee> tag, so wpautop will leave them alone, *and* so that we can clearly spot the <p> tags that
	// wpautop adds so we can quickly remove them.
	return content.replace(/<p /g, '<pee ').replace(/<p>/g, '<pee>').replace(/<\/p>/g, '</pee>');
}

// @ports wp-content/themes/Divi/includes/builder/core.php _et_pb_code_module_prep_content_regex_cb 4.27.6
const _et_pb_code_module_prep_content_regex_cb = (matches: string, inner: string) => (inner === '' ? matches : matches.replaceAll(inner, _et_pb_code_module_prep_content(inner)));

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_prep_code_module_for_wpautop 4.27.6
export function et_pb_prep_code_module_for_wpautop(content: string): string {
	content = content.replace(/\[et_pb_code(?:(?![^\]]*\/\])[^\]]*)\]([\s\S]*?)\[\/et_pb_code\]/gi, _et_pb_code_module_prep_content_regex_cb);
	return content.replace(/\[et_pb_fullwidth_code(?:(?![^\]]*\/\])[^\]]*)\]([\s\S]*?)\[\/et_pb_fullwidth_code\]/gi, _et_pb_code_module_prep_content_regex_cb);
}
