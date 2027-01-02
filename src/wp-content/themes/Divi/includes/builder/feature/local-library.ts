// ← wp-content/themes/Divi/includes/builder/feature/local-library.php: the categories and tags a Theme Builder template or set
// (or a code snippet) gets when it is saved to the local library from the Save modals: the ones picked, the new ones typed
// (comma separated, made here) and the item's type term. No hooks.
import type { WP } from '../../../../../../wp-settings';
import type { PhpValue } from '../../../../../../php';
import { get_post } from '../../../../../../wp-includes/post';
import { wp_insert_term } from '../../../../../../wp-includes/taxonomy';
import { wp_set_post_terms_any } from '../core';
import { array_get, intval, php_values } from '../frontend-builder/theme-builder/theme-builder';
import { ET_THEME_BUILDER_TAXONOMY_TYPE } from '../frontend-builder/theme-builder/TBItemLibrary';

const ET_CODE_SNIPPET_POST_TYPE = 'et_code_snippet'; // core/code-snippets/constants.php
const ET_CODE_SNIPPET_TAXONOMY_TYPE = 'et_code_snippet_type';

// @ports wp-content/themes/Divi/includes/builder/feature/local-library.php et_local_library_get_selected_taxonomy 4.27.6
export function et_local_library_get_selected_taxonomy(preferences: PhpValue): Record<string, (number | string)[]> {
	const selected_cats = array_get(preferences, 'selected_cats', []);
	const selected_tags = array_get(preferences, 'selected_tags', []);
	if (typeof selected_cats !== 'object' || typeof selected_tags !== 'object') throw new Error("BINA's local library: selected categories or tags posted as a string (array_map's TypeError) are not ported.");
	return { layout_category: php_values(selected_cats).map(intval), layout_tag: php_values(selected_tags).map(intval) };
}

// @ports wp-content/themes/Divi/includes/builder/feature/local-library.php et_local_library_get_new_taxonomy 4.27.6
export function et_local_library_get_new_taxonomy(preferences: PhpValue): Record<string, PhpValue> {
	return { layout_category: array_get(preferences, 'new_category_name', ''), layout_tag: array_get(preferences, 'new_tag_name', '') };
}

// @ports wp-content/themes/Divi/includes/builder/feature/local-library.php et_local_library_insert_terms_from_str 4.27.6
export async function et_local_library_insert_terms_from_str(wp: WP, terms_str: string, tax: string): Promise<number[] | undefined> {
	// Insert categories.
	if (terms_str === '' || !['layout_category', 'layout_tag'].includes(tax)) return undefined;
	// Multiple terms could be provided.
	const new_term_ids: number[] = [];
	for (const term_name of terms_str.split(',')) {
		const new_term = await wp_insert_term(wp, term_name, tax);
		if (!('error' in new_term)) new_term_ids.push(new_term.term_id);
	}
	return new_term_ids;
}

// @ports wp-content/themes/Divi/includes/builder/feature/local-library.php et_local_library_set_item_taxonomy 4.27.6
export async function et_local_library_set_item_taxonomy(wp: WP, post_id: number, preferences: PhpValue) {
	const tax_input: Record<string, PhpValue | (number | string)[]> = et_local_library_get_selected_taxonomy(preferences);
	const item_type = array_get(preferences, 'item_type', null);
	// Taxonomy: TB item type and selected category and tags.
	if (item_type !== null && item_type !== '' && item_type !== '0') {
		const item_type_taxonomy = (await get_post(wp, post_id))?.post_type === ET_CODE_SNIPPET_POST_TYPE ? ET_CODE_SNIPPET_TAXONOMY_TYPE : ET_THEME_BUILDER_TAXONOMY_TYPE;
		tax_input[item_type_taxonomy] = item_type;
	}
	// Insert new category and tags.
	for (const [tax, new_terms] of Object.entries(et_local_library_get_new_taxonomy(preferences))) {
		if (new_terms === '') continue;
		const inserted_terms_ids = await et_local_library_insert_terms_from_str(wp, typeof new_terms === 'string' ? new_terms : String(new_terms), tax);
		if (inserted_terms_ids?.length) tax_input[tax] = [...(tax_input[tax] as (number | string)[]), ...inserted_terms_ids];
	}
	// Set category and tags for the template saved into local library.
	for (const [taxonomy, terms] of Object.entries(tax_input)) await wp_set_post_terms_any(wp, post_id, terms as PhpValue, taxonomy);
}
