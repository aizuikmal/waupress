// What the reference's Visual Builder page is made of that does not depend on the page or the user, as `npm run upstream
// visual-builder` dumps it (tools/upstream.ts) into visual-builder.json:
// - `steps`: what each of Divi's asset steps registers, changes and queues (core/dumped-assets.ts applies one):
//   et_builder_enqueue_assets_head (after wp_enqueue_media, which is ported), et_builder_enqueue_assets_main and
//   et_fb_enqueue_assets (the app, React 16, Divi Cloud and AI, the failure notice). The cached helper and definition files'
//   URLs are {{et_cache:helpers}} / {{et_cache:definitions}}; the page's ETBuilderBackendDynamic is left out (computed).
// - `app_only_deps`: et_fb_app_only_bundle_deps(), the scripts et_fb_app_src() prints for the app window only.
// - `files`: the et-cache helper and definition files' contents per post type (et_fb_get_asset_helpers,
//   et_fb_get_asset_definitions), the site URL without its protocol as {{siteurl_noproto}}.
// - `dynamic`: ETBuilderBackendDynamic as et_fb_backend_helpers() made it for the dump's page (its own builder page, removed
//   after), the template the port fills: helpers.ts computes the page's and the user's keys, the rest is the site's.
// - `modules`: per builder shortcode, what render_as_builder_data() reads from the module class (its fields' types and
//   defaults, vb_support, child_slug, main_css_element, wrapper settings, …).
//   `computed`: the fields et_pb_process_computed_property() computes, by their callback's name.
// - `page_settings_fields` (ET_Builder_Settings::get_fields(), what et_builder_update_settings() reads), `app_preferences`
//   (et_fb_app_preferences_settings()), `unsynced_preferences`, `font_icon_fields` per post type: what et_fb_ajax_save() reads.
// - `hooks_added` / `footer`: the callbacks the steps add and what the footer ones print, to show what is left to port.
// Placeholders: {{siteurl}}, {{nonce:<action>}}.
import dumped from './visual-builder.json' with { type: 'json' };
import dumped_tb from './visual-builder-tb.json' with { type: 'json' };
import dumped_library from './visual-builder-library.json' with { type: 'json' };
import type { DumpedAssets } from '../../../core/dumped-assets';

export type VbField = [type: string, def: unknown, default_on_front: unknown];
export type VbModule = {
	type: string | null; child_slug: string | null; vb_support: string | null; main_css_element: string | null; is_structure_element: boolean; is_official_module: boolean | null;
	child_title_var: string | null; child_title_fallback_var: string | null; advanced_setting_title_text: string | null; use_raw_content: boolean;
	has_content_field: boolean; wrapper_settings: Record<string, unknown>; module_items_config?: unknown;
	fields: Record<string, VbField>;
	computed: Record<string, string>;
	transitions?: Record<string, Record<string, string | string[]>>; // get_transition_fields_css_props(): the front end's hover transitions
};
export type VbPageSetting = { type?: string; default?: unknown; meta_key?: string; post_field?: string; taxonomy_name?: string; post_type?: string; save_post?: boolean; range_settings?: { min?: unknown; max?: unknown } };
export type VbDump = {
	version: string; dumped: true;
	steps: Record<'code_snippets' | 'assets_head' | 'assets_main' | 'enqueue_assets', DumpedAssets>;
	common_data: string; // et_common_global_js_vars()'s script on the public site, {{siteurl_json}} and nonces as placeholders
	app_only_deps: string[];
	files: Record<string, { helpers: string; definitions: string }>;
	dynamic: Record<string, unknown>;
	modules: Record<string, VbModule>;
	page_settings_fields: [string, VbPageSetting][];
	app_preferences: [string, { type: string; default: unknown; max_length?: number }][];
	unsynced_preferences: string[];
	font_icon_fields: Record<string, Record<string, Record<string, unknown>>>;
	hooks_added: Record<string, Record<string, string[]>>;
	footer: string;
};

// The dump, or "not dumped yet" until `npm run upstream visual-builder` has run against the reference.
export function vb_dump(): VbDump {
	const d = dumped as unknown as { dumped?: boolean };
	if (!d.dumped) throw new Error("BINA's Visual Builder data is not dumped yet (npm run upstream visual-builder).");
	return dumped as unknown as VbDump;
}

// What the Visual Builder of the Theme Builder (a layout opened with ?et_tb=1) has in place of the page's, as `npm run upstream
// visual-builder-tb` dumps it into visual-builder-tb.json: the assets_main and enqueue_assets steps and ETBuilderBackendDynamic
// (the layout's values as placeholders, as for the page; {{siteurl_enc}}: the site URL, urlencoded), a header layout's; a body or
// footer layout's are what differs from it (`types`: the leaves that differ, objects walked), merged in here.
export type VbTbDump = { version: string; dumped: true; steps: Record<'assets_main' | 'enqueue_assets', DumpedAssets>; dynamic: Record<string, unknown> };
type VbTbFile = VbTbDump & { types: Record<string, { steps: Record<string, unknown>; dynamic: Record<string, unknown> }> };
function merge_patch(base: unknown, patch: unknown): unknown {
	if (!patch || typeof patch !== 'object' || Array.isArray(patch) || !base || typeof base !== 'object' || Array.isArray(base)) return patch;
	const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
	for (const [k, v] of Object.entries(patch)) out[k] = merge_patch(out[k], v);
	return out;
}
const merged_tb = new Map<string, VbTbDump>();
export function vb_tb_dump(post_type = 'et_header_layout'): VbTbDump {
	const d = dumped_tb as unknown as { dumped?: boolean };
	if (!d.dumped) throw new Error("BINA's Visual Builder data of the Theme Builder is not dumped yet (npm run upstream visual-builder-tb).");
	const file = dumped_tb as unknown as VbTbFile;
	if (post_type === 'et_header_layout') return file;
	if (!file.types?.[post_type]) throw new Error(`BINA's Visual Builder data of the Theme Builder for the post type "${post_type}" is not dumped (npm run upstream visual-builder-tb).`);
	if (!merged_tb.has(post_type)) {
		const { steps, dynamic } = file.types[post_type];
		merged_tb.set(post_type, { version: file.version, dumped: true, steps: merge_patch(file.steps, steps) as VbTbDump['steps'], dynamic: merge_patch(file.dynamic, dynamic) as Record<string, unknown> });
	}
	return merged_tb.get(post_type)!;
}

// What the Visual Builder on a Divi Library item (an et_pb_layout post opened with ?et_fb=1, or in the backend builder's frame)
// has in place of the page's, as `npm run upstream visual-builder-library` dumps it into visual-builder-library.json:
// ETBuilderBackendDynamic, the item's values as placeholders as for the page, and its layout type, scope and built-for post type
// as {{layout:type}}, {{layout:scope}}, {{layout:built_for}}. Its cached files, font icon fields and asset steps are the page's (the
// dump checks), but for the AI app's data (assets.ts).
export type VbLibraryDump = { version: string; dumped: true; dynamic: Record<string, unknown> };
export function vb_library_dump(): VbLibraryDump {
	const d = dumped_library as unknown as { dumped?: boolean };
	if (!d.dumped) throw new Error("BINA's Visual Builder data of the Divi Library is not dumped yet (npm run upstream visual-builder-library).");
	return dumped_library as unknown as VbLibraryDump;
}
