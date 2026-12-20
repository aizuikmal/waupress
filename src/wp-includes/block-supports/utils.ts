// ← wp-includes/block-supports/utils.php
import type { WP_Block_Type } from '../class-wp-block-type-registry';
import { _wp_array_get } from '../functions';

// @ports wp-includes/block-supports/utils.php wp_should_skip_block_supports_serialization 7.2
export function wp_should_skip_block_supports_serialization(t: WP_Block_Type | null, feature_set: string, feature?: string): boolean {
	if (!t || !feature_set) return false;
	const skip = _wp_array_get(t.supports, [feature_set, '__experimentalSkipSerialization'], false);
	if (Array.isArray(skip)) return skip.includes(feature);
	return !!skip;
}
