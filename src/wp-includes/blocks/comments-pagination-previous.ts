// ← wp-includes/blocks/comments-pagination-previous.php
import type { WP } from '../../wp-settings';
import { esc_html } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { build_comment_query_vars_from_block } from '../blocks';
import { get_previous_comments_link } from '../comment-template';

// @ports wp-includes/blocks.php get_comments_pagination_arrow 7.2
export function get_comments_pagination_arrow(block: WP_Block, type: 'next' | 'previous'): string | null {
	const map: Record<string, Record<string, string>> = { arrow: { next: '→', previous: '←' }, chevron: { next: '»', previous: '«' } };
	const kind = block.context['comments/paginationArrow'];
	if (!kind || !map[kind]?.[type]) return null;
	return `<span class='wp-block-comments-pagination-${type}-arrow is-arrow-${kind}' aria-hidden='true'>${map[kind][type]}</span>`;
}

// @ports wp-includes/blocks/comments-pagination-previous.php render_block_core_comments_pagination_previous 7.2
export async function render_block_core_comments_pagination_previous(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	let label = esc_html(attributes.label ? attributes.label : 'Older Comments');
	const arrow = get_comments_pagination_arrow(block, 'previous');
	if (arrow) label = arrow + label;
	const attr = get_block_wrapper_attributes(wp);
	const vars = await build_comment_query_vars_from_block(wp, block);
	return get_previous_comments_link(wp, label, vars.paged ?? null, attr) ?? '';
}
register_block_type('core/comments-pagination-previous', { render_callback: render_block_core_comments_pagination_previous });
