// ← wp-content/themes/Divi/includes/builder/core.php: the builder's helpers the theme's pages ask (is this post built
// with the builder, are its styles wrapped for a custom post type).
import type { WP } from '../../../../../wp-settings';
import { get_option } from '../../../../../wp-includes/option';
import { add_filter } from '../../../../../wp-includes/plugin';
import { get_post, get_post_meta, register_post_type } from '../../../../../wp-includes/post';
import { register_taxonomy } from '../../../../../wp-includes/taxonomy';
import { get_user_role } from '../../../../../wp-includes/user';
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
