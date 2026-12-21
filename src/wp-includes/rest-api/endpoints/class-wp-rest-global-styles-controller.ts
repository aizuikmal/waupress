// ← wp-includes/rest-api/endpoints/class-wp-rest-global-styles-controller.php
// /wp/v2/global-styles/<id>: the user's styles (Site Editor > Styles), saved as a wp_global_styles post.
// /wp/v2/global-styles/themes/<stylesheet>[/variations]: the theme's own styles and its style variations.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { WP } from '../../../wp-settings';
import { esc_html } from '../../../html';
import { current_user_can } from '../../capabilities';
import { get_post, wp_get_latest_revision_id_and_total_count, wp_update_post } from '../../post';
import { WP_Theme_JSON } from '../../class-wp-theme-json';
import { get_resolved_theme_uris, get_style_variations, merged_data, wp_clean_theme_json_cache } from '../../class-wp-theme-json-resolver';
import { wptexturize } from '../../formatting';
import { wp_json_encode } from '../../functions';
import { EDITABLE, READABLE, rest_authorization_required_code, rest_ensure_response, rest_error, rest_url, route, type WP_REST_Request, type WP_REST_Response } from '../../rest-api';

const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length ? v : {});

// @ports wp-includes/rest-api/endpoints/class-wp-rest-global-styles-controller.php WP_REST_Global_Styles_Controller::get_post 7.2
async function get_global_styles_post(wp: WP, id: unknown) {
	const n = Number(id);
	const post = n > 0 ? await get_post(wp, n) : null;
	return post && post.post_type === 'wp_global_styles' ? post : null;
}
const not_found = () => rest_error('rest_global_styles_not_found', 'No global styles config exists with that ID.', 404);

// @ports wp-includes/rest-api/endpoints/class-wp-rest-global-styles-controller.php WP_REST_Global_Styles_Controller::prepare_item_for_response 7.2
async function prepare_item_for_response(wp: WP, post: { ID: number; post_title: string; post_content: string; post_type: string }, context: string): Promise<WP_REST_Response> {
	let raw: any = null;
	try { raw = JSON.parse(post.post_content); } catch { /* not JSON */ }
	const is_user = raw?.isGlobalStylesUserThemeJSON === true;
	let config: any = {};
	let theme_json: WP_Theme_JSON | null = null;
	if (is_user) {
		theme_json = new WP_Theme_JSON(raw, 'custom', wp.theme_json.env);
		config = theme_json.get_raw_data();
	}
	// The title as written: no "Protected:" or "Private:" (protected_title_format).
	const title: Record<string, string> = { raw: post.post_title, rendered: wptexturize(post.post_title).trim() };
	if (context !== 'edit') delete title.raw;
	const data = { id: post.ID, title, settings: is_user ? obj(config.settings) : {}, styles: is_user ? obj(config.styles) : {} };
	const res = rest_ensure_response(data);
	const self = rest_url(wp, `wp/v2/global-styles/${post.ID}`);
	const { count } = await wp_get_latest_revision_id_and_total_count(wp, post.ID);
	res.links = {
		self: [{ href: self }],
		about: [{ href: rest_url(wp, 'wp/v2/types/wp_global_styles') }],
		'version-history': [{ href: `${self}/revisions`, count }],
	};
	if (theme_json) {
		const uris = get_resolved_theme_uris(theme_json, wp.theme_json.src);
		if (uris.length) res.links['https://api.w.org/theme-file'] = uris;
	}
	// get_available_actions
	if (await current_user_can(wp, 'edit_theme_options')) res.links['https://api.w.org/action-publish'] = [{ href: self }];
	if (await current_user_can(wp, 'edit_css')) res.links['https://api.w.org/action-edit-css'] = [{ href: self }];
	return res;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-global-styles-controller.php WP_REST_Global_Styles_Controller::get_item 7.2
async function get_item(wp: WP, req: WP_REST_Request) {
	const post = await get_global_styles_post(wp, req.params.id);
	return post ? prepare_item_for_response(wp, post, String(req.params.context ?? 'view')) : not_found();
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-global-styles-controller.php WP_REST_Global_Styles_Controller::validate_custom_css 7.2
function validate_custom_css(css: unknown): WP_REST_Response | null {
	if (typeof css !== 'string') return rest_error('rest_custom_css_invalid_type', 'CSS must be a string.', 400);
	for (let at = css.indexOf('<'); at >= 0; at = css.indexOf('<', at + 1)) {
		const remaining = css.length - at;
		if (css.slice(at, at + Math.min(7, remaining)).toLowerCase() !== '</style'.slice(0, Math.min(7, remaining))) continue;
		if (remaining < 8) return rest_error('rest_custom_css_illegal_markup', `The CSS must not end in "${esc_html(css.slice(at))}".`, 400);
		if (' \t\f\r\n/>'.includes(css[at + 7])) return rest_error('rest_custom_css_illegal_markup', 'The CSS must not contain "</style".', 400);
	}
	return null;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-global-styles-controller.php WP_REST_Global_Styles_Controller::prepare_item_for_database 7.2
// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::update_item 7.2 (global styles)
async function update_item(wp: WP, req: WP_REST_Request) {
	const post = await get_global_styles_post(wp, req.params.id);
	if (!post) return not_found();
	let existing: any = {};
	try { existing = JSON.parse(post.post_content); } catch { existing = {}; }
	if (!existing?.isGlobalStylesUserThemeJSON) existing = {};
	const changes: { post_content?: string; post_title?: string } = {};
	const p = req.params as Record<string, any>;
	if (p.styles !== undefined || p.settings !== undefined) {
		const config: any = {};
		if (p.styles !== undefined) {
			if (p.styles?.css !== undefined) {
				const error = validate_custom_css(p.styles.css);
				if (error) return error;
			}
			config.styles = p.styles;
		} else if (existing.styles !== undefined) config.styles = existing.styles;
		if (p.settings !== undefined) config.settings = p.settings;
		else if (existing.settings !== undefined) config.settings = existing.settings;
		config.isGlobalStylesUserThemeJSON = true;
		config.version = WP_Theme_JSON.LATEST_SCHEMA;
		changes.post_content = wp_json_encode(config, { unescaped_slashes: true, hex_tag: true, hex_amp: true });
	}
	if (p.title !== undefined) {
		if (typeof p.title === 'string') changes.post_title = p.title;
		else if (p.title?.raw) changes.post_title = String(p.title.raw);
	}
	await wp_update_post(wp, post.ID, changes);
	wp_clean_theme_json_cache(wp);
	return prepare_item_for_response(wp, (await get_post(wp, post.ID))!, 'edit');
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-global-styles-controller.php WP_REST_Global_Styles_Controller::get_theme_item 7.2
async function get_theme_item(wp: WP, req: WP_REST_Request) {
	const stylesheet = decodeURIComponent(String(req.params.stylesheet));
	if (stylesheet !== wp.theme_json.src.slug) return rest_error('rest_theme_not_found', 'Theme not found.', 404);
	const theme = merged_data(wp.theme_json, 'theme');
	const res = rest_ensure_response({ settings: theme.get_settings(), styles: theme.get_raw_data().styles ?? [] });
	res.links = { self: [{ href: rest_url(wp, `wp/v2/global-styles/themes/${req.params.stylesheet}`) }] };
	const uris = get_resolved_theme_uris(theme, wp.theme_json.src);
	if (uris.length) res.links['https://api.w.org/theme-file'] = uris;
	return res;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-global-styles-controller.php WP_REST_Global_Styles_Controller::get_theme_items 7.2
async function get_theme_items(wp: WP, req: WP_REST_Request) {
	if (String(req.params.stylesheet) !== wp.theme_json.src.slug) return rest_error('rest_theme_not_found', 'Theme not found.', 404);
	const out = get_style_variations(wp.theme_json.src, wp.theme_json.env).map(variation => {
		const uris = get_resolved_theme_uris(new WP_Theme_JSON(variation, 'theme', wp.theme_json.env), wp.theme_json.src);
		return uris.length ? { ...variation, _links: { 'https://api.w.org/theme-file': uris } } : variation;
	});
	return rest_ensure_response(out);
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-global-styles-controller.php WP_REST_Global_Styles_Controller::get_item_permissions_check 7.2
async function permission(wp: WP, req: WP_REST_Request) {
	const post = await get_global_styles_post(wp, req.params.id);
	if (!post) return not_found();
	if (req.params.context === 'edit' && !(await current_user_can(wp, 'edit_theme_options'))) return rest_error('rest_forbidden_context', 'Sorry, you are not allowed to edit this global style.', rest_authorization_required_code(wp));
	return true as const;
}
// @ports wp-includes/rest-api/endpoints/class-wp-rest-global-styles-controller.php WP_REST_Global_Styles_Controller::update_item_permissions_check 7.2
async function edit_permission(wp: WP, req: WP_REST_Request) {
	const post = await get_global_styles_post(wp, req.params.id);
	if (!post) return not_found();
	return (await current_user_can(wp, 'edit_theme_options')) ? true as const : rest_error('rest_cannot_edit', 'Sorry, you are not allowed to edit this global style.', rest_authorization_required_code(wp));
}
// @ports wp-includes/rest-api/endpoints/class-wp-rest-global-styles-controller.php WP_REST_Global_Styles_Controller::get_theme_item_permissions_check 7.2
const theme_permission = async (wp: WP) =>
	(await current_user_can(wp, 'edit_posts')) || (await current_user_can(wp, 'edit_pages')) || (await current_user_can(wp, 'edit_theme_options'))
		? true as const : rest_error('rest_cannot_read_global_styles', 'Sorry, you are not allowed to access the global styles on this site.', rest_authorization_required_code(wp));

// @ports wp-includes/rest-api/endpoints/class-wp-rest-global-styles-revisions-controller.php WP_REST_Global_Styles_Revisions_Controller::prepare_item_for_response 7.2
async function prepare_revision(wp: WP, rev: { ID: number; post_content: string; post_author: number; post_date: string; post_date_gmt: string; post_modified: string; post_modified_gmt: string }, parent: number): Promise<WP_REST_Response | null> {
	let config: any = null;
	try { config = JSON.parse(rev.post_content); } catch { /* not JSON */ }
	if (!config?.isGlobalStylesUserThemeJSON) return null;
	const data: Record<string, unknown> = {};
	let theme_json: WP_Theme_JSON | null = null;
	if (Object.keys(config.styles ?? {}).length || Object.keys(config.settings ?? {}).length) {
		theme_json = new WP_Theme_JSON(config, 'custom', wp.theme_json.env);
		const raw = theme_json.get_raw_data();
		data.settings = obj(raw.settings);
		data.styles = obj(raw.styles);
	}
	const date = (gmt: string, local?: string) => (gmt === '0000-00-00 00:00:00' ? null : (local ?? gmt).replace(' ', 'T'));
	Object.assign(data, { author: Number(rev.post_author), date: date(rev.post_date_gmt, rev.post_date), date_gmt: date(rev.post_date_gmt), id: rev.ID,
		modified: date(rev.post_modified_gmt, rev.post_modified), modified_gmt: date(rev.post_modified_gmt), parent });
	const res = rest_ensure_response(data);
	if (theme_json) {
		const uris = get_resolved_theme_uris(theme_json, wp.theme_json.src);
		if (uris.length) res.links = { 'https://api.w.org/theme-file': uris };
	}
	return res;
}
// @ports wp-includes/rest-api/endpoints/class-wp-rest-global-styles-revisions-controller.php WP_REST_Global_Styles_Revisions_Controller::get_items 7.2
async function get_revisions(wp: WP, req: WP_REST_Request) {
	const parent = await get_global_styles_post(wp, req.params.parent);
	if (!parent) return rest_error('rest_post_invalid_parent', 'Invalid post parent ID.', 404);
	try { if (!JSON.parse(parent.post_content)?.isGlobalStylesUserThemeJSON) throw 0; } catch { return not_found(); }
	const per_page = req.params.per_page !== undefined ? Math.max(1, Number(req.params.per_page)) : -1;
	const page = Number(req.params.page) || 1, offset = Number(req.params.offset) || 0;
	const rows = (await wp.db.prepare("SELECT * FROM wp_posts WHERE post_parent = ? AND post_type = 'revision' AND post_status = 'inherit' ORDER BY post_date DESC, ID DESC").bind(parent.ID).all<any>()).results;
	const total = rows.length;
	const max_pages = per_page > 0 ? Math.ceil(total / per_page) : (total > 0 ? 1 : 0);
	if (total > 0 && offset >= total && offset) return rest_error('rest_revision_invalid_offset_number', 'The offset number requested is larger than or equal to the number of available revisions.', 400);
	if (total > 0 && !offset && page > max_pages) return rest_error('rest_revision_invalid_page_number', 'The page number requested is larger than the number of pages available.', 400);
	const slice = per_page > 0 ? rows.slice(offset || (page - 1) * per_page, (offset || (page - 1) * per_page) + per_page) : rows;
	const out: WP_REST_Response[] = [];
	for (const r of slice) { const item = await prepare_revision(wp, r, parent.ID); if (item) out.push(item); }
	return rest_ensure_response(out, { 'X-WP-Total': total, 'X-WP-TotalPages': max_pages });
}
const revisions_permission = async (wp: WP, req: WP_REST_Request) => {
	const parent = await get_global_styles_post(wp, req.params.parent);
	if (!parent) return rest_error('rest_post_invalid_parent', 'Invalid post parent ID.', 404);
	return (await current_user_can(wp, 'edit_theme_options')) ? true as const : rest_error('rest_cannot_read', 'Sorry, you are not allowed to view revisions for this global style.', rest_authorization_required_code(wp));
};

export const routes = [
	route('/wp/v2/global-styles/(?P<parent>[\\d]+)/revisions', { methods: READABLE, callback: get_revisions, permission: revisions_permission }),
	route('/wp/v2/global-styles/themes/(?P<stylesheet>[\\/\\s%\\w\\.\\(\\)\\[\\]\\@_\\-]+)/variations', { methods: READABLE, callback: get_theme_items, permission: theme_permission }),
	route('/wp/v2/global-styles/themes/(?P<stylesheet>[^\\/:<>\\*\\?"\\|]+(?:\\/[^\\/:<>\\*\\?"\\|]+)?)', { methods: READABLE, callback: get_theme_item, permission: theme_permission }),
	route('/wp/v2/global-styles/(?P<id>[\\/\\d+]+)', { methods: READABLE, callback: get_item, permission }, { methods: EDITABLE, callback: update_item, permission: edit_permission }),
];
