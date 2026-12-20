// ← wp-includes/block-supports/typography.php
import front from '../front-end.json';
import type { WP } from '../../wp-settings';
import { esc_attr } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block_Type } from '../class-wp-block-type-registry';
import type { Wrapper } from '../class-wp-block-supports';
import { _wp_to_kebab_case } from '../functions';
import { wp_style_engine_get_styles } from '../style-engine';
import { wp_enqueue_script_module } from '../class-wp-scripts';
import { WP_HTML_Tag_Processor } from '../html-api/class-wp-html-tag-processor';
import { wp_should_skip_block_supports_serialization as skip } from './utils';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const SETTINGS = (front as any).global_settings as { typography?: { fluid?: any }; layout?: { wideSize?: string } };
// PHP's round(x, 3).
const round3 = (x: number) => Math.round(x * 1000 + Number.EPSILON * Math.sign(x)) / 1000;

// @ports wp-includes/block-supports/typography.php wp_apply_typography_support 7.2
export function wp_apply_typography_support(wp: WP, t: WP_Block_Type, a: BlockAttrs): Wrapper {
	const sup = t.supports.typography;
	if (!sup || skip(t, 'typography')) return {};
	const ty = a.style?.typography ?? {};
	const s: Record<string, unknown> = {};
	if (sup.fontSize && !skip(t, 'typography', 'fontSize')) {
		s.fontSize = 'fontSize' in a ? `var:preset|font-size|${a.fontSize}` : wp_get_typography_font_size_value({ size: ty.fontSize ?? null });
	}
	if (sup.__experimentalFontFamily && !skip(t, 'typography', 'fontFamily')) {
		s.fontFamily = 'fontFamily' in a ? `var:preset|font-family|${a.fontFamily}` : ty.fontFamily != null ? wp_typography_get_preset_inline_style_value(ty.fontFamily, 'font-family') : null;
	}
	if (sup.__experimentalFontStyle && !skip(t, 'typography', 'fontStyle') && ty.fontStyle != null) s.fontStyle = wp_typography_get_preset_inline_style_value(ty.fontStyle, 'font-style');
	if (sup.__experimentalFontWeight && !skip(t, 'typography', 'fontWeight') && ty.fontWeight != null) s.fontWeight = wp_typography_get_preset_inline_style_value(ty.fontWeight, 'font-weight');
	if (sup.lineHeight && !skip(t, 'typography', 'lineHeight')) s.lineHeight = ty.lineHeight ?? null;
	if (sup.textAlign && !skip(t, 'typography', 'textAlign')) s.textAlign = ty.textAlign ?? null;
	if (sup.textColumns && !skip(t, 'typography', 'textColumns') && ty.textColumns != null) s.textColumns = ty.textColumns;
	if (sup.__experimentalTextDecoration && !skip(t, 'typography', 'textDecoration') && ty.textDecoration != null) s.textDecoration = wp_typography_get_preset_inline_style_value(ty.textDecoration, 'text-decoration');
	if (sup.__experimentalTextTransform && !skip(t, 'typography', 'textTransform') && ty.textTransform != null) s.textTransform = wp_typography_get_preset_inline_style_value(ty.textTransform, 'text-transform');
	if (sup.__experimentalLetterSpacing && !skip(t, 'typography', 'letterSpacing') && ty.letterSpacing != null) s.letterSpacing = wp_typography_get_preset_inline_style_value(ty.letterSpacing, 'letter-spacing');
	if (sup.__experimentalWritingMode && !skip(t, 'typography', 'writingMode') && ty.writingMode != null) s.writingMode = ty.writingMode;
	if (sup.textIndent && !skip(t, 'typography', 'textIndent') && ty.textIndent != null) s.textIndent = ty.textIndent;
	if (sup.textShadow && !skip(t, 'typography', 'textShadow')) s.textShadow = 'textShadow' in a ? `var:preset|text-shadow|${a.textShadow}` : ty.textShadow ?? null;

	const out = wp_style_engine_get_styles(wp, { typography: s }, { convert_vars_to_classnames: true });
	const classnames: string[] = [];
	if (out.classnames) classnames.push(out.classnames);
	if (sup.textAlign && !skip(t, 'typography', 'textAlign') && ty.textAlign != null) classnames.push('has-text-align-' + ty.textAlign);
	const attrs: Wrapper = {};
	if (classnames.length) attrs.class = classnames.join(' ');
	if (out.css) attrs.style = out.css;
	return attrs;
}

// @ports wp-includes/block-supports/typography.php wp_typography_get_preset_inline_style_value 7.2
export function wp_typography_get_preset_inline_style_value(value: string, property: string): string {
	if (!value || !value.includes(`var:preset|${property}|`)) return value;
	return `var(--wp--preset--${property}--${_wp_to_kebab_case(value.slice(value.lastIndexOf('|') + 1))});`;
}

// @ports wp-includes/block-supports/typography.php wp_render_typography_support 7.2
export function wp_render_typography_support(wp: WP, content: string, block: { attrs: BlockAttrs }): string {
	if (block.attrs?.fitText) {
		wp_enqueue_script_module(wp, '@wordpress/block-editor/utils/fit-text-frontend');
		if (content) {
			const p = new WP_HTML_Tag_Processor(content);
			if (p.next_tag()) {
				p.add_class('has-fit-text');
				if (!p.get_attribute('data-wp-interactive')) p.set_attribute('data-wp-interactive', true);
				p.set_attribute('data-wp-context---core-fit-text', 'core/fit-text::{"fontSize":""}');
				p.set_attribute('data-wp-init---core-fit-text', 'core/fit-text::callbacks.init');
				p.set_attribute('data-wp-style--font-size', 'core/fit-text::context.fontSize');
				content = p.get_updated_html();
			}
		}
		return content;
	}
	const custom = block.attrs?.style?.typography?.fontSize;
	if (custom == null) return content;
	const fluid = wp_get_typography_font_size_value({ size: custom });
	if (fluid && fluid !== custom) {
		const esc = String(custom).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
		return content.replace(new RegExp(`font-size\\s*:\\s*${esc}\\s*;?`), 'font-size:' + esc_attr(fluid) + ';');
	}
	return content;
}

// @ports wp-includes/block-supports/typography.php wp_get_typography_value_and_unit 7.2
export function wp_get_typography_value_and_unit(raw: unknown, options: { coerce_to?: string; root_size_value?: number } = {}): { value: number; unit: string } | null {
	if (typeof raw !== 'string' && typeof raw !== 'number') return null;
	if (raw === '' || raw === 0 || raw === '0') return null;
	let s = String(raw);
	if (s.trim() !== '' && !isNaN(Number(s))) s += 'px';
	const m = s.match(/^(\d*\.?\d+)([a-zA-Z]+|%)$/);
	if (!m) return null;
	let value = parseFloat(m[1]), unit = m[2];
	const coerce = options.coerce_to ?? '', root = options.root_size_value ?? 16;
	if (!['rem', 'px', 'em'].includes(unit)) return null;
	if (coerce === 'px' && (unit === 'em' || unit === 'rem')) { value *= root; unit = coerce; }
	if (unit === 'px' && (coerce === 'em' || coerce === 'rem')) { value /= root; unit = coerce; }
	if ((coerce === 'em' || coerce === 'rem') && (unit === 'em' || unit === 'rem')) unit = coerce;
	return { value: round3(value), unit };
}

// @ports wp-includes/block-supports/typography.php wp_get_computed_fluid_typography_value 7.2
export function wp_get_computed_fluid_typography_value(args: { minimum_viewport_width: string; maximum_viewport_width: string; minimum_font_size: string; maximum_font_size: string; scale_factor: number }): string | null {
	const min_size = wp_get_typography_value_and_unit(args.minimum_font_size);
	const unit = min_size?.unit ?? 'rem';
	const max_size = wp_get_typography_value_and_unit(args.maximum_font_size, { coerce_to: unit });
	if (!max_size || !min_size) return null;
	const min_rem = wp_get_typography_value_and_unit(args.minimum_font_size, { coerce_to: 'rem' })!;
	const max_vw = wp_get_typography_value_and_unit(args.maximum_viewport_width, { coerce_to: unit });
	const min_vw = wp_get_typography_value_and_unit(args.minimum_viewport_width, { coerce_to: unit });
	if (!min_vw || !max_vw) return null;
	const denominator = max_vw.value - min_vw.value;
	if (!denominator) return null;
	const offset = round3(min_vw.value / 100) + unit;
	const linear = 100 * ((max_size.value - min_size.value) / denominator);
	let scaled = round3(linear * args.scale_factor);
	if (!scaled) scaled = 1;
	return `clamp(${args.minimum_font_size}, ${min_rem.value}${min_rem.unit} + ((1vw - ${offset}) * ${scaled}), ${args.maximum_font_size})`;
}

// @ports wp-includes/block-supports/typography.php wp_get_typography_font_size_value 7.2
export function wp_get_typography_font_size_value(preset: { size: unknown; fluid?: false | { min?: string; max?: string } }): string | null {
	if (preset.size == null) return null;
	const fluid_preset = preset.fluid;
	if (fluid_preset === false || preset.size === '' || preset.size === 0 || preset.size === '0') return preset.size as string;
	const ty = SETTINGS.typography ?? {};
	if (!ty.fluid && !fluid_preset) return preset.size as string;
	const fluid = typeof ty.fluid === 'object' ? ty.fluid : {};
	const wide = SETTINGS.layout?.wideSize;
	const min_vw = fluid.minViewportWidth ?? '320px';
	let max_vw = wide && wp_get_typography_value_and_unit(wide) ? wide : '1600px';
	if (fluid.maxViewportWidth) max_vw = fluid.maxViewportWidth;
	const has_min = fluid.minFontSize && wp_get_typography_value_and_unit(fluid.minFontSize);
	let min_raw = (fluid_preset && fluid_preset.min) || null;
	let max_raw = (fluid_preset && fluid_preset.max) || null;
	const preferred = wp_get_typography_value_and_unit(preset.size);
	if (!preferred?.unit) return preset.size as string;
	const limit = wp_get_typography_value_and_unit(has_min ? fluid.minFontSize : '14px', { coerce_to: preferred.unit });
	if (limit && !min_raw && !max_raw && preferred.value <= limit.value) return preset.size as string;
	if (!max_raw) max_raw = preferred.value + preferred.unit;
	if (!min_raw) {
		const px = preferred.unit === 'px' ? preferred.value : preferred.value * 16;
		const factor = Math.min(Math.max(1 - 0.075 * Math.log2(px), 0.25), 0.75);
		const calculated = round3(preferred.value * factor);
		min_raw = limit && calculated <= limit.value ? limit.value + limit.unit : calculated + preferred.unit;
	}
	return wp_get_computed_fluid_typography_value({ minimum_viewport_width: min_vw, maximum_viewport_width: max_vw, minimum_font_size: min_raw, maximum_font_size: max_raw, scale_factor: 1 }) || (preset.size as string);
}
