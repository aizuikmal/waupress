// ← wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php: the Theme Builder app's ajax actions
// (wp_ajax_et_theme_builder_api_* and the library's). Ported: what the app calls to make a template with a layout and save it
// (create a layout, its builder URL, save live or draft, drop the draft, the library's terms), and its local library (13h): a
// template or the whole set saved to it, its items listed, used, renamed, favorited, trashed, restored, deleted, duplicated,
// their categories and tags, a set's templates, the library item editor's save and its interim posts trashed; a layout duplicated,
// a condition's children searched, the reset. The rest (export and import, Divi Cloud's) throw "not ported yet".
// Loaded by admin.ts when an action runs (its own hooks are added there, so this module adds none).
import type { WP } from '../../../../../../../wp-settings';
import type { ThemeAjaxRequest } from '../../../../../../../wp-admin/admin-ajax';
import type { PhpValue } from '../../../../../../../php';
import { current_user_can } from '../../../../../../../wp-includes/capabilities';
import { sanitize_text_field } from '../../../../../../../wp-includes/formatting';
import { get_permalink } from '../../../../../../../wp-includes/link-template';
import { delete_option, update_option } from '../../../../../../../wp-includes/option';
import { wp_verify_nonce } from '../../../../../../../wp-includes/pluggable';
import { add_post_meta, delete_post_meta, get_post, get_post_meta, update_post_meta } from '../../../../../../../wp-includes/post';
import { et_pb_is_allowed } from '../../core';
import { php_json } from '../../../../core/functions';
import {
	array_get, et_theme_builder_get_terms, et_theme_builder_get_theme_builder_post_id, et_theme_builder_get_valid_layout_post_type, et_theme_builder_insert_layout,
	et_theme_builder_store_template, et_theme_builder_trash_draft_and_unused_posts, get_post_meta_all, intval, php_values, is_numeric, tb_post_permalink, TB_POST_TYPES,
} from './theme-builder';

// @ports wp-includes/functions.php wp_send_json 7.2 (wp_json_encode with no flags: "/" and non-ASCII escaped; the shapes are
// the caller's: a JS array prints as PHP's list, an object as PHP's object, empty or not, a Map as a PHP array: php_json)
function wp_send_json(r: ThemeAjaxRequest, response: unknown): string {
	r.died = { status: 200, json: true };
	return php_json(response);
}
// @ports wp-includes/functions.php wp_send_json_success 7.2
const wp_send_json_success = (r: ThemeAjaxRequest, data?: unknown) => wp_send_json(r, data === undefined ? { success: true } : { success: true, data });
// @ports wp-includes/functions.php wp_send_json_error 7.2
const wp_send_json_error = (r: ThemeAjaxRequest, data?: unknown) => wp_send_json(r, data === undefined ? { success: false } : { success: false, data });

const str = (v: PhpValue | undefined) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const php_empty = (v: PhpValue | undefined) => v === undefined || v === null || v === '' || v === '0' || v === false || (typeof v === 'object' && !php_values(v).length);

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_security_check 4.27.6
// @ports wp-content/themes/Divi/core/functions.php et_core_security_check 4.27.6 (the nonce under `nonce`)
// @ports wp-content/themes/Divi/core/functions.php et_core_die 4.27.6 (in ajax: wp_send_json_error( array( 'error' => 'Configuration Error' ) ))
// null when the checks pass, else the answer.
async function et_builder_security_check(wp: WP, r: ThemeAjaxRequest, nonce_action: string, nonce_location: '_POST' | '_GET' = '_POST', user_can = 'edit_others_posts'): Promise<string | null> {
	const die = () => wp_send_json_error(r, { error: 'Configuration Error' });
	if (!(await et_pb_is_allowed(wp, 'theme_builder'))) return die();
	const nonce: PhpValue | undefined = nonce_location === '_POST' ? r.post.nonce : r.get.get('nonce') ?? undefined;
	if (php_empty(nonce) || !(await current_user_can(wp, user_can))) return die();
	if (!wp_verify_nonce(wp, typeof nonce === 'string' ? nonce : null, nonce_action)) return die();
	return null;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_api_create_layout 4.27.6
export async function et_theme_builder_api_create_layout(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_api_create_layout');
	if (denied !== null) return denied;
	const layout_type = r.post.layout_type !== undefined ? sanitize_text_field(str(r.post.layout_type)) : '';
	const post_type = et_theme_builder_get_valid_layout_post_type(layout_type);
	if (post_type === '') return wp_send_json_error(r, { message: `Invalid layout type: ${layout_type}` });
	const post_id = await et_theme_builder_insert_layout(wp, { post_type });
	return wp_send_json_success(r, { id: post_id });
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_api_duplicate_layout 4.27.6
// (the copy as et_theme_builder_insert_layout makes it from the layout's status, title and content, then its builder meta)
export async function et_theme_builder_api_duplicate_layout(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_api_duplicate_layout');
	if (denied !== null) return denied;
	const layout_type = r.post.layout_type !== undefined ? sanitize_text_field(str(r.post.layout_type)) : '';
	const post_type = et_theme_builder_get_valid_layout_post_type(layout_type);
	const layout_id = r.post.layout_id !== undefined ? intval(r.post.layout_id) : 0;
	const layout = layout_id ? await get_post(wp, layout_id) : null;
	if (!layout) return wp_send_json_error(r, { message: 'Failed to duplicate layout.' });
	const post_id = await et_theme_builder_insert_layout(wp, {
		post_type: post_type !== '' ? post_type : layout.post_type, post_status: layout.post_status, post_title: layout.post_title, post_content: layout.post_content,
	});
	const { et_core_get_post_builder_meta } = await import('../../../../core/functions');
	const { maybe_unserialize } = await import('../../../../../../../php');
	const { wp_unslash } = await import('../../../../../../../wp-includes/formatting');
	for (const entry of await et_core_get_post_builder_meta(wp, layout_id)) {
		// (update_post_meta() serializes a serialized value again: not ported)
		if (maybe_unserialize(entry.value) !== entry.value) throw new Error("BINA's Theme Builder: duplicating a layout's serialized builder meta (serialized again by update_post_meta) is not ported yet.");
		await update_post_meta(wp, post_id, entry.key, wp_unslash(entry.value));
	}
	return wp_send_json_success(r, { id: post_id });
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_api_get_layout_url 4.27.6
// @ports wp-content/themes/Divi/includes/builder/core.php et_fb_get_builder_url 4.27.6 (the Visual Builder's: et_fb, PageSpeed)
// (the reference is plain http: set_url_scheme leaves it)
export async function et_theme_builder_api_get_layout_url(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_api_get_layout_url');
	if (denied !== null) return denied;
	const layout_id = r.post.layout_id !== undefined ? intval(r.post.layout_id) : 0;
	const layout = layout_id ? await get_post(wp, layout_id) : null;
	if (!layout) return wp_send_json_error(r, { message: 'Failed to load layout.' });
	let url: string;
	if (TB_POST_TYPES.includes(layout.post_type)) url = tb_post_permalink(wp, layout);
	else if (layout.post_type === 'post' || layout.post_type === 'page') url = get_permalink(wp, layout);
	else throw new Error(`BINA's Theme Builder layout URL of a ${layout.post_type} is not ported yet.`);
	const add = (u: string, q: string) => `${u}${u.includes('?') ? '&' : '?'}${q}`; // add_query_arg
	return wp_send_json_success(r, { editUrl: add(add(url, 'et_fb=1&PageSpeed=off'), 'et_tb=1') });
}

type Affected = { raw: PhpValue; normalized: number; new_post_id: PhpValue };

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_api_save 4.27.6 (the
// posted values are not slashed here: wp_unslash leaves them; ET_Core_PageResource::save_post_cb is not hooked here, so its
// removal for the save changes nothing; the library item editor's save goes to its interim Theme Builder post, then into the item)
export async function et_theme_builder_api_save(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_api_save');
	if (denied !== null) return denied;
	const live = array_get(r.post, 'live', '0') === '1';
	const last_request = array_get(r.post, 'last_request', '1') === '1';
	const templates = array_get(r.post, 'templates', []);
	const processed_templates = php_values(array_get(r.post, 'processed_templates', [])) as PhpValue[];
	const library_tb_id = intval(array_get(r.post, 'library_theme_builder_id', 0));
	const library_item_id = intval(array_get(r.post, 'library_item_id', 0));
	const theme_builder_id = library_tb_id ? library_tb_id : await et_theme_builder_get_theme_builder_post_id(wp, live, true);
	let has_default = array_get(r.post, 'hasDefault', '0') === '1';
	const updated_ids = new Map<string, PhpValue>();

	// Populate the templates (keyed by id, or unsaved_<index>: a later one with the same key takes the earlier one's place).
	const templates_to_process = new Map<string, PhpValue>();
	if (templates && typeof templates === 'object') {
		for (const [index, template] of Array.isArray(templates) ? templates.map((t, i) => [String(i), t] as const) : Object.entries(templates)) {
			const key = array_get(template, 'id', `unsaved_${index}`);
			templates_to_process.set(typeof key === 'string' ? key : String(key), template);
		}
	}
	const affected_templates: Affected[] = [];
	// Update or insert templates.
	for (const template of templates_to_process.values()) {
		const raw_post_id = array_get(template, 'id', 0);
		const post_id = is_numeric(raw_post_id) ? intval(raw_post_id) : 0;
		const new_post_id = await et_theme_builder_store_template(wp, theme_builder_id, template, !has_default);
		if (!new_post_id) continue;
		if (String(await get_post_meta(wp, new_post_id, '_et_default')) === '1') has_default = true;
		affected_templates.push({ raw: raw_post_id, normalized: post_id, new_post_id });
	}
	for (const pair of affected_templates) {
		if (pair.normalized !== pair.new_post_id) updated_ids.set(typeof pair.raw === 'number' ? String(pair.raw) : str(pair.raw), pair.new_post_id);
	}

	if (last_request) {
		const existing_templates = await get_post_meta_all(wp, theme_builder_id, '_et_template');
		// Store existing template mapping as backup to avoid data lost when user interrupting the saving process before completed.
		if (existing_templates.length) await update_option(wp, `et_tb_templates_backup_${theme_builder_id}`, existing_templates);
		// Delete existing template mapping, then insert the new one.
		await delete_post_meta(wp, theme_builder_id, '_et_template');
		for (const pair of [...processed_templates, ...affected_templates]) await add_post_meta(wp, theme_builder_id, '_et_template', array_get(pair as PhpValue, 'new_post_id', null));
		// Delete existing template mapping backup.
		await delete_option(wp, `et_tb_templates_backup_${theme_builder_id}`);
		if (live) await et_theme_builder_trash_draft_and_unused_posts(wp);
		// et_theme_builder_clear_wp_cache( 'all' ): no caching plugins.
		// Remove static resources on save (the dynamic assets).
		const { remove_static_resources } = await import('../../../../core/components/PageResource');
		await remove_static_resources(wp, false, 'dynamic');
	}

	// Edit Template and Edit Preset: Save the templates into local library.
	if (library_tb_id && library_item_id) {
		const { et_theme_builder_update_library_item } = await import('./local-library');
		await et_theme_builder_update_library_item(wp, library_item_id, templates);
	}

	return wp_send_json_success(r, {
		updatedTemplateIds: Object.fromEntries(updated_ids),
		processedTemplatesData: Object.fromEntries(affected_templates.map((pair, i) => [String(i), pair])),
		hasDefault: has_default ? '1' : '0',
	});
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_api_drop_autosave 4.27.6
export async function et_theme_builder_api_drop_autosave(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_api_drop_autosave');
	if (denied !== null) return denied;
	await et_theme_builder_trash_draft_and_unused_posts(wp);
	return wp_send_json_success(r);
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_api_get_terms 4.27.6
// (wp_send_json_success of the terms as et_theme_builder_get_terms encodes them)
export async function et_theme_builder_api_get_terms(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_api_get_terms');
	if (denied !== null) return denied;
	const tax = sanitize_text_field(str(array_get(r.post, 'tax', '')));
	if (!['layout_category', 'layout_tag'].includes(tax)) return wp_send_json_error(r);
	const terms = await et_theme_builder_get_terms(wp, tax);
	r.died = { status: 200, json: true };
	return `{"success":true,"data":${terms}}`; // wp_send_json_success(), with the terms already encoded
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_api_get_template_settings 4.27.6
// (a page of a condition's children, searched: the request's $_GET)
export async function et_theme_builder_api_get_template_settings(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_api_get_template_settings', '_GET');
	if (denied !== null) return denied;
	const { et_theme_builder_get_flat_template_settings_options, et_theme_builder_get_template_setting_child_options } = await import('./theme-builder');
	const parent = r.get.has('parent') ? sanitize_text_field(r.get.get('parent') ?? '') : '';
	const search = r.get.has('search') ? sanitize_text_field(r.get.get('search') ?? '') : '';
	let page = r.get.has('page') ? intval(r.get.get('page') ?? '') : 1;
	page = page >= 1 ? page : 1;
	const per_page = 30;
	const setting = et_theme_builder_get_flat_template_settings_options().get(parent);
	if (!setting || !setting.options) return wp_send_json_error(r, { message: 'Invalid parent setting specified.' });
	const results = await et_theme_builder_get_template_setting_child_options(wp, setting, [], search, page, per_page);
	return wp_send_json_success(r, { results: Object.values(results) });
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_api_reset 4.27.6
// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::remove_static_resources 4.27.6 ('all', 'all',
// forced: every et-cache file)
export async function et_theme_builder_api_reset(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_api_reset');
	if (denied !== null) return denied;
	const live_id = await et_theme_builder_get_theme_builder_post_id(wp, true, false);
	if (live_id > 0 && await current_user_can(wp, 'delete_others_posts')) {
		const { wp_trash_post } = await import('../../../../../../../wp-includes/post');
		await wp_trash_post(wp, live_id);
		// Reset cache when theme builder is reset.
		const { remove_static_resources } = await import('../../../../core/components/PageResource');
		await remove_static_resources(wp, true);
	}
	await et_theme_builder_trash_draft_and_unused_posts(wp);
	return wp_send_json_success(r);
}

// ---- The local library (13h) ----

// array_get( $_POST, …, array() ) of a posted array, (array) $_POST[…]: its values.
const posted_list = (v: PhpValue | undefined): PhpValue[] => (v === undefined || v === null ? [] : typeof v === 'object' ? php_values(v) : [v]);
const posted_assoc = (v: PhpValue | undefined): Record<string, PhpValue> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, PhpValue> : Array.isArray(v) ? Object.fromEntries(v.map((x, i) => [String(i), x])) : v === undefined || v === null ? {} : { 0: v });

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_api_save_template_to_library 4.27.6
export async function et_theme_builder_api_save_template_to_library(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_api_save_template_to_library');
	if (denied !== null) return denied;
	const { et_theme_builder_save_template_to_library } = await import('./local-library');
	const post_id = await et_theme_builder_save_template_to_library(wp, array_get(r.post, 'template', []), array_get(r.post, 'preferences', []));
	return post_id ? wp_send_json_success(r, { post_id }) : wp_send_json_error(r);
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_api_save_preset_to_library 4.27.6
export async function et_theme_builder_api_save_preset_to_library(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_api_save_preset_to_library');
	if (denied !== null) return denied;
	const { et_theme_builder_save_preset_to_library } = await import('./local-library');
	const post_id = await et_theme_builder_save_preset_to_library(wp, array_get(r.post, 'templates', []), array_get(r.post, 'preferences', []));
	return post_id ? wp_send_json_success(r, { post_id }) : wp_send_json_error(r);
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/ThemeBuilderApiErrors.php ET_Theme_Builder_Api_Errors 4.27.6
const PORTABILITY_REQUIRE_INCOMING_LAYOUT_DUPLICATE_DECISION = 'require_incoming_layout_duplicate_decision';

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_api_use_library_item 4.27.6
// (the one i18n string it answers with, as frontend-builder/i18n/theme-builder.php has it)
export async function et_theme_builder_api_use_library_item(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_api_use_library_item');
	if (denied !== null) return denied;
	const { local_library_item, use_library_item, has_global_layouts, has_default_template } = await import('./LocalLibraryItem');
	const item_id = intval(array_get(r.post, 'item_id', 0));
	const override_default_website_template = array_get(r.post, 'override_default_website_template', '0') === '1';
	const override_assignments = array_get(r.post, 'override_assignments', '0') === '1';
	const download_backup = array_get(r.post, 'download_backup', '0') === '1';
	const incoming_layout_duplicate_decision = array_get(r.post, 'incoming_layout_duplicate_decision', '');
	const args = { override_default_website_template, override_assignments, download_backup, incoming_layout_duplicate_decision };
	let return_additional_args = {};
	const library_item = await local_library_item(wp, item_id);
	if (library_item.item_type === 'set') {
		const show_layout_decision = (!override_default_website_template || !(await has_default_template(wp, library_item))) && await has_global_layouts(wp, library_item);
		if (show_layout_decision && php_empty(incoming_layout_duplicate_decision)) {
			return wp_send_json_error(r, {
				code: PORTABILITY_REQUIRE_INCOMING_LAYOUT_DUPLICATE_DECISION,
				error: 'This import contains references to the global Header, Body, and/or Footer from the website they were exported from. How would you like to import these references?',
			});
		}
		return_additional_args = args;
	}
	const item_data = await use_library_item(wp, library_item, args);
	if (item_data === null) return wp_send_json_error(r);
	return wp_send_json_success(r, { item_type: library_item.item_type, item_data: item_data ?? null, ...return_additional_args });
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_trash_theme_builder 4.27.6
// (no answer: admin-ajax.php's "0")
export async function et_theme_builder_trash_theme_builder(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_trash_theme_builder');
	if (denied !== null) return denied;
	const { et_theme_builder_get_theme_builder_template_ids } = await import('./theme-builder');
	const { wp_delete_post, wp_trash_post } = await import('../../../../../../../wp-includes/post');
	const theme_builder_id = intval(array_get(r.post, 'theme_builder_id', 0));
	const template_ids = await et_theme_builder_get_theme_builder_template_ids(wp, true, theme_builder_id);
	const item_id = intval(array_get(r.post, 'item_id', null));
	const cloud_item_id = intval(array_get(r.post, 'cloud_item_id', null));
	const used_posts: number[] = [];
	for (const template_id of template_ids) {
		for (const layout_type of ['header', 'body', 'footer']) {
			const layout_id = await get_post_meta(wp, template_id, `_et_${layout_type}_layout_id`);
			// Clean layouts.
			if (!php_empty(layout_id)) used_posts.push(intval(layout_id));
		}
		// Clean template.
		used_posts.push(template_id);
	}
	used_posts.push(theme_builder_id);
	for (const used_post of used_posts) {
		if (await current_user_can(wp, 'delete_others_posts')) await wp_trash_post(wp, used_post);
	}
	// Delete local library item.
	if (cloud_item_id && await current_user_can(wp, 'delete_others_posts')) await wp_delete_post(wp, item_id);
	return '';
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_library_get_items_data 4.27.6
export async function et_theme_builder_library_get_items_data(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	if (!(await et_pb_is_allowed(wp, 'theme_builder'))) return wp_send_json_error(r);
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_library_get_items_data');
	if (denied !== null) return denied;
	const item_type = r.post.et_item_type !== undefined ? sanitize_text_field(str(r.post.et_item_type)) : 'template';
	if (!['set', 'template'].includes(item_type)) return wp_send_json_error(r, 'Error: Wrong item type provided.');
	const { get_library_items } = await import('./theme-builder-library-local/ThemeBuilderLibraryLocal');
	return wp_send_json_success(r, await get_library_items(wp, item_type));
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_library_update_terms 4.27.6
export async function et_theme_builder_library_update_terms(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_library_update_terms', '_POST', 'manage_categories');
	if (denied !== null) return denied;
	const { et_theme_builder_library_update_taxonomy_terms } = await import('./theme-builder-library');
	const payload = posted_list(r.post.payload);
	const response = await et_theme_builder_library_update_taxonomy_terms(wp, payload, r.post.et_library_taxonomy !== undefined ? str(r.post.et_library_taxonomy) : '');
	if (!response) return wp_send_json_error(r, 'Error: Please provide valid payload and taxonomy');
	return wp_send_json_success(r, response);
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_library_update_item 4.27.6
export async function et_theme_builder_library_update_item(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	if (!(await et_pb_is_allowed(wp, 'theme_builder'))) return wp_send_json_error(r);
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_library_update_item');
	if (denied !== null) return denied;
	const payload = posted_assoc(r.post.payload);
	if (!Object.keys(payload).length) return wp_send_json_error(r, 'Error: Payload is empty.');
	const { et_pb_theme_builder_library_local, perform_item_update } = await import('./theme-builder-library-local/ThemeBuilderLibraryLocal');
	const response = await perform_item_update(wp, et_pb_theme_builder_library_local(), payload);
	if (!response) return wp_send_json_error(r, 'Error: Provide valid data.');
	return wp_send_json_success(r, response);
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_library_save_temp_layout 4.27.6
// (a saved template's temporary layouts, for an export of it; a Divi Cloud item's (cloudContent with layouts) are not ported yet)
export async function et_theme_builder_library_save_temp_layout(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_library_save_temp_layout');
	if (denied !== null) return denied;
	const { et_theme_builder_library_save_temp_local_layout_data } = await import('./theme-builder-library');
	const local_content = posted_list(r.post.localContent);
	const cloud_content = posted_assoc(r.post.cloudContent);
	const templates: unknown[] = [];
	const global_layouts = new Map<string, PhpValue>();
	const is_cloud_item = !php_empty(cloud_content.layouts);
	if (is_cloud_item) throw new Error("BINA's Theme Builder library: a Divi Cloud item's temporary layouts (et_theme_builder_library_save_temp_cloud_layout_data) are not ported yet.");
	for (const template_ of local_content) {
		const posted = posted_assoc(template_);
		const post = await get_post(wp, intval(posted.id));
		if (!post) continue;
		let content: Record<string, PhpValue> | null = null;
		try { const v = JSON.parse(post.post_content) as PhpValue; content = v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, PhpValue> : null; } catch { content = null; }
		const is_default = await get_post_meta(wp, post.ID, '_et_default');
		const template: Record<string, unknown> = { ...posted, ...await et_theme_builder_library_save_temp_local_layout_data(wp, post.ID, content, Object.fromEntries(global_layouts)) };
		// Set global references.
		const layouts = template.layouts as Record<string, { id: PhpValue }> | undefined;
		for (const layout_type of ['header', 'body', 'footer']) {
			if (!layouts?.[layout_type]) continue;
			const is_global = await get_post_meta(wp, post.ID, `_et_${layout_type}_layout_global`);
			if (!php_empty(is_default) || !php_empty(is_global)) global_layouts.set(layout_type, layouts[layout_type].id);
		}
		templates.push(template);
	}
	return wp_send_json_success(r, { templates, global_layouts });
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_library_remove_temp_layout 4.27.6
export async function et_theme_builder_library_remove_temp_layout(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_library_remove_temp_layout');
	if (denied !== null) return denied;
	const { et_theme_builder_library_remove_temp_layout_data } = await import('./theme-builder-library');
	for (const template of posted_list(r.post.payload)) await et_theme_builder_library_remove_temp_layout_data(wp, template);
	return wp_send_json_success(r);
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_library_get_item 4.27.6
// (the item's exported content, for a download or a move to Divi Cloud: et_theme_builder_library_get_exported_content throws)
export async function et_theme_builder_library_get_item(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_library_get_item');
	if (denied !== null) return denied;
	const id = r.post.id !== undefined ? intval(r.post.id) : 0;
	const item_type = r.post.itemType !== undefined ? sanitize_text_field(str(r.post.itemType)) : 'template';
	if (!id || !['set', 'template'].includes(item_type)) return wp_send_json_error(r, 'Error: Please provide an ID and a valid item type.');
	const { et_theme_builder_library_get_exported_content } = await import('./theme-builder-library');
	return et_theme_builder_library_get_exported_content();
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_library_get_set_items 4.27.6
export async function et_theme_builder_library_get_set_items(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_library_get_set_items');
	if (denied !== null) return denied;
	const item_id = r.post.itemId !== undefined ? intval(r.post.itemId) : 0;
	if (!item_id) return wp_send_json_error(r);
	const { et_theme_builder_library_get_set_items_data } = await import('./theme-builder-library');
	return wp_send_json_success(r, await et_theme_builder_library_get_set_items_data(wp, item_id));
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_get_preset_default_template_id 4.27.6
export async function et_theme_builder_get_preset_default_template_id(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_get_preset_default_template_id');
	if (denied !== null) return denied;
	const item_id = intval(array_get(r.post, 'item_id', 0));
	const default_template_id = intval(await get_post_meta(wp, item_id, '_et_default_template_id'));
	if (default_template_id > 0) return wp_send_json_success(r, { default_template_id });
	return wp_send_json_error(r, { default_template_id: 0 });
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_library_toggle_cloud_status 4.27.6
// (the local item removed once Divi Cloud has it: not ported yet)
export async function et_theme_builder_library_toggle_cloud_status(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_library_toggle_cloud_status');
	if (denied !== null) return denied;
	throw new Error("BINA's Theme Builder library: an item moved to Divi Cloud (et_theme_builder_library_toggle_cloud_status) is not ported yet.");
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_library_clear_temp_data 4.27.6
// (the user's own drafts among the library items and layouts: the library items deleted)
export async function et_theme_builder_library_clear_temp_data(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_library_clear_temp_data');
	if (denied !== null) return denied;
	const { can_post } = await import('../../../../../../../wp-includes/capabilities');
	const { wp_delete_post } = await import('../../../../../../../wp-includes/post');
	const { results } = await wp.db.prepare(`SELECT ID FROM wp_posts WHERE post_status = 'draft' AND post_type IN ('et_tb_item', 'et_header_layout', 'et_body_layout', 'et_footer_layout')
		AND post_author = ? ORDER BY post_date DESC`).bind(wp.user?.ID ?? 0).all<{ ID: number }>();
	for (const { ID } of results) {
		const post = await get_post(wp, Number(ID));
		if (post && await can_post(wp, post, 'edit') && post.post_type === 'et_tb_item') await wp_delete_post(wp, post.ID);
	}
	return wp_send_json_success(r);
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php et_theme_builder_library_get_cloud_token 4.27.6
export async function et_theme_builder_library_get_cloud_token(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_library_get_cloud_token');
	if (denied !== null) return denied;
	const { get_transient } = await import('../../../../../../../wp-includes/option');
	return wp_send_json_success(r, { accessToken: await get_transient(wp, 'et_cloud_access_token') });
}

// The actions api.php adds, by name: the ported ones, and the rest, which throw.
export const ACTIONS: Record<string, ((wp: WP, r: ThemeAjaxRequest) => Promise<string>) | null> = {
	et_theme_builder_api_create_layout, et_theme_builder_api_duplicate_layout, et_theme_builder_api_get_layout_url, et_theme_builder_api_save,
	et_theme_builder_api_drop_autosave, et_theme_builder_api_get_template_settings, et_theme_builder_api_reset,
	et_theme_builder_api_export_theme_builder: null, et_theme_builder_api_export_theme_builder_step: null, et_theme_builder_api_export_theme_builder_download: null,
	et_theme_builder_api_import_theme_builder: null, et_theme_builder_api_import_theme_builder_step: null, et_theme_builder_api_save_template_to_library,
	et_theme_builder_api_save_preset_to_library, et_theme_builder_api_get_terms, et_theme_builder_api_use_library_item,
	et_theme_builder_trash_theme_builder, et_theme_builder_library_get_items_data, et_theme_builder_library_update_terms,
	et_theme_builder_library_update_item, et_theme_builder_library_save_temp_layout, et_theme_builder_library_remove_temp_layout,
	et_theme_builder_library_get_item, et_theme_builder_library_get_set_items, et_theme_builder_get_preset_default_template_id,
	et_theme_builder_library_toggle_cloud_status, et_theme_builder_library_clear_temp_data, et_theme_builder_library_get_cloud_token,
};
