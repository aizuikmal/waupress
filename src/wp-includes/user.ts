// ← wp-includes/user.php and class-wp-user.php
import { esc_html } from '../html';
import { maybe_serialize, maybe_unserialize, serialize, type PhpValue } from '../php';
import type { WP } from '../wp-settings';
import { wp_fast_hash, wp_verify_fast_hash } from './functions';
import { is_email, sanitize_title, sanitize_user } from './formatting';
import { get_option } from './option';
import { wp_generate_password, wp_hash_password, wp_mail, wp_new_user_notification, wp_password_change_notification, wp_set_password } from './pluggable';

export type WP_User = {
	ID: number;
	user_login: string;
	user_pass: string;
	user_email: string;
	user_nicename: string;
	display_name: string;
	user_activation_key: string;
};

// @ports wp-includes/pluggable.php get_user_by 7.2
export async function get_user_by(db: D1Database, field: 'id' | 'login' | 'email', value: string | number): Promise<WP_User | null> {
	const col = { id: 'ID', login: 'user_login', email: 'user_email' }[field];
	return db.prepare(`SELECT ID, user_login, user_pass, user_email, user_nicename, display_name, user_activation_key FROM wp_users WHERE ${col} = ?`)
		.bind(value).first<WP_User>();
}

// @ports wp-includes/meta.php get_metadata 7.2 (user meta, single value)
export async function get_user_meta(db: D1Database, user_id: number, key: string): Promise<PhpValue> {
	const row = await db.prepare('SELECT meta_value FROM wp_usermeta WHERE user_id = ? AND meta_key = ? ORDER BY umeta_id LIMIT 1')
		.bind(user_id, key).first<{ meta_value: string }>();
	return row ? maybe_unserialize(row.meta_value) : '';
}

// @ports wp-includes/meta.php update_metadata 7.2 (user meta)
export async function update_user_meta(db: D1Database, user_id: number, key: string, value: PhpValue): Promise<void> {
	const v = maybe_serialize(value);
	const res = await db.prepare('UPDATE wp_usermeta SET meta_value = ? WHERE user_id = ? AND meta_key = ?').bind(v, user_id, key).run();
	if (!res.meta.changes) {
		await db.prepare('INSERT INTO wp_usermeta (user_id, meta_key, meta_value) VALUES (?, ?, ?)').bind(user_id, key, v).run();
	}
}

// A WP_Error entry. data 'message' = shown as a blue notice instead of a red error (login_header).
export type LoginError = { code: string; message: string; data?: 'message' };

// The checks of wp_authenticate_username_password / wp_authenticate_email_password and
// wp_authenticate's empty-field errors. Returns the user or the errors WP would show.
// @ports wp-includes/user.php wp_authenticate_username_password 7.2
// @ports wp-includes/user.php wp_authenticate_email_password 7.2
export async function wp_authenticate(
	db: D1Database, login: string, password: string, lostPasswordUrl: string,
	check: (pw: string, hash: string) => Promise<boolean>,
): Promise<WP_User | LoginError[]> {
	login = login.trim();
	const errors: LoginError[] = [];
	if (!login) errors.push({ code: 'empty_username', message: '<strong>Error:</strong> The username field is empty.' });
	if (!password) errors.push({ code: 'empty_password', message: '<strong>Error:</strong> The password field is empty.' });
	if (errors.length) return errors;

	const byEmail = login.includes('@');
	const user = byEmail
		? (await get_user_by(db, 'email', login)) ?? (await get_user_by(db, 'login', login))
		: await get_user_by(db, 'login', login);
	const who = esc_html(login);
	if (!user) {
		return [byEmail
			? { code: 'invalid_email', message: '<strong>Error:</strong> Unknown email address. Check again or try your username.' }
			: { code: 'invalid_username', message: `<strong>Error:</strong> The username <strong>${who}</strong> is not registered on this site. If you are unsure of your username, try your email address instead.` }];
	}
	if (!(await check(password, user.user_pass))) {
		const what = byEmail && user.user_email === login ? 'email address' : 'username';
		return [{ code: 'incorrect_password', message: `<strong>Error:</strong> The password you entered for the ${what} <strong>${who}</strong> is incorrect. <a href="${lostPasswordUrl}">Lost your password?</a>` }];
	}
	return user;
}

const time = () => Math.floor(Date.now() / 1000);
const DAY_IN_SECONDS = 86400;
const NO_ACCOUNT = '<strong>Error:</strong> There is no account with that username or email address.';

// @ports wp-includes/user.php username_exists 7.2
export const username_exists = async (db: D1Database, login: string) => (await get_user_by(db, 'login', login))?.ID ?? false;
// @ports wp-includes/user.php email_exists 7.2
export const email_exists = async (db: D1Database, email: string) => (await get_user_by(db, 'email', email))?.ID ?? false;

// The role a user has, from the wp_capabilities usermeta ('' when none).
export async function get_user_role(db: D1Database, user_id: number): Promise<string> {
	const caps = await get_user_meta(db, user_id, 'wp_capabilities');
	return caps && typeof caps === 'object' ? Object.keys(caps).find(r => (caps as Record<string, PhpValue>)[r]) ?? '' : '';
}

// @ports wp-includes/user.php get_password_reset_key 7.2
export async function get_password_reset_key(wp: WP, user: WP_User): Promise<string> {
	const key = wp_generate_password(20, false);
	const hashed = `${time()}:${wp_fast_hash(key)}`;
	await wp.db.prepare('UPDATE wp_users SET user_activation_key = ? WHERE ID = ?').bind(hashed, user.ID).run();
	user.user_activation_key = hashed;
	return key;
}

// @ports wp-includes/user.php check_password_reset_key 7.2
// The user, or 'invalid_key' / 'expired_key'.
export async function check_password_reset_key(wp: WP, key: string, login: string): Promise<WP_User | 'invalid_key' | 'expired_key'> {
	key = key.replace(/[^a-z0-9]/gi, '');
	if (!key || !login) return 'invalid_key';
	const user = await get_user_by(wp.db, 'login', login);
	if (!user) return 'invalid_key';
	let pass_key = user.user_activation_key, expiration_time = 0;
	if (pass_key.includes(':')) {
		const i = pass_key.indexOf(':');
		expiration_time = Number(pass_key.slice(0, i)) + DAY_IN_SECONDS;
		pass_key = pass_key.slice(i + 1);
	}
	if (!pass_key) return 'invalid_key';
	const hash_is_correct = await wp_verify_fast_hash(key, pass_key);
	if (hash_is_correct && expiration_time && time() < expiration_time) return user;
	if (hash_is_correct && expiration_time) return 'expired_key';
	if (user.user_activation_key === key || (hash_is_correct && !expiration_time)) return 'expired_key';
	return 'invalid_key';
}

// @ports wp-includes/user.php retrieve_password 7.2
// Sends the reset link. Returns the errors to show, or [] when the email went out.
export async function retrieve_password(wp: WP, user_login: string): Promise<LoginError[]> {
	user_login = user_login.trim();
	let user: WP_User | null = null;
	if (!user_login) return [{ code: 'empty_username', message: '<strong>Error:</strong> Please enter a username or email address.' }];
	if (user_login.indexOf('@') > 0) {
		user = (await get_user_by(wp.db, 'email', user_login)) ?? (await get_user_by(wp.db, 'login', user_login));
		if (!user) return [{ code: 'invalid_email', message: NO_ACCOUNT }];
	} else {
		user = await get_user_by(wp.db, 'login', user_login);
	}
	if (!user) return [{ code: 'invalidcombo', message: NO_ACCOUNT }];

	const key = await get_password_reset_key(wp, user);
	const site_name = wp.options.get('blogname') ?? '';
	let message = 'Someone has requested a password reset for the following account:\r\n\r\n'
		+ `Site Name: ${site_name}\r\n\r\n`
		+ `Username: ${user.user_login}\r\n\r\n`
		+ 'If this was a mistake, ignore this email and nothing will happen.\r\n\r\n'
		+ 'To reset your password, visit the following address:\r\n\r\n'
		+ `${wp.siteurl}/wp-login.php?login=${encodeURIComponent(user.user_login)}&key=${key}&action=rp&wp_lang=en_US\r\n\r\n`;
	const ip = wp.req.headers.get('cf-connecting-ip') ?? wp.req.headers.get('x-real-ip') ?? '127.0.0.1';
	if (!wp.user) message += `This password reset request originated from the IP address ${ip}.\r\n`;
	if (!(await wp_mail(wp, user.user_email, `[${site_name}] Password Reset`, message))) {
		return [{ code: 'retrieve_password_email_failure', message: '<strong>Error:</strong> The email could not be sent. Your site may not be correctly configured to send emails. <a href="https://wordpress.org/documentation/article/reset-your-password/">Get support for resetting your password</a>.' }];
	}
	return [];
}

// @ports wp-includes/user.php reset_password 7.2
export async function reset_password(wp: WP, user: WP_User, new_pass: string) {
	await wp_set_password(wp, new_pass, user.ID);
	await update_user_meta(wp.db, user.ID, 'default_password_nag', false);
	await wp_password_change_notification(wp, user); // default 'after_password_reset' action
}

const ROLE_LEVEL: Record<string, number> = { administrator: 10, editor: 7, author: 2, contributor: 1, subscriber: 0 };

// The usermeta wp_insert_user writes for a new user, plus the role (also used by tools/install.ts).
export const new_user_meta = (user_login: string, role: string): Record<string, string> => ({
	nickname: user_login, first_name: '', last_name: '', description: '', rich_editing: 'true',
	syntax_highlighting: 'true', infinite_scrolling: 'true', comment_shortcuts: 'false', admin_color: 'modern',
	use_ssl: '0', show_admin_bar_front: 'true', locale: '',
	wp_capabilities: serialize({ [role]: true }), wp_user_level: String(ROLE_LEVEL[role] ?? 0),
});

// @ports wp-includes/user.php wp_insert_user 7.2 (a new user: the fields and usermeta WordPress writes)
export async function wp_create_user(wp: WP, user_login: string, user_pass: string, user_email: string): Promise<number> {
	let nicename = sanitize_title(user_login.slice(0, 50)), n = 2;
	const base = nicename;
	while (await wp.db.prepare('SELECT ID FROM wp_users WHERE user_nicename = ?').bind(nicename).first()) nicename = `${base}-${n++}`;
	const registered = new Date().toISOString().slice(0, 19).replace('T', ' ');
	const res = await wp.db.prepare('INSERT INTO wp_users (user_login, user_pass, user_nicename, user_email, user_registered, display_name) VALUES (?, ?, ?, ?, ?, ?)')
		.bind(user_login, await wp_hash_password(user_pass), nicename, user_email.trim(), registered, user_login).run();
	const id = res.meta.last_row_id;
	const role = String(await get_option(wp, 'default_role', 'subscriber'));
	await wp.db.batch(Object.entries(new_user_meta(user_login, role)).map(([k, v]) =>
		wp.db.prepare('INSERT INTO wp_usermeta (user_id, meta_key, meta_value) VALUES (?, ?, ?)').bind(id, k, v)));
	return id;
}

// @ports wp-includes/user.php register_new_user 7.2
// The new user's ID, or the errors to show.
export async function register_new_user(wp: WP, user_login: string, user_email: string): Promise<number | LoginError[]> {
	const errors: LoginError[] = [];
	const sanitized_user_login = sanitize_user(user_login);
	if (sanitized_user_login === '') {
		errors.push({ code: 'empty_username', message: '<strong>Error:</strong> Please enter a username.' });
	} else if (sanitize_user(user_login, true) !== user_login) { // validate_username
		errors.push({ code: 'invalid_username', message: '<strong>Error:</strong> This username is invalid because it uses illegal characters. Please enter a valid username.' });
	} else if (await username_exists(wp.db, sanitized_user_login)) {
		errors.push({ code: 'username_exists', message: '<strong>Error:</strong> This username is already registered. Please choose another one.' });
	}
	if (user_email === '') {
		errors.push({ code: 'empty_email', message: '<strong>Error:</strong> Please type your email address.' });
	} else if (!is_email(user_email)) {
		errors.push({ code: 'invalid_email', message: '<strong>Error:</strong> The email address is not correct.' });
	} else if (await email_exists(wp.db, user_email)) {
		errors.push({ code: 'email_exists', message: `<strong>Error:</strong> This email address is already registered. <a href="${wp.siteurl}/wp-login.php">Log in</a> with this address or choose another one.` });
	}
	if (errors.length) return errors;

	const user_id = await wp_create_user(wp, sanitized_user_login, wp_generate_password(12, false), user_email);
	await update_user_meta(wp.db, user_id, 'default_password_nag', true);
	await wp_new_user_notification(wp, (await get_user_by(wp.db, 'id', user_id))!); // default 'register_new_user' action
	return user_id;
}
