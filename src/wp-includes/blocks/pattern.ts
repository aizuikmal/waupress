// ← wp-includes/blocks/pattern.php
import registered from '../rest-api/registered.json' with { type: 'json' };
import themes from '../themes.json' with { type: 'json' };
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';
import { do_blocks } from '../blocks';

// The block patterns registry: core and remote patterns as WordPress registers them (rest-api/registered.json),
// and the active theme's patterns/*.php (themes.json).
const REGISTERED = registered as unknown as { theme: string } & Record<string, { body: { name: string; content: string }[] }>;
const CORE = new Map(REGISTERED['/wp/v2/block-patterns/patterns'].body.filter(p => !p.name.startsWith(`${REGISTERED.theme}/`)).map(p => [p.name, p.content]));
const THEME_PATTERNS = new Map(Object.entries((themes as unknown as { themes: Record<string, { patterns: { name: string; content: string }[] }> }).themes)
	.map(([slug, t]) => [slug, new Map(t.patterns.map(p => [p.name, p.content]))]));
const get_pattern = (wp: WP, name: string) => (THEME_PATTERNS.get(wp.theme_json.src.slug)?.get(name) ?? CORE.get(name))?.replaceAll('{{siteurl}}', wp.siteurl);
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
