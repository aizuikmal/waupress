// ← wp-includes/class-wp-customize-manager.php (setup_theme, customize_preview_init, customize_preview_settings) and the
// preview parts of class-wp-customize-nav-menus.php and class-wp-customize-selective-refresh.php: the site as the
// Customizer's preview frame shows it, with the settings being edited in place of the saved ones. What the preview adds
// to a page for each theme (its scripts, the wp_head and wp_footer callbacks' output) is in customize.json (preview).
import { html as h } from '../html';
import type { PhpValue } from '../php';
import { home_url, type WP } from '../wp-settings';
import { current_user_can } from './capabilities';
import { customize_dump, customize_manager, customize_nonce_actions, setting_value, wp_is_uuid } from './class-wp-customize-manager';
import { wp_enqueue_script, wp_enqueue_style, wp_register, type Entry } from './class-wp-scripts';
import { sanitize_option } from './formatting';
import { remove_query_arg, wp_die } from './functions';
import { wp_create_nonce, wp_verify_nonce } from './pluggable';
import { current_theme_supports } from './theme';
import { wp_is_block_theme } from '../wp-content/themes';

type Preview = {
	queue: Record<'scripts' | 'styles', string[]>; scripts: Record<string, Entry>; styles: Record<string, Entry>;
	wp_head: [priority: number, callback: string, output: string][]; wp_footer: [priority: number, callback: string, output: string][];
};
const preview_dump = (wp: WP) => (customize_dump(wp) as unknown as { preview?: Preview } | undefined)?.preview;
const fill = (wp: WP, s: string) => s.replaceAll('{{siteurl}}', wp.siteurl);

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
	wp.customize = { ...m, channel };
	// @ports wp-includes/class-wp-customize-setting.php WP_Customize_Setting::preview 7.2 (an option: pre_option_{id} returns the value being edited)
	// @ports wp-includes/class-wp-customize-setting.php WP_Customize_Setting::sanitize 7.2 (…sanitized as update_option() would save it)
	for (const [id, js] of customize_dump(wp)!.settings) {
		if (js.type !== 'option' || !(id in m.post_values) || m.post_values[id] === null) continue;
		const saved = wp.options.get(id) ?? '';
		wp.options.set(id, sanitize_option(id, String(m.post_values[id]), () => saved, () => {}));
	}
	return null;
}

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::customize_preview_init 7.2 (nocache_headers, X-Robots)
// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::filter_iframe_security_headers 7.2
export const customize_preview_headers: Record<string, string> = {
	'X-Robots': 'noindex, nofollow, noarchive', 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': "frame-ancestors 'self'",
};

// customize_preview_init runs at wp_loaded: its script and style are queued before the page's own.
export function customize_preview_enqueue(wp: WP) {
	const d = preview_dump(wp);
	for (const kind of ['scripts', 'styles'] as const) for (const [handle, entry] of Object.entries(d?.[kind] ?? {})) wp_register(wp, kind, handle, entry);
	wp_enqueue_script(wp, 'customize-preview');
	wp_enqueue_style(wp, 'customize-preview');
}
// What the widgets and the preview's components queue in wp_enqueue_scripts, after the page's own.
// `core_only`: leave out the theme's own handles (a classic theme queues those itself).
export function customize_preview_enqueue_scripts(wp: WP, core_only = false) {
	const d = preview_dump(wp);
	const mine = (kind: 'scripts' | 'styles', h: string) => core_only && !!d?.[kind]?.[h];
	wp_enqueue_script(wp, ...Object.values(d?.queue.scripts ?? []).filter(h => !mine('scripts', h)));
	wp_enqueue_style(wp, ...Object.values(d?.queue.styles ?? []).filter(s => !wp.assets.styles.queue.includes(s) && !mine('styles', s)));
}

// The wp_head callbacks the preview adds (the loading style, the frameless-preview redirect), at priority 10.
export const customize_preview_head = (wp: WP) => (preview_dump(wp)?.wp_head ?? []).map(([, , out]) => fill(wp, out)).join('');
// The wp_footer callbacks before the footer scripts (the playlist templates, the menus' preview data).
export const customize_preview_footer_early = (wp: WP) =>
	(preview_dump(wp)?.wp_footer ?? []).filter(([p]) => p < 20).map(([, , out]) => fill(wp, out)).join('');

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::customize_preview_settings 7.2 (wp_footer, 20)
// …then the selective refresh's data (wp_footer, 1000).
export async function customize_preview_footer_late(wp: WP): Promise<string> {
	const m = wp.customize!, d = customize_dump(wp)!;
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
	const json = (v: unknown) => JSON.stringify(v).replace(/[<>\u007f-￿]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`).replace(/\\u003c/g, '\\u003C').replace(/\\u003e/g, '\\u003E');
	let values = '';
	for (const [id, js] of d.settings) values += `v[${json(id)}] = ${json(await setting_value(wp, m, id, js) as PhpValue)};\n`;
	// WP_Customize_Widgets::export_preview_data: what this page rendered (an empty list is [], else id => true).
	const rendered = wp.globals.customize_rendered;
	const tally = (ids: string[] | undefined) => (ids?.length ? JSON.stringify(Object.fromEntries(ids.map(id => [id, true]))) : '[]');
	// (the callbacks after the settings: at 20 after them, the widgets' data; at 1000, the selective refresh's)
	const later = (preview_dump(wp)?.wp_footer ?? []).filter(([p, cb]) => p > 20 || (p === 20 && cb !== 'WP_Customize_Manager::customize_preview_settings')).map(([, , out]) => fill(wp, out))
		.map(out => out.replace('"renderedSidebars":[],"renderedWidgets":[]', `"renderedSidebars":${tally(rendered?.sidebars)},"renderedWidgets":${tally(rendered?.widgets)}`)).join('');
	return `<script>
			var _wpCustomizeSettings = ${json(settings)};
			_wpCustomizeSettings.values = {};
			(function( v ) {
				${values}			})( _wpCustomizeSettings.values );
		
//# sourceURL=WP_Customize_Manager%3A%3Acustomize_preview_settings
</script>
${later}`;
}
