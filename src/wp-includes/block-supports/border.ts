// ← wp-includes/block-supports/border.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { block_has_support, type WP_Block_Type } from '../class-wp-block-type-registry';
import type { Wrapper } from '../class-wp-block-supports';
import { wp_style_engine_get_styles } from '../style-engine';
import { wp_should_skip_block_supports_serialization as skip } from './utils';

// @ports wp-includes/block-supports/border.php wp_has_border_feature_support 7.2
function wp_has_border_feature_support(t: WP_Block_Type, feature: string): boolean {
	if (t.supports.__experimentalBorder === true) return true;
	return block_has_support(t, ['__experimentalBorder', feature]);
}

// @ports wp-includes/block-supports/border.php wp_apply_border_support 7.2
export function wp_apply_border_support(wp: WP, t: WP_Block_Type, a: BlockAttrs): Wrapper {
	if (skip(t, 'border')) return {};
	const b = a.style?.border;
	const styles: Record<string, unknown> = {};
	const has_color = wp_has_border_feature_support(t, 'color'), has_width = wp_has_border_feature_support(t, 'width');
	const num = (v: unknown) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v))) ? `${v}px` : v);
	if (wp_has_border_feature_support(t, 'radius') && b?.radius != null && !skip(t, '__experimentalBorder', 'radius')) styles.radius = num(b.radius);
	if (wp_has_border_feature_support(t, 'style') && b?.style != null && !skip(t, '__experimentalBorder', 'style')) styles.style = b.style;
	if (has_width && b?.width != null && !skip(t, '__experimentalBorder', 'width')) styles.width = num(b.width);
	if (has_color && !skip(t, '__experimentalBorder', 'color')) styles.color = 'borderColor' in a ? `var:preset|color|${a.borderColor}` : b?.color ?? null;
	if (has_color || has_width) {
		for (const side of ['top', 'right', 'bottom', 'left']) {
			const v = b?.[side];
			styles[side] = {
				width: v?.width != null && !skip(t, '__experimentalBorder', 'width') ? v.width : null,
				color: v?.color != null && !skip(t, '__experimentalBorder', 'color') ? v.color : null,
				style: v?.style != null && !skip(t, '__experimentalBorder', 'style') ? v.style : null,
			};
		}
	}
	const out = wp_style_engine_get_styles(wp, { border: styles });
	const attrs: Wrapper = {};
	if (out.classnames) attrs.class = out.classnames;
	if (out.css) attrs.style = out.css;
	return attrs;
}

