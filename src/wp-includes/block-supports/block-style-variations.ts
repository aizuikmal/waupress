// ← wp-includes/block-supports/block-style-variations.php
// A theme.json style variation used by a block (is-style-logos-only) gets an instance class
// (is-style-logos-only--2) and its CSS, dumped per variation in front-end.json.
import front from '../front-end.json';
import type { WP } from '../../wp-settings';
import type { ParsedBlock } from '../class-wp-block-parser';
import { wp_add_inline_style, wp_register } from '../class-wp-scripts';
import { wp_unique_id } from '../functions';
import { WP_HTML_Tag_Processor } from '../html-api/class-wp-html-tag-processor';

const CSS = (front as unknown as { variation_css: Record<string, string> }).variation_css;

// @ports wp-includes/block-supports/block-style-variations.php wp_get_block_style_variation_name_from_class 7.2
const wp_get_block_style_variation_name_from_class = (s: unknown) =>
	typeof s === 'string' ? [...s.matchAll(/\bis-style-(?!default)(\S+)\b/g)].map(m => m[1]) : null;

// @ports wp-includes/block-supports/block-style-variations.php wp_render_block_style_variation_support_styles 7.2
export function wp_render_block_style_variation_support_styles(wp: WP, block: ParsedBlock): ParsedBlock {
	const variations = wp_get_block_style_variation_name_from_class(block.attrs?.className);
	if (!variations?.length) return block;
	let variation = '';
	for (const v of variations) if (CSS[`${block.blockName}/${v}`] !== undefined) { variation = v; break; }
	if (!variation) return block;
	const instance = wp_unique_id(wp, `${variation}--`);
	const css = CSS[`${block.blockName}/${variation}`].replaceAll(`${variation}--{{n}}`, instance);
	if (!css) return block;
	wp_register(wp, 'styles', 'block-style-variation-styles', [false, ['wp-block-library', 'global-styles'], false, 'all', {}]);
	wp_add_inline_style(wp, 'block-style-variation-styles', css);
	return { ...block, attrs: { ...block.attrs, className: `${block.attrs.className} is-style-${instance}` } };
}

// @ports wp-includes/block-supports/block-style-variations.php wp_render_block_style_variation_class_name 7.2
export function wp_render_block_style_variation_class_name(content: string, block: ParsedBlock): string {
	const cls = block.attrs?.className;
	if (!content || !cls || typeof cls !== 'string') return content;
	const m = cls.match(/\bis-style-(\S+?--\d+)\b/);
	if (!m) return content;
	const tags = new WP_HTML_Tag_Processor(content);
	if (tags.next_tag()) tags.add_class(m[0]);
	return tags.get_updated_html();
}
