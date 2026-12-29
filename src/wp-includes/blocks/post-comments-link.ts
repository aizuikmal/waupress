// ← wp-includes/blocks/post-comments-link.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { comments_open, get_comments_link, get_comments_number } from '../comment-template';
import { esc_url } from '../formatting';
import { get_post } from '../post';
import { get_the_title } from '../post-template';

// @ports wp-includes/blocks/post-comments-link.php render_block_core_post_comments_link 7.2
export async function render_block_core_post_comments_link(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	const post = block.context.postId !== undefined ? await get_post(wp, Number(block.context.postId)) : null;
	if (!post || !comments_open(wp, post)) return '';
	const classes: string[] = [];
	if (attributes.textAlign !== undefined) classes.push(`has-text-align-${attributes.textAlign}`);
	if (attributes.style?.elements?.link?.color?.text !== undefined) classes.push('has-link-color');
	const wrapper = get_block_wrapper_attributes(wp, { class: classes.join(' ') });
	const n = await get_comments_number(wp, post), title = get_the_title(post, wp);
	const html = n === 0 ? `No comments<span class="screen-reader-text"> on ${title}</span>` : `${n.toLocaleString('en-US')} comment${n === 1 ? '' : 's'}<span class="screen-reader-text"> on ${title}</span>`;
	return `<div ${wrapper}><a href=${esc_url(await get_comments_link(wp, post))}>${html}</a></div>`;
}
register_block_type('core/post-comments-link', { render_callback: render_block_core_post_comments_link });
