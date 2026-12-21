// The Settings screens' shared parts: settings_fields, settings_errors (template.php), options-head.php, and the
// page frame every options-*.php screen prints in.
import { esc_url } from '../../wp-includes/formatting';
import { delete_transient, get_transient, set_transient } from '../../wp-includes/option';
import { wp_create_nonce } from '../../wp-includes/pluggable';
import type { PhpValue } from '../../php';
import type { WP } from '../../wp-settings';
import { admin_page, type AdminPage } from '../admin-header';
import { OPTIONS_HELP } from './options-help';

export type SettingsError = { setting: string; code: string; message: string; type: string };

// @ports wp-admin/includes/template.php add_settings_error 7.2 (collected per request)
const errors = new WeakMap<WP, SettingsError[]>();
export function add_settings_error(wp: WP, setting: string, code: string, message: string, type = 'error') {
	errors.set(wp, [...(errors.get(wp) ?? []), { setting, code, message, type }]);
}
export const get_settings_errors_now = (wp: WP) => errors.get(wp) ?? [];
// options.php hands the errors to the screen it returns to (the settings_errors transient, 30 seconds).
export const save_settings_errors = (wp: WP, list: SettingsError[]) => set_transient(wp, 'settings_errors', list as unknown as PhpValue, 30);

// @ports wp-admin/includes/template.php settings_errors 7.2
// @ports wp-admin/includes/template.php get_settings_errors 7.2
export async function settings_errors(wp: WP): Promise<string> {
	let list = get_settings_errors_now(wp);
	if (wp.url.searchParams.get('settings-updated')) {
		const saved = await get_transient(wp, 'settings_errors');
		if (saved) {
			list = [...list, ...(Object.values(saved as object) as SettingsError[])];
			await delete_transient(wp, 'settings_errors');
		}
	}
	return list.map(e => {
		const type = e.type.trim() === 'updated' ? 'success' : e.type.trim();
		return `<div class="notice notice-${type} is-dismissible settings-error" id="setting-error-${e.code}"><p><strong>${e.message}</strong></p></div>`;
	}).join('');
}

// @ports wp-admin/includes/plugin.php settings_fields 7.2
export const settings_fields = (wp: WP, group: string) =>
	`<input type='hidden' name='option_page' value='${group}' /><input type="hidden" name="action" value="update" /><input type="hidden" id="_wpnonce" name="_wpnonce" value="${wp_create_nonce(wp, `${group}-options`)}" /><input type="hidden" name="_wp_http_referer" value="${esc_url(wp.url.pathname + wp.url.search)}" />`;

// An options-*.php screen: its help, the Settings menu, and options-head.php's notices before the page.
export async function options_page(wp: WP, page: { key: string; title: string; hook_suffix: string; body: string; scripts?: string[]; head?: string } & Partial<AdminPage>): Promise<Response> {
	const help = OPTIONS_HELP[page.key] ?? { tabs: [], sidebar: '' }; // options.php has no help
	const fill = (s: string) => s.replaceAll('{{siteurl}}', wp.siteurl);
	// @ports wp-admin/options-head.php 7.2
	const notices = await settings_errors(wp);
	return admin_page(wp, {
		...page,
		screen_id: page.hook_suffix.replace(/\.php$/, ''), parent_file: 'options-general.php', submenu_file: page.hook_suffix,
		scripts: page.scripts ?? [], styles: [],
		screen: { help_tabs: help.tabs.map(t => ({ ...t, content: fill(t.content) })), help_sidebar: fill(help.sidebar), nonce: '' },
		body: notices + page.body,
	});
}
