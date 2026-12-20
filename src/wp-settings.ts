// ← wp-settings.php: per-request bootstrap. Every handler gets one `wp` object.
import type { Env } from './env';
import { new_assets, type Assets } from './wp-includes/class-wp-scripts';
import { wp_load_alloptions } from './wp-includes/option';
import { wp_validate_auth_cookie } from './wp-includes/pluggable';
import type { WP_User } from './wp-includes/user';

export type WP = {
	env: Env;
	db: D1Database;
	req: Request;
	url: URL;
	options: Map<string, string>;   // raw option_value by name (autoloaded, then cached on read)
	siteurl: string;                 // no trailing slash
	user: WP_User | null;            // logged-in user
	token: string;                   // logged-in session token ('' when logged out)
	cookies: string[];               // Set-Cookie headers to send
	assets: Assets;                  // scripts and styles queued for this page
	admin_color: string;             // the user's admin color scheme
	persisted_preferences?: unknown; // the user's block editor preferences (usermeta), for wp-preferences
	user_settings?: string;          // admin UI settings after wp_user_settings() ran ("mfold=f&posts_list_mode=list")
};

export async function bootstrap(env: Env, req: Request): Promise<WP> {
	const options = await wp_load_alloptions(env.DB);
	const wp: WP = {
		env, db: env.DB, req, url: new URL(req.url), options,
		siteurl: (options.get('siteurl') ?? new URL(req.url).origin).replace(/\/$/, ''),
		user: null, token: '', cookies: [], assets: new_assets(), admin_color: 'modern',
	};
	const auth = await wp_validate_auth_cookie(wp);
	if (auth) { wp.user = auth.user; wp.token = auth.token; }
	return wp;
}

// @ports wp-includes/link-template.php site_url 7.2
export const site_url = (wp: WP, path = '') => wp.siteurl + (path ? '/' + path.replace(/^\//, '') : '');
// @ports wp-includes/link-template.php admin_url 7.2
export const admin_url = (wp: WP, path = '') => site_url(wp, 'wp-admin/' + path.replace(/^\//, ''));
// @ports wp-includes/link-template.php home_url 7.2
export const home_url = (wp: WP, path = '') => (wp.options.get('home') ?? wp.siteurl).replace(/\/$/, '') + '/' + path.replace(/^\//, '');

// @ports wp-includes/functions.php nocache_headers 7.2
export const nocache_headers = {
	'Expires': 'Wed, 11 Jan 1984 05:00:00 GMT',
	'Cache-Control': 'no-cache, must-revalidate, max-age=0, no-store, private',
};

// The visitor's IP ($_SERVER['REMOTE_ADDR']). Local dev reaches us over IPv6 loopback; WordPress
// served locally would see 127.0.0.1, so we report that.
export function client_ip(wp: WP): string {
	const ip = wp.req.headers.get('cf-connecting-ip') ?? wp.req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? '127.0.0.1';
	return ip === '::1' ? '127.0.0.1' : ip;
}
