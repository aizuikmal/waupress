// ← wp-admin/options.php: where every Settings screen posts, the admin email confirmation link, and the
// hidden "All Settings" screen.
import { createHash, randomInt } from 'node:crypto';
import { esc_attr, esc_html, html as h } from '../html';
import { maybe_unserialize } from '../php';
import { current_user_can } from '../wp-includes/capabilities';
import { esc_url, is_email, sanitize_option } from '../wp-includes/formatting';
import { add_query_arg, wp_die, wp_get_referer, wp_nonce_ays } from '../wp-includes/functions';
import { delete_option, get_option, update_option } from '../wp-includes/option';
import { wp_create_nonce, wp_mail, wp_verify_nonce } from '../wp-includes/pluggable';
import { admin_url, home_url, type WP } from '../wp-settings';
import { request_fields } from './edit-tags';
import { add_settings_error, get_settings_errors_now, options_page, save_settings_errors } from './includes/options';
import { wp_redirect } from './post';
import { timezone_identifiers } from '../wp-includes/functions';

const no_permission = () => wp_die(h`<h1>You need a higher level of permission.</h1><p>Sorry, you are not allowed to manage options for this site.</p>`, '', 403);

// The options each settings screen may save (single site, UTF-8).
async function allowed_options(wp: WP): Promise<Record<string, string[]>> {
	const allowed: Record<string, string[]> = {
		general: ['blogname', 'blogdescription', 'site_icon', 'gmt_offset', 'date_format', 'time_format', 'start_of_week', 'timezone_string', 'WPLANG', 'new_admin_email'],
		discussion: ['default_pingback_flag', 'default_ping_status', 'default_comment_status', 'comments_notify', 'moderation_notify', 'comment_moderation', 'require_name_email',
			'comment_previously_approved', 'comment_max_links', 'moderation_keys', 'disallowed_keys', 'show_avatars', 'avatar_rating', 'avatar_default', 'close_comments_for_old_posts',
			'close_comments_days_old', 'thread_comments', 'thread_comments_depth', 'page_comments', 'comments_per_page', 'default_comments_page', 'comment_order', 'comment_registration',
			'show_comments_cookies_opt_in', 'wp_notes_notify'],
		media: ['thumbnail_size_w', 'thumbnail_size_h', 'thumbnail_crop', 'medium_size_w', 'medium_size_h', 'large_size_w', 'large_size_h', 'image_default_size', 'image_default_align', 'image_default_link_type'],
		reading: ['posts_per_page', 'posts_per_rss', 'rss_use_excerpt', 'show_on_front', 'page_on_front', 'page_for_posts', 'blog_public'],
		writing: ['default_category', 'default_email_category', 'default_link_category', 'default_post_format', 'mailserver_url', 'mailserver_port', 'mailserver_login', 'mailserver_pass'],
		misc: [], options: [], privacy: [],
	};
	allowed.general.push('siteurl', 'home', 'users_can_register', 'default_role');
	if (String(await get_option(wp, 'blog_public', '1')) === '1') allowed.writing.push('ping_sites');
	allowed.media.push('uploads_use_yearmonth_folders');
	return allowed;
}

// @ports wp-admin/includes/misc.php update_option_new_admin_email 7.2
// A new admin email is only stored as "pending": the address gets a link to confirm it.
async function update_option_new_admin_email(wp: WP, value: string) {
	if (String(await get_option(wp, 'admin_email', '')) === value || !is_email(value)) return;
	const hash = createHash('md5').update(`${value}${Math.floor(Date.now() / 1000)}${randomInt(0, 2 ** 31)}`).digest('hex');
	await update_option(wp, 'adminhash', { hash, newemail: value });
	const blogname = String(await get_option(wp, 'blogname', ''));
	const content = 'Howdy,\n\nA site administrator (###USERNAME###) recently requested to have the\nadministration email address changed on this site:\n###SITEURL###\n\nTo confirm this change, please click on the following link:\n###ADMIN_URL###\n\nYou can safely ignore and delete this email if you do not want to\ntake this action.\n\nThis email has been sent to ###EMAIL###\n\nRegards,\nAll at ###SITENAME###\n###SITEURL###'
		.replace('###USERNAME###', wp.user!.user_login).replace('###ADMIN_URL###', esc_url(admin_url(wp, `options.php?adminhash=${hash}`)))
		.replace('###EMAIL###', value).replace('###SITENAME###', blogname).replaceAll('###SITEURL###', home_url(wp).replace(/\/$/, ''));
	await wp_mail(wp, value, `[${blogname || new URL(home_url(wp)).hostname}] New Admin Email Address`, content);
}

// @ports wp-admin/options.php 7.2
export async function options_php(wp: WP, form: FormData | null): Promise<Response> {
	const r = request_fields(wp, form);
	const action = (r.get('action') ?? '').trim();
	const option_page = (r.get('option_page') ?? '').trim() || 'options';
	if (!(await current_user_can(wp, 'manage_options'))) return no_permission();
	const q = wp.url.searchParams;
	// The link mailed by update_option_new_admin_email, or cancelling the request.
	if (q.get('adminhash')) {
		let redirect = add_query_arg({ updated: 'false' }, 'options-general.php');
		const pending = await get_option(wp, 'adminhash', false) as { hash?: string; newemail?: string } | false;
		if (pending && typeof pending === 'object' && pending.hash === q.get('adminhash') && pending.newemail) {
			await update_option(wp, 'admin_email', pending.newemail);
			await delete_option(wp, 'adminhash');
			await delete_option(wp, 'new_admin_email');
			redirect = add_query_arg({ updated: 'true', admin_email_updated: 'true' }, 'options-general.php');
		}
		return wp_redirect(wp, admin_url(wp, redirect));
	}
	if (q.get('dismiss') === 'new_admin_email') {
		if (!wp_verify_nonce(wp, q.get('_wpnonce'), 'dismiss-1-new_admin_email')) return wp_nonce_ays(wp, '');
		await delete_option(wp, 'adminhash');
		await delete_option(wp, 'new_admin_email');
		return wp_redirect(wp, admin_url(wp, 'options-general.php?updated=true'));
	}
	const allowed = await allowed_options(wp);
	if (action === 'update' && form) {
		if (!wp_verify_nonce(wp, r.get('_wpnonce'), `${option_page}-options`)) return wp_nonce_ays(wp, `${option_page}-options`);
		if (!allowed[option_page]) return wp_die(h`<strong>Error:</strong> The <code>${option_page}</code> options page is not in the allowed options list.`);
		const options = option_page === 'options' ? (r.get('page_options') ?? '').split(',') : allowed[option_page];
		const post = new Map<string, string | null>();
		for (const o of options) post.set(o.trim(), form.has(o.trim()) ? String(form.get(o.trim())).trim() : null);
		if (option_page === 'general') {
			if (post.get('date_format') && form.has('date_format_custom') && post.get('date_format') === '\\c\\u\\s\\t\\o\\m') post.set('date_format', String(form.get('date_format_custom')));
			if (post.get('time_format') && form.has('time_format_custom') && post.get('time_format') === '\\c\\u\\s\\t\\o\\m') post.set('time_format', String(form.get('time_format_custom')));
			const tz = post.get('timezone_string') ?? null;
			if (tz && /^UTC[+-]/.test(tz)) {
				post.set('gmt_offset', tz.replace(/UTC\+?/, ''));
				post.set('timezone_string', '');
			} else if (tz !== null && !timezone_identifiers().includes(tz)) {
				const current = String(await get_option(wp, 'timezone_string', ''));
				if (current) post.set('timezone_string', current);
				else { post.set('gmt_offset', String(await get_option(wp, 'gmt_offset', '0'))); post.set('timezone_string', ''); }
				add_settings_error(wp, 'general', 'settings_updated', 'The timezone you have entered is not valid. Please select a valid timezone.');
			}
		}
		for (const [option, value] of post) {
			if (!option) continue;
			const old = String(await get_option(wp, option, ''));
			const clean = sanitize_option(option, value, () => old, (code, message) => add_settings_error(wp, option, code, message));
			await update_option(wp, option, clean);
			if (option === 'new_admin_email' && clean !== old) await update_option_new_admin_email(wp, clean);
		}
		if (!get_settings_errors_now(wp).length) add_settings_error(wp, 'general', 'settings_updated', 'Settings saved.', 'success');
		await save_settings_errors(wp, get_settings_errors_now(wp));
		return wp_redirect(wp, add_query_arg({ 'settings-updated': 'true' }, wp_get_referer(wp) || r.get('_wp_http_referer') || admin_url(wp, 'options-general.php')));
	}

	// All Settings: every option, editable unless serialized.
	const { results } = await wp.db.prepare('SELECT option_name, option_value FROM wp_options ORDER BY option_name COLLATE NOCASE').all<{ option_name: string; option_value: string }>();
	const to_update: string[] = [];
	const rows = results.filter(o => o.option_name !== '').map(o => {
		let value = o.option_value, disabled = false;
		if (/^(a|O|s|i|d|b):/.test(o.option_value) && maybe_unserialize(o.option_value) !== o.option_value) {
			if (o.option_value.startsWith('s:')) { value = String(maybe_unserialize(o.option_value)); to_update.push(o.option_name); }
			else { value = 'SERIALIZED DATA'; disabled = true; }
		} else to_update.push(o.option_name);
		const name = esc_attr(o.option_name);
		const field = value.includes('\n')
			? `<textarea class="all-options${disabled ? ' disabled' : ''}" name="${name}" id="${name}" cols="30" rows="5">${esc_html(value)}</textarea>`
			: `<input class="regular-text all-options${disabled ? ' disabled' : ''}" type="text" name="${name}" id="${name}" value="${esc_attr(value)}"${disabled ? " disabled='disabled'" : ''} />`;
		return `<tr>
	<th scope="row"><label for="${name}">${esc_html(o.option_name)}</label></th>
<td>
	${field}
	</td>
</tr>`;
	});
	const body = `<div class="wrap">
	<h1>All Settings</h1>

	<div class="notice notice-warning"><p><strong>Warning:</strong> This page allows direct access to your site settings. You can break things here. Please be cautious!</p></div>	<form name="form" action="options.php" method="post" id="all-options">
		<input type="hidden" id="_wpnonce" name="_wpnonce" value="${wp_create_nonce(wp, 'options-options')}" /><input type="hidden" name="_wp_http_referer" value="${esc_url(wp.url.pathname + wp.url.search)}" />		<input type="hidden" name="action" value="update" />
		<input type="hidden" name="option_page" value="options" />
		<table class="form-table" role="presentation">
${rows.join('\n')}
  </table>

<input type="hidden" name="page_options" value="${esc_attr(to_update.join(','))}" />

<p class="submit"><input type="submit" name="Update" id="Update" class="button button-primary" value="Save Changes"  /></p>
  </form>
</div>
`;
	return options_page(wp, { key: 'options', title: 'Settings', hook_suffix: 'options.php', body });
}
