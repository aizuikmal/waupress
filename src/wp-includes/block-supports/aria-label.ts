// ← wp-includes/block-supports/aria-label.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { block_has_support, type WP_Block_Type } from '../class-wp-block-type-registry';
import type { Wrapper } from '../class-wp-block-supports';
import { wp_should_skip_block_supports_serialization } from './utils';

// @ports wp-includes/block-supports/aria-label.php wp_apply_aria_label_support 7.2
export function wp_apply_aria_label_support(_wp: WP, t: WP_Block_Type, a: BlockAttrs): Wrapper {
	if (!Object.keys(a).length || !block_has_support(t, ['ariaLabel']) || wp_should_skip_block_supports_serialization(t, 'ariaLabel')) return {};
	return 'ariaLabel' in a ? { 'aria-label': a.ariaLabel } : {};
}

