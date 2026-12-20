// ← wp-includes/blocks/post-excerpt.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { esc_url } from '../formatting';
import { get_permalink } from '../link-template';
import { get_post } from '../post';
import { get_the_excerpt, wp_trim_words } from '../post-template';

// @ports wp-includes/blocks/post-excerpt.php render_block_core_post_excerpt 7.2
export async function render_block_core_post_excerpt(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	if (block.context.postId === undefined) return '';
	const post = await get_post(wp, Number(block.context.postId));
	if (!post) return '';
	const more_text = attributes.moreText ? `<a class="wp-block-post-excerpt__more-link" href="${esc_url(get_permalink(wp, post))}">${attributes.moreText}</a>` : '';
	// block_core_post_excerpt_excerpt_length: 101 words, then the block's own length.
	let excerpt = await get_the_excerpt(wp, post, 101, more_text ? '' : ' [&hellip;]');
	if (attributes.excerptLength !== undefined) excerpt = wp_trim_words(excerpt, attributes.excerptLength);
	const classes: string[] = [];
	if (attributes.textAlign !== undefined) classes.push(`has-text-align-${attributes.textAlign}`);
	if (attributes.style?.elements?.link?.color?.text !== undefined) classes.push('has-link-color');
	let content = `<p class="wp-block-post-excerpt__excerpt">${excerpt}`;
	const new_line = attributes.showMoreOnNewLine === undefined || attributes.showMoreOnNewLine;
	if (new_line && more_text) content += `</p><p class="wp-block-post-excerpt__more-text">${more_text}</p>`;
	else if (!more_text) content += '</p>';
	else content += (excerpt === '' ? '' : ' ') + more_text + '</p>';
	return `<div ${get_block_wrapper_attributes(wp, { class: classes.join(' ') })}>${content}</div>`;
}
register_block_type('core/post-excerpt', { render_callback: render_block_core_post_excerpt });
