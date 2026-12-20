// ← wp-includes/blocks/comments-pagination-next.php
import type { WP } from '../../wp-settings';
import { esc_html } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { build_comment_query_vars_from_block } from '../blocks';
import { get_comments } from '../comment';
import { get_next_comments_link } from '../comment-template';
import { get_comments_pagination_arrow } from './comments-pagination-previous';

// @ports wp-includes/blocks/comments-pagination-next.php render_block_core_comments_pagination_next 7.2
export async function render_block_core_comments_pagination_next(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	if (!block.context.postId) return '';
	const vars = await build_comment_query_vars_from_block(wp, block);
	const max_page = (await get_comments(wp, vars)).max_num_pages;
	let label = esc_html(attributes.label ? attributes.label : 'Newer Comments');
	const arrow = get_comments_pagination_arrow(block, 'next');
	if (arrow) label += arrow;
	return get_next_comments_link(wp, label, max_page, vars.paged ?? null, get_block_wrapper_attributes(wp)) ?? '';
}
register_block_type('core/comments-pagination-next', { render_callback: render_block_core_comments_pagination_next });
