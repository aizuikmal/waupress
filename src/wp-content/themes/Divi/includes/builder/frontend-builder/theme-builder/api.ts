// ← wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/api.php: the Theme Builder app's ajax actions
// (wp_ajax_et_theme_builder_api_* and the library's). Ported: what the app calls to make a template with a layout and save it
// (create a layout, its builder URL, save live or draft, drop the draft, the library's terms). The rest throw "not ported
// yet". Loaded by admin.ts when an action runs (its own hooks are added there, so this module adds none).
import type { WP } from '../../../../../../../wp-settings';
import type { ThemeAjaxRequest } from '../../../../../../../wp-admin/admin-ajax';
import type { PhpValue } from '../../../../../../../php';
import { current_user_can } from '../../../../../../../wp-includes/capabilities';
import { sanitize_text_field } from '../../../../../../../wp-includes/formatting';
import { get_permalink } from '../../../../../../../wp-includes/link-template';
import { delete_option, update_option } from '../../../../../../../wp-includes/option';
import { wp_verify_nonce } from '../../../../../../../wp-includes/pluggable';
import { add_post_meta, delete_post_meta, get_post, get_post_meta } from '../../../../../../../wp-includes/post';
import { et_pb_is_allowed } from '../../core';
import {
	array_get, et_theme_builder_get_terms, et_theme_builder_get_theme_builder_post_id, et_theme_builder_get_valid_layout_post_type, et_theme_builder_insert_layout,
	et_theme_builder_store_template, et_theme_builder_trash_draft_and_unused_posts, get_post_meta_all, intval, php_values, is_numeric, tb_post_permalink, TB_POST_TYPES,
} from './theme-builder';

// @ports wp-includes/functions.php wp_send_json 7.2 (wp_json_encode with no flags: "/" and non-ASCII escaped; the shapes are
// the caller's: a JS array prints as PHP's list, an object as PHP's object, empty or not)
function wp_send_json(r: ThemeAjaxRequest, response: unknown): string {
	r.died = { status: 200, json: true };
	return JSON.stringify(response).replace(/\//g, '\\/').replace(/[\u0080-￿]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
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
async function et_builder_security_check(wp: WP, r: ThemeAjaxRequest, nonce_action: string, nonce_location: '_POST' | '_GET' = '_POST'): Promise<string | null> {
	const die = () => wp_send_json_error(r, { error: 'Configuration Error' });
	if (!(await et_pb_is_allowed(wp, 'theme_builder'))) return die();
	const nonce: PhpValue | undefined = nonce_location === '_POST' ? r.post.nonce : r.get.get('nonce') ?? undefined;
	if (php_empty(nonce) || !(await current_user_can(wp, 'edit_others_posts'))) return die();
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
	const post_id = await et_theme_builder_insert_layout(wp, post_type);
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
// removal for the save changes nothing; the library's item editor is not ported yet)
export async function et_theme_builder_api_save(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const denied = await et_builder_security_check(wp, r, 'et_theme_builder_api_save');
	if (denied !== null) return denied;
	const live = array_get(r.post, 'live', '0') === '1';
	const last_request = array_get(r.post, 'last_request', '1') === '1';
	const templates = array_get(r.post, 'templates', []);
	const processed_templates = php_values(array_get(r.post, 'processed_templates', [])) as PhpValue[];
	const library_tb_id = intval(array_get(r.post, 'library_theme_builder_id', 0));
	const library_item_id = intval(array_get(r.post, 'library_item_id', 0));
	if (library_tb_id || library_item_id) throw new Error("BINA's Theme Builder library item editor (et_theme_builder_api_save for a library item) is not ported yet.");
	const theme_builder_id = await et_theme_builder_get_theme_builder_post_id(wp, live, true);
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

// The actions api.php adds, by name: the ported ones, and the rest, which throw.
export const ACTIONS: Record<string, ((wp: WP, r: ThemeAjaxRequest) => Promise<string>) | null> = {
	et_theme_builder_api_create_layout, et_theme_builder_api_duplicate_layout: null, et_theme_builder_api_get_layout_url, et_theme_builder_api_save,
	et_theme_builder_api_drop_autosave, et_theme_builder_api_get_template_settings: null, et_theme_builder_api_reset: null,
	et_theme_builder_api_export_theme_builder: null, et_theme_builder_api_export_theme_builder_step: null, et_theme_builder_api_export_theme_builder_download: null,
	et_theme_builder_api_import_theme_builder: null, et_theme_builder_api_import_theme_builder_step: null, et_theme_builder_api_save_template_to_library: null,
	et_theme_builder_api_save_preset_to_library: null, et_theme_builder_api_get_terms, et_theme_builder_api_use_library_item: null,
	et_theme_builder_trash_theme_builder: null, et_theme_builder_library_get_items_data: null, et_theme_builder_library_update_terms: null,
	et_theme_builder_library_update_item: null, et_theme_builder_library_save_temp_layout: null, et_theme_builder_library_remove_temp_layout: null,
	et_theme_builder_library_get_item: null, et_theme_builder_library_get_set_items: null, et_theme_builder_get_preset_default_template_id: null,
	et_theme_builder_library_toggle_cloud_status: null, et_theme_builder_library_clear_temp_data: null, et_theme_builder_library_get_cloud_token: null,
};
