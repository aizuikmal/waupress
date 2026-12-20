// ← wp-includes/blocks/pattern.php
import registered from '../rest-api/registered.json';
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';
import { do_blocks } from '../blocks';

// The block patterns registry: core, theme and remote patterns as WordPress registers them (rest-api/registered.json).
const PATTERNS = new Map((registered as unknown as Record<string, { body: { name: string; content: string }[] }>)['/wp/v2/block-patterns/patterns'].body.map(p => [p.name, p.content]));
const seen = new WeakMap<WP, Set<string>>(); // static $seen_refs, per request

// @ports wp-includes/blocks/pattern.php render_block_core_pattern 7.2
export async function render_block_core_pattern(wp: WP, attributes: BlockAttrs): Promise<string> {
	const slug = attributes.slug;
	const refs = seen.get(wp) ?? seen.set(wp, new Set()).get(wp)!;
	if (!slug || typeof slug !== 'string' || !PATTERNS.has(slug) || refs.has(slug)) return '';
	refs.add(slug);
	try { return await do_blocks(wp, PATTERNS.get(slug)!); } finally { refs.delete(slug); }
}
register_block_type('core/pattern', { render_callback: render_block_core_pattern });
