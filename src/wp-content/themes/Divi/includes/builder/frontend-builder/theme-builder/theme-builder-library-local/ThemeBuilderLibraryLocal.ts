// ← wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder-library-local/ThemeBuilderLibraryLocal.php:
// ET_Theme_Builder_Library_Local, the Theme Builder's local library (ET_Item_Library_Local for `et_tb_item` posts): the items the
// library modal lists (templates or sets; a set's own templates are not listed) and an item's updates, its own way for trashing,
// deleting and duplicating (a set with its templates). A Divi Cloud item duplicated into the local library is not ported yet.
import type { WP } from '../../../../../../../../wp-settings';
import type { PhpValue } from '../../../../../../../../php';
import { can_post, current_user_can } from '../../../../../../../../wp-includes/capabilities';
import { esc_url, sanitize_text_field, wp_unslash } from '../../../../../../../../wp-includes/formatting';
import { html_entity_decode } from '../../../../../../../../wp-includes/class-wp-scripts';
import { get_permalink } from '../../../../../../../../wp-includes/link-template';
import { add_post_meta, get_post, get_post_meta, update_post_meta, wp_delete_post, wp_insert_post, wp_trash_post } from '../../../../../../../../wp-includes/post';
import { get_the_terms } from '../../../../../../../../wp-includes/taxonomy';
import { wp_set_post_terms_any } from '../../../core';
import {
	_perform_item_common_updates, get_processed_terms, process_item_taxonomy, type CommonUpdates, type ItemLibraryLocal, type LibraryUiItem,
} from '../../../../../core/item-library-local/ItemLibraryLocal';
import { ET_TB_ITEM_POST_TYPE, ET_THEME_BUILDER_ITEM_SET, ET_THEME_BUILDER_ITEM_TEMPLATE, ET_THEME_BUILDER_TAXONOMY_TYPE, is_favorite } from '../TBItemLibrary';
import { duplicate_item, local_library_item } from '../LocalLibraryItem';
import { et_theme_builder_get_template_settings } from '../local-library';
import { et_theme_builder_library_get_item_description, et_theme_builder_library_get_item_items } from '../theme-builder-library';
import { get_post_meta_all } from '../theme-builder';

type Assoc = Record<string, PhpValue>;
const str = (v: PhpValue | undefined) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const php_empty = (v: PhpValue | undefined) => v === undefined || v === null || v === '' || v === '0' || v === 0 || v === false || (typeof v === 'object' && !Object.keys(v).length);
const absint = (v: PhpValue | undefined) => Math.abs(parseInt(str(v), 10) || 0);

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder-library-local/ThemeBuilderLibraryLocal.php ET_Theme_Builder_Library_Local::__construct 4.27.6
// @ports wp-content/themes/Divi/includes/builder/autoload.php et_pb_theme_builder_library_local 4.27.6
export const et_pb_theme_builder_library_local = (): ItemLibraryLocal => ({ post_type: ET_TB_ITEM_POST_TYPE, exceptional_processes: ['delete', 'delete_permanently', 'duplicate', 'duplicate_and_delete'] });

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/post/query/TBItems.php ET_Builder_Post_Query_TBItems 4.27.6
// @ports wp-content/themes/Divi/core/components/post/Query.php ET_Core_Post_Query::run 4.27.6
// (->not()->with_meta( '_et_set_template', '1' ): items without the meta or with another value; published or trashed;
// WP_Query's orderby name, its order DESC; array_sort_by( 'post_name' ) of ids compares nothing: the order stays)
async function tb_items_query_ids(wp: WP): Promise<number[]> {
	const { results } = await wp.db.prepare(`SELECT p.ID FROM wp_posts p WHERE p.post_type = ? AND p.post_status IN ('publish', 'trash')
		AND (NOT EXISTS (SELECT 1 FROM wp_postmeta m WHERE m.post_id = p.ID AND m.meta_key = '_et_set_template')
			OR EXISTS (SELECT 1 FROM wp_postmeta m WHERE m.post_id = p.ID AND m.meta_key = '_et_set_template' AND m.meta_value != '1'))
		ORDER BY p.post_name DESC`).bind(ET_TB_ITEM_POST_TYPE).all<{ ID: number }>();
	return results.map(r => Number(r.ID));
}

// @ports wp-includes/formatting.php wp_make_link_relative 7.2
const wp_make_link_relative = (link: string) => link.replace(/^(https?:)?\/\/[^/]+(\/?.*)/i, '$2');

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder-library-local/ThemeBuilderLibraryLocal.php ET_Theme_Builder_Library_Local::get_library_items 4.27.6
export async function get_library_items(wp: WP, item_type: string) {
	const item_categories = new Map<number, { id: number; name: string; slug: string; items: number[] }>();
	const item_tags = new Map<number, { id: number; name: string; slug: string; items: number[] }>();
	const items: LibraryUiItem[] = [];
	let index = 0;
	for (const post_id of await tb_items_query_ids(wp)) {
		const post = (await get_post(wp, post_id))!;
		const item: Record<string, unknown> = { id: post.ID, index, date: post.post_date };
		const types = (await get_the_terms(wp, [post.ID], ET_THEME_BUILDER_TAXONOMY_TYPE)).get(post.ID) ?? []; // wp_get_post_terms(): by name
		if (!types.length) continue;
		item.type = types[0].slug;
		if (item_type !== item.type) continue;
		const title = html_entity_decode(post.post_title);
		// check if current user can edit library item.
		const can_edit_post = await can_post(wp, post, 'edit');
		// (str_replace( '.', '', $title ): its result is not used)
		if (title) item.name = title;
		item.slug = post.post_name;
		item.url = esc_url(wp_make_link_relative(get_permalink(wp, post)));
		item.short_name = '';
		item.is_default = await get_post_meta(wp, post.ID, '_et_default');
		item.description = await et_theme_builder_library_get_item_description(wp, post.ID, item.is_default as PhpValue);
		item.is_favorite = await is_favorite(wp, post.ID);
		item.isTrash = post.post_status === 'trash';
		item.isReadOnly = !can_edit_post;
		Object.assign(item, { categories: [], category_ids: [], tags: [], tag_ids: [] });
		await process_item_taxonomy(wp, post.ID, item as LibraryUiItem, index, item_categories, 'layout_category', 'category');
		await process_item_taxonomy(wp, post.ID, item as LibraryUiItem, index, item_tags, 'layout_tag', 'tag');
		item.item_items = await et_theme_builder_library_get_item_items(wp, item_type, post.ID);
		items.push(item as LibraryUiItem);
		index++;
	}
	return { categories: await get_processed_terms(wp, 'layout_category'), tags: await get_processed_terms(wp, 'layout_tag'), items };
}

// @ports wp-includes/post.php wp_insert_post 7.2 (tax_input: wp_set_post_terms() of each taxonomy, a list without its empty values,
// then meta_input: update_post_meta() of each; after the post is made here)
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder-library.php et_theme_builder_library_insert_post 4.27.6
async function et_theme_builder_library_insert_post(wp: WP, title: string, content: string, tax_input: [string, PhpValue | number[]][], meta_input: [string, PhpValue][]): Promise<number> {
	// (the title as posted, slashed in PHP, and the content wp_slash()ed by the caller: wp_insert_post() unslashes them)
	const id = await wp_insert_post(wp, { post_title: title, post_content: content, post_status: 'publish', post_type: ET_TB_ITEM_POST_TYPE });
	for (const [taxonomy, terms] of tax_input) {
		// array = hierarchical, string = non-hierarchical.
		const list = Array.isArray(terms) ? terms.filter(t => t !== 0 && t !== '' && t !== '0' && t !== null) : terms;
		await wp_set_post_terms_any(wp, id, list as PhpValue, taxonomy);
	}
	for (const [key, value] of meta_input) await update_post_meta(wp, id, key, wp_unslash(value));
	return id;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder-library-local/ThemeBuilderLibraryLocal.php ET_Theme_Builder_Library_Local::_perform_item_exceptional_updates 4.27.6
// (a local item duplicated; one from Divi Cloud (its content posted) throws)
async function _perform_item_exceptional_updates(wp: WP, library: ItemLibraryLocal, payload: Assoc, updated_data_: CommonUpdates | false | null): Promise<Record<string, unknown> | false | null> {
	if (php_empty(payload.item_id) || php_empty(payload.update_details)) return false;
	const update_details = payload.update_details as Assoc;
	if (php_empty(update_details.updateType)) return false;
	const updated_data: Record<string, unknown> = updated_data_ ? updated_data_ : {}; // ($updated_data[…] = … on a null or false: an array)
	const item_id = absint(payload.item_id);
	const update_type = sanitize_text_field(str(update_details.updateType));
	const title = update_details.itemName !== undefined && update_details.itemName !== null ? sanitize_text_field(str(update_details.itemName)) : '';
	const favorite_status = sanitize_text_field(str(update_details.favoriteStatus)) === 'on' ? 'favorite' : '';
	const item_type = update_details.itemType ?? null;
	const type_template = item_type === ET_THEME_BUILDER_ITEM_TEMPLATE;
	const type_set = item_type === ET_THEME_BUILDER_ITEM_SET;
	const can_delete = async (id: number) => { const p = id ? await get_post(wp, id) : null; return !!p && await can_post(wp, p, 'delete') && p.post_type === library.post_type; };
	switch (update_type) {
		case 'delete':
			if (type_set) {
				for (const template of await get_post_meta_all(wp, item_id, '_et_template_id')) {
					const template_id = typeof template === 'string' ? absint(template) : 0;
					if (await can_delete(template_id)) await wp_trash_post(wp, template_id);
				}
			}
			if (await can_delete(item_id)) await wp_trash_post(wp, item_id);
			break;
		case 'delete_permanently':
			if (type_set) {
				// (the set itself, once per template: its templates stay)
				for (const _template of await get_post_meta_all(wp, item_id, '_et_template_id')) {
					if (await can_delete(item_id)) await wp_delete_post(wp, item_id);
				}
			}
			if (await can_delete(item_id)) await wp_delete_post(wp, item_id);
			break;
		case 'duplicate':
		case 'duplicate_and_delete': {
			if (!(await current_user_can(wp, 'edit_others_posts'))) return null;
			let meta_input: [string, PhpValue][] = [['favorite_status', favorite_status]];
			const is_item_from_cloud = update_details.content !== undefined && update_details.content !== null;
			const categories = updated_data.categories as Map<number, number> | undefined;
			const tags = updated_data.tags as Map<number, number> | undefined;
			const tax_input: [string, PhpValue | number[]][] = [
				['layout_category', categories ? [...categories.values()] : null], ['layout_tag', tags ? [...tags.values()] : null], [ET_THEME_BUILDER_TAXONOMY_TYPE, item_type],
			];
			let new_id: number;
			if (is_item_from_cloud) throw new Error("BINA's Theme Builder library: duplicating a Divi Cloud item into the local library is not ported yet.");
			// For local item duplication.
			let use_on: PhpValue[] = [], exclude_from: PhpValue[] = [];
			if (type_template) {
				const settings = await et_theme_builder_get_template_settings(wp, item_id, false);
				use_on = settings._et_use_on as PhpValue[];
				exclude_from = settings._et_exclude_from as PhpValue[];
				// Remove from post meta insertion.
				delete settings._et_use_on;
				delete settings._et_exclude_from;
				meta_input = [...meta_input, ...Object.entries(settings)];
			} else {
				for (const key of ['_et_has_global_layouts', '_et_has_default_template']) meta_input.push([key, await get_post_meta(wp, item_id, key)]);
			}
			// get_the_content( null, false, $item_id ): the content up to a more tag throws
			const item = await get_post(wp, item_id);
			const content = item?.post_content ?? '';
			if (/<!--more(.*?)?-->|<!--nextpage-->/.test(content)) throw new Error("BINA's Theme Builder library: duplicating an item with a more or next-page tag (get_the_content) is not ported yet.");
			new_id = await et_theme_builder_library_insert_post(wp, title, content, tax_input, meta_input);
			if (type_template) {
				for (const condition of use_on) await add_post_meta(wp, new_id, '_et_use_on', wp_unslash(sanitize_text_field(str(condition))));
				for (const condition of exclude_from) await add_post_meta(wp, new_id, '_et_exclude_from', wp_unslash(sanitize_text_field(str(condition))));
			} else {
				const template_map = new Map<number, number>();
				for (const maybe_template_id of await get_post_meta_all(wp, item_id, '_et_template_id')) {
					const template_id = absint(maybe_template_id);
					template_map.set(template_id, await duplicate_item(wp, await local_library_item(wp, template_id)));
				}
				const default_template_id = absint(await get_post_meta(wp, item_id, '_et_default_template_id'));
				if (default_template_id !== 0) await update_post_meta(wp, new_id, '_et_default_template_id', template_map.get(default_template_id) ?? null);
				for (const duplicated_template_id of template_map.values()) await add_post_meta(wp, new_id, '_et_template_id', duplicated_template_id);
			}
			updated_data.newItem = new_id;
			break;
		}
	}
	updated_data.updateType = update_type;
	return updated_data;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder-library-local/ThemeBuilderLibraryLocal.php ET_Theme_Builder_Library_Local::perform_item_update 4.27.6
export async function perform_item_update(wp: WP, library: ItemLibraryLocal, payload: Assoc) {
	let updated_data: Record<string, unknown> | false | null = await _perform_item_common_updates(wp, library, payload);
	if (library.exceptional_processes.length) updated_data = await _perform_item_exceptional_updates(wp, library, payload, updated_data as CommonUpdates | false | null);
	return updated_data;
}
