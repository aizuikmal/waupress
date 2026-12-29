// ← wp-content/themes/Divi/includes/builder/feature/Library.php: the Divi Library. Its post type and taxonomies
// (post/type/Layout.php, post/taxonomy/Layout*.php), the assets it adds to the admin pages that load the builder, and its admin
// hooks on the Library's list and taxonomy screens. A layout opened in its editor (post.php: WordPress's classic screen, the
// backend builder's frame) is the builder's (functions.ts, frontend-builder/).
import type { WP } from '../../../../../../wp-settings';
import { admin_url } from '../../../../../../wp-settings';
import { wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style } from '../../../../../../wp-includes/class-wp-scripts';
import { add_action, add_filter } from '../../../../../../wp-includes/plugin';
import { get_post, get_post_meta, get_post_type_object, register_post_type, update_post_meta, wp_delete_post, wp_insert_post, wp_trash_post, wp_untrash_post, wp_update_post } from '../../../../../../wp-includes/post';
import { get_terms, get_the_terms, register_taxonomy, wp_delete_term, wp_insert_term, wp_set_object_terms, wp_update_term, type Term } from '../../../../../../wp-includes/taxonomy';
import { wp_create_nonce } from '../../../../../../wp-includes/pluggable';
import { ET_CORE_VERSION, et_core_die, et_core_load_main_fonts, et_core_security_check, php_json, wp_send_json_error, wp_send_json_success } from '../../../core/functions';
import type { PhpValue } from '../../../../../../php';
import type { ThemeAjaxRequest } from '../../../../../../wp-admin/admin-ajax';
import type { Post } from '../../../../../../wp-includes/class-wp-query';
import { can_post, current_user_can } from '../../../../../../wp-includes/capabilities';
import { sanitize_text_field } from '../../../../../../wp-includes/formatting';
import { html_entity_decode } from '../../../../../../wp-includes/class-wp-scripts';
import { get_permalink } from '../../../../../../wp-includes/link-template';
import { has_shortcode } from '../../../../../../wp-includes/shortcodes';
import { esc_html } from '../../../../../../html';
import { esc_url } from '../../../../../../wp-includes/formatting';
import LIBRARY_DUMP from './library.json' with { type: 'json' };
import { et_get_option, et_update_option } from '../../../epanel/custom_functions';
import { THEME } from '../../../theme';
import { et_builder_get_builder_post_types, et_builder_should_load_framework, et_pb_is_pagebuilder_used, et_pb_retrieve_templates, wp_set_post_terms_any } from '../core';
import { et_pb_generate_new_layout_modal } from '../functions';

const ET_BUILDER_URI = (wp: WP) => `${wp.siteurl}/wp-content/themes/Divi/includes/builder`;

// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::_register_cpt_and_taxonomies 4.27.6
// (PHP registers them where the builder framework loads: the public site and the wp-admin pages et_builder_should_load_framework
// lists; here always. None of them shows in a menu, the toolbar or the Menus screen. publicly_queryable is
// ET_Builder_Post_Type_Layout::is_publicly_queryable(): the Visual Builder and previews only)
// @ports wp-content/themes/Divi/includes/builder/post/taxonomy/LayoutCategory.php ET_Builder_Post_Taxonomy_LayoutCategory 4.27.6
// @ports wp-content/themes/Divi/includes/builder/post/taxonomy/LayoutTag.php ET_Builder_Post_Taxonomy_LayoutTag 4.27.6
// @ports wp-content/themes/Divi/includes/builder/post/taxonomy/LayoutPack.php ET_Builder_Post_Taxonomy_LayoutPack 4.27.6
// @ports wp-content/themes/Divi/includes/builder/post/taxonomy/LayoutType.php ET_Builder_Post_Taxonomy_LayoutType 4.27.6
// @ports wp-content/themes/Divi/includes/builder/post/taxonomy/LayoutWidth.php ET_Builder_Post_Taxonomy_LayoutWidth 4.27.6
// @ports wp-content/themes/Divi/includes/builder/post/taxonomy/LayoutScope.php ET_Builder_Post_Taxonomy_LayoutScope 4.27.6
const LAYOUT_TAXONOMIES: [string, boolean, boolean, boolean, Record<string, string> & { name: string; singular_name: string }][] = [
	// [name, hierarchical, show_ui, show_admin_column, labels]: the labels as WordPress completes Divi's (layout_category has
	// none: the hierarchical defaults; the others name only, which is also their singular name)
	['layout_category', true, true, true, { name: 'Categories', singular_name: 'Category', all_items: 'All Categories' }],
	['layout_tag', false, true, true, { name: 'Tags', singular_name: 'Tags' }],
	['layout_pack', false, false, false, {
		add_new: 'Add New', add_new_item: 'Add New Layout Pack', all_items: 'All Layout Packs', choose_from_most_used: 'Choose from the most used layout packs',
		edit_item: 'Edit Layout Pack', name: 'Packs', new_item: 'New Layout Pack', new_item_name: 'New Layout Pack Name', no_terms: 'No layout packs',
		not_found: 'No layout packs found', search_items: 'Search Layout Packs', separate_items_with_commas: 'Separate layout packs with commas',
		singular_name: 'Layout Pack', update_item: 'Update Layout Pack', view_item: 'View Layout Pack',
	}],
	['layout_type', false, false, true, { name: 'Type', singular_name: 'Type' }],
	['module_width', false, false, false, { name: 'Module Width', singular_name: 'Module Width' }],
	['scope', false, false, false, { name: 'Scope', singular_name: 'Scope' }],
];
for (const [name, hierarchical, show_ui, show_admin_column, labels] of LAYOUT_TAXONOMIES) {
	register_taxonomy(THEME, { name, object_type: ['et_pb_layout'], hierarchical, show_ui, show_admin_column, query_var: true, show_in_nav_menus: false, publicly_queryable: false, labels });
}
// @ports wp-content/themes/Divi/includes/builder/post/type/Layout.php ET_Builder_Post_Type_Layout::_get_args 4.27.6
// @ports wp-content/themes/Divi/includes/builder/post/type/Layout.php ET_Builder_Post_Type_Layout::_get_labels 4.27.6
// @ports wp-content/themes/Divi/includes/builder/post/type/Layout.php ET_Builder_Post_Type_Layout::is_publicly_queryable 4.27.6 (the
// Visual Builder's ?et_fb=1 for a user who may use it; its two ajax actions and previews (?et_pb_preview) are not ported: they throw)
register_post_type(THEME, {
	name: 'et_pb_layout', public: false, publicly_queryable: false, capability_type: 'post', hierarchical: false, has_archive: false, query_var: false,
	publicly_queryable_on: async (wp: WP) => {
		if (wp.url.searchParams.has('et_pb_preview')) throw new Error("Divi's Library item previews (?et_pb_preview) are not ported yet.");
		if (wp.url.searchParams.get('et_fb') !== '1') return false;
		const { et_pb_is_allowed } = await import('../core');
		return et_pb_is_allowed(wp, 'use_visual_builder');
	},
	show_in_menu: false, show_ui: true, supports: ['editor', 'excerpt', 'revisions', 'thumbnail', 'title'],
	taxonomies: ['layout_category', 'layout_tag', 'layout_pack', 'layout_type', 'module_width', 'scope', 'layout_location'],
	labels: {
		add_new: 'Add New', add_new_item: 'Add New Layout', all_items: 'All Layouts', edit_item: 'Edit Layout', name: 'Layouts', new_item: 'New Layout',
		not_found: 'Nothing found', not_found_in_trash: 'Nothing found in Trash', parent_item_colon: '', search_items: 'Search Layouts', singular_name: 'Layout',
		view_item: 'View Layout',
	},
});

// The Library's hooks exist where Library.php loads: where the builder framework does (et_builder_load_library).
const library_loaded = (wp: WP) => et_builder_should_load_framework(wp);

// @ports wp-content/themes/Divi/includes/builder/post/type/Layout.php ET_Builder_Post_Type_Layout::wp_hook_add_meta_boxes 4.27.6
// The excerpt box moves to the side as "Description".
add_action('add_meta_boxes_et_pb_layout', 'ET_Builder_Post_Type_Layout::wp_hook_add_meta_boxes', async (wp: WP) => {
	const { add_meta_box, remove_meta_box } = await import('../../../../../../wp-admin/includes/template');
	const { post_excerpt_meta_box } = await import('../../../../../../wp-admin/includes/meta-boxes');
	remove_meta_box(wp, 'postexcerpt', 'et_pb_layout', 'normal'); // (null: the current screen)
	add_meta_box(wp, 'postexcerpt', 'Description', (w, p) => post_excerpt_meta_box(w, p as Post), 'et_pb_layout', 'side', 'default');
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::update_old_layouts 4.27.6 (the one-time
// tasks: layouts without a built-for post type get page, layouts without a type get layout (both throw: not ported yet), the
// old premade layouts go; on admin_init where the Library loads: builder/functions.ts adds it)
export async function update_old_layouts(wp: WP) {
	const { get_theme_mod, set_theme_mod } = await import('../../../../../../wp-includes/class-wp-customize-manager'); // (loaded late: this module loads early)
	const { wp_delete_post } = await import('../../../../../../wp-includes/post');
	const layouts = async (where: string) => (await wp.db.prepare(`SELECT ID FROM wp_posts p WHERE post_type = 'et_pb_layout' AND post_status IN ('publish', 'future', 'draft', 'pending', 'private') AND ${where}`).all<{ ID: number }>()).results.map(r => r.ID);
	if ((await get_theme_mod(wp, 'et_updated_layouts_built_for_post_types', 'no')) !== 'yes') {
		if ((await layouts("NOT EXISTS (SELECT 1 FROM wp_postmeta m WHERE m.post_id = p.ID AND m.meta_key = '_et_pb_built_for_post_type')")).length) {
			throw new Error("Divi's Library migration of layouts without a built-for post type is not ported yet.");
		}
		await set_theme_mod(wp, 'et_updated_layouts_built_for_post_types', 'yes');
	}
	if (!(await et_get_option(wp, 'et_pb_layouts_updated', false))) {
		const ids = await layouts(`NOT EXISTS (SELECT 1 FROM wp_term_relationships r JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id
			JOIN wp_terms t ON t.term_id = tt.term_id WHERE r.object_id = p.ID AND tt.taxonomy = 'layout_type'
			AND t.slug IN ('section', 'row', 'module', 'fullwidth_section', 'specialty_section', 'fullwidth_module'))`);
		const types = await get_the_terms(wp, ids, 'layout_type');
		if (ids.some(id => !types.get(id)?.length)) throw new Error("Divi's Library migration of layouts without a layout type is not ported yet.");
		await et_update_option(wp, 'et_pb_layouts_updated', true);
	}
	if (!(await et_get_option(wp, 'library_removed_legacy_layouts', false))) {
		for (const id of await layouts("EXISTS (SELECT 1 FROM wp_postmeta m WHERE m.post_id = p.ID AND m.meta_key = '_et_pb_predefined_layout')")) {
			if ((await get_post_meta(wp, id, '_et_pb_built_for_post_type')) === 'layout') continue; // Extra's Category Builder layouts
			if (await get_post_meta(wp, id, '_et_pb_predefined_layout')) await wp_delete_post(wp, id);
		}
		await et_update_option(wp, 'library_removed_legacy_layouts', true);
	}
}

// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::wp_hook_admin_enqueue_scripts 4.27.6
add_action('admin_enqueue_scripts', 'ET_Builder_Library::wp_hook_admin_enqueue_scripts', async (wp: WP, _hook: string, typenow = '') => {
	// (also on the editor's pages, where ET_GB_Block_Editor_Integration::init_hooks loads the Library itself)
	if (!(await library_loaded(wp)) && !['/wp-admin/post.php', '/wp-admin/post-new.php'].includes(wp.url.pathname)) return;
	et_core_load_main_fonts(wp);
	wp_register_style(wp, 'et-builder-notification-popup-styles', `${ET_BUILDER_URI(wp)}/styles/notification_popup_styles.css`, [], ET_CORE_VERSION);
	wp_enqueue_style(wp, 'et-builder-notification-popup-styles');
	if (typenow === 'et_pb_layout') {
		const modal = await et_pb_generate_new_layout_modal(wp);
		wp_register_style(wp, 'library-styles', `${ET_BUILDER_URI(wp)}/styles/library_pages.css`, ['et-core-admin'], ET_CORE_VERSION);
		wp_enqueue_style(wp, 'library-styles');
		wp_register_script(wp, 'library-scripts', `${ET_BUILDER_URI(wp)}/scripts/library_scripts.js`, ['jquery'], ET_CORE_VERSION, false);
		wp_enqueue_script(wp, 'library-scripts');
		wp_localize_script(wp, 'library-scripts', 'et_pb_new_template_options', {
			ajaxurl: admin_url(wp, 'admin-ajax.php'), et_admin_load_nonce: wp_create_nonce(wp, 'et_admin_load_nonce'), modal_output: modal,
		});
		return;
	}
	wp_register_script(wp, 'et-builder-failure-notice', `${ET_BUILDER_URI(wp)}/scripts/failure_notice.js`, ['jquery'], ET_CORE_VERSION, false);
	wp_enqueue_script(wp, 'et-builder-failure-notice');
}, 4, THEME);

// ET_Builder_Library::$submenu_files
const SUBMENU_FILES = ['edit-tags.php?taxonomy=layout_category', 'edit-tags.php?taxonomy=layout_tag'];

// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::wp_hook_parent_file 4.27.6
add_filter('parent_file', 'ET_Builder_Library::wp_hook_parent_file', async (wp: WP, parent_file: string) =>
	((await library_loaded(wp)) && parent_file === 'edit.php' && SUBMENU_FILES.includes(wp.globals.submenu_file ?? '') ? 'et_divi_options' : parent_file), 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::wp_hook_submenu_file 4.27.6
add_filter('submenu_file', 'ET_Builder_Library::wp_hook_submenu_file', async (wp: WP, submenu_file: string) =>
	((await library_loaded(wp)) && wp.globals.parent_file === 'et_divi_options' && SUBMENU_FILES.includes(submenu_file) ? 'edit.php?post_type=et_pb_layout' : submenu_file), 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::wp_filter_tag_row_actions 4.27.6
add_filter('tag_row_actions', 'ET_Builder_Library::wp_filter_tag_row_actions', async (wp: WP, actions: Record<string, string>, tag: Term) => {
	if (!(await library_loaded(wp)) || !['layout_category', 'layout_tag'].includes(tag.taxonomy)) return actions;
	const rest = { ...actions };
	delete rest.edit;
	return rest;
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/post/type/Layout.php ET_Builder_Post_Type_Layout::wp_hook_manage_posts_columns 4.27.6
add_filter('manage_et_pb_layout_posts_columns', 'ET_Builder_Post_Type_Layout::wp_hook_manage_posts_columns', async (wp: WP, columns: Record<string, string>) => {
	if (!(await library_loaded(wp))) return columns;
	const out: Record<string, string> = {};
	for (const [key, column] of Object.entries(columns)) {
		out[key] = column;
		if (key === 'taxonomy-layout_type') out.layout_global = 'Global';
	}
	return out;
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/post/type/Layout.php ET_Builder_Post_Type_Layout::wp_hook_manage_posts_custom_column 4.27.6
// @ports wp-content/themes/Divi/includes/builder/post/type/Layout.php ET_Builder_Post_Type_Layout::is_global 4.27.6
add_action('manage_et_pb_layout_posts_custom_column', 'ET_Builder_Post_Type_Layout::wp_hook_manage_posts_custom_column', async (wp: WP, column_key: string, post_id: number) => {
	if (column_key !== 'layout_global' || !(await library_loaded(wp))) return '';
	const global = ((await get_the_terms(wp, [post_id], 'scope')).get(post_id) ?? []).some(t => t.name === 'global');
	return global ? '<span class="et-builder-library__icon--global" aria-label="Global"/>' : '<span aria-label="Not Global"/>';
}, 10, THEME);

// ---- The Library's ajax (ET_Builder_Library::_register_ajax_callbacks): what the Library app and the builder's "Add From Library"
// modal ask. Cloud items, thumbnails, the temporary layouts and presets, conversions and the ET account are not ported yet. ----

const str = (v: PhpValue | undefined): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const assoc = (v: PhpValue | undefined): Record<string, PhpValue> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, PhpValue> : {});
const list = (v: PhpValue | undefined): PhpValue[] => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
const php_empty = (v: PhpValue | undefined) => v === undefined || v === null || v === '' || v === '0' || v === 0 || v === false || (Array.isArray(v) && !v.length) || (typeof v === 'object' && v !== null && !Array.isArray(v) && !Object.keys(v).length);

// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::__ 4.27.6 (ET_Core_Data_Utils::array_get on
// the dumped translations: a dotted path; a name with a period in it walks further, as there)
function library_i18n(string: string, path = ''): string {
	const i18n = (LIBRARY_DUMP as { i18n?: Record<string, PhpValue> }).i18n;
	if (!i18n) throw new Error("Divi's Library translations need the reference dump: npm run upstream divi-library.");
	let value: PhpValue | undefined = i18n;
	for (const key of (path ? `${path}.${string}` : string).split('.')) value = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, PhpValue>)[key] : undefined;
	return value === undefined || value === null ? string : typeof value === 'string' ? value : string;
}

// @ports wp-includes/formatting.php wp_make_link_relative 7.2
const wp_make_link_relative = (link: string) => link.replace(/^(https?:)?\/\/[^/]+(\/?.*)/i, '$2');
// @ports wp-includes/post.php register_post_status 7.2 (the labels get_post_status_object gives)
const STATUS_LABELS: Record<string, string> = { publish: 'Published', future: 'Scheduled', draft: 'Draft', pending: 'Pending', private: 'Private', trash: 'Trash' };
const post_terms = async (wp: WP, id: number, taxonomy: string) => (await get_the_terms(wp, [id], taxonomy)).get(id) ?? []; // wp_get_post_terms(): by name
// get_the_post_thumbnail_url(): a layout or page with a featured image throws (Divi's image sizes of media library images)
async function thumbnail_url(wp: WP, id: number): Promise<string> {
	if (Number(await get_post_meta(wp, id, '_thumbnail_id')) > 0) throw new Error("Divi's Library items with a featured image (get_the_post_thumbnail_url) are not ported yet.");
	return '';
}

// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::_get_processed_terms 4.27.6
async function _get_processed_terms(wp: WP, taxonomy: string): Promise<Map<number, PhpValue>> {
	return new Map((await get_terms(wp, taxonomy)).map(t => [t.term_id, new Map<string, PhpValue>([['id', t.term_id], ['name', t.name], ['slug', t.slug], ['count', t.count]]) as unknown as PhpValue]));
}

// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::builder_library_layouts_data 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::_process_layout_categories 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::_process_layout_tags 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::_process_layout_packs 4.27.6
// (no Yoast primary category: its meta is a string, never the same as a term id; a module item names its module only when it is
// not a registered one: their names come with the builder data, 10h)
export async function builder_library_layouts_data(wp: WP, library_type = 'layout', exclude: number | false = false) {
	const { wp_query } = await import('../../../../../../wp-includes/class-wp-query'); // (loaded late: this module loads early)
	const { module_slugs } = await import('../class-et-builder-element');
	const { apply_filters } = await import('../../../../../../wp-includes/plugin');
	const { posts } = await wp_query(wp, { post_type: 'et_pb_layout', post_statuses: ['publish', 'trash'], posts_per_page: -1, meta_query: [{ key: '_et_pb_built_for_post_type', compare: '!=', value: ['layout'] }] });
	const layout_categories = new Map<number, Record<string, PhpValue>>(), layout_tags = new Map<number, Record<string, PhpValue>>(), layout_packs = new Map<number, Record<string, PhpValue>>();
	const layouts: Record<string, PhpValue>[] = [];
	let index = 0;
	for (const post of posts) {
		const types = await post_terms(wp, post.ID, 'layout_type');
		if (!types.length || types[0].name !== library_type) continue;
		const layout: Record<string, PhpValue> = { id: post.ID, index, date: post.post_date, type: types[0].name };
		layout.width = (await post_terms(wp, post.ID, 'module_width'))[0]?.name ?? 'regular';
		layout.row_layout = String(await get_post_meta(wp, post.ID, '_et_pb_row_layout'));
		layout.subtype = String(await get_post_meta(wp, post.ID, '_et_pb_module_type'));
		if (layout.subtype !== '') {
			if (module_slugs.includes(layout.subtype)) throw new Error(`Divi's Library: a module item's module name (${layout.subtype}) is not ported yet.`);
			layout.subtitle = layout.type; // ET_Builder_Element::get_module(): none
		}
		const title = html_entity_decode(post.post_title);
		let short_name = String(await get_post_meta(wp, post.ID, '_et_builder_library_short_name'));
		if (!short_name) short_name = await apply_filters(wp, 'et_builder_library_layout_short_name', title, post); // (the same as the title: nothing saved)
		layout.short_name = '';
		layout.name = '';
		if (title) layout.name = library_i18n(title, '@layoutsLong');
		if (short_name) layout.short_name = library_i18n(short_name, '@layoutsShort');
		layout.slug = post.post_name;
		layout.url = esc_url(wp_make_link_relative(get_permalink(wp, post)));
		layout.thumbnail = await thumbnail_url(wp, post.ID);
		layout.thumbnail_small = layout.thumbnail;
		layout.screenshot = layout.thumbnail;
		layout.is_global = (await post_terms(wp, post.ID, 'scope')).some(t => t.name === 'global');
		layout.is_favorite = (await get_post_meta(wp, post.ID, 'favorite_status')) === 'favorite';
		layout.is_landing = post.post_excerpt !== '';
		layout.description = '';
		layout.isTrash = post.post_status === 'trash';
		layout.isReadOnly = !(await can_post(wp, post, 'edit'));
		const categories: string[] = [], category_ids: number[] = [], tags: string[] = [], tag_ids: number[] = [];
		Object.assign(layout, { categories, category_ids, tags, tag_ids });
		const cats = await post_terms(wp, post.ID, 'layout_category');
		if (!cats.length) layout.category_slug = 'uncategorized';
		for (const category of cats) {
			const name = library_i18n(html_entity_decode(category.name), '@categories');
			if (!layout_categories.has(category.term_id)) layout_categories.set(category.term_id, { id: category.term_id, name, slug: category.slug, items: [] });
			(layout_categories.get(category.term_id)!.items as number[]).push(index);
			categories.push(name);
			category_ids.push(category.term_id);
			layout.category_slug ??= category.slug;
		}
		for (const tag of await post_terms(wp, post.ID, 'layout_tag')) {
			const name = library_i18n(html_entity_decode(tag.name), '@tags');
			if (!layout_tags.has(tag.term_id)) layout_tags.set(tag.term_id, { id: tag.term_id, name, slug: tag.slug, items: [] });
			(layout_tags.get(tag.term_id)!.items as number[]).push(index);
			tags.push(name);
			tag_ids.push(tag.term_id);
			layout.tag_slug ??= tag.slug;
		}
		const [pack] = await post_terms(wp, post.ID, 'layout_pack');
		if (pack) {
			const pack_name = library_i18n(html_entity_decode(pack.name), '@packs');
			if (!layout_packs.has(pack.term_id)) layout_packs.set(pack.term_id, { id: pack.term_id, name: pack_name, slug: pack.slug, date: layout.date, items: [] });
			const entry = layout_packs.get(pack.term_id)!;
			if (layout.is_landing) Object.assign(entry, { thumbnail: layout.thumbnail, screenshot: layout.screenshot, description: html_entity_decode(post.post_excerpt), category_slug: layout.category_slug, landing_index: index });
			(entry.items as number[]).push(index);
			Object.assign(entry, { categories, category_ids, tags, tag_ids });
			layout.pack = pack_name;
			layout.pack_id = pack.term_id;
		}
		layouts.push(layout);
		index++;
	}
	const saved = await apply_filters(wp, 'et_builder_library_saved_layouts', {
		categories: await _get_processed_terms(wp, 'layout_category'), packs: layout_packs, tags: await _get_processed_terms(wp, 'layout_tag'), items: layouts,
	} as Record<string, unknown>);
	const custom = await apply_filters(wp, 'et_builder_library_custom_layouts', { existing_pages: await existing_pages(wp, exclude) } as Record<string, unknown>, saved);
	return { layouts_data: saved, custom_layouts_data: custom };
}

// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::_builder_library_modal_custom_tabs_existing_pages 4.27.6
// (the pages, posts and projects built with the builder; no Theme Builder post types yet)
async function existing_pages(wp: WP, exclude: number | false) {
	const { wp_query } = await import('../../../../../../wp-includes/class-wp-query');
	const { apply_filters } = await import('../../../../../../wp-includes/plugin');
	const categories = new Map<number, Record<string, PhpValue>>();
	const layouts: Record<string, PhpValue>[] = [];
	let index = 0;
	const post_types = ((await apply_filters(wp, 'et_library_builder_post_types', await et_builder_get_builder_post_types(wp))) as string[]).filter(t => t !== 'layout');
	let category_id = 1;
	const layout_index = 0; // (never moved on there: every category lists layout 0)
	const seen = new Set<string>();
	for (const post_type of post_types) {
		if (post_type === 'et_pb_layout' || post_type.startsWith('et_header_layout') || ['et_template', 'et_body_layout', 'et_footer_layout', 'et_theme_builder'].includes(post_type)) continue;
		const type = get_post_type_object(wp, post_type);
		if (!type) continue;
		const category: Record<string, PhpValue> = { id: category_id, layouts: [], slug: post_type, name: type.labels.name };
		const { posts } = await wp_query(wp, { post_type, post_status: '', posts_per_page: -1, meta_query: [{ key: '_et_theme_builder_marked_as_unused', compare: 'NOT EXISTS' }] });
		const sorted = [...posts].sort((a, b) => (a.post_name < b.post_name ? -1 : a.post_name > b.post_name ? 1 : 0)); // array_sort_by( 'post_name' ): strcmp
		for (const post of sorted) {
			if (!(await et_pb_is_pagebuilder_used(wp, post.ID))) continue;
			if (post.ID === exclude) continue;
			if (!has_shortcode(wp, post.post_content, 'et_pb_section')) continue;
			if (!(await can_post(wp, post, 'edit'))) continue;
			const title = html_entity_decode(post.post_title);
			const slug = post.post_name;
			if (!slug) throw new Error("Divi's Library: an existing page without a slug (wp_unique_post_slug of its title and id) is not ported yet.");
			if (!title || seen.has(slug)) continue;
			seen.add(slug);
			layouts.push({
				index, id: post.ID, date: post.post_date, status: STATUS_LABELS[post.post_status] ?? post.post_status, icon: 'layout', type: post_type, name: title, short_name: title, slug,
				url: esc_url(wp_make_link_relative(get_permalink(wp, post))), thumbnail: await thumbnail_url(wp, post.ID), thumbnail_small: await thumbnail_url(wp, post.ID),
				categories: [], category_ids: [category_id], is_global: false, is_landing: false, is_favorite: (await get_post_meta(wp, post.ID, 'favorite_status')) === 'favorite',
				description: '', category_slug: post_type,
			});
			(category.layouts as number[]).push(layout_index);
			index++;
		}
		categories.set(category_id++, category);
	}
	const sorted = new Map([...categories].sort(([, a], [, b]) => (String(a.slug) < String(b.slug) ? -1 : String(a.slug) > String(b.slug) ? 1 : 0))); // uasort( compare_by_slug )
	return {
		categories: sorted, packs: [], items: layouts,
		options: {
			content: { title: [library_i18n('%d Pages'), library_i18n('%d Page')] },
			sidebar: { title: library_i18n('Find A Page'), filterTitle: library_i18n('Post Types') },
			list: { columns: { status: library_i18n('Status') } },
		},
		sorted: { categories: [...sorted.keys()], packs: [] },
	};
}

// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::wp_ajax_et_builder_library_get_layouts_data 4.27.6
add_action('wp_ajax_et_builder_library_get_layouts_data', 'ET_Builder_Library::wp_ajax_et_builder_library_get_layouts_data', async (wp: WP, r: ThemeAjaxRequest) => {
	if (!(await library_loaded(wp))) return '';
	if (!(await et_core_security_check(wp, r, 'edit_posts', 'et_builder_library_get_layouts_data', 'nonce'))) return et_core_die(r);
	const library_type = r.post.et_library_type !== undefined ? sanitize_text_field(str(r.post.et_library_type)) : 'layout';
	const exclude = r.post.postId !== undefined ? parseInt(str(r.post.postId), 10) || 0 : false; // the VB's own page
	return wp_send_json_success(r, await builder_library_layouts_data(wp, library_type, exclude));
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::wp_ajax_et_builder_library_get_layout 4.27.6
// (the item's shortcode as saved: contentType "unprocessed"; the builder data of a processed one (et_fb_process_shortcode) comes
// with the Visual Builder, 10h1; the backend builder's and an exported one throw)
add_action('wp_ajax_et_builder_library_get_layout', 'ET_Builder_Library::wp_ajax_et_builder_library_get_layout', async (wp: WP, r: ThemeAjaxRequest) => {
	if (!(await library_loaded(wp))) return '';
	if (!(await et_core_security_check(wp, r, 'edit_posts', 'et_builder_library_get_layout', 'nonce'))) return et_core_die(r);
	const field = (key: string, fallback: string) => (r.post[key] !== undefined ? sanitize_text_field(str(r.post[key])) : fallback);
	const id = r.post.id !== undefined ? parseInt(sanitize_text_field(str(r.post.id)), 10) || 0 : 0;
	const content_type = field('contentType', 'processed'), library_type = field('libraryType', 'layout'), built_for = field('postType', 'page');
	if (!id) return wp_send_json_error(r);
	const post = await get_post(wp, id);
	let result: Map<string, PhpValue>;
	if ((post?.post_type ?? 'et_pb_layout') === 'et_pb_layout') {
		result = (await et_pb_retrieve_templates(wp, library_type, '', 'all', '0', built_for, 'all', [])).find(layout => layout.get('ID') === id) ?? new Map();
		result.set('savedShortcode', result.get('shortcode') ?? null);
		if (content_type === 'processed') {
			throw new Error(r.post.is_BB === undefined ? "Divi's Library item as builder data (et_fb_process_shortcode) comes with the Visual Builder (10h1)." : "Divi's Library item for the backend builder (its settings migrations) is not ported yet.");
		}
	} else {
		if (content_type === 'processed') throw new Error("Divi's Library item from a page as builder data (et_fb_process_shortcode) comes with the Visual Builder (10h1).");
		result = new Map<string, PhpValue>([['savedShortcode', post!.post_content], ['shortcode', post!.post_content]]);
	}
	if (content_type === 'exported') throw new Error("Divi's Library item exported (get_exported_content: the portability export) is not ported yet.");
	// die( wp_json_encode( … ) ) with its own JSON Content-Type
	r.died = { status: 200, json: true };
	return php_json(new Map<string, unknown>([['success', true], ['data', result]]));
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/helpers.php et_fb_prepare_library_terms 4.27.6
const et_fb_prepare_library_terms = async (wp: WP, taxonomy = 'layout_category') =>
	(await get_terms(wp, taxonomy)).map(t => ({ name: html_entity_decode(t.name), id: t.term_id, slug: t.slug, count: t.count }));

// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::wp_ajax_et_builder_library_update_terms 4.27.6
add_action('wp_ajax_et_builder_library_update_terms', 'ET_Builder_Library::wp_ajax_et_builder_library_update_terms', async (wp: WP, r: ThemeAjaxRequest) => {
	if (!(await library_loaded(wp))) return '';
	if (!(await current_user_can(wp, 'manage_categories'))) return wp_send_json_error(r);
	if (!(await et_core_security_check(wp, r, 'edit_posts', 'et_builder_library_update_terms', 'nonce'))) return et_core_die(r);
	const payload = list(r.post.payload);
	if (!payload.length) return wp_send_json_error(r);
	const new_terms: Record<string, PhpValue>[] = [];
	let filter_type: PhpValue | undefined;
	for (const item of payload.map(assoc)) {
		filter_type = item.filterType;
		const taxonomy = item.filterType === 'tags' ? 'layout_tag' : 'layout_category';
		switch (item.updateType) {
			case 'remove':
				await wp_delete_term(wp, parseInt(str(item.id), 10) || 0, taxonomy);
				break;
			case 'rename': {
				const new_name = str(item.newName);
				if (new_name !== '') {
					const updated = await wp_update_term(wp, parseInt(str(item.id), 10) || 0, taxonomy, { name: new_name });
					if (!('error' in updated)) new_terms.push({ name: new_name, id: updated.term_id, location: 'local' });
				}
				break;
			}
			case 'add': {
				const term_name = str(item.id);
				const made = await wp_insert_term(wp, term_name, taxonomy);
				if (!('error' in made)) new_terms.push({ name: term_name, id: made.term_id, location: 'local' });
				break;
			}
		}
	}
	return wp_send_json_success(r, {
		newFilters: new_terms, filterType: filter_type ?? null,
		localLibraryTerms: { layout_category: await et_fb_prepare_library_terms(wp), layout_tag: await et_fb_prepare_library_terms(wp, 'layout_tag') },
	});
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::wp_ajax_et_builder_library_update_item 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::et_builder_set_untrash_status 4.27.6
// (duplicates, a page saved to the Library, splits: the same new item; edit categories, rename, favorite, delete (to the trash),
// delete permanently, restore (published). A featured image to copy throws)
add_action('wp_ajax_et_builder_library_update_item', 'ET_Builder_Library::wp_ajax_et_builder_library_update_item', async (wp: WP, r: ThemeAjaxRequest) => {
	if (!(await library_loaded(wp))) return '';
	if (!(await et_core_security_check(wp, r, 'edit_posts', 'et_builder_library_update_layout', 'nonce'))) return et_core_die(r);
	const payload = assoc(r.post.payload);
	if (php_empty(payload)) return wp_send_json_error(r);
	const details = assoc(payload.update_details);
	const update_type = str(details.updateType);
	const item_id = parseInt(str(payload.item_id), 10) || 0;
	let new_id: number | string = '';
	const int_list = (v: PhpValue | undefined) => (php_empty(v) ? [] : [...new Set(list(v).map(x => parseInt(str(x), 10) || 0))]);
	const categories = int_list(details.itemCategories), tags = int_list(details.itemTags);
	const item = await get_post(wp, item_id);
	const is_library_post_type = item?.post_type === 'et_pb_layout';
	const can_manage = await current_user_can(wp, 'manage_categories');
	for (const [field, taxonomy, ids] of [['newCategoryName', 'layout_category', categories], ['newTagName', 'layout_tag', tags]] as const) {
		if (php_empty(details[field]) || !can_manage) continue;
		for (const new_name of str(details[field]).split(',')) {
			if (new_name === '') continue;
			const made = await wp_insert_term(wp, new_name, taxonomy);
			if (!('error' in made)) ids.push(made.term_id);
			else if (made.error === 'term_exists' && made.data) ids.push(made.data);
		}
	}
	const can = async (action: 'edit' | 'delete') => !!item && can_post(wp, item, action);
	switch (update_type) {
		case 'duplicate': case 'duplicate_and_delete': case 'duplicate_premade_item': case 'save_existing_page': case 'split_layout': case 'split_section': case 'split_row': {
			const from_cloud = details.shortcode !== undefined;
			const title = sanitize_text_field(str(details.itemName));
			const meta_input: Record<string, PhpValue> = {};
			let content: string, built_for: string, scope: string, layout_type: string, module_width: string;
			const first_name = async (taxonomy: string) => (await post_terms(wp, item_id, taxonomy))[0]?.name; // wp_get_post_terms( fields: names )[0]
			if (from_cloud) {
				content = str(details.shortcode);
				built_for = 'page';
				scope = !php_empty(details.global) && details.global === 'on' ? 'global' : 'non_global';
				layout_type = details.layoutType !== undefined ? sanitize_text_field(str(details.layoutType)) : 'layout';
				module_width = details.moduleWidth !== undefined ? sanitize_text_field(str(details.moduleWidth)) : 'regular';
				const favorite = details.favoriteStatus !== undefined && sanitize_text_field(str(details.favoriteStatus)) === 'on' ? 'favorite' : '';
				if (layout_type === 'row') meta_input._et_pb_row_layout = details.rowLayout ?? '';
				if (layout_type === 'module') meta_input._et_pb_module_type = details.moduleType ?? '';
				if (favorite !== '') meta_input.favorite_status = favorite;
			} else {
				if (!item) throw new Error("Divi's Library: duplicating an item that does not exist is not ported yet.");
				// get_the_content( null, false, $item ): the content up to a more tag throws
				if (/<!--more(.*?)?-->|<!--nextpage-->/.test(item.post_content)) throw new Error("Divi's Library: duplicating an item with a more or next-page tag (get_the_content) is not ported yet.");
				content = item.post_content;
				built_for = String(await get_post_meta(wp, item_id, '_et_pb_built_for_post_type'));
				module_width = sanitize_text_field(await first_name('module_width') ?? '');
				layout_type = sanitize_text_field(await first_name('layout_type') ?? '');
				if (Number(await get_post_meta(wp, item_id, '_thumbnail_id')) > 0) throw new Error("Divi's Library: duplicating an item with a featured image (set_post_thumbnail) is not ported yet.");
				scope = !php_empty(details.global) ? (details.global === 'on' ? 'global' : 'non_global') : sanitize_text_field(await first_name('scope') ?? '');
				if (layout_type === 'row') meta_input._et_pb_row_layout = String(await get_post_meta(wp, item_id, '_et_pb_row_layout'));
				if (layout_type === 'module') meta_input._et_pb_module_type = String(await get_post_meta(wp, item_id, '_et_pb_module_type'));
			}
			meta_input._et_pb_built_for_post_type = built_for;
			// wp_insert_post( … tax_input, meta_input ): the terms first, then the meta
			new_id = await wp_insert_post(wp, { post_title: title, post_content: content, post_status: 'publish', post_type: 'et_pb_layout' });
			for (const [taxonomy, terms] of [['layout_category', categories], ['layout_tag', tags], ['layout_type', layout_type], ['scope', scope], ['module_width', module_width]] as const) {
				await wp_set_post_terms_any(wp, new_id, Array.isArray(terms) ? terms.filter(Boolean) : terms, taxonomy);
			}
			for (const [key, value] of Object.entries(meta_input)) await update_post_meta(wp, new_id, key, value);
			break;
		}
		case 'edit_cats':
			if (!can_manage) return '';
			await wp_set_object_terms(wp, item_id, categories, 'layout_category');
			await wp_set_object_terms(wp, item_id, tags, 'layout_tag');
			break;
		case 'rename':
			if (!(await can('edit'))) return '';
			await wp_update_post(wp, item_id, { post_title: sanitize_text_field(str(details.itemName)) });
			break;
		case 'toggle_fav':
			if (!(await can('edit'))) return '';
			await update_post_meta(wp, item_id, 'favorite_status', sanitize_text_field(str(details.favoriteStatus)) === 'on' ? 'favorite' : '');
			break;
		case 'delete':
			if (await can('delete') && is_library_post_type) await wp_trash_post(wp, item_id);
			break;
		case 'delete_permanently':
			if (await can('delete') && is_library_post_type) await wp_delete_post(wp, item_id);
			break;
		case 'restore':
			if (!(await can('edit')) || !is_library_post_type) return '';
			await wp_untrash_post(wp, item_id, false, 'publish'); // et_builder_set_untrash_status on wp_untrash_post_status: published
			break;
	}
	const processed = async (taxonomy: string) => (await get_terms(wp, taxonomy)).map(t => ({ name: t.name, id: t.term_id, count: t.count, location: 'local' }));
	return wp_send_json_success(r, {
		updatedItem: item_id, newItem: new_id, updateType: update_type, categories, tags,
		updatedTerms: { categories: await processed('layout_category'), tags: await processed('layout_tag') },
	});
}, 10, THEME);

// The Library's other actions: answered by nothing here yet (each throws with what it needs).
for (const [action, needs] of [
	['et_builder_library_save_temp_layout', 'the temporary layouts'], ['et_builder_library_remove_temp_layout', 'the temporary layouts'],
	['et_builder_library_clear_temp_presets', 'the temporary presets'], ['et_builder_library_convert_item', 'item conversions (to and from global)'],
	['et_builder_library_upload_thumbnail', 'thumbnails (media library images)'], ['et_builder_library_update_account', 'the Elegant Themes account'],
	['et_builder_toggle_cloud_status', 'Divi Cloud'], ['et_builder_library_get_cloud_token', 'Divi Cloud'],
] as const) {
	add_action(`wp_ajax_${action}`, `ET_Builder_Library::wp_ajax_${action}`, async (wp: WP) => {
		if (!(await library_loaded(wp))) return '';
		throw new Error(`Divi's ${action} (${needs}) is not ported yet.`);
	}, 10, THEME);
}
