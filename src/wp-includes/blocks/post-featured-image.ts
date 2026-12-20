// ← wp-includes/blocks/post-featured-image.php (posts without a featured image; images come with Feature 6)
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';

// @ports wp-includes/blocks/post-featured-image.php render_block_core_post_featured_image 7.2 (no thumbnail: nothing)
export async function render_block_core_post_featured_image(wp: WP, _attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	if (block.context.postId === undefined) return '';
	const thumb = await wp.db.prepare("SELECT meta_value FROM wp_postmeta WHERE post_id = ? AND meta_key = '_thumbnail_id'").bind(Number(block.context.postId)).first();
	if (!thumb) return '';
	return '';
}
register_block_type('core/post-featured-image', { render_callback: render_block_core_post_featured_image });
