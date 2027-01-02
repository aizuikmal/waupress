// ← wp-content/themes/Divi/core/components/SupportCenter.php: Divi's Support Center: what it adds to every admin screen
// (assets, body class, its menu item) and its page (admin.php?page=et_support_center_divi), reduced: nothing calls Elegant
// Themes. Its System Status card describes this server as PHP would (SERVER below: WauPress runs no PHP), the cards that
// would ask Elegant Themes show what the reference shows when it cannot reach them, and the ajax the page fires on load
// (Remote Access switched off, as a check) answers from local state.
import type { WP } from '../../../../../wp-settings';
import type { PhpValue } from '../../../../../php';
import type { ThemeAjaxRequest } from '../../../../../wp-admin/admin-ajax';
import { esc_attr, esc_html } from '../../../../../html';
import { add_submenu_page } from '../../../../../wp-admin/includes/plugin';
import { wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style } from '../../../../../wp-includes/class-wp-scripts';
import { current_user_can } from '../../../../../wp-includes/capabilities';
import { esc_url } from '../../../../../wp-includes/formatting';
import { get_option, update_option } from '../../../../../wp-includes/option';
import { wp_create_nonce } from '../../../../../wp-includes/pluggable';
import { add_action, add_filter } from '../../../../../wp-includes/plugin';
import { get_user_by, get_user_meta } from '../../../../../wp-includes/user';
import { admin_url } from '../../../../../wp-settings';
import { brand_theme_on } from '../../../../../brand';
import { et_pb_is_allowed } from '../../includes/builder/core';
import { et_get_option } from '../../epanel/custom_functions';
import { THEME } from '../../theme';
import { apply_dumped_assets } from '../dumped-assets';
import { ET_CORE_URL, ET_CORE_VERSION, et_core_get_et_account, et_core_load_main_fonts, et_core_register_admin_assets, et_core_security_check, et_get_safe_localization, wp_send_json_error, wp_send_json_success } from '../functions';
import EPANEL_DUMP from '../../epanel/epanel.json' with { type: 'json' };

const SUPPORT_CENTER_PAGE = 'divi_page_et_support_center_divi'; // add_submenu_page( 'et_divi_options', …, 'et_support_center_divi' )'s page hook
const parent = 'divi_theme', parent_nicename = 'Divi';
const support_user_account_name = 'elegant_themes_support';
const local_path = (wp: WP) => ET_CORE_URL(wp); // a theme's: get_template_directory_uri() . '/core/'
const et_get_theme_version = () => '4.27.6';
const boolean_label = (v: boolean) => (v ? 'True' : 'False');

// The server the System Status card describes, as PHP's functions would report it for this environment. WauPress runs on
// Cloudflare Workers, with no PHP and no file system of its own.
const SERVER = {
	wp_content_writable: true, // wp_is_writable( WP_CONTENT_DIR ): what WauPress writes there (uploads, et-cache) goes to R2
	et_cache_writable: true,
	mu_plugins_writable: false, // no must-use plugins can be added to a Worker: Safe Mode cannot turn plugins off
	php_version: 8.3, // (float) phpversion(): there is no PHP; the PHP the ports follow (reference/compose.yml's image)
	memory_limit: '128M', // a Worker isolate's memory
	post_max_size: '8M', // what WauPress accepts, as the reference's PHP does (Portability.ts, _wp_handle_upload)
	upload_max_filesize: '2M',
	max_execution_time: '30', // a Worker's CPU time per request, in seconds
	max_input_time: '-1', // reading the request has no time limit
	max_input_vars: '1000', // PHP's default; WauPress's form parsing sets no limit
	display_errors: '0', // errors never print into a page
};

// @ports wp-content/themes/Divi/core/functions.php et_core_is_safe_mode_active 4.27.6 (no product)
export const et_core_is_safe_mode_active = async (wp: WP) => !!wp.user && (await get_user_meta(wp.db, wp.user.ID, '_et_support_center_safe_mode')) === 'on';

// $this->current_user_can(): et_pb_is_allowed, with the builder in.
const sc_can = (wp: WP, capability: string) => et_pb_is_allowed(wp, capability);

// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::get_et_license 4.27.6
async function get_et_license(wp: WP): Promise<Record<string, PhpValue> | false> {
	const license = await get_option(wp, 'et_automatic_updates_options', []);
	const l = license && typeof license === 'object' && !Array.isArray(license) ? license as Record<string, PhpValue> : {};
	if (!l.username || !l.api_key) return false;
	return l;
}

// The ET Support user's roles (WP_User->roles), or null when there is no such user.
async function support_user_roles(wp: WP): Promise<string[] | null> {
	const user = await get_user_by(wp.db, 'login', support_user_account_name);
	if (!user) return null;
	const caps = await get_user_meta(wp.db, user.ID, 'wp_capabilities');
	return caps && typeof caps === 'object' ? Object.keys(caps).filter(r => (caps as Record<string, PhpValue>)[r]) : [];
}

// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::is_support_user 4.27.6 (the current user)
async function is_support_user(wp: WP): Promise<boolean> {
	if (!wp.user || wp.user.user_login !== support_user_account_name) return false;
	const roles = (await support_user_roles(wp)) ?? [];
	return roles.includes('et_support') || roles.includes('administrator');
}

// ---- System Status ----

type Scan = {
	name: string; environment: 'server' | 'performance'; type: 'truthy_falsy' | 'version' | 'size' | 'seconds';
	pass_minus_one: boolean | null; pass_zero: boolean | null; pass_exact?: null; minimum: null; recommended: string | boolean;
	actual: string | number | boolean; help_text: string; learn_more: string; pass_fail?: string; description?: string;
};

// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::get_size_in_bytes 4.27.6
function get_size_in_bytes(size: string | number | boolean): number {
	const s = String(size === true ? '1' : size === false ? '' : size);
	const n = parseInt(s, 10) || 0; // (int) $size
	switch (s.slice(-1).toUpperCase()) {
		case 'T': return n * 1099511627776;
		case 'G': return n * 1073741824;
		case 'M': return n * 1048576;
		case 'K': return n * 1024;
		default: return n;
	}
}
// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::value_is_falsy 4.27.6
const value_is_falsy = (a: unknown) => [false, 'false', 0, '0', 'off'].includes(typeof a === 'string' ? a.toLowerCase() : a as never);
// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::value_is_at_least 4.27.6
function value_is_at_least(a: string | boolean, b: string | number | boolean, type: Scan['type']): boolean {
	switch (type) {
		case 'truthy_falsy': return value_is_falsy(a) === value_is_falsy(b);
		case 'version': return (parseFloat(String(a)) || 0) <= (parseFloat(String(b)) || 0);
		case 'seconds': return (parseInt(String(a), 10) || 0) <= (parseInt(String(b), 10) || 0);
		default: return get_size_in_bytes(a) <= get_size_in_bytes(b);
	}
}

// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::system_diagnostics_generate_report 4.27.6
// (Divi, not the builder plugin; the server values from SERVER)
async function system_diagnostics_settings(wp: WP): Promise<Scan[]> {
	const performance_options_url = `${admin_url(wp)}admin.php?page=et_divi_options#general-2`;
	const builder_options_url = `${admin_url(wp)}admin.php?page=et_divi_options#builder-2`;
	const perms = 'https://wordpress.org/support/article/changing-file-permissions/';
	const ini = (name: string, url: string, type: Scan['type'], pass_minus_one: boolean, pass_zero: boolean, recommended: string, actual: string, help: string): Scan =>
		({ name: `PHP: ${name}`, environment: 'server', type, pass_minus_one, pass_zero, minimum: null, recommended, actual, help_text: help, learn_more: url });
	const perf = (name: string, actual: PhpValue, help: string, url: string): Scan =>
		({ name, environment: 'performance', type: 'truthy_falsy', pass_minus_one: null, pass_zero: null, pass_exact: null, minimum: null, recommended: 'on', actual: actual as string, help_text: help, learn_more: url });
	// The memory limit's text has a broken attribute (target=_blank"), which 7.2's HTML API sanitizer reads as the value
	// _blank" and writes back escaped: given here in that form, so the rest goes through as usual.
	const memory_text = 'By default, memory limits set by your host or by WordPress may be too low. This will lead to applications crashing as PHP reaches the artificial limit. You can adjust your memory limit within your <a href="http://php.net/manual/en/ini.core.php#ini.memory-limit" target="_blank">php.ini file</a>, or by contacting your host for assistance. You may also need to define a memory limited in <a href="https://codex.wordpress.org/Editing_wp-config.php" target="_blank&quot;">wp-config.php</a>.';
	const scans: Scan[] = [
		{ name: 'Writable wp-content Directory', environment: 'server', type: 'truthy_falsy', pass_minus_one: null, pass_zero: null, minimum: null, recommended: true, actual: SERVER.wp_content_writable,
			help_text: 'We recommend that the wp-content directory on your server be writable by WordPress in order to ensure the full functionality of Divi Builder themes and plugins.', learn_more: perms },
		{ name: 'Writable et-cache Directory', environment: 'server', type: 'truthy_falsy', pass_minus_one: null, pass_zero: null, minimum: null, recommended: true, actual: SERVER.et_cache_writable,
			help_text: 'We recommend that the et-cache directory on your server be writable by WordPress in order to ensure the full functionality of Divi Builder themes and plugins.', learn_more: perms },
		{ name: 'PHP: Version', environment: 'server', type: 'version', pass_minus_one: false, pass_zero: false, minimum: null, recommended: '7.4 or higher', actual: SERVER.php_version,
			help_text: 'We recommend using the latest stable version of PHP. This will not only ensure compatibility with Divi, but it will also greatly speed up your website leading to less memory and CPU related issues.', learn_more: 'http://php.net/releases/' },
		{ name: 'WordPress Version', environment: 'server', type: 'version', pass_minus_one: false, pass_zero: false, minimum: null, recommended: '5.3 or higher', actual: (await import('../../../../../wp-admin/admin-header')).WP_VERSION,
			help_text: 'We recommend using the latest stable version of WordPress. This will not only ensure compatibility with Divi, but it will also greatly speed up your website leading to less memory and CPU related issues.', learn_more: 'https://wordpress.org/download/releases/' },
		ini('memory_limit', 'http://php.net/manual/en/ini.core.php#ini.memory-limit', 'size', true, false, '128M', SERVER.memory_limit, et_get_safe_localization(memory_text)),
		ini('post_max_size', 'http://php.net/manual/en/ini.core.php#ini.post-max-size', 'size', false, true, '64M', SERVER.post_max_size,
			et_get_safe_localization('Post Max Size limits how large a page or file can be on your website. If your page is larger than the limit set in PHP, it will fail to load. Post sizes can become quite large when using the Divi Builder, so it is important to increase this limit. It also affects file size upload/download, which can prevent large layouts from being imported into the builder. You can adjust your max post size within your <a href="http://php.net/manual/en/ini.core.php#ini.post-max-size" target="_blank">php.ini file</a>, or by contacting your host for assistance.')),
		ini('max_execution_time', 'http://php.net/manual/en/info.configuration.php#ini.max-execution-time', 'seconds', false, true, '120', SERVER.max_execution_time,
			et_get_safe_localization('Max Execution Time affects how long a page is allowed to load before it times out. If the limit is too low, you may not be able to import large layouts and files into the builder. You can adjust your max execution time within your <a href="http://php.net/manual/en/info.configuration.php#ini.max-execution-time">php.ini file</a>, or by contacting your host for assistance.')),
		ini('upload_max_filesize', 'http://php.net/manual/en/ini.core.php#ini.upload-max-filesize', 'size', false, true, '64M', SERVER.upload_max_filesize,
			et_get_safe_localization('Upload Max File Size determines that maximum file size that you are allowed to upload to your server. If the limit is too low, you may not be able to import large collections of layouts into the Divi Library. You can adjust your max file size within your <a href="http://php.net/manual/en/ini.core.php#ini.upload-max-filesize" target="_blank">php.ini file</a>, or by contacting your host for assistance.')),
		ini('max_input_time', 'http://php.net/manual/en/info.configuration.php#ini.max-input-time', 'seconds', true, true, '60', SERVER.max_input_time,
			et_get_safe_localization('This sets the maximum time in seconds a script is allowed to parse input data. If the limit is too low, the Divi Builder may time out before it is allowed to load. You can adjust your max input time within your <a href="http://php.net/manual/en/info.configuration.php#ini.max-input-time" target="_blank">php.ini file</a>, or by contacting your host for assistance.')),
		ini('max_input_vars', 'http://php.net/manual/en/info.configuration.php#ini.max-input-vars', 'size', false, false, '1000', SERVER.max_input_vars,
			et_get_safe_localization('This setting affects how many input variables may be accepted. If the limit is too low, it may prevent the Divi Builder from loading. You can adjust your max input variables within your <a href="http://php.net/manual/en/info.configuration.php#ini.max-input-vars" target="_blank">php.ini file</a>, or by contacting your host for assistance.')),
		{ ...ini('display_errors', 'http://php.net/manual/en/errorfunc.configuration.php#ini.display-errors', 'truthy_falsy', false, false, '0', SERVER.display_errors,
			et_get_safe_localization('This setting determines whether or not errors should be printed as part of the page output. This is a feature to support your site\'s development and should never be used on production sites. You can edit this setting within your <a href="http://php.net/manual/en/errorfunc.configuration.php#ini.display-errors" target="_blank">php.ini file</a>, or by contacting your host for assistance.')),
		pass_minus_one: null, pass_zero: null, pass_exact: null },
		perf('Dynamic CSS', await et_get_option(wp, 'divi_dynamic_css', 'on'), et_get_safe_localization(`This is a very important performance setting that should be turned on. Dynamic CSS greatly reduces your website's CSS size, speeds up page load times and improves Google PageSpeed scores. You can turn this setting on in the <a href="${performance_options_url}" target="_blank">Theme Options</a>.`), performance_options_url),
		perf('Dynamic Framework', await et_get_option(wp, 'divi_dynamic_module_framework', 'on'), et_get_safe_localization(`This is a very important performance setting that should be turned on. The Dynamic Framework removes bloat from the back-end. This greatly reduces CPU and Memory usage and improves website speed. You can turn this setting on in the <a href="${performance_options_url}" target="_blank">Theme Options</a>.`), performance_options_url),
		perf('Dynamic JavaScript', await et_get_option(wp, 'divi_dynamic_js_libraries', 'on'), et_get_safe_localization(`This is a very important performance setting that should be turned on. Dynamic JavaScript removes unused scripts and improves website speed by loading JavaScript files only when they are needed. You can turn this setting on in the <a href="${performance_options_url}" target="_blank">Theme Options</a>.`), performance_options_url),
		perf('Critical CSS', await et_get_option(wp, 'divi_critical_css', 'on'), et_get_safe_localization(`This is a very important performance setting that should be turned on. Critical CSS greatly improves website loading speeds by deferring "below the fold" styles and removing render blocking requests for critical styles. You can turn this setting on in the <a href="${performance_options_url}" target="_blank">Theme Options</a>.`), performance_options_url),
		perf('Static CSS', await et_get_option(wp, 'et_pb_static_css_file', 'on'), et_get_safe_localization(`This is a very important performance setting that should be turned on, even if you are using a caching plugin. Static CSS caches the builder CSS for each page so that it doesn't need to be processed on every page load. Even if you are using a caching plugin, this setting should still be turned on so that dynamic pages benefit. You can turn this setting on in the <a href="${builder_options_url}" target="_blank">Theme Options</a>.`), builder_options_url),
	];
	return scans.map(scan => {
		// pass_fail: unknown; fail when there is a recommendation; pass when it is met (or -1 / 0 where those pass)
		let pass_fail = 'unknown';
		if (scan.recommended !== null) pass_fail = 'fail';
		if (!scan.pass_exact && value_is_at_least(scan.recommended, scan.actual, scan.type)) pass_fail = 'pass';
		if (scan.pass_minus_one && (parseInt(String(scan.actual), 10) || 0) === -1) pass_fail = 'pass';
		if (scan.pass_zero && (parseInt(String(scan.actual), 10) || 0) === 0) pass_fail = 'pass';
		const rec = esc_html(typeof scan.recommended === 'boolean' ? boolean_label(scan.recommended) : scan.recommended);
		const link = ` <a href="${esc_url(scan.learn_more)}" target="_blank">${esc_html(scan.environment === 'server' ? 'Learn More.' : 'Enable Option.')}</a>`;
		const description = pass_fail === 'pass'
			? `- ${scan.environment === 'performance' ? 'Perfect! We recommend enabling this option.' : `Congratulations! This meets or exceeds our recommendation of ${rec}.`} ${link}`
			: pass_fail === 'fail'
				? `- ${scan.environment === 'performance' ? 'Enable for optimal performance.' : `We recommend ${rec} for the best experience.`} ${link}`
				: `- We are unable to determine your setting. ${link}`;
		return { ...scan, pass_fail, description };
	});
}

// PHP's string of a value: true '1', false ''.
const php_str = (v: string | number | boolean) => (v === true ? '1' : v === false ? '' : String(v));
// date( 'Y-m-d @ H:i:s e' ) in UTC (WordPress sets PHP's default time zone to UTC).
const report_time = () => new Date().toISOString().replace(/^(\d{4}-\d\d-\d\d)T(\d\d:\d\d:\d\d).*$/, '$1 @ $2 UTC');

function report_div(scans: Scan[]): string {
	const rows = scans.map(item => `<div class="et-epanel-box et_system_status_row et_system_status_${esc_attr(item.pass_fail!)}">\n\t\t\t\t<div class="et-box-title setting">\n\t\t\t\t    <h3>${esc_html(item.name)}</h3>\n\t\t\t\t    <div class="et-box-descr"><p>${item.help_text}</p></div>\n\t\t\t\t</div>\n\t\t\t\t<div class="et-box-content results">\n\t\t\t\t    <span class="actual">${esc_html(typeof item.actual === 'boolean' ? boolean_label(item.actual) : String(item.actual))}</span>\n\t\t\t\t    <span class="description">${item.description}</span>\n\t\t\t\t</div>\n\t\t\t\t<span class="et-box-description"></span>\n\t\t\t\t</div>`).join('');
	return `<div class="et-system-status-report">${rows}</div><p class="et-system-status-congratulations">${esc_html('Congratulations, all system checks have passed. Your hosting configuration is compatible with Divi.')}</p>`;
}
function report_plain(scans: Scan[]): string {
	const status: Record<string, string> = { pass: '  ', minimal: '~ ', fail: '! ' };
	const rows = scans.map(item => `${status[item.pass_fail!] ?? '? '}${item.name}\n  ${php_str(item.actual)}\n\n`).join('');
	return `## System Status ##\n:: ${report_time()}\n\n${rows}`;
}

// ---- The page ----

// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::add_support_center_card 4.27.6
function add_support_center_card(attrs: { title: string; content: string; additional_classes?: string[]; dismiss_button?: { card_key: string; tooltip?: string; additional_classes?: string[] } }): string {
	let classes = ['card', ...(attrs.additional_classes ?? [])];
	let dismiss = '';
	if (attrs.dismiss_button) {
		classes = [...classes, 'has-dismiss-button'];
		const b = attrs.dismiss_button;
		const tooltip = b.tooltip !== undefined ? `data-tippy-content="${esc_attr(b.tooltip)}"` : '';
		dismiss = `\n\t<button class="${esc_attr(['et-dismiss-button', ...(b.additional_classes ?? [])].join(' '))}" data-key="${esc_attr(b.card_key)}" data-product="${esc_attr(parent)}" ${tooltip} type="button" ><span class="et-dismiss-button-label">${esc_html('Dismiss')}</span></button>`;
	}
	return `\n<div class="${esc_attr(classes.join(' '))}">\n\t<h2>${esc_html(attrs.title)}</h2>\n\t<div class="main">${attrs.content}</div>${dismiss}\n</div>`;
}

// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::get_documentation_video_player 4.27.6 (Divi's)
function get_documentation_video_player(): string {
	const videos = [['Getting Started With The Divi Builder', 'T-Oe01_J62c'], ['Using Premade Layout Packs', '9eqXcrLcnoc'], ['The Divi Library', 'boNZZ0MYU0E']];
	const list = videos.map(([name, id], i) => `<li ${i === 0 ? ' class="active"' : ''} data-ytid="${esc_attr(id)}"><span class="dashicons dashicons-arrow-right"></span>${name}</li>`).join('');
	return `<div class="et_docs_videos"><div class="wrapper"><div id="et_documentation_player" data-playlist="${esc_attr(videos.map(v => v[1]).join(','))}"></div></div><ul class="et_documentation_videos_list">${list}</ul></div>`;
}

// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::get_documentation_articles_list 4.27.6 (Divi's)
function get_documentation_articles_list(): string {
	const d = 'https://www.elegantthemes.com/documentation/';
	const articles = [['Getting Started With The Divi Builder', `${d}divi/visual-builder/`], ['How To Update The Divi Theme', `${d}divi/update-divi/`],
		['An Overview Of All Divi Modules', `${d}divi/modules/`], ['Using The Divi Library', `${d}divi/divi-library/`],
		['Setting Up The Divi Theme Options', `${d}divi/theme-options/`], ['Getting Started With Layout Packs', `${d}divi/premade-layouts/`],
		['Customizing Your Header And Navigation', `${d}divi/customizer-header/`], ['Divi For Developers', `${d}developers/`]];
	return `<div class="et_docs_articles"><ul class="et_documentation_articles_list">${articles.map(([title, url]) => `<li class="et-support-center-article"><a href="${esc_url(url)}" target="_blank">${title}</a></li>`).join('')}</ul></div>`;
}

// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::print_divi_hosting_card 4.27.6
// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::get_divi_hosting_features 4.27.6
// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::maybe_api_has_hosting_card_disabled 4.27.6
// (with an Elegant Themes username and API key Divi asks Elegant Themes whether the card was turned off; the reference cannot
// reach them, and an error hides the card: so does an account here, without asking)
async function print_divi_hosting_card(wp: WP, scans: Scan[], late_scripts: string[]): Promise<string> {
	if (!scans.some(s => s.pass_fail === 'fail')) return '';
	const account = await et_core_get_et_account(wp);
	if (account.et_username !== '' && account.et_api_key !== '') return '';
	wp_register_script(wp, 'popper', `${local_path(wp)}admin/js/popper.min.js`, ['jquery'], ET_CORE_VERSION);
	wp_register_script(wp, 'tippy', `${local_path(wp)}admin/js/tippy.min.js`, ['jquery', 'popper'], ET_CORE_VERSION);
	late_scripts.push('popper', 'tippy'); // enqueued while the page body prints
	const features: [string, string, string][] = [
		['server', 'Divi-Optimized Servers', "We worked with our parters to make sure that their hosting solutions meet all of Divi's requirements out of the box. No hosting headaches on Divi Hosting."],
		['speed', 'Blazing Fast Speed', 'Divi Hosting is powered by fast networks, modern hosting infrastructures and the latest server software. Plus you will enjoy automatic caching and a free CDN.'],
		['security', 'A Focus On Security', 'All of our hosting partners are dedicated to security. That means up-to-date server software and secure hosting practices.'],
		['backups', 'Automatic Backups', 'Every website needs backups! Each of our hosting partners provide automatic daily backups. If disaster strikes, these hosting companies have your back.'],
		['migrate', 'Easy Site Migration', "Already have a Divi website hosted somewhere else? All of our hosting partners provide migration tools or professional assisted migration. It's easy to switch to Divi Hosting!"],
		['staging', 'Easy Staging Sites', 'Automatic staging sites make it easy to develop new designs for your clients without disrupting visitors. Finish your work and push it live all at once.'],
	];
	// esc_html__() there, esc_html() again here (which leaves the entities alone)
	const html = features.map(([name, title, tooltip]) => `<div class="et_hosting_card--feature" data-tippy-content="${esc_html(esc_html(tooltip))}"><object type="image/svg+xml" className="fitvidsignore" data="${esc_url(`${local_path(wp)}admin/images/svg/${name}.svg`)}" width="32" height="32"></object> <h4>${esc_html(esc_html(title))}</h4></div>`).join('');
	const learn_more = esc_html('Learn About Divi Hosting');
	const content = `<p class="et_card_summary">${esc_html(esc_html('Upgrade your hosting to the most reliable, Divi-compatible hosting. Enjoy perfectly configured hosting environments pre-installed with the tools you need to be successful with Divi.'))}</p>\n\t\t\t<div class="et_card_content et_hosting_card--features">${html}</div>\n\t\t\t<div class="et_card_cta et_hosting_card--cta"><a class="et_hosting_card--link" target="_blank" href="${esc_url('https://www.elegantthemes.com/hosting/')}" title="${esc_attr(learn_more)}">${esc_html(learn_more)}</a></div>`;
	return add_support_center_card({
		title: esc_html('Get Recommended Divi Hosting'), content, additional_classes: ['et_hosting_card'],
		dismiss_button: { card_key: 'et_hosting_card', tooltip: esc_html("Remove This Recommendation On All Of Your Websites And Your Client's Websites Forever"), additional_classes: ['et_hosting_card--dismiss'] },
	});
}

// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::add_support_center 4.27.6
// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::maybe_display_divi_hosting_card 4.27.6
// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::get_wp_debug_log 4.27.6 (no WP_DEBUG_LOG here)
// (nothing else hooks the et_support_center_* actions)
async function add_support_center(wp: WP, late_scripts: string[]): Promise<string> {
	const is_current_user_et_support = await is_support_user(wp);
	const show_hosting = (await sc_can(wp, 'et_support_center_system')) && php_falsy(await get_option(wp, 'et_hosting_card_dismissed', false));
	let cards = '';
	let scans: Scan[] = [];
	if (await sc_can(wp, 'et_support_center_system')) {
		scans = await system_diagnostics_settings(wp);
		const content = `<div class="et-system-status summary">${report_div(scans)}</div><textarea id="et_system_status_plain">${report_plain(scans)}</textarea>`
			+ `<div class="et_card_cta"><a class="full_report_show">Show Full Report</a> <a class="full_report_hide">Hide Full Report</a> <a class="full_report_copy">Copy Full Report</a></div>`;
		cards += add_support_center_card({ title: 'System Status', content, additional_classes: ['et_system_status', 'summary'] });
	}
	if (show_hosting) cards += await print_divi_hosting_card(wp, scans.length ? scans : await system_diagnostics_settings(wp), late_scripts);

	if ((await sc_can(wp, 'et_support_center_remote_access')) && !is_current_user_et_support) {
		let content = '<p>Enabling <strong>Remote Access</strong> will give the Elegant Themes support team limited access to your WordPress Dashboard. If requested, you can also enable full admin privileges. Remote Access should only be turned on if requested by the Elegant Themes support team. Remote Access is automatically disabled after 4 days.</p>';
		let active = 0;
		if (!(await get_et_license(wp))) {
			content += `<div class="et-support-user"><h4>${esc_html('Remote Access')}</h4><p>Remote Access cannot be enabled because you do not have a valid API Key or your Elegant Themes subscription has expired. You can find your API Key by <a href="https://www.elegantthemes.com/members-area/api/" target="_blank">logging in</a> to your Elegant Themes account. It should then be added to your <a href="https://www.elegantthemes.com/documentation/divi/update-divi/" target=_blank">Options Panel</a>.</p></div>`;
		} else {
			const roles = await support_user_roles(wp);
			if (roles) {
				if (roles.includes('et_support')) active = 1;
				if (roles.includes('administrator')) active = 2;
			}
			const options = await get_option(wp, 'et_support_options', false);
			const created = options && typeof options === 'object' ? Number((options as Record<string, PhpValue>).date_created) || 0 : 0;
			const expiry = created ? String(created + 4 * 86400) : ''; // strtotime( date( 'Y-m-d H:i:s ', $created ) . '+4 days' ), in UTC
			const toggle = (state: string) => `<div class="et_pb_yes_no_button_wrapper"><div class="et_pb_yes_no_button ${esc_attr(state)}"><span class="et_pb_value_text et_pb_on_value">${esc_html('Enabled')}</span><span class="et_pb_button_slider"></span><span class="et_pb_value_text et_pb_off_value">${esc_html('Disabled')}</span></div></div>`;
			content += `<div class="et-support-user"><h4>${esc_html('Remote Access')}</h4><div class="et_support_user_toggle">${toggle(active > 0 ? ' et_pb_on_state' : ' et_pb_off_state')}<span class="et-support-user-expiry" data-expiry="${esc_attr(expiry)}">${esc_html('Remote Access will be automatically disabled in: ')}<span class="support-user-time-to-expiry"></span></span><span class="et-remote-access-error"></span></div></div>`;
			content += `<div class="et-support-user-elevated" ${active > 0 ? 'style="display:block;"' : ''}><h4>${esc_html('Activate Full Admin Privileges')}</h4><div class="et_support_user_elevated_toggle">${toggle(active > 1 ? ' et_pb_on_state' : ' et_pb_off_state')}</div></div>`;
		}
		const site_id = await get_option(wp, 'et_support_site_id', false);
		let token_cta = '';
		if (active > 0 && typeof site_id === 'string' && site_id !== '' && site_id !== '0') {
			const settings = await get_option(wp, 'et_support_options', false);
			const token = settings && typeof settings === 'object' ? String((settings as Record<string, PhpValue>).token ?? '') : '';
			token_cta = `<a class="copy_support_token" data-token="${esc_attr(`${token}|${site_id}`)}">${esc_html('Copy Support Token')}</a>`;
		}
		const vip_url = 'https://www.elegantthemes.com/vip/?utm_source=Divi+VIP&utm_medium=Support+Center&utm_campaign=Native';
		const vip = `<div class="et_vip_support"><div class="et_vip_support__left"><a target="_blank" href="${vip_url}"><img src="${esc_url(ET_CORE_URL(wp))}admin/images/blurb-vip.jpg" alt="Divi VIP Support" /></a></div>`
			+ `<div class="et_vip_support__right"><h2>${esc_html('Get More With Divi VIP')}</h2><h2>${esc_html('The Best Support, Even Faster.')}</h2><p>${esc_html('We want to provide exactly the level of support any of our customers need to be successful. With Divi VIP, you get faster support (Under 30 minutes response times around the clock). Keep your clients happy by letting us solve their problems faster.')}</p><a target="_blank" href="${vip_url}">${esc_html('Get Divi VIP Today!')}</a></div></div>`;
		content += `<div class="et_card_cta"><a target="_blank" href="https://www.elegantthemes.com/members-area/help/">${esc_html('Chat With Support')}</a>${token_cta}${vip}</div>`;
		cards += add_support_center_card({ title: 'Elegant Themes Support', content, additional_classes: ['et_remote_access', 'et-epanel-box'] });
	}

	if (await sc_can(wp, 'et_support_center_documentation')) {
		const content = `${get_documentation_video_player()}${get_documentation_articles_list()}<div class="et_card_cta"><a href="https://www.elegantthemes.com/documentation/divi/" class="launch_documentation" target="_blank">${esc_html(`View Full ${parent_nicename} Documentation`)}</a></div>`;
		cards += add_support_center_card({ title: `${parent_nicename} Documentation &amp; Help`, content, additional_classes: ['et_documentation_help', 'et-epanel-box'] });
	}

	if (await sc_can(wp, 'et_support_center_safe_mode')) {
		// The plugins Safe Mode would turn off are listed when must-use plugins can be written; here they cannot (SERVER).
		const error_message = SERVER.mu_plugins_writable ? '' : et_get_safe_localization('<p class="et-safe-mode-error">Plugins cannot be disabled because your <code>wp-content</code> directory has inconsistent file permissions. <a href="https://wordpress.org/support/article/changing-file-permissions/" target="_blank">Click here</a> for more information.</p>');
		if (SERVER.mu_plugins_writable) throw new Error("Divi's Safe Mode plugin list is not ported yet.");
		const state = (await et_core_is_safe_mode_active(wp)) ? ' et_pb_on_state' : ' et_pb_off_state';
		const content = '<p>Enabling <strong>Safe Mode</strong> will temporarily disable features and plugins that may be causing problems with your Elegant Themes product. This includes all Plugins, Child Themes, and Custom Code added to your integration areas. These items are only disabled for your current user session so your visitors will not be disrupted. Enabling Safe Mode makes it easy to figure out what is causing problems on your website by identifying or eliminating third party plugins and code as potential causes.</p>'
			+ `<div id="et_card_safe_mode" class="et-safe-mode" data-et-product="${esc_attr(parent)}"><div class="et_safe_mode_toggle"><div class="et_pb_yes_no_button_wrapper"><div class="et_pb_yes_no_button ${esc_attr(state)}"><span class="et_pb_value_text et_pb_on_value">${esc_html('Enabled')}</span><span class="et_pb_button_slider"></span><span class="et_pb_value_text et_pb_off_value">${esc_html('Disabled')}</span></div></div>${error_message}</div></div>`;
		cards += add_support_center_card({ title: 'Safe Mode', content, additional_classes: ['et_safe_mode', 'et-epanel-box'] });
	}

	if (await sc_can(wp, 'et_support_center_logs')) {
		// get_wp_debug_log(): WP_DEBUG_LOG is not defined here (WordPress makes it false), as on the reference
		const content = '<p>If you have <a href="https://codex.wordpress.org/Debugging_in_WordPress" target=_blank" >WP_DEBUG_LOG</a> enabled, WordPress related errors will be archived in a log file. For your convenience, we have aggregated the contents of this log file so that you and the Elegant Themes support team can view it easily. The file cannot be edited here.</p>'
			+ '<div class="et_system_status_log_preview"><textarea>Divi Support Center :: WordPress debug.log is not configured.</textarea></div>';
		cards += add_support_center_card({ title: 'Logs', content, additional_classes: ['et_system_logs', 'et-epanel-box'] });
	}

	return `\t\t<div id="et_support_center" class="wrap et-divi-admin-page--wrapper" data-et-zone="wp-admin" data-et-page="wp-admin-support-center">\n\t\t\t<h1>${parent_nicename} Help &amp; Support Center</h1>\n\n\t\t\t<div id="epanel">\n\t\t\t\t<div id="epanel-content">\n\n\t\t\t\t\t${cards}\t\t\t\t</div>\n\t\t\t</div>\n\t\t</div>\n\t\t<div id="et-ajax-saving">\n\t\t\t<img src="${esc_url(`${local_path(wp)}admin/images/ajax-loader.gif`)}" alt="loading" id="loading" />\n\t\t</div>\n\t\t`;
}
const php_falsy = (v: PhpValue) => v === false || v === null || v === '' || v === '0' || v === 0;

// @ports wp-admin/admin.php 7.2 (the page hook's callback between admin-header.php and admin-footer.php)
async function support_center_page(wp: WP): Promise<Response> {
	const late_scripts: string[] = [];
	const body = await add_support_center(wp, late_scripts);
	const { admin_page } = await import('../../../../../wp-admin/admin-header');
	return admin_page(wp, {
		title: 'Support Center', hook_suffix: SUPPORT_CENTER_PAGE, screen_id: SUPPORT_CENTER_PAGE, parent_file: 'et_divi_options', submenu_file: 'et_support_center_divi',
		screen: { help_tabs: [], help_sidebar: '', nonce: '' }, body, late_scripts,
	});
}

// @ports wp-content/themes/Divi/core/functions.php et_core_enqueue_js_admin 4.27.6 (ET_BUILDER_URI is defined; the code editor
// from epanel.json, as Theme Options has it)
function et_core_enqueue_js_admin(wp: WP) {
	const jsfolder = `${ET_CORE_URL(wp)}admin/js`;
	et_core_load_main_fonts(wp);
	wp_register_script(wp, 'epanel_colorpicker', `${jsfolder}/colorpicker.js`, [], et_get_theme_version());
	wp_register_script(wp, 'epanel_eye', `${jsfolder}/eye.js`, [], et_get_theme_version());
	wp_register_script(wp, 'epanel_checkbox', `${jsfolder}/checkbox.js`, [], et_get_theme_version());
	wp_enqueue_script(wp, 'wp-color-picker');
	wp_enqueue_style(wp, 'wp-color-picker');
	wp_register_script(wp, 'wp-color-picker-alpha', `${wp.siteurl}/wp-content/themes/Divi/includes/builder/scripts/ext/wp-color-picker-alpha.min.js`, ['jquery', 'wp-color-picker'], et_get_theme_version(), true);
	wp_enqueue_script(wp, 'wp-color-picker-alpha');
	if (!wp.assets.scripts.queue.includes('epanel_functions_init')) {
		wp_register_script(wp, 'epanel_functions_init', `${jsfolder}/functions-init.js`, ['jquery', 'jquery-ui-tabs', 'jquery-form', 'epanel_colorpicker', 'epanel_eye', 'epanel_checkbox', 'wp-color-picker-alpha'], et_get_theme_version());
		wp_enqueue_script(wp, 'epanel_functions_init');
		wp_localize_script(wp, 'epanel_functions_init', 'ePanelishSettings', {
			clearpath: `${wp.siteurl}/wp-content/themes/Divi/epanel/images/empty.png`,
			epanelish_nonce: wp_create_nonce(wp, 'epanelish_nonce'),
			help_label: esc_html('Help'),
			et_core_nonces: { clear_page_resources_nonce: wp_create_nonce(wp, 'clear_page_resources'), et_core_portability_export: wp_create_nonce(wp, 'et_core_portability_export') },
		});
	}
	apply_dumped_assets(wp, EPANEL_DUMP.code_editor); // wp_enqueue_code_editor( array( 'type' => 'text/css' ) ), jshint, htmlhint
}

// ---- Ajax ----

const sc_security = (wp: WP, r: ThemeAjaxRequest) => et_core_security_check(wp, r, 'manage_options', 'support_center', 'nonce');
// sanitize_key()
const sanitize_key = (key: string) => key.toLowerCase().replace(/[^a-z0-9_-]/g, '');
const post_str = (r: ThemeAjaxRequest, k: string) => (typeof r.post[k] === 'string' ? (r.post[k] as string) : '');

// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::support_user_update_via_ajax 4.27.6
// ('deactivate', which the page sends on load while Remote Access is off: with no ET Support user it changes nothing. A
// support user to delete, and 'activate' / 'elevate', which ask Elegant Themes for a token, are not ported yet)
async function support_user_update_via_ajax(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	if (!(await sc_security(wp, r))) return wp_send_json_error(r, { error: 'Configuration Error' });
	if (await is_support_user(wp)) { r.died = { status: 200 }; return ''; }
	const update = post_str(r, 'support_update').trim();
	if (update !== 'deactivate' && update !== '') throw new Error(`Divi's Remote Access (${update}) is not ported yet.`);
	if (update === '') { r.died = { status: 200 }; return '[]'; } // json_encode( array() )
	// support_user_set_role( '' ), support_user_delete_account(), support_user_clear_delete_cron(): no such user, no event
	if (await get_user_by(wp.db, 'login', support_user_account_name)) throw new Error("Deleting Divi's ET Support user is not ported yet.");
	r.died = { status: 200 };
	return JSON.stringify({ message: 'ET Support User role has been deactivated.' }); // echo json_encode( $response ); wp_die()
}

// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::dismiss_support_center_card_via_ajax 4.27.6
// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::is_allowlisted_product 4.27.6
// (with an Elegant Themes account Divi then tells Elegant Themes, et_maybe_update_hosting_card_status: not done here; the
// reference, which cannot reach them, sends the same answer)
async function dismiss_support_center_card_via_ajax(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	if (!(await sc_security(wp, r))) return wp_send_json_error(r, { error: 'Configuration Error' });
	if (await is_support_user(wp)) { r.died = { status: 200 }; return ''; }
	const product = sanitize_key(post_str(r, 'product'));
	if (!['divi_builder_plugin', 'divi_theme', 'extra_theme', 'monarch_plugin', 'bloom_plugin', 'divi_dash_plugin'].includes(product)) { r.died = { status: 403 }; return 'Bad or malformed ET product name.'; }
	const card_key = sanitize_key(post_str(r, 'card_key'));
	if (card_key !== 'et_hosting_card') { r.died = { status: 403 }; return 'Card does not exists.'; }
	await update_option(wp, `${card_key}_dismissed`, true);
	const account = await et_core_get_et_account(wp);
	if (account.et_username === '' || account.et_api_key === '') return ''; // return: admin-ajax.php then answers 0
	return wp_send_json_success(r, { message: `Card (${card_key}) has been dismissed successfully.` });
}

// ---- Hooks ----

// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::init 4.27.6 (et_add_divi_support_center,
// on init: after the builder has loaded)
export function et_add_divi_support_center() {
	// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::admin_enqueue_scripts_styles 4.27.6
	add_action('admin_enqueue_scripts', 'ET_Core_SupportCenter::admin_enqueue_scripts_styles', (wp: WP, hook: string) => {
		et_core_register_admin_assets(wp);
		wp_enqueue_style(wp, 'et-core-admin');
		wp_enqueue_script(wp, 'et-core-admin');
		if (hook.indexOf('_et_support_center') > 0) { // strpos( $hook, '_et_support_center' )
			wp_register_style(wp, 'et-core', `${local_path(wp)}admin/css/core.css`, [], ET_CORE_VERSION);
			wp_enqueue_style(wp, 'et-core');
			wp_register_style(wp, 'et-wp-admin', `${local_path(wp)}admin/css/wp-admin.css`, [], ET_CORE_VERSION);
			wp_enqueue_style(wp, 'et-wp-admin');
			wp_register_style(wp, 'et-support-center', `${local_path(wp)}admin/css/support-center.css`, [], ET_CORE_VERSION);
			wp_enqueue_style(wp, 'et-support-center');
			et_core_enqueue_js_admin(wp);
		}
	}, 10, THEME);

	// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::enqueue_scripts_styles 4.27.6
	add_action('admin_enqueue_scripts', 'ET_Core_SupportCenter::enqueue_scripts_styles', (wp: WP) => {
		if (!wp.user) return;
		wp_register_script(wp, 'et-support-center', `${local_path(wp)}admin/js/support-center.js`, ['jquery', 'underscore'], ET_CORE_VERSION, true);
		wp_enqueue_script(wp, 'et-support-center');
		wp_localize_script(wp, 'et-support-center', 'etSupportCenter', {
			ajaxLoaderImg: esc_url(`${local_path(wp)}admin/images/ajax-loader.gif`), ajaxURL: admin_url(wp, 'admin-ajax.php'), siteURL: wp.siteurl,
			supportCenterURL: admin_url(wp, 'admin.php?page=et_support_center#et_card_safe_mode'), nonce: wp_create_nonce(wp, 'support_center'),
		});
	}, 10, THEME);

	// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::add_admin_body_class_name 4.27.6
	add_filter('admin_body_class', 'ET_Core_SupportCenter::add_admin_body_class_name', async (wp: WP, admin_classes: string) => {
		const classes = [...admin_classes.split(' '), 'et-admin-page'];
		if (await et_core_is_safe_mode_active(wp)) classes.push('et-safe-mode-active');
		return classes.join(' ');
	}, 10, THEME);

	// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::add_admin_menu_item 4.27.6 (divi_theme)
	// With the theme's branding on (src/brand.ts) the page is left out: it sells the vendor's hosting and support.
	add_action('admin_menu', 'ET_Core_SupportCenter::add_admin_menu_item', async (wp: WP) => {
		if (brand_theme_on(wp) || !(await sc_can(wp, 'et_support_center'))) return;
		const capability = (await current_user_can(wp, 'manage_options')) ? 'manage_options' : 'edit_theme_options';
		if (!(await et_pb_is_allowed(wp, 'support_center'))) return;
		await add_submenu_page(wp, 'et_divi_options', 'Support Center', 'Support Center', capability, 'et_support_center_divi', support_center_page);
	}, 10, THEME);

	add_action('wp_ajax_et_support_user_update', 'ET_Core_SupportCenter::support_user_update_via_ajax', support_user_update_via_ajax, 10, THEME);
	add_action('wp_ajax_et_dismiss_support_center_card', 'ET_Core_SupportCenter::dismiss_support_center_card_via_ajax', dismiss_support_center_card_via_ajax, 10, THEME);
}
