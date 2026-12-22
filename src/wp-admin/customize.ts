// ← wp-admin/customize.php: the Customizer, as a block theme has it. The page's fixed markup and JS templates and what
// WordPress registers for the theme are in customize.json (npm run upstream customize); the settings' values, the
// controls that show them, the changeset and the nonces are made here (WP_Customize_Manager::customize_pane_settings).
import { esc_attr, esc_html, html as h } from '../html';
import { apply_filters } from '../wp-includes/plugin';
import { wp_resource_hints } from './admin-header';
import { current_user_can } from '../wp-includes/capabilities';
import {
	customize_dump, customize_manager, customize_nonce_actions, latest_auto_draft, setting_js_values, type CustomizeDump, type Customizer,
} from '../wp-includes/class-wp-customize-manager';
import {
	print_admin_styles, print_footer_scripts, print_head_scripts, print_late_styles, print_queue, wp_add_inline_script, wp_enqueue_script, wp_enqueue_style, wp_override_extra, wp_register, type Entry,
} from '../wp-includes/class-wp-scripts';
import { esc_url, wp_html_excerpt } from '../wp-includes/formatting';
import { current_time_mysql, wp_die, wp_get_referer } from '../wp-includes/functions';
import { wp_site_icon } from '../wp-includes/general-template';
import { wp_enqueue_media, wp_is_client_side_media_processing_enabled, wp_is_document_isolation_policy_supported, wp_print_media_templates } from '../wp-includes/media';
import { PREFERENCES_KEY } from '../wp-includes/rest-api/endpoints/class-wp-rest-users-controller';
import { wp_create_nonce } from '../wp-includes/pluggable';
import { wp_dropdown_pages } from '../wp-includes/post-template';
import { wp_check_post_lock, wp_set_post_lock } from '../wp-includes/post';
import { get_user_meta } from '../wp-includes/user';
import { customize_convert_widget_settings, registered_widget_numbers } from '../wp-includes/widgets';
import { customize_register_nav_menus } from '../wp-includes/class-wp-customize-nav-menus';
import { customize_register_widgets, customize_widgets_data, customize_widgets_footer } from '../wp-includes/class-wp-customize-widgets';
import { wp_get_nav_menus } from '../wp-includes/nav-menu';
import { current_theme_supports, wp_get_theme } from '../wp-includes/theme';
import type { PhpValue } from '../php';
import { admin_url, home_url, type WP } from '../wp-settings';

// wp_json_encode( …, JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ): non-ASCII as \uXXXX, < and > hex.
const json = (v: unknown) => JSON.stringify(v).replace(/[<>\u007f-￿]/g, c => `\\u${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`)
	.replace(/\\u([0-9A-F]{4})/g, (m, hex: string) => (/[<>]/.test(String.fromCharCode(parseInt(hex, 16))) ? m : m.toLowerCase()));
const fill_text = (wp: WP, t: string) => t.replaceAll('{{siteurl}}', wp.siteurl).replace(/\{\{nonce:([^}]+)\}\}/g, (_m, a: string) => wp_create_nonce(wp, a));
const fill = (wp: WP, v: unknown) => JSON.parse(JSON.stringify(v).replaceAll('{{siteurl}}', wp.siteurl).replace(/\{\{nonce:([^}]+)\}\}/g, (_m, a: string) => wp_create_nonce(wp, a)));

// @ports wp-includes/vars.php wp_is_mobile 7.2
export const wp_is_mobile = (wp: WP) => /Mobile|Android|Silk\/|Kindle|BlackBerry|Opera Mini|Opera Mobi/.test(wp.req.headers.get('user-agent') ?? '');

// @ports wp-includes/class-wp-customize-control.php WP_Customize_Control::render_content 7.2 (text, radio and dropdown-pages; the
// markup around the value as WordPress printed it)
async function control_content(wp: WP, c: Record<string, any>, value: PhpValue): Promise<string> {
	const content = String(c.content);
	if (c.type === 'text') return content.replace('{{value}}', esc_attr(String(value ?? '')));
	if (c.type === 'radio') return content.replace(/\{\{checked:([^}]*)\}\}/g, (_m, choice: string) => (String(value) === choice ? " checked='checked'" : ''));
	// Divi's controls (ET_Divi_*_Option::render_content): range and icon picker inputs, selects, font styles (a value like
	// "bold|italic"), WordPress's checkbox.
	if (['range', 'icon_picker', 'select', 'font_style', 'checkbox'].includes(c.type)) {
		const v = value === false || value === null || value === undefined ? '' : value === true ? '1' : String(value); // as PHP prints it
		const styles = v.split('|');
		return content
			.replaceAll('{{value}}', esc_attr(v))
			.replace(/\{\{selected:([^}]*)\}\}/g, (_m, choice: string) => (v === choice ? " selected='selected'" : ''))
			.replace(/\{\{checked:([^}]*)\}\}/g, (_m, choice: string) => (styles.includes(choice) ? " checked='checked'" : ''))
			.replaceAll('{{checked_truthy}}', v === '1' ? " checked='checked'" : '') // checked( $value ): the same as true
			.replace(/\{\{style_class:([^}]*)\}\}/g, (_m, choice: string) => (styles.includes(choice) ? ' et_font_style_checked' : ''));
	}
	// @ports wp-includes/customize/class-wp-customize-nav-menu-location-control.php WP_Customize_Nav_Menu_Location_Control::render_content 7.2
	if (c.type === 'nav_menu_location') {
		const choices: [string, string][] = [['0', '&mdash; Select &mdash;'], ...(await wp_get_nav_menus(wp)).map(m => [String(m.term_id), wp_html_excerpt(m.name, 40, '&hellip;')] as [string, string])];
		const options = choices.map(([v, label]) => `<option value="${esc_attr(v)}"${String(value ?? '') === v ? " selected='selected'" : ''}>${esc_html(label)}</option>`).join('');
		const set = !!Number(value);
		return content.replace(/(<select data-customize-setting-link="[^"]*">\n\t\t\t\t)[^]*?(\t\t\t<\/select>)/, (_m, a: string, b: string) => a + options + b)
			.replace(/(class="button-link create-menu)( hidden)?"/, `$1${set ? ' hidden' : ''}"`).replace(/(class="button-link edit-menu)( hidden)?"/, `$1${set ? '' : ' hidden'}"`);
	}
	if (c.type === 'dropdown-pages') {
		const id = String(c.settings.default), name = `_customize-dropdown-pages-${id}`;
		let dropdown = await wp_dropdown_pages(wp, { name, sort_column: 'post_title', show_option_none: '&mdash; Select &mdash;', option_none_value: '0', selected: Number(value) });
		if (!dropdown) dropdown = `<select id="${esc_attr(name)}" name="${esc_attr(name)}"><option value="0">${esc_html('&mdash; Select &mdash;')}</option></select>`;
		// "Hackily add in the data link parameter."
		dropdown = dropdown.replace('<select', `<select data-customize-setting-link="${esc_attr(id)}" id="${esc_attr(`_customize-input-${id}`)}" `);
		return content.replace('{{dropdown}}', dropdown);
	}
	return content;
}

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::get_return_url 7.2
function get_return_url(wp: WP, return_url: string, preview_url: string): string {
	const referer = wp_get_referer(wp);
	if (return_url) return return_url;
	if (referer && !['customize.php', 'wp-login.php'].includes(new URL(referer).pathname.split('/').pop() ?? '')) return referer;
	return preview_url || home_url(wp, '/');
}
// esc_url_raw() of a request URL, kept only when it is this site's (set_preview_url: wp_validate_redirect).
function same_site(wp: WP, url: string | null): string {
	if (!url) return '';
	try { const u = new URL(url, wp.siteurl); return u.origin === new URL(wp.siteurl).origin ? u.href : ''; } catch { return ''; }
}

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::customize_pane_settings 7.2
async function customize_pane_settings(wp: WP, d: CustomizeDump, m: Customizer, preview_url: string, return_url: string, autofocus: Record<string, string>): Promise<string> {
	const now = current_time_mysql(Number(wp.options.get('gmt_offset') ?? 0));
	const auto_draft = m.changeset || m.autosaved ? null : await latest_auto_draft(wp);
	const lock = m.changeset ? await wp_check_post_lock(wp, m.changeset.ID) : false;
	let lock_user = null;
	if (lock) {
		const u = await wp.db.prepare('SELECT display_name FROM wp_users WHERE ID = ?').bind(lock).first<{ display_name: string }>();
		lock_user = { id: lock, name: u?.display_name ?? '', avatar: `https://secure.gravatar.com/avatar/?s=128&d=mm&r=g` };
	}
	const can_publish = await current_user_can(wp, 'customize');
	const nonces = Object.fromEntries(Object.entries(customize_nonce_actions(m.stylesheet, current_theme_supports(wp, 'widgets'))).map(([k, action]) => [k, wp_create_nonce(wp, action)]));
	const initial = m.changeset && m.changeset.post_date > now ? m.changeset.post_date : now;
	const settings = {
		changeset: {
			uuid: m.uuid, branching: false, autosaved: m.autosaved, hasAutosaveRevision: false, latestAutoDraftUuid: auto_draft?.post_name ?? null,
			status: m.changeset?.post_status ?? '', currentUserCanPublish: can_publish, publishDate: initial,
			statusChoices: [...(can_publish ? [{ status: 'publish', label: 'Publish' }] : []), { status: 'draft', label: 'Save Draft' }, ...(can_publish ? [{ status: 'future', label: 'Schedule' }] : [])],
			lockUser: lock_user,
		},
		initialServerDate: now, dateFormat: wp.options.get('date_format'), timeFormat: wp.options.get('time_format'),
		initialServerTimestamp: Date.now(), initialClientTimestamp: -1,
		timeouts: { windowRefresh: 250, changesetAutoSave: 60000, keepAliveCheck: 2500, reflowPaneContents: 100, previewFrameSensitivity: 2000 },
		theme: { stylesheet: m.stylesheet, active: true, _canInstall: await current_user_can(wp, 'install_themes') },
		url: {
			preview: preview_url, return: return_url, parent: admin_url(wp, ''), activated: home_url(wp, '/'), ajax: '/wp-admin/admin-ajax.php',
			allowed: [home_url(wp, '/')], isCrossDomain: false, home: home_url(wp, '/'), login: `${wp.siteurl}/wp-login.php?interim-login=1&customize-login=1`,
		},
		browser: { mobile: wp_is_mobile(wp), ios: wp_is_mobile(wp) && /iPad|iPod|iPhone/.test(wp.req.headers.get('user-agent') ?? '') },
		panels: fill(wp, d.panels), sections: fill(wp, d.sections), nonce: nonces,
		autofocus: Object.keys(autofocus).length ? autofocus : [], documentTitleTmpl: 'Customize: %s',
		previewableDevices: { desktop: { label: 'Desktop', default: true }, tablet: { label: 'Tablet' }, mobile: { label: 'Mobile' } },
		l10n: { confirmDeleteTheme: 'Are you sure you want to delete this theme?', themeSearchResults: '%d themes found', announceThemeCount: 'Displaying %d themes', announceThemeDetails: 'Theme details: %s' },
	};
	let s = '(function ( s ){\n';
	const values = await setting_js_values(wp, m, d);
	for (const [id, js] of d.settings) {
		s += `s[${json(id)}] = ${json({ value: values[id], transport: js.transport, dirty: id in m.post_values, type: js.type })};\n`;
	}
	s += '})( _wpCustomizeSettings.settings );\n(function ( c ){\n';
	for (const [id, c] of d.controls) {
		const control = fill(wp, c);
		control.content = await control_content(wp, control, values[String(control.settings?.default)]);
		s += `c[${json(id)}] = ${json(control)};\n`;
	}
	s += '})( _wpCustomizeSettings.controls );\n';
	return `<script>
			var _wpCustomizeSettings = ${json(settings)};
			_wpCustomizeSettings.initialClientTimestamp = _.now();
			_wpCustomizeSettings.controls = {};
			_wpCustomizeSettings.settings = {};
			${s}		
//# sourceURL=WP_Customize_Manager%3A%3Acustomize_pane_settings
</script>
`;
}

// @ports wp-admin/customize.php 7.2
export async function customize_php(wp: WP): Promise<Response> {
	if (!(await current_user_can(wp, 'customize'))) {
		return wp_die(h`<h1>You need a higher level of permission.</h1><p>Sorry, you are not allowed to customize this site.</p>`, '', 403);
	}
	const dumped = customize_dump(wp);
	if (!dumped) return wp_die(h`The active theme cannot be customized here yet.`);
	const q = wp.url.searchParams;
	const m = await customize_manager(wp, q.get('changeset_uuid'));
	const d = await customize_register_widgets(wp, await customize_register_nav_menus(wp, dumped, Object.keys(m.post_values)), m.post_values);
	if (m.changeset && ['publish', 'trash'].includes(m.changeset.post_status)) {
		return wp_die(h`<h1>An error occurred while saving your changeset.</h1><p>Please try again or start a new changeset. This changeset cannot be further modified.</p><p><a href="${esc_url(wp.url.pathname)}">Customize New Changes</a></p>`, '', 403);
	}
	// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::set_changeset_lock 7.2
	if (m.changeset && !(await wp_check_post_lock(wp, m.changeset.ID))) await wp_set_post_lock(wp, m.changeset.ID);
	const preview_url = same_site(wp, q.get('url')) || home_url(wp, '/');
	const return_url = get_return_url(wp, same_site(wp, q.get('return')), same_site(wp, q.get('url')));
	const autofocus: Record<string, string> = {};
	for (const [k, v] of q) { const f = /^autofocus\[(\w+)\]$/.exec(k); if (f) autofocus[f[1]] = v; }

	// The registered widgets' numbers as this request registered them, then the write the pane's first load makes.
	const widgets = current_theme_supports(wp, 'widgets');
	const widget_numbers = widgets ? await registered_widget_numbers(wp) : new Map<string, number>();
	if (widgets) await customize_convert_widget_settings(wp);
	const numbered = (text: string) => {
		for (const [id, n] of widget_numbers) {
			text = text.replace(new RegExp(`("id":"${id}","params":\\[\\{"number":)-?\\d+`, 'g'), `$1${n}`)
				.replace(new RegExp(`(id="widget-tpl-${id}"[^]*?name="widget_number" class="widget_number" value=")-?\\d+`), `$1${n}`);
		}
		return text;
	};

	// What customize_register and the controls change in the registered scripts and styles; then the queue.
	for (const kind of ['scripts', 'styles'] as const) {
		for (const [handle, entry] of Object.entries(d.registered[kind])) wp_register(wp, kind, handle, entry as Entry);
		for (const [handle, fields] of Object.entries(fill(wp, d.extra[kind] ?? {}) as Record<string, Record<string, unknown>>)) {
			if (kind === 'scripts' && ['wp-plupload', 'media-views', 'mce-view'].includes(handle)) continue; // wp_enqueue_media() and the script loader print these
			wp_override_extra(wp, kind, handle, handle === 'customize-widgets' && typeof fields.data === 'string' ? { ...fields, data: await customize_widgets_data(wp, numbered(fields.data), widget_numbers) } : fields);
		}
	}
	// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::add_customize_screen_to_heartbeat_settings 7.2
	wp_override_extra(wp, 'scripts', 'heartbeat', { data: `var heartbeatSettings = ${JSON.stringify({ nonce: wp_create_nonce(wp, 'heartbeat-nonce'), screenId: 'customize' })};` });
	wp_enqueue_script(wp, ...d.queue.scripts);
	wp_enqueue_style(wp, ...d.queue.styles.filter(s => s !== 'admin-bar'));
	await wp_enqueue_media(wp, {}); // the media controls (Site Icon): queued above in WordPress's order, its data here
	// What every admin request adds (the widgets panel's block editor prints them): the editor preferences, and
	// @ports wp-includes/media.php wp_set_client_side_media_processing_flag 7.2
	wp.persisted_preferences = await get_user_meta(wp.db, wp.user!.ID, PREFERENCES_KEY);
	if (wp_is_client_side_media_processing_enabled(wp)) {
		wp_add_inline_script(wp, 'wp-block-editor', 'window.__clientSideMediaProcessing = true;', 'before');
		if (wp_is_document_isolation_policy_supported(wp)) wp_add_inline_script(wp, 'wp-block-editor', 'window.__documentIsolationPolicy = true;', 'before');
	}

	const admin_color = String((await get_user_meta(wp.db, wp.user!.ID, 'admin_color')) || 'modern');
	let body_class = 'wp-core-ui wp-customizer js';
	if (wp_is_mobile(wp)) body_class += ' mobile';
	if (wp_is_mobile(wp) && /iPad|iPod|iPhone/.test(wp.req.headers.get('user-agent') ?? '')) body_class += ' ios';
	body_class += ` locale-en-us admin-color-${admin_color.replace(/[^a-z0-9_-]/gi, '') || 'modern'} wp-embed-responsive`;
	const additional = await apply_filters(wp, 'admin_body_class', '');
	if (typeof additional === 'string' && additional !== '') body_class += ` ${additional}`;
	// The queue prints where WordPress printed it: with widgets support, first in admin_print_styles/_scripts (fired by
	// WP_Customize_Widgets), so the later markers print nothing more.
	// A marker with a list prints the queue as it was then (`<!--WAU:STYLES:a,b-->`).
	let head = '';
	for (const part of fill_text(wp, d.head).split(/(<!--WAU:[A-Z_]+(?::[^>]*)?-->)/)) {
		const [, name, list] = /^<!--WAU:([A-Z_]+)(?::([^>]*))?-->$/.exec(part) ?? [];
		if (name === 'STYLES') head += list === undefined ? print_admin_styles(wp) : print_queue(wp, 'styles', 0, list.split(',').filter(Boolean));
		else if (name === 'HEAD_SCRIPTS') head += list === undefined ? print_head_scripts(wp) : print_queue(wp, 'scripts', 0, list.split(',').filter(Boolean));
		else if (name === 'SITE_ICON') head += await wp_site_icon(wp, true);
		else if (name === 'RESOURCE_HINTS') head += wp_resource_hints(wp);
		else head += part;
	}
	const blogname = esc_html(wp.options.get('blogname') ?? '');
	const theme = wp_get_theme(wp);
	const page = `<!DOCTYPE html>
<html class=""
	lang="en-US">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
	<title>Customize: Loading&hellip;</title>

<script>
var ajaxurl = "/wp-admin/admin-ajax.php",
	pagenow = 'customize';
</script>

${head}</head>
<body class="${esc_attr(body_class)}">
<div class="wp-full-overlay expanded">
	<form id="customize-controls" class="wrap wp-full-overlay-sidebar">
		<div id="customize-header-actions" class="wp-full-overlay-header">
														<div id="customize-save-button-wrapper" class="customize-save-button-wrapper" >
					<input type="submit" name="save" id="save" class="button button-primary button-compact save" value="Publish"  />					<button id="publish-settings" class="publish-settings button-primary button-compact button dashicons dashicons-admin-generic" aria-label="Publish Settings" aria-expanded="false" disabled></button>
				</div>
						<span class="spinner"></span>
			<button type="button" class="customize-controls-preview-toggle">
				<span class="controls">Customize</span>
				<span class="preview">Preview</span>
			</button>
			<a class="customize-controls-close" href="${esc_url(return_url)}">
				<span class="screen-reader-text">
					Close the Customizer and go back to the previous page				</span>
			</a>
		</div>

		<div id="customize-sidebar-outer-content">
			<div id="customize-outer-theme-controls">
				<ul class="customize-outer-pane-parent"></ul>
			</div>
		</div>

		<div id="widgets-right" class="wp-clearfix"><!-- For Widget Customizer, many widgets try to look for instances under div#widgets-right, so we have to add that ID to a container div in the Customizer for compat -->
			<div id="customize-notifications-area" class="customize-control-notifications-container">
				<ul></ul>
			</div>
			<div class="wp-full-overlay-sidebar-content" tabindex="-1">
				<div id="customize-info" class="accordion-section customize-info" data-block-theme="${theme?.block_theme ? 1 : 0}">
					<div class="accordion-section-title">
						<h2 class="preview-notice">
						You are customizing <strong class="panel-title site-title">${blogname}</strong>						</h2>
						<button type="button" class="customize-help-toggle dashicons dashicons-editor-help" aria-expanded="false"><span class="screen-reader-text">
							Help						</span></button>
					</div>
					<div class="customize-panel-description">
						<p>
							The Customizer allows you to preview changes to your site before publishing them. You can navigate to different pages on your site within the preview. Edit shortcuts are shown for some editable elements. The Customizer is intended for use with non-block themes.						</p>
						<p>
							<a href="https://wordpress.org/documentation/article/customizer/">Documentation on Customizer</a>						</p>
					</div>
				</div>

				<div id="customize-theme-controls">
					<ul class="customize-pane-parent"></ul>
				</div>
			</div>
		</div>

		<div id="customize-footer-actions" class="wp-full-overlay-footer">
			<button type="button" class="collapse-sidebar button" aria-expanded="true" aria-label="Hide Controls">
				<span class="collapse-sidebar-arrow" aria-hidden="true"></span>
				<span class="collapse-sidebar-label">Hide Controls</span>
			</button>
									<div class="devices-wrapper" role="group" aria-label="Responsive Views">
				<div class="devices">
																	<button type="button" class="preview-desktop active" aria-pressed="true" data-device="desktop">
							<span class="devices__preview-label">Desktop</span>
						</button>
																	<button type="button" class="preview-tablet" aria-pressed="false" data-device="tablet">
							<span class="devices__preview-label">Tablet</span>
						</button>
																	<button type="button" class="preview-mobile" aria-pressed="false" data-device="mobile">
							<span class="devices__preview-label">Mobile</span>
						</button>
									</div>
			</div>
					</div>
	</form>
	<div id="customize-preview" class="wp-full-overlay-main"></div>
	${(await customize_widgets_footer(wp, numbered(fill_text(wp, d.footer)))).replace(/<!--WAU:FOOTER_SCRIPTS(?::([^>]*))?-->/g, (_m, list?: string) => print_late_styles(wp) + (list === undefined ? print_footer_scripts(wp) : print_queue(wp, 'scripts', 1, list.split(',').filter(Boolean)))).replace('<!--WAU:MEDIA_TEMPLATES-->', () => wp_print_media_templates(wp))}${await customize_pane_settings(wp, d, m, preview_url, return_url, autofocus)}</div>
</body>
</html>
`;
	return new Response(page, { headers: { 'Content-Type': 'text/html; charset=UTF-8', 'Cache-Control': 'no-cache, must-revalidate, max-age=0, no-store, private' } });
}
