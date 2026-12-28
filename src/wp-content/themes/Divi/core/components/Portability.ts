// ← wp-content/themes/Divi/core/components/Portability.php: Divi's import/export. The dialogs and their assets: the builder
// layout's (et_builder) on the admin pages that load the builder, the Role Editor's (et_pb_roles), the Divi Library's
// (et_builder_layouts); the Theme Options' (epanel, epanel_temp) are registered by epanel/core_functions.ts, the Theme
// Builder's by its admin.ts. Then ET_Core_Portability's import and export for every context: options (the Theme Options,
// the Customizer's et_divi_mods, the Role Editor's), a builder layout (et_builder), the Divi Library's layouts (posts, their
// meta and terms) and the Theme Builder's steps (api.ts calls them), with the images they use (encoded in the export,
// uploaded as attachments on import), their presets and global colors.
import type { WP } from '../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../html';
import { can_post, current_user_can } from '../../../../../wp-includes/capabilities';
import { wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style } from '../../../../../wp-includes/class-wp-scripts';
import { esc_url, sanitize_file_name, sanitize_text_field, sanitize_title, sanitize_url } from '../../../../../wp-includes/formatting';
import { wp_create_nonce } from '../../../../../wp-includes/pluggable';
import { add_action, do_action } from '../../../../../wp-includes/plugin';
import { admin_url, nocache_headers } from '../../../../../wp-settings';
import { et_builder_get_all_global_colors, et_builder_should_load_framework, et_pb_is_allowed } from '../../includes/builder/core';
import { THEME } from '../../theme';
import { brand_theme } from '../../../../../brand';
import { ET_CORE_URL, ET_CORE_VERSION, et_core_die, et_core_security_check, php_json, wp_send_json, wp_send_json_error, wp_send_json_success } from '../functions';
import { json_decode, php_of, php_value, PhpFloat, PhpObject, serialize, type Php, type PhpValue } from '../../../../../php';
import type { ThemeAjaxRequest } from '../../../../../wp-admin/admin-ajax';
import type { Post } from '../../../../../wp-includes/class-wp-query';
import type { BuilderData } from '../../includes/builder/class-et-builder-element';
import { delete_option, get_option, update_option } from '../../../../../wp-includes/option';
import { delete_post_meta, get_attached_file, get_post, get_post_type_object, update_post_meta, wp_get_attachment_url, wp_insert_post, wp_update_attachment_metadata, wp_update_post } from '../../../../../wp-includes/post';
import { get_object_taxonomies, get_term, term_exists, wp_insert_term, wp_set_object_terms, wp_update_term } from '../../../../../wp-includes/taxonomy';
import { wp_kses_post } from '../../../../../wp-includes/kses';
import { is_error, wp_http_validate_url, wp_remote_get } from '../../../../../wp-includes/http';
import { wp_check_filetype_and_ext } from '../../../../../wp-includes/functions';
import { get_theme_mod, set_theme_mod, wp_get_custom_css, wp_update_custom_css_post } from '../../../../../wp-includes/class-wp-customize-manager';
import { _wp_handle_upload, wp_tempnam } from '../../../../../wp-admin/includes/file';
import { media_handle_sideload } from '../../../../../wp-admin/includes/media';
import { wp_generate_attachment_metadata } from '../../../../../wp-admin/includes/image';
import { et_get_option, et_update_option, et_update_product_setting, update_option_if_changed } from '../../epanel/custom_functions';
import { GLOBAL_PRESETS_OPTION, GLOBAL_PRESETS_OPTION_TEMP, MODULE_INITIAL_PRESET_ID, MODULE_PRESET_ATTRIBUTE, generate_module_initial_presets_structure, get_global_presets, get_module_default_preset_id,
	get_module_preset, get_module_preset_id, maybe_set_global_colors, php_empty_php, prop } from '../../includes/builder/feature/global-presets/Settings';
import { add_global_history_record } from '../../includes/builder/feature/global-presets/History';
import { et_theme_builder_insert_layout } from '../../includes/builder/frontend-builder/theme-builder/theme-builder';

export type Portability = { context: string; title: string; name: string; type: 'post' | 'post_type' | 'options' };
const ET_BUILDER: Portability = { context: 'et_builder', title: 'Import & Export Layouts', name: 'Divi Builder Layout', type: 'post' };

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_register_builder_portabilities 4.27.6 (et_builder: shown
// where the builder framework loads)
// @ports wp-content/themes/Divi/core/components/Portability.php et_core_portability_register 4.27.6
async function et_builder_portability_view(wp: WP): Promise<boolean> {
	if (!(await current_user_can(wp, 'edit_posts'))) return false;
	if (!(await et_pb_is_allowed(wp, ['portability', 'et_builder_portability']))) return false;
	return et_builder_should_load_framework(wp, true);
}

// The Role Editor's (et_pb_roles), registered first in et_pb_register_builder_portabilities: for a user who can
// edit_theme_options, shown on the Role Editor page. Its assets and its dialog come before et_builder's.
export const ET_PB_ROLES: Portability = { context: 'et_pb_roles', title: 'Import & Export Roles', name: 'Divi Role Editor Settings', type: 'options' };
export async function et_pb_roles_portability_view(wp: WP): Promise<boolean> {
	if (!(wp.url.pathname === '/wp-admin/admin.php' && wp.url.searchParams.get('page') === 'et_divi_role_editor')) return false;
	if (!(await current_user_can(wp, 'edit_theme_options'))) return false;
	return et_pb_is_allowed(wp, ['portability', 'et_pb_roles_portability']);
}
add_action('admin_enqueue_scripts', 'ET_Core_Portability::assets (et_pb_roles)', async (wp: WP) => {
	if (await et_pb_roles_portability_view(wp)) portability_assets(wp);
}, 5, THEME);
add_action('admin_footer', 'ET_Core_Portability::modal (et_pb_roles)', async (wp: WP) => ((await et_pb_roles_portability_view(wp)) ? modal(wp, ET_PB_ROLES) : ''), 10, THEME);

// The ajax actions and the download (Portability.php's own hooks, added as it loads); what they run is ET_Core_Portability below.
add_action('wp_ajax_et_core_portability_import', 'et_core_portability_ajax_import', (wp: WP, r: ThemeAjaxRequest) => portability_ajax(wp, r, et_core_portability_ajax_import), 10, THEME);
add_action('wp_ajax_et_core_portability_export', 'et_core_portability_ajax_export', (wp: WP, r: ThemeAjaxRequest) => portability_ajax(wp, r, et_core_portability_ajax_export), 10, THEME);
add_action('wp_ajax_et_core_portability_cancel', 'et_core_portability_ajax_cancel', (wp: WP, r: ThemeAjaxRequest) => portability_ajax(wp, r, et_core_portability_ajax_cancel), 10, THEME);
// @ports wp-content/themes/Divi/core/components/Portability.php et_core_portability_import_default_presets 4.27.6 (the onboarding's
// presets: not ported yet)
// @ports wp-content/themes/Divi/core/components/Portability.php et_core_upload_and_get_urls_from_presets_images 4.27.6 (not ported yet)
// @ports wp-content/themes/Divi/core/components/Portability.php et_core_replace_image_urls_in_presets 4.27.6 (not ported yet)
add_action('wp_ajax_et_core_portability_import_default_presets', 'et_core_portability_import_default_presets', () => {
	throw new Error("BINA's import of the onboarding's default presets (et_core_portability_import_default_presets) is not ported yet.");
}, 10, THEME);
add_action('admin_init', 'et_core_portability_export', (wp: WP) => et_core_portability_export(wp), 20, THEME);

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::assets 4.27.6 (post_max_size and
// upload_max_filesize as the reference's PHP has them: 8M and 2M)
add_action('admin_enqueue_scripts', 'ET_Core_Portability::assets', async (wp: WP) => {
	if (await et_builder_portability_view(wp)) portability_assets(wp);
}, 5, THEME);
export function portability_assets(wp: WP) {
	const time = '<span>1</span>';
	wp_register_style(wp, 'et-core-portability', `${ET_CORE_URL(wp)}admin/css/portability.css`, ['et-core-admin'], ET_CORE_VERSION);
	wp_enqueue_style(wp, 'et-core-portability');
	wp_register_script(wp, 'et-core-portability', `${ET_CORE_URL(wp)}admin/js/portability.js`, ['jquery', 'jquery-ui-tabs', 'jquery-form', 'et-core-admin'], ET_CORE_VERSION, true);
	wp_enqueue_script(wp, 'et-core-portability');
	wp_localize_script(wp, 'et-core-portability', 'etCorePortability', {
		nonces: { import: wp_create_nonce(wp, 'et_core_portability_import'), export: wp_create_nonce(wp, 'et_core_portability_export'), cancel: wp_create_nonce(wp, 'et_core_portability_cancel'), presets: wp_create_nonce(wp, 'et_core_portability_import_default_presets') },
		postMaxSize: 8, uploadMaxSize: 2,
		text: {
			browserSupport: 'The browser version you are currently using is outdated. Please update to the newest version.',
			memoryExhausted: 'You reached your server memory limit. Please try increasing your PHP memory limit.',
			maxSizeExceeded: 'This file cannot be imported. It may be caused by file_uploads being disabled in your php.ini. It may also be caused by post_max_size or/and upload_max_filesize being smaller than file selected. Please increase it or transfer more substantial data at the time.',
			invalideFile: 'Invalid File format. You should be uploading a JSON file.',
			importContextFail: 'This file should not be imported in this context.',
			noItemsSelected: 'Please select at least one item to export or disable the &quot;Only export selected items&quot; option',
			noItemsToExport: 'There are no items to export.',
			importing: `Import estimated time remaining: ${time}min`, exporting: `Export estimated time remaining: ${time}min`, backuping: `Backup estimated time remaining: ${time}min`,
		},
	});
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::modal 4.27.6 (no etdev plugin; the
// theme's names in it, its own text and the portability's name, through brand_theme)
export const modal = (wp: WP, p: Portability): string => brand_theme(wp, modal_html(wp, p));
function modal_html(wp: WP, p: Portability): string {
	const export_url = admin_url(wp, `?et_core_portability=1&context=${p.context}&name=${encodeURIComponent(p.name)}&nonce=${wp_create_nonce(wp, 'et_core_portability_export')}`);
	const import_text = p.type === 'post' ? `Importing a previously-exported ${esc_html(p.name)} file will overwrite all content currently on this page.`
		: p.type === 'post_type' ? 'Select a previously-exported Divi Builder Layouts file to begin importing items. Large collections of image-heavy exports may take several minutes to upload.'
			: `Importing a previously-exported ${esc_html(p.name)} file will overwrite all current data. Please proceed with caution!`;
	return `		<div class="et-core-modal-overlay et-core-form" data-et-core-portability="${esc_attr(p.context)}">
			<div class="et-core-modal">
				<div class="et-core-modal-header">
					<h3 class="et-core-modal-title">${esc_html(p.title)}</h3><a href="#" class="et-core-modal-close" data-et-core-modal="close"></a>
				</div>
				<div data-et-core-tabs class="et-core-modal-tabs-enabled">
					<ul class="et-core-tabs">
						<li><a href="#et-core-portability-export">Export</a></li>
						<li><a href="#et-core-portability-import">Import</a></li>
					</ul>
					<div id="et-core-portability-export">
						<div class="et-core-modal-content">
							Exporting your ${esc_html(p.name)} will create a JSON file that can be imported into a different website.							<h3>Export File Name</h3>
							<form class="et-core-portability-export-form">
								<input type="text" name="" value="${esc_attr(p.name)}">
${p.type === 'post_type' ? `																	<div class="et-core-clearfix"></div>
									<label><input type="checkbox" name="et-core-portability-posts"  />Only export selected items</label>
` : ''}																							</form>
						</div>
						<div class="et-core-action-buttons-container">
							<a class="et-core-modal-action et-core-button-primary" href="#" data-et-core-portability-export="${esc_url(export_url)}">Download Export</a>
${p.context === 'et_builder_layouts' ? `																<a class="et-core-modal-action et-core-button-secondary" href="#" data-et-core-portability-export-to-cloud="1">Export To Divi Cloud</a>
							` : ''}						</div>
						<div class="et-core-action-buttons-container__during_action">
							<a class="et-core-modal-action et-core-button-danger" href="#" data-et-core-portability-cancel>Cancel Export</a>
						</div>
					</div>
					<div id="et-core-portability-import">
						<div class="et-core-modal-content">
															${import_text}														<h3>Select File To Import</h3>
							<form class="et-core-portability-import-form">
								<span class="et-core-portability-import-placeholder">No File Selected</span>
								<button class="et-core-button">Choose File</button>
								<input type="file">
								<div class="et-core-clearfix"></div>
${p.type !== 'post_type' ? `																	<label><input type="checkbox" name="et-core-portability-import-backup" />Download Backup Before Importing</label>
` : `									<label><input type="checkbox" name="et-core-portability-import-include-global-presets" />Import Presets</label>
`}																							</form>
						</div>
						<a class="et-core-modal-action et-core-portability-import" href="#">Import ${esc_html(p.name)}</a>
						<a class="et-core-modal-action et-core-button-danger" href="#" data-et-core-portability-cancel>Cancel Import</a>
					</div>
				</div>
			</div>
		</div>
		`;
}
add_action('admin_footer', 'ET_Core_Portability::modal', async (wp: WP) => ((await et_builder_portability_view(wp)) ? modal(wp, ET_BUILDER) : ''), 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_register_builder_portabilities 4.27.6 (et_builder_layouts: the
// Divi Library's, shown where post_type=et_pb_layout; registered on admin_init, so its assets and dialog come after the
// callbacks a theme adds as it loads: late)
const ET_BUILDER_LAYOUTS: Portability = { context: 'et_builder_layouts', title: 'Import & Export Layouts', name: 'Divi Builder Layouts', type: 'post_type' };
async function et_builder_layouts_portability_view(wp: WP): Promise<boolean> {
	if (!(await current_user_can(wp, 'edit_posts'))) return false;
	if (!(await et_pb_is_allowed(wp, ['portability', 'et_builder_layouts_portability']))) return false;
	return wp.url.searchParams.get('post_type') === 'et_pb_layout';
}
add_action('admin_enqueue_scripts', 'ET_Core_Portability::assets (et_builder_layouts)', async (wp: WP) => {
	if (await et_builder_layouts_portability_view(wp)) portability_assets(wp);
}, 5, THEME, true);
add_action('admin_footer', 'ET_Core_Portability::modal (et_builder_layouts)', async (wp: WP) =>
	((await et_builder_layouts_portability_view(wp)) ? modal(wp, ET_BUILDER_LAYOUTS) : ''), 10, THEME, true);

// @ports wp-content/themes/Divi/core/components/Portability.php et_core_portability_cap 4.27.6
export function et_core_portability_cap(context: string): string {
	if (['et_pb_roles', 'epanel', 'epanel_temp', 'et_divi_mods', 'et_extra_mods'].includes(context)) return 'edit_theme_options';
	if (['et_builder', 'et_theme_builder', 'et_code_snippets', 'et_builder_layouts'].includes(context)) return 'edit_posts';
	return '';
}

// @ports wp-content/themes/Divi/core/components/Portability.php et_core_portability_link 4.27.6 (`view`: whether the
// context's portability is shown on this page, as et_core_portability_register worked it out)
export async function et_core_portability_link(wp: WP, context: string, view: boolean, attributes: Record<string, string> = {}): Promise<string> {
	const capability = et_core_portability_cap(context);
	if (!capability) return '';
	if (!(await current_user_can(wp, capability)) || !view) return '';
	const attrs: Record<string, string> = { title: 'Import &amp; Export', ...attributes, href: '#', 'data-et-core-modal': `[data-et-core-portability='${esc_attr(context)}']` };
	const string = Object.entries(attrs).map(([k, v]) => `${esc_attr(k)}="${esc_attr(v)}" `).join('');
	return `<a ${string.trim()}><span>${esc_html(attrs.title)}</span></a>`;
}

// ---- ET_Core_Portability: the import and the export ----
//
// PHP's values as Php values (src/php.ts): a PHP array is a Map, in PHP's key order; an object (stdClass, a WP_Post) a PhpObject.
// The temporary files (PHP's wp_tempnam() files and the uploaded JSON) are R2 objects (tmp/…, wp-content/uploads/…), registered
// in the _et_core_portability_temp_files option as in PHP. $_POST here is not slashed: where PHP takes stripcslashes() or
// stripslashes() of a posted value (wp_magic_quotes() slashed it), that is the value as it came.

// What PHP's wp_send_json() / wp_send_json_error() half way through ends the request with (maybe_paginate_images(), export()):
// thrown here, sent by the ajax action that ran it.
export class PortabilityExit { constructor(readonly response: unknown) {} }
export async function portability_ajax(wp: WP, r: ThemeAjaxRequest, action: (wp: WP, r: ThemeAjaxRequest) => Promise<string>): Promise<string> {
	try {
		return await action(wp, r);
	} catch (e) {
		if (e instanceof PortabilityExit) return wp_send_json(r, e.response);
		throw e;
	}
}

// A registered portability (et_core_portability_register()'s arguments, as et_core_cache_get() gives them back).
export type Instance = { context: string; name: string; type: 'post' | 'post_type' | 'options' | 'theme_builder' | false; target: string | false; include: Set<string>; exclude: Set<string> };

// @ports wp-content/themes/Divi/core/components/Portability.php et_core_portability_load 4.27.6
// @ports wp-content/themes/Divi/core/components/Portability.php et_core_portability_register 4.27.6 (what admin_init registered:
// et_pb_register_builder_portabilities, et_epanel_register_portability, et_divi_register_customizer_portability,
// et_theme_builder_load_portability; null for a context none of them registered for this user)
// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_register_builder_portabilities 4.27.6
// @ports wp-content/themes/Divi/epanel/core_functions.php et_epanel_register_portability 4.27.6
// @ports wp-content/themes/Divi/functions.php et_divi_register_customizer_portability 4.27.6
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/admin.php et_theme_builder_load_portability 4.27.6
export async function et_core_portability_load(wp: WP, context: string): Promise<Instance | null> {
	const base = { context, include: new Set<string>(), exclude: new Set<string>(), target: false as string | false };
	// The ePanel's options (et_load_core_options()): included by the Theme Options', excluded by the Customizer's.
	const epanel_ids = async () => {
		const { EPANEL } = await import('../../options_divi');
		return new Set(EPANEL.options.filter((o): o is { id: string } => !!o && typeof o === 'object' && !Array.isArray(o) && typeof (o as { id?: unknown }).id === 'string').map(o => o.id));
	};
	switch (context) {
		case 'et_pb_roles':
			if (!(await current_user_can(wp, 'edit_theme_options'))) return null;
			return { ...base, name: 'Divi Role Editor Settings', type: 'options', target: 'et_pb_role_settings' };
		case 'et_builder':
			if (!(await current_user_can(wp, 'edit_posts'))) return null;
			return { ...base, name: 'Divi Builder Layout', type: 'post' };
		case 'et_builder_layouts':
			if (!(await current_user_can(wp, 'edit_posts'))) return null;
			return { ...base, name: 'Divi Builder Layouts', type: 'post_type', target: 'et_pb_layout' };
		case 'epanel': case 'epanel_temp':
			return { ...base, name: 'Divi Theme Options', type: 'options', target: context === 'epanel' ? 'et_divi' : `et_divi_${wp.user?.ID ?? 0}`, include: await epanel_ids() };
		case 'et_divi_mods':
			return { ...base, name: 'Divi Customizer Settings', type: 'options', target: 'et_divi', exclude: await epanel_ids() };
		case 'et_theme_builder':
			if (!(await et_pb_is_allowed(wp, 'theme_builder'))) return null;
			return { ...base, name: 'Divi Theme Builder', type: 'theme_builder' };
		case 'et_code_snippets':
			throw new Error("BINA's Divi Code Snippets portability (et_code_snippets) is not ported yet.");
	}
	return null;
}

// ---- PHP's ways with arrays ----

// A Php value as a PHP array: a Map (an object's properties, a list's indexes).
export function to_array(v: Php | undefined): Map<string, Php> {
	if (v instanceof Map) return new Map(v);
	if (Array.isArray(v)) return new Map(v.map((x, i) => [String(i), x]));
	if (v === undefined || v === null) return new Map();
	return new Map([['0', v]]); // (array) of a scalar
}
const is_int_key = (k: string) => /^(0|-?[1-9]\d*)$/.test(k);
const is_array = (v: Php | undefined): v is Map<string, Php> | Php[] => Array.isArray(v) || (v instanceof Map && !(v instanceof PhpObject));
const entries_of = (v: Php | undefined): [string, Php][] => (v instanceof Map ? [...v] : Array.isArray(v) ? v.map((x, i) => [String(i), x]) : []);
// @ports PHP array_merge (string keys: the later value in the earlier place; integer keys renumbered, appended)
export function array_merge(...arrays: (Php | undefined)[]): Map<string, Php> {
	const out = new Map<string, Php>();
	let next = 0;
	for (const array of arrays) {
		for (const [k, v] of entries_of(array)) {
			if (is_int_key(k)) out.set(String(next++), v);
			else out.set(k, v);
		}
	}
	return out;
}
// $array['a']['b'] as PHP reads it (an array's key, an object's property): undefined when not set.
const at = (v: Php | undefined, ...keys: string[]): Php | undefined => {
	for (const key of keys) {
		if (v instanceof Map) v = v.get(key);
		else if (Array.isArray(v)) v = v[Number(key)];
		else return undefined;
		if (v === undefined) return undefined;
	}
	return v;
};
// isset(): set and not null.
const isset = (v: Php | undefined) => v !== undefined && v !== null;
const strval_php = (v: Php | undefined): string => (v === null || v === undefined || v === false ? '' : v === true ? '1' : typeof v === 'object' ? 'Array' : String(v));
// @ports PHP intval
const intval_php = (v: Php | undefined): number => {
	if (typeof v === 'number') return Math.trunc(v);
	if (typeof v === 'boolean') return v ? 1 : 0;
	if (typeof v === 'string') { const m = /^[ \t\n\r\v\f]*([+-]?\d+)/.exec(v); return m ? Number(m[1]) : 0; }
	if (v instanceof Map) return v.size ? 1 : 0;
	if (Array.isArray(v)) return v.length ? 1 : 0;
	return 0;
};
const is_int = (v: Php | undefined): v is number => typeof v === 'number' && Number.isInteger(v);
// @ports wp-includes/functions.php wp_validate_boolean 7.2
const wp_validate_boolean = (v: Php | undefined) => (typeof v === 'boolean' ? v : typeof v === 'string' && v.toLowerCase() === 'false' ? false : !php_empty_php(v));
// The posted value, as sanitize_text_field() takes it.
const posted = (r: ThemeAjaxRequest, key: string) => strval_php(r.post[key] as Php);
// @ports PHP stripcslashes (C-style escapes: \n, \t, …, octal and hex; any other backslash dropped)
export function stripcslashes(s: string): string {
	const map: Record<string, string> = { n: '\n', t: '\t', r: '\r', a: '\x07', v: '\v', b: '\b', f: '\f' };
	return s.replace(/\\(x[0-9a-fA-F]{1,2}|[0-7]{1,3}|[\s\S]?)/g, (_m, e: string) => {
		if (e === '') return '';
		if (e[0] === 'x' && e.length > 1) return String.fromCharCode(parseInt(e.slice(1), 16));
		if (/^[0-7]/.test(e)) return String.fromCharCode(parseInt(e, 8) & 0xff);
		return map[e] ?? e;
	});
}
// @ports PHP rawurldecode (a malformed %XX left as it is)
const rawurldecode = (s: string) => s.replace(/(%[0-9a-fA-F]{2})+/g, m => { try { return decodeURIComponent(m); } catch { return m; } });
// @ports PHP base64_encode / base64_decode
const base64_encode = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');
const base64_decode = (s: string) => new Uint8Array(Buffer.from(s, 'base64'));
const same_bytes = (a: Uint8Array | false, b: Uint8Array | false) => !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);

// ---- WP_Filesystem (direct): R2 ----
// @ports wp-admin/includes/class-wp-filesystem-direct.php WP_Filesystem_Direct::get_contents 7.2
const fs_get_contents = async (wp: WP, file: string | false): Promise<string | false> => (file ? (await wp.env.UPLOADS.get(file))?.text() ?? false : false);
const fs_get_bytes = async (wp: WP, file: string | false): Promise<Uint8Array | false> => {
	const obj = file ? await wp.env.UPLOADS.get(file) : null;
	return obj ? new Uint8Array(await obj.arrayBuffer()) : false;
};
// @ports wp-admin/includes/class-wp-filesystem-direct.php WP_Filesystem_Direct::put_contents 7.2
const fs_put_contents = async (wp: WP, file: string | false, contents: string | Uint8Array) => { if (file) await wp.env.UPLOADS.put(file, contents); };
// @ports wp-admin/includes/class-wp-filesystem-direct.php WP_Filesystem_Direct::exists 7.2
const fs_exists = async (wp: WP, file: string | false) => !!file && !!(await wp.env.UPLOADS.head(file));
// @ports wp-admin/includes/class-wp-filesystem-direct.php WP_Filesystem_Direct::delete 7.2 (false when there is no such file)
const fs_delete = async (wp: WP, file: string | false) => {
	if (!(await fs_exists(wp, file))) return false;
	await wp.env.UPLOADS.delete(file as string);
	return true;
};

// ---- The temporary files ----

const TEMP_FILES = '_et_core_portability_temp_files';
const temp_files_option = async (wp: WP) => to_array(php_of(await get_option(wp, TEMP_FILES, [])));

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::has_temp_file 4.27.6
export async function has_temp_file(wp: WP, id: string, group: string): Promise<string | false> {
	const file = at(await temp_files_option(wp), group, id);
	return typeof file === 'string' && await fs_exists(wp, file) ? file : false;
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::temp_file 4.27.6
export async function temp_file(wp: WP, id: string, group: string, temp_file_: string | false = false, content = ''): Promise<string> {
	const temp_files = await temp_files_option(wp);
	const files = to_array(temp_files.get(group));
	const existing = files.get(id);
	if (typeof existing === 'string' && await fs_exists(wp, existing)) return existing;
	const file = temp_file_ || await wp_tempnam(wp);
	files.set(id, file);
	temp_files.set(group, files);
	await update_option(wp, TEMP_FILES, php_value(temp_files), false);
	if (!php_empty_php(content)) await fs_put_contents(wp, file, content);
	return file;
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::get_temp_file_contents 4.27.6
export async function get_temp_file_contents(wp: WP, id: string, group: string): Promise<string> {
	const file = await has_temp_file(wp, id, group);
	if (!file) return '';
	return (await fs_get_contents(wp, file)) || '';
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::delete_temp_files 4.27.6
export async function delete_temp_files(wp: WP, group: string | boolean = false, defined_files: Map<string, Php> | false = false): Promise<void> {
	const temp_files = await temp_files_option(wp);
	// Remove all temp files accross all groups if group is true.
	if (group === true) {
		for (const group_id of temp_files.keys()) await delete_temp_files(wp, group_id);
	}
	const key = group === true ? '1' : group === false ? '' : group;
	if (!isset(temp_files.get(key))) return;
	const files = to_array(temp_files.get(key));
	const delete_files = defined_files && defined_files.size ? defined_files : files;
	for (const id of delete_files.keys()) {
		const file = files.get(id);
		if (isset(file) && await fs_delete(wp, strval_php(file))) files.delete(id);
	}
	if (!files.size) temp_files.delete(key);
	else temp_files.set(key, files);
	if (!temp_files.size) await delete_option(wp, TEMP_FILES);
	else await update_option(wp, TEMP_FILES, php_value(temp_files), false);
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::get_timestamp 4.27.6 (hrtime( true ): the
// time in nanoseconds)
export function get_timestamp(r: ThemeAjaxRequest): string {
	if (!php_empty_php(r.post.timestamp as Php)) return sanitize_text_field(posted(r, 'timestamp'));
	return String(BigInt(Date.now()) * 1_000_000n + BigInt(Math.floor(Math.random() * 1e6)));
}

// ---- Validation ----

type Validation = Record<string, (v: Php) => Php | Promise<Php>>;
// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::validate 4.27.6
// The array with its values (at any depth) through the field's callback, else kept for a user who can post unfiltered HTML
// and through wp_kses_post() for the others; false when it is not an array.
export async function validate(wp: WP, data: Php | undefined, fields_validation: Validation = {}): Promise<Map<string, Php> | false> {
	if (!is_array(data)) return false;
	const out = to_array(data);
	for (const [key, value] of out) {
		if (php_empty_php(value)) continue;
		if (is_array(value)) out.set(key, await validate(wp, value, fields_validation));
		else if (fields_validation[key]) out.set(key, await fields_validation[key](value));
		else if (!(await current_user_can(wp, 'unfiltered_html'))) out.set(key, wp_kses_post(strval_php(value)));
	}
	return out;
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::_filter_post_data 4.27.6 (filter_var( …,
// FILTER_SANITIZE_STRING, FILTER_FLAG_NO_ENCODE_QUOTES ): its tags stripped; a value with a tag is not ported yet)
function _filter_post_data(data: string): string {
	if (data.includes('<')) throw new Error("BINA's FILTER_SANITIZE_STRING of posted presets or colors with HTML tags in them is not ported yet.");
	return data;
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::apply_query 4.27.6
// The data restricted to the registered options: `set` (data to export or import) keeps the included ones and drops the
// excluded ones, `unset` (what the database has) the other way round.
export function apply_query(instance: Instance, data: Php | undefined, method: 'set' | 'unset'): Map<string, Php> {
	const operator = method === 'set';
	const out = to_array(data);
	for (const id of [...out.keys()]) {
		if (instance.exclude.size && instance.exclude.has(id) === operator) out.delete(id);
		if (instance.include.size && instance.include.has(id) === !operator) out.delete(id);
	}
	return out;
}

// ---- The export ----

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::export 4.27.6 (prevent_failure(): nothing to
// raise here; the paginated requests and the final one end with wp_send_json(), thrown as PortabilityExit)
export async function export_(wp: WP, r: ThemeAjaxRequest, instance: Instance, return_ = false, include_used_presets = false): Promise<Map<string, Php>> {
	const timestamp = get_timestamp(r);
	const temp_file_id = await sanitize_file_name(timestamp);
	let temp = await has_temp_file(wp, temp_file_id, 'et_core_export');
	const apply_global_presets = r.post.apply_global_presets !== undefined ? wp_validate_boolean(r.post.apply_global_presets as Php) : false;
	let global_presets: Php = '';
	let global_colors: Php = '';
	let data: Map<string, Php>;

	if (temp) {
		const file_data = json_decode((await fs_get_contents(wp, temp)) || '');
		data = to_array(prop(file_data, 'data'));
		global_presets = prop(file_data, 'presets') ?? null;
		global_colors = prop(file_data, 'global_colors') ?? null;
	} else {
		temp = await temp_file(wp, temp_file_id, 'et_core_export');
		data = new Map();
		if (instance.type === 'options') {
			data = to_array(php_of(await get_option(wp, instance.target as string, [])));
			// Export the Customizer "Additional CSS" value as well.
			data.set('wp_custom_css', await wp_get_custom_css(wp));
		}
		if (instance.type === 'post') {
			if (r.post.post === undefined && r.post.content === undefined) throw new PortabilityExit({ success: false });
			// No post_content in fields_validation: the default case for no fields_validation runs it through perms based
			// wp_kses_post, which is exactly what we want.
			const post_data = await validate(wp, new Map<string, Php>([['post_content', posted(r, 'content')], ['ID', r.post.post === undefined ? null : r.post.post as Php]]), { ID: intval_php }) as Map<string, Php>;
			data = new Map([[strval_php(post_data.get('ID')), post_data.get('post_content') ?? null]]);
			if (r.post.global_presets !== undefined) global_presets = json_decode(_filter_post_data(posted(r, 'global_presets')));
			if (r.post.global_colors !== undefined) global_colors = json_decode(_filter_post_data(posted(r, 'global_colors')));
			if (include_used_presets) {
				const shortcode_object = await et_fb_process_shortcode(wp, strval_php(post_data.get('post_content')));
				const used_global_presets = array_merge(await get_used_global_presets(wp, shortcode_object, new Map()), new Map());
				if (used_global_presets.size) global_presets = new PhpObject(used_global_presets);
				const used_global_colors = _get_used_global_colors(shortcode_object, new Map(), global_presets);
				if (used_global_colors.size) global_colors = await _get_global_colors_data(wp, used_global_colors);
			}
		}
		if (instance.type === 'post_type') data = await export_posts_query(wp, r, instance);
		if (instance.type === 'theme_builder' || instance.type === false) throw new Error(`BINA's portability export of ${instance.context} through et_core_portability_export is not ported.`);
		data = apply_query(instance, data, 'set');

		// Export Google API settings.
		if (instance.context === 'epanel' || instance.context === 'epanel_temp') {
			const et_google_api_settings = to_array(php_of(await get_option(wp, 'et_google_api_settings', [])));
			// Unset google api_key settings to prevent exporting it.
			et_google_api_settings.delete('api_key');
			data.set('et_google_api_settings', et_google_api_settings);
		}

		if (instance.type === 'post_type') {
			let used_global_presets = new Map<string, Php>();
			let used_global_colors = new Map<string, Php>();
			for (const post of data.values()) {
				const shortcode_object = await et_fb_process_shortcode(wp, strval_php(prop(post, 'post_content')));
				// We have to always process global presets to get the global colors correctly.
				const global_presets_from_post = await get_used_global_presets(wp, shortcode_object, used_global_presets);
				used_global_presets = array_merge(global_presets_from_post, used_global_presets);
				used_global_colors = _get_used_global_colors(shortcode_object, used_global_colors, global_presets_from_post);
				if (apply_global_presets) (post as PhpObject).set('post_content', await et_fb_process_to_shortcode(wp, shortcode_object, { apply_global_presets: true }, '', false));
			}
			if (used_global_presets.size) global_presets = new PhpObject(used_global_presets);
			if (used_global_colors.size) global_colors = await _get_global_colors_data(wp, used_global_colors);
		}

		// put contents into file, this is temporary, if images get paginated, this content will be brought back out of a temp
		// file in paginated request
		await fs_put_contents(wp, temp, php_json(new Map<string, Php>([['data', data], ['presets', global_presets], ['global_colors', global_colors]])));
	}

	const thumbnails = await _get_thumbnail_images(wp, data);
	const images = await get_data_images(wp, data);
	const out = new Map<string, Php>([
		['context', instance.context], ['data', data], ['presets', global_presets], ['global_colors', global_colors],
		['images', await maybe_paginate_images(wp, r, images, 'encode_images', timestamp)], ['thumbnails', thumbnails],
	]);
	// Return exported content instead of printing it
	if (return_) return array_merge(out, new Map([['timestamp', timestamp]]));
	await fs_put_contents(wp, temp, php_json(out));
	throw new PortabilityExit({ success: true, data: { timestamp } });
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::export_posts_query 4.27.6
// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_modify_portability_export_wp_query 4.27.6 (predefined layouts left out)
// @ports wp-includes/post.php get_posts 7.2 (published, newest first; post__in: the selection)
// @ports wp-includes/meta.php get_metadata 7.2 (all the post's meta: each key's values as stored, in the order added)
// @ports wp-includes/taxonomy.php wp_get_object_terms 7.2 (the post type's taxonomies, by name)
// The posts as WP_Post objects (no author or guid), each with its meta and its terms (parents before children).
async function export_posts_query(wp: WP, r: ThemeAjaxRequest, instance: Instance): Promise<Map<string, Php>> {
	const target = instance.target as string;
	let include: number[] = [];
	// Only include selected posts if set and not empty.
	if (r.post.selection !== undefined) {
		const selection = json_decode(posted(r, 'selection'), true);
		if (!php_empty_php(selection)) include = entries_of(selection).map(([, v]) => intval_php(v));
	}
	const filters = context_post_filter(instance.context);
	const { results } = await wp.db.prepare(`SELECT * FROM wp_posts p WHERE p.post_type = ? AND p.post_status = 'publish'${include.length ? ` AND p.ID IN (${include.map(() => '?').join(', ')})` : ''}${filters}
		ORDER BY p.post_date DESC, p.ID DESC`).bind(target, ...include).all<Record<string, unknown>>();
	const taxonomies = get_object_taxonomies(wp, target);
	const posts = new Map<string, Php>();
	for (const row of results) {
		// WP_Post's properties in their order, as get_post() sanitizes them ('raw': ID, post_parent and menu_order integers).
		const post = new PhpObject();
		for (const key of ['ID', 'post_author', 'post_date', 'post_date_gmt', 'post_content', 'post_title', 'post_excerpt', 'post_status', 'comment_status', 'ping_status', 'post_password',
			'post_name', 'to_ping', 'pinged', 'post_modified', 'post_modified_gmt', 'post_content_filtered', 'post_parent', 'guid', 'menu_order', 'post_type', 'post_mime_type', 'comment_count']) {
			const v = row[key];
			post.set(key, ['ID', 'post_parent', 'menu_order'].includes(key) ? Number(v) : String(v ?? ''));
		}
		post.set('filter', 'raw');
		post.delete('post_author');
		post.delete('guid');
		const id = Number(row.ID);
		posts.set(String(id), post);
		// Include post meta.
		const post_meta = await get_post_meta_raw(wp, id);
		if (post_meta.has('_edit_lock')) { post_meta.delete('_edit_lock'); post_meta.delete('_edit_last'); }
		post.set('post_meta', post_meta);
		// Include terms.
		const get_terms: Term_[] = taxonomies.length ? (await wp.db.prepare(`SELECT t.term_id, t.name, t.slug, tt.taxonomy, tt.description, tt.parent FROM wp_terms t
			JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id JOIN wp_term_relationships tr ON tr.term_taxonomy_id = tt.term_taxonomy_id
			WHERE tt.taxonomy IN (${taxonomies.map(() => '?').join(', ')}) AND tr.object_id = ? ORDER BY t.name ASC`).bind(...taxonomies, id).all<Term_>()).results : [];
		const terms = new Map<number, Term_>();
		// Order terms to make sure children are after the parents.
		let term: Term_ | undefined;
		while ((term = get_terms.shift())) {
			if (term.parent === 0 || terms.has(term.parent)) terms.set(term.term_id, term);
			// if parent category is also exporting then add the term to the end of the list and process it later otherwise add a term as usual
			else if (is_parent_term_included(get_terms, term.parent)) get_terms.push(term);
			else terms.set(term.term_id, term);
		}
		const post_terms = new Map<string, Php>();
		for (const t of terms.values()) {
			let parent_slug: Php = 0;
			let parents_data: Php = new Map();
			if (t.parent) {
				parent_slug = terms.has(t.parent) ? terms.get(t.parent)!.slug : await get_parent_slug(wp, t.parent, t.taxonomy);
				parents_data = await get_all_parents(wp, t.parent, t.taxonomy);
			}
			post_terms.set(String(t.term_id), new Map<string, Php>([['name', t.name], ['slug', t.slug], ['taxonomy', t.taxonomy], ['parent', parent_slug], ['all_parents', parents_data], ['description', t.description]]));
		}
		post.set('terms', post_terms);
	}
	return posts;
}
type Term_ = { term_id: number; name: string; slug: string; taxonomy: string; description: string; parent: number };
// apply_filters( "et_core_portability_export_wp_query_{$context}" ): the Divi Library's meta_query.
const context_post_filter = (context: string) => (context === 'et_builder_layouts'
	? " AND (NOT EXISTS (SELECT 1 FROM wp_postmeta m WHERE m.post_id = p.ID AND m.meta_key = '_et_pb_predefined_layout') OR EXISTS (SELECT 1 FROM wp_postmeta m WHERE m.post_id = p.ID AND m.meta_key = '_et_pb_predefined_layout' AND m.meta_value NOT LIKE '%on%'))"
	: '');
// get_post_meta( $id ): every key, with its values as stored (not unserialized), in the order they were added.
export async function get_post_meta_raw(wp: WP, id: number): Promise<Map<string, Php>> {
	const { results } = await wp.db.prepare('SELECT meta_key, meta_value FROM wp_postmeta WHERE post_id = ? ORDER BY meta_id').bind(id).all<{ meta_key: string; meta_value: string | null }>();
	const meta = new Map<string, Php>();
	for (const row of results) {
		const list = (meta.get(row.meta_key) as Php[] | undefined) ?? [];
		list.push(row.meta_value ?? null);
		meta.set(row.meta_key, list);
	}
	return meta;
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::is_parent_term_included 4.27.6
const is_parent_term_included = (terms_list: Term_[], parent_id: number) => terms_list.some(t => t.term_id === parent_id);

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::get_parent_slug 4.27.6
async function get_parent_slug(wp: WP, parent_id: number, taxonomy: string): Promise<Php> {
	const term_data = await get_term(wp, parent_id, taxonomy);
	return !term_data || term_data.slug === '' ? 0 : term_data.slug;
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::get_all_parents 4.27.6
// Every parent's data by slug, the furthest first, so the hierarchy can be restored on import.
async function get_all_parents(wp: WP, parent_id: number, taxonomy: string): Promise<Map<string, Php>> {
	const parents: [string, Php][] = [];
	let parent = parent_id;
	while (parent !== 0) {
		const parent_term_data = await get_term(wp, parent, taxonomy);
		if (!parent_term_data) throw new Error("BINA's export of a term whose parent is gone (PHP's error) is not ported.");
		const entry = new Map<string, Php>([['name', parent_term_data.name], ['description', parent_term_data.description],
			['parent', parent_term_data.parent !== 0 ? await get_parent_slug(wp, parent_term_data.parent, taxonomy) : 0]]);
		const i = parents.findIndex(([slug]) => slug === parent_term_data.slug);
		if (i >= 0) parents[i][1] = entry; else parents.push([parent_term_data.slug, entry]);
		parent = parent_term_data.parent;
	}
	// reverse order of items, to simplify the restoring process
	return new Map(parents.reverse());
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::download_export 4.27.6 (the name as given,
// else the context's)
async function download_export(wp: WP, instance: Instance | null): Promise<Response> {
	const timestamp = wp.url.searchParams.get('timestamp');
	const name = wp.url.searchParams.has('name') ? sanitize_text_field(rawurldecode(wp.url.searchParams.get('name') ?? '')) : instance?.name ?? '';
	const file = await temp_file(wp, await sanitize_file_name(timestamp ?? ''), 'et_core_export');
	const body = (await fs_exists(wp, file)) ? (await fs_get_contents(wp, file)) || '' : '';
	await delete_temp_files(wp, 'et_core_export');
	return new Response(body, {
		headers: { ...nocache_headers, 'Content-Description': 'File Transfer', 'Content-Disposition': `attachment; filename="${name}.json"`, 'Content-Type': 'application/json', Pragma: 'no-cache' },
	});
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::download_file 4.27.6
export async function download_file(wp: WP, r: ThemeAjaxRequest, filename: string, temp_file_id: string, temp: string): Promise<string> {
	const name = await sanitize_file_name(filename);
	const body = (await fs_exists(wp, temp)) ? (await fs_get_contents(wp, temp)) || '' : '';
	await delete_temp_files(wp, 'et_core_export', new Map([[temp_file_id, temp]]));
	r.died = { status: 200, headers: { ...nocache_headers, 'Content-Description': 'File Transfer', 'Content-Disposition': `attachment; filename="${name}.json"`, 'Content-Type': 'application/json', Pragma: 'no-cache' } };
	return body; // wp_die(): its empty message
}

// ---- Images ----

const IMAGES_PER_CHUNK = 5;
type ImageMethod = 'encode_images' | 'upload_images';

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::chunk_images 4.27.6 (the
// et_core_portability_paginate_images filter: true)
// Five images at a time: this chunk's through `method`, with the earlier chunks' kept in a temporary file till the last.
export async function chunk_images(wp: WP, images: Map<string, Php>, method: ImageMethod, id: string, chunk = 0): Promise<{ ready: boolean; chunks: number | PhpFloat; images: Map<string, Php> }> {
	let chunks: number | PhpFloat = 1;
	let out: Map<string, Php>;
	if (images.size > IMAGES_PER_CHUNK) {
		chunks = new PhpFloat(Math.ceil(images.size / IMAGES_PER_CHUNK)); // ceil(): a float
		const slice = IMAGES_PER_CHUNK * chunk;
		out = await run_image_method(wp, array_merge([...images].slice(slice, slice + IMAGES_PER_CHUNK).reduce((m, [k, v]) => m.set(k, v), new Map<string, Php>())), method);
		const temp_file_id = await sanitize_file_name(`images_${id}`);
		const temp = await temp_file(wp, temp_file_id, 'et_core_export');
		const temp_images = json_decode((await fs_get_contents(wp, temp)) || '', true);
		if (is_array(temp_images)) out = array_merge(temp_images, out);
		if (chunk + 1 < chunks.value) await fs_put_contents(wp, temp, php_json(out));
		else await delete_temp_files(wp, 'et_core_export', new Map([[temp_file_id, temp]]));
	} else {
		out = await run_image_method(wp, images, method);
	}
	return { ready: chunk + 1 >= (chunks instanceof PhpFloat ? chunks.value : chunks), chunks, images: out };
}
const run_image_method = (wp: WP, images: Map<string, Php>, method: ImageMethod) => (method === 'encode_images' ? encode_images(wp, [...images.values()]) : upload_images(wp, images));

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::maybe_paginate_images 4.27.6
// The images of the posted page, and a page that is not the last answered as {page, total_pages, timestamp}.
async function maybe_paginate_images(wp: WP, r: ThemeAjaxRequest, images: Map<string, Php>, method: ImageMethod, timestamp: string): Promise<Map<string, Php>> {
	const page = r.post.page !== undefined ? intval_php(r.post.page as Php) : 1;
	const result = await chunk_images(wp, images, method, timestamp, Math.max(page - 1, 0));
	if (!result.ready) throw new PortabilityExit({ page, total_pages: result.chunks, timestamp });
	return result.images;
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::_get_thumbnail_images 4.27.6 (a post's
// meta is an object only once it comes back from the temporary file: the first request's are arrays, which have no property)
async function _get_thumbnail_images(wp: WP, data: Map<string, Php>): Promise<Map<string, Php>> {
	const thumbnails = new Map<string, Php>();
	for (const post_data of data.values()) {
		// If post has thumbnail.
		const thumbnail = prop(prop(post_data, 'post_meta'), '_thumbnail_id');
		if (php_empty_php(prop(post_data, 'post_meta')) || php_empty_php(thumbnail)) continue;
		const { get_the_post_thumbnail_url } = await import('../../../../../wp-includes/post-thumbnail-template');
		// If thumbnail image found in the WP Media library.
		if (await get_the_post_thumbnail_url(wp, intval_php(prop(post_data, 'ID')))) {
			const thumbnail_id = intval_php(at(thumbnail, '0'));
			thumbnails.set(String(thumbnail_id), await encode_images(wp, [thumbnail_id]));
		}
	}
	return thumbnails;
}

// The attributes images are taken from (src, image_url, … and their hover, tablet and phone values).
const IMAGES_SRC = ['src', 'image_url', 'background_image', 'image', 'url', 'bg_img_?\\d?'].flatMap(b => [b, `${b}__hover`, `${b}_tablet`, `${b}_phone`]);

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::get_data_images 4.27.6
// The images in the data (attributes and gallery ids in shortcodes or HTML, values that are image URLs), keyed by themselves.
export async function get_data_images(wp: WP, data: Php | undefined, force = false): Promise<Map<string, Php>> {
	if (php_empty_php(data)) return new Map();
	let images = new Map<string, Php>();
	for (const [, raw] of entries_of(data)) {
		let value: Php = raw;
		// If the $value is an object and there is no post_content property, it's unlikely to contain any image data so we can
		// continue with the next iteration.
		if (value instanceof PhpObject && !value.has('post_content')) continue;
		if (value instanceof Map || Array.isArray(value)) {
			// If the $value contains the post_content property, set $value to use this object's property value instead of the
			// entire object.
			if (value instanceof PhpObject) value = value.get('post_content') ?? null;
			images = array_merge(images, await get_data_images(wp, to_array(value)));
			continue;
		}
		const text = strval_php(value);
		// Extract images from HTML or shortcodes.
		const matches = [...text.matchAll(new RegExp(`(${IMAGES_SRC.join('|')})="(?<src>\\w+[^"]*)"`, 'gi'))].map(m => m.groups!.src);
		for (const [key, src] of matches.map((s, i) => [i, s] as const).filter(([i, s]) => matches.indexOf(s) === i)) {
			images = array_merge(images, await get_data_images(wp, new Map([[String(key), src]])));
		}
		// Extract images from shortcodes gallery.
		const galleries = [...text.matchAll(/gallery_ids="(?<ids>\w+[^"]*)"/gi)].map(m => m.groups!.ids);
		for (const ids of galleries.filter((s, i) => galleries.indexOf(s) === i)) {
			for (const image_id of ids.replaceAll(' ', '').split(',')) {
				images = array_merge(images, await get_data_images(wp, [intval_php(image_id)], true));
			}
		}
		if (/^.+?\.(jpg|jpeg|jpe|png|gif|svg|webp)/.test(text) || force) {
			// Skip if the value is not a valid URL or an image ID (integer).
			if (!((typeof value === 'string' && await wp_http_validate_url(wp, value)) || is_int(value))) continue;
			// Skip if the images array already contains the value to avoid duplicates.
			if (images.has(text)) continue;
			images.set(text, value);
		}
	}
	return images;
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::_get_attachment_id_by_url 4.27.6
// The attachment whose guid is the URL, or the URL without a thumbnail size suffix (the longer guid first).
async function _get_attachment_id_by_url(wp: WP, url: string): Promise<number> {
	// Remove any thumbnail size suffix from the filename and use that as a fallback.
	const fallback_url = url.replace(/-\d+x\d+(\.[^.]+)$/i, '$1');
	const row = await wp.db.prepare("SELECT ID AS id FROM wp_posts WHERE post_type = 'attachment' AND guid IN (?, ?) ORDER BY length(guid) DESC").bind(sanitize_url(url), sanitize_url(fallback_url)).first<{ id: number }>();
	return Number(row?.id ?? 0);
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::encode_images 4.27.6
// Each image's file in base64 (an attachment's, else fetched from its URL), keyed by its URL, with its attachment id.
export async function encode_images(wp: WP, images: Php[]): Promise<Map<string, Php>> {
	const encoded = new Map<string, Php>();
	for (let url of images) {
		let id = 0;
		let image = '';
		if (is_int(url)) {
			id = url;
			const post = await get_post(wp, id);
			url = post ? await wp_get_attachment_url(wp, post) : false;
		} else {
			id = await _get_attachment_id_by_url(wp, strval_php(url));
		}
		if (id > 0) image = await _encode_attachment_image(wp, id);
		// Case 1: No attachment found. Case 2: Attachment found, but file does not exist (may be stored on a CDN, for example).
		if (!image) image = await _encode_remote_image(wp, strval_php(url));
		// All fetching methods have failed - bail on encoding.
		if (!image) continue;
		const entry = new Map<string, Php>([['encoded', image], ['url', url]]);
		// Add image id for replacement purposes.
		if (id > 0) entry.set('id', id);
		encoded.set(strval_php(url), entry);
	}
	return encoded;
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::_encode_attachment_image 4.27.6
async function _encode_attachment_image(wp: WP, id: number): Promise<string> {
	const post = await get_post(wp, id);
	if (!post || !(await current_user_can_post(wp, 'read_post', post))) return '';
	const file = await get_attached_file(wp, id);
	if (!(await fs_exists(wp, file))) return '';
	const image = await fs_get_bytes(wp, file);
	if (!image || !image.length) return '';
	return base64_encode(image);
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::_encode_remote_image 4.27.6
// (wp_remote_get(): any URL, 2 seconds, 2 redirects; an image only)
async function _encode_remote_image(wp: WP, url: string): Promise<string> {
	const request = await wp_remote_get(wp, sanitize_url(url), { timeout: 2, redirection: 2 });
	if (is_error(request)) return '';
	if (!(request.headers['content-type'] ?? '').includes('image')) return '';
	if (!request.bytes.length) return '';
	return base64_encode(request.bytes);
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::upload_images 4.27.6 (the
// et_core_portability_import_attachment_allow_duplicates filter: false)
// @ports wp-includes/post.php get_posts 7.2 (attachments whose _wp_attached_file has the name in it)
// Each image as an attachment: one with the same file content, else a new one (media_handle_sideload()); its replacement URL
// and, for an image given by id (a gallery's), its replacement id.
export async function upload_images(wp: WP, images: Map<string, Php>): Promise<Map<string, Php>> {
	const out = new Map(images);
	for (const [key, image] of images) {
		const basename = await sanitize_file_name(wp_basename(strval_php(at(image, 'url'))));
		let id = 0;
		let url: string | false = '';
		const decoded = base64_decode(strval_php(at(image, 'encoded')));
		const like = `%${basename.replace(/\.[^.]*$/, '').replace(/[\\%_]/g, '\\$&')}%`;
		const { results: attachments } = await wp.db.prepare(`SELECT p.ID FROM wp_posts p JOIN wp_postmeta m ON m.post_id = p.ID AND m.meta_key = '_wp_attached_file'
			WHERE p.post_type = 'attachment' AND p.post_status = 'inherit' AND m.meta_value LIKE ? ESCAPE '\\' GROUP BY p.ID ORDER BY p.post_date DESC, p.ID DESC`).bind(like).all<{ ID: number }>();
		// Avoid duplicates.
		for (const attachment of attachments) {
			const post = await get_post(wp, Number(attachment.ID));
			const attachment_url = post ? await wp_get_attachment_url(wp, post) : false;
			const file = await get_attached_file(wp, Number(attachment.ID));
			// Use existing image only if the content matches.
			if (same_bytes(await fs_get_bytes(wp, file), decoded)) {
				id = isset(at(image, 'id')) ? Number(attachment.ID) : 0;
				url = attachment_url;
				break;
			}
		}
		// Create new image.
		if (!url) {
			const temp = await wp_tempnam(wp);
			await fs_put_contents(wp, temp, decoded);
			let temp_deleted = false;
			const filetype = await wp_check_filetype_and_ext(decoded, basename);
			if (attachments.length) {
				// Avoid further duplicates if the proper_filename matches an existing image.
				if (filetype.proper_filename && filetype.proper_filename !== basename) {
					for (const attachment of attachments) {
						const post = await get_post(wp, Number(attachment.ID));
						const attachment_url = post ? await wp_get_attachment_url(wp, post) : false;
						const file = await get_attached_file(wp, Number(attachment.ID));
						const filename = await sanitize_file_name(wp_basename(strval_php(file)));
						// Use existing image only if the basenames and content match.
						if (filename === filetype.proper_filename && same_bytes(await fs_get_bytes(wp, file), decoded)) {
							id = isset(at(image, 'id')) ? Number(attachment.ID) : 0;
							url = attachment_url;
							await fs_delete(wp, temp);
							temp_deleted = true;
							break;
						}
					}
				}
			}
			// (media_handle_sideload() of a temporary file deleted above fails: it is gone)
			const upload = temp_deleted ? { error: 'Specified file failed upload test.' } : await media_handle_sideload(wp, { name: basename, bytes: decoded });
			const attachment_id = typeof upload === 'number' ? upload : 0;
			// Fires when image attachments are created during portability import.
			await do_action(wp, 'et_core_portability_import_attachment_created', attachment_id);
			if (typeof upload === 'number') {
				// Set the replacement as an id if the original image was set as an id (for gallery).
				id = isset(at(image, 'id')) ? upload : 0;
				const post = await get_post(wp, upload);
				url = post ? await wp_get_attachment_url(wp, post) : false;
			}
			// Make sure the temporary file is removed (media_handle_sideload() moved it, or it failed).
			await fs_delete(wp, temp);
		}
		const entry = to_array(image);
		// Only declare the replace if a url is set.
		if (id > 0) entry.set('replacement_id', id);
		if (url) entry.set('replacement_url', url);
		out.set(key, entry);
	}
	return out;
}
// @ports wp-includes/formatting.php wp_basename 7.2
const wp_basename = (path: string) => decodeURIComponent(encodeURIComponent(path).replace(/%2F/gi, '/').replace(/%5C/gi, '\\').replace(/\\/g, '/').replace(/\/+$/, '').split('/').pop() ?? '');

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::replace_image_url 4.27.6
// The image's old URL (and, in a gallery's ids, its old id) replaced by the new one. A scalar comes back as a string.
function replace_image_url(subject: Php, image: Php): Php {
	let out: Php = subject;
	if (isset(at(image, 'replacement_id')) && isset(at(image, 'id'))) {
		const search = strval_php(at(image, 'id')), replacement = strval_php(at(image, 'replacement_id'));
		out = strval_php(out).replace(new RegExp(`(gallery_ids=.*?)${search.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(.*?)`, 'g'), (_m, a: string, b: string) => `${a}${replacement}${b}`);
	}
	const url = at(image, 'url'), replacement_url = at(image, 'replacement_url');
	if (isset(url) && isset(replacement_url) && url !== replacement_url) out = strval_php(out).replaceAll(strval_php(url), strval_php(replacement_url));
	return out;
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::replace_images_urls 4.27.6
// The data with each new image's URL in place of the old one: each post's own values (not its arrays), or the value.
function replace_images_urls(images: Map<string, Php>, data: Php | undefined): Map<string, Php> {
	const out = to_array(data);
	for (const [post_id, post_data] of out) {
		let value: Php = is_array(post_data) ? to_array(post_data) : post_data;
		for (const image of images.values()) {
			if (value instanceof Map) {
				for (const [param, param_value] of value) if (!is_array(param_value)) value.set(param, replace_image_url(param_value, image));
			} else {
				value = replace_image_url(value, image);
			}
		}
		out.set(post_id, value);
	}
	return out;
}

// ---- Presets and global colors ----

type Shortcode = BuilderData[] | string; // et_fb_process_shortcode(): the modules, or the content when it has no shortcode
const modules_of = (o: Shortcode | unknown): BuilderData[] => (Array.isArray(o) ? o as BuilderData[] : []);
const attrs_of = (module: BuilderData): Record<string, unknown> => (module.attrs && typeof module.attrs === 'object' ? module.attrs as Record<string, unknown> : {});
const module_type_of = async (wp: WP, module: BuilderData) => (await import('../../includes/builder/class-et-builder-element'))
	.maybe_convert_module_type(wp, String(module.type ?? ''), new Map(Object.entries(attrs_of(module)).map(([k, v]) => [k, String(v)])));
// The builder's shortcode object functions (loaded when used: the builder's modules add their hooks as they load).
const et_fb_process_shortcode = async (wp: WP, content: string): Promise<Shortcode> => (await import('../../includes/builder/functions')).et_fb_process_shortcode(wp, content);
const et_fb_process_to_shortcode = async (wp: WP, object: Shortcode, options: Record<string, PhpValue>, library_item_type: string, escape_content_slashes: boolean) =>
	(await import('../../includes/builder/functions')).et_fb_process_to_shortcode(wp, object as unknown as PhpValue, options, library_item_type, escape_content_slashes);

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::_get_global_colors_data 4.27.6
// The global colors the info names, as [id, color data] pairs (et_builder_get_all_global_colors(): the saved ones).
async function _get_global_colors_data(wp: WP, global_colors_info: Map<string, Php>): Promise<Php[]> {
	const global_color_ids = [...new Set(global_colors_info.keys())];
	if (!global_color_ids.length) return [];
	const all_global_colors = to_array(php_of(await et_get_option(wp, 'et_global_colors')));
	const used_colors: Php[] = [];
	for (const color_id of global_color_ids) {
		if (isset(all_global_colors.get(color_id))) used_colors.push([color_id, all_global_colors.get(color_id)!]);
	}
	return used_colors;
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::_get_used_global_colors 4.27.6
// The global colors the modules' global_colors_info names (at every depth, with the presets' at each), merged.
function _get_used_global_colors(shortcode_object: Shortcode, used_global_colors_: Map<string, Php> = new Map(), presets: Php = new Map()): Map<string, Php> {
	let used_global_colors = used_global_colors_;
	for (const module of modules_of(shortcode_object)) {
		const info = attrs_of(module).global_colors_info;
		if (info !== undefined && info !== null) {
			// Retrive global_colors_info from post meta, which saved as string[][].
			const gc_info_prepared = String(info).replaceAll('&#91;', '[').replaceAll('&#93;', ']');
			// Make sure we pass array to array_merge to avoid Fatal Error.
			const gc_info_array = json_decode(gc_info_prepared, true);
			used_global_colors = array_merge(used_global_colors, is_array(gc_info_array) ? gc_info_array : new Map());
		}
		if (Array.isArray(module.content)) used_global_colors = array_merge(used_global_colors, _get_used_global_colors(module.content as BuilderData[], used_global_colors, presets));
	}
	if (!php_empty_php(presets)) {
		for (const [, module_presets] of entries_of(presets)) {
			for (const [, preset] of entries_of(prop(module_presets, 'presets') instanceof Map ? prop(module_presets, 'presets') : undefined)) {
				const info = prop(prop(preset, 'settings'), 'global_colors_info');
				if (!isset(info)) continue;
				const decoded = json_decode(strval_php(info), true);
				if (!is_array(decoded)) throw new Error("BINA's array_merge() of a preset's global_colors_info that is not JSON (PHP's TypeError) is not ported.");
				used_global_colors = array_merge(used_global_colors, decoded);
			}
		}
	}
	return used_global_colors;
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::get_used_global_presets 4.27.6
// The presets the modules use (not the default ones), by module type: {presets: {id: {name, version, settings}}, default}.
async function get_used_global_presets(wp: WP, shortcode_object: Shortcode, used_global_presets_: Map<string, Php> = new Map()): Promise<Map<string, Php>> {
	let used_global_presets = used_global_presets_;
	for (const module of modules_of(shortcode_object)) {
		const module_type = await module_type_of(wp, module);
		const preset_id = await get_module_preset_id(wp, module_type, attrs_of(module));
		const preset = await get_module_preset(wp, module_type, preset_id);
		const settings = preset.get('settings');
		if (preset_id !== 'default' && preset.size !== 0 && (settings instanceof Map ? settings.size : entries_of(to_array(settings)).length) !== 0) {
			if (!used_global_presets.has(module_type)) used_global_presets.set(module_type, new PhpObject([['presets', new PhpObject()]]));
			const used = used_global_presets.get(module_type) as PhpObject;
			const used_presets = used.get('presets') as PhpObject;
			const key = strval_php(preset_id);
			if (!isset(used_presets.get(key))) used_presets.set(key, new PhpObject([['name', preset.get('name') ?? null], ['version', preset.get('version') ?? null], ['settings', settings ?? null]]));
			if (!isset(used.get('default'))) used.set('default', await get_module_default_preset_id(wp, module_type));
		}
		if (Array.isArray(module.content)) used_global_presets = array_merge(used_global_presets, await get_used_global_presets(wp, module.content as BuilderData[], used_global_presets));
	}
	return used_global_presets;
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::get_theme_builder_library_used_global_colors 4.27.6
export const get_theme_builder_library_used_global_colors = (shortcode_object: Shortcode) => _get_used_global_colors(shortcode_object);

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::_get_importing_presets_id_name_pairs 4.27.6
function _get_importing_presets_id_name_pairs(presets: Php): Map<string, Map<string, Php>> {
	const presets_lookup = new Map<string, Map<string, Php>>();
	for (const [module_type, value] of entries_of(presets)) {
		const lookup = new Map<string, Php>();
		presets_lookup.set(module_type, lookup);
		for (const [module_preset_id, preset] of entries_of(at(value, 'presets'))) lookup.set(module_preset_id, at(preset, 'name') ?? null);
	}
	return presets_lookup;
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::_update_shortcode_with_onboarding_preset 4.27.6
// Each module's preset id the site's preset of the same name (the onboarding's presets, imported under a prefix).
async function _update_shortcode_with_onboarding_preset(wp: WP, shortcode_object: Shortcode, presets_lookup: Map<string, Map<string, Php>>) {
	const global_presets = await get_global_presets(wp);
	for (const module of modules_of(shortcode_object)) {
		const module_type = await module_type_of(wp, module);
		if (presets_lookup.has(module_type)) {
			const module_preset_id = attrs_of(module)[MODULE_PRESET_ATTRIBUTE] ?? 'default';
			if (module_preset_id === 'default') continue;
			const module_preset_name = presets_lookup.get(module_type)!.get(String(module_preset_id)) ?? '';
			for (const [preset_id, preset] of entries_of(prop(prop(global_presets, module_type), 'presets'))) {
				if (prop(preset, 'name') === module_preset_name) {
					attrs_of(module)[MODULE_PRESET_ATTRIBUTE] = preset_id;
					break;
				}
			}
		}
		if (Array.isArray(module.content)) await _update_shortcode_with_onboarding_preset(wp, module.content as BuilderData[], presets_lookup);
	}
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::import_global_presets 4.27.6
// The presets added to the site's (a name it has already gets " imported", or with `override_defaults` and a prefix it is left
// out), each module type's default replaced with `override_defaults` (unless `skip_default`), and the history recorded.
export async function import_global_presets(wp: WP, presets: Php, is_temp_presets = false, override_defaults = false, preset_prefix = '', skip_default = false): Promise<boolean> {
	if (!is_array(presets)) return false;
	const global_presets = await get_global_presets(wp);
	const presets_to_import = new Map<string, Map<string, Php>>();
	for (const [module_type, module_presets] of entries_of(presets)) {
		const to_import = new Map<string, Php>();
		presets_to_import.set(module_type, new Map([['presets', to_import]]));
		if (!isset(prop(prop(global_presets, module_type), 'presets'))) global_presets.set(module_type, generate_module_initial_presets_structure(module_type));
		const module_structure = global_presets.get(module_type) as PhpObject;
		if (override_defaults && !skip_default) module_structure.set('default', at(module_presets, 'default') ?? null);
		const local_presets = module_structure.get('presets');
		const local_preset_names: Php[] = [];
		// Skip temp presets ($temp_preset: never set, so none is skipped).
		for (const [, preset] of entries_of(local_presets)) local_preset_names.push(prop(preset, 'name') ?? null);
		for (const [preset_id, preset] of entries_of(at(module_presets, 'presets'))) {
			let name = sanitize_text_field(strval_php(at(preset, 'name')));
			if (override_defaults && preset_prefix) {
				name = `${preset_prefix} ${name}`;
				// No duplicates allowed on override.
				if (local_preset_names.includes(name)) continue;
			} else if (local_preset_names.includes(name)) {
				name += ' imported';
			}
			const now = Math.floor(Date.now() / 1000) * 1000;
			to_import.set(preset_id, new Map<string, Php>([['name', name], ['created', now], ['updated', now], ['version', at(preset, 'version') ?? null], ['settings', at(preset, 'settings') ?? null]]));
		}
	}
	if (is_temp_presets) await et_update_option(wp, GLOBAL_PRESETS_OPTION_TEMP, php_value(presets_to_import as Map<string, Php>));
	// Merge existing Global Presets with imported ones
	for (const [module_type, module_presets] of presets_to_import) {
		for (const [preset_id, preset] of entries_of(module_presets.get('presets'))) {
			const structure_presets = (global_presets.get(module_type) as PhpObject).get('presets') as PhpObject;
			const imported = new PhpObject();
			structure_presets.set(preset_id, imported);
			imported.set('name', sanitize_text_field(strval_php(at(preset, 'name'))));
			imported.set('created', at(preset, 'created') ?? null);
			imported.set('updated', at(preset, 'updated') ?? null);
			imported.set('version', at(preset, 'version') ?? null);
			const settings = new Map<string, Php>();
			for (const [setting_name, value] of entries_of(at(preset, 'settings'))) {
				if (is_array(value)) throw new Error("BINA's sanitize_text_field() of a preset setting that is an array (PHP's TypeError) is not ported.");
				settings.set(sanitize_text_field(setting_name), sanitize_text_field(strval_php(value)));
			}
			// Inject Global colors into imported presets.
			imported.set('settings', new PhpObject(await maybe_set_global_colors(wp, settings)));
		}
	}
	// Update option for product setting (last attr in args list).
	await et_update_product_setting(wp, GLOBAL_PRESETS_OPTION, php_value(global_presets));
	if (!is_temp_presets) await add_global_history_record(wp, php_value(global_presets));
	return true;
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::prepare_to_import_non_duplicate_presets 4.27.6
// The presets without the ones the site has a preset of the same name (trimmed) for.
export async function prepare_to_import_non_duplicate_presets(wp: WP, presets: Php): Promise<Map<string, Php>> {
	const existing_presets = await get_global_presets(wp);
	const existing_names = new Map<string, Set<string>>();
	for (const [module_slug, data] of existing_presets) {
		for (const [, preset] of entries_of(prop(data, 'presets'))) {
			if (!existing_names.has(module_slug)) existing_names.set(module_slug, new Set());
			existing_names.get(module_slug)!.add(strval_php(prop(preset, 'name')).trim());
		}
	}
	const out = to_array(presets);
	for (const [module_slug, data] of out) {
		const module = to_array(data);
		const module_presets = to_array(module.get('presets'));
		for (const [preset_id, preset] of [...module_presets]) {
			if (existing_names.get(module_slug)?.has(strval_php(at(preset, 'name')).trim())) module_presets.delete(preset_id);
		}
		module.set('presets', module_presets);
		out.set(module_slug, module);
	}
	return out;
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::import_global_colors 4.27.6
// The colors added to the site's (et_global_colors): the site's own win, the Customizer's four are left out.
export async function import_global_colors(wp: WP, incoming_global_colors: Php) {
	const excluded_colors = ['gcid-primary-color', 'gcid-secondary-color', 'gcid-heading-color', 'gcid-body-color'];
	let global_colors = new Map<string, Php>();
	for (const [, incoming_gcolor] of entries_of(incoming_global_colors)) {
		const key = strval_php(sanitize_text_fields(at(incoming_gcolor, '0') ?? null));
		// Skip excluded colors.
		if (excluded_colors.includes(key)) continue;
		global_colors.set(key, sanitize_text_fields(at(incoming_gcolor, '1') ?? null));
	}
	const stored_global_colors = php_of(await et_get_option(wp, 'et_global_colors'));
	if (!php_empty_php(stored_global_colors)) global_colors = array_merge(global_colors, stored_global_colors);
	await et_update_option(wp, 'et_global_colors', php_value(global_colors));
}
// @ports wp-content/themes/Divi/core/components/data/Utils.php ET_Core_Data_Utils::sanitize_text_fields 4.27.6
const sanitize_text_fields = (v: Php): Php => (is_array(v) ? new Map(entries_of(v).map(([k, x]) => [k, sanitize_text_fields(x)])) : sanitize_text_field(strval_php(v)));

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::prepare_to_import_layout_presets 4.27.6
// New ids (UUIDs) for the presets being imported, so they cannot collide with the site's: the map of old ids to new ones, by
// module type. `global_presets` is changed in place.
export function prepare_to_import_layout_presets(global_presets: Map<string, Php>): Map<string, Map<string, Php>> {
	const preset_rewrite_map = new Map<string, Map<string, Php>>();
	for (const [component_type, raw] of [...global_presets]) {
		const component_presets = to_array(raw);
		global_presets.set(component_type, component_presets);
		const map = new Map<string, Php>();
		preset_rewrite_map.set(component_type, map);
		const presets = to_array(component_presets.get('presets'));
		component_presets.set('presets', presets);
		for (const [preset_id, preset] of [...presets]) {
			const new_id = uuid_v4();
			presets.set(new_id, preset);
			map.set(preset_id, new_id);
			presets.delete(preset_id);
		}
		if (component_presets.get('default') === MODULE_INITIAL_PRESET_ID && !map.has(MODULE_INITIAL_PRESET_ID)) {
			const new_id = uuid_v4();
			component_presets.set('default', new_id);
			if (presets.has(MODULE_INITIAL_PRESET_ID)) {
				presets.set(new_id, presets.get(MODULE_INITIAL_PRESET_ID)!);
				presets.delete(MODULE_INITIAL_PRESET_ID);
			}
			map.set(MODULE_INITIAL_PRESET_ID, new_id);
		} else {
			component_presets.set('default', map.get(strval_php(component_presets.get('default'))) ?? null);
		}
	}
	return preset_rewrite_map;
}
// @ports wp-content/themes/Divi/core/components/data/Utils.php ET_Core_Data_Utils::uuid_v4 4.27.6
const uuid_v4 = () => crypto.randomUUID();

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::rewrite_module_preset_ids 4.27.6
// Each module's preset id its new one (or the imported default), the modules changed in place.
async function rewrite_module_preset_ids(wp: WP, shortcode_object: Shortcode, global_presets: Php, preset_rewrite_map: Map<string, Map<string, Php>> | Php) {
	for (const module of modules_of(shortcode_object)) {
		const module_type = await module_type_of(wp, module);
		const attrs = attrs_of(module);
		const module_preset_id = attrs[MODULE_PRESET_ATTRIBUTE] ?? 'default';
		const imported_default = at(global_presets, module_type, 'default') ?? 'default';
		const rewritten = at(preset_rewrite_map instanceof Map ? preset_rewrite_map as Map<string, Php> : undefined, module_type, String(module_preset_id));
		attrs[MODULE_PRESET_ATTRIBUTE] = module_preset_id === 'default' ? imported_default : isset(rewritten) ? rewritten : imported_default;
		if (Array.isArray(module.content)) await rewrite_module_preset_ids(wp, module.content as BuilderData[], global_presets, preset_rewrite_map);
	}
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::_maybe_inject_gcid 4.27.6
// Each post's content (or the value) with its global colors' values back to their ids.
async function _maybe_inject_gcid(wp: WP, data: Php | undefined, gcolors: Php): Promise<Map<string, Php>> {
	const out = to_array(data);
	for (const [post_id, post_data] of out) {
		if (is_array(post_data)) {
			const post = to_array(post_data);
			const shortcode_object = await et_fb_process_shortcode(wp, strval_php(post.get('post_content')));
			_inject_gcid(shortcode_object, gcolors);
			post.set('post_content', await et_fb_process_to_shortcode(wp, shortcode_object, {}, '', false));
			out.set(post_id, post);
		} else {
			const shortcode_object = await et_fb_process_shortcode(wp, strval_php(post_data));
			_inject_gcid(shortcode_object, gcolors);
			out.set(post_id, await et_fb_process_to_shortcode(wp, shortcode_object, {}, '', false));
		}
	}
	return out;
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::_inject_gcid 4.27.6
function _inject_gcid(shortcode_object: Shortcode, global_colors: Php) {
	for (const module of modules_of(shortcode_object)) {
		const attrs = attrs_of(module);
		// No global colors set for this module.
		if (!php_empty_php(attrs.global_colors_info as Php) && !php_empty_php(global_colors)) {
			const colors_array = json_decode(String(attrs.global_colors_info), true);
			if (!php_empty_php(colors_array)) {
				for (const [color_id, attrs_array] of entries_of(colors_array)) {
					if (php_empty_php(attrs_array)) continue;
					// Get settings for this global color.
					let color = '';
					for (const [, gcid] of entries_of(global_colors)) {
						if (color_id === at(gcid, '0') && at(gcid, '1', 'active') === 'yes') color = strval_php(at(gcid, '1', 'color'));
					}
					for (const [, attr_name] of entries_of(attrs_array)) {
						const name = strval_php(attr_name);
						// Match substring (needed for attrs like gradient stops).
						if (attrs[name] !== undefined && attrs[name] !== null && attrs[name] !== '') attrs[name] = color === '' ? String(attrs[name]) : String(attrs[name]).replaceAll(color, color_id);
					}
				}
			}
		}
		if (Array.isArray(module.content)) _inject_gcid(module.content as BuilderData[], global_colors);
	}
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::_apply_global_presets 4.27.6
// Each module's preset settings (from the imported presets) put in its attributes, under its own.
async function _apply_global_presets(wp: WP, shortcode_object: Shortcode, global_presets: Php) {
	for (const module of modules_of(shortcode_object)) {
		const module_type = await module_type_of(wp, module);
		if (isset(at(global_presets, module_type))) {
			const default_preset_id = at(global_presets, module_type, 'default') ?? null;
			const attrs = attrs_of(module);
			let module_preset_id: Php = (attrs[MODULE_PRESET_ATTRIBUTE] as Php | undefined) ?? default_preset_id;
			if (module_preset_id === 'default') module_preset_id = default_preset_id;
			let preset_settings = new Map<string, Php>();
			const own = at(global_presets, module_type, 'presets', strval_php(module_preset_id));
			if (isset(own)) preset_settings = to_array(at(own, 'settings'));
			else if (isset(at(global_presets, module_type, 'presets', strval_php(default_preset_id), 'settings'))) preset_settings = to_array(at(global_presets, module_type, 'presets', strval_php(default_preset_id), 'settings'));
			let merged_global_colors_info = new Map<string, Php>();
			let used_global_colors: Php = null;
			if (attrs.global_colors_info !== undefined && attrs.global_colors_info !== null) {
				// Retrive global_colors_info from post meta, which saved as string[][].
				const gc_info_prepared = String(attrs.global_colors_info).replaceAll('&#91;', '[').replaceAll('&#93;', ']');
				used_global_colors = json_decode(gc_info_prepared, true);
				merged_global_colors_info = to_array(used_global_colors);
				if (!is_array(used_global_colors)) throw new Error("BINA's global_colors_info that is not JSON in an imported layout (PHP's null) is not ported.");
			}
			// Merge Global Colors from preset.
			if (isset(preset_settings.get('global_colors_info'))) {
				const preset_global_colors = json_decode(strval_php(preset_settings.get('global_colors_info')), true);
				if (!php_empty_php(preset_global_colors)) {
					for (const [color_id, settings_list] of entries_of(preset_global_colors)) {
						if (php_empty_php(settings_list)) continue;
						const used = at(used_global_colors, color_id);
						merged_global_colors_info.set(color_id, isset(used) ? array_merge(used, settings_list) : settings_list);
						for (const [, setting_name] of entries_of(settings_list)) preset_settings.set(strval_php(setting_name), color_id);
					}
				}
			}
			const merged = array_merge(preset_settings, new Map(Object.entries(attrs) as [string, Php][]));
			merged.set('global_colors_info', php_json(merged_global_colors_info));
			for (const key of Object.keys(attrs)) delete attrs[key];
			for (const [k, v] of merged) attrs[k] = v;
		}
		if (Array.isArray(module.content)) await _apply_global_presets(wp, module.content as BuilderData[], global_presets);
	}
}

// ---- The import ----

let doing_import = new WeakSet<WP>();
// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::doing_import 4.27.6
export const ET_Core_Portability_doing_import = (wp: WP) => doing_import.has(wp);

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::import 4.27.6 (the file uploaded, never
// sideloaded; the do_shortcode() of an imported layout that only records its migrations, and those, not ported: an empty list)
// The result for the ajax action: the data imported (options written, posts made) or what the builder saves itself.
export async function import_(wp: WP, r: ThemeAjaxRequest, instance: Instance): Promise<Map<string, Php> | false> {
	doing_import.add(wp);
	const timestamp = get_timestamp(r);
	const temp_file_id = await sanitize_file_name(timestamp);
	let temp = await has_temp_file(wp, temp_file_id, 'et_core_import');
	const bool = (key: string) => (r.post[key] !== undefined ? wp_validate_boolean(sanitize_text_field(posted(r, key))) : false);
	const include_global_presets = bool('include_global_presets');
	const return_json = bool('et_cloud_return_json');
	const temp_presets = bool('et_cloud_use_temp_presets');
	const is_update_preset_id = bool('onboarding');
	const preset_prefix = r.post.preset_prefix !== undefined ? sanitize_text_field(posted(r, 'preset_prefix')) : '';
	let global_presets: Php = '';
	let et_google_api_settings: Php | undefined;
	let imported: Map<string, Php>;

	if (temp) {
		imported = to_array(json_decode((await fs_get_contents(wp, temp)) || '', true));
	} else {
		const file = r.files?.file;
		if (!file || !(await sanitize_file_name(file.name)).endsWith('.json')) return new Map([['message', 'invalideFile']]);
		const upload = await _wp_handle_upload(wp, file, null, '', undefined, { test_type: false, test_size: false });
		const uploaded = 'error' in upload ? false : upload.file;
		// Fires before an uploaded Portability JSON file is processed.
		await do_action(wp, 'et_core_portability_import_file', uploaded || null);
		temp = await temp_file(wp, temp_file_id, 'et_core_import', uploaded);
		const file_content = ((await fs_get_contents(wp, temp)) || '').replace(/\uFEFF/g, ''); // Replace BOM with empty string.
		const validated = await validate(wp, json_decode(file_content, true));
		if (return_json) return new Map([['jsonFromFile', validated || false]]);
		// Check if Import contains Google Api Settings.
		if (validated && isset(at(validated, 'data', 'et_google_api_settings')) && (instance.context === 'epanel' || instance.context === 'epanel_temp')) et_google_api_settings = at(validated, 'data', 'et_google_api_settings');
		if (!validated || !isset(validated.get('context')) || validated.get('context') !== instance.context) {
			await delete_temp_files(wp, 'et_core_import', new Map([[temp_file_id, temp]]));
			return new Map([['message', 'importContextFail']]);
		}
		imported = validated;
		imported.set('data', apply_query(instance, imported.get('data'), 'set'));
		await fs_put_contents(wp, uploaded, php_json(imported));
	}

	// Upload images and replace current urls.
	if (isset(imported.get('images'))) {
		const images = await maybe_paginate_images(wp, r, to_array(imported.get('images')), 'upload_images', timestamp);
		imported.set('data', replace_images_urls(images, imported.get('data')));
	}
	if (!php_empty_php(imported.get('global_colors'))) imported.set('data', await _maybe_inject_gcid(wp, imported.get('data'), imported.get('global_colors')!));

	const data = to_array(imported.get('data'));
	const success = new Map<string, Php>([['timestamp', timestamp]]);
	await delete_temp_files(wp, 'et_core_import', new Map([[temp_file_id, temp]]));

	if (instance.type === 'options') {
		// Reset all data besides excluded data.
		const current_data = apply_query(instance, php_of(await get_option(wp, instance.target as string, [])), 'unset');
		if (isset(data.get('wp_custom_css'))) {
			await wp_update_custom_css_post(wp, strval_php(data.get('wp_custom_css')));
			// If synced, clear the legacy custom css value to avoid unwanted merging of old and new css.
			if ((await get_theme_mod(wp, 'et_pb_css_synced', 'no')) === 'yes') data.set('divi_custom_css', '');
		}
		// Import Google API settings.
		if (et_google_api_settings !== undefined) {
			// Get exising Google API key, sine it is not added to export.
			const previous = php_of(await get_option(wp, 'et_google_api_settings'));
			const settings = to_array(et_google_api_settings);
			settings.set('api_key', isset(at(previous, 'api_key')) ? at(previous, 'api_key')! : '');
			await update_option_if_changed(wp, 'et_google_api_settings', php_value(settings));
		}
		// Merge remaining current data with new data and update options.
		await update_option_if_changed(wp, instance.target as string, php_value(array_merge(current_data, data)));
		await set_theme_mod(wp, 'et_pb_css_synced', 'no');
	}

	// Pass the post content and let js save the post.
	if (instance.type === 'post') {
		let post_content: Php = data.size ? [...data.values()][0] : false; // reset()
		// In some cases we receive the post array instaed of shortcode string. Handle this case.
		let shortcode_string: Php = is_array(post_content) && !php_empty_php(at(post_content, 'post_content')) ? at(post_content, 'post_content')! : post_content;
		const presets = imported.get('presets');
		if (!php_empty_php(presets)) {
			let preset_rewrite_map = new Map<string, Map<string, Php>>();
			let presets_map = to_array(presets);
			if (include_global_presets && !is_update_preset_id) {
				preset_rewrite_map = prepare_to_import_layout_presets(presets_map);
				imported.set('presets', presets_map);
				global_presets = presets_map;
			}
			const shortcode_object = await et_fb_process_shortcode(wp, strval_php(shortcode_string));
			if (is_update_preset_id) {
				presets_map = to_array(imported.get('presets'));
				global_presets = presets_map;
				await _update_shortcode_with_onboarding_preset(wp, shortcode_object, _get_importing_presets_id_name_pairs(global_presets));
			} else {
				await rewrite_module_preset_ids(wp, shortcode_object, imported.get('presets')!, preset_rewrite_map);
			}
			shortcode_string = await et_fb_process_to_shortcode(wp, shortcode_object, {}, '', false);
		}
		// do_shortcode( $shortcode_string ): the layout rendered, which records its modules' field name changes.
		await do_shortcode_migrations(wp, strval_php(shortcode_string), !php_empty_php(presets));
		post_content = shortcode_string;
		success.set('postContent', post_content);
		const migrated = (await import('../../includes/builder/module/settings/Migration')).settings_migrated(wp);
		success.set('migrations', migrated.size ? migrated : []); // ET_Builder_Module_Settings_Migration::$migrated
		success.set('presets', is_array(imported.get('presets')) ? imported.get('presets')! : new PhpObject());
	}

	if (instance.type === 'post_type') {
		let preset_rewrite_map = new Map<string, Map<string, Php>>();
		const presets = imported.get('presets');
		if (!php_empty_php(presets) && include_global_presets) {
			const presets_map = to_array(presets);
			preset_rewrite_map = prepare_to_import_layout_presets(presets_map);
			imported.set('presets', presets_map);
			global_presets = presets_map;
		}
		const thumbnails = imported.get('thumbnails');
		for (const [key, raw_post] of data) {
			const post = to_array(raw_post);
			const shortcode_object = await et_fb_process_shortcode(wp, strval_php(post.get('post_content')));
			if (!php_empty_php(imported.get('presets'))) {
				if (include_global_presets) await rewrite_module_preset_ids(wp, shortcode_object, imported.get('presets')!, preset_rewrite_map);
				else await _apply_global_presets(wp, shortcode_object, imported.get('presets')!);
			}
			// Add slashes for post content to avoid unwanted unslashing (by wp_unslash) while post is inserting: here it is
			// inserted as it is.
			post.set('post_content', await et_fb_process_to_shortcode(wp, shortcode_object, {}, '', false));
			// Upload thumbnail image if exist.
			const thumbnail_id = at(post, 'post_meta', '_thumbnail_id');
			if (!php_empty_php(post.get('post_meta')) && !php_empty_php(thumbnail_id)) {
				const post_thumbnail_origin_id = intval_php(at(thumbnail_id, '0'));
				const thumbnail = at(thumbnails, String(post_thumbnail_origin_id));
				if (!php_empty_php(thumbnails) && !php_empty_php(thumbnail)) {
					const post_thumbnail_new = await upload_images(wp, to_array(thumbnail));
					const new_thumbnail_data = [...post_thumbnail_new.values()][0];
					// New thumbnail image was uploaded and it should be updated.
					if (isset(at(new_thumbnail_data, 'replacement_id'))) {
						const new_thumbnail_id = intval_php(at(new_thumbnail_data, 'replacement_id'));
						post.set('thumbnail', new_thumbnail_id);
						// Generate all the image sizes and update thumbnail metadata.
						const thumbnail_path = await get_attached_file(wp, new_thumbnail_id);
						const bytes = await fs_get_bytes(wp, thumbnail_path);
						if (thumbnail_path && bytes) await wp_update_attachment_metadata(wp, new_thumbnail_id, await wp_generate_attachment_metadata(wp, new_thumbnail_id, thumbnail_path, bytes));
					}
				}
			}
			data.set(key, post);
		}
		const imported_posts = await import_posts(wp, data);
		// Filters the error message when import() fails (et_core_portability_import_error_message: none).
		if (imported_posts === false) return false;
		success.set('imported_posts', imported_posts);
	}

	if (instance.type === 'theme_builder' || instance.type === false) throw new Error(`BINA's portability import of ${instance.context} through et_core_portability_import is not ported.`);

	if (!php_empty_php(global_presets)) {
		if (!(await import_global_presets(wp, global_presets, temp_presets, true, preset_prefix, true))) return false;
	}
	if (!php_empty_php(imported.get('global_colors'))) {
		await import_global_colors(wp, imported.get('global_colors')!);
		success.set('globalColors', php_of(await et_builder_get_all_global_colors(wp, true) as PhpValue));
	}
	return success;
}

// What processing the layout's modules' fields records ($migrated's field name changes): each module as et_fb_process_shortcode()
// builds it (render_as_builder_data(), every module, when the presets were processed), then as do_shortcode() renders it
// (get_default_props(), once per module); the outer module before the ones inside it. Content an older builder saved (it
// would record name and value changes too) is not ported yet.
async function do_shortcode_migrations(wp: WP, content: string, processed: boolean) {
	const { get_shortcode_regex, shortcode_parse_atts } = await import('../../../../../wp-includes/shortcodes');
	const { module_definition } = await import('../../includes/builder/module-fields');
	const { maybe_override_processed_fields, max_version, version_compare } = await import('../../includes/builder/module/settings/Migration');
	const seen = new Set<string>();
	const walk = (text: string, every: boolean) => {
		const tags = [...new Set([...text.matchAll(/\[([^<>&/\[\]\x00-\x20=]+)/g)].map(m => m[1]))].filter(tag => module_definition(tag));
		if (!tags.length) return;
		for (const m of text.matchAll(new RegExp(get_shortcode_regex(wp, tags), 'g'))) {
			if (m[1] === '[' && m[6] === ']') continue; // [[escaped]]
			const tag = m[2];
			const version = shortcode_parse_atts(m[3]).get('_builder_version') || '3.0.47';
			if (version_compare(version, max_version) < 0) throw new Error(`BINA's import of a layout saved by builder version ${version} (the migrations it records) is not ported yet.`);
			if (every || !seen.has(tag)) {
				seen.add(tag);
				maybe_override_processed_fields(wp, tag);
			}
			walk(m[5] ?? '', every);
		}
	};
	if (processed) walk(content, true);
	walk(content, false);
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::layout_exists 4.27.6
// The post with the title and the slug (as sanitize_post_field( …, 'db' ) makes them: the title trimmed), or 0.
async function layout_exists(wp: WP, title: string, slug: string): Promise<number> {
	const row = await wp.db.prepare('SELECT ID FROM wp_posts WHERE post_title = ? AND post_name = ?').bind(wp_unslash(title.trim()), wp_unslash(slug)).first<{ ID: number }>();
	return Number(row?.ID ?? 0);
}
// @ports wp-includes/formatting.php wp_unslash 7.2 (stripslashes())
const wp_unslash = (s: string) => s.replace(/\\(.?)/gs, (_m, c: string) => (c === '0' ? '\0' : c));

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::import_posts 4.27.6 (the
// et_core_portability_import_posts filter: none)
// @ports wp-includes/post.php set_post_thumbnail 7.2
// Each post made (or, when the site has one with its title and slug, that one published), with its terms and meta: their ids,
// or false when there were none.
async function import_posts(wp: WP, posts: Map<string, Php>): Promise<number[] | false> {
	const imported_posts: number[] = [];
	if (!posts.size) return false;
	for (const raw of posts.values()) {
		if (at(raw, 'post_status') === 'auto-draft') continue;
		const post = await validate(wp, raw, { ID: intval_php, post_title: v => sanitize_text_field(strval_php(v)), post_type: v => sanitize_text_field(strval_php(v)) });
		if (!post || !post.size) continue;
		const field = (key: string) => strval_php(post.get(key));
		const exists = await layout_exists(wp, field('post_title'), field('post_name'));
		const existing = exists ? await get_post(wp, exists) : null;
		if (existing && existing.post_type === post.get('post_type')) {
			// Make sure the post is published.
			if (existing.post_status !== 'publish') await wp_update_post(wp, exists, { post_status: 'publish' });
			imported_posts.push(exists);
			continue;
		}
		// Insert the post (wp_insert_post() unslashes what it is given: the content was slashed for it, the rest was not).
		const date = (key: string) => (isset(post.get(key)) ? field(key) : undefined);
		const post_id = await wp_insert_post(wp, {
			import_id: intval_php(post.get('ID')) || undefined, post_author: wp.user?.ID ?? 0,
			post_type: field('post_type') || 'post', post_title: wp_unslash(field('post_title').trim()), post_content: field('post_content'), post_excerpt: wp_unslash(field('post_excerpt')),
			post_status: field('post_status') || 'draft', post_name: wp_unslash(field('post_name')), post_date: date('post_date'), post_date_gmt: date('post_date_gmt'),
			comment_status: isset(post.get('comment_status')) ? field('comment_status') : undefined, ping_status: isset(post.get('ping_status')) ? field('ping_status') : undefined,
			post_password: wp_unslash(field('post_password')), to_ping: wp_unslash(field('to_ping')), pinged: wp_unslash(field('pinged')), post_content_filtered: wp_unslash(field('post_content_filtered')),
			post_parent: intval_php(post.get('post_parent')), menu_order: intval_php(post.get('menu_order')), post_mime_type: wp_unslash(field('post_mime_type')),
		});
		if (!post_id) continue;
		imported_posts.push(post_id);

		// Insert and set terms.
		const terms = post.get('terms');
		if (is_array(terms)) {
			const processed_terms = new Map<string, string[]>();
			for (const [, raw_term] of entries_of(terms)) {
				const term = await validate(wp, raw_term, {
					name: v => sanitize_text_field(strval_php(v)), slug: v => sanitize_title(strval_php(v)), taxonomy: v => sanitize_title(strval_php(v)),
					parent: v => sanitize_title(strval_php(v)), description: v => wp_kses_post(strval_php(v)),
				});
				if (!term || !term.size) continue;
				const taxonomy = strval_php(term.get('taxonomy'));
				let parent: number = 0;
				if (!php_empty_php(term.get('parent'))) {
					if (!php_empty_php(term.get('all_parents'))) await restore_parent_categories(wp, term.get('all_parents')!, taxonomy);
					parent = (await term_exists(wp, strval_php(term.get('parent')), taxonomy))?.term_id ?? 0;
				}
				let insert: unknown = await term_exists(wp, strval_php(term.get('slug')), taxonomy);
				if (!insert) insert = await wp_insert_term(wp, strval_php(term.get('name')), taxonomy, { slug: strval_php(term.get('slug')), description: strval_php(term.get('description')), parent });
				if (insert && !('error' in (insert as object))) processed_terms.set(taxonomy, [...(processed_terms.get(taxonomy) ?? []), strval_php(term.get('slug'))]);
			}
			// Set post terms.
			for (const [taxonomy, ids] of processed_terms) await wp_set_object_terms(wp, post_id, ids, taxonomy);
		}

		// Insert or update post meta.
		const post_meta = post.get('post_meta');
		if (is_array(post_meta)) {
			for (const [raw_key, meta] of entries_of(post_meta)) {
				const meta_key = sanitize_text_field(raw_key);
				const values = entries_of(meta).map(([, v]) => wp_kses_post(strval_php(v)));
				if (values.length < 2) await update_post_meta(wp, post_id, meta_key, meta_value(values[0] ?? ''));
				else await update_post_meta(wp, post_id, meta_key, values);
			}
		}

		// Assign new thumbnail if provided.
		if (isset(post.get('thumbnail'))) {
			const thumbnail_id = Math.abs(intval_php(post.get('thumbnail')));
			const thumbnail = thumbnail_id ? await get_post(wp, thumbnail_id) : null;
			if (thumbnail && thumbnail.post_type === 'attachment' && thumbnail.post_mime_type.startsWith('image/')) await update_post_meta(wp, post_id, '_thumbnail_id', thumbnail_id);
			else if (thumbnail) await delete_post_meta(wp, post_id, '_thumbnail_id');
		}
	}
	return imported_posts;
}
// @ports wp-includes/functions.php is_serialized 7.2 (strict)
const is_serialized = (s: string) => /^(?:N;|b:[01];|[id]:[^;]+;|s:\d+:".*";|a:\d+:\{.*\}|O:\d+:"[^"]*":\d+:\{.*\})$/s.test(s.trim());
// @ports wp-includes/functions.php maybe_serialize 7.2 (a string that is serialized already is serialized again: double
// serialization, as WordPress stores it; an array as it is)
const meta_value = (v: Php): PhpValue => (typeof v === 'string' && is_serialized(v) ? serialize(v) : php_value(v));

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::restore_parent_categories 4.27.6
async function restore_parent_categories(wp: WP, parents_array: Php, taxonomy: string) {
	for (const [slug, category_data] of entries_of(parents_array)) {
		const current_category = await term_exists(wp, slug, taxonomy);
		const parent_slug = at(category_data, 'parent');
		const parent_id = async () => (parent_slug !== 0 ? (await term_exists(wp, strval_php(parent_slug), taxonomy))?.term_id ?? 0 : 0);
		if (!current_category) {
			await wp_insert_term(wp, strval_php(at(category_data, 'name')), taxonomy, { slug, description: strval_php(at(category_data, 'description')), parent: await parent_id() });
		} else if (parent_slug !== 0) {
			const term = await get_term(wp, current_category.term_id, taxonomy);
			if (!term || term.parent === 0) await wp_update_term(wp, current_category.term_id, taxonomy, { parent: await parent_id() });
		}
	}
}

// ---- The Theme Builder's (in steps) ----

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::serialize_layout 4.27.6
// A layout's export (as et_builder's), this chunk of its images encoded.
export async function serialize_layout(wp: WP, id: string, post_id: number, content: string, theme_builder_meta: Php = new Map(), chunk = 0): Promise<{ ready: boolean; chunks: number | PhpFloat; data: Map<string, Php> }> {
	// No post_content as the default case for no fields_validation will run it through perms based wp_kses_post, which is
	// exactly what we want. Need to run this through stripcslashes() as thats what wp_kses_post() expects.
	let post_data = new Map<string, Php>([['post_content', stripcslashes(content)], ['ID', post_id]]);
	const shortcode_object = await et_fb_process_shortcode(wp, strval_php(post_data.get('post_content')));
	const used_global_colors = get_theme_builder_library_used_global_colors(shortcode_object);
	post_data = await validate(wp, post_data, { ID: intval_php }) as Map<string, Php>;
	let data = new Map<string, Php>([[strval_php(post_data.get('ID')), post_data.get('post_content') ?? null]]);
	data = apply_query(TB_INSTANCE, data, 'set');
	const images = await chunk_images(wp, await get_data_images(wp, data), 'encode_images', id, chunk);
	// Generate list of used global colors.
	const global_colors: Php = used_global_colors.size ? await _get_global_colors_data(wp, used_global_colors) : null;
	const post = await get_post(wp, post_id);
	return {
		ready: images.ready, chunks: images.chunks,
		data: new Map<string, Php>([['context', 'et_builder'], ['data', data], ['images', images.images], ['post_title', post ? post.post_title : ''],
			['post_type', post ? post.post_type : false], ['theme_builder', theme_builder_meta], ['global_colors', global_colors]]),
	};
}
// The Theme Builder's instance (no include or exclude list).
const TB_INSTANCE: Instance = { context: 'et_theme_builder', name: 'Divi Theme Builder', type: 'theme_builder', target: false, include: new Set(), exclude: new Set() };

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::serialize_theme_builder 4.27.6
// One step of the export (a template, a layout's chunk, the presets) added to what the temporary file holds; false past the last.
export async function serialize_theme_builder(wp: WP, id: string, step: Php, steps: number, step_index = 0, chunk = 0): Promise<{ ready: boolean; chunks: number | PhpFloat; data: Map<string, Php> } | false> {
	if (step_index >= steps) return false;
	const temp_file_id = await sanitize_file_name(`et_theme_builder_${id}`);
	let temp = await has_temp_file(wp, temp_file_id, 'et_core_export');
	let data: Map<string, Php>;
	if (temp) {
		data = to_array(json_decode((await fs_get_contents(wp, temp)) || '', true));
	} else {
		temp = await temp_file(wp, temp_file_id, 'et_core_export');
		data = new Map<string, Php>([['context', 'et_theme_builder'], ['templates', []], ['layouts', new Map()], ['presets', new Map()], ['has_default_template', false], ['has_global_layouts', false]]);
	}
	let chunks: number | PhpFloat = 1;
	const step_data = to_array(at(step, 'data'));
	switch (at(step, 'type')) {
		case 'template': {
			const layouts = to_array(step_data.get('layouts'));
			for (const area of ['header', 'body', 'footer']) {
				const layout = to_array(layouts.get(area));
				const layout_id = layout.get('id');
				if (layout_id !== 0 && !(await current_user_can_post_id(wp, 'edit_post', intval_php(layout_id)))) layout.set('id', 0);
				layouts.set(area, layout);
			}
			step_data.set('layouts', layouts);
			if (wp_validate_boolean(step_data.get('default'))) data.set('has_default_template', true);
			data.set('templates', [...entries_of(data.get('templates')).map(([, t]) => t), step_data]);
			break;
		}
		case 'layout': {
			const post_id = intval_php(step_data.get('post_id'));
			const is_global = step_data.get('is_global') ?? false;
			if (!(await current_user_can_post_id(wp, 'edit_post', post_id))) break;
			const layouts = to_array(data.get('layouts'));
			// The layout is already exported.
			if (chunk === 0 && layouts.has(String(post_id))) break;
			if (wp_validate_boolean(is_global)) data.set('has_global_layouts', true);
			const post = await get_post(wp, post_id);
			const serialized = await serialize_layout(wp, id, post_id, post ? post.post_content : '', new Map([['is_global', is_global]]), chunk);
			serialized.data.set('post_meta', array_merge(serialized.data.get('post_meta') ?? new Map(), await et_core_get_post_builder_meta(wp, post_id)));
			layouts.set(String(post_id), serialized.data);
			data.set('layouts', layouts);
			chunks = serialized.chunks;
			break;
		}
		case 'presets':
			data.set('presets', at(step, 'data') ?? null);
			break;
	}
	const chunk_count = chunks instanceof PhpFloat ? chunks.value : chunks;
	const ready = step_index + 1 >= steps && chunk + 1 >= chunk_count;
	if (!ready) await fs_put_contents(wp, temp, php_json(data));
	else await delete_temp_files(wp, 'et_core_export', new Map([[temp_file_id, temp]]));
	return { ready, chunks, data };
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::export_theme_builder 4.27.6
// A step, and once the last is done the export in its own temporary file (to download).
export async function export_theme_builder(wp: WP, id: string, step: Php, steps: number, step_index = 0, chunk = 0) {
	const result = await serialize_theme_builder(wp, id, step, steps, step_index, chunk);
	if (result === false) return false;
	const temp_file_id = await sanitize_file_name(`et_theme_builder_export_${id}`);
	const temp = await temp_file(wp, temp_file_id, 'et_core_export');
	if (result.ready) await fs_put_contents(wp, temp, php_json(result.data));
	return { ...result, temp_file: temp, temp_file_id };
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::is_valid_theme_builder_export 4.27.6
export const is_valid_theme_builder_export = (exported: Php) =>
	at(exported, 'context') === 'et_theme_builder' && is_array(at(exported, 'templates')) && is_array(at(exported, 'layouts'));

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::import_layout 4.27.6
// A layout's import, this chunk of its images uploaded; on the last, the layout made (et_theme_builder_insert_layout()) with its
// meta and global colors. False when it cannot be.
export async function import_layout(wp: WP, id: string, layout: Php, chunk = 0): Promise<{ ready: boolean; chunks: number | PhpFloat; id: number } | false> {
	let post_id = 0;
	const imported = await validate(wp, layout);
	if (imported === false) return false;
	imported.set('data', apply_query(TB_INSTANCE, imported.get('data'), 'set'));
	if (imported.get('context') !== 'et_builder') return false;
	const result = await chunk_images(wp, to_array(imported.get('images') ?? new Map()), 'upload_images', id, chunk);
	if (result.ready) {
		imported.set('data', replace_images_urls(result.images, imported.get('data')));
		const post_type = strval_php(imported.get('post_type') ?? 'post');
		const post_title = strval_php(imported.get('post_title') ?? '');
		const post_status = strval_php(imported.get('post_status') ?? 'publish');
		const post_meta = imported.get('post_meta') ?? new Map();
		const post_type_object = get_post_type_object(wp, post_type);
		if (!post_type_object || !(await current_user_can(wp, 'edit_posts'))) return false; // $post_type_object->cap->create_posts
		const unfiltered = await current_user_can(wp, 'unfiltered_html');
		const content = strval_php([...to_array(imported.get('data')).values()][0] ?? null);
		if (!unfiltered && post_title !== '') throw new Error("BINA's wp_kses( $title, 'entities' ) for a user without unfiltered_html is not ported yet.");
		// (wp_insert_post() unslashes what it is given)
		post_id = await et_theme_builder_insert_layout(wp, post_type, {
			post_status, post_content: wp_unslash(unfiltered ? content : wp_kses_post(content)), ...(post_title !== '' ? { post_title: wp_unslash(post_title) } : {}),
		});
		for (const [, entry] of entries_of(post_meta)) await update_post_meta(wp, post_id, strval_php(at(entry, 'key')), meta_value(at(entry, 'value') ?? null));
		// Import Global Colors for each layout.
		if (!php_empty_php(imported.get('global_colors'))) await import_global_colors(wp, imported.get('global_colors')!);
	}
	return { ready: result.ready, chunks: result.chunks, id: post_id };
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::import_theme_builder 4.27.6
// One step of the import: a layout (its presets applied or its preset ids rewritten first) made in chunks; the layouts made, by
// their old id and the template that uses them.
export async function import_theme_builder(wp: WP, id: string, step: Map<string, Php>, steps: number, step_index = 0, chunk = 0) {
	if (step_index >= steps) return false;
	const layout_id_map = new Map<string, Map<string, Php>>();
	let chunks: number | PhpFloat = 1;
	if (!step.has('type')) step.set('type', '');
	if (step.get('type') === 'layout') {
		const presets = step.get('presets') ?? new Map();
		const presets_rewrite_map = step.get('presets_rewrite_map') ?? new Map();
		const is_update_preset_id = step.get('is_update_preset_id') ?? false;
		const import_presets = step.get('import_presets') ?? false;
		const step_data = to_array(step.get('data'));
		const layouts = to_array(step_data.get('data') ?? new Map());
		const tb_presets_lookup = is_update_preset_id ? _get_importing_presets_id_name_pairs(presets) : new Map<string, Map<string, Php>>();
		// Apply any presets to the layouts' shortcodes prior to importing them.
		if (!php_empty_php(presets) && layouts.size) {
			for (const [key, layout] of layouts) {
				const shortcode_object = await et_fb_process_shortcode(wp, strval_php(layout));
				if (import_presets) {
					if (is_update_preset_id) await _update_shortcode_with_onboarding_preset(wp, shortcode_object, tb_presets_lookup);
					else await rewrite_module_preset_ids(wp, shortcode_object, presets, presets_rewrite_map);
				} else {
					await _apply_global_presets(wp, shortcode_object, presets);
				}
				layouts.set(key, await et_fb_process_to_shortcode(wp, shortcode_object, {}, '', false));
			}
			step_data.set('data', layouts);
		}
		const result = await import_layout(wp, id, step_data, chunk);
		if (result !== false) {
			if (result.ready) {
				const old_id = strval_php(step.get('id'));
				if (!layout_id_map.has(old_id)) layout_id_map.set(old_id, new Map());
				// Since a single layout can be duplicated multiple times if it's global we have to keep an array of duplicated ids.
				layout_id_map.get(old_id)!.set(strval_php(step.get('template_id')), result.id);
			}
			chunks = result.chunks;
		}
	}
	const ready = step_index + 1 >= steps && chunk + 1 >= (chunks instanceof PhpFloat ? chunks.value : chunks);
	return { ready, chunks, layout_id_map };
}

// @ports wp-content/themes/Divi/core/functions.php et_core_get_post_builder_meta 4.27.6
// The post's builder meta (_et_pb_ and _et_builder_ keys, not the A/B testing's), as {key, value} pairs.
export async function et_core_get_post_builder_meta(wp: WP, post_id: number): Promise<Php[]> {
	const meta: Php[] = [];
	for (const [key, values] of await get_post_meta_raw(wp, post_id)) {
		if (!key.startsWith('_et_pb_') && !key.startsWith('_et_builder_')) continue;
		// Do not copy A/B meta as it is post-specific.
		if (key.startsWith('_et_pb_ab_')) continue;
		for (const value of values as Php[]) meta.push(new Map<string, Php>([['key', key], ['value', value]]));
	}
	return meta;
}

// current_user_can( 'edit_post' | 'read_post', $id ) (map_meta_cap()'s rules for one post).
async function current_user_can_post(wp: WP, cap: 'edit_post' | 'read_post', post: Post): Promise<boolean> {
	if (cap === 'read_post' && ['publish', 'inherit'].includes(post.post_status)) return current_user_can(wp, 'read');
	return can_post(wp, post, 'edit');
}
async function current_user_can_post_id(wp: WP, cap: 'edit_post' | 'read_post', id: number): Promise<boolean> {
	const post = id ? await get_post(wp, id) : null;
	return !!post && current_user_can_post(wp, cap, post);
}

// ---- The ajax actions and the download ----

// @ports wp-content/themes/Divi/core/components/Portability.php et_core_portability_ajax_import 4.27.6
async function et_core_portability_ajax_import(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	if (r.post.context === undefined) return et_core_die(r);
	const context = sanitize_text_field(posted(r, 'context'));
	const post_id = r.post.post !== undefined ? intval_php(r.post.post as Php) : 0;
	const replace = r.post.replace !== undefined ? posted(r, 'replace') === '1' : false;
	const capability = et_core_portability_cap(context);
	if (!capability) return et_core_die(r);
	if (!(await et_core_security_check(wp, r, capability, 'et_core_portability_import', 'nonce'))) return et_core_die(r);
	const instance = await et_core_portability_load(wp, context);
	if (!instance) throw new Error(`BINA's portability import of ${context}, not registered for this user (PHP's errors), is not ported.`);
	const result = await import_(wp, r, instance);
	if (!result) return wp_send_json_error(r);
	if (result.has('message')) return wp_send_json_error(r, result);
	if (replace && post_id > 0 && await current_user_can_post_id(wp, 'edit_post', post_id)) await wp_update_post(wp, post_id, { post_content: strval_php(result.get('postContent')) });
	return wp_send_json_success(r, result);
}

// @ports wp-content/themes/Divi/core/components/Portability.php et_core_portability_ajax_export 4.27.6
async function et_core_portability_ajax_export(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	if (r.post.context === undefined) return wp_send_json_error(r);
	const context = sanitize_text_field(posted(r, 'context'));
	const capability = et_core_portability_cap(context);
	if (!capability) return wp_send_json_error(r);
	if (!(await et_core_security_check(wp, r, capability, 'et_core_portability_export', 'nonce'))) return wp_send_json_error(r);
	const return_ = r.post.return !== undefined && sanitize_text_field(posted(r, 'return')) !== '';
	const instance = await et_core_portability_load(wp, context);
	if (!instance) throw new Error(`BINA's portability export of ${context}, not registered for this user (PHP's errors), is not ported.`);
	if (return_) return wp_send_json_success(r, await export_(wp, r, instance, true));
	await export_(wp, r, instance); // (it ends the request)
	return wp_send_json_error(r);
}

// @ports wp-content/themes/Divi/core/components/Portability.php et_core_portability_ajax_cancel 4.27.6 (its nonce is looked for under
// et_core_portability_cancel_nonce, where the dialog does not send it: it dies)
async function et_core_portability_ajax_cancel(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	if (r.post.context === undefined) return et_core_die(r);
	const capability = et_core_portability_cap(sanitize_text_field(posted(r, 'context')));
	if (!capability) return et_core_die(r);
	if (!(await et_core_security_check(wp, r, capability, 'et_core_portability_cancel'))) return et_core_die(r);
	await delete_temp_files(wp, true);
	return wp_send_json_error(r);
}

// @ports wp-content/themes/Divi/core/components/Portability.php et_core_portability_export 4.27.6 (admin_init 20: the download,
// sent in place of the page)
// @ports wp-content/themes/Divi/core/functions.php et_core_security_check_passed 4.27.6 (a capability, no nonce)
async function et_core_portability_export(wp: WP) {
	if (!wp.url.searchParams.has('et_core_portability') || !wp.url.searchParams.has('timestamp')) return;
	if (!(await current_user_can(wp, 'edit_posts'))) throw new Error("BINA's wp_die( 'The export process failed. Please refresh the page and try again.' ) is not ported yet.");
	// et_core_portability_load( $timestamp ): no portability is registered under a timestamp.
	wp.exit = await download_export(wp, null);
}
