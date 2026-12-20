// ← wp-includes/blocks/query.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { wp_enqueue_script_module } from '../class-wp-scripts';
import { WP_HTML_Tag_Processor } from '../html-api/class-wp-html-tag-processor';

// @ports wp-includes/blocks/query.php render_block_core_query 7.2
export function render_block_core_query(wp: WP, attributes: BlockAttrs, content: string, block: WP_Block): string {
	const interactive = attributes.enhancedPagination === true && attributes.queryId !== undefined && attributes.queryId !== null && typeof attributes.queryId !== 'object';
	if (interactive) {
		wp_enqueue_script_module(wp, '@wordpress/block-library/query/view');
		const p = new WP_HTML_Tag_Processor(content);
		if (p.next_tag()) {
			p.set_attribute('data-wp-interactive', 'core/query');
			p.set_attribute('data-wp-router-region', `query-${attributes.queryId}`);
			p.set_attribute('data-wp-context', '{}');
			p.set_attribute('data-wp-key', String(attributes.queryId));
			content = p.get_updated_html();
		}
	}
	// The Query block's stylesheet is only for enhanced pagination.
	const t = block.block_type!;
	if (!wp.assets.styles.queue.includes('wp-block-query')) {
		if (!interactive) t.style_handles = t.style_handles.filter(h => h !== 'wp-block-query');
		else if (!t.style_handles.includes('wp-block-query')) t.style_handles = [...t.style_handles, 'wp-block-query'];
	}
	return content;
}
register_block_type('core/query', { render_callback: render_block_core_query });
