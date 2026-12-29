// ← wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItem.php: ET_Theme_Builder_Local_Library_Item,
// one item of the Theme Builder's library (a saved template or set) and what the Theme Builder does with it: using it (its layouts
// made again, with its settings, for the app to add) and duplicating a template. The object is a plain record here; its methods
// are the functions below.
import type { WP } from '../../../../../../../wp-settings';
import type { PhpValue } from '../../../../../../../php';
import type { Post } from '../../../../../../../wp-includes/class-wp-query';
import { wp_unslash } from '../../../../../../../wp-includes/formatting';
import { get_post, get_post_meta, update_post_meta, wp_insert_post } from '../../../../../../../wp-includes/post';
import { wp_set_post_terms_any } from '../../core';
import { ET_THEME_BUILDER_ITEM_SET, ET_THEME_BUILDER_ITEM_TEMPLATE } from './TBItemLibrary';
import {
	et_theme_builder_create_layouts_from_library_template, et_theme_builder_get_library_item_post, et_theme_builder_get_library_item_type, et_theme_builder_get_template_settings,
} from './local-library';
import { array_get, get_post_meta_all, intval } from './theme-builder';

export type LocalLibraryItem = { item_post: Post | null; item_type: string | null };

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItem.php ET_Theme_Builder_Local_Library_Item::__construct 4.27.6
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItem.php ET_Theme_Builder_Local_Library_Item::init_item 4.27.6
export async function local_library_item(wp: WP, item_id: number): Promise<LocalLibraryItem> {
	const item: LocalLibraryItem = { item_post: null, item_type: null };
	if (!item_id) return item;
	// Initalize item post.
	const item_post = await et_theme_builder_get_library_item_post(wp, item_id);
	if (!item_post) return item; // Library Item does not exist.
	item.item_post = item_post;
	item.item_type = await et_theme_builder_get_library_item_type(wp, item_post.ID);
	return item;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItem.php ET_Theme_Builder_Local_Library_Item::use_library_item 4.27.6
// (null where PHP gives the WP_Error of no library item)
export async function use_library_item(wp: WP, item: LocalLibraryItem, args: Record<string, PhpValue> = {}): Promise<unknown> {
	if (!item.item_post || !item.item_type) return null;
	switch (item.item_type) {
		case ET_THEME_BUILDER_ITEM_TEMPLATE: return use_template(wp, item);
		case ET_THEME_BUILDER_ITEM_SET: return use_preset(wp, item, args);
	}
	return undefined;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItem.php ET_Theme_Builder_Local_Library_Item::use_template 4.27.6
// (the global layouts by area: a layout's id, or 'use_global' when the Theme Builder's global layout (the relink option) is to be used)
export async function use_template(wp: WP, item: LocalLibraryItem, global_layouts: Record<string, number | string> = {}) {
	return {
		layouts: await et_theme_builder_create_layouts_from_library_template(wp, item.item_post, global_layouts),
		settings: await et_theme_builder_get_template_settings(wp, item.item_post!.ID, true),
	};
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItem.php ET_Theme_Builder_Local_Library_Item::use_preset 4.27.6
// (keyed by the template items' ids, in their order)
export async function use_preset(wp: WP, item: LocalLibraryItem, args: Record<string, PhpValue> = {}) {
	const preset = new Map<number, unknown>();
	const override_default_website_template = array_get(args, 'override_default_website_template', null);
	const incoming_layout_duplicate_decision = array_get(args, 'incoming_layout_duplicate_decision', null);
	let global_layouts: Record<string, number | string> = {};
	const maybe_default_template_id = await get_post_meta(wp, item.item_post!.ID, '_et_default_template_id');
	const default_template_id = typeof maybe_default_template_id === 'string' ? Math.abs(intval(maybe_default_template_id)) : 0; // absint
	if (incoming_layout_duplicate_decision === 'duplicate' || override_default_website_template) {
		if (default_template_id > 0) {
			// $context is raw, because get_post()->post_content by default uses `raw`.
			const default_template = await get_post(wp, default_template_id);
			global_layouts = Object.fromEntries(await et_theme_builder_create_layouts_from_library_template(wp, default_template, {}));
			preset.set(default_template_id, { layouts: new Map(Object.entries(global_layouts)), settings: await et_theme_builder_get_template_settings(wp, default_template_id, true) });
		}
		// Layouts should be created for each templates when `Import as static layouts` is clicked.
		if (!override_default_website_template) global_layouts = {};
	}
	for (const maybe_template_id of await get_post_meta_all(wp, item.item_post!.ID, '_et_template_id')) {
		const template_id = Math.abs(intval(maybe_template_id));
		if (default_template_id === template_id && incoming_layout_duplicate_decision !== 'relink') continue;
		if (default_template_id === template_id && incoming_layout_duplicate_decision === 'relink') {
			for (const layout_type of ['header', 'body', 'footer']) {
				if ((await get_post_meta(wp, template_id, `_et_${layout_type}_layout_global`)) === '1') global_layouts[layout_type] = 'use_global';
			}
		}
		const library_item = await local_library_item(wp, template_id);
		preset.set(template_id, await use_template(wp, library_item, global_layouts));
	}
	return preset;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItem.php ET_Theme_Builder_Local_Library_Item::has_global_layouts 4.27.6
export async function has_global_layouts(wp: WP, item: LocalLibraryItem): Promise<boolean> {
	if (item.item_type !== ET_THEME_BUILDER_ITEM_SET) return false;
	return (await get_post_meta(wp, item.item_post!.ID, '_et_has_global_layouts')) === '1';
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItem.php ET_Theme_Builder_Local_Library_Item::has_default_template 4.27.6
export async function has_default_template(wp: WP, item: LocalLibraryItem): Promise<boolean> {
	if (item.item_type !== ET_THEME_BUILDER_ITEM_SET) return false;
	return (await get_post_meta(wp, item.item_post!.ID, '_et_has_default_template')) === '1';
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItem.php ET_Theme_Builder_Local_Library_Item::get_item_title 4.27.6
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItem.php ET_Theme_Builder_Local_Library_Item::get_item_field 4.27.6
// (get_post_field( 'post_title', …, 'display' ): no display filters on a post title)
export const get_item_title = (item: LocalLibraryItem) => item.item_post?.post_title ?? '';

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItem.php ET_Theme_Builder_Local_Library_Item::duplicate_template_item 4.27.6
// @ports wp-includes/post.php wp_insert_post 7.2 (tax_input, then meta_input: after the post is made)
async function duplicate_template_item(wp: WP, item: LocalLibraryItem): Promise<number> {
	const template_meta_keys = ['_et_autogenerated_title', '_et_enabled', '_et_header_layout_enabled', '_et_body_layout_enabled', '_et_footer_layout_enabled', '_et_template_title',
		'_et_use_on', '_et_exclude_from', '_et_header_layout_global', '_et_body_layout_global', '_et_footer_layout_global', '_et_set_template', '_et_default'];
	const template_meta_input: [string, PhpValue][] = [];
	for (const key of template_meta_keys) {
		const post_meta_value = await get_post_meta(wp, item.item_post!.ID, key);
		// `empty()` must NOT be used because meta value may contain '0' and the post meta will be skipped during duplication.
		if (post_meta_value !== null && post_meta_value !== '') template_meta_input.push([key, post_meta_value]);
	}
	// (post_content wp_slash()ed for wp_insert_post(), which unslashes it: stored as it is)
	const new_id = await wp_insert_post(wp, { post_title: wp_unslash(item.item_post!.post_title), post_content: item.item_post!.post_content, post_status: 'publish', post_type: item.item_post!.post_type });
	await wp_set_post_terms_any(wp, new_id, ET_THEME_BUILDER_ITEM_TEMPLATE, 'et_tb_item_type');
	for (const [key, value] of template_meta_input) await update_post_meta(wp, new_id, key, wp_unslash(value));
	return new_id;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItem.php ET_Theme_Builder_Local_Library_Item::duplicate_item 4.27.6
// (duplicate_{type}_item: a template's; a set has none, as in PHP)
export async function duplicate_item(wp: WP, item: LocalLibraryItem): Promise<number> {
	if (item.item_type !== ET_THEME_BUILDER_ITEM_TEMPLATE) throw new Error(`BINA's Theme Builder library: duplicate_${item.item_type}_item (no such method in PHP) is not ported.`);
	return duplicate_template_item(wp, item);
}
