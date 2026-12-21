// ← wp-includes/block-template-utils.php
// Block templates and template parts: the theme's files (templates/*.html, parts/*.html, served from
// public/), overridden by wp_template / wp_template_part posts saved for the theme in the Site Editor.
// The theme's file list (in the order WordPress finds them) and template types are in themes.json.
import type { WP } from '../wp-settings';
import type { ParsedBlock } from './class-wp-block-parser';
import type { Post } from './class-wp-query';
import manifest from './themes.json' with { type: 'json' };
import { apply_block_hooks_to_content, get_comment_delimited_block_content, remove_serialized_parent_block } from './blocks';
import { get_post_meta } from './post';
import { wp_get_theme_data_custom_templates, wp_get_theme_data_template_parts, wp_theme_has_theme_json } from './global-styles-and-settings';

export type WP_Block_Template = {
	id: string; theme: string; content: string; slug: string; source: 'theme' | 'custom' | 'plugin'; origin: string | null; type: string;
	title: string; description: string; status: string; wp_id?: number; has_theme_file: boolean; is_custom: boolean;
	author?: number | null; modified: string | null; date: string | null; post_types?: string[]; area?: string; plugin?: string;
};
type TemplateFile = { slug: string; path: string; theme: string; type: string; title?: string; postTypes?: string[]; area?: string };
type Installed = { block_template_files?: Record<string, string[]>; rest?: Record<string, { body: { default_template_types?: { slug: string; title: string; description: string }[] }[] }> };
const THEMES = manifest.themes as unknown as Record<string, Installed>;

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

// @ports wp-includes/block-template-utils.php get_block_theme_folders 7.2
const FOLDERS: Record<string, string> = { wp_template: 'templates', wp_template_part: 'parts' };

// @ports wp-includes/block-template-utils.php get_allowed_block_template_part_areas 7.2
export const get_allowed_block_template_part_areas = () => [
	{ area: 'uncategorized', label: 'General', description: 'General templates often perform a specific role like displaying post content, and are not tied to any particular area.', icon: 'layout', area_tag: 'div' },
	{ area: 'header', label: 'Header', description: 'The Header template defines a page area that typically contains a title, logo, and main navigation.', icon: 'header', area_tag: 'header' },
	{ area: 'footer', label: 'Footer', description: 'The Footer template defines a page area that typically contains site credits, social links, or any other combination of blocks.', icon: 'footer', area_tag: 'footer' },
	{ area: 'navigation-overlay', label: 'Navigation Overlay', description: 'The Navigation Overlay template defines an overlay area that typically contains navigation links and can be toggled open and closed.', icon: 'navigation-overlay', area_tag: 'div' },
];

// @ports wp-includes/block-template-utils.php get_default_block_template_types 7.2 (with the theme's default_template_types filter, as its REST theme shows)
export function get_default_block_template_types(wp: WP): Record<string, { title: string; description: string }> {
	const types = THEMES[wp.options.get('stylesheet') ?? '']?.rest?.['/wp/v2/themes?context=edit&status=active']?.body[0]?.default_template_types ?? [];
	return Object.fromEntries(types.map(t => [t.slug, { title: t.title, description: t.description }]));
}

// @ports wp-includes/block-template-utils.php _filter_block_template_part_area 7.2
export const _filter_block_template_part_area = (type: string) =>
	get_allowed_block_template_part_areas().some(a => a.area === type) ? type : 'uncategorized';

// @ports wp-includes/block-template-utils.php _add_block_template_info 7.2
function _add_block_template_info(wp: WP, item: TemplateFile): TemplateFile {
	if (!wp_theme_has_theme_json(wp)) return item;
	const data = wp_get_theme_data_custom_templates(wp)[item.slug];
	return data ? { ...item, title: data.title, postTypes: data.postTypes } : item;
}
// @ports wp-includes/block-template-utils.php _add_block_template_part_area_info 7.2
function _add_block_template_part_area_info(wp: WP, item: TemplateFile): TemplateFile {
	const data = wp_theme_has_theme_json(wp) ? wp_get_theme_data_template_parts(wp)[item.slug] : undefined;
	return data?.area !== undefined && data.area !== '' ? { ...item, title: data.title, area: _filter_block_template_part_area(data.area) } : { ...item, area: 'uncategorized' };
}

// @ports wp-includes/block-template-utils.php _get_block_template_file 7.2 (the stylesheet: no parent themes)
function _get_block_template_file(wp: WP, type: string, slug: string): TemplateFile | null {
	if (type !== 'wp_template' && type !== 'wp_template_part') return null;
	const theme = wp.options.get('stylesheet') ?? '';
	if (!(THEMES[theme]?.block_template_files?.[type] ?? []).includes(slug)) return null;
	const item = { slug, path: `${FOLDERS[type]}/${slug}.html`, theme, type };
	return type === 'wp_template_part' ? _add_block_template_part_area_info(wp, item) : _add_block_template_info(wp, item);
}

type TemplateQuery = { slug__in?: string[]; slug__not_in?: string[]; area?: string; post_type?: string; wp_id?: number; theme?: string };
// @ports wp-includes/block-template-utils.php _get_block_templates_files 7.2
function _get_block_templates_files(wp: WP, type: string, query: TemplateQuery = {}): TemplateFile[] {
	const defaults = type === 'wp_template' ? get_default_block_template_types(wp) : {};
	const theme = wp.options.get('stylesheet') ?? '';
	const out = new Map<string, TemplateFile>();
	for (const slug of THEMES[theme]?.block_template_files?.[type] ?? []) {
		if (query.slug__in?.length && !query.slug__in.includes(slug)) continue;
		if (query.slug__not_in?.length && query.slug__not_in.includes(slug)) continue;
		if (out.has(slug)) continue;
		const item = { slug, path: `${FOLDERS[type]}/${slug}.html`, theme, type };
		if (type === 'wp_template_part') {
			const candidate = _add_block_template_part_area_info(wp, item);
			if (query.area === undefined || query.area === candidate.area) out.set(slug, candidate);
		} else {
			const candidate = _add_block_template_info(wp, item);
			const is_custom = !(candidate.slug in defaults);
			if (!query.post_type || candidate.postTypes?.includes(query.post_type)) out.set(slug, candidate);
			if (query.post_type && !candidate.postTypes && is_custom) out.set(slug, candidate);
		}
	}
	return [...out.values()];
}

// @ports wp-includes/block-template-utils.php _inject_theme_attribute_in_template_part_block 7.2
export function _inject_theme_attribute_in_template_part_block(wp: WP, blocks: ParsedBlock[]): ParsedBlock[] {
	return blocks.map(b => {
		const inner = b.innerBlocks.length ? _inject_theme_attribute_in_template_part_block(wp, b.innerBlocks) : b.innerBlocks;
		const attrs = b.blockName === 'core/template-part' && b.attrs?.theme === undefined ? { ...b.attrs, theme: wp.options.get('stylesheet') } : b.attrs;
		return attrs === b.attrs && inner === b.innerBlocks ? b : { ...b, attrs, innerBlocks: inner };
	});
}

// The template's content through apply_block_hooks_to_content: a part inside its core/template-part wrapper.
function hooked_content(wp: WP, type: string, content: string, attributes: Record<string, unknown> = {}): string {
	if (type !== 'wp_template_part') return apply_block_hooks_to_content(wp, content);
	return remove_serialized_parent_block(apply_block_hooks_to_content(wp, get_comment_delimited_block_content('core/template-part', attributes, content)));
}

// @ports wp-includes/block-template-utils.php _build_block_template_result_from_file 7.2 (no registered plugin templates)
async function _build_block_template_result_from_file(wp: WP, file: TemplateFile, type: string): Promise<WP_Block_Template> {
	const defaults = get_default_block_template_types(wp);
	const theme = wp.options.get('stylesheet') ?? '';
	const t: WP_Block_Template = {
		id: `${theme}//${file.slug}`, theme, content: (await theme_file(wp, file.path)) ?? '', slug: file.slug, source: 'theme', origin: null, type,
		title: file.title ? file.title : file.slug, description: '', status: 'publish', has_theme_file: true, is_custom: true, modified: null, date: null,
	};
	if (type === 'wp_template' && defaults[file.slug]) {
		t.description = defaults[file.slug].description;
		t.title = defaults[file.slug].title;
		t.is_custom = false;
	}
	if (type === 'wp_template' && file.postTypes) t.post_types = file.postTypes;
	if (type === 'wp_template_part' && file.area !== undefined) t.area = file.area;
	t.content = hooked_content(wp, type, t.content);
	return t;
}

const ucfirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const SINGULAR: Record<string, string> = { post: 'Post', page: 'Page', attachment: 'Media', wp_block: 'Pattern', wp_navigation: 'Navigation Menu', category: 'Category', post_tag: 'Tag', post_format: 'Format' };

// @ports wp-includes/block-template-utils.php _wp_build_title_and_description_for_single_post_type_block_template 7.2
async function title_for_single(wp: WP, post_type: string, slug: string, t: WP_Block_Template): Promise<boolean> {
	const singular = SINGULAR[post_type] ?? ucfirst(post_type);
	const found = await wp.db.prepare("SELECT post_title FROM wp_posts WHERE post_type = ? AND post_status = 'publish' AND post_name = ? ORDER BY post_date DESC LIMIT 1").bind(post_type, slug).first<{ post_title: string }>();
	if (!found) { t.title = `Not found: ${singular} (${slug})`; return false; }
	t.title = `${singular}: ${found.post_title}`;
	t.description = `Template for ${found.post_title}`;
	const same = await wp.db.prepare("SELECT COUNT(*) n FROM (SELECT ID FROM wp_posts WHERE post_type = ? AND post_status = 'publish' AND post_title = ? LIMIT 2)").bind(post_type, found.post_title).first<{ n: number }>();
	if ((same?.n ?? 0) > 1) t.title = `${t.title} (${slug})`;
	return true;
}
// @ports wp-includes/block-template-utils.php _wp_build_title_and_description_for_taxonomy_block_template 7.2
async function title_for_taxonomy(wp: WP, taxonomy: string, slug: string, t: WP_Block_Template): Promise<boolean> {
	const singular = SINGULAR[taxonomy] ?? ucfirst(taxonomy);
	const found = await wp.db.prepare('SELECT t.name FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = ? AND t.slug = ? LIMIT 1').bind(taxonomy, slug).first<{ name: string }>();
	if (!found) { t.title = `Not found: ${singular} (${slug})`; return false; }
	t.title = `${singular}: ${found.name}`;
	t.description = `Template for ${found.name}`;
	const same = await wp.db.prepare('SELECT COUNT(*) n FROM (SELECT t.term_id FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = ? AND t.name = ? LIMIT 2)').bind(taxonomy, found.name).first<{ n: number }>();
	if ((same?.n ?? 0) > 1) t.title = `${t.title} (${slug})`;
	return true;
}

// @ports wp-includes/block-template-utils.php _build_block_template_object_from_post_object 7.2
function _build_block_template_object_from_post_object(wp: WP, post: Post, terms: { wp_theme?: string; wp_template_part_area?: string }, meta: { origin?: unknown; is_wp_suggestion?: unknown }): WP_Block_Template | null {
	if (!terms.wp_theme) return null;
	const theme = terms.wp_theme;
	const defaults = get_default_block_template_types(wp);
	const file = _get_block_template_file(wp, post.post_type, post.post_name);
	const has_theme_file = (wp.options.get('stylesheet') ?? '') === theme && file !== null;
	const t: WP_Block_Template = {
		wp_id: post.ID, id: `${theme}//${post.post_name}`, theme, content: post.post_content, slug: post.post_name, source: 'custom',
		origin: meta.origin ? String(meta.origin) : null, type: post.post_type, description: post.post_excerpt, title: post.post_title, status: post.post_status,
		has_theme_file, is_custom: !meta.is_wp_suggestion, author: Number(post.post_author), modified: post.post_modified, date: post.post_date,
	};
	if (post.post_type === 'wp_template' && has_theme_file && file?.postTypes) t.post_types = file.postTypes;
	if (post.post_type === 'wp_template' && defaults[t.slug]) t.is_custom = false;
	if (post.post_type === 'wp_template_part' && terms.wp_template_part_area !== undefined) t.area = terms.wp_template_part_area;
	return t;
}

const term_name = async (wp: WP, id: number, taxonomy: string) =>
	(await wp.db.prepare('SELECT t.name FROM wp_term_relationships r JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id JOIN wp_terms t ON t.term_id = tt.term_id WHERE r.object_id = ? AND tt.taxonomy = ? ORDER BY t.name LIMIT 1')
		.bind(id, taxonomy).first<{ name: string }>())?.name;

// @ports wp-includes/block-template-utils.php _build_block_template_result_from_post 7.2 (no revisions passed in; no registered plugin templates)
export async function _build_block_template_result_from_post(wp: WP, post: Post): Promise<WP_Block_Template | null> {
	const terms: { wp_theme?: string; wp_template_part_area?: string } = { wp_theme: await term_name(wp, post.ID, 'wp_theme') };
	if (!terms.wp_theme) return null;
	if (post.post_type === 'wp_template_part') {
		const area = await term_name(wp, post.ID, 'wp_template_part_area');
		if (area !== undefined) terms.wp_template_part_area = area;
	}
	const meta = { origin: await get_post_meta(wp, post.ID, 'origin'), is_wp_suggestion: await get_post_meta(wp, post.ID, 'is_wp_suggestion') };
	const t = _build_block_template_object_from_post_object(wp, post, terms, meta);
	if (!t) return null;
	// A custom template for one post, page, term or author is named after it.
	if (post.post_type === 'wp_template' && !t.description && (!t.title || t.title === t.slug)) {
		const m = t.slug.match(/(author|page|single|tag|category|taxonomy)-(.+)/);
		if (m) {
			const [, type, rest] = m;
			if (type === 'author') {
				const user = await wp.db.prepare('SELECT display_name FROM wp_users WHERE user_nicename = ? LIMIT 1').bind(rest).first<{ display_name: string }>();
				if (!user) t.title = `Deleted author: ${rest}`;
				else {
					t.title = `Author: ${user.display_name}`;
					t.description = `Template for ${user.display_name}`;
					const same = await wp.db.prepare('SELECT COUNT(*) n FROM wp_users WHERE display_name = ?').bind(user.display_name).first<{ n: number }>();
					if ((same?.n ?? 0) > 1) t.title = `${t.title} (${rest})`;
				}
			} else if (type === 'page') await title_for_single(wp, 'page', rest, t);
			else if (type === 'single') {
				for (const pt of ['post', 'page', 'attachment', 'revision', 'nav_menu_item', 'custom_css', 'customize_changeset', 'oembed_cache', 'user_request', 'wp_block', 'wp_template', 'wp_template_part', 'wp_global_styles', 'wp_navigation', 'wp_font_family', 'wp_font_face']) {
					if (rest.startsWith(`${pt}-`) && await title_for_single(wp, pt, rest.slice(pt.length + 1), t)) break;
				}
			} else if (type === 'tag') await title_for_taxonomy(wp, 'post_tag', rest, t);
			else if (type === 'category') await title_for_taxonomy(wp, 'category', rest, t);
			else {
				for (const tax of ['category', 'post_tag', 'nav_menu', 'link_category', 'post_format', 'wp_theme', 'wp_template_part_area', 'wp_pattern_category']) {
					if (rest.startsWith(`${tax}-`) && await title_for_taxonomy(wp, tax, rest.slice(tax.length + 1), t)) break;
				}
			}
		}
	}
	const ignored = t.type === 'wp_template_part' ? await get_post_meta(wp, post.ID, '_wp_ignored_hooked_blocks') : '';
	t.content = hooked_content(wp, t.type, t.content, ignored ? { metadata: { ignoredHookedBlocks: JSON.parse(String(ignored)) } } : {});
	return t;
}

// The theme's template posts (WP_Query: wp_theme term, newest first).
async function template_posts(wp: WP, type: string, where: { theme: string; statuses: string[]; slugs?: string[]; area?: string; id?: number; limit?: number }): Promise<Post[]> {
	const binds: unknown[] = [type, ...where.statuses, where.theme];
	let sql = `SELECT DISTINCT p.* FROM wp_posts p JOIN wp_term_relationships r ON r.object_id = p.ID JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id JOIN wp_terms t ON t.term_id = tt.term_id
		WHERE p.post_type = ? AND p.post_status IN (${where.statuses.map(() => '?').join(',')}) AND tt.taxonomy = 'wp_theme' AND t.name = ?`;
	if (where.area !== undefined) {
		sql += ` AND p.ID IN (SELECT r2.object_id FROM wp_term_relationships r2 JOIN wp_term_taxonomy tt2 ON tt2.term_taxonomy_id = r2.term_taxonomy_id JOIN wp_terms t2 ON t2.term_id = tt2.term_id WHERE tt2.taxonomy = 'wp_template_part_area' AND t2.name = ?)`;
		binds.push(where.area);
	}
	if (where.slugs?.length) { sql += ` AND p.post_name IN (${where.slugs.map(() => '?').join(',')})`; binds.push(...where.slugs); }
	if (where.id !== undefined) { sql += ' AND p.ID = ?'; binds.push(where.id); }
	sql += ' ORDER BY p.post_date DESC, p.ID DESC';
	if (where.limit) sql += ` LIMIT ${where.limit}`;
	return (await wp.db.prepare(sql).bind(...binds).all<Post>()).results;
}

// @ports wp-includes/block-template-utils.php get_block_templates 7.2 (no registered plugin templates)
export async function get_block_templates(wp: WP, query: TemplateQuery = {}, type: 'wp_template' | 'wp_template_part' = 'wp_template'): Promise<WP_Block_Template[]> {
	const post_type = query.post_type ?? '';
	const theme = wp.options.get('stylesheet') ?? '';
	const posts = await template_posts(wp, type, {
		theme, statuses: query.wp_id !== undefined ? ['auto-draft', 'draft', 'publish'] : ['publish'],
		area: type === 'wp_template_part' ? query.area : undefined, slugs: query.slug__in, id: query.wp_id,
		limit: query.slug__in?.length ? new Set(query.slug__in).size : undefined,
	});
	const result: WP_Block_Template[] = [];
	for (const post of posts) {
		const t = await _build_block_template_result_from_post(wp, post);
		if (!t) continue;
		if (post_type && !t.is_custom) continue;
		if (post_type && t.post_types && !t.post_types.includes(post_type)) continue;
		result.push(t);
	}
	if (query.wp_id === undefined) {
		const files_query = { ...query, slug__not_in: result.map(t => t.slug) };
		delete files_query.post_type;
		const defaults = get_default_block_template_types(wp);
		for (const file of _get_block_templates_files(wp, type, files_query)) {
			if (query.post_type === undefined || file.postTypes?.includes(query.post_type)) result.push(await _build_block_template_result_from_file(wp, file, type));
			else if (!file.postTypes) {
				const candidate = await _build_block_template_result_from_file(wp, file, type);
				if (!(candidate.slug in defaults)) result.push(candidate);
			}
		}
	}
	return result;
}

// @ports wp-includes/block-template-utils.php get_block_template 7.2
export async function get_block_template(wp: WP, id: string, type: 'wp_template' | 'wp_template_part' = 'wp_template'): Promise<WP_Block_Template | null> {
	const at = id.indexOf('//');
	if (at < 0) return null;
	const theme = id.slice(0, at), slug = id.slice(at + 2);
	const [post] = await template_posts(wp, type, { theme, statuses: ['auto-draft', 'draft', 'publish', 'trash'], slugs: [slug], limit: 1 });
	if (post) {
		const t = await _build_block_template_result_from_post(wp, post);
		if (t) return t;
	}
	return get_block_file_template(wp, id, type);
}

// @ports wp-includes/block-template-utils.php get_block_file_template 7.2 (no registered plugin templates)
export async function get_block_file_template(wp: WP, id: string, type: 'wp_template' | 'wp_template_part' = 'wp_template'): Promise<WP_Block_Template | null> {
	const at = id.indexOf('//');
	if (at < 0) return null;
	const theme = id.slice(0, at), slug = id.slice(at + 2);
	if ((wp.options.get('stylesheet') ?? '') !== theme) return null;
	const file = _get_block_template_file(wp, type, slug);
	return file ? _build_block_template_result_from_file(wp, file, type) : null;
}

// @ports wp-includes/block-template-utils.php get_template_hierarchy 7.2
export function get_template_hierarchy(slug: string, is_custom = false, template_prefix = ''): string[] {
	if (slug === 'index') return ['index'];
	if (is_custom) return ['page', 'singular', 'index'];
	if (slug === 'front-page') return ['front-page', 'home', 'index'];
	const out = [slug];
	if (template_prefix) {
		const [type] = template_prefix.split('-');
		if (![slug, type].includes(template_prefix)) out.push(template_prefix);
		if (slug !== type) out.push(type);
	} else if (/^(author|category|archive|tag|page)-.+$/.test(slug)) out.push(slug.match(/^(author|category|archive|tag|page)-/)![1]);
	else {
		const m = slug.match(/^(taxonomy|single)-(.+)$/);
		if (m) {
			const [, type, rest] = m;
			const items = type === 'single'
				? ['post', 'page', 'attachment', 'revision', 'nav_menu_item', 'custom_css', 'customize_changeset', 'oembed_cache', 'user_request', 'wp_block', 'wp_template', 'wp_template_part', 'wp_global_styles', 'wp_navigation', 'wp_font_family', 'wp_font_face']
				: ['category', 'post_tag', 'nav_menu', 'link_category', 'post_format', 'wp_theme', 'wp_template_part_area', 'wp_pattern_category'];
			for (const item of items) {
				if (!rest.startsWith(item)) continue;
				if (rest === item) { out.push(type); break; }
				if (rest.length > item.length + 1) { out.push(`${type}-${item}`, type); break; }
			}
		}
	}
	if (['author', 'taxonomy', 'category', 'tag'].some(p => slug.startsWith(p)) || slug === 'date') out.push('archive');
	if (slug === 'attachment') out.push('single');
	if (slug.startsWith('single') || slug.startsWith('page') || slug === 'attachment') out.push('singular');
	out.push('index');
	return out;
}
