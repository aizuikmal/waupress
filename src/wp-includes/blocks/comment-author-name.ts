// ← wp-includes/blocks/comment-author-name.php
import type { WP } from '../../wp-settings';
import { esc_attr } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { get_comment } from '../comment';
import { get_comment_author, get_comment_author_url, wp_get_current_commenter } from '../comment-template';

// @ports wp-includes/blocks/comment-author-name.php render_block_core_comment_author_name 7.2
export async function render_block_core_comment_author_name(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	if (block.context.commentId === undefined) return '';
	const c = await get_comment(wp, Number(block.context.commentId));
	const pending_links = !!wp_get_current_commenter(wp).comment_author;
	if (!c) return '';
	const classes: string[] = [];
	if (attributes.textAlign !== undefined) classes.push(`has-text-align-${attributes.textAlign}`);
	if (attributes.style?.elements?.link?.color?.text !== undefined) classes.push('has-link-color');
	const wrapper = get_block_wrapper_attributes(wp, { class: classes.join(' ') });
	let author = await get_comment_author(wp, c);
	const link = get_comment_author_url(c);
	if (link && attributes.isLink && attributes.linkTarget) author = `<a rel="external nofollow ugc" href="${link}" target="${esc_attr(attributes.linkTarget)}" >${author}</a>`;
	if (c.comment_approved === '0' && !pending_links) author = author.replace(/<[^>]*>/g, '');
	return `<div ${wrapper}>${author}</div>`;
}
register_block_type('core/comment-author-name', { render_callback: render_block_core_comment_author_name });
