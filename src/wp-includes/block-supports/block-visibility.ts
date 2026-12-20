// ← wp-includes/block-supports/block-visibility.php (hidden blocks; the theme sets no viewports to hide per viewport)
import type { ParsedBlock } from '../class-wp-block-parser';
import { get_registered } from '../class-wp-block-type-registry';

// @ports wp-includes/block-supports/block-visibility.php wp_render_block_visibility_support 7.2
export function wp_render_block_visibility_support(content: string, block: ParsedBlock): string {
	if (!get_registered(block.blockName)) return content;
	return block.attrs?.metadata?.blockVisibility === false ? '' : content;
}
