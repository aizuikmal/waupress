// ← wp-includes/blocks/comment-reply-link.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { get_comment } from '../comment';
import { get_comment_reply_link } from '../comment-template';

// @ports wp-includes/blocks/comment-reply-link.php render_block_core_comment_reply_link 7.2
export async function render_block_core_comment_reply_link(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	if (block.context.commentId === undefined || wp.options.get('thread_comments') !== '1') return '';
	const c = await get_comment(wp, Number(block.context.commentId));
	if (!c) return '';
	let depth = 1;
	for (let parent = c.comment_parent; parent;) { depth++; parent = (await get_comment(wp, parent))?.comment_parent ?? 0; }
	const link = await get_comment_reply_link(wp, { depth, max_depth: Number(wp.options.get('thread_comments_depth') ?? 5) }, c);
	if (!link) return '';
	const classes: string[] = [];
	if (attributes.textAlign !== undefined) classes.push(`has-text-align-${attributes.textAlign}`);
	if (attributes.style?.elements?.link?.color?.text !== undefined) classes.push('has-link-color');
	return `<div ${get_block_wrapper_attributes(wp, { class: classes.join(' ') })}>${link}</div>`;
}
register_block_type('core/comment-reply-link', { render_callback: render_block_core_comment_reply_link });
