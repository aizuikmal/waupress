// ← wp-includes/user.php and class-wp-user.php
import type { Database } from '../drivers/types';
import { esc_html } from '../html';
import { maybe_serialize, maybe_unserialize, serialize, type PhpValue } from '../php';
import { client_ip, type WP } from '../wp-settings';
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
export async function get_user_by(db: Database, field: 'id' | 'login' | 'email', value: string | number): Promise<WP_User | null> {
	const col = { id: 'ID', login: 'user_login', email: 'user_email' }[field];
	return db.prepare(`SELECT ID, user_login, user_pass, user_email, user_nicename, display_name, user_activation_key FROM wp_users WHERE ${col} = ?`)
		.bind(value).first<WP_User>();
}

// @ports wp-includes/meta.php get_metadata 7.2 (user meta, single value)
export async function get_user_meta(db: Database, user_id: number, key: string): Promise<PhpValue> {
	const row = await db.prepare('SELECT meta_value FROM wp_usermeta WHERE user_id = ? AND meta_key = ? ORDER BY umeta_id LIMIT 1')
		.bind(user_id, key).first<{ meta_value: string }>();
	return row ? maybe_unserialize(row.meta_value) : '';
}

// @ports wp-includes/meta.php update_metadata 7.2 (user meta)
export async function update_user_meta(db: Database, user_id: number, key: string, value: PhpValue): Promise<void> {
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
	db: Database, login: string, password: string, lostPasswordUrl: string,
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
export const username_exists = async (db: Database, login: string) => (await get_user_by(db, 'login', login))?.ID ?? false;
// @ports wp-includes/user.php email_exists 7.2
export const email_exists = async (db: Database, email: string) => (await get_user_by(db, 'email', email))?.ID ?? false;

// The role a user has, from the wp_capabilities usermeta ('' when none).
export async function get_user_role(db: Database, user_id: number): Promise<string> {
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
	const ip = client_ip(wp);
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

// ---------------------------------------------------------------------------------------------
// Users screens: queries, roles, deleting.

export type UserRow = WP_User & { user_url: string; user_registered: string; first_name: string; last_name: string; roles: string[] };
type Roles = Record<string, { name: string; capabilities: Record<string, boolean> }>;

// The roles as registered (wp_user_roles), in their order: administrator, editor, author, contributor, subscriber.
export const wp_roles = async (wp: WP) => (await get_option(wp, 'wp_user_roles', {})) as Roles;

const roles_of = (caps: string) => {
	const v = maybe_unserialize(caps ?? '');
	return v && typeof v === 'object' ? Object.entries(v as Record<string, PhpValue>).filter(([, on]) => on).map(([r]) => r) : [];
};

type UserQuery = { role?: string; include?: number[]; exclude?: number[]; search?: string; orderby?: string; order?: string; number?: number; offset?: number };

// @ports wp-includes/class-wp-user-query.php WP_User_Query::prepare_query 7.2 (role, include/exclude, search with * wildcards, login/email/display_name order)
export async function get_users(wp: WP, q: UserQuery = {}): Promise<{ users: UserRow[]; total: number }> {
	const where: string[] = ['1 = 1'], args: (string | number)[] = [];
	if (q.include) { where.push(`u.ID IN (${q.include.map(() => '?').join(',') || '0'})`); args.push(...q.include); }
	if (q.exclude?.length) { where.push(`u.ID NOT IN (${q.exclude.map(() => '?').join(',')})`); args.push(...q.exclude); }
	if (q.role) { where.push(`u.ID IN (SELECT user_id FROM wp_usermeta WHERE meta_key = 'wp_capabilities' AND meta_value LIKE ?)`); args.push(`%"${q.role}"%`); }
	if (q.search) {
		// get_search_sql: leading/trailing * are wildcards; the columns depend on what the term looks like.
		const s = q.search;
		const lead = s.startsWith('*'), trail = s.endsWith('*');
		const term = s.replace(/^\*|\*$/g, '');
		const like = `${lead ? '%' : ''}${term.replace(/[\\%_]/g, '\\$&')}${trail || !lead ? '%' : ''}`;
		const cols = term.includes('@') ? ['user_email'] : /^\d+$/.test(term) ? ['user_login', 'ID']
			: /^https?:/.test(term) ? ['user_url'] : ['user_login', 'user_url', 'user_email', 'user_nicename', 'display_name'];
		where.push(`(${cols.map(c => (c === 'ID' ? 'u.ID = ?' : `u.${c} LIKE ? ESCAPE '\\'`)).join(' OR ')})`);
		args.push(...cols.map(c => (c === 'ID' ? Number(term) : like)));
	}
	const column: Record<string, string> = { login: 'u.user_login', user_login: 'u.user_login', email: 'u.user_email', user_email: 'u.user_email', name: 'u.display_name', display_name: 'u.display_name', ID: 'u.ID', id: 'u.ID', registered: 'u.user_registered', url: 'u.user_url', nicename: 'u.user_nicename' };
	const by = column[q.orderby ?? 'login'] ?? 'u.user_login';
	const order = (q.order ?? 'ASC').toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
	const sql_where = where.join(' AND ');
	const total = (await wp.db.prepare(`SELECT COUNT(*) n FROM wp_users u WHERE ${sql_where}`).bind(...args).first<{ n: number }>())?.n ?? 0;
	const limit = q.number ? ` LIMIT ${Number(q.number)} OFFSET ${Number(q.offset) || 0}` : '';
	const { results } = await wp.db.prepare(`SELECT u.ID, u.user_login, u.user_pass, u.user_email, u.user_nicename, u.display_name, u.user_activation_key, u.user_url, u.user_registered,
		(SELECT meta_value FROM wp_usermeta WHERE user_id = u.ID AND meta_key = 'first_name') first_name,
		(SELECT meta_value FROM wp_usermeta WHERE user_id = u.ID AND meta_key = 'last_name') last_name,
		(SELECT meta_value FROM wp_usermeta WHERE user_id = u.ID AND meta_key = 'wp_capabilities') caps
		FROM wp_users u WHERE ${sql_where} ORDER BY ${by} COLLATE NOCASE ${order}${limit}`).bind(...args).all<UserRow & { caps: string }>();
	return { users: results.map(({ caps, ...u }) => ({ ...u, first_name: u.first_name ?? '', last_name: u.last_name ?? '', roles: roles_of(caps) })), total };
}

// @ports wp-includes/user.php count_users 7.2 ('time' strategy: users per role, and users with no role)
export async function count_users(wp: WP): Promise<{ total_users: number; avail_roles: Record<string, number> }> {
	const { results } = await wp.db.prepare("SELECT u.ID, m.meta_value caps FROM wp_users u LEFT JOIN wp_usermeta m ON m.user_id = u.ID AND m.meta_key = 'wp_capabilities'").all<{ ID: number; caps: string | null }>();
	const avail_roles: Record<string, number> = {};
	const known = Object.keys(await wp_roles(wp));
	for (const r of results) {
		const roles = roles_of(r.caps ?? '').filter(x => known.includes(x));
		for (const role of roles) avail_roles[role] = (avail_roles[role] ?? 0) + 1;
		if (!roles.length) avail_roles.none = (avail_roles.none ?? 0) + 1;
	}
	return { total_users: results.length, avail_roles };
}

// @ports wp-includes/user.php count_many_users_posts 7.2 (posts, published and private)
export async function count_many_users_posts(wp: WP, ids: number[]): Promise<Map<number, number>> {
	const out = new Map<number, number>();
	if (!ids.length) return out;
	const { results } = await wp.db.prepare(`SELECT post_author a, COUNT(*) n FROM wp_posts WHERE post_type = 'post' AND post_status IN ('publish', 'private') AND post_author IN (${ids.map(() => '?').join(',')}) GROUP BY post_author`)
		.bind(...ids).all<{ a: number; n: number }>();
	for (const r of results) out.set(r.a, r.n);
	return out;
}

// @ports wp-includes/class-wp-user.php WP_User::set_role 7.2 ('' removes every role)
export async function set_role(wp: WP, user_id: number, role: string): Promise<void> {
	await update_user_meta(wp.db, user_id, 'wp_capabilities', role ? { [role]: true } : {});
	await update_user_meta(wp.db, user_id, 'wp_user_level', String(ROLE_LEVEL[role] ?? 0));
}

// @ports wp-admin/includes/user.php get_editable_roles 7.2
export const get_editable_roles = wp_roles;

// @ports wp-admin/includes/template.php wp_dropdown_roles 7.2 (the editable roles, lowest first)
export async function wp_dropdown_roles(wp: WP, selected = ''): Promise<string> {
	return Object.entries(await get_editable_roles(wp)).reverse()
		.map(([role, { name }]) => `\n\t<option ${role === selected ? "selected='selected' " : ''}value='${esc_html(role)}'>${name}</option>`).join('');
}

// @ports wp-admin/includes/user.php wp_delete_user 7.2
// Their content goes to `reassign`, or is deleted (posts and pages to the Trash, media and revisions for good).
export async function wp_delete_user(wp: WP, id: number, reassign = 0): Promise<boolean> {
	const user = await get_user_by(wp.db, 'id', id);
	if (!user) return false;
	const { wp_delete_post, wp_trash_post, wp_delete_attachment } = await import('./post');
	if (reassign) {
		if (!(await get_user_by(wp.db, 'id', reassign))) return false;
		await wp.db.prepare('UPDATE wp_posts SET post_author = ? WHERE post_author = ?').bind(reassign, id).run();
		await wp.db.prepare('UPDATE wp_links SET link_owner = ? WHERE link_owner = ?').bind(reassign, id).run();
	} else {
		const { results } = await wp.db.prepare("SELECT ID, post_type, post_status FROM wp_posts WHERE post_author = ? AND post_type IN ('post', 'page', 'attachment', 'revision')").bind(id).all<{ ID: number; post_type: string; post_status: string }>();
		for (const p of results) {
			if (p.post_type === 'attachment') await wp_delete_attachment(wp, p.ID);
			else if (['post', 'page'].includes(p.post_type) && p.post_status !== 'trash') await wp_trash_post(wp, p.ID);
			else if (p.post_type === 'revision' || p.post_status === 'trash') await wp_delete_post(wp, p.ID);
		}
		await wp.db.prepare('DELETE FROM wp_links WHERE link_owner = ?').bind(id).run();
	}
	await wp.db.prepare('DELETE FROM wp_usermeta WHERE user_id = ?').bind(id).run();
	await wp.db.prepare('DELETE FROM wp_users WHERE ID = ?').bind(id).run();
	return true;
}

// @ports wp-includes/link-template.php get_edit_user_link 7.2
export const get_edit_user_link = (wp: WP, user_id: number) =>
	wp.user?.ID === user_id ? `${wp.siteurl}/wp-admin/profile.php` : `${wp.siteurl}/wp-admin/user-edit.php?user_id=${user_id}`;

// The fields and usermeta a user is made of (wp_insert_user's $userdata).
export type UserData = {
	ID?: number; user_login?: string; user_pass?: string; user_email?: string; user_url?: string; display_name?: string;
	first_name?: string; last_name?: string; nickname?: string; description?: string; role?: string; locale?: string;
	rich_editing?: string; syntax_highlighting?: string; infinite_scrolling?: string; comment_shortcuts?: string;
	admin_color?: string; use_ssl?: number; show_admin_bar_front?: string;
};
const USER_META_KEYS = ['nickname', 'first_name', 'last_name', 'description', 'rich_editing', 'syntax_highlighting', 'infinite_scrolling', 'comment_shortcuts', 'admin_color', 'use_ssl', 'show_admin_bar_front', 'locale'] as const;

// @ports wp-includes/user.php wp_insert_user 7.2 (a new user from the Add User form)
export async function wp_insert_user(wp: WP, d: UserData): Promise<number> {
	const login = d.user_login!;
	let nicename = sanitize_title(login.slice(0, 50)), n = 2;
	const base = nicename;
	while (await wp.db.prepare('SELECT ID FROM wp_users WHERE user_nicename = ?').bind(nicename).first()) nicename = `${base}-${n++}`;
	const display_name = d.display_name || (d.first_name && d.last_name ? `${d.first_name} ${d.last_name}` : d.first_name || d.last_name || login);
	const registered = new Date().toISOString().slice(0, 19).replace('T', ' ');
	const res = await wp.db.prepare('INSERT INTO wp_users (user_login, user_pass, user_nicename, user_email, user_url, user_registered, display_name) VALUES (?, ?, ?, ?, ?, ?, ?)')
		.bind(login, await wp_hash_password(d.user_pass ?? wp_generate_password(24)), nicename, (d.user_email ?? '').trim(), d.user_url ?? '', registered, display_name).run();
	const id = res.meta.last_row_id;
	const role = d.role ?? String(await get_option(wp, 'default_role', 'subscriber'));
	const meta: Record<string, string> = { ...new_user_meta(login, role), nickname: d.nickname || login, first_name: d.first_name ?? '', last_name: d.last_name ?? '', description: d.description ?? '', locale: d.locale ?? '' };
	if (d.comment_shortcuts !== undefined) meta.comment_shortcuts = d.comment_shortcuts || 'false';
	await wp.db.batch(Object.entries(meta).map(([k, v]) => wp.db.prepare('INSERT INTO wp_usermeta (user_id, meta_key, meta_value) VALUES (?, ?, ?)').bind(id, k, v)));
	return id;
}

// @ports wp-includes/user.php wp_update_user 7.2 (and the notices it emails about a new password or email)
export async function wp_update_user(wp: WP, d: UserData & { ID: number }): Promise<number | LoginError> {
	const old = await get_user_by(wp.db, 'id', d.ID);
	if (!old) return { code: 'invalid_user_id', message: 'Invalid user ID.' };
	const pass_changed = !!d.user_pass && d.user_pass !== old.user_pass;
	const email_changed = d.user_email !== undefined && d.user_email !== old.user_email;
	const meta = async (k: string) => String(await get_user_meta(wp.db, d.ID, k) ?? '');
	// wp_insert_user on update: an empty display name falls back to the login.
	const display_name = d.display_name !== undefined ? d.display_name || old.user_login : old.display_name;
	await wp.db.prepare('UPDATE wp_users SET user_email = ?, user_url = ?, display_name = ? WHERE ID = ?')
		.bind(d.user_email ?? old.user_email, d.user_url ?? String((await wp.db.prepare('SELECT user_url FROM wp_users WHERE ID = ?').bind(d.ID).first<{ user_url: string }>())?.user_url ?? ''), display_name, d.ID).run();
	if (pass_changed) await wp.db.prepare('UPDATE wp_users SET user_pass = ?, user_activation_key = \'\' WHERE ID = ?').bind(await wp_hash_password(d.user_pass!), d.ID).run();
	for (const k of USER_META_KEYS) {
		const v = d[k];
		if (v === undefined) continue;
		if (k === 'nickname' && !v) continue;
		if (String(v) !== (await meta(k))) await update_user_meta(wp.db, d.ID, k, String(v));
	}
	if (d.role !== undefined) await set_role(wp, d.ID, d.role);
	const blogname = String(await get_option(wp, 'blogname', ''));
	const admin_email = String(await get_option(wp, 'admin_email', ''));
	const fill = (t: string, extra: Record<string, string> = {}) => Object.entries({ USERNAME: old.user_login, ADMIN_EMAIL: admin_email, ...extra, EMAIL: old.user_email, SITENAME: blogname, SITEURL: wp.siteurl })
		.reduce((s, [k, v]) => s.replaceAll(`###${k}###`, v), t);
	if (pass_changed) {
		await wp_mail(wp, old.user_email, `[${blogname}] Password Changed`, fill('Hi ###USERNAME###,\n\nThis notice confirms that your password was changed on ###SITENAME###.\n\nIf you did not change your password, please contact the Site Administrator at\n###ADMIN_EMAIL###\n\nThis email has been sent to ###EMAIL###\n\nRegards,\nAll at ###SITENAME###\n###SITEURL###'));
	}
	if (email_changed) {
		await wp_mail(wp, old.user_email, `[${blogname}] Email Changed`, fill('Hi ###USERNAME###,\n\nThis notice confirms that your email address on ###SITENAME### was changed to ###NEW_EMAIL###.\n\nIf you did not change your email, please contact the Site Administrator at\n###ADMIN_EMAIL###\n\nThis email has been sent to ###EMAIL###\n\nRegards,\nAll at ###SITENAME###\n###SITEURL###', { NEW_EMAIL: d.user_email! }));
	}
	return d.ID;
}

// @ports wp-includes/user.php get_user_to_edit 7.2 (the user and the usermeta the profile shows)
export async function get_user_to_edit(wp: WP, id: number) {
	const user = await wp.db.prepare('SELECT ID, user_login, user_email, user_url, display_name, user_nicename FROM wp_users WHERE ID = ?').bind(id).first<{ ID: number; user_login: string; user_email: string; user_url: string; display_name: string; user_nicename: string }>();
	if (!user) return null;
	const { results } = await wp.db.prepare('SELECT meta_key k, meta_value v FROM wp_usermeta WHERE user_id = ?').bind(id).all<{ k: string; v: string }>();
	const m = Object.fromEntries(results.map(r => [r.k, r.v]));
	return { ...user, first_name: m.first_name ?? '', last_name: m.last_name ?? '', nickname: m.nickname ?? '', description: m.description ?? '',
		rich_editing: m.rich_editing ?? 'true', syntax_highlighting: m.syntax_highlighting ?? 'true', infinite_scrolling: m.infinite_scrolling ?? 'true',
		comment_shortcuts: m.comment_shortcuts ?? 'false', admin_color: m.admin_color || 'modern', show_admin_bar_front: m.show_admin_bar_front ?? 'true',
		locale: m.locale ?? '', roles: roles_of(m.wp_capabilities ?? ''), new_email: maybe_unserialize(m._new_email ?? '') as { hash: string; newemail: string } | '' };
}
