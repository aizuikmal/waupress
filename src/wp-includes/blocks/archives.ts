// ← wp-includes/blocks/archives.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { wp_get_archives } from '../general-template';

// @ports wp-includes/blocks/archives.php render_block_core_archives 7.2 (the list; not yet the dropdown)
export async function render_block_core_archives(wp: WP, attributes: BlockAttrs): Promise<string> {
	const archives = await wp_get_archives(wp, { type: attributes.type ?? 'monthly', show_post_count: !!attributes.showPostCounts });
	const wrapper = get_block_wrapper_attributes(wp, { class: 'wp-block-archives-list' });
	return archives ? `<ul ${wrapper}>${archives}</ul>` : `<div ${wrapper}>No archives to show.</div>`;
}
register_block_type('core/archives', { render_callback: render_block_core_archives });
