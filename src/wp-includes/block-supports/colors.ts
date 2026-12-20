// ← wp-includes/block-supports/colors.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { block_has_support, type WP_Block_Type } from '../class-wp-block-type-registry';
import { wp_style_engine_get_styles } from '../style-engine';
import type { Wrapper } from '../class-wp-block-supports';
import { wp_should_skip_block_supports_serialization } from './utils';

// @ports wp-includes/block-supports/colors.php wp_apply_colors_support 7.2
export function wp_apply_colors_support(wp: WP, t: WP_Block_Type, a: BlockAttrs): Wrapper {
	const support = t.supports.color ?? false;
	if (support && typeof support === 'object' && wp_should_skip_block_supports_serialization(t, 'color')) return {};
	const is_obj = support && typeof support === 'object';
	const has_text = support === true || (is_obj && (support.text ?? true));
	const has_background = support === true || (is_obj && (support.background ?? true));
	const has_gradients = is_obj && !!support.gradients;
	const styles: Record<string, unknown> = {};
	if (has_text && !wp_should_skip_block_supports_serialization(t, 'color', 'text')) {
		styles.text = 'textColor' in a ? `var:preset|color|${a.textColor}` : a.style?.color?.text ?? null;
	}
	if (has_background && !wp_should_skip_block_supports_serialization(t, 'color', 'background')) {
		styles.background = 'backgroundColor' in a ? `var:preset|color|${a.backgroundColor}` : a.style?.color?.background ?? null;
	}
	const bg_gradient = block_has_support(t, ['background', 'gradient']) && !!a.style?.background?.gradient;
	if (has_gradients && !wp_should_skip_block_supports_serialization(t, 'color', 'gradients') && !bg_gradient) {
		styles.gradient = 'gradient' in a ? `var:preset|gradient|${a.gradient}` : a.style?.color?.gradient ?? null;
	}
	const out = wp_style_engine_get_styles(wp, { color: styles }, { convert_vars_to_classnames: true });
	const clips_to_text = a.style?.background?.backgroundClip === 'text' && block_has_support(t, ['background', 'backgroundClip'])
		&& !wp_should_skip_block_supports_serialization(t, 'background', 'backgroundClip');
	if (clips_to_text && out.classnames && !styles.gradient) out.classnames = out.classnames.split(' ').filter(c => c !== 'has-background').join(' ');
	const attrs: Wrapper = {};
	if (out.classnames) attrs.class = out.classnames;
	if (out.css) attrs.style = out.css;
	return attrs;
}
