// ← wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/TBItemLibrary.php: the Theme Builder's library. Its
// items are `et_tb_item` posts (post/type/TBItem.php): a template saved to the library (its layouts' content and builder meta as
// JSON in post_content, its settings in the template's own meta keys) or a set (a whole Theme Builder: its templates' items in
// `_et_template_id` meta). Each has an `et_tb_item_type` term (post/taxonomy/TBItemType.php: "template" or "set") and the Divi
// Library's categories and tags (layout_category, layout_tag). Registered where theme-builder.php loads (functions.ts, through
// et_theme_builder_register_entities). No hooks: local-library.ts, theme-builder-library.ts and the API use it.
import type { WP } from '../../../../../../../wp-settings';
import { get_post_meta, register_post_type } from '../../../../../../../wp-includes/post';
import { register_taxonomy, register_taxonomy_for_object_type } from '../../../../../../../wp-includes/taxonomy';
import { THEME } from '../../../../theme';

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/post/type/TBItem.php ET_TB_ITEM_POST_TYPE 4.27.6
export const ET_TB_ITEM_POST_TYPE = 'et_tb_item';
// constants.php
export const ET_THEME_BUILDER_ITEM_SET = 'set';
export const ET_THEME_BUILDER_ITEM_TEMPLATE = 'template';
export const ET_THEME_BUILDER_TAXONOMY_TYPE = 'et_tb_item_type';

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/TBItemLibrary.php ET_Builder_TBItem_Library::_register_cpt_and_taxonomies 4.27.6
// @ports wp-content/themes/Divi/core/components/post/Object.php ET_Core_Post_Object::register_all 4.27.6 (the taxonomy, then the post type)
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/post/taxonomy/TBItemType.php ET_Builder_Post_Taxonomy_TBItemType::_get_args 4.27.6
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/post/taxonomy/TBItemType.php ET_Builder_Post_Taxonomy_TBItemType::_get_labels 4.27.6
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/post/type/TBItem.php ET_Builder_Post_Type_TBItem::_get_args 4.27.6
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/post/type/TBItem.php ET_Builder_Post_Type_TBItem::_get_labels 4.27.6
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/post/type/TBItem.php ET_Builder_Post_Type_TBItem::is_publicly_queryable 4.27.6
// (publicly queryable on the Theme Builder page and in ajax requests only, never where WordPress reads it: the public site's
// request parsing. register_post_type's `taxonomies` registers the three for the post type: the Library's categories and tags
// then count its published items too)
export function et_builder_tbitem_library_register() {
	register_taxonomy(THEME, {
		name: ET_THEME_BUILDER_TAXONOMY_TYPE, object_type: [], hierarchical: false, show_ui: false, show_admin_column: true, query_var: true, show_in_nav_menus: false,
		publicly_queryable: false, labels: { name: 'Type', singular_name: 'Type' },
	});
	const taxonomies = ['layout_category', 'layout_tag', ET_THEME_BUILDER_TAXONOMY_TYPE];
	register_post_type(THEME, {
		name: ET_TB_ITEM_POST_TYPE, public: false, publicly_queryable: false, capability_type: 'post', hierarchical: false, has_archive: false, query_var: false,
		show_in_menu: false, show_ui: false, supports: ['editor', 'excerpt', 'revisions', 'thumbnail', 'title'], taxonomies,
		labels: {
			add_new: 'Add New', add_new_item: 'Add New Theme Builder Item', all_items: 'All Theme Builder Items', edit_item: 'Edit Theme Builder Item',
			name: 'Theme Builder Items', new_item: 'New Theme Builder Item', not_found: 'Nothing found', not_found_in_trash: 'Nothing found in Trash',
			parent_item_colon: '', search_items: 'Search Theme Builder Items', singular_name: 'Theme Builder Item', view_item: 'View Theme Builder Item',
		},
	});
	for (const taxonomy of taxonomies) register_taxonomy_for_object_type(THEME, taxonomy, ET_TB_ITEM_POST_TYPE);
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/post/type/TBItem.php ET_Builder_Post_Type_TBItem::is_favorite 4.27.6
export const is_favorite = async (wp: WP, post_id: number) => (await get_post_meta(wp, post_id, 'favorite_status')) === 'favorite';
