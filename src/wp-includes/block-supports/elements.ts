// ← wp-includes/block-supports/elements.php
// Link, heading and button colors set on a block: a wp-elements-N class and its rules in block-supports.
import type { WP } from '../../wp-settings';
import type { ParsedBlock } from '../class-wp-block-parser';
import { get_registered } from '../class-wp-block-type-registry';
import { _wp_array_get, wp_unique_prefixed_id } from '../functions';
import { WP_HTML_Tag_Processor } from '../html-api/class-wp-html-tag-processor';
import { wp_style_engine_get_styles } from '../style-engine';
import { wp_should_skip_block_supports_serialization as skip } from './utils';

const H = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];
const color_paths = (el: string) => [[el, 'color', 'text'], [el, 'color', 'background'], [el, 'color', 'gradient']];

// @ports wp-includes/block-supports/elements.php wp_should_add_elements_class_name 7.2
function wp_should_add_elements_class_name(block: ParsedBlock, options: Record<string, boolean>): boolean {
	const elements = block.attrs?.style?.elements;
	if (elements == null) return false;
	const config: [string, (string)[][]][] = [
		['button', color_paths('button')],
		['link', [['link', 'color', 'text'], ['link', ':hover', 'color', 'text']]],
		['heading', [...color_paths('heading'), ...H.flatMap(color_paths)]],
	];
	return config.some(([el, paths]) => !options[el] && paths.some(p => _wp_array_get(elements, p, null) !== null));
}

// @ports wp-includes/block-supports/elements.php wp_render_elements_support_styles 7.2
export function wp_render_elements_support_styles(wp: WP, block: ParsedBlock): ParsedBlock {
	const t = get_registered(block.blockName);
	const styles = block.attrs?.style?.elements;
	if (!t || !styles) return block;
	const skip_link = skip(t, 'color', 'link'), skip_heading = skip(t, 'color', 'heading'), skip_button = skip(t, 'color', 'button');
	if (skip_link && skip_heading && skip_button) return block;
	if (!wp_should_add_elements_class_name(block, { button: skip_button, link: skip_link, heading: skip_heading })) return block;
	const c = wp_unique_prefixed_id(wp, 'wp-elements-');
	block = { ...block, attrs: { ...block.attrs, className: block.attrs.className !== undefined ? `${block.attrs.className} ${c}` : c } };
	const types: [string, { selector: string; hover_selector?: string; skip: boolean; elements?: string[] }][] = [
		['button', { selector: `.${c} .wp-element-button, .${c} .wp-block-button__link`, skip: skip_button }],
		['link', { selector: `.${c} a:where(:not(.wp-element-button))`, hover_selector: `.${c} a:where(:not(.wp-element-button)):hover`, skip: skip_link }],
		['heading', { selector: H.map(h => `.${c} ${h}`).join(', '), skip: skip_heading, elements: H }],
	];
	for (const [type, cfg] of types) {
		if (cfg.skip) continue;
		const obj = styles[type];
		if (obj) {
			wp_style_engine_get_styles(wp, obj, { selector: cfg.selector, context: 'block-supports' });
			if (obj[':hover'] && cfg.hover_selector) wp_style_engine_get_styles(wp, obj[':hover'], { selector: cfg.hover_selector, context: 'block-supports' });
		}
		for (const el of cfg.elements ?? []) if (styles[el]) wp_style_engine_get_styles(wp, styles[el], { selector: `.${c} ${el}`, context: 'block-supports' });
	}
	return block;
}

// @ports wp-includes/block-supports/elements.php wp_render_elements_class_name 7.2
export function wp_render_elements_class_name(content: string, block: ParsedBlock): string {
	const cls = block.attrs?.className;
	if (typeof cls !== 'string' || !cls.includes('wp-elements-')) return content;
	const match = cls.split(/[ \t\f\r\n]+/).find(t => t.startsWith('wp-elements-'));
	if (!match) return content;
	const tags = new WP_HTML_Tag_Processor(content);
	if (tags.next_tag()) tags.add_class(match);
	return tags.get_updated_html();
}
