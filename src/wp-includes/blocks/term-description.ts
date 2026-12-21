// ← wp-includes/blocks/term-description.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { get_queried_object } from '../class-wp-query';
import { get_term, term_description_display, type Term } from '../taxonomy';

// @ports wp-includes/blocks/term-description.php render_block_core_term_description 7.2
// get_term_field( 'description' ) and term_description(): the display filters (term_description_display).
export async function render_block_core_term_description(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	let description = '';
	const q = wp.globals.wp_query;
	if (block.context.termId !== undefined && block.context.taxonomy !== undefined) {
		const term = await get_term(wp, Number(block.context.termId), String(block.context.taxonomy));
		if (term) description = term_description_display(term.description);
	} else if (q && (q.is_category || q.is_tag || q.is_tax)) {
		const term = await get_queried_object(wp, q) as (Term & { description?: string }) | null;
		if (term) description = term_description_display(term.description ?? '');
	}
	if (!description) return '';
	const classes: string[] = [];
	if (attributes.textAlign !== undefined) classes.push(`has-text-align-${attributes.textAlign}`);
	if (attributes.style?.elements?.link?.color?.text !== undefined) classes.push('has-link-color');
	return `<div ${get_block_wrapper_attributes(wp, { class: classes.join(' ') })}>${description}</div>`;
}
register_block_type('core/term-description', { render_callback: render_block_core_term_description });
