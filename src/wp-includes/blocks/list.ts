// ← wp-includes/blocks/list.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';
import { WP_HTML_Tag_Processor } from '../html-api/class-wp-html-tag-processor';

// @ports wp-includes/blocks/list.php block_core_list_render 7.2
export function block_core_list_render(_wp: WP, _attributes: BlockAttrs, content: string): string {
	if (!content) return content;
	const p = new WP_HTML_Tag_Processor(content);
	while (p.next_tag()) if (['OL', 'UL'].includes(p.get_tag()!)) { p.add_class('wp-block-list'); break; }
	return p.get_updated_html();
}
register_block_type('core/list', { render_callback: block_core_list_render });
