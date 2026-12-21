// ← wp-includes/rest-api/endpoints/class-wp-rest-templates-controller.php
// /wp/v2/templates and /wp/v2/template-parts: the theme's templates (its files, or the user's saved copies),
// read, saved as wp_template / wp_template_part posts, reset to the theme file, and the template a slug falls back to.
import type { WP } from '../../../wp-settings';
import { current_user_can } from '../../capabilities';
import { _filter_block_template_part_area, get_block_file_template, get_block_template, get_block_templates, get_template_hierarchy, type WP_Block_Template } from '../../block-template-utils';
import { resolve_block_template } from '../../block-template';
import { block_version } from '../../post-template';
import { wp_delete_post, wp_get_latest_revision_id_and_total_count, wp_insert_post, wp_trash_post, wp_update_post, type PostInsert } from '../../post';
import { resolve_pattern_blocks } from '../../blocks/pattern';
import { parse_blocks } from '../../class-wp-block-parser';
import { serialize_blocks } from '../../blocks';
import { wptexturize } from '../../formatting';
import { get_user_by } from '../../user';
import manifest from '../../themes.json' with { type: 'json' };
import { CREATABLE, DELETABLE, EDITABLE, READABLE, mysql_to_rfc3339, rest_authorization_required_code, rest_ensure_response, rest_error, rest_url, route, type WP_REST_Request, type WP_REST_Response } from '../../rest-api';

type Kind = 'wp_template' | 'wp_template_part';
const BASE: Record<Kind, string> = { wp_template: 'templates', wp_template_part: 'template-parts' };
const THEMES = manifest.themes as unknown as Record<string, { headers: { Name: string } }>;

// @ports wp-includes/rest-api/endpoints/class-wp-rest-templates-controller.php WP_REST_Templates_Controller::_sanitize_template_id 7.2
export function _sanitize_template_id(raw: string): string {
	const id = decodeURIComponent(raw);
	const last = id.lastIndexOf('/');
	if (last < 0) return id;
	if (id[last - 1] === '/') return id;
	return `${id.slice(0, last)}/${id.slice(last)}`;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-templates-controller.php WP_REST_Templates_Controller::get_wp_templates_original_source_field 7.2
function original_source(t: WP_Block_Template): string {
	if (t.has_theme_file && (t.origin === 'theme' || (!t.origin && ['theme', 'custom'].includes(t.source)))) return 'theme';
	if (t.origin === 'plugin') return 'plugin';
	if (!t.has_theme_file && t.source === 'custom' && !t.author) return 'site';
	return 'user';
}
// @ports wp-includes/rest-api/endpoints/class-wp-rest-templates-controller.php WP_REST_Templates_Controller::get_wp_templates_author_text_field 7.2
async function author_text(wp: WP, t: WP_Block_Template): Promise<string> {
	switch (original_source(t)) {
		case 'theme': return THEMES[t.theme]?.headers.Name || t.theme;
		case 'plugin': return t.plugin ?? t.theme;
		case 'site': return wp.options.get('blogname') ?? '';
		case 'user': return (await get_user_by(wp.db, 'id', Number(t.author)))?.display_name ?? 'Unknown author';
	}
	return '';
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-templates-controller.php WP_REST_Templates_Controller::prepare_item_for_response 7.2
async function prepare_item_for_response(wp: WP, kind: Kind, item: WP_Block_Template, context: string): Promise<WP_REST_Response> {
	const content = serialize_blocks(resolve_pattern_blocks(wp, parse_blocks(item.content)));
	const t = { ...item, content };
	const data: Record<string, unknown> = {
		id: t.id, theme: t.theme, content: context === 'edit' ? { raw: t.content, block_version: block_version(t.content) } : context === 'embed' ? {} : { raw: t.content },
		slug: t.slug, source: t.source, origin: t.origin, type: t.type, description: t.description,
		// the_title filters for a saved template (wptexturize, convert_chars, trim).
		title: { raw: t.title, rendered: t.wp_id ? wptexturize(t.title).replace(/&(?![a-zA-Z#][a-zA-Z0-9]*;)/g, '&#038;').trim() : t.title },
		status: t.status, wp_id: Number(t.wp_id ?? 0), has_theme_file: !!t.has_theme_file,
	};
	if (t.type === 'wp_template') data.is_custom = t.is_custom;
	data.author = Number(t.author ?? 0);
	if (t.type === 'wp_template_part') data.area = t.area;
	if (context !== 'embed') {
		data.modified = t.modified ? mysql_to_rfc3339(t.modified) : null;
		data.date = t.date ? mysql_to_rfc3339(t.date) : null;
	}
	data.author_text = await author_text(wp, t);
	data.original_source = original_source(t);
	const res = rest_ensure_response(data);
	// prepare_links
	const self = rest_url(wp, `/wp/v2/${BASE[kind]}/${t.id}`);
	res.links = { self: [{ href: self }], collection: [{ href: rest_url(wp, `wp/v2/${BASE[kind]}`) }], about: [{ href: rest_url(wp, `wp/v2/types/${kind}`) }] };
	if (t.wp_id) {
		const { latest_id, count } = await wp_get_latest_revision_id_and_total_count(wp, t.wp_id);
		const revisions = rest_url(wp, `/wp/v2/${BASE[kind]}/${t.id}/revisions`);
		res.links['version-history'] = [{ href: revisions, count }];
		if (count > 0) res.links['predecessor-version'] = [{ href: `${revisions}/${latest_id}`, id: latest_id }];
	}
	// get_available_actions
	if (await current_user_can(wp, 'edit_theme_options')) res.links['https://api.w.org/action-publish'] = [{ href: self }];
	if (await current_user_can(wp, 'unfiltered_html')) res.links['https://api.w.org/action-unfiltered-html'] = [{ href: self }];
	return res;
}

const context_of = (req: WP_REST_Request) => String(req.params.context ?? 'view');
const not_found = () => rest_error('rest_template_not_found', 'No templates exist with that id.', 404);

// @ports wp-includes/rest-api/endpoints/class-wp-rest-templates-controller.php WP_REST_Templates_Controller::get_items 7.2
const get_items = (kind: Kind) => async (wp: WP, req: WP_REST_Request) => {
	const query: { wp_id?: number; area?: string; post_type?: string } = {};
	if (req.params.wp_id !== undefined) query.wp_id = Number(req.params.wp_id);
	if (req.params.area !== undefined) query.area = String(req.params.area);
	if (req.params.post_type !== undefined) query.post_type = String(req.params.post_type);
	const out: WP_REST_Response[] = [];
	for (const t of await get_block_templates(wp, query, kind)) out.push(await prepare_item_for_response(wp, kind, t, context_of(req)));
	return rest_ensure_response(out);
};

// @ports wp-includes/rest-api/endpoints/class-wp-rest-templates-controller.php WP_REST_Templates_Controller::get_item 7.2
const get_item = (kind: Kind) => async (wp: WP, req: WP_REST_Request) => {
	const id = _sanitize_template_id(String(req.params.id));
	const t = req.params.source === 'theme' || req.params.source === 'plugin' ? await get_block_file_template(wp, id, kind) : await get_block_template(wp, id, kind);
	return t ? prepare_item_for_response(wp, kind, t, context_of(req)) : not_found();
};

// @ports wp-includes/rest-api/endpoints/class-wp-rest-templates-controller.php WP_REST_Templates_Controller::prepare_item_for_database 7.2
async function prepare_item_for_database(wp: WP, kind: Kind, req: WP_REST_Request): Promise<{ insert?: PostInsert; update?: { ID: number; post_content?: string; post_title?: string; post_excerpt?: string; post_author?: number; area?: string } } | WP_REST_Response> {
	const p = req.params as Record<string, unknown>;
	const template = p.id ? await get_block_template(wp, _sanitize_template_id(String(p.id)), kind) : null;
	const content = typeof p.content === 'string' ? p.content : (p.content as { raw?: string } | undefined)?.raw;
	const title = typeof p.title === 'string' ? p.title : (p.title as { raw?: string } | undefined)?.raw || undefined;
	let area: string | undefined;
	if (kind === 'wp_template_part') {
		if (p.area !== undefined) area = _filter_block_template_part_area(String(p.area));
		else if (template && template.source !== 'custom' && template.area) area = _filter_block_template_part_area(template.area);
		else if (!template?.area) area = 'uncategorized';
	}
	const author = p.author ? Number(p.author) : undefined;
	if (!template || template.source !== 'custom') {
		const insert: PostInsert = {
			post_type: kind, post_status: 'publish', post_name: template?.slug,
			tax_input: { wp_theme: template ? template.theme : String(p.theme ?? wp.options.get('stylesheet') ?? '') },
			post_content: content ?? template?.content, post_title: title ?? (template ? template.title : undefined),
			post_excerpt: p.description !== undefined ? String(p.description) : template?.description,
			post_author: author,
		};
		if (template) insert.meta_input = { origin: template.source };
		if (kind === 'wp_template' && p.is_wp_suggestion !== undefined) insert.meta_input = { is_wp_suggestion: p.is_wp_suggestion ? '1' : '' };
		if (area !== undefined) insert.tax_input!.wp_template_part_area = area;
		return { insert };
	}
	return { update: { ID: template.wp_id!, post_content: content, post_title: title, post_excerpt: p.description !== undefined ? String(p.description) : undefined, post_author: author, area } };
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-templates-controller.php WP_REST_Templates_Controller::update_item 7.2
const update_item = (kind: Kind) => async (wp: WP, req: WP_REST_Request) => {
	const id = _sanitize_template_id(String(req.params.id));
	let template = await get_block_template(wp, id, kind);
	if (!template) return not_found();
	// Back to the theme's file: the saved copy goes.
	if (req.params.source === 'theme') {
		if (template.wp_id) await wp_delete_post(wp, template.wp_id);
		template = await get_block_template(wp, id, kind);
		return prepare_item_for_response(wp, kind, template!, 'edit');
	}
	const changes = await prepare_item_for_database(wp, kind, { ...req, params: { ...req.params, id } });
	if ('status' in changes) return changes;
	if (changes.update) {
		const { ID, area, ...fields } = changes.update;
		await wp_update_post(wp, ID, { ...fields, post_status: 'publish' });
		if (area !== undefined && kind === 'wp_template_part') await set_area(wp, ID, area);
	} else await wp_insert_post(wp, changes.insert!);
	template = await get_block_template(wp, id, kind);
	return prepare_item_for_response(wp, kind, template!, 'edit');
};

// The part's area term (wp_template_part_area), replacing the old one.
async function set_area(wp: WP, id: number, area: string) {
	const old = await wp.db.prepare("SELECT r.term_taxonomy_id tt FROM wp_term_relationships r JOIN wp_term_taxonomy x ON x.term_taxonomy_id = r.term_taxonomy_id WHERE r.object_id = ? AND x.taxonomy = 'wp_template_part_area'").bind(id).first<{ tt: number }>();
	let term = await wp.db.prepare("SELECT tt.term_taxonomy_id tt FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = 'wp_template_part_area' AND t.name = ?").bind(area).first<{ tt: number }>();
	if (old && term && old.tt === term.tt) return;
	if (old) await wp.db.prepare('DELETE FROM wp_term_relationships WHERE object_id = ? AND term_taxonomy_id = ?').bind(id, old.tt).run();
	if (!term) {
		const t = await wp.db.prepare('INSERT INTO wp_terms (name, slug, term_group) VALUES (?, ?, 0)').bind(area, area).run();
		const tt = await wp.db.prepare("INSERT INTO wp_term_taxonomy (term_id, taxonomy, description, parent, count) VALUES (?, 'wp_template_part_area', '', 0, 0)").bind(t.meta.last_row_id).run();
		term = { tt: tt.meta.last_row_id };
	}
	await wp.db.prepare('INSERT INTO wp_term_relationships (object_id, term_taxonomy_id, term_order) VALUES (?, ?, 0)').bind(id, term.tt).run();
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-templates-controller.php WP_REST_Templates_Controller::create_item 7.2
const create_item = (kind: Kind) => async (wp: WP, req: WP_REST_Request) => {
	const { id: _id, ...params } = req.params;
	const changes = await prepare_item_for_database(wp, kind, { ...req, params });
	if ('status' in changes) return changes;
	const post_id = await wp_insert_post(wp, { ...changes.insert!, post_name: String(req.params.slug ?? '') });
	const [created] = await get_block_templates(wp, { wp_id: post_id }, kind);
	if (!created) return rest_error('rest_template_insert_error', 'No templates exist with that id.', 400);
	const template = await get_block_template(wp, created.id, kind);
	const res = await prepare_item_for_response(wp, kind, template!, context_of(req));
	res.status = 201;
	res.headers = { ...res.headers, Location: rest_url(wp, `wp/v2/${BASE[kind]}/${template!.id}`) };
	return res;
};

// @ports wp-includes/rest-api/endpoints/class-wp-rest-templates-controller.php WP_REST_Templates_Controller::delete_item 7.2
const delete_item = (kind: Kind) => async (wp: WP, req: WP_REST_Request) => {
	const template = await get_block_template(wp, _sanitize_template_id(String(req.params.id)), kind);
	if (!template) return not_found();
	if (template.source !== 'custom') return rest_error('rest_invalid_template', "Templates based on theme files can't be removed.", 400);
	const force = req.params.force === true || req.params.force === 'true' || req.params.force === '1';
	if (force) {
		const previous = await prepare_item_for_response(wp, kind, template, 'edit');
		if (!(await wp_delete_post(wp, template.wp_id!))) return rest_error('rest_cannot_delete', 'The template cannot be deleted.', 500);
		const { response_to_data } = await import('../class-wp-rest-server');
		return rest_ensure_response({ deleted: true, previous: await response_to_data(wp, previous) });
	}
	if (template.status === 'trash') return rest_error('rest_template_already_trashed', 'The template has already been deleted.', 410);
	if (!(await wp_trash_post(wp, template.wp_id!))) return rest_error('rest_cannot_delete', 'The template cannot be deleted.', 500);
	return prepare_item_for_response(wp, kind, { ...template, status: 'trash' }, 'edit');
};

// @ports wp-includes/rest-api/endpoints/class-wp-rest-templates-controller.php WP_REST_Templates_Controller::get_template_fallback 7.2
const get_template_fallback = (kind: Kind) => async (wp: WP, req: WP_REST_Request) => {
	const slug = String(req.params.slug ?? '');
	const hierarchy = get_template_hierarchy(slug, req.params.is_custom === true || req.params.is_custom === 'true', String(req.params.template_prefix ?? ''));
	let fallback: WP_Block_Template | null = null;
	do {
		fallback = await resolve_block_template(wp, slug, hierarchy);
		hierarchy.shift();
	} while (hierarchy.length && !fallback?.content);
	return fallback ? prepare_item_for_response(wp, kind, fallback, context_of(req)) : rest_ensure_response({});
};

// @ports wp-includes/rest-api/endpoints/class-wp-rest-templates-controller.php WP_REST_Templates_Controller::get_items_permissions_check 7.2
const read_permission = async (wp: WP) =>
	(await current_user_can(wp, 'edit_posts')) || (await current_user_can(wp, 'edit_pages')) || (await current_user_can(wp, 'edit_theme_options'))
		? true as const : rest_error('rest_cannot_manage_templates', 'Sorry, you are not allowed to access the templates on this site.', rest_authorization_required_code(wp));
// @ports wp-includes/rest-api/endpoints/class-wp-rest-templates-controller.php WP_REST_Templates_Controller::permissions_check 7.2
const edit_permission = async (wp: WP) =>
	(await current_user_can(wp, 'edit_theme_options')) ? true as const : rest_error('rest_cannot_manage_templates', 'Sorry, you are not allowed to access the templates on this site.', rest_authorization_required_code(wp));

const routes_for = (kind: Kind) => [
	route(`/wp/v2/${BASE[kind]}/lookup`, { methods: READABLE, callback: get_template_fallback(kind), permission: read_permission }),
	route(`/wp/v2/${BASE[kind]}`, { methods: READABLE, callback: get_items(kind), permission: read_permission }, { methods: CREATABLE, callback: create_item(kind), permission: edit_permission }),
	route(`/wp/v2/${BASE[kind]}/(?P<id>([^\\/:<>\\*\\?"\\|]+(?:\\/[^\\/:<>\\*\\?"\\|]+)?)[\\/\\w%-]+)`,
		{ methods: READABLE, callback: get_item(kind), permission: read_permission },
		{ methods: EDITABLE, callback: update_item(kind), permission: edit_permission },
		{ methods: DELETABLE, callback: delete_item(kind), permission: edit_permission }),
];
export const routes = [...routes_for('wp_template'), ...routes_for('wp_template_part')];
