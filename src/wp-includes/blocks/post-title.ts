// ← wp-includes/blocks/post-title.php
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

// @ports wp-includes/blocks/post-title.php render_block_core_post_title 7.2
export async function render_block_core_post_title(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	if (block.context.postId === undefined) return '';
	const post = wp.globals.post;
	let title = post ? get_the_title(post, wp) : '';
	if (!title) return '';
	const tag = attributes.level !== undefined ? (attributes.level === 0 ? 'p' : `h${parseInt(attributes.level, 10)}`) : 'h2';
	if (attributes.isLink) {
		const rel = attributes.rel ? `rel="${esc_attr(attributes.rel)}"` : '';
		const target = await get_post(wp, Number(block.context.postId));
		title = `<a href="${esc_url(target ? get_permalink(wp, target) : '')}" target="${esc_attr(attributes.linkTarget ?? '')}" ${rel}>${title}</a>`;
	}
	const classes: string[] = [];
	if (attributes.textAlign !== undefined) classes.push(`has-text-align-${attributes.textAlign}`);
	if (attributes.style?.elements?.link?.color?.text !== undefined) classes.push('has-link-color');
	return `<${tag} ${get_block_wrapper_attributes(wp, { class: classes.join(' ') })}>${title}</${tag}>`;
}
register_block_type('core/post-title', { render_callback: render_block_core_post_title });
