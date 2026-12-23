// ← wp-includes/class-wp-customize-manager.php, class-wp-customize-setting.php and theme.php (theme mods, Additional CSS):
// the Customizer's settings and changesets, as a block theme has them (Site Identity, Colors, Homepage Settings,
// Additional CSS, Themes, Menus). What WordPress registers for each theme (panels, sections, controls, settings) is in
// src/wp-admin/customize.json (npm run upstream customize); the values come from the site.
import { maybe_serialize, type PhpValue } from '../php';
import type { WP } from '../wp-settings';
import { add_action, apply_filters, do_action } from './plugin';
import { sanitize_email, sanitize_title } from './formatting';
import { get_option, update_option } from './option';
import type { Post } from './class-wp-query';
import { current_user_can } from './capabilities';
import { sanitize_option } from './formatting';
import { current_time_mysql } from './functions';
import { wp_verify_nonce } from './pluggable';
import { sanitize_sidebar_widgets, sanitize_widget_instance, widget_instance_setting } from './widgets';
import { nav_menu_item_update, nav_menu_update, new_nav_menus_save, sanitize_nav_menu, sanitize_nav_menu_item } from './customize/class-wp-customize-nav-menu-setting';
import { add_post_meta, get_post, update_post_meta, wp_check_post_lock, wp_insert_post, wp_save_post_revision, wp_set_post_lock, wp_update_post } from './post';
import dump from '../wp-admin/customize.json' with { type: 'json' };
import { brand_theme_value } from '../brand';

export type CustomizeDump = {
	head: string; footer: string;
	registered: Record<'scripts' | 'styles', Record<string, unknown>>; extra: Record<'scripts' | 'styles', Record<string, Record<string, unknown>>>;
	queue: Record<'scripts' | 'styles', string[]>;
	panels: Record<string, Record<string, unknown>>; sections: Record<string, Record<string, unknown>>;
	settings: [id: string, json: { value?: PhpValue; transport: string; dirty: boolean; type: string }, cls: string, fallback?: PhpValue, sanitize?: string][];
	controls: [id: string, json: Record<string, any>][];
};
const THEMES = (dump as unknown as { themes: Record<string, CustomizeDump> }).themes;
// (Divi's: its names in the dump are ours while the theme's branding is on, src/brand.ts)
export const customize_dump = (wp: WP): CustomizeDump | undefined => {
	const stylesheet = wp.options.get('stylesheet') ?? '';
	return stylesheet === 'Divi' ? brand_theme_value(wp, THEMES[stylesheet]) : THEMES[stylesheet];
};

// @ports wp-includes/functions.php wp_generate_uuid4 7.2
export const wp_generate_uuid4 = () => crypto.randomUUID();
// @ports wp-includes/functions.php wp_is_uuid 7.2 (version 4)
export const wp_is_uuid = (uuid: unknown) => typeof uuid === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(uuid);

// @ports wp-includes/theme.php get_theme_mods 7.2
export async function get_theme_mods(wp: WP): Promise<Record<string, PhpValue>> {
	const mods = await get_option(wp, `theme_mods_${wp.options.get('stylesheet')}`, false);
	return mods && typeof mods === 'object' ? (Array.isArray(mods) ? { ...mods } : mods) as Record<string, PhpValue> : {};
}
// @ports wp-includes/theme.php get_theme_mod 7.2
export const get_theme_mod = async (wp: WP, name: string, fallback: PhpValue = false) => (await get_theme_mods(wp))[name] ?? fallback;
// @ports wp-includes/theme.php set_theme_mod 7.2
export async function set_theme_mod(wp: WP, name: string, value: PhpValue) {
	const mods = await get_theme_mods(wp);
	mods[name] = value;
	await update_option(wp, `theme_mods_${wp.options.get('stylesheet')}`, mods);
}

// @ports wp-includes/theme.php wp_get_custom_css_post 7.2
export async function wp_get_custom_css_post(wp: WP, stylesheet = ''): Promise<Post | null> {
	const current = wp.options.get('stylesheet') ?? '';
	stylesheet ||= current;
	const query = async () => (await wp.db.prepare("SELECT * FROM wp_posts WHERE post_type = 'custom_css' AND post_name = ? ORDER BY post_date DESC, ID DESC LIMIT 1").bind(sanitize_title(stylesheet)).first<Post>()) ?? null;
	if (stylesheet !== current) return query();
	const id = Number(await get_theme_mod(wp, 'custom_css_post_id'));
	let post = id > 0 ? await get_post(wp, id) : null;
	if (!post && id !== -1) { // -1: no post, nothing to look for
		post = await query();
		await set_theme_mod(wp, 'custom_css_post_id', post ? post.ID : -1);
	}
	return post;
}
// @ports wp-includes/theme.php wp_get_custom_css 7.2
// In the Customizer's preview, the CSS being edited (WP_Customize_Custom_CSS_Setting::filter_previewed_wp_get_custom_css).
export async function wp_get_custom_css(wp: WP, stylesheet = ''): Promise<string> {
	const id = `custom_css[${stylesheet || wp.options.get('stylesheet')}]`;
	if (wp.customize && id in wp.customize.post_values) return String(wp.customize.post_values[id] ?? '');
	return (await wp_get_custom_css_post(wp, stylesheet))?.post_content ?? '';
}

// @ports wp-includes/theme.php wp_custom_css_cb 7.2 (wp_head, priority 101)
export async function wp_custom_css_cb(wp: WP, previewing = false): Promise<string> {
	const styles = await wp_get_custom_css(wp);
	if (!styles && !previewing) return '';
	return `<style id="wp-custom-css">\n\t\t\t${strip_tags(styles)}\t\t</style>\n\t\t`;
}
// wp_strip_all_tags() as wp_custom_css_cb uses it: tags out, the CSS's own whitespace kept.
const strip_tags = (s: string) => s.replace(/<(script|style)[^>]*?>.*?<\/\1>/gis, '').replace(/<[^>]*>/g, '');

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::get_changeset_posts 7.2
async function get_changeset_posts(wp: WP, a: { statuses: string[]; any_author?: boolean; exclude_restore_dismissed: boolean }): Promise<Post | null> {
	const by_author = !a.any_author && wp.user ? ' AND post_author = ?' : '';
	const dismissed = a.exclude_restore_dismissed ? " AND NOT EXISTS (SELECT 1 FROM wp_postmeta m WHERE m.post_id = p.ID AND m.meta_key = '_customize_restore_dismissed')" : '';
	const binds: unknown[] = [...a.statuses, ...(by_author ? [wp.user!.ID] : [])];
	return (await wp.db.prepare(`SELECT * FROM wp_posts p WHERE post_type = 'customize_changeset' AND post_status IN (${a.statuses.map(() => '?').join(',')})${by_author}${dismissed} ORDER BY post_date DESC, ID DESC LIMIT 1`)
		.bind(...binds).first<Post>()) ?? null;
}
// The statuses of get_post_stati() less auto-draft, publish, trash, inherit and private: a changeset still to publish.
const UNPUBLISHED = ['draft', 'pending', 'future'];

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::find_changeset_post_id 7.2
export async function find_changeset_post(wp: WP, uuid: string): Promise<Post | null> {
	return (await wp.db.prepare("SELECT * FROM wp_posts WHERE post_type = 'customize_changeset' AND post_name = ? ORDER BY post_date DESC, ID DESC LIMIT 1").bind(uuid).first<Post>()) ?? null;
}

export type Customizer = {
	uuid: string; changeset: Post | null; stylesheet: string;
	post_values: Record<string, PhpValue>; // the settings changed in this changeset (the request's `customized`, over the changeset's)
	request_values: Record<string, PhpValue>; // the request's `customized` alone (unsanitized_post_values with exclude_changeset)
	autosaved: boolean;
};

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::__construct 7.2 (the changeset to work on)
// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::establish_loaded_changeset 7.2
export async function customize_manager(wp: WP, requested?: string | null, opts: { customized?: string | null; autosaved?: boolean } = {}): Promise<Customizer> {
	let uuid = requested && wp_is_uuid(requested) ? requested : '';
	if (!uuid) {
		const unpublished = await get_changeset_posts(wp, { statuses: UNPUBLISHED, any_author: true, exclude_restore_dismissed: false });
		uuid = unpublished && wp_is_uuid(unpublished.post_name) ? unpublished.post_name : wp_generate_uuid4();
	}
	const changeset = await find_changeset_post(wp, uuid);
	const post_values: Record<string, PhpValue> = {};
	// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::changeset_data 7.2 (each setting's {value} in the post's JSON)
	if (changeset) {
		try {
			for (const [id, v] of Object.entries(JSON.parse(changeset.post_content) as Record<string, { value: PhpValue }>)) {
				// Settings keyed "<stylesheet>::<id>" belong to that theme; the rest (options) to every theme.
				const [theme, sid] = id.includes('::') ? id.split('::', 2) : ['', id];
				if (!theme || theme === wp.options.get('stylesheet')) post_values[sid] = v?.value;
			}
		} catch { /* not JSON: no values */ }
	}
	let request_values: Record<string, PhpValue> = {};
	if (opts.customized) {
		try { const v = JSON.parse(opts.customized); if (v && typeof v === 'object' && !Array.isArray(v)) request_values = v; } catch { /* ignored, as WordPress does */ }
	}
	Object.assign(post_values, request_values);
	return { uuid, changeset, stylesheet: wp.options.get('stylesheet') ?? '', post_values, request_values, autosaved: !!opts.autosaved };
}

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::customize_pane_settings 7.2 (latestAutoDraftUuid)
export const latest_auto_draft = (wp: WP) => get_changeset_posts(wp, { statuses: ['auto-draft'], exclude_restore_dismissed: true });

// @ports wp-includes/class-wp-customize-setting.php WP_Customize_Setting::value 7.2 (what is saved, before any preview)
// A multidimensional id (`et_divi[header_style]`, `nav_menu_locations[primary]`) reads its key path in the root value
// (WP_Customize_Setting::multidimensional_get), the default when the path is missing.
export async function saved_value(wp: WP, id: string, type: string, fallback?: PhpValue): Promise<PhpValue> {
	const m = /^([^[\]]+)((?:\[[^\]]*\])+)$/.exec(id);
	if (m && (type === 'option' || type === 'theme_mod')) {
		let v: PhpValue = type === 'option' ? await get_option(wp, m[1], {}) : await get_theme_mod(wp, m[1], {});
		for (const key of [...m[2].matchAll(/\[([^\]]*)\]/g)].map(k => k[1])) {
			if (!v || typeof v !== 'object' || !(key in v)) return fallback ?? null;
			v = (v as Record<string, PhpValue>)[key];
		}
		return v;
	}
	if (type === 'option') return get_option(wp, id, fallback ?? '');
	// @ports wp-includes/customize/class-wp-customize-custom-css-setting.php WP_Customize_Custom_CSS_Setting::value 7.2
	if (type === 'custom_css') return (await wp_get_custom_css_post(wp, /^custom_css\[(.+)\]$/.exec(id)?.[1] ?? ''))?.post_content ?? '';
	if (type === 'theme_mod') return get_theme_mod(wp, id, fallback ?? false);
	return fallback ?? '';
}
// @ports wp-includes/class-wp-customize-setting.php WP_Customize_Setting::js_value 7.2 (the value the Customizer shows: the changeset's, else the saved one)
export async function setting_value(wp: WP, m: Customizer, id: string, json: CustomizeDump['settings'][number][1], fallback?: PhpValue): Promise<PhpValue> {
	if (id in m.post_values && (json.type === 'nav_menu' || json.type === 'nav_menu_item')) {
		const { posted_nav_menu_value } = await import('./class-wp-customize-nav-menus');
		return posted_nav_menu_value(wp, json.type, m.post_values[id]);
	}
	if (id in m.post_values && is_widget_setting(id) && 'value' in json) return json.value!; // made from the posted value (class-wp-customize-widgets.ts)
	if (id in m.post_values) return m.post_values[id];
	return 'value' in json ? json.value! : saved_value(wp, id, json.type, fallback);
}
// ---- Sanitizing (customize_sanitize_{id}: each setting's sanitize_callback, by name in the dump) ----

type SanitizeCallback = (wp: WP, value: PhpValue) => PhpValue | Promise<PhpValue>;
const sanitize_callbacks = new Map<string, SanitizeCallback>();
// The functions settings name as their sanitize_callback: WordPress's below, a theme's from its own files.
export const register_sanitize_callback = (name: string, fn: SanitizeCallback) => { sanitize_callbacks.set(name, fn); };

// PHP's (int) and (float) of a value.
export const php_intval = (v: PhpValue): number => (typeof v === 'number' ? Math.trunc(v) : typeof v === 'boolean' ? Number(v)
	: typeof v === 'string' ? (/^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/.test(v) ? Math.trunc(Number(v)) : parseInt(/^\s*[+-]?\d+/.exec(v)?.[0] ?? '0', 10)) : 0);
export const php_floatval = (v: PhpValue): number => (typeof v === 'number' ? v : typeof v === 'boolean' ? Number(v)
	: typeof v === 'string' ? Number(/^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(v)?.[0] ?? 0) : 0);

// @ports wp-includes/functions.php absint 7.2
register_sanitize_callback('absint', (_wp, v) => Math.abs(php_intval(v)));
// @ports wp-includes/functions.php wp_validate_boolean 7.2
register_sanitize_callback('wp_validate_boolean', (_wp, v) => (typeof v === 'boolean' ? v : typeof v === 'string' && v.toLowerCase() === 'false' ? false
	: !(v === null || v === 0 || v === '' || v === '0' || (Array.isArray(v) && !v.length))));
// @ports wp-includes/formatting.php sanitize_hex_color 7.2
export const sanitize_hex_color = (color: string): string | null => (color === '' ? '' : /^#([A-Fa-f0-9]{3}){1,2}$/.test(color) ? color : null);
register_sanitize_callback('sanitize_hex_color', (_wp, v) => sanitize_hex_color(String(v ?? '')));
// @ports wp-includes/formatting.php sanitize_hex_color_no_hash 7.2
register_sanitize_callback('sanitize_hex_color_no_hash', (_wp, v) => {
	const color = String(v ?? '').replace(/^#+/, '');
	return color === '' ? '' : sanitize_hex_color(`#${color}`) ? color : null;
});
// @ports wp-includes/formatting.php sanitize_email 7.2
register_sanitize_callback('sanitize_email', (_wp, v) => sanitize_email(String(v ?? '')));

// @ports wp-includes/class-wp-customize-setting.php WP_Customize_Setting::sanitize 7.2 (null: invalid)
export async function sanitize_setting(wp: WP, setting: CustomizeDump['settings'][number], value: PhpValue): Promise<PhpValue> {
	const name = setting[4];
	if (!name) return value;
	const fn = sanitize_callbacks.get(name);
	if (!fn) throw new Error(`The Customizer's ${name} (${setting[0]}) is not ported yet.`);
	return fn(wp, value);
}

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::post_value 7.2 (validate, then sanitize: the default when
// the value is not there or sanitizes to null)
export async function setting_post_value(wp: WP, setting: CustomizeDump['settings'][number], values: Record<string, PhpValue>, fallback: PhpValue = null): Promise<PhpValue> {
	if (!(setting[0] in values)) return fallback;
	return (await sanitize_setting(wp, setting, values[setting[0]])) ?? fallback;
}

// The widgets' settings (widget_text[1], sidebars_widgets[sidebar-1]): previewed and saved by WP_Customize_Widgets (10e4).
export const is_widget_setting = (id: string) => id.startsWith('widget_') || id.startsWith('sidebars_widgets[');

// @ports wp-includes/class-wp-customize-setting.php WP_Customize_Setting::preview 7.2 (an option's key: is_multidimensional_aggregated)
// @ports wp-includes/class-wp-customize-setting.php WP_Customize_Setting::_multidimensional_preview_filter 7.2
// The options whose keys are settings (`et_divi[accent_color]`), as the settings preview them: the saved value, with each
// setting's value where one is given, else its default where the saved value has no such key. `defaults: false`: as a
// publish saves them, the given values only (WP_Customize_Setting::update on the saved root). `previewed` collects the options
// that have a previewed setting (the ones the filter is added to).
export async function previewed_option_roots(wp: WP, d: CustomizeDump, values: Record<string, PhpValue>, defaults = true, previewed?: Set<string>): Promise<Map<string, PhpValue>> {
	const roots = new Map<string, PhpValue>();
	for (const setting of d.settings) {
		const [id, js, , fallback] = setting;
		const md = /^([^[\]]+)((?:\[[^\]]*\])+)$/.exec(id);
		if (js.type !== 'option' || !md || is_widget_setting(id)) continue;
		if (!roots.has(md[1])) roots.set(md[1], await get_option(wp, md[1], [])); // get_root_value( array() )
		let root = roots.get(md[1])!;
		const keys = [...md[2].matchAll(/\[([^\]]*)\]/g)].map(k => k[1]);
		const given = id in values;
		if (!given && !defaults) continue;
		// needs_preview: a given value, or no saved one (isset)
		if (!given && multidimensional_get(root, keys) !== undefined) continue;
		previewed?.add(md[1]);
		const value = await setting_post_value(wp, setting, values, fallback ?? null);
		if (value === null) continue; // multidimensional_replace: nothing to set
		if (!root || typeof root !== 'object' || (Array.isArray(root) && !root.length)) root = {}; // multidimensional( …, $create )
		let node = root as Record<string, PhpValue>;
		for (const key of keys.slice(0, -1)) node = (node[key] && typeof node[key] === 'object' ? node[key] : (node[key] = {})) as Record<string, PhpValue>;
		node[keys[keys.length - 1]] = value;
		roots.set(md[1], root);
	}
	return roots;
}
// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::wp_loaded 7.2 (customize.php itself: the manager made at
// plugins_loaded previews every setting at wp_loaded 10, before the theme's callbacks there. An option's keys with no saved value
// (or a changeset value) are previewed, so from then on get_option() answers the option as it was when its settings registered,
// with their defaults added, whatever the request writes. The preview frame does the same in customize-preview.ts)
add_action('wp_loaded', 'WP_Customize_Manager::wp_loaded', async (wp: WP) => {
	if (wp.url.pathname !== '/wp-admin/customize.php') return; // _wp_customize_include: is_admin() and customize.php
	const d = customize_dump(wp);
	if (!d) return;
	const m = await customize_manager(wp, wp.url.searchParams.get('changeset_uuid'));
	const previewed = new Set<string>();
	const roots = await previewed_option_roots(wp, d, m.post_values, true, previewed);
	for (const base of previewed) (wp.previewed_options ??= new Map()).set(base, maybe_serialize(roots.get(base) ?? []));
});

// @ports wp-includes/class-wp-customize-setting.php WP_Customize_Setting::multidimensional_get 7.2 (undefined where the path is
// missing: isset)
function multidimensional_get(root: PhpValue, keys: string[]): PhpValue | undefined {
	let v: PhpValue | undefined = root;
	for (const key of keys) v = v && typeof v === 'object' ? (v as Record<string, PhpValue>)[key] ?? undefined : undefined;
	return v ?? undefined;
}

// @ports wp-includes/class-wp-customize-setting.php WP_Customize_Setting::js_value 7.2
// Every setting's value as the pane and the preview print it. Divi's colour alpha controls print their setting
// lower-cased (customize_sanitize_js_{id}).
export async function setting_js_values(wp: WP, m: Customizer, d: CustomizeDump): Promise<Record<string, PhpValue>> {
	const lower = new Set(d.controls.filter(([, c]) => c.type === 'et_coloralpha').map(([, c]) => String(c.settings?.default)));
	const values: Record<string, PhpValue> = {};
	for (const [id, js, , fallback] of d.settings) {
		values[id] = await setting_value(wp, m, id, js, fallback);
		if (lower.has(id) && typeof values[id] === 'string') values[id] = (values[id] as string).toLowerCase();
	}
	return values;
}

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::get_nonces 7.2
export const customize_nonce_actions = (stylesheet: string, widgets = false): Record<string, string> => ({
	save: `save-customize_${stylesheet}`, preview: `preview-customize_${stylesheet}`, switch_themes: 'switch_themes',
	dismiss_autosave_or_lock: 'customize_dismiss_autosave_or_lock', override_lock: 'customize_override_changeset_lock', trash: 'trash_customize_changeset',
	...(widgets ? { 'update-widget': 'update-widget' } : {}), // WP_Customize_Widgets::refresh_nonces (a theme with widgets)
	'customize-menus': 'customize-menus', // WP_Customize_Nav_Menus::filter_nonces
});

// @ports wp-includes/theme.php wp_update_custom_css_post 7.2
export async function wp_update_custom_css_post(wp: WP, css_in: string, stylesheet = wp.options.get('stylesheet') ?? ''): Promise<number> {
	// The CSS (and its preprocessed form: none here) after the update_custom_css_data filter (Divi copies it into et_divi).
	const data = await apply_filters(wp, 'update_custom_css_data', { css: css_in, preprocessed: '' }, { preprocessed: '', stylesheet, css: css_in }) as { css: string };
	const css = data.css;
	const post = await wp_get_custom_css_post(wp, stylesheet);
	if (post) {
		await wp_update_post(wp, post.ID, { post_title: stylesheet, post_name: sanitize_title(stylesheet), post_status: 'publish', post_content: css });
		return post.ID;
	}
	const id = await wp_insert_post(wp, { post_type: 'custom_css', post_title: stylesheet, post_name: sanitize_title(stylesheet), post_status: 'publish', post_content: css });
	if (stylesheet === wp.options.get('stylesheet')) await set_theme_mod(wp, 'custom_css_post_id', id);
	await wp_save_post_revision(wp, id); // "Trigger creation of a revision."
	return id;
}

// wp_json_encode( …, JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT ): four-space indents, non-ASCII as \uXXXX.
const pretty_json = (v: unknown) => JSON.stringify(v, null, 4).replace(/[\u007f-￿]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

type SaveResult = { success: boolean; data: unknown; status?: number };

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::save 7.2 (publish, a draft or an autosave: not scheduling)
// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::save_changeset_post 7.2
export async function customize_save(wp: WP, post: Record<string, PhpValue>): Promise<SaveResult> {
	const str = (v: PhpValue | undefined) => (typeof v === 'string' ? v : '');
	const fail = (data: unknown, status?: number): SaveResult => ({ success: false, data, status });
	if (!wp.user) return fail('unauthenticated');
	if (str(post.wp_customize) !== 'on') return fail('not_preview');
	const d = customize_dump(wp);
	const stylesheet = wp.options.get('stylesheet') ?? '';
	if (!d || !wp_verify_nonce(wp, str(post.nonce) || null, `save-customize_${stylesheet}`)) return fail('invalid_nonce');
	const uuid = str(post.customize_changeset_uuid).toLowerCase().replace(/[^a-z0-9_-]/g, '');
	const m = await customize_manager(wp, uuid, { customized: str(post.customized) || null, autosaved: !!post.customize_autosaved });
	if (!(await current_user_can(wp, 'customize'))) return fail(m.changeset ? 'cannot_edit_changeset_post' : 'cannot_create_changeset_post');
	let input: Record<string, { value?: PhpValue } | null> = {};
	if (str(post.customize_changeset_data)) {
		try { input = JSON.parse(str(post.customize_changeset_data)); } catch { input = null as never; }
		if (!input || typeof input !== 'object' || Array.isArray(input)) return fail('invalid_customize_changeset_data');
	}
	let status: string | null = null;
	if (post.customize_changeset_status !== undefined) {
		status = str(post.customize_changeset_status);
		if (!['draft', 'pending', 'publish', 'future'].includes(status)) return fail('bad_customize_changeset_status', 400);
	}
	if (status === 'future' || str(post.customize_changeset_date)) return fail('scheduling_not_supported', 400); // not ported yet
	const is_publish = status === 'publish';
	let autosave = !!post.customize_changeset_autosave;
	const lock_user = m.changeset ? await wp_check_post_lock(wp, m.changeset.ID) : false;
	if (lock_user && !autosave) { autosave = true; status = null; } // a locked changeset only takes an autosave
	if (autosave && m.changeset) await wp_set_post_lock(wp, m.changeset.ID);

	// save_changeset_post
	if (m.changeset && ['publish', 'trash'].includes(m.changeset.post_status)) {
		return fail({ message: 'The previous set of changes has already been published. Please try saving your current set of changes again.', code: 'changeset_already_published', next_changeset_uuid: wp_generate_uuid4() });
	}
	if (autosave && status) return fail({ message: '', code: 'illegal_autosave_with_status', data: null });
	const settings = new Map(d.settings.map(([id, js]) => [id, js]));
	// WP_Customize_Nav_Menus::filter_dynamic_setting_args: the menus and menu items the panel sends (a negative id: new).
	for (const id of [...Object.keys(input), ...Object.keys(m.request_values)]) {
		// …and WP_Customize_Widgets::filter_customize_dynamic_setting_args: a widget instance of a registered type.
		const type = /^nav_menu\[-?\d+\]$/.test(id) ? 'nav_menu' : /^nav_menu_item\[-?\d+\]$/.test(id) ? 'nav_menu_item' : widget_instance_setting(wp, id) ? 'option' : null;
		if (type && !settings.has(id)) settings.set(id, { type, transport: 'postMessage', dirty: false });
	}
	const post_values: Record<string, PhpValue> = { ...m.request_values };
	for (const [id, params] of Object.entries(input)) if (params && 'value' in params) post_values[id] = params.value!;
	// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::validate_setting_values 7.2 (existence: every setting here is the user's to change)
	const validities: Record<string, true | { code: string; message: string; data: null }> = {};
	for (const id of new Set([...Object.keys(input), ...Object.keys(post_values)])) {
		validities[id] = settings.has(id) ? true : { code: 'unrecognized', message: 'Setting does not exist or is unrecognized.', data: null };
	}
	const invalid = Object.values(validities).filter(v => v !== true).length;
	if (status && invalid) {
		return fail({ message: `Unable to save due to ${invalid} invalid setting${invalid === 1 ? '' : 's'}.`, code: 'transaction_fail', setting_validities: validities });
	}
	const data: Record<string, Record<string, PhpValue>> = {};
	if (m.changeset) { try { Object.assign(data, JSON.parse(m.changeset.post_content)); } catch { /* not JSON */ } }
	const now_gmt = current_time_mysql();
	const changes: Record<string, { value?: PhpValue } | null> = { ...input };
	for (const [id, value] of Object.entries(post_values)) if (!changes[id] || !('value' in changes[id]!)) changes[id] = { ...(changes[id] ?? {}), value };
	for (const [id, params] of Object.entries(changes)) {
		const js = settings.get(id);
		if (!js || validities[id] !== true) continue;
		const key = js.type === 'theme_mod' ? `${stylesheet}::${id}` : id;
		if (params === null) { delete data[key]; continue; }
		const merged = { ...(data[key] ?? {}), ...params };
		if (JSON.stringify(merged) === JSON.stringify(data[key] ?? {})) continue;
		data[key] = { ...merged, type: js.type, user_id: wp.user.ID, date_modified_gmt: now_gmt };
	}
	const content = pretty_json(data);
	let id = m.changeset?.ID ?? 0;
	if (id) await wp_update_post(wp, id, { post_content: content, ...(status ? { post_status: status } : {}), ...(str(post.customize_changeset_title) ? { post_title: str(post.customize_changeset_title) } : {}) });
	else {
		id = await wp_insert_post(wp, {
			post_type: 'customize_changeset', post_name: m.uuid, post_status: status ?? 'auto-draft', post_content: content, post_author: wp.user.ID,
			...(str(post.customize_changeset_title) ? { post_title: str(post.customize_changeset_title) } : {}),
		});
		// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::dismiss_user_auto_draft_changesets 7.2
		const others = (await wp.db.prepare("SELECT ID FROM wp_posts WHERE post_type = 'customize_changeset' AND post_status = 'auto-draft' AND post_author = ? AND ID != ?").bind(wp.user.ID, id).all<{ ID: number }>()).results;
		for (const o of others) await update_post_meta(wp, o.ID, '_customize_restore_dismissed', true);
	}
	let changeset_status = status ?? (await get_post(wp, id))?.post_status ?? 'auto-draft';
	let updates: Record<string, unknown> = {};
	if (is_publish) {
		updates = await _publish_changeset_values(wp, data, stylesheet);
		// _wp_customize_publish_changeset: no revisions for changesets, so the published one goes to the trash.
		await trash_changeset_post(wp, id);
		changeset_status = 'publish';
	} else await wp_set_post_lock(wp, id);
	const response: Record<string, unknown> = { setting_validities: validities, changeset_status };
	if (is_publish) response.next_changeset_uuid = wp_generate_uuid4();
	return { success: true, data: { ...response, ...updates } }; // customize_save_response
}

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::_publish_changeset_values 7.2
// @ports wp-includes/class-wp-customize-setting.php WP_Customize_Setting::update 7.2 (an option, a theme mod)
// @ports wp-includes/customize/class-wp-customize-custom-css-setting.php WP_Customize_Custom_CSS_Setting::update 7.2
async function _publish_changeset_values(wp: WP, data: Record<string, Record<string, PhpValue>>, stylesheet: string): Promise<Record<string, unknown>> {
	const d = customize_dump(wp)!;
	const settings = new Map(d.settings.map(s => [s[0], s]));
	const values: Record<string, PhpValue> = {};
	for (const [key, params] of Object.entries(data)) if (!key.includes('::') || key.startsWith(`${stylesheet}::`)) values[key.replace(/^[^:]*::/, '')] = params.value;
	// An option's keys: the saved option with the changeset's values, in the settings' order, saved once.
	const roots = await previewed_option_roots(wp, d, values, false);
	// A theme mod's key (`nav_menu_locations[primary-menu]`): WP_Customize_Setting::update on the theme mod's root.
	const set_theme_mod_key = async (id: string, value: PhpValue) => {
		const md = /^([^[\]]+)\[([^\]]*)\]$/.exec(id);
		if (!md) return set_theme_mod(wp, id, value);
		const root = await get_theme_mod(wp, md[1], []);
		const next = root && typeof root === 'object' && !Array.isArray(root) ? { ...(root as Record<string, PhpValue>) } : {};
		next[md[2]] = value;
		await set_theme_mod(wp, md[1], next);
	};
	// The Menus panel's settings: a menu item saves its new menu first; locations given a new menu's placeholder get its id
	// (WP_Customize_Nav_Menus::intval_base10).
	const location = (id: string, v: PhpValue) => (id.startsWith('nav_menu_locations[') ? Math.trunc(Number(v)) || 0 : v);
	const menus = new_nav_menus_save(Object.fromEntries(Object.entries(values).map(([id, v]) => [id, location(id, v)])));
	menus.set_location = (id, term_id) => set_theme_mod_key(id, term_id);
	for (const [key, params] of Object.entries(data)) {
		const [theme, id] = key.includes('::') ? key.split('::', 2) : ['', key];
		if (theme && theme !== stylesheet) continue;
		const value = params.value;
		// The widgets' settings (WP_Customize_Setting::update on their option's key): an area's widget ids, a widget's instance.
		if (params.type === 'option' && is_widget_setting(id)) {
			const md = /^([^[]+)\[([^\]]*)\]$/.exec(id)!;
			const id_base = widget_instance_setting(wp, id);
			const sanitized = id_base ? await sanitize_widget_instance(wp, value ?? null, id_base) : sanitize_sidebar_widgets(value ?? null);
			if (sanitized === null) continue;
			const root = await get_option(wp, md[1], []);
			await update_option(wp, md[1], { ...(root && typeof root === 'object' ? root as Record<string, PhpValue> : {}), [md[2]]: sanitized });
			continue;
		}
		if (params.type === 'option' && /\[/.test(id)) {
			const base = id.replace(/\[.*$/, '');
			if (roots.has(base) && settings.has(id)) { await update_option(wp, base, roots.get(base)!); roots.delete(base); }
		} else if (params.type === 'option') {
			const saved = String(await get_option(wp, id, ''));
			await update_option(wp, id, sanitize_option(id, value === null ? null : String(value), () => saved, () => {}));
		} else if (params.type === 'theme_mod') await set_theme_mod_key(id, location(id, value ?? null));
		else if (params.type === 'nav_menu') {
			const sanitized = sanitize_nav_menu(value ?? null);
			if (sanitized !== null) await nav_menu_update(wp, menus, Number(/-?\d+/.exec(id)![0]), sanitized);
		} else if (params.type === 'nav_menu_item') {
			const sanitized = sanitize_nav_menu_item(value ?? null);
			if (sanitized !== null) await nav_menu_item_update(wp, menus, Number(/-?\d+/.exec(id)![0]), sanitized);
		}
		else if (params.type === 'custom_css') await wp_update_custom_css_post(wp, String(value ?? ''), /^custom_css\[(.+)\]$/.exec(id)?.[1] ?? stylesheet);
	}
	await do_action(wp, 'customize_save_after');
	// WP_Customize_Nav_Menu_Setting / _Item_Setting::amend_customize_save_response
	const out: Record<string, unknown> = {};
	if (menus.menus.size) { out.nav_menu_updates = [...menus.menus.values()]; out.widget_nav_menu_updates = []; }
	if (menus.items.size) out.nav_menu_item_updates = [...menus.items.values()];
	return out;
}

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::trash_changeset_post 7.2 (the status only: the slug stays the UUID)
async function trash_changeset_post(wp: WP, id: number) {
	const post = await get_post(wp, id);
	if (!post || post.post_status === 'trash') return;
	await add_post_meta(wp, id, '_wp_trash_meta_status', post.post_status);
	await add_post_meta(wp, id, '_wp_trash_meta_time', Math.floor(Date.now() / 1000));
	await wp.db.prepare("UPDATE wp_posts SET post_status = 'trash' WHERE ID = ?").bind(id).run();
}

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::dismiss_user_auto_draft_changesets 7.2
async function dismiss_user_auto_draft_changesets(wp: WP): Promise<number> {
	const rows = (await wp.db.prepare(`SELECT ID FROM wp_posts p WHERE post_type = 'customize_changeset' AND post_status = 'auto-draft' AND post_author = ?
		AND NOT EXISTS (SELECT 1 FROM wp_postmeta m WHERE m.post_id = p.ID AND m.meta_key = '_customize_restore_dismissed')`).bind(wp.user!.ID).all<{ ID: number }>()).results;
	for (const r of rows) await update_post_meta(wp, r.ID, '_customize_restore_dismissed', true);
	return rows.length;
}

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::handle_dismiss_autosave_or_lock_request 7.2
export async function customize_dismiss_autosave_or_lock(wp: WP, post: Record<string, PhpValue>): Promise<SaveResult> {
	const str = (v: PhpValue | undefined) => (typeof v === 'string' ? v : '');
	const fail = (data: unknown, status: number): SaveResult => ({ success: false, data, status });
	if (!wp.user) return fail('unauthenticated', 401);
	if (str(post.wp_customize) !== 'on') return fail('not_preview', 400);
	if (!wp_verify_nonce(wp, str(post.nonce) || null, 'customize_dismiss_autosave_or_lock')) return fail('invalid_nonce', 403);
	const changeset = await find_changeset_post(wp, str(post.customize_changeset_uuid).toLowerCase().replace(/[^a-z0-9_-]/g, ''));
	const dismiss_lock = !!post.dismiss_lock && post.dismiss_lock !== '0', dismiss_autosave = !!post.dismiss_autosave && post.dismiss_autosave !== '0';
	if (dismiss_lock) {
		if (!changeset && !dismiss_autosave) return fail('no_changeset_to_dismiss_lock', 404);
		if (changeset) await wp.db.prepare("DELETE FROM wp_postmeta WHERE post_id = ? AND meta_key = '_edit_lock'").bind(changeset.ID).run();
		if (!dismiss_autosave) return { success: true, data: 'changeset_lock_dismissed' };
	}
	if (dismiss_autosave) {
		if (!changeset || changeset.post_status === 'auto-draft') {
			return (await dismiss_user_auto_draft_changesets(wp)) > 0 ? { success: true, data: 'auto_draft_dismissed' } : fail('no_auto_draft_to_delete', 404);
		}
		return fail('no_autosave_revision_to_delete', 404); // autosave revisions of a saved changeset: not made here (no drafts kept)
	}
	return fail('unknown_error', 500);
}
