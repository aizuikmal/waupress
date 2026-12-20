// ← wp-includes/blocks/comment-date.php
import type { WP } from '../../wp-settings';
import { esc_attr, esc_html } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { get_comment } from '../comment';
import { get_comment_date, get_comment_link } from '../comment-template';
import { esc_url } from '../formatting';
import { human_time_diff, local_to_timestamp } from '../functions';

// @ports wp-includes/blocks/comment-date.php render_block_core_comment_date 7.2
export async function render_block_core_comment_date(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	if (block.context.commentId === undefined) return '';
	const c = await get_comment(wp, Number(block.context.commentId));
	if (!c) return '';
	const classes = attributes.style?.elements?.link?.color?.text !== undefined ? 'has-link-color' : '';
	const wrapper = get_block_wrapper_attributes(wp, { class: classes });
	let date = attributes.format === 'human-diff' ? `${human_time_diff(local_to_timestamp(wp, c.comment_date))} ago` : get_comment_date(wp, attributes.format ?? '', c);
	date = attributes.isLink ? `<a href="${esc_url(await get_comment_link(wp, c))}">${esc_html(date)}</a>` : esc_html(date);
	return `<div ${wrapper}><time datetime="${esc_attr(get_comment_date(wp, 'c', c))}">${date}</time></div>`;
}
register_block_type('core/comment-date', { render_callback: render_block_core_comment_date });
