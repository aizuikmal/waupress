// ← wp-includes/blocks/template-part.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { get_block_template } from '../block-template-utils';
import { do_blocks } from '../blocks';
import { wptexturize } from '../formatting';

// @ports wp-includes/block-template-utils.php get_allowed_block_template_part_areas 7.2 (area -> wrapper tag)
const AREA_TAGS: Record<string, string> = { uncategorized: 'div', header: 'header', footer: 'footer', 'navigation-overlay': 'div' };
const seen = new WeakMap<WP, Set<string>>(); // static $seen_ids, per request

// @ports wp-includes/blocks/template-part.php render_block_core_template_part 7.2
export async function render_block_core_template_part(wp: WP, attributes: BlockAttrs): Promise<string> {
	const theme = attributes.theme ?? wp.options.get('stylesheet');
	let content: string | null = null, area = 'uncategorized', id = '';
	if (attributes.slug !== undefined && theme === wp.options.get('stylesheet') && !/(^|\/)\.\.(\/|$)|[\\:]/.test(attributes.slug)) {
		id = `${theme}//${attributes.slug}`;
		const t = await get_block_template(wp, id, 'wp_template_part');
		if (t) { content = t.content; area = t.area ?? 'uncategorized'; }
	}
	if (content === null) return '';
	const ids = seen.get(wp) ?? seen.set(wp, new Set()).get(wp)!;
	if (ids.has(id)) return '';
	if (!(area in AREA_TAGS)) area = 'uncategorized';
	// @ports wp-includes/blocks.php _wp_apply_block_content_filters 7.2 (no shortcodes, embeds or smilies)
	ids.add(id);
	try { content = await do_blocks(wp, content); } finally { ids.delete(id); }
	content = wptexturize(content);
	const tag = typeof attributes.tagName === 'string' && attributes.tagName && /^[a-z0-9_-]+$/i.test(attributes.tagName) ? attributes.tagName : AREA_TAGS[area];
	return `<${tag} ${get_block_wrapper_attributes(wp)}>${content.replaceAll(']]>', ']]&gt;')}</${tag}>`;
}
register_block_type('core/template-part', { render_callback: render_block_core_template_part });
