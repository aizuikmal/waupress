// ← wp-includes/class-wp-customize-manager.php (setup_theme, customize_preview_init, customize_preview_settings) and the
// preview parts of class-wp-customize-nav-menus.php and class-wp-customize-selective-refresh.php: the site as the
// Customizer's preview frame shows it, with the settings being edited in place of the saved ones. What the preview adds
// to a page for each theme (its scripts, the wp_head and wp_footer callbacks' output) is in customize.json (preview).
import { esc_attr, html as h } from '../html';
import { home_url, type WP } from '../wp-settings';
import { current_user_can } from './capabilities';
import {
	customize_dump, customize_manager, customize_nonce_actions, get_theme_mods, is_widget_setting, previewed_option_roots, setting_js_values, setting_post_value, wp_is_uuid,
} from './class-wp-customize-manager';
import { wp_enqueue_script, wp_enqueue_style, wp_register, type Entry } from './class-wp-scripts';
import { sanitize_option } from './formatting';
import { remove_query_arg, wp_die } from './functions';
import { wp_create_nonce, wp_hash, wp_verify_nonce } from './pluggable';
import { add_filter, do_action } from './plugin';
import type { NavMenuArgs } from './nav-menu-template';
import { maybe_serialize, serialize, type PhpValue } from '../php';
import { current_theme_supports } from './theme';
import { wp_is_block_theme } from '../wp-content/themes';
import { registered_widgets, render_widget_partial, sanitize_sidebar_widgets, start_render_partials, sanitize_widget_instance, widget_instance_setting, widget_settings } from './widgets';
import { get_option } from './option';
import { customize_register_nav_menus } from './class-wp-customize-nav-menus';
import { customize_register_widgets } from './class-wp-customize-widgets';

type Preview = {
	queue: Record<'scripts' | 'styles', string[]>; scripts: Record<string, Entry>; styles: Record<string, Entry>;
	wp_head: [priority: number, callback: string, output: string][]; wp_footer: [priority: number, callback: string, output: string][];
};
const preview_dump = (wp: WP) => (customize_dump(wp) as unknown as { preview?: Preview } | undefined)?.preview;
const fill = (wp: WP, s: string) => s.replaceAll('{{siteurl}}', wp.siteurl);
// wp_json_encode( …, JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ): non-ASCII as \uXXXX, < and > as hex.
const json = (v: unknown) => JSON.stringify(v).replace(/[<>\u007f-\uffff]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`).replace(/\\u003c/g, '\\u003C').replace(/\\u003e/g, '\\u003E');

// @ports wp-includes/theme.php is_customize_preview 7.2
export const is_customize_preview = (wp: WP) => !!wp.customize;

// @ports wp-includes/theme.php _wp_customize_include 7.2 (a request with a changeset, or wp_customize=on)
// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::setup_theme 7.2
// The preview's request, from the query and the posted form (the preview frame POSTs its settings, _method=GET).
// Returns the error page when the preview may not be shown.
export async function customize_preview_setup(wp: WP): Promise<Response | null> {
	const q = wp.url.searchParams;
	const form = wp.req.method === 'POST' && (wp.req.headers.get('content-type') ?? '').includes('application/x-www-form-urlencoded')
		? new URLSearchParams(await wp.req.clone().text()) : null;
	const get = (k: string) => form?.get(k) ?? q.get(k);
	const uuid = get('customize_changeset_uuid');
	if (!uuid && get('wp_customize') !== 'on') return null;
	if (!customize_dump(wp)) return null;
	if (uuid && !wp_is_uuid(uuid.toLowerCase().replace(/[^a-z0-9_-]/g, ''))) return wp_die(h`Invalid changeset UUID`);
	const can = await current_user_can(wp, 'customize');
	const stylesheet = wp.options.get('stylesheet') ?? '';
	// Posted settings only with the Customizer's nonce (as rest_cookie_check_errors does for the REST API).
	const nonce_ok = [form?.get('nonce'), get('customize_preview_nonce')].some(n => !!n && (!!wp_verify_nonce(wp, n, `preview-customize_${stylesheet}`) || !!wp_verify_nonce(wp, n, `save-customize_${stylesheet}`)));
	const customized = can && nonce_ok ? form?.get('customized') ?? null : null;
	const m = await customize_manager(wp, uuid?.toLowerCase().replace(/[^a-z0-9_-]/g, ''), { customized, autosaved: !!get('customize_autosaved') });
	const channel = (get('customize_messenger_channel') ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
	if (!can && !m.changeset) return wp_die(h`Non-existent changeset UUID.`);
	// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::customize_preview_init 7.2
	if (channel && !can) return wp_die(h`Unauthorized. You may remove the customize_messenger_channel param to preview as frontend.`);
	// WP_Customize_Selective_Refresh::is_render_partials_request: the posted partials
	wp.customize = { ...m, channel, partials: form?.get('wp_customize_render_partials') ? form.get('partials') : null };
	// @ports wp-includes/class-wp-customize-setting.php WP_Customize_Setting::preview 7.2 (an option: pre_option_{id} returns the value being edited)
	// @ports wp-includes/class-wp-customize-setting.php WP_Customize_Setting::sanitize 7.2 (…sanitized as update_option() would save it)
	const d = customize_dump(wp)!;
	for (const setting of d.settings) {
		const [id, js] = setting;
		if (js.type !== 'option' || /\[/.test(id) || !(id in m.post_values) || m.post_values[id] === null) continue;
		const saved = wp.options.get(id) ?? '';
		wp.options.set(id, sanitize_option(id, String(m.post_values[id]), () => saved, () => {}));
	}
	// @ports wp-includes/class-wp-customize-widgets.php WP_Customize_Widgets::register_settings 7.2 (widgets_init, before the
	// widgets register: posted instances, so a new one registers too)
	// @ports wp-includes/class-wp-customize-widgets.php WP_Customize_Widgets::preview_sidebars_widgets 7.2 (the posted areas)
	for (const [id, v] of Object.entries(m.post_values)) {
		if (!is_widget_setting(id)) continue;
		const md = /^([^[]+)\[([^\]]*)\]$/.exec(id);
		if (!md) continue;
		const id_base = widget_instance_setting(wp, id);
		if (!id_base && md[1] !== 'sidebars_widgets') continue;
		const value = id_base ? await sanitize_widget_instance(wp, v, id_base) : sanitize_sidebar_widgets(v);
		if (value === null) continue;
		const root = await get_option(wp, md[1], []);
		wp.options.set(md[1], maybe_serialize({ ...(root && typeof root === 'object' ? root as Record<string, PhpValue> : {}), [md[2]]: value }));
	}
	// An option's keys (`et_divi[accent_color]`): the option as its settings preview it, for this request only.
	// (The widgets' settings preview at `wp`, WP_Customize_Widgets::customize_register, after the widgets registered.)
	const previewed = new Set<string>();
	const roots = await previewed_option_roots(wp, d, m.post_values, true, previewed);
	// @ports wp-includes/class-wp-customize-setting.php WP_Customize_Setting::_preview_filter 7.2 (a theme mod, or a key of one:
	// `nav_menu_locations[primary-menu]`, WP_Customize_Nav_Menus::intval_base10)
	const theme_mods = d.settings.filter(([id, js]) => js.type === 'theme_mod' && id in m.post_values);
	if (theme_mods.length) {
		const mods = await get_theme_mods(wp);
		for (const setting of theme_mods) {
			const id = setting[0];
			const value = id.startsWith('nav_menu_locations[') ? Math.trunc(Number(m.post_values[id])) || 0 : await setting_post_value(wp, setting, m.post_values);
			if (value === null) continue;
			const md = /^([^[\]]+)\[([^\]]*)\]$/.exec(id);
			if (!md) { mods[id] = value; continue; }
			const root = mods[md[1]];
			mods[md[1]] = { ...(root && typeof root === 'object' && !Array.isArray(root) ? root as Record<string, PhpValue> : {}), [md[2]]: value };
		}
		wp.options.set(`theme_mods_${stylesheet}`, maybe_serialize(mods));
	}
	for (const [base, root] of roots) wp.options.set(base, maybe_serialize(root));
	// The filter answers the previewed root for the rest of the request, whatever is written meanwhile (Divi's one-time
	// migrations on the preview's first request).
	for (const base of previewed) (wp.previewed_options ??= new Map()).set(base, maybe_serialize(roots.get(base) ?? []));
	return null;
}

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::customize_preview_init 7.2 (nocache_headers, X-Robots)
// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::filter_iframe_security_headers 7.2
export const customize_preview_headers: Record<string, string> = {
	'X-Robots': 'noindex, nofollow, noarchive', 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': "frame-ancestors 'self'",
};

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::customize_preview_init 7.2 (the queue, then
// do_action( 'customize_preview_init' ))
// It runs at wp_loaded: its script and style are queued before the page's own. A block theme's handles come from the
// dump; a classic theme registers its own (functions.php).
export async function customize_preview_enqueue(wp: WP) {
	const d = preview_dump(wp);
	if (wp_is_block_theme(wp)) for (const kind of ['scripts', 'styles'] as const) for (const [handle, entry] of Object.entries(d?.[kind] ?? {})) wp_register(wp, kind, handle, entry);
	wp_enqueue_script(wp, 'customize-preview');
	wp_enqueue_style(wp, 'customize-preview');
	await do_action(wp, 'customize_preview_init');
}
// What the widgets and the preview's components queue in wp_enqueue_scripts, after the page's own.
// `core_only`: leave out the theme's own handles (a classic theme queues those itself).
export function customize_preview_enqueue_scripts(wp: WP, core_only = false) {
	const d = preview_dump(wp);
	const mine = (kind: 'scripts' | 'styles', h: string) => core_only && !!d?.[kind]?.[h];
	wp_enqueue_script(wp, ...Object.values(d?.queue.scripts ?? []).filter(h => !mine('scripts', h)));
	wp_enqueue_style(wp, ...Object.values(d?.queue.styles ?? []).filter(s => !wp.assets.styles.queue.includes(s) && !mine('styles', s)));
}

const widgets_last = <T>(o: Record<string, T>, is_widget: (id: string) => boolean) =>
	Object.fromEntries([...Object.entries(o).filter(([id]) => !is_widget(id)), ...Object.entries(o).filter(([id]) => is_widget(id))]);

// The wp_head callbacks the preview adds (the loading style, the frameless-preview redirect), at priority 10.
export const customize_preview_head = (wp: WP) => (preview_dump(wp)?.wp_head ?? []).map(([, , out]) => fill(wp, out)).join('');
// The wp_footer callbacks before the footer scripts (the playlist templates, the menus' preview data with the menus this
// page printed).
export const customize_preview_footer_early = (wp: WP) => {
	const instances = nav_menu_instances.get(wp);
	return (preview_dump(wp)?.wp_footer ?? []).filter(([p]) => p < 20).map(([, , out]) => fill(wp, out))
		.map(out => (instances ? out.replace('"navMenuInstanceArgs":[]', `"navMenuInstanceArgs":${json(instances)}`) : out)).join('');
};

// @ports wp-includes/class-wp-customize-widgets.php WP_Customize_Widgets::export_preview_data 7.2
// The dumped data with this page's own parts: the widget areas and widgets it rendered (an empty list is [], else
// id => true) and $wp_registered_widgets as the site's saved instances make it (each widget type's fields from the dump;
// a type with no instance is registered once, as widget 1 with the number -1: WP_Widget::_register_one).
async function widgets_export_preview_data(wp: WP, dumped: string): Promise<string> {
	const m = /^(<script>\nvar _wpWidgetCustomizerPreviewSettings = )(.*?)(;\n\/\/# sourceURL=[\s\S]*)$/s.exec(dumped);
	if (!m) return dumped;
	const settings = JSON.parse(m[2]) as Record<string, unknown> & { registeredWidgets: Record<string, Record<string, unknown>> };
	const fields = new Map(Object.values(settings.registeredWidgets).map(w => [String(w.id).replace(/-\d+$/, ''), w]));
	const registered: Record<string, Record<string, unknown>> = {};
	for (const [id, { type, number }] of await registered_widgets(wp)) {
		const saved = Object.keys(await widget_settings(wp, type)).includes(String(number));
		const template = fields.get(type.id_base);
		if (template) registered[id] = { ...template, id, params: [{ number: saved ? number : -1 }] };
	}
	const rendered = wp.globals.customize_rendered;
	const tally = (ids: string[] | undefined) => (ids?.length ? Object.fromEntries(ids.map(id => [id, true])) : []);
	return m[1] + json({ ...settings, renderedSidebars: tally(rendered?.sidebars), renderedWidgets: tally(rendered?.widgets), registeredWidgets: registered }) + m[3];
}

// WP_Customize_Nav_Menus::$preview_nav_menu_instance_args: each wp_nav_menu() call of this page, by its args' hash.
const nav_menu_instances = new WeakMap<WP, Record<string, Record<string, PhpValue>>>();
const php_empty = (v: unknown) => !v || v === '0' || (Array.isArray(v) && !v.length);

// @ports wp-includes/class-wp-customize-nav-menus.php WP_Customize_Nav_Menus::filter_wp_nav_menu_args 7.2
// @ports wp-includes/class-wp-customize-nav-menus.php WP_Customize_Nav_Menus::hash_nav_menu_args 7.2
add_filter('wp_nav_menu_args', 'WP_Customize_Nav_Menus::filter_wp_nav_menu_args', (wp: WP, args: NavMenuArgs) => {
	if (!is_customize_preview(wp)) return args;
	const can_partial_refresh = !php_empty(args.echo)
		&& (php_empty(args.fallback_cb) || typeof args.fallback_cb === 'string')
		&& (php_empty(args.walker) || typeof args.walker === 'string')
		&& (!php_empty(args.theme_location) || (!php_empty(args.menu) && (/^\s*-?\d+(\.\d+)?$/.test(String(args.menu)) || typeof args.menu === 'object')))
		&& (!php_empty(args.container) || (typeof args.items_wrap === 'string' && args.items_wrap.startsWith('<')));
	const exported: Record<string, unknown> = { ...args, can_partial_refresh };
	// Empty out args which may not be JSON-serializable.
	if (!can_partial_refresh) { exported.fallback_cb = ''; exported.walker = ''; }
	if (!php_empty(exported.menu) && typeof exported.menu === 'object') exported.menu = (exported.menu as { term_id: number }).term_id;
	const sorted = Object.fromEntries(Object.entries(exported).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) as Record<string, PhpValue>; // ksort
	sorted.args_hmac = wp_hash(wp, `customize_nav_menu_args|${serialize(sorted)}`);
	nav_menu_instances.set(wp, { ...nav_menu_instances.get(wp), [sorted.args_hmac as string]: sorted });
	return { ...args, can_partial_refresh, customize_preview_nav_menus_args: sorted };
}, 1000);

// @ports wp-includes/class-wp-customize-nav-menus.php WP_Customize_Nav_Menus::filter_wp_nav_menu 7.2
add_filter('wp_nav_menu', 'WP_Customize_Nav_Menus::filter_wp_nav_menu', (wp: WP, nav_menu: string, args: NavMenuArgs) => {
	const exported = args.customize_preview_nav_menus_args;
	if (!exported?.can_partial_refresh) return nav_menu;
	// wp_json_encode(): slashes escaped, non-ASCII as \uXXXX
	const context = JSON.stringify(exported).replace(/\//g, '\\/').replace(/[\u007f-\uffff]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
	const attributes = ` data-customize-partial-id="${esc_attr(`nav_menu_instance[${exported.args_hmac}]`)}" data-customize-partial-type="nav_menu_instance"`
		+ ` data-customize-partial-placement-context="${esc_attr(context)}"`;
	return nav_menu.replace(/^(<\w+)/, (_, tag: string) => `${tag} ${attributes}`);
});

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::customize_preview_settings 7.2 (wp_footer, 20)
// …then the selective refresh's data (wp_footer, 1000).
export async function customize_preview_footer_late(wp: WP): Promise<string> {
	const m = wp.customize!, d = await customize_register_widgets(wp, await customize_register_nav_menus(wp, customize_dump(wp)!, Object.keys(wp.customize!.post_values)), wp.customize!.post_values);
	const host = new URL(home_url(wp, '/')).host;
	const self = remove_query_arg(['customize_theme', 'customize_changeset_uuid', 'customize_messenger_channel'], wp.url.pathname + wp.url.search);
	const active: Record<'panels' | 'sections' | 'controls', Record<string, boolean>> = { panels: {}, sections: {}, controls: {} };
	for (const [pid, panel] of Object.entries(d.panels)) {
		active.panels[pid] = !!panel.active;
		for (const [sid, section] of Object.entries(d.sections)) if (section.panel === pid) active.sections[sid] = !!section.active;
	}
	for (const [sid, section] of Object.entries(d.sections)) active.sections[sid] = !!section.active;
	// @ports wp-includes/customize/class-wp-customize-sidebar-section.php WP_Customize_Sidebar_Section::active_callback 7.2
	// (a widget area's section is active when this page rendered it: WP_Customize_Widgets::is_sidebar_rendered)
	for (const sid of Object.keys(active.sections)) {
		const area = /^sidebar-widgets-(.+)$/.exec(sid)?.[1];
		if (area) active.sections[sid] = !!wp.globals.customize_rendered?.sidebars.includes(area);
	}
	for (const [cid, control] of d.controls) active.controls[cid] = !!control.active;
	// The widgets' sections and controls last, as their settings: registered at `wp` on the front end.
	active.sections = widgets_last(active.sections, id => id.startsWith('sidebar-widgets-'));
	active.controls = widgets_last(active.controls, is_widget_setting);
	const can = await current_user_can(wp, 'customize');
	const settings = {
		changeset: { uuid: m.uuid, autosaved: m.autosaved },
		timeouts: { selectiveRefresh: 250, keepAliveSend: 1000 },
		theme: { stylesheet: m.stylesheet, active: true, isBlockTheme: wp_is_block_theme(wp) },
		url: { self, allowed: [home_url(wp, '/')], allowedHosts: [host], isCrossDomain: false },
		channel: m.channel || null,
		activePanels: active.panels, activeSections: active.sections, activeControls: active.controls,
		settingValidities: Object.keys(m.request_values).length ? Object.fromEntries(Object.keys(m.request_values).map(id => [id, true])) : [],
		nonce: can ? Object.fromEntries(Object.entries(customize_nonce_actions(m.stylesheet, current_theme_supports(wp, 'widgets'))).map(([k, action]) => [k, wp_create_nonce(wp, action)])) : [],
		l10n: { shiftClickToEdit: 'Shift-click to edit this element.', linkUnpreviewable: 'This link is not live-previewable.', formUnpreviewable: 'This form is not live-previewable.' },
		_dirty: Object.keys(m.request_values),
	};
	// The widgets' settings last: on the front end WP_Customize_Widgets::schedule_customize_register registers them at `wp`.
	const ids = d.settings.map(([id]) => id), js_values = await setting_js_values(wp, m, d);
	let values = '';
	// (…but the posted ones, registered first at widgets_init: WP_Customize_Widgets::register_settings)
	const last = (id: string) => is_widget_setting(id) && !(id in m.post_values);
	for (const id of [...ids.filter(id => !last(id)), ...ids.filter(last)]) values += `v[${json(id)}] = ${json(js_values[id])};\n`;
	// (the callbacks after the settings: at 20 after them, the widgets' data; at 1000, the selective refresh's)
	let later = '';
	for (const [p, cb, out] of preview_dump(wp)?.wp_footer ?? []) {
		if (p < 20 || (p === 20 && cb === 'WP_Customize_Manager::customize_preview_settings')) continue;
		later += cb === 'WP_Customize_Widgets::export_preview_data' ? await widgets_export_preview_data(wp, fill(wp, out)) : fill(wp, out);
	}
	return `<script>
			var _wpCustomizeSettings = ${json(settings)};
			_wpCustomizeSettings.values = {};
			(function( v ) {
				${values}			})( _wpCustomizeSettings.values );
		
//# sourceURL=WP_Customize_Manager%3A%3Acustomize_preview_settings
</script>
${later}`;
}

// @ports wp-includes/customize/class-wp-customize-selective-refresh.php WP_Customize_Selective_Refresh::handle_render_partials_request 7.2
// (template_redirect: each partial rendered in each of its places; the widgets' partials only, the menus' answer no
// instances: Divi's menus are not refreshable; errors: none caught)
export async function customize_render_partials(wp: WP): Promise<Response> {
	const send = (body: unknown, status = 200) => new Response(JSON.stringify(body).replace(/\//g, '\\/').replace(/[\u0080-\uffff]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`), { status, headers: { 'Content-Type': 'application/json; charset=UTF-8' } });
	const posted = wp.customize?.partials;
	if (posted === null || posted === undefined) return send({ success: false, data: 'missing_partials' }, 400);
	let partials: unknown;
	try { partials = JSON.parse(posted); } catch { partials = null; }
	if (!partials || typeof partials !== 'object' || Array.isArray(partials)) return send({ success: false, data: 'malformed_partials' });
	start_render_partials(wp);
	const contents: Record<string, (string | false)[] | null> = {};
	for (const [partial_id, container_contexts] of Object.entries(partials as Record<string, unknown>)) {
		if (!Array.isArray(container_contexts)) return send({ success: false, data: 'malformed_container_contexts' });
		// WP_Customize_Widgets::customize_dynamic_partial_args: widget[<id>] partials; others are unknown here.
		if (!/^widget\[.+\]$/.test(partial_id)) { contents[partial_id] = null; continue; }
		contents[partial_id] = [];
		for (const context of container_contexts.length ? container_contexts : [[]]) contents[partial_id]!.push(await render_widget_partial(wp, partial_id, context));
	}
	// validate_setting_values( unsanitized_post_values() ): every posted setting known here is valid.
	const validities = Object.fromEntries(Object.keys(wp.customize!.post_values).map(id => [id, true]));
	return send({ success: true, data: { contents, errors: [], setting_validities: Object.keys(validities).length ? validities : [], nav_menu_instance_args: [] } });
}
