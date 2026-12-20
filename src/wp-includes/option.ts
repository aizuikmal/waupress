// ← wp-includes/option.php
import { maybe_serialize, maybe_unserialize, type PhpValue } from '../php';
import type { WP } from '../wp-settings';

// @ports wp-includes/option.php wp_load_alloptions 7.2
export async function wp_load_alloptions(db: D1Database): Promise<Map<string, string>> {
	const { results } = await db.prepare(
		`SELECT option_name, option_value FROM wp_options WHERE autoload IN ('yes','on','auto-on','auto')`,
	).all<{ option_name: string; option_value: string }>();
	return new Map(results.map(r => [r.option_name, r.option_value]));
}

// @ports wp-includes/option.php get_option 7.2
export async function get_option(wp: WP, name: string, fallback: PhpValue = false): Promise<PhpValue> {
	if (!wp.options.has(name)) {
		const row = await wp.db.prepare('SELECT option_value FROM wp_options WHERE option_name = ?').bind(name).first<{ option_value: string }>();
		if (!row) return fallback;
		wp.options.set(name, row.option_value);
	}
	return maybe_unserialize(wp.options.get(name)!);
}

// @ports wp-includes/option.php update_option 7.2
export async function update_option(wp: WP, name: string, value: PhpValue): Promise<void> {
	const v = maybe_serialize(value);
	await wp.db.prepare(
		'INSERT INTO wp_options (option_name, option_value) VALUES (?, ?) ON CONFLICT(option_name) DO UPDATE SET option_value = excluded.option_value',
	).bind(name, v).run();
	wp.options.set(name, v);
}

// @ports wp-includes/option.php get_all_user_settings 7.2
// Admin UI settings (menu folded, editor mode, …): the wp-settings-<uid> cookie written by utils.js,
// else the wp_user-settings usermeta. Format "mfold=f&editor=tinymce".
export async function get_all_user_settings(wp: WP): Promise<Record<string, string>> {
	if (!wp.user) return {};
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
