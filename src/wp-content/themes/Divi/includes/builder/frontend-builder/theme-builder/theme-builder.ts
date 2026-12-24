// ← wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php: the Theme Builder's posts. One
// `et_theme_builder` post (the live one, published; the draft, an auto-draft) lists its templates in `_et_template` meta; each
// `et_template` post keeps its settings in meta (`_et_default`, `_et_enabled`, the three layouts' ids and switches, the
// `_et_use_on` / `_et_exclude_from` conditions); a layout is an `et_header_layout` / `et_body_layout` / `et_footer_layout`
// post built with the builder. The post types are registered by Divi on init (not here: nothing in WauPress lists them);
// what WordPress makes of them on insert (comment status, guid) is worked out where they are inserted.
// No hooks in this module: the admin page (admin.ts) and the ajax actions (api.ts) use it.
import type { WP } from '../../../../../../../wp-settings';
import { home_url } from '../../../../../../../wp-settings';
import { maybe_unserialize, type PhpValue } from '../../../../../../../php';
import { get_queried_object, type Post } from '../../../../../../../wp-includes/class-wp-query';
import { can_post, current_user_can } from '../../../../../../../wp-includes/capabilities';
import { sanitize_text_field } from '../../../../../../../wp-includes/formatting';
import { current_time_mysql, wp_json_encode } from '../../../../../../../wp-includes/functions';
import { get_option } from '../../../../../../../wp-includes/option';
import { apply_filters } from '../../../../../../../wp-includes/plugin';
import { add_post_meta, delete_post_meta, get_post, get_post_meta, register_post_type, update_post_meta, wp_insert_post, wp_trash_post, wp_unique_post_slug, wp_update_post, type PostInsert } from '../../../../../../../wp-includes/post';
import { THEME } from '../../../../theme';
import { get_the_title } from '../../../../../../../wp-includes/post-template';
import { tb_dump } from './dump';

export const ET_THEME_BUILDER_THEME_BUILDER_POST_TYPE = 'et_theme_builder';
export const ET_THEME_BUILDER_TEMPLATE_POST_TYPE = 'et_template';
export const ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE = 'et_header_layout';
export const ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE = 'et_body_layout';
export const ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE = 'et_footer_layout';
const ET_THEME_BUILDER_SETTING_SEPARATOR = ':';

// ---- PHP's ways, as the Theme Builder's code relies on them ----

export type Assoc = Record<string, PhpValue>;
const is_assoc = (v: PhpValue | undefined): v is Assoc | PhpValue[] => !!v && typeof v === 'object';
// A posted array (`templates[0][use_on][]`): its values, in order.
export const php_values = (v: PhpValue | undefined): PhpValue[] => (Array.isArray(v) ? v : is_assoc(v) ? Object.values(v) : []);
// @ports wp-content/themes/Divi/core/components/data/Utils.php ET_Core_Data_Utils::array_get 4.27.6 (a dotted path)
export function array_get(array: PhpValue | undefined, path: string, fallback: PhpValue): PhpValue {
	let node: PhpValue | undefined = array;
	for (const key of path.split('.')) {
		if (!is_assoc(node)) return fallback;
		node = (node as Assoc)[key];
		if (node === undefined) return fallback;
	}
	return node ?? fallback; // isset(): a null is not set
}
// (int): a number's integer part, a string's leading integer, true 1.
export function intval(v: PhpValue | undefined): number {
	if (typeof v === 'number') return Math.trunc(v);
	if (typeof v === 'boolean') return v ? 1 : 0;
	if (typeof v === 'string') { const m = /^[ \t\n\r\v\f]*([+-]?\d+)/.exec(v); return m ? Number(m[1]) : 0; }
	if (is_assoc(v)) return php_values(v).length ? 1 : 0;
	return 0;
}
// (bool): '' and '0', 0, null and an empty array are false.
export const boolval = (v: PhpValue | undefined) => !(v === undefined || v === null || v === false || v === '' || v === '0' || v === 0 || (is_assoc(v) && !php_values(v).length));
// is_numeric() of a posted value.
export const is_numeric = (v: PhpValue) => typeof v === 'number' || (typeof v === 'string' && /^[ \t\n\r\v\f]*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?[ \t\n\r\v\f]*$/.test(v));
// @ports wp-includes/post.php get_post_meta 7.2 (every value of the key, in the order added)
export async function get_post_meta_all(wp: WP, id: number, key: string): Promise<PhpValue[]> {
	const { results } = await wp.db.prepare('SELECT meta_value FROM wp_postmeta WHERE post_id = ? AND meta_key = ? ORDER BY meta_id').bind(id, key).all<{ meta_value: string }>();
	return results.map(r => maybe_unserialize(r.meta_value));
}
// @ports wp-includes/post.php delete_post_meta_by_key 7.2
export const delete_post_meta_by_key = (wp: WP, key: string) => wp.db.prepare('DELETE FROM wp_postmeta WHERE meta_key = ?').bind(key).run();

// ---- The post types ----

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_get_layout_post_types 4.27.6
export const et_theme_builder_get_layout_post_types = () => [ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE, ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE, ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE];
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_get_valid_layout_post_type 4.27.6
export const et_theme_builder_get_valid_layout_post_type = (layout_type: string) =>
	({ header: ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE, body: ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE, footer: ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE } as Record<string, string>)[layout_type] ?? '';
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_is_layout_post_type 4.27.6
export const et_theme_builder_is_layout_post_type = (post_type: string) => et_theme_builder_get_layout_post_types().includes(post_type);
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_register_entities 4.27.6
// (init 11: registered once here; the templates' and layouts' publicly_queryable is the request's: the Visual Builder's, for a user
// who may use it)
export function et_theme_builder_register_entities() {
	const publicly_queryable_on = async (wp: WP) => {
		if (wp.url.searchParams.get('et_fb') !== '1') return false;
		const { et_pb_is_allowed } = await import('../../core'); // (dynamic: core.ts loads this file's importers)
		return et_pb_is_allowed(wp, 'use_visual_builder');
	};
	const labels = (plural: string, singular: string) => ({
		name: plural, singular_name: singular, add_new: 'Add New', add_new_item: `Add New ${singular}`, edit_item: `Edit ${singular}`, new_item: `New ${singular}`,
		all_items: `All ${plural}`, view_item: `View ${singular}`, search_items: `Search ${plural}`, not_found: 'Nothing found', not_found_in_trash: 'Nothing found in Trash', parent_item_colon: '',
	});
	const common = { capability_type: 'post', has_archive: false, hierarchical: false, public: false, query_var: false, show_ui: false, show_in_rest: false, rewrite: true } as const;
	register_post_type(THEME, { ...common, name: ET_THEME_BUILDER_THEME_BUILDER_POST_TYPE, labels: labels('Theme Builders', 'Theme Builder'), publicly_queryable: false, supports: ['title', 'author'] });
	register_post_type(THEME, { ...common, name: ET_THEME_BUILDER_TEMPLATE_POST_TYPE, labels: labels('Templates', 'Template'), publicly_queryable: false, publicly_queryable_on, supports: ['title', 'author'] });
	for (const [name, area] of [[ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE, 'Header'], [ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE, 'Body'], [ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE, 'Footer']]) {
		register_post_type(THEME, { ...common, name, labels: labels(`${area} Templates`, `${area} Template`), publicly_queryable: false, publicly_queryable_on, supports: ['title', 'editor', 'author', 'revisions', 'comments'] });
	}
}

export const TB_POST_TYPES = [ET_THEME_BUILDER_THEME_BUILDER_POST_TYPE, ET_THEME_BUILDER_TEMPLATE_POST_TYPE, ...et_theme_builder_get_layout_post_types()];

// @ports wp-includes/link-template.php get_post_permalink 7.2 (the Theme Builder's post types: registered with `rewrite`, no
// query var; so with pretty permalinks a published one is /<post type>/<slug>/ under the structure's front, and otherwise
// ?post_type=<type>&p=<id>)
export function tb_post_permalink(wp: WP, post: Pick<Post, 'ID' | 'post_type' | 'post_name' | 'post_status'>): string {
	if (!TB_POST_TYPES.includes(post.post_type)) throw new Error(`tb_post_permalink: ${post.post_type} is not a Theme Builder post type.`);
	const structure = wp.options.get('permalink_structure') ?? '';
	const draft_or_pending = ['draft', 'pending', 'auto-draft', 'future'].includes(post.post_status);
	if (structure && !draft_or_pending) {
		const front = structure.slice(0, Math.max(structure.indexOf('%'), 0)).replace(/^\//, ''); // WP_Rewrite::$front
		return home_url(wp, `${front}${post.post_type}/${post.post_name}${structure.endsWith('/') ? '/' : ''}`); // user_trailingslashit
	}
	return home_url(wp, `?post_type=${post.post_type}&p=${post.ID}`);
}

// @ports wp-includes/post.php wp_insert_post 7.2 (a Theme Builder post: a published one with no slug gets its ID as its
// slug; the guid is get_permalink() of the new post)
// @ports wp-includes/comment.php get_default_comment_status 7.2 (the layouts support comments: the site's default; the
// templates and the Theme Builder post do not: closed; none supports trackbacks: closed)
async function tb_insert_post(wp: WP, p: PostInsert): Promise<number> {
	const comment_status = et_theme_builder_is_layout_post_type(p.post_type) ? String(wp.options.get('default_comment_status') ?? 'open') : 'closed';
	const id = await wp_insert_post(wp, { comment_status, ping_status: 'closed', ...p });
	const post = (await get_post(wp, id))!;
	if (!post.post_name && !['draft', 'pending', 'auto-draft'].includes(post.post_status)) {
		post.post_name = await wp_unique_post_slug(wp, String(id), id, post.post_status, post.post_type);
		await wp.db.prepare('UPDATE wp_posts SET post_name = ? WHERE ID = ?').bind(post.post_name, id).run();
	}
	await wp.db.prepare('UPDATE wp_posts SET guid = ? WHERE ID = ?').bind(tb_post_permalink(wp, post), id).run();
	return id;
}

// ---- The Theme Builder post and its templates ----

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_get_theme_builder_post_id 4.27.6
// (the WP_Query: the newest post of that status that is not a library item's)
export async function et_theme_builder_get_theme_builder_post_id(wp: WP, live: boolean, create = true): Promise<number> {
	const status = live ? 'publish' : 'auto-draft';
	const row = await wp.db.prepare(`SELECT ID FROM wp_posts p WHERE post_type = ? AND post_status = ?
		AND NOT EXISTS (SELECT 1 FROM wp_postmeta m WHERE m.post_id = p.ID AND m.meta_key = '_et_library_theme_builder') ORDER BY post_date DESC LIMIT 1`)
		.bind(ET_THEME_BUILDER_THEME_BUILDER_POST_TYPE, status).first<{ ID: number }>();
	if (row) return Number(row.ID);
	if (!create) return 0;
	return tb_insert_post(wp, { post_type: ET_THEME_BUILDER_THEME_BUILDER_POST_TYPE, post_status: status, post_title: 'Theme Builder' });
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_get_theme_builder_template_ids 4.27.6
export async function et_theme_builder_get_theme_builder_template_ids(wp: WP, live: boolean, theme_builder_id = 0): Promise<number[]> {
	theme_builder_id = theme_builder_id || await et_theme_builder_get_theme_builder_post_id(wp, live, false);
	// Try to get the template Ids from the backup that maybe stored during saving templates process.
	let template_ids: PhpValue = await get_option(wp, `et_tb_templates_backup_${theme_builder_id}`, false);
	// If there is no backup available, then query the post meta.
	if (template_ids === false) template_ids = await get_post_meta_all(wp, theme_builder_id, '_et_template');
	return is_assoc(template_ids) ? php_values(template_ids).map(intval) : [];
}

export type Template = {
	id: number; item_id: number; default: boolean; enabled: boolean; title: string;
	layouts: Record<'header' | 'body' | 'footer', { id: number; enabled: boolean; override: boolean; global: boolean }>;
	use_on: PhpValue[]; exclude_from: PhpValue[];
};

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_get_template 4.27.6
// (null where PHP returns an empty array: no such template)
export async function et_theme_builder_get_template(wp: WP, template_id: number): Promise<Template | null> {
	const post = template_id ? await get_post(wp, template_id) : null;
	if (!post || post.post_type !== ET_THEME_BUILDER_TEMPLATE_POST_TYPE) return null;
	const meta = async (key: string) => String(await get_post_meta(wp, post.ID, key));
	const layout = async (type: 'header' | 'body' | 'footer') => {
		const id = intval(await get_post_meta(wp, post.ID, `_et_${type}_layout_id`));
		const enabled = (await meta(`_et_${type}_layout_enabled`)) === '1';
		return { id, enabled, override: id !== 0 || enabled === false, global: (await meta(`_et_${type}_layout_global`)) === '1' };
	};
	const autogenerated_title = (await meta('_et_autogenerated_title')) === '1';
	const header = await layout('header'), body = await layout('body'), footer = await layout('footer');
	const use_on = await get_post_meta_all(wp, post.ID, '_et_use_on');
	const exclude_from = await get_post_meta_all(wp, post.ID, '_et_exclude_from');
	const item_id = intval(await get_post_meta(wp, template_id, '_et_library_item_id'));
	return {
		id: Number(post.ID), item_id, default: (await meta('_et_default')) === '1', enabled: (await meta('_et_enabled')) === '1',
		title: autogenerated_title ? '' : post.post_title, layouts: { header, body, footer }, use_on, exclude_from,
	};
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_get_theme_builder_templates 4.27.6
// (array_filter keeps the keys: with a template missing, the list prints as an object keyed by position)
export async function et_theme_builder_get_theme_builder_templates(wp: WP, live: boolean, theme_builder_id = 0): Promise<Template[] | Record<string, Template>> {
	const found: [number, Template | null][] = [];
	for (const [i, id] of (await et_theme_builder_get_theme_builder_template_ids(wp, live, theme_builder_id)).entries()) found.push([i, await et_theme_builder_get_template(wp, id)]);
	if (found.every(([, t]) => t)) return found.map(([, t]) => t!);
	return Object.fromEntries(found.filter(([, t]) => t).map(([i, t]) => [String(i), t!]));
}

// ---- The template for the current request (the front end) ----

export type Layout = { id: number; enabled: boolean; override: boolean };
// et_theme_builder_get_template_layouts()'s array: the template's id (false off a singular page) and its three layouts.
export type TemplateLayouts = {
	[ET_THEME_BUILDER_TEMPLATE_POST_TYPE]: number | false;
	[ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE]: Layout; [ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE]: Layout; [ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE]: Layout;
};

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/ThemeBuilderRequest.php ET_Theme_Builder_Request::from_current 4.27.6
// (no Extra layout home; [type, subtype, id], or null)
async function et_theme_builder_request_from_current(wp: WP): Promise<[string, string, number] | null> {
	const q = wp.globals.wp_query!;
	const object = await get_queried_object(wp, q) as { ID?: number; term_id?: number; taxonomy?: string; post_type?: string; name?: string } | null;
	const id = q.queried_object_id || Number(object?.ID ?? object?.term_id ?? 0);
	if (q.is_front_page) return ['front_page', '', id];
	if (q.is_404) return ['404', '', 0];
	if (q.is_search) return ['search', '', 0];
	const page_for_posts = Number(wp.options.get('page_for_posts') ?? 0);
	const is_blog_page = page_for_posts !== 0 && q.is_page && id === page_for_posts;
	if (q.is_singular) return ['singular', object?.post_type ?? '', id];
	if (is_blog_page || q.is_home) return ['archive', 'post', id];
	if (q.is_category || q.is_tag || q.is_tax) return ['term', object?.taxonomy ?? '', id];
	if (q.is_archive && !q.is_author && !q.is_date) throw new Error("BINA's Theme Builder on a post type archive is not ported yet.");
	if (q.is_author) return ['author', '', id];
	if (q.is_date) return ['date', '', 0];
	return null;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/ThemeBuilderRequest.php ET_Theme_Builder_Request::get_template 4.27.6
// (templates used on, or excluded from, some pages: their conditions are not ported yet and throw; else the first default
// template, when it is enabled)
function et_theme_builder_request_get_template(templates: Template[]): Template | null {
	for (const template of templates) {
		if (template.enabled && (template.use_on.length || template.exclude_from.length)) {
			throw new Error("BINA's Theme Builder templates with conditions (use on / exclude from) on the site are not ported yet.");
		}
	}
	const default_template = templates.find(t => t.default);
	return default_template?.enabled ? default_template : null;
}

const template_layouts = new WeakMap<WP, TemplateLayouts | null>();
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_get_template_layouts 4.27.6
// (the current request's, cached for it; null where PHP returns an empty array; no A/B testing subjects)
export async function et_theme_builder_get_template_layouts(wp: WP): Promise<TemplateLayouts | null> {
	if (template_layouts.has(wp)) return template_layouts.get(wp)!;
	let layouts: TemplateLayouts | null = null;
	// Ignore TB templates when editing cloud items, displaying posts for embedding, previewing.
	const ignored = wp.url.searchParams.has('cloudItem') || !!wp.globals.wp_query?.is_embed || wp.url.searchParams.has('et_pb_preview');
	const request = ignored ? null : await et_theme_builder_request_from_current(wp);
	if (request) {
		const [type, subtype, id] = request;
		const post_type = type === 'singular' ? subtype : '';
		if (et_theme_builder_is_layout_post_type(post_type)) {
			// We are currently editing a layout in the VB.
			const off: Layout = { id: 0, enabled: false, override: true };
			const edited: TemplateLayouts = {
				[ET_THEME_BUILDER_TEMPLATE_POST_TYPE]: 0,
				[ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE]: { ...off }, [ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE]: { ...off }, [ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE]: { ...off },
			};
			edited[post_type as typeof ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE] = { id, enabled: true, override: true };
			layouts = edited;
		}
		const found = layouts ? null : await et_theme_builder_get_theme_builder_templates(wp, true, 0);
		const template = found === null ? null : et_theme_builder_request_get_template(Array.isArray(found) ? found : Object.values(found));
		if (template) {
			const { header, body, footer } = template.layouts;
			// The Default Website Template has a special case - it should not take over if it does not override any areas
			// otherwise it will take over ALL site pages.
			if (!template.default || header.override || body.override || footer.override) {
				const pick = (l: Template['layouts']['header']): Layout => ({ id: l.id, enabled: l.enabled, override: l.override });
				layouts = {
					[ET_THEME_BUILDER_TEMPLATE_POST_TYPE]: wp.globals.wp_query?.is_singular ? template.id : false,
					[ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE]: pick(header), [ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE]: pick(body), [ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE]: pick(footer),
				};
			}
		}
	}
	layouts = await apply_filters(wp, 'et_theme_builder_template_layouts', layouts);
	template_layouts.set(wp, layouts);
	return layouts;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_overrides_layout 4.27.6
export const et_theme_builder_overrides_layout = async (wp: WP, layout: typeof ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE | typeof ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE | typeof ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE) =>
	!!(await et_theme_builder_get_template_layouts(wp))?.[layout].override;

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_get_template_settings_options_for_preloading 4.27.6
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_load_template_setting_options 4.27.6
// The child options of the live and draft templates' conditions (a specific page, a category's posts, …): conditions with no
// child options (all pages, the homepage, …) preload nothing. Child options (et_theme_builder_get_template_setting_child_options)
// are not ported yet.
export async function et_theme_builder_get_template_settings_options_for_preloading(wp: WP, tb_id: number): Promise<PhpValue[]> {
	const templates = [...new Set([...await et_theme_builder_get_theme_builder_template_ids(wp, true, tb_id), ...await et_theme_builder_get_theme_builder_template_ids(wp, false, tb_id)])];
	const flat_parent_settings = new Set(tb_dump().setting_ids); // et_theme_builder_get_flat_template_settings_options()
	for (const template_id of templates) {
		for (const setting_id of [...await get_post_meta_all(wp, template_id, '_et_use_on'), ...await get_post_meta_all(wp, template_id, '_et_exclude_from')].map(String)) {
			const parent_id = setting_id.split(ET_THEME_BUILDER_SETTING_SEPARATOR).slice(0, -1).join(ET_THEME_BUILDER_SETTING_SEPARATOR) + ET_THEME_BUILDER_SETTING_SEPARATOR;
			if (flat_parent_settings.has(parent_id)) throw new Error(`BINA's Theme Builder conditions with child options (${setting_id}) are not ported yet.`);
		}
	}
	return [];
}

// ---- Saving ----

const MARK_META_KEY = '_et_theme_builder_marked_as_unused';
// WP_Query's statuses when none is asked for, in wp-admin, for several post types: the public and the admin list's protected
// ones, and private posts of the user's own (no read_private_multiple_post_types capability).
const ADMIN_STATUSES = "(p.post_status IN ('publish', 'future', 'draft', 'pending') OR (p.post_status = 'private' AND p.post_author = ?))";

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_trash_draft_and_unused_posts 4.27.6
export async function et_theme_builder_trash_draft_and_unused_posts(wp: WP) {
	const live_id = await et_theme_builder_get_theme_builder_post_id(wp, true, false);
	const draft_id = await et_theme_builder_get_theme_builder_post_id(wp, false, false);
	const post_types = [ET_THEME_BUILDER_TEMPLATE_POST_TYPE, ...et_theme_builder_get_layout_post_types()];
	const draft = draft_id > 0 ? await get_post(wp, draft_id) : null;
	if (draft && await can_post(wp, draft, 'delete')) {
		await wp_trash_post(wp, draft_id);
		// wp_update_post() of an undated auto-draft dates it now (the trash is not a floating-date status).
		await wp.db.prepare("UPDATE wp_posts SET post_date = post_modified, post_date_gmt = post_modified_gmt WHERE ID = ? AND post_date_gmt = '0000-00-00 00:00:00'").bind(draft_id).run();
	}
	const used_templates = (await get_post_meta_all(wp, live_id, '_et_template')).map(intval);
	let used_posts: number[] = [];
	for (const template_id of used_templates) {
		used_posts.push(template_id);
		for (const type of ['header', 'body', 'footer']) used_posts.push(intval(await get_post_meta(wp, template_id, `_et_${type}_layout_id`)));
	}
	used_posts = used_posts.filter(Boolean);
	// Unmark all used posts.
	for (const post_id of used_posts) await delete_post_meta(wp, post_id, MARK_META_KEY);
	// Mark unreferenced layouts for trashing.
	const user = wp.user?.ID ?? 0;
	const types = post_types.map(() => '?').join(', ');
	const not_in = used_posts.length ? `AND p.ID NOT IN (${used_posts.map(() => '?').join(', ')})` : '';
	const to_mark = (await wp.db.prepare(`SELECT p.ID FROM wp_posts p WHERE p.post_type IN (${types}) ${not_in} AND ${ADMIN_STATUSES}
		AND NOT EXISTS (SELECT 1 FROM wp_postmeta m WHERE m.post_id = p.ID AND m.meta_key = ?) ORDER BY p.post_date DESC`)
		.bind(...post_types, ...used_posts, user, MARK_META_KEY).all<{ ID: number }>()).results;
	for (const { ID } of to_mark) await update_post_meta(wp, Number(ID), MARK_META_KEY, current_time_mysql()); // date( 'Y-m-d H:i:s' ): UTC
	// Trash any posts marked more than 7 days ago (up to 50 at a time). (CAST( meta_value AS DATE ) < the time a week ago.)
	const week_ago = new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 19).replace('T', ' ');
	const to_trash = (await wp.db.prepare(`SELECT p.ID FROM wp_posts p JOIN wp_postmeta m ON m.post_id = p.ID AND m.meta_key = ? WHERE p.post_type IN (${types}) AND ${ADMIN_STATUSES}
		AND date(m.meta_value) || ' 00:00:00' < ? GROUP BY p.ID ORDER BY p.post_date DESC LIMIT 50`).bind(MARK_META_KEY, ...post_types, user, week_ago).all<{ ID: number }>()).results;
	for (const { ID } of to_trash) {
		const post = await get_post(wp, Number(ID));
		if (post && post_types.includes(post.post_type) && await can_post(wp, post, 'delete')) await wp_trash_post(wp, post.ID);
	}
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_store_template 4.27.6
// (false on failure)
export async function et_theme_builder_store_template(wp: WP, _theme_builder_id: number, template: PhpValue, allow_default: boolean): Promise<number | false> {
	if (!(await current_user_can(wp, 'edit_others_posts'))) throw new Error("BINA's Theme Builder: et_theme_builder_store_template's wp_die() is not ported yet.");
	const raw_post_id = array_get(template, 'id', 0);
	let post_id = is_numeric(raw_post_id) ? intval(raw_post_id) : 0;
	const text = (v: PhpValue) => sanitize_text_field(typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
	const title = text(array_get(template, 'title', ''));
	const default_ = allow_default && array_get(template, 'default', '1') === '1';
	const enabled = array_get(template, 'enabled', '1') === '1';
	let header_id = intval(array_get(template, 'layouts.header.id', 0));
	const header_enabled = boolval(array_get(template, 'layouts.header.enabled', true));
	let body_id = intval(array_get(template, 'layouts.body.id', 0));
	const body_enabled = boolval(array_get(template, 'layouts.body.enabled', true));
	let footer_id = intval(array_get(template, 'layouts.footer.id', 0));
	const footer_enabled = boolval(array_get(template, 'layouts.footer.enabled', true));
	const list = (key: string) => {
		const v = array_get(template, key, []);
		if (!is_assoc(v)) throw new Error(`BINA's Theme Builder: a template's ${key} posted as a string (array_map's TypeError) is not ported.`);
		return php_values(v).map(text);
	};
	const use_on = list('use_on'), exclude_from = list('exclude_from');
	const existing = post_id > 0 ? await get_post(wp, post_id) : null;
	const exists = !!existing && existing.post_type === ET_THEME_BUILDER_TEMPLATE_POST_TYPE && existing.post_status === 'publish';
	const autogenerated_title = array_get(template, 'autogenerated_title', '1') === '1';
	const onboarding = boolval(array_get(template, 'onboarding', '0'));
	const published_as = async (id: number, type: string) => { const p = id ? await get_post(wp, id) : null; return p && p.post_type === type && p.post_status === 'publish' ? id : 0; };
	header_id = await published_as(header_id, ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE);
	body_id = await published_as(body_id, ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE);
	footer_id = await published_as(footer_id, ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE);

	if (exists) {
		// Preform update only when needed.
		if (existing.post_title !== title) {
			await wp_update_post(wp, post_id, { post_title: title });
			// Update layout title for each template.
			await et_theme_builder_update_layout_title(wp, template);
		}
		await update_post_meta(wp, post_id, '_et_onboarding_created', '0');
	} else {
		post_id = await tb_insert_post(wp, { post_type: ET_THEME_BUILDER_TEMPLATE_POST_TYPE, post_status: 'publish', post_title: title });
		if (onboarding) await update_post_meta(wp, post_id, '_et_onboarding_created', '1');
	}
	if (!post_id) return false;

	const metas: [string, string | number][] = [
		['_et_autogenerated_title', autogenerated_title ? '1' : '0'], ['_et_default', default_ ? '1' : '0'], ['_et_enabled', enabled ? '1' : '0'],
		['_et_header_layout_id', header_id], ['_et_header_layout_enabled', header_enabled ? '1' : '0'],
		['_et_body_layout_id', body_id], ['_et_body_layout_enabled', body_enabled ? '1' : '0'],
		['_et_footer_layout_id', footer_id], ['_et_footer_layout_enabled', footer_enabled ? '1' : '0'],
	];
	for (const [key, value] of metas) {
		const current = await get_post_meta(wp, post_id, key);
		if (String(value) === (current === null || current === false ? '' : String(current))) continue;
		await update_post_meta(wp, post_id, key, value);
	}
	if (onboarding) {
		for (const condition of await get_post_meta_all(wp, post_id, '_et_use_on')) await add_post_meta(wp, post_id, '_et_old_use_on', condition);
		for (const condition of await get_post_meta_all(wp, post_id, '_et_exclude_from')) await add_post_meta(wp, post_id, '_et_old_exclude_from', condition);
	}
	// Handle _et_use_on meta, then _et_exclude_from (array_unique keeps the first of each).
	await delete_post_meta(wp, post_id, '_et_use_on');
	for (const condition of [...new Set(use_on)]) await add_post_meta(wp, post_id, '_et_use_on', condition);
	await delete_post_meta(wp, post_id, '_et_exclude_from');
	for (const condition of [...new Set(exclude_from)]) await add_post_meta(wp, post_id, '_et_exclude_from', condition);
	return post_id;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_update_layout_title 4.27.6
export async function et_theme_builder_update_layout_title(wp: WP, template: PhpValue) {
	const layouts = array_get(template, 'layouts', null);
	if (!is_assoc(layouts) || !php_values(layouts).length) return;
	const new_layout_title = sanitize_text_field(String(array_get(template, 'title', '')));
	for (const layout of php_values(layouts)) {
		const layout_id = intval(array_get(layout, 'id', 0));
		const post = layout_id ? await get_post(wp, layout_id) : null;
		const curr_layout_title = post ? get_the_title(post, wp) : '';
		if (!layout_id || new_layout_title === curr_layout_title) continue;
		await wp_update_post(wp, layout_id, { post_title: new_layout_title });
	}
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_insert_layout 4.27.6
// (a new layout of the type, published, with no content)
// @ports wp-includes/taxonomy.php wp_set_object_terms 7.2 (the layout's layout_type term "layout", made when the taxonomy has
// none: term slugs are unique per taxonomy; its count is of et_pb_layout posts, the taxonomy's object type)
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_enable_for_post 4.27.6
export async function et_theme_builder_insert_layout(wp: WP, post_type: string): Promise<number> {
	if (!(await current_user_can(wp, 'edit_others_posts'))) throw new Error("BINA's Theme Builder: et_theme_builder_insert_layout's wp_die() is not ported yet.");
	const post_id = await tb_insert_post(wp, { post_type, post_status: 'publish', post_title: 'Theme Builder Layout' });
	const find = (column: 'slug' | 'name') => wp.db.prepare(`SELECT tt.term_taxonomy_id tt FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = 'layout_type' AND t.${column} = 'layout'`).first<{ tt: number }>();
	let tt = (await find('slug') ?? await find('name'))?.tt;
	if (!tt) {
		const term = await wp.db.prepare("INSERT INTO wp_terms (name, slug, term_group) VALUES ('layout', 'layout', 0)").run();
		tt = (await wp.db.prepare("INSERT INTO wp_term_taxonomy (term_id, taxonomy, description, parent, count) VALUES (?, 'layout_type', '', 0, 0)").bind(term.meta.last_row_id).run()).meta.last_row_id;
	}
	if (!(await wp.db.prepare('SELECT 1 FROM wp_term_relationships WHERE object_id = ? AND term_taxonomy_id = ?').bind(post_id, tt).first())) {
		await wp.db.prepare('INSERT INTO wp_term_relationships (object_id, term_taxonomy_id, term_order) VALUES (?, ?, 0)').bind(post_id, tt).run();
	}
	await wp.db.prepare(`UPDATE wp_term_taxonomy SET count = (SELECT COUNT(*) FROM wp_term_relationships r JOIN wp_posts p ON p.ID = r.object_id
		WHERE r.term_taxonomy_id = ? AND p.post_status = 'publish' AND p.post_type = 'et_pb_layout') WHERE term_taxonomy_id = ?`).bind(tt, tt).run();
	await update_post_meta(wp, post_id, '_et_pb_use_builder', 'on');
	await update_post_meta(wp, post_id, '_et_pb_show_page_creation', 'on');
	return post_id;
}

// ---- What the page and the API read ----

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/local-library.php et_theme_builder_get_terms 4.27.6
// (as wp_json_encode prints it: an array keyed by term id, in name order, is an object, written by hand as JSON objects reorder
// integer keys; none is [])
export async function et_theme_builder_get_terms(wp: WP, taxonomy: string): Promise<string> {
	const { results } = await wp.db.prepare(`SELECT t.term_id, t.name, t.slug, tt.count FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = ? ORDER BY t.name`)
		.bind(taxonomy).all<{ term_id: number; name: string; slug: string; count: number }>();
	if (!results.length) return '[]';
	return `{${results.map(t => `"${t.term_id}":${wp_json_encode({ id: t.term_id, name: t.name, slug: t.slug, count: t.count })}`).join(',')}}`;
}

