// ← wp-content/themes/Divi/core/item-library-local/ItemLibraryLocal.php: ET_Item_Library_Local, what Divi's local libraries
// (the Theme Builder's, Code Snippets', Theme Options') share: their categories and tags (the Divi Library's layout_category and
// layout_tag) as the library apps list them, and an item's common updates (rename, favorite, trash, delete, restore, its
// categories and tags). Ported for the Theme Builder's library (ThemeBuilderLibraryLocal.ts); the class is a record of its post
// type and its "exceptional" updates (the ones the library does its own way), its methods the functions below.
import type { WP } from '../../../../../wp-settings';
import type { PhpValue } from '../../../../../php';
import { can_post } from '../../../../../wp-includes/capabilities';
import { sanitize_text_field } from '../../../../../wp-includes/formatting';
import { get_post, update_post_meta, wp_delete_post, wp_trash_post, wp_untrash_post, wp_update_post } from '../../../../../wp-includes/post';
import { get_terms, get_the_terms, wp_insert_term, wp_set_object_terms } from '../../../../../wp-includes/taxonomy';

export type ItemLibraryLocal = { post_type: string; exceptional_processes: string[] };
type Assoc = Record<string, PhpValue>;
const str = (v: PhpValue | undefined) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const php_empty = (v: PhpValue | undefined) => v === undefined || v === null || v === '' || v === '0' || v === 0 || v === false || (typeof v === 'object' && !Object.keys(v).length);
const absint = (v: PhpValue | undefined) => Math.abs(parseInt(str(v), 10) || 0);

// A PHP array of term ids as array_unique() and `$a[] =` leave it: its keys kept (php_json prints it as a list only when they
// run 0..n-1).
export type IdArray = Map<number, number>;
const push = (a: IdArray, v: number) => a.set(a.size ? Math.max(...a.keys()) + 1 : 0, v);
// array_unique( array_map( 'absint', $list ) ): the first of each value, at its key.
function unique_absints(list: PhpValue | undefined): IdArray {
	const out: IdArray = new Map();
	if (!list || typeof list !== 'object') throw new Error("BINA's local library: an item's categories or tags posted as a string (array_map's TypeError) are not ported.");
	const seen = new Set<number>();
	Object.entries(list).forEach(([k, v]) => { const id = absint(v); if (!seen.has(id)) { seen.add(id); out.set(Number(k), id); } });
	return out;
}

// @ports wp-content/themes/Divi/core/item-library-local/ItemLibraryLocal.php ET_Item_Library_Local::get_processed_terms 4.27.6
// (keyed by term id, in name order)
export async function get_processed_terms(wp: WP, term_name: string): Promise<Map<number, { id: number; name: string; slug: string; count: number }>> {
	return new Map((await get_terms(wp, term_name)).map(term => [term.term_id, { id: term.term_id, name: term.name, slug: term.slug, count: term.count }]));
}

export type LibraryUiItem = Record<string, unknown> & { categories: string[]; category_ids: number[]; tags: string[]; tag_ids: number[] };
// @ports wp-content/themes/Divi/core/item-library-local/ItemLibraryLocal.php ET_Item_Library_Local::process_item_taxonomy 4.27.6
// (no `_primary_<taxonomy>` meta is a term id: it is a string, never identical to one)
export async function process_item_taxonomy(wp: WP, post_id: number, item: LibraryUiItem, index: number, item_terms: Map<number, { id: number; name: string; slug: string; items: number[] }>, taxonomy_name: string, type: 'category' | 'tag') {
	const terms = (await get_the_terms(wp, [post_id], taxonomy_name)).get(post_id) ?? []; // wp_get_post_terms(): by name
	if (!terms.length) {
		if (type === 'category') item.category_slug = 'uncategorized';
		return;
	}
	for (const term of terms) {
		const term_name = term.name;
		if (!item_terms.has(term.term_id)) item_terms.set(term.term_id, { id: term.term_id, name: term_name, slug: term.slug, items: [] });
		item_terms.get(term.term_id)!.items.push(index);
		if (type === 'category') item.categories.push(term_name);
		else item.tags.push(term_name);
		(item[`${type}_ids`] as number[]).push(term.term_id);
		if (item[`${type}_slug`] === undefined) item[`${type}_slug`] = term.slug;
	}
}

// @ports wp-content/themes/Divi/core/item-library-local/ItemLibraryLocal.php ET_Item_Library_Local::_create_and_get_all_item_terms 4.27.6
async function _create_and_get_all_item_terms(wp: WP, new_terms_list: string, taxonomies: IdArray, taxonomy_name: string): Promise<IdArray> {
	for (const new_name of new_terms_list.split(',')) {
		if (new_name === '') continue;
		const new_term = await wp_insert_term(wp, new_name, taxonomy_name);
		if (!('error' in new_term)) push(taxonomies, new_term.term_id);
		else if (new_term.error === 'term_exists' && new_term.data) push(taxonomies, new_term.data);
	}
	return taxonomies;
}

export type CommonUpdates = {
	updatedItem: number; newItem: number; updateType: string; categories: IdArray; tags: IdArray;
	updatedTerms: { categories: { id: number; name: string; count: number; location: string }[]; tags: { id: number; name: string; count: number; location: string }[] };
} & Record<string, unknown>;

// @ports wp-content/themes/Divi/core/item-library-local/ItemLibraryLocal.php ET_Item_Library_Local::_perform_item_common_updates 4.27.6
// (false on a payload without an item, details or update type; null where PHP returns nothing: not allowed)
// (a restored item is published: wp_untrash_post()'s status, which PHP sets through the wp_untrash_post_status filter)
export async function _perform_item_common_updates(wp: WP, library: ItemLibraryLocal, payload: Assoc): Promise<CommonUpdates | false | null> {
	if (php_empty(payload.item_id) || php_empty(payload.update_details)) return false;
	const update_details = payload.update_details as Assoc;
	if (php_empty(update_details.updateType)) return false;
	const new_id = 0;
	const item_id = absint(payload.item_id);
	let update_type = sanitize_text_field(str(update_details.updateType));
	const item_name = update_details.itemName !== undefined && update_details.itemName !== null ? sanitize_text_field(str(update_details.itemName)) : '';
	const favorite_status = update_details.favoriteStatus === 'on' ? 'favorite' : '';
	let categories = update_details.itemCategories !== undefined && update_details.itemCategories !== null ? unique_absints(update_details.itemCategories) : new Map() as IdArray;
	let tags = update_details.itemTags !== undefined && update_details.itemTags !== null ? unique_absints(update_details.itemTags) : new Map() as IdArray;
	const item = item_id ? await get_post(wp, item_id) : null;
	const post_type = item?.post_type ?? false;
	if (!php_empty(update_details.newCategoryName)) categories = await _create_and_get_all_item_terms(wp, str(update_details.newCategoryName), categories, 'layout_category');
	if (!php_empty(update_details.newTagName)) tags = await _create_and_get_all_item_terms(wp, str(update_details.newTagName), tags, 'layout_tag');
	if (library.exceptional_processes.includes(update_type)) update_type = 'default';
	const can_edit = async () => !!item && await can_post(wp, item, 'edit') && library.post_type === post_type;
	switch (update_type) {
		case 'duplicate':
		case 'duplicate_and_delete':
			break;
		case 'rename':
			if (!(await can_edit())) return null;
			if (item_name) await wp_update_post(wp, item_id, { post_title: item_name });
			break;
		case 'toggle_fav':
			await update_post_meta(wp, item_id, 'favorite_status', favorite_status);
			break;
		case 'delete':
			if (!(await can_edit())) return null;
			await wp_trash_post(wp, item_id);
			break;
		case 'delete_permanently':
			if (!(await can_edit())) return null;
			await wp_delete_post(wp, item_id);
			break;
		case 'restore':
			if (!(await can_edit())) return null;
			// wp_untrash_post() restores the post to `draft` by default, we have to set `publish` status via filter.
			await wp_untrash_post(wp, item_id, false, 'publish');
			break;
		case 'edit_cats':
			await wp_set_object_terms(wp, item_id, [...categories.values()], 'layout_category');
			await wp_set_object_terms(wp, item_id, [...tags.values()], 'layout_tag');
			break;
	}
	// Continue with additional data.
	const processed = async (taxonomy: string) => (await get_terms(wp, taxonomy)).map(t => ({ id: t.term_id, name: t.name, count: t.count, location: 'local' }));
	return {
		updatedItem: item_id, newItem: new_id, updateType: update_type, categories, tags,
		updatedTerms: { categories: await processed('layout_category'), tags: await processed('layout_tag') },
	};
}
