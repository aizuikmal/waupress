// ← wp-includes/class-wp-block-supports.php
// The wrapper attributes (class, style, id, aria-label) a dynamic block's render callback prints,
// from the block supports' apply() in WordPress's registration order.
import type { WP } from '../wp-settings';
import { esc_attr } from '../html';
import type { BlockAttrs } from './class-wp-block-parser';
import { get_registered, prepare_attributes_for_render, type WP_Block_Type } from './class-wp-block-type-registry';
import { safecss_filter_attr } from './kses';
import { wp_apply_alignment_support } from './block-supports/align';
import { wp_apply_anchor_support } from './block-supports/anchor';
import { wp_apply_aria_label_support } from './block-supports/aria-label';
import { wp_apply_border_support } from './block-supports/border';
import { wp_apply_colors_support } from './block-supports/colors';
import { wp_apply_custom_classname_support } from './block-supports/custom-classname';
import { wp_apply_dimensions_support } from './block-supports/dimensions';
import { wp_apply_generated_classname_support } from './block-supports/generated-classname';
import { wp_apply_shadow_support } from './block-supports/shadow';
import { wp_apply_spacing_support } from './block-supports/spacing';
import { wp_apply_typography_support } from './block-supports/typography';

export type Wrapper = Record<string, string>;
type Apply = (wp: WP, t: WP_Block_Type, a: BlockAttrs) => Wrapper;

// wp-settings.php requires the block supports in this order.
const APPLY: Apply[] = [
	wp_apply_alignment_support, wp_apply_custom_classname_support, wp_apply_generated_classname_support, wp_apply_colors_support,
	wp_apply_typography_support, wp_apply_border_support, wp_apply_spacing_support, wp_apply_dimensions_support, wp_apply_shadow_support,
	wp_apply_aria_label_support, wp_apply_anchor_support,
];

// @ports wp-includes/class-wp-block-supports.php WP_Block_Supports::apply_block_supports 7.2
export function apply_block_supports(wp: WP): Wrapper {
	const block = wp.globals.block_to_render;
	if (!block) return {};
	const t = get_registered(block.blockName);
	if (!t) return {};
	const attrs = block.attrs && typeof block.attrs === 'object' ? prepare_attributes_for_render(t, block.attrs) : {};
	const out: Wrapper = {};
	for (const apply of APPLY) {
		for (const [name, value] of Object.entries(apply(wp, t, attrs))) {
			if (typeof value !== 'string' && typeof value !== 'number') continue;
			out[name] = !(name in out) || out[name] === '' ? String(value) : `${out[name]} ${value}`;
		}
	}
	return out;
}

// @ports wp-includes/class-wp-block-supports.php get_block_wrapper_attributes 7.2
export function get_block_wrapper_attributes(wp: WP, extra: Record<string, unknown> = {}): string {
	const added = apply_block_supports(wp);
	if (!Object.keys(added).length && !Object.keys(extra).length) return '';
	const merge: Record<string, (n: string, e: string) => string> = {
		style: (n, e) => safecss_filter_attr([n.trim().replace(/;+$/, ''), e.trim().replace(/;+$/, '')].filter(Boolean).join(';')),
		class: (n, e) => [...new Set([...e.split(/\s+/), ...n.split(/\s+/)].filter(Boolean))].join(' '),
		id: (n, e) => (e !== '' ? e : n),
		'aria-label': (n, e) => (e !== '' ? e : n),
	};
	const str = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
	const attrs: Record<string, string> = {};
	for (const [name, fn] of Object.entries(merge)) {
		const n = str(added[name]), e = str(extra[name]);
		if (n === '' && e === '') continue;
		attrs[name] = fn(n, e);
	}
	for (const [name, v] of Object.entries(extra)) if (!(name in merge) && (typeof v === 'string' || typeof v === 'number')) attrs[name] = String(v);
	return Object.entries(attrs).map(([k, v]) => `${k}="${esc_attr(v)}"`).join(' ');
}
