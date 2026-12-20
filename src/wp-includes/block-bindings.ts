// ← wp-includes/block-bindings.php, class-wp-block.php (process_block_bindings, replace_html)
// An attribute bound to a source (metadata.bindings) takes the source's value, and the block's saved
// HTML is updated to show it. Sources register here (the active theme registers its own).
import type { WP } from '../wp-settings';
import type { WP_Block } from './class-wp-block';
import { WP_HTML_Tag_Processor } from './html-api/class-wp-html-tag-processor';
import { wp_kses_post } from './kses';

type Source = { label: string; uses_context: string[]; get_value: (wp: WP, args: Record<string, unknown>, block: WP_Block, attribute: string) => Promise<string | null> | string | null };
const SOURCES = new Map<string, Source>();

// @ports wp-includes/block-bindings.php register_block_bindings_source 7.2
export const register_block_bindings_source = (name: string, source: Source) => { SOURCES.set(name, source); };

// @ports wp-includes/block-bindings.php get_block_bindings_supported_attributes 7.2
const SUPPORTED: Record<string, string[]> = {
	'core/paragraph': ['content'], 'core/heading': ['content'], 'core/list-item': ['content'], 'core/image': ['id', 'url', 'title', 'alt', 'caption'],
	'core/button': ['url', 'text', 'linkTarget', 'rel'], 'core/post-date': ['datetime'], 'core/navigation-link': ['url'], 'core/navigation-submenu': ['url'], 'core/icon': ['icon'],
};

// @ports wp-includes/class-wp-block.php WP_Block::process_block_bindings 7.2 (no pattern overrides)
export async function process_block_bindings(wp: WP, block: WP_Block): Promise<Record<string, string>> {
	const supported = SUPPORTED[block.name ?? ''] ?? [];
	const bindings = block.parsed_block.attrs?.metadata?.bindings;
	const computed: Record<string, string> = {};
	if (!supported.length || !bindings || typeof bindings !== 'object') return computed;
	for (const [attribute, binding] of Object.entries(bindings as Record<string, { source?: unknown; args?: Record<string, unknown> }>)) {
		if (!supported.includes(attribute) || typeof binding?.source !== 'string') continue;
		const source = SOURCES.get(binding.source);
		if (!source) continue;
		for (const name of source.uses_context) if (name in block.available_context) block.context[name] = block.available_context[name];
		const value = await source.get_value(wp, binding.args && typeof binding.args === 'object' ? binding.args : {}, block, attribute);
		if (value !== null) computed[attribute] = value;
	}
	return computed;
}

// @ports wp-includes/class-wp-block.php WP_Block::replace_html 7.2 (rich-text: the content of the first element matching the selector)
export function replace_html(block: WP_Block, content: string, attribute: string, value: string, offsets: number[] = []): string {
	const schema = block.block_type?.attributes[attribute];
	if (!schema?.source) return content;
	if (schema.source === 'html' || schema.source === 'rich-text') {
		for (const selector of (schema.selector ?? '').split(',')) {
			const tag = selector.trim().toLowerCase();
			const open = new RegExp(`<${tag}(?=[\\s/>])[^>]*>`, 'i').exec(content);
			if (!open) continue;
			const start = open.index + open[0].length;
			let end = start, depth = 1;
			const re = new RegExp(`<(/?)${tag}(?=[\\s/>])[^>]*>`, 'gi');
			re.lastIndex = start;
			for (let m = re.exec(content); m; m = re.exec(content)) { depth += m[1] ? -1 : 1; if (!depth) { end = m.index; break; } }
			if (depth) return content;
			for (const o of offsets) if (o >= start && o < end) { end = o; break; }
			return content.slice(0, start) + wp_kses_post(value) + content.slice(end);
		}
		return content;
	}
	if (schema.source === 'attribute' && schema.selector && schema.attribute) {
		const p = new WP_HTML_Tag_Processor(content);
		if (!p.next_tag(schema.selector)) return content;
		p.set_attribute(schema.attribute, value);
		return p.get_updated_html();
	}
	return content;
}
