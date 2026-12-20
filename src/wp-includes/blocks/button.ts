// ← wp-includes/blocks/button.php (no background images or custom widths yet)
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';

// @ports wp-includes/blocks/button.php render_block_core_button 7.2 (an empty link or button renders nothing)
export function render_block_core_button(_wp: WP, _attributes: BlockAttrs, content: string): string {
	const open = /<(a|button)(?=[\s>])[^>]*>/i.exec(content);
	if (!open) return content;
	const start = open.index + open[0].length;
	const close = content.toLowerCase().indexOf(`</${open[1].toLowerCase()}`, start);
	const inner = content.slice(start, close < 0 ? content.length : close).replace(/<!--[\s\S]*?-->/g, '');
	return inner === '' ? '' : content;
}
register_block_type('core/button', { render_callback: render_block_core_button });
