// ← wp-includes/block-supports/generated-classname.php
import type { WP } from '../../wp-settings';
import { block_has_support, type WP_Block_Type } from '../class-wp-block-type-registry';
import type { Wrapper } from '../class-wp-block-supports';

// @ports wp-includes/block-supports/generated-classname.php wp_get_block_default_classname 7.2
export const wp_get_block_default_classname = (name: string) => 'wp-block-' + name.replace(/\//g, '-').replace(/^core-/, '');

// @ports wp-includes/block-supports/generated-classname.php wp_apply_generated_classname_support 7.2
export const wp_apply_generated_classname_support = (_wp: WP, t: WP_Block_Type): Wrapper =>
	block_has_support(t, 'className', true) ? { class: wp_get_block_default_classname(t.name) } : {};

