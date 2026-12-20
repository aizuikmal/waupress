// ← wp-includes/block-supports/spacing.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { block_has_support, type WP_Block_Type } from '../class-wp-block-type-registry';
import type { Wrapper } from '../class-wp-block-supports';
import { wp_style_engine_get_styles } from '../style-engine';
import { wp_should_skip_block_supports_serialization as skip } from './utils';

// @ports wp-includes/block-supports/spacing.php wp_apply_spacing_support 7.2
export function wp_apply_spacing_support(wp: WP, t: WP_Block_Type, a: BlockAttrs): Wrapper {
	if (skip(t, 'spacing')) return {};
	const style = a.style;
	if (!style) return {};
	const s = { padding: null as unknown, margin: null as unknown };
	if (block_has_support(t, ['spacing', 'padding']) && !skip(t, 'spacing', 'padding')) s.padding = style.spacing?.padding ?? null;
	if (block_has_support(t, ['spacing', 'margin']) && !skip(t, 'spacing', 'margin')) s.margin = style.spacing?.margin ?? null;
	const out = wp_style_engine_get_styles(wp, { spacing: s });
	return out.css ? { style: out.css } : {};
}
