// ← wp-includes/user.php and class-wp-user.php
import { esc_html } from '../html';
import { maybe_serialize, maybe_unserialize, type PhpValue } from '../php';

export type WP_User = {
	ID: number;
	user_login: string;
	user_pass: string;
	user_email: string;
	user_nicename: string;
	display_name: string;
};

// @ports wp-includes/pluggable.php get_user_by 7.2
export async function get_user_by(db: D1Database, field: 'id' | 'login' | 'email', value: string | number): Promise<WP_User | null> {
	const col = { id: 'ID', login: 'user_login', email: 'user_email' }[field];
	return db.prepare(`SELECT ID, user_login, user_pass, user_email, user_nicename, display_name FROM wp_users WHERE ${col} = ?`)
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

export type LoginError = { code: string; message: string };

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
