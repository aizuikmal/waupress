// ← wp-includes/pluggable.php
import bcrypt from 'bcryptjs';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { WP } from '../wp-settings';
import { get_user_by, type WP_User } from './user';
import { WP_Session_Tokens } from './class-wp-session-tokens';

const preHash = (password: string) => createHmac('sha384', 'wp-sha384').update(password).digest('base64');

// @ports wp-includes/pluggable.php wp_hash_password 7.2
export async function wp_hash_password(password: string): Promise<string> {
	if (password.length > 4096) return '*';
	// PHP writes $2y$; bcryptjs writes $2b$. Same algorithm, so store what PHP stores.
	const hash = await bcrypt.hash(preHash(password.trim()), 10);
	return '$wp' + hash.replace(/^\$2b\$/, '$2y$');
}

// @ports wp-includes/pluggable.php wp_check_password 7.2
export async function wp_check_password(password: string, hash: string): Promise<boolean> {
	if (hash.length <= 32) return safeEqual(hash, createHash('md5').update(password).digest('hex'));
	if (password.length > 4096) return false;
	if (hash.startsWith('$wp')) return bcrypt.compare(preHash(password), toBcryptjs(hash.slice(3)));
	if (hash.startsWith('$P$')) return safeEqual(hash, phpassCrypt(password, hash));
	return bcrypt.compare(password, toBcryptjs(hash));
}

const toBcryptjs = (h: string) => h.replace(/^\$2y\$/, '$2b$');

function safeEqual(a: string, b: string) {
	const x = Buffer.from(a), y = Buffer.from(b);
	return x.length === y.length && timingSafeEqual(x, y);
}

// @ports wp-includes/class-phpass.php PasswordHash::crypt_private 7.2
// Old WordPress sites store "$P$" hashes; they keep working after import.
const ITOA64 = './0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
function phpassCrypt(password: string, setting: string): string {
	const count = 1 << ITOA64.indexOf(setting[3]);
	const salt = setting.slice(4, 12);
	if (salt.length !== 8) return '*0';
	const pw = Buffer.from(password);
	let hash = createHash('md5').update(Buffer.concat([Buffer.from(salt), pw])).digest();
	for (let i = 0; i < count; i++) hash = createHash('md5').update(Buffer.concat([hash, pw])).digest();
	return setting.slice(0, 12) + encode64(hash, 16);
}

// @ports wp-includes/class-phpass.php PasswordHash::encode64 7.2
function encode64(input: Buffer, count: number): string {
	let out = '', i = 0;
	do {
		let value = input[i++];
		out += ITOA64[value & 0x3f];
		if (i < count) value |= input[i] << 8;
		out += ITOA64[(value >> 6) & 0x3f];
		if (i++ >= count) break;
		if (i < count) value |= input[i] << 16;
		out += ITOA64[(value >> 12) & 0x3f];
		if (i++ >= count) break;
		out += ITOA64[(value >> 18) & 0x3f];
	} while (i < count);
	return out;
}

// ---- Auth cookies, sessions and nonces -------------------------------------------------
// Same shape as WordPress: cookie "login|expiration|token|hmac", keyed by a secret and a
// fragment of the password hash (so a password change logs out every session). The secret
// is AUTH_KEY (wrangler secret / .dev.vars); install-site creates one for local dev.

const DAY = 86400;

// @ports wp-includes/pluggable.php wp_hash 7.2
export const wp_hash = (wp: WP, data: string, scheme: string) =>
	createHmac('sha256', `${wp.env.AUTH_KEY}|${scheme}`).update(data).digest('hex');

const COOKIEHASH = (wp: WP) => createHash('md5').update(wp.siteurl).digest('hex');
export const LOGGED_IN_COOKIE = (wp: WP) => `wordpress_logged_in_${COOKIEHASH(wp)}`;
export const TEST_COOKIE = 'wordpress_test_cookie';

export function getCookie(wp: WP, name: string): string | null {
	for (const part of (wp.req.headers.get('cookie') ?? '').split(';')) {
		const [k, ...v] = part.trim().split('=');
		if (k === name) return decodeURIComponent(v.join('='));
	}
	return null;
}

// @ports wp-includes/pluggable.php wp_generate_auth_cookie 7.2
function wp_generate_auth_cookie(wp: WP, user: WP_User, expiration: number, token: string) {
	const key = wp_hash(wp, `${user.user_login}|${user.user_pass.slice(8, 12)}|${expiration}|${token}`, 'logged_in');
	const hash = createHmac('sha256', key).update(`${user.user_login}|${expiration}|${token}`).digest('hex');
	return `${user.user_login}|${expiration}|${token}|${hash}`;
}

// @ports wp-includes/pluggable.php wp_validate_auth_cookie 7.2
export async function wp_validate_auth_cookie(wp: WP): Promise<{ user: WP_User; token: string } | null> {
	if (!wp.env.AUTH_KEY) return null;
	const cookie = getCookie(wp, LOGGED_IN_COOKIE(wp));
	const [login, exp, token, hmac] = cookie?.split('|') ?? [];
	if (!hmac || Number(exp) < Date.now() / 1000) return null;
	const user = await get_user_by(wp.db, 'login', login);
	if (!user || !safeEqual(wp_generate_auth_cookie(wp, user, Number(exp), token), cookie!)) return null;
	if (!(await new WP_Session_Tokens(wp.db, user.ID).verify(token))) return null;
	return { user, token };
}

// @ports wp-includes/pluggable.php wp_set_auth_cookie 7.2
export async function wp_set_auth_cookie(wp: WP, user: WP_User, remember: boolean) {
	const now = Math.floor(Date.now() / 1000);
	const expiration = now + (remember ? 14 : 2) * DAY;
	const token = await new WP_Session_Tokens(wp.db, user.ID).create(expiration, wp.req);
	const value = encodeURIComponent(wp_generate_auth_cookie(wp, user, expiration, token));
	const expires = remember ? `; Expires=${new Date((expiration + 12 * 3600) * 1000).toUTCString()}` : '';
	const secure = wp.url.protocol === 'https:' ? '; Secure' : '';
	wp.cookies.push(`${LOGGED_IN_COOKIE(wp)}=${value}; Path=/${expires}; HttpOnly; SameSite=Lax${secure}`);
}

// @ports wp-includes/pluggable.php wp_clear_auth_cookie 7.2
export function wp_clear_auth_cookie(wp: WP) {
	wp.cookies.push(`${LOGGED_IN_COOKIE(wp)}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax`);
}

// @ports wp-includes/pluggable.php wp_logout 7.2
export async function wp_logout(wp: WP) {
	if (wp.user) await new WP_Session_Tokens(wp.db, wp.user.ID).destroy(wp.token);
	wp_clear_auth_cookie(wp);
	wp.user = null; wp.token = '';
}

// @ports wp-includes/pluggable.php wp_nonce_tick 7.2
const wp_nonce_tick = () => Math.ceil(Date.now() / 1000 / (DAY / 2));

// @ports wp-includes/pluggable.php wp_create_nonce 7.2
export function wp_create_nonce(wp: WP, action: string | number = -1): string {
	const uid = wp.user?.ID ?? 0;
	return wp_hash(wp, `${wp_nonce_tick()}|${action}|${uid}|${wp.token}`, 'nonce').slice(-12, -2);
}

// @ports wp-includes/pluggable.php wp_verify_nonce 7.2
export function wp_verify_nonce(wp: WP, nonce: string | null, action: string | number = -1): 1 | 2 | false {
	if (!nonce) return false;
	const uid = wp.user?.ID ?? 0, i = wp_nonce_tick();
	for (const [tick, result] of [[i, 1], [i - 1, 2]] as const) {
		const expected = wp_hash(wp, `${tick}|${action}|${uid}|${wp.token}`, 'nonce').slice(-12, -2);
		if (safeEqual(expected, nonce)) return result;
	}
	return false;
}


// @ports wp-includes/pluggable.php auth_redirect 7.2
// Returns a redirect to the login screen when nobody is logged in, otherwise null.
export function auth_redirect(wp: WP): Response | null {
	if (wp.user) return null;
	const login = `${wp.siteurl}/wp-login.php?redirect_to=${encodeURIComponent(wp.url.href)}&reauth=1`;
	return new Response(null, { status: 302, headers: { Location: login, 'Cache-Control': 'no-cache, must-revalidate, max-age=0, no-store, private' } });
}
