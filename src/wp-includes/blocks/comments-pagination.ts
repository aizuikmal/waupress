// ← wp-includes/blocks/comments-pagination.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { post_password_required } from '../post-template';

// @ports wp-includes/blocks/comments-pagination.php render_block_core_comments_pagination 7.2
export function render_block_core_comments_pagination(wp: WP, attributes: BlockAttrs, content: string): string {
	if (!content.trim()) return '';
	if (wp.globals.post && post_password_required(wp, wp.globals.post)) return '';
	const classes = attributes.style?.elements?.link?.color?.text !== undefined ? 'has-link-color' : '';
	return `<nav ${get_block_wrapper_attributes(wp, { 'aria-label': 'Comments pagination', class: classes })}>${content}</nav>`;
}
register_block_type('core/comments-pagination', { render_callback: render_block_core_comments_pagination });
