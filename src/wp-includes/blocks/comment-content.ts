// ← wp-includes/blocks/comment-content.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { get_comment } from '../comment';
import { get_comment_text, wp_get_current_commenter } from '../comment-template';

// @ports wp-includes/blocks/comment-content.php render_block_core_comment_content 7.2
export async function render_block_core_comment_content(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	if (block.context.commentId === undefined) return '';
	const c = await get_comment(wp, Number(block.context.commentId));
	const commenter = wp_get_current_commenter(wp);
	if (!c || !c.comment_content) return '';
	let text = get_comment_text(c);
	let note = '';
	if (c.comment_approved === '0') {
		note = `<p><em class="comment-awaiting-moderation">${commenter.comment_author_email ? 'Your comment is awaiting moderation.' : 'Your comment is awaiting moderation. This is a preview; your comment will be visible after it has been approved.'}</em></p>`;
		if (!commenter.comment_author) text = text.replace(/<[^>]*>/g, '');
	}
	const classes: string[] = [];
	if (attributes.textAlign !== undefined) classes.push(`has-text-align-${attributes.textAlign}`);
	if (attributes.style?.elements?.link?.color?.text !== undefined) classes.push('has-link-color');
	return `<div ${get_block_wrapper_attributes(wp, { class: classes.join(' ') })}>${note}${text}</div>`;
}
register_block_type('core/comment-content', { render_callback: render_block_core_comment_content });
