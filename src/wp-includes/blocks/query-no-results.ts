// ← wp-includes/blocks/query-no-results.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { new_wp_query } from '../class-wp-query';
import { build_query_vars_from_query_block } from '../blocks';

// @ports wp-includes/blocks/query-no-results.php render_block_core_query_no_results 7.2
export async function render_block_core_query_no_results(wp: WP, attributes: BlockAttrs, content: string, block: WP_Block): Promise<string> {
	if (!content.trim()) return '';
	const page_key = block.context.queryId !== undefined ? `query-${block.context.queryId}-page` : 'query-page';
	const page = parseInt(wp.url.searchParams.get(page_key) ?? '', 10) || 1;
	const query = block.context.query?.inherit ? wp.globals.wp_query! : await new_wp_query(wp, build_query_vars_from_query_block(wp, block, page));
	if (query.post_count > 0) return '';
	const classes = attributes.style?.elements?.link?.color?.text !== undefined ? 'has-link-color' : '';
	return `<div ${get_block_wrapper_attributes(wp, { class: classes })}>${content}</div>`;
}
register_block_type('core/query-no-results', { render_callback: render_block_core_query_no_results });
