// ← wp-includes/block-supports/dimensions.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { block_has_support, type WP_Block_Type } from '../class-wp-block-type-registry';
import type { Wrapper } from '../class-wp-block-supports';
import { WP_HTML_Tag_Processor } from '../html-api/class-wp-html-tag-processor';
import { wp_style_engine_get_styles } from '../style-engine';
import { wp_should_skip_block_supports_serialization as skip } from './utils';

// @ports wp-includes/block-supports/dimensions.php wp_apply_dimensions_support 7.2
export function wp_apply_dimensions_support(wp: WP, t: WP_Block_Type, a: BlockAttrs): Wrapper {
	if (skip(t, 'dimensions')) return {};
	const style = a.style;
	if (!style) return {};
	const d: Record<string, unknown> = {};
	for (const f of ['minHeight', 'minWidth', 'height', 'width']) {
		d[f] = block_has_support(t, ['dimensions', f]) && !skip(t, 'dimensions', f) ? style.dimensions?.[f] ?? null : null;
	}
	const out = wp_style_engine_get_styles(wp, { dimensions: d });
	return out.css ? { style: out.css } : {};
}

// @ports wp-includes/block-supports/dimensions.php wp_is_explicit_aspect_ratio_value 7.2
const explicit_ratio = (v: unknown) => (typeof v === 'string' || typeof v === 'number') && !['', 'auto'].includes(String(v).trim().toLowerCase());

// @ports wp-includes/block-supports/dimensions.php wp_render_dimensions_support 7.2
export function wp_render_dimensions_support(wp: WP, content: string, block: { attrs: BlockAttrs }, t: WP_Block_Type | null): string {
	if (!block_has_support(t, ['dimensions', 'aspectRatio']) || skip(t, 'dimensions', 'aspectRatio')) return content;
	const a = block.attrs ?? {};
	const d: Record<string, unknown> = { aspectRatio: a.style?.dimensions?.aspectRatio ?? null };
	if (explicit_ratio(d.aspectRatio)) { d.minHeight = 'unset'; d.height = 'unset'; }
	else if (a.style?.dimensions?.minHeight != null || a.minHeight != null) d.aspectRatio = 'unset';
	const out = wp_style_engine_get_styles(wp, { dimensions: d });
	if (!out.css) return content;
	const tags = new WP_HTML_Tag_Processor(content);
	if (tags.next_tag()) {
		const existing = tags.get_attribute('style');
		let style = '';
		if (typeof existing === 'string' && existing) style = existing.endsWith(';') ? existing : existing + ';';
		tags.set_attribute('style', style + out.css);
		for (const c of out.classnames?.split(' ') ?? []) {
			if (c.includes('aspect-ratio') && !explicit_ratio(a.style?.dimensions?.aspectRatio)) continue;
			tags.add_class(c);
		}
	}
	return tags.get_updated_html();
}
