// ← wp-includes/blocks/query-pagination-numbers.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { new_wp_query } from '../class-wp-query';
import { build_query_vars_from_query_block } from '../blocks';
import { paginate_links } from '../general-template';
import { WP_HTML_Tag_Processor } from '../html-api/class-wp-html-tag-processor';

// @ports wp-includes/blocks/query-pagination-numbers.php render_block_core_query_pagination_numbers 7.2
export async function render_block_core_query_pagination_numbers(wp: WP, _attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	const page_key = block.context.queryId !== undefined ? `query-${block.context.queryId}-page` : 'query-page';
	const enhanced = !!block.context.enhancedPagination;
	const page = parseInt(wp.url.searchParams.get(page_key) ?? '', 10) || 1;
	const max_page = parseInt(block.context.query?.pages ?? 0, 10) || 0;
	const wrapper = get_block_wrapper_attributes(wp);
	const mid_size = block.attributes.midSize !== undefined ? parseInt(String(block.attributes.midSize), 10) : null;
	let content: string;
	if (block.context.query?.inherit) {
		const q = wp.globals.wp_query!;
		const total = !max_page || max_page > q.max_num_pages ? q.max_num_pages : max_page;
		content = (paginate_links(wp, { prev_next: false, total, ...(mid_size !== null ? { mid_size } : {}) }) as string | null) ?? '';
	} else {
		const custom = await new_wp_query(wp, build_query_vars_from_query_block(wp, block, page));
		const prev = wp.globals.wp_query;
		wp.globals.wp_query = custom;
		const total = !max_page || max_page > custom.max_num_pages ? custom.max_num_pages : max_page;
		const add_args: Record<string, string | number> = {};
		// The first page needs a query string, or the links would point to the page itself.
		if (page !== 1) add_args.cst = '';
		const paged = parseInt(wp.url.searchParams.get('paged') ?? '', 10) || null;
		const args = { base: '%_%', format: `?${page_key}=%#%`, current: Math.max(1, page), total, prev_next: false, ...(mid_size !== null ? { mid_size } : {}),
			...(page !== 1 ? { add_args } : {}), ...(paged ? { add_args: { paged } } : {}) };
		content = (paginate_links(wp, args) as string | null) ?? '';
		wp.globals.wp_query = prev;
	}
	if (!content) return '';
	if (enhanced) {
		const p = new WP_HTML_Tag_Processor(content);
		let i = 0;
		while (p.next_tag({ class_name: 'page-numbers' })) {
			if (p.get_attribute('data-wp-key') === null) p.set_attribute('data-wp-key', `index-${i++}`);
			if (p.get_tag() === 'A') p.set_attribute('data-wp-on--click', 'core/query::actions.navigate');
		}
		content = p.get_updated_html();
	}
	return `<div ${wrapper}>${content}</div>`;
}
register_block_type('core/query-pagination-numbers', { render_callback: render_block_core_query_pagination_numbers });
