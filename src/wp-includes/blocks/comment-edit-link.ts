// ← wp-includes/blocks/comment-edit-link.php
import type { WP } from '../../wp-settings';
import { esc_attr } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { current_user_can } from '../capabilities';
import { get_edit_comment_link } from '../comment-template';
import { esc_url } from '../formatting';

// @ports wp-includes/blocks/comment-edit-link.php render_block_core_comment_edit_link 7.2 (moderators may edit any comment)
export async function render_block_core_comment_edit_link(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	if (block.context.commentId === undefined || !(await current_user_can(wp, 'moderate_comments'))) return '';
	const atts = attributes.linkTarget ? `target="${esc_attr(attributes.linkTarget)}"` : '';
	const classes: string[] = [];
	if (attributes.textAlign !== undefined) classes.push(`has-text-align-${attributes.textAlign}`);
	if (attributes.style?.elements?.link?.color?.text !== undefined) classes.push('has-link-color');
	return `<div ${get_block_wrapper_attributes(wp, { class: classes.join(' ') })}><a href="${esc_url(get_edit_comment_link(wp, Number(block.context.commentId)))}" ${atts}>Edit</a></div>`;
}
register_block_type('core/comment-edit-link', { render_callback: render_block_core_comment_edit_link });
