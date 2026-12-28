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
import { sanitize_text_field, wp_unslash } from '../../../../../../../wp-includes/formatting';
import { current_time_mysql, wp_json_encode } from '../../../../../../../wp-includes/functions';
import { get_option } from '../../../../../../../wp-includes/option';
import { apply_filters } from '../../../../../../../wp-includes/plugin';
import { add_post_meta, delete_post_meta, get_post, get_post_meta, register_post_type, update_post_meta, wp_insert_post, wp_trash_post, wp_unique_post_slug, wp_update_post, type PostInsert } from '../../../../../../../wp-includes/post';
import { THEME } from '../../../../theme';
import { get_the_title } from '../../../../../../../wp-includes/post-template';
import { tb_dump } from './dump';
import * as V from './template-setting-validations';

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
export async function tb_insert_post(wp: WP, p: PostInsert): Promise<number> {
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

export type Layout = { id: number; enabled: boolean; override: boolean; global?: boolean; et_pb_ab_subjects?: string[] };
// et_theme_builder_get_template_layouts()'s array: the template's id (false off a singular page) and its three layouts.
export type TemplateLayouts = {
	[ET_THEME_BUILDER_TEMPLATE_POST_TYPE]: number | false;
	[ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE]: Layout; [ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE]: Layout; [ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE]: Layout;
};

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/ThemeBuilderRequest.php ET_Theme_Builder_Request::from_current 4.27.6
// (no Extra layout home; [type, subtype, id], or null)
type TBRequest = [type: string, subtype: string, id: number];
async function et_theme_builder_request_from_current(wp: WP): Promise<TBRequest | null> {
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

// A template setting, as et_theme_builder_get_flat_template_settings_options() keeps it (what matching a request and the child
// options need: `validate` is the PHP function's name, as the Theme Builder's data blob prints it; `options`, a setting with
// children's: what they are).
export type TemplateSetting = { id: string; priority: number; validate: keyof typeof V; options?: { type: 'post_type' | 'taxonomy' | 'user' | 'user_role'; value: string } };

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_get_flat_template_settings_options 4.27.6
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_get_template_settings_options 4.27.6
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_get_template_settings_options_for_post_type 4.27.6
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_get_template_settings_options_for_archive_pages 4.27.6
// The settings' ids, in the reference's order (its post types, taxonomies and the labels the archive group is sorted by: the
// dump's setting_ids); each one's priority, validation and child options as those functions give them, by the id's shape.
export function et_theme_builder_get_flat_template_settings_options(): Map<string, TemplateSetting> {
	const shapes: [RegExp, number, keyof typeof V, TemplateSetting['options'] extends infer O ? O extends { type: infer T } ? T | '' : never : never][] = [
		[/^singular:post_type:([^:]+):all$/, 70, 'et_theme_builder_template_setting_validate_singular_post_type_all', ''],
		[/^homepage$/, 110, 'et_theme_builder_template_setting_validate_homepage', ''],
		[/^archive:post_type:([^:]+)$/, 60, 'et_theme_builder_template_setting_validate_archive_post_type', ''],
		[/^singular:taxonomy:([^:]+):term:id:$/, 80, 'et_theme_builder_template_setting_validate_singular_taxonomy_term_id', 'taxonomy'],
		[/^singular:post_type:([^:]+):id:$/, 100, 'et_theme_builder_template_setting_validate_singular_post_type_id', 'post_type'],
		[/^singular:post_type:([^:]+):children:id:$/, 90, 'et_theme_builder_template_setting_validate_singular_post_type_children_id', 'post_type'],
		[/^archive:all$/, 30, 'et_theme_builder_template_setting_validate_archive_all', ''],
		[/^archive:taxonomy:([^:]+):all$/, 70, 'et_theme_builder_template_setting_validate_archive_taxonomy_all', ''],
		[/^archive:taxonomy:([^:]+):term:id:$/, 75, 'et_theme_builder_template_setting_validate_archive_taxonomy_term_id', 'taxonomy'],
		[/^archive:user:all$/, 50, 'et_theme_builder_template_setting_validate_archive_user_all', ''],
		[/^archive:user:id:$/, 55, 'et_theme_builder_template_setting_validate_archive_user_id', 'user'],
		[/^archive:user:role:$/, 53, 'et_theme_builder_template_setting_validate_archive_user_role', 'user_role'],
		[/^archive:date:all$/, 40, 'et_theme_builder_template_setting_validate_archive_date_all', ''],
		[/^search$/, 1, 'et_theme_builder_template_setting_validate_search', ''],
		[/^404$/, 1, 'et_theme_builder_template_setting_validate_404', ''],
	];
	const flat = new Map<string, TemplateSetting>();
	for (const id of tb_dump().setting_ids) {
		const shape = shapes.find(([re]) => re.test(id));
		if (!shape) throw new Error(`BINA's Theme Builder template setting ${id} is not ported yet.`);
		const [re, priority, validate, type] = shape;
		flat.set(id, { id, priority, validate, ...(type ? { options: { type, value: re.exec(id)?.[1] ?? '' } } : {}) });
	}
	return flat;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/ThemeBuilderRequest.php ET_Theme_Builder_Request::_get_template_setting_ancestor 4.27.6
// (null where PHP returns an empty array)
function _get_template_setting_ancestor(flat_settings: Map<string, TemplateSetting>, setting_id: string): TemplateSetting | null {
	let id = setting_id;
	if (!flat_settings.has(id)) {
		// If the setting is not found, check if a valid parent exists.
		const parent_id = id.split(ET_THEME_BUILDER_SETTING_SEPARATOR);
		parent_id.pop();
		parent_id.push('');
		id = parent_id.join(ET_THEME_BUILDER_SETTING_SEPARATOR);
	}
	// The setting is still not found - bail.
	return flat_settings.get(id) ?? null;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/ThemeBuilderRequest.php ET_Theme_Builder_Request::_get_higher_priority_template_setting 4.27.6
// (no et_theme_builder_prioritized_template_setting filters)
async function _get_higher_priority_template_setting(wp: WP, flat_settings: Map<string, TemplateSetting>, a: string, b: string): Promise<string> {
	const map = [...flat_settings.keys()];
	const a_ancestor = _get_template_setting_ancestor(flat_settings, a);
	const b_ancestor = _get_template_setting_ancestor(flat_settings, b);
	if (!a_ancestor || !b_ancestor) {
		if (a_ancestor) return a;
		if (b_ancestor) return b;
		return '';
	}
	// Priorities are not equal - use a simple comparison.
	if (a_ancestor.priority !== b_ancestor.priority) return a_ancestor.priority >= b_ancestor.priority ? a : b;
	// Equal priorities, but the ancestors are not the same - use the order in $flat_settings so we have a deterministic result
	// even if $a and $b are swapped.
	if (a_ancestor.id !== b_ancestor.id) return map.indexOf(a_ancestor.id) <= map.indexOf(b_ancestor.id) ? a : b;
	// Equal priorities, same ancestor.
	const ancestor = a_ancestor;
	const a_pieces = a.split(ET_THEME_BUILDER_SETTING_SEPARATOR);
	const b_pieces = b.split(ET_THEME_BUILDER_SETTING_SEPARATOR);
	// Hierarchical post types are a special case by spec since we have to take hierarchy into account.
	const { get_post_type_object, get_post_ancestors } = await import('../../../../../../../wp-includes/post');
	if (/^singular:post_type:[^:]+:children:id:$/.test(ancestor.id) && get_post_type_object(wp, a_pieces[2])?.hierarchical) {
		const a_post_id = intval(a_pieces[5]), b_post_id = intval(b_pieces[5]);
		// $b is a child of $a so it should take priority.
		if ((await get_post_ancestors(wp, b_post_id)).includes(a_post_id)) return b;
		// $a is a child of $b so it should take priority.
		if ((await get_post_ancestors(wp, a_post_id)).includes(b_post_id)) return a;
		// neither $a nor $b is an ancestor to the other - continue the comparisons.
	}
	// Term archive listings are a special case by spec since we have to take hierarchy into account.
	const { get_taxonomy, term_is_ancestor_of } = await import('../../../../../../../wp-includes/taxonomy');
	if (/^archive:taxonomy:[^:]+:term:id:$/.test(ancestor.id) && get_taxonomy(wp, a_pieces[2])?.hierarchical) {
		const a_term_id = intval(a_pieces[5]), b_term_id = intval(b_pieces[5]);
		// $b is a child of $a so it should take priority.
		if (await term_is_ancestor_of(wp, a_term_id, b_term_id, a_pieces[2])) return b;
		// $a is a child of $b so it should take priority.
		if (await term_is_ancestor_of(wp, b_term_id, a_term_id, a_pieces[2])) return a;
	}
	// Find the first difference in the settings and compare it. The difference should be representing an id or a slug.
	for (const [index, a_piece] of a_pieces.entries()) {
		const b_piece = b_pieces[index];
		if (b_piece === a_piece) continue;
		// ((float) of a piece: its leading number, 0 without one; strcmp() of the two settings)
		const floatval = (v: string | undefined) => Number(/^[ \t\n\r\v\f]*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/.exec(v ?? '')?.[0] ?? 0);
		const prioritized = is_numeric(a_piece) ? (floatval(a_piece) <= floatval(b_piece) ? a : b) : (a <= b ? a : b);
		return apply_filters(wp, 'et_theme_builder_prioritized_template_setting', prioritized, a, b);
	}
	// We should only reach this point if $a and $b are equal so it doesn't matter which we return.
	return a;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/ThemeBuilderRequest.php ET_Theme_Builder_Request::_fulfills_template_setting 4.27.6
async function _fulfills_template_setting(wp: WP, request: TBRequest, flat_settings: Map<string, TemplateSetting>, setting_id: string): Promise<boolean> {
	const ancestor = _get_template_setting_ancestor(flat_settings, setting_id);
	if (!ancestor) return false;
	return !!(await V[ancestor.validate](wp, request[0], request[1], request[2], setting_id.split(ET_THEME_BUILDER_SETTING_SEPARATOR)));
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/ThemeBuilderRequest.php ET_Theme_Builder_Request::get_template 4.27.6
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/ThemeBuilderRequest.php ET_Theme_Builder_Request::reduce_get_template 4.27.6
// The highest-priority enabled template used on the request and not excluded from it, else the first default template when
// it is enabled (null where PHP returns an empty array).
async function et_theme_builder_request_get_template(wp: WP, request: TBRequest, templates: Template[], flat_settings: Map<string, TemplateSetting>): Promise<Template | null> {
	const applicable_templates: { template: Template; top_setting_id: string }[] = [];
	templates: for (const template of templates) {
		if (!template.enabled) continue;
		for (const setting_id of template.exclude_from.map(String)) {
			// The setting is explicitly excluded - bail from testing the template any further.
			if (await _fulfills_template_setting(wp, request, flat_settings, setting_id)) continue templates;
		}
		let highest_priority = '';
		for (const setting_id of template.use_on.map(String)) {
			if (await _fulfills_template_setting(wp, request, flat_settings, setting_id)) {
				highest_priority = await _get_higher_priority_template_setting(wp, flat_settings, highest_priority, setting_id);
			}
		}
		if (highest_priority !== '') applicable_templates.push({ template, top_setting_id: highest_priority });
	}
	let applicable_template: { template: Template; top_setting_id: string } | null = null;
	for (const candidate of applicable_templates) {
		if (!applicable_template) { applicable_template = candidate; continue; }
		const higher = await _get_higher_priority_template_setting(wp, flat_settings, applicable_template.top_setting_id, candidate.top_setting_id);
		if (applicable_template.top_setting_id !== higher) applicable_template = candidate;
	}
	// Found the highest priority applicable template - return it.
	if (applicable_template) return applicable_template.template;
	// Return the first default template. We don't expect there to be multiple ones but it is technically possible with direct
	// database edits, for example.
	const default_template = templates.find(t => t.default);
	return default_template?.enabled ? default_template : null;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/ThemeBuilderRequest.php ET_Theme_Builder_Request::from_post 4.27.6
export function et_theme_builder_request_from_post(wp: WP, post: Pick<Post, 'ID' | 'post_type'>): TBRequest {
	if (intval(wp.options.get('page_on_front') ?? 0) === post.ID) return ['front_page', '', post.ID];
	if (intval(wp.options.get('page_for_posts') ?? 0) === post.ID) return ['archive', 'post', post.ID];
	return ['singular', post.post_type, post.ID];
}

// The function's static $store: by request ("type:subtype:id"), per request.
const template_layouts = new WeakMap<WP, Map<string, TemplateLayouts | null>>();
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_get_template_layouts 4.27.6
// (the current request's, or another one's (from_post); cached; null where PHP returns an empty array)
export async function et_theme_builder_get_template_layouts(wp: WP, request_?: TBRequest | null): Promise<TemplateLayouts | null> {
	// Ignore TB templates when editing cloud items.
	if (wp.url.searchParams.has('cloudItem')) return null;
	let request: TBRequest | null;
	if (request_ === undefined) {
		// Ignore TB templates when displaying posts intended for embedding, previewing.
		if (wp.globals.wp_query?.is_embed || wp.url.searchParams.has('et_pb_preview')) return null;
		request = await et_theme_builder_request_from_current(wp);
	} else request = request_;
	if (!request) return null;
	const cache_key = request.join(':');
	let store = template_layouts.get(wp);
	if (!store) template_layouts.set(wp, store = new Map());
	if (store.has(cache_key)) return store.get(cache_key)!;
	let layouts: TemplateLayouts | null = null;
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
	const template = found === null ? null : await et_theme_builder_request_get_template(wp, request, Array.isArray(found) ? found : Object.values(found), et_theme_builder_get_flat_template_settings_options());
	if (template) {
		const { header, body, footer } = template.layouts;
		// The Default Website Template has a special case - it should not take over if it does not override any areas
		// otherwise it will take over ALL site pages.
		if (!template.default || header.override || body.override || footer.override) {
			const pick = (l: Template['layouts']['header']): Layout => ({ ...l }); // (the template's own array, copied)
			layouts = {
				[ET_THEME_BUILDER_TEMPLATE_POST_TYPE]: wp.globals.wp_query?.is_singular ? template.id : false,
				[ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE]: pick(header), [ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE]: pick(body), [ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE]: pick(footer),
			};
		}
	}
	layouts = await apply_filters(wp, 'et_theme_builder_template_layouts', layouts);
	// Add AB Subjects array.
	if (layouts) {
		const { et_pb_ab_get_subjects } = await import('../../core');
		for (const key of [ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE, ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE, ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE] as const) {
			if (layouts[key].override) layouts[key].et_pb_ab_subjects = await et_pb_ab_get_subjects(wp, layouts[key].id);
		}
	}
	store.set(cache_key, layouts);
	return layouts;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_decorate_page_resource_slug 4.27.6
// (ET_Post_Stack::get_main_post_id(): the main query's post)
export async function et_theme_builder_decorate_page_resource_slug(wp: WP, post_id: number | 'global', resource_slug: string): Promise<string> {
	if (post_id === 'global' || !wp.globals.wp_query?.is_singular) return resource_slug;
	const post_type = (await get_post(wp, post_id))?.post_type ?? '';
	if (et_theme_builder_is_layout_post_type(post_type)) {
		resource_slug += `-tb-for-${wp.globals.wp_query.posts[0]?.ID ?? 0}`;
	} else {
		const layouts = await et_theme_builder_get_template_layouts(wp);
		for (const type of et_theme_builder_get_layout_post_types()) {
			const layout = layouts?.[type as typeof ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE];
			if (!layout || !layout.override) continue;
			resource_slug += `-tb-${layout.id}`;
		}
	}
	return resource_slug;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_get_post_content_modules 4.27.6
export const et_theme_builder_get_post_content_modules = () => ['et_pb_post_content', 'et_pb_fullwidth_post_content'];

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_layout_has_post_content 4.27.6
export async function et_theme_builder_layout_has_post_content(wp: WP, layout: Layout): Promise<boolean> {
	// The layout does not override the content so post content will render.
	if (!layout.override) return true;
	if (layout.enabled) {
		const content = (await get_post(wp, layout.id))?.post_content ?? ''; // get_post_field( 'post_content', … )
		const { has_shortcode } = await import('../../../../../../../wp-includes/shortcodes');
		for (const module of et_theme_builder_get_post_content_modules()) if (has_shortcode(wp, content, module)) return true;
	}
	return false;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_overrides_layout 4.27.6
export const et_theme_builder_overrides_layout = async (wp: WP, layout: typeof ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE | typeof ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE | typeof ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE) =>
	!!(await et_theme_builder_get_template_layouts(wp))?.[layout].override;

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_get_template_settings_options_for_preloading 4.27.6
// The child options of the live and draft templates' conditions (a specific page, a category's posts, …), keyed by setting id
// (none: an empty array, as json_encode prints it).
export async function et_theme_builder_get_template_settings_options_for_preloading(wp: WP, tb_id: number): Promise<Record<string, Assoc> | []> {
	const templates = [...new Set([...await et_theme_builder_get_theme_builder_template_ids(wp, true, tb_id), ...await et_theme_builder_get_theme_builder_template_ids(wp, false, tb_id)])];
	const setting_ids: string[] = [];
	for (const template_id of templates) {
		setting_ids.push(...[...await get_post_meta_all(wp, template_id, '_et_use_on'), ...await get_post_meta_all(wp, template_id, '_et_exclude_from')].map(String));
	}
	const settings = await et_theme_builder_load_template_setting_options(wp, [...new Set(setting_ids)]);
	return Object.keys(settings).length ? settings : [];
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_load_template_setting_options 4.27.6
async function et_theme_builder_load_template_setting_options(wp: WP, setting_ids: string[]): Promise<Record<string, Assoc>> {
	const flat_parent_settings = et_theme_builder_get_flat_template_settings_options();
	const groups = new Map<string, { parent: TemplateSetting; settings: Record<string, string> }>();
	for (const setting_id of setting_ids) {
		const pieces = setting_id.split(ET_THEME_BUILDER_SETTING_SEPARATOR);
		const entity_id = pieces.slice(-1).join('');
		const parent_id = pieces.slice(0, -1).join(ET_THEME_BUILDER_SETTING_SEPARATOR) + ET_THEME_BUILDER_SETTING_SEPARATOR;
		// Top-level, invalid or unknown setting.
		const parent = flat_parent_settings.get(parent_id);
		if (!parent) continue;
		if (!groups.has(parent_id)) groups.set(parent_id, { parent, settings: {} });
		groups.get(parent_id)!.settings[setting_id] = entity_id;
	}
	let settings: Record<string, Assoc> = {};
	for (const group of groups.values()) settings = { ...settings, ...await et_theme_builder_get_template_setting_child_options(wp, group.parent, Object.values(group.settings)) };
	return settings;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_get_template_setting_child_options 4.27.6
// (the included ones, or a page of the ones matching a search; no et_theme_builder_before/after_get_template_setting_child_options
// callbacks)
// @ports wp-includes/post.php get_posts 7.2 (post_status any: not trashed or auto-drafts; newest first; a search as WP_Query's)
// @ports wp-includes/taxonomy.php get_terms 7.2 (include, search, number, offset, hide_empty false: by name)
export async function et_theme_builder_get_template_setting_child_options(wp: WP, parent: TemplateSetting, include_: (string | number)[] = [], search_ = '', page_ = 1, per_page_ = 30): Promise<Record<string, Assoc>> {
	const include = include_.map(v => intval(v));
	let search = search_, page = page_, per_page = per_page_;
	if (include.length) { search = ''; page = 1; per_page = -1; }
	page = page >= 1 ? page : 1;
	const values: Record<string, Assoc> = {};
	const child = (id: string, label: string, title: string) => { values[id] = { id, parent: parent.id, label, title, priority: parent.priority, validate: parent.validate }; };
	switch (parent.options?.type) {
		case 'post_type': {
			const { wp_query } = await import('../../../../../../../wp-includes/class-wp-query');
			const { posts } = await wp_query(wp, {
				post_type: parent.options.value, post_statuses: ['publish', 'future', 'draft', 'pending', 'private', 'inherit'], ...(include.length ? { post__in: include } : {}),
				...(search !== '' ? { s: search } : {}), orderby: 'date', order: 'DESC', posts_per_page: -1,
			});
			// (newest first; posts of the same date in the order MySQL reads them for its sort: by ID; then the page asked for)
			const sorted = [...posts].sort((a, b) => (a.post_date < b.post_date ? 1 : a.post_date > b.post_date ? -1 : a.ID - b.ID));
			for (const post of per_page < 0 ? sorted : sorted.slice((page - 1) * per_page, page * per_page)) child(parent.id + post.ID, post.post_title, post.post_name);
			break;
		}
		case 'taxonomy': {
			const { get_terms_query } = await import('../../../../../../../wp-includes/taxonomy');
			const terms = await get_terms_query(wp, {
				taxonomy: parent.options.value, ...(include.length ? { include } : {}), ...(search !== '' ? { search } : {}),
				...(per_page !== -1 ? { number: per_page, offset: (page - 1) * per_page } : {}),
			});
			for (const term of terms) child(parent.id + term.term_id, term.name, term.slug);
			break;
		}
		case 'user': {
			// @ports wp-includes/user.php get_users 7.2 (include, search, number, paged; by login: WP_User_Query's search without
			// wildcards is the exact term, in the columns its shape asks for)
			const where: string[] = ['1 = 1'], args: (string | number)[] = [];
			if (include.length) { where.push(`u.ID IN (${include.map(() => '?').join(',')})`); args.push(...include); }
			if (search !== '') {
				const lead = search.startsWith('*'), trail = search.endsWith('*');
				const term = search.replace(/^\*+/, '').replace(/\*+$/, '');
				const like = `${lead ? '%' : ''}${term.replace(/[\\%_]/g, '\\$&')}${trail ? '%' : ''}`;
				const cols = term.includes('@') ? ['user_email'] : /^\d+$/.test(term) ? ['user_login', 'ID'] : /^https?:\/\//i.test(term) ? ['user_url'] : ['user_login', 'user_url', 'user_email', 'user_nicename', 'display_name'];
				where.push(`(${cols.map(c => (c === 'ID' ? 'u.ID = ?' : `u.${c} LIKE ? ESCAPE '\\'`)).join(' OR ')})`);
				args.push(...cols.map(c => (c === 'ID' ? Number(term) : like)));
			}
			const limit = per_page > 0 ? ` LIMIT ${per_page} OFFSET ${(page - 1) * per_page}` : '';
			const { results } = await wp.db.prepare(`SELECT u.ID, u.user_login, u.display_name FROM wp_users u WHERE ${where.join(' AND ')} ORDER BY u.user_login COLLATE NOCASE ASC${limit}`)
				.bind(...args).all<{ ID: number; user_login: string; display_name: string }>();
			for (const user of results) child(parent.id + user.ID, user.display_name, user.user_login);
			break;
		}
		case 'user_role': {
			// wp_roles()->get_names(): the roles in their order, by their (translated) names
			const { wp_roles } = await import('../../../../../../../wp-includes/user');
			for (const [role, data] of Object.entries(await wp_roles(wp))) child(parent.id + role, data.name, role);
			break;
		}
	}
	return values;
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
	// Mark unreferenced layouts for trashing. (Posts of the same second in the order MySQL reads them for its sort: by ID.)
	const user = wp.user?.ID ?? 0;
	const types = post_types.map(() => '?').join(', ');
	const not_in = used_posts.length ? `AND p.ID NOT IN (${used_posts.map(() => '?').join(', ')})` : '';
	const to_mark = (await wp.db.prepare(`SELECT p.ID FROM wp_posts p WHERE p.post_type IN (${types}) ${not_in} AND ${ADMIN_STATUSES}
		AND NOT EXISTS (SELECT 1 FROM wp_postmeta m WHERE m.post_id = p.ID AND m.meta_key = ?) ORDER BY p.post_date DESC, p.ID ASC`)
		.bind(...post_types, ...used_posts, user, MARK_META_KEY).all<{ ID: number }>()).results;
	for (const { ID } of to_mark) await update_post_meta(wp, Number(ID), MARK_META_KEY, current_time_mysql()); // date( 'Y-m-d H:i:s' ): UTC
	// Trash any posts marked more than 7 days ago (up to 50 at a time). (CAST( meta_value AS DATE ) < the time a week ago.)
	const week_ago = new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 19).replace('T', ' ');
	const to_trash = (await wp.db.prepare(`SELECT p.ID FROM wp_posts p JOIN wp_postmeta m ON m.post_id = p.ID AND m.meta_key = ? WHERE p.post_type IN (${types}) AND ${ADMIN_STATUSES}
		AND date(m.meta_value) || ' 00:00:00' < ? GROUP BY p.ID ORDER BY p.post_date DESC, p.ID ASC LIMIT 50`).bind(MARK_META_KEY, ...post_types, user, week_ago).all<{ ID: number }>()).results;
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
// (a new layout of the type, published unless told otherwise, with the title and content given, which wp_insert_post() unslashes)
// @ports wp-includes/taxonomy.php wp_set_object_terms 7.2 (the layout's layout_type term "layout", made when the taxonomy has
// none: term slugs are unique per taxonomy; its count is of et_pb_layout posts, the taxonomy's object type)
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_enable_for_post 4.27.6
export async function et_theme_builder_insert_layout(wp: WP, options: { post_type: string; post_status?: string; post_title?: string; post_content?: string }): Promise<number> {
	if (!(await current_user_can(wp, 'edit_others_posts'))) throw new Error("BINA's Theme Builder: et_theme_builder_insert_layout's wp_die() is not ported yet.");
	const { post_type, post_status = 'publish', post_title = 'Theme Builder Layout', post_content } = options;
	const post_id = await tb_insert_post(wp, { post_type, post_status, post_title: wp_unslash(post_title), ...(post_content !== undefined ? { post_content: wp_unslash(post_content) } : {}) });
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

