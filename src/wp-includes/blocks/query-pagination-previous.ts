// ← wp-includes/blocks/query-pagination-previous.php
import type { WP } from '../../wp-settings';
import { esc_html } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { new_wp_query } from '../class-wp-query';
import { build_query_vars_from_query_block, get_query_pagination_arrow } from '../blocks';
import { esc_url } from '../formatting';
import { add_query_arg } from '../functions';
import { WP_HTML_Tag_Processor } from '../html-api/class-wp-html-tag-processor';
import { get_previous_posts_link } from '../link-template';

// @ports wp-includes/blocks/query-pagination-previous.php render_block_core_query_pagination_previous 7.2
export async function render_block_core_query_pagination_previous(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	const page_key = block.context.queryId !== undefined ? `query-${block.context.queryId}-page` : 'query-page';
	const enhanced = !!block.context.enhancedPagination;
	const max_page = parseInt(block.context.query?.pages ?? 0, 10) || 0;
	const page = parseInt(wp.url.searchParams.get(page_key) ?? '', 10) || 1;
	let wrapper = get_block_wrapper_attributes(wp);
	const show_label = block.context.showLabel ?? true;
	const label_text = attributes.label ? esc_html(attributes.label) : 'Previous Page';
	let label = show_label ? label_text : '';
	const arrow = get_query_pagination_arrow(block, false);
	if (!label) wrapper += ` aria-label="${label_text}"`;
	if (arrow) label = arrow + label;
	let content = '';
	if (block.context.query?.inherit) content = get_previous_posts_link(wp, label, wrapper) ?? '';
	else {
		const q = await new_wp_query(wp, build_query_vars_from_query_block(wp, block, page));
		const total = !max_page || max_page > q.max_num_pages ? q.max_num_pages : max_page;
		if (page > 1 && page <= total) content = `<a href="${esc_url(add_query_arg({ [page_key]: page - 1 }, wp.url.pathname + wp.url.search))}" ${wrapper}>${label}</a>`;
	}
	if (enhanced && content) {
		const p = new WP_HTML_Tag_Processor(content);
		if (p.next_tag({ tag_name: 'a', class_name: 'wp-block-query-pagination-previous' })) {
			p.set_attribute('data-wp-key', 'query-pagination-previous');
			p.set_attribute('data-wp-on--click', 'core/query::actions.navigate');
			p.set_attribute('data-wp-on--mouseenter', 'core/query::actions.prefetch');
			p.set_attribute('data-wp-watch', 'core/query::callbacks.prefetch');
			content = p.get_updated_html();
		}
	}
	return content;
}
register_block_type('core/query-pagination-previous', { render_callback: render_block_core_query_pagination_previous });
