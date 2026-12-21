// ← wp-includes/block-supports/block-style-variations.php
// A theme.json style variation used by a block (is-style-logos-only) gets an instance class
// (is-style-logos-only--2) and its own CSS, made from the variation's styles.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { WP } from '../../wp-settings';
import type { ParsedBlock } from '../class-wp-block-parser';
import { wp_add_inline_style, wp_register } from '../class-wp-scripts';
import { _wp_array_get, _wp_array_set, wp_unique_id } from '../functions';
import { WP_HTML_Tag_Processor } from '../html-api/class-wp-html-tag-processor';
import { empty, is_array, WP_Theme_JSON } from '../class-wp-theme-json';
import { merged_data } from '../class-wp-theme-json-resolver';
import { wp_get_global_settings } from '../global-styles-and-settings';

// @ports wp-includes/block-supports/block-style-variations.php wp_get_block_style_variation_name_from_class 7.2
const wp_get_block_style_variation_name_from_class = (s: unknown) =>
	typeof s === 'string' ? [...s.matchAll(/\bis-style-(?!default)(\S+)\b/g)].map(m => m[1]) : null;

// @ports wp-includes/block-supports/block-style-variations.php wp_resolve_block_style_variation_ref_values 7.2
function wp_resolve_block_style_variation_ref_values(data: any, theme_json: any) {
	for (const key of Object.keys(data)) {
		const value = data[key];
		if (!is_array(value)) continue;
		if ('ref' in value) {
			const ref = typeof value.ref === 'string' && value.ref ? _wp_array_get(theme_json, value.ref.split('.')) : null;
			if (ref === null) delete data[key];
			else data[key] = ref;
		} else wp_resolve_block_style_variation_ref_values(value, theme_json);
	}
}

// @ports wp-includes/block-supports/block-style-variations.php wp_render_block_style_variation_support_styles 7.2
export function wp_render_block_style_variation_support_styles(wp: WP, block: ParsedBlock): ParsedBlock {
	const variations = wp_get_block_style_variation_name_from_class(block.attrs?.className);
	if (!variations?.length || !block.blockName) return block;
	const tree = merged_data(wp.theme_json);
	const theme_json = tree.get_raw_data();
	let variation = '';
	let data: any = {};
	for (const v of variations) {
		variation = v;
		data = theme_json.styles?.blocks?.[block.blockName]?.variations?.[v] ?? {};
		if (!empty(data)) break;
	}
	if (empty(data)) return block;
	data = structuredClone(data);
	wp_resolve_block_style_variation_ref_values(data, theme_json);
	const instance = wp_unique_id(wp, `${variation}--`);
	const class_name = `is-style-${instance}`;
	const elements = data.elements ?? {};
	const blocks = data.blocks ?? {};
	delete data.elements; delete data.blocks;
	_wp_array_set(blocks, [block.blockName, 'variations', instance], data);
	const config: any = { version: WP_Theme_JSON.LATEST_SCHEMA, settings: { spacing: { blockGap: true } }, styles: { elements, blocks } };
	if (theme_json.settings?.viewport !== undefined) config.settings.viewport = theme_json.settings.viewport;
	// The instance is a registered style of the block while its CSS is made (WP_Block_Styles_Registry::register).
	const env = tree.env;
	const base = tree.get_blocks_metadata();
	const meta = base[block.blockName];
	const instance_env = {
		blocks: env.blocks,
		block_styles: { ...env.block_styles, [block.blockName]: { ...env.block_styles[block.blockName], [instance]: { name: instance } } },
		blocks_metadata: meta ? { ...base, [block.blockName]: { ...meta, styleVariations: { ...meta.styleVariations, [instance]: WP_Theme_JSON.get_block_style_variation_selector(instance, meta.selector) } } } : base,
	};
	const variation_json = new WP_Theme_JSON(config, 'blocks', instance_env);
	variation_json.global_settings_source = () => wp_get_global_settings(wp);
	const css = variation_json.get_stylesheet(['styles'], ['custom'], { include_block_style_variations: true, skip_root_layout_styles: true, scope: `.${class_name}` });
	if (empty(css)) return block;
	wp_register(wp, 'styles', 'block-style-variation-styles', [false, ['wp-block-library', 'global-styles'], false, 'all', {}]);
	wp_add_inline_style(wp, 'block-style-variation-styles', css);
	return { ...block, attrs: { ...block.attrs, className: `${block.attrs.className} ${class_name}` } };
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
