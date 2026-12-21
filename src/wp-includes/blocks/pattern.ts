// ← wp-includes/blocks/pattern.php
import registered from '../rest-api/registered.json' with { type: 'json' };
import themes from '../themes.json' with { type: 'json' };
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';
import { do_blocks } from '../blocks';
import { parse_blocks, type ParsedBlock } from '../class-wp-block-parser';
import { sanitize_text_field } from '../formatting';

// The block patterns registry: core and remote patterns as WordPress registers them (rest-api/registered.json),
// and the active theme's patterns/*.php (themes.json).
type Pattern = { name: string; content: string; title?: string; description?: string; categories?: string[] };
const REGISTERED = registered as unknown as { theme: string } & Record<string, { body: Pattern[] }>;
const CORE = new Map(REGISTERED['/wp/v2/block-patterns/patterns'].body.filter(p => !p.name.startsWith(`${REGISTERED.theme}/`)).map(p => [p.name, p]));
const THEME_PATTERNS = new Map(Object.entries((themes as unknown as { themes: Record<string, { patterns: Pattern[] }> }).themes)
	.map(([slug, t]) => [slug, new Map(t.patterns.map(p => [p.name, p]))]));
// @ports wp-includes/class-wp-block-patterns-registry.php WP_Block_Patterns_Registry::get_registered 7.2
export function get_registered_pattern(wp: WP, name: string): Pattern | null {
	const p = THEME_PATTERNS.get(wp.theme_json.src.slug)?.get(name) ?? CORE.get(name);
	return p ? { ...p, content: p.content.replaceAll('{{siteurl}}', wp.siteurl) } : null;
}
const get_pattern = (wp: WP, name: string) => get_registered_pattern(wp, name)?.content;

// @ports wp-includes/blocks.php resolve_pattern_blocks 7.2 (pattern blocks replaced by their blocks, the pattern named in the metadata)
export function resolve_pattern_blocks(wp: WP, blocks: ParsedBlock[], seen_refs = new Set<string>()): ParsedBlock[] {
	const out: ParsedBlock[] = [];
	for (const block of blocks) {
		if (block.blockName === 'core/pattern') {
			const slug = block.attrs?.slug;
			if (!slug) { out.push(block); continue; }
			if (seen_refs.has(slug)) continue; // a pattern inside itself: dropped
			const pattern = get_registered_pattern(wp, slug);
			if (!pattern) { out.push(block); continue; }
			let inserted = parse_blocks(pattern.content.trim());
			// One block: it remembers the pattern it came from.
			if (inserted.length === 1) {
				const metadata: Record<string, unknown> = { ...(inserted[0].attrs?.metadata ?? {}), patternName: slug };
				for (const [key, pattern_key] of [['name', 'title'], ['description', 'description'], ['categories', 'categories']] as const) {
					const value = (pattern as Record<string, unknown>)[pattern_key] ?? metadata[key] ?? null;
					if (value && (!Array.isArray(value) || value.length)) metadata[key] = Array.isArray(value) ? value.map(v => sanitize_text_field(String(v))) : sanitize_text_field(String(value));
				}
				inserted = [{ ...inserted[0], attrs: { ...inserted[0].attrs, metadata } }];
			}
			seen_refs.add(slug);
			inserted = resolve_pattern_blocks(wp, inserted, seen_refs);
			seen_refs.delete(slug);
			out.push(...inserted);
		} else if (block.innerBlocks.length) {
			// The parent's inner content gets one placeholder per inserted block.
			const inner = resolve_pattern_blocks(wp, block.innerBlocks, seen_refs);
			let content = block.innerContent;
			if (inner.length !== block.innerBlocks.length) content = expand_placeholders(block, inner, wp, seen_refs);
			out.push({ ...block, innerBlocks: inner, innerContent: content });
		} else out.push(block);
	}
	return out;
}
// The inner content of a block whose pattern children grew into several blocks: each pattern's null becomes as many nulls.
function expand_placeholders(block: ParsedBlock, _inner: ParsedBlock[], wp: WP, seen_refs: Set<string>): (string | null)[] {
	const content: (string | null)[] = [];
	let i = 0;
	for (const chunk of block.innerContent) {
		if (chunk !== null) { content.push(chunk); continue; }
		const child = block.innerBlocks[i++];
		const count = child.blockName === 'core/pattern' ? resolve_pattern_blocks(wp, [child], seen_refs).length : 1;
		for (let n = 0; n < count; n++) content.push(null);
	}
	return content;
}
const seen = new WeakMap<WP, Set<string>>(); // static $seen_refs, per request

// @ports wp-includes/blocks/pattern.php render_block_core_pattern 7.2
export async function render_block_core_pattern(wp: WP, attributes: BlockAttrs): Promise<string> {
	const slug = attributes.slug;
	const refs = seen.get(wp) ?? seen.set(wp, new Set()).get(wp)!;
	const content = typeof slug === 'string' ? get_pattern(wp, slug) : undefined;
	if (!slug || typeof slug !== 'string' || content === undefined || refs.has(slug)) return '';
	refs.add(slug);
	try { return await do_blocks(wp, content); } finally { refs.delete(slug); }
}
register_block_type('core/pattern', { render_callback: render_block_core_pattern });
