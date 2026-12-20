// ← wp-admin/includes/misc.php
import type { Context } from 'hono';
import { parse_request } from '../../php';
import { add_query_arg, remove_query_arg, wp_get_referer, wp_nonce_ays } from '../../wp-includes/functions';
import { wp_verify_nonce } from '../../wp-includes/pluggable';
import { update_user_meta } from '../../wp-includes/user';
import type { WP } from '../../wp-settings';
import { wp_redirect } from '../post';

// Per-page options the Screen Options form may save (the core list screens).
const PER_PAGE = /^(edit_[a-z0-9_]+_per_page|edit_per_page|users_per_page|edit_comments_per_page|upload_per_page|edit_tags_per_page|plugins_per_page)$/;

// @ports wp-admin/includes/misc.php set_screen_options 7.2
// Runs on every admin page (admin.php): the Screen Options form posts here, then we go back to the page.
export async function set_screen_options(c: Context, wp: WP): Promise<Response | null> {
	if (c.req.method !== 'POST') return null;
	const post = parse_request(await c.req.parseBody({ all: true }) as Record<string, string>);
	const opts = post.wp_screen_options as Record<string, string> | undefined;
	if (!opts || typeof opts !== 'object') return null;
	if (!wp_verify_nonce(wp, String(post.screenoptionnonce ?? ''), 'screen-options-nonce')) return wp_nonce_ays(wp, '');
	const option = String(opts.option ?? ''), value = Number(opts.value);
	if (!PER_PAGE.test(option) || !(value >= 1 && value <= 999)) return null;
	await update_user_meta(wp.db, wp.user!.ID, option, Math.floor(value));
	let url = remove_query_arg(['pagenum', 'apage', 'paged'], wp_get_referer(wp) || wp.url.pathname + wp.url.search);
	if (post.mode) url = add_query_arg({ mode: String(post.mode) }, url);
	return wp_redirect(wp, url);
}
