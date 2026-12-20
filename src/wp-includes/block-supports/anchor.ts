// ← wp-includes/block-supports/anchor.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { block_has_support, type WP_Block_Type } from '../class-wp-block-type-registry';
import type { Wrapper } from '../class-wp-block-supports';

// @ports wp-includes/block-supports/anchor.php wp_apply_anchor_support 7.2
export function wp_apply_anchor_support(_wp: WP, t: WP_Block_Type, a: BlockAttrs): Wrapper {
	if (!Object.keys(a).length || !block_has_support(t, ['anchor'])) return {};
	return typeof a.anchor === 'string' && a.anchor ? { id: a.anchor } : {};
}

