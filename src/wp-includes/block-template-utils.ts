// ← wp-includes/block-template-utils.php
// Block templates and template parts: the theme's files (templates/*.html, parts/*.html, served from
// public/), overridden by wp_template / wp_template_part posts saved for the theme in the Site Editor.
import type { WP } from '../wp-settings';
import type { ParsedBlock } from './class-wp-block-parser';

export type WP_Block_Template = { id: string; theme: string; slug: string; content: string; source: 'theme' | 'custom'; type: string; title: string; area?: string; wp_id?: number };
type ThemeJson = { templateParts?: { name: string; title?: string; area?: string }[]; customTemplates?: { name: string; title: string; postTypes?: string[] }[] };

const files = new Map<string, string | null>();
// A theme file as WordPress reads it from the theme folder (cached: theme files do not change at runtime).
export async function theme_file(wp: WP, path: string): Promise<string | null> {
	const key = `${wp.options.get('stylesheet')}/${path}`;
	if (!files.has(key)) {
		const res = await wp.env.ASSETS.fetch(new Request(`${wp.siteurl}/wp-content/themes/${key}`));
		files.set(key, res.ok ? await res.text() : null);
	}
	return files.get(key)!;
}

// @ports wp-includes/class-wp-theme-json-resolver.php WP_Theme_JSON_Resolver::get_theme_data 7.2 (the theme's own theme.json, raw)
export const get_theme_json = async (wp: WP): Promise<ThemeJson> => JSON.parse((await theme_file(wp, 'theme.json')) ?? '{}');

// @ports wp-includes/block-template-utils.php _inject_theme_attribute_in_template_part_block 7.2
export function _inject_theme_attribute_in_template_part_block(wp: WP, blocks: ParsedBlock[]): ParsedBlock[] {
	return blocks.map(b => {
		const inner = b.innerBlocks.length ? _inject_theme_attribute_in_template_part_block(wp, b.innerBlocks) : b.innerBlocks;
		const attrs = b.blockName === 'core/template-part' && b.attrs?.theme === undefined ? { ...b.attrs, theme: wp.options.get('stylesheet') } : b.attrs;
		return attrs === b.attrs && inner === b.innerBlocks ? b : { ...b, attrs, innerBlocks: inner };
	});
}

// @ports wp-includes/block-template-utils.php get_block_templates 7.2 (slug__in, the active theme)
export async function get_block_templates(wp: WP, slugs: string[], type: 'wp_template' | 'wp_template_part' = 'wp_template'): Promise<WP_Block_Template[]> {
	const theme = wp.options.get('stylesheet') ?? '';
	const out: WP_Block_Template[] = [];
	if (!slugs.length) return out;
	const { results } = await wp.db.prepare(`SELECT p.ID, p.post_name, p.post_title, p.post_content FROM wp_posts p
		JOIN wp_term_relationships tr ON tr.object_id = p.ID JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = tr.term_taxonomy_id AND tt.taxonomy = 'wp_theme'
		JOIN wp_terms t ON t.term_id = tt.term_id AND t.slug = ? WHERE p.post_type = ? AND p.post_status = 'publish' AND p.post_name IN (${slugs.map(() => '?').join(',')})`)
		.bind(theme, type, ...slugs).all<{ ID: number; post_name: string; post_title: string; post_content: string }>();
	for (const r of results) out.push({ id: `${theme}//${r.post_name}`, theme, slug: r.post_name, content: r.post_content, source: 'custom', type, title: r.post_title, wp_id: r.ID });
	const dir = type === 'wp_template' ? 'templates' : 'parts';
	for (const slug of slugs) {
		if (out.some(t => t.slug === slug)) continue;
		const content = await theme_file(wp, `${dir}/${slug}.html`);
		if (content !== null) out.push({ id: `${theme}//${slug}`, theme, slug, content, source: 'theme', type, title: slug });
	}
	return out;
}

// @ports wp-includes/block-template-utils.php get_block_template 7.2
export async function get_block_template(wp: WP, id: string, type: 'wp_template' | 'wp_template_part'): Promise<WP_Block_Template | null> {
	const [theme, slug] = id.split('//');
	if (!slug || theme !== wp.options.get('stylesheet')) return null;
	const [t] = await get_block_templates(wp, [slug], type);
	if (t && type === 'wp_template_part') t.area = (await get_theme_json(wp)).templateParts?.find(p => p.name === slug)?.area ?? 'uncategorized';
	return t ?? null;
}
