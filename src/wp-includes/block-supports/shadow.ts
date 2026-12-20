// ← wp-includes/block-supports/shadow.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { block_has_support, type WP_Block_Type } from '../class-wp-block-type-registry';
import type { Wrapper } from '../class-wp-block-supports';
import { wp_style_engine_get_styles } from '../style-engine';
import { wp_should_skip_block_supports_serialization } from './utils';

// @ports wp-includes/block-supports/shadow.php wp_apply_shadow_support 7.2
export function wp_apply_shadow_support(wp: WP, t: WP_Block_Type, a: BlockAttrs): Wrapper {
	if (!block_has_support(t, 'shadow') || wp_should_skip_block_supports_serialization(t, 'shadow')) return {};
	const styles = wp_style_engine_get_styles(wp, { shadow: a.style?.shadow ?? null });
	return styles.css ? { style: styles.css } : {};
}
