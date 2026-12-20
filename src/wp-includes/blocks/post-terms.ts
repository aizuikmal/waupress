// ← wp-includes/blocks/post-terms.php
import type { WP } from '../../wp-settings';
import { esc_html } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { wp_kses_post } from '../kses';
import { get_the_term_list } from '../taxonomy';

// @ports wp-includes/blocks/post-terms.php render_block_core_post_terms 7.2
export async function render_block_core_post_terms(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	if (block.context.postId === undefined || attributes.term === undefined) return '';
	if (!['category', 'post_tag', 'post_format'].includes(attributes.term)) return '';
	const classes = [`taxonomy-${attributes.term}`];
	if (attributes.textAlign !== undefined) classes.push(`has-text-align-${attributes.textAlign}`);
	if (attributes.style?.elements?.link?.color?.text !== undefined) classes.push('has-link-color');
	const separator = attributes.separator ? attributes.separator : ' ';
	let prefix = `<div ${get_block_wrapper_attributes(wp, { class: classes.join(' ') })}>`;
	if (attributes.prefix) prefix += `<span class="wp-block-post-terms__prefix">${attributes.prefix}</span>`;
	let suffix = '</div>';
	if (attributes.suffix) suffix = `<span class="wp-block-post-terms__suffix">${attributes.suffix}</span>` + suffix;
	return get_the_term_list(wp, Number(block.context.postId), attributes.term, wp_kses_post(prefix), `<span class="wp-block-post-terms__separator">${esc_html(separator)}</span>`, wp_kses_post(suffix));
}
register_block_type('core/post-terms', { render_callback: render_block_core_post_terms });
