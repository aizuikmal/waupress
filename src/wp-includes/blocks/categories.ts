// ← wp-includes/blocks/categories.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { wp_list_categories } from '../category-template';

// The "no terms" label of each taxonomy.
const NO_TERMS: Record<string, string> = { category: 'No categories', post_tag: 'No tags' };

// @ports wp-includes/blocks/categories.php render_block_core_categories 7.2 (the list; not yet the dropdown)
export async function render_block_core_categories(wp: WP, attributes: BlockAttrs): Promise<string> {
	const taxonomy = attributes.taxonomy ?? 'category';
	if (!NO_TERMS[taxonomy]) return '';
	const items = await wp_list_categories(wp, {
		hierarchical: !!attributes.showHierarchy, orderby: 'name', show_count: !!attributes.showPostCounts, taxonomy, title_li: '',
		hide_empty: !attributes.showEmpty, show_option_none: NO_TERMS[taxonomy], ...(attributes.showOnlyTopLevel ? { parent: 0 } : {}),
	});
	return `<ul ${get_block_wrapper_attributes(wp, { class: `wp-block-categories-list wp-block-categories-taxonomy-${taxonomy}` })}>${items || ''}</ul>`;
}
register_block_type('core/categories', { render_callback: render_block_core_categories });
