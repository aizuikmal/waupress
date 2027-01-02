// ← wp-includes/blocks/comments.php (the Comments block; the legacy Post Comments block is not supported)
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { comments_open, get_comments_number } from '../comment-template';
import { get_post } from '../post';

// @ports wp-includes/blocks/comments.php render_block_core_comments 7.2
export async function render_block_core_comments(wp: WP, _attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	if (block.context.postId === undefined) return '';
	const post = await get_post(wp, Number(block.context.postId));
	if (!post || (!comments_open(wp, post) && (await get_comments_number(wp, post)) === 0)) return '';
	return block.render({ dynamic: false });
}
register_block_type('core/comments', { render_callback: render_block_core_comments, skip_inner_blocks: true });
