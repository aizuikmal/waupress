// ← wp-includes/option.php
import type { Database } from '../drivers/types';
import { maybe_serialize, maybe_unserialize, type PhpValue } from '../php';
import type { WP } from '../wp-settings';

// @ports wp-includes/option.php wp_load_alloptions 7.2
export async function wp_load_alloptions(db: Database): Promise<Map<string, string>> {
	const { results } = await db.prepare(
		`SELECT option_name, option_value FROM wp_options WHERE autoload IN ('yes','on','auto-on','auto')`,
	).all<{ option_name: string; option_value: string }>();
	return new Map(results.map(r => [r.option_name, r.option_value]));
}

// @ports wp-includes/option.php get_option 7.2 (the option_{name} / default_option_{name} filters: a Customizer preview's
// value, WP.previewed_options)
export async function get_option(wp: WP, name: string, fallback: PhpValue = false): Promise<PhpValue> {
	const previewed = wp.previewed_options?.get(name);
	if (previewed !== undefined) return maybe_unserialize(previewed);
	if (!wp.options.has(name)) {
		const row = await wp.db.prepare('SELECT option_value FROM wp_options WHERE option_name = ?').bind(name).first<{ option_value: string }>();
		if (!row) return fallback;
		wp.options.set(name, row.option_value);
	}
	return maybe_unserialize(wp.options.get(name)!);
}

// @ports wp-includes/option.php wp_determine_option_autoload_value 7.2
// @ports wp-includes/option.php wp_filter_default_autoload_value_via_option_size 7.2 (the wp_default_autoload_value filter
// default-filters.php adds: a value over 150000 bytes is not autoloaded; no wp_max_autoloaded_option_size filters)
export function wp_determine_option_autoload_value(serialized_value: string, autoload: boolean | 'on' | 'yes' | 'off' | 'no' | null): string {
	if (typeof autoload === 'boolean') return autoload ? 'on' : 'off';
	if (autoload === 'on' || autoload === 'yes') return 'on';
	if (autoload === 'off' || autoload === 'no') return 'off';
	return new TextEncoder().encode(serialized_value).length > 150000 ? 'auto-off' : 'auto';
}

// @ports wp-includes/option.php update_option 7.2 (a write each time; no pre_update_option or update_option hooks)
// @ports wp-includes/option.php add_option 7.2 (an option not there yet: added with its autoload value, 'auto' by default)
export async function update_option(wp: WP, name: string, value: PhpValue, autoload: boolean | 'on' | 'yes' | 'off' | 'no' | null = null): Promise<void> {
	const v = maybe_serialize(value);
	const raw_autoload = (await wp.db.prepare('SELECT autoload FROM wp_options WHERE option_name = ?').bind(name).first<{ autoload: string }>())?.autoload ?? null;
	if (raw_autoload === null) {
		await wp.db.prepare('INSERT INTO wp_options (option_name, option_value, autoload) VALUES (?, ?, ?)').bind(name, v, wp_determine_option_autoload_value(v, autoload)).run();
	} else {
		// An autoload value given is set; one set automatically is worked out again.
		const next = autoload !== null ? wp_determine_option_autoload_value(v, autoload)
			: ['auto-on', 'auto-off', 'auto'].includes(raw_autoload) ? wp_determine_option_autoload_value(v, null) : raw_autoload;
		await wp.db.prepare('UPDATE wp_options SET option_value = ?, autoload = ? WHERE option_name = ?').bind(v, next, name).run();
	}
	wp.options.set(name, v);
}

// @ports wp-includes/option.php delete_option 7.2
export async function delete_option(wp: WP, name: string): Promise<void> {
	await wp.db.prepare('DELETE FROM wp_options WHERE option_name = ?').bind(name).run();
	wp.options.delete(name);
}

// @ports wp-includes/option.php delete_transient 7.2
export async function delete_transient(wp: WP, name: string): Promise<void> {
	await delete_option(wp, `_transient_${name}`);
	await delete_option(wp, `_transient_timeout_${name}`);
}

// @ports wp-includes/option.php get_all_user_settings 7.2
// Admin UI settings (menu folded, editor mode, …): the wp-settings-<uid> cookie written by utils.js,
// else the wp_user-settings usermeta. Format "mfold=f&editor=tinymce".
export async function get_all_user_settings(wp: WP): Promise<Record<string, string>> {
	if (!wp.user) return {};
	if (wp.user_settings !== undefined) return Object.fromEntries(new URLSearchParams(wp.user_settings));
	const cookie = (wp.req.headers.get('cookie') ?? '').split(';').map(c => c.trim()).find(c => c.startsWith(`wp-settings-${wp.user!.ID}=`));
	let raw = cookie ? decodeURIComponent(cookie.slice(cookie.indexOf('=') + 1)).replace(/[^A-Za-z0-9=&_-]/g, '') : '';
	if (!raw) {
		const row = await wp.db.prepare("SELECT meta_value FROM wp_usermeta WHERE user_id = ? AND meta_key = 'wp_user-settings'").bind(wp.user.ID).first<{ meta_value: string }>();
		raw = row?.meta_value ?? '';
	}
	return Object.fromEntries(new URLSearchParams(raw));
}

// @ports wp-includes/option.php get_user_setting 7.2
export const get_user_setting = async (wp: WP, name: string, fallback = '') => (await get_all_user_settings(wp))[name] ?? fallback;

// @ports wp-includes/option.php get_transient 7.2 (stored as options, like WordPress without an object cache)
export async function get_transient(wp: WP, name: string): Promise<PhpValue | false> {
	const timeout = await get_option(wp, `_transient_timeout_${name}`, false);
	if (timeout !== false && Number(timeout) < Date.now() / 1000) return false;
	return get_option(wp, `_transient_${name}`, false);
}

// @ports wp-includes/option.php set_transient 7.2
export async function set_transient(wp: WP, name: string, value: PhpValue, expiration = 0) {
	if (expiration) await update_option(wp, `_transient_timeout_${name}`, Math.floor(Date.now() / 1000) + expiration);
	await update_option(wp, `_transient_${name}`, value);
}

// @ports wp-includes/option.php wp_user_settings 7.2
// On each admin page: keep the wp-settings-<uid> cookie (written by utils.js) and the usermeta in step.
export async function wp_user_settings(wp: WP) {
	if (!wp.user) return;
	const uid = wp.user.ID;
	const meta = async (key: string) => (await wp.db.prepare('SELECT meta_value FROM wp_usermeta WHERE user_id = ? AND meta_key = ?').bind(uid, key).first<{ meta_value: string }>())?.meta_value ?? '';
	const set = async (key: string, value: string) => {
		const res = await wp.db.prepare('UPDATE wp_usermeta SET meta_value = ? WHERE user_id = ? AND meta_key = ?').bind(value, uid, key).run();
		if (!res.meta.changes) await wp.db.prepare('INSERT INTO wp_usermeta (user_id, meta_key, meta_value) VALUES (?, ?, ?)').bind(uid, key, value).run();
	};
	const settings = await meta('wp_user-settings');
	wp.user_settings = settings;
	const cookies = Object.fromEntries((wp.req.headers.get('cookie') ?? '').split(';').map(c => c.trim().split('=')).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
	const now = Math.floor(Date.now() / 1000);
	if (cookies[`wp-settings-${uid}`] !== undefined) {
		const cookie = cookies[`wp-settings-${uid}`].replace(/[^A-Za-z0-9=&_]/g, '');
		if (cookie === settings) return;
		const current = Number((cookies[`wp-settings-time-${uid}`] ?? '').replace(/[^0-9]/g, '')) || 0;
		if (current > (Number(await meta('wp_user-settings-time')) || 0)) {
			await set('wp_user-settings', cookie);
			await set('wp_user-settings-time', String(now - 5));
			wp.user_settings = cookie;
			return;
		}
	}
	const expires = new Date((now + 365 * 86400) * 1000).toUTCString();
	wp.cookies.push(`wp-settings-${uid}=${encodeURIComponent(settings)}; Expires=${expires}; Path=/`);
	wp.cookies.push(`wp-settings-time-${uid}=${now}; Expires=${expires}; Path=/`);
}

// @ports wp-includes/option.php set_user_setting 7.2 (with wp_set_all_user_settings: saved to usermeta at once)
export async function set_user_setting(wp: WP, name: string, value: string) {
	if (!wp.user) return;
	const all = { ...(await get_all_user_settings(wp)), [name]: value };
	const settings = new URLSearchParams(all).toString();
	for (const [key, v] of [['wp_user-settings', settings], ['wp_user-settings-time', String(Math.floor(Date.now() / 1000))]]) {
		const res = await wp.db.prepare('UPDATE wp_usermeta SET meta_value = ? WHERE user_id = ? AND meta_key = ?').bind(v, wp.user.ID, key).run();
		if (!res.meta.changes) await wp.db.prepare('INSERT INTO wp_usermeta (user_id, meta_key, meta_value) VALUES (?, ?, ?)').bind(wp.user.ID, key, v).run();
	}
	wp.user_settings = settings;
}
