// ← wp-includes/block-supports/align.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { block_has_support, type WP_Block_Type } from '../class-wp-block-type-registry';
import type { Wrapper } from '../class-wp-block-supports';

// @ports wp-includes/block-supports/align.php wp_apply_alignment_support 7.2
export const wp_apply_alignment_support = (_wp: WP, t: WP_Block_Type, a: BlockAttrs): Wrapper =>
	block_has_support(t, 'align') && 'align' in a ? { class: `align${a.align}` } : {};

