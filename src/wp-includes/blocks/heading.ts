// ← wp-includes/blocks/heading.php
import { register_block_type } from '../class-wp-block-type-registry';
import { WP_HTML_Tag_Processor } from '../html-api/class-wp-html-tag-processor';

// @ports wp-includes/blocks/heading.php block_core_heading_render 7.2
export function block_core_heading_render(_wp: unknown, _attributes: unknown, content: string): string {
	if (!content) return content;
	const p = new WP_HTML_Tag_Processor(content);
	while (p.next_tag()) if (['H1', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(p.get_tag()!)) { p.add_class('wp-block-heading'); break; }
	return p.get_updated_html();
}
register_block_type('core/heading', { render_callback: block_core_heading_render });
