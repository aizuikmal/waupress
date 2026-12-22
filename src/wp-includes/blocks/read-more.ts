// ← wp-includes/blocks/read-more.php
import type { WP } from '../../wp-settings';
import { esc_attr } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { esc_url } from '../formatting';
import { get_permalink } from '../link-template';
import { get_post } from '../post';
import { get_the_title } from '../post-template';

// @ports wp-includes/blocks/read-more.php render_block_core_read_more 7.2
export async function render_block_core_read_more(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	if (block.context.postId === undefined) return '';
	const id = Number(block.context.postId);
	const post = await get_post(wp, id);
	let title = post ? get_the_title(post, wp) : '';
	if (title === '') title = `untitled post ${id}`;
	const justify = attributes.justifyContent ? `is-justified-${attributes.justifyContent}` : '';
	const more = attributes.content ? attributes.content : 'Read more';
	return `<a ${get_block_wrapper_attributes(wp, { class: justify })} href="${esc_url(post ? get_permalink(wp, post) : '')}" target="${esc_attr(attributes.linkTarget ?? '')}">${more}<span class="screen-reader-text">: ${title}</span></a>`;
}
register_block_type('core/read-more', { render_callback: render_block_core_read_more });
