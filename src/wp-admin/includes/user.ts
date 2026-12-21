// ← wp-admin/includes/user.php: saving the Add User and profile forms.
import { createHash, randomInt } from 'node:crypto';
import { esc_url, is_email, sanitize_text_field, sanitize_user } from '../../wp-includes/formatting';
import { get_option } from '../../wp-includes/option';
import { wp_mail, wp_new_user_notification } from '../../wp-includes/pluggable';
import { email_exists, get_editable_roles, get_user_by, update_user_meta, username_exists, wp_insert_user, wp_update_user, type UserData } from '../../wp-includes/user';
import { current_user_can } from '../../wp-includes/capabilities';
import { admin_url, type WP } from '../../wp-settings';
import type { Fields } from '../edit-tags';

export type UserError = { code: string; message: string };

// @ports wp-admin/includes/user.php edit_user 7.2 (single site; no contact methods, no language packs)
// A new user when user_id is 0. Returns the user's ID, or the errors to show.
export async function edit_user(wp: WP, r: Fields, user_id = 0): Promise<number | UserError[] | 'forbidden-role'> {
	const update = !!user_id;
	const user: UserData = {};
	if (update) user.ID = user_id;
	const existing = update ? await get_user_by(wp.db, 'id', user_id) : null;
	user.user_login = update ? existing!.user_login : r.has('user_login') ? sanitize_user(r.get('user_login') ?? '', true) : '';
	const errors: UserError[] = [];
	const pass1 = (r.get('pass1') ?? '').trim(), pass2 = (r.get('pass2') ?? '').trim();
	if (r.has('role') && (await current_user_can(wp, 'promote_users'))) {
		const role = sanitize_text_field(r.get('role') ?? '');
		const roles = await get_editable_roles(wp);
		if (role && !roles[role]) return 'forbidden-role';
		// Admins can't take away their own right to manage users.
		if (wp.user!.ID !== user_id || roles[role]?.capabilities.promote_users) user.role = role;
	}
	if (r.has('email')) {
		const email = r.get('email') ?? '';
		if (is_email(email)) user.user_email = email;
		else errors.push({ code: 'invalid_email', message: '<strong>Error:</strong> The email address is not correct.' });
	}
	if (r.has('url')) {
		const url = r.get('url') ?? '';
		user.user_url = !url || url === 'http://' ? '' : /^(https?|ftps?|mailto|news|irc|irc6|ircs|gopher|nntp|feed|telnet|mms|rtsp|sms|svn|tel|fax|xmpp|webcal|urn):/i.test(url) ? esc_url(url).replaceAll('&#038;', '&') : `http://${esc_url(url).replaceAll('&#038;', '&')}`;
	}
	for (const k of ['first_name', 'last_name', 'nickname', 'display_name'] as const) if (r.has(k)) user[k] = sanitize_text_field(r.get(k) ?? '');
	if (r.has('description')) user.description = (r.get('description') ?? '').trim();
	if (r.has('locale')) {
		const locale = sanitize_text_field(r.get('locale') ?? '');
		user.locale = locale === 'site-default' ? '' : locale === '' ? 'en_US' : ''; // no language packs here
	}
	if (update) {
		user.rich_editing = r.get('rich_editing') === 'false' ? 'false' : 'true';
		user.syntax_highlighting = r.get('syntax_highlighting') === 'false' ? 'false' : 'true';
		user.infinite_scrolling = r.get('infinite_scrolling') === 'false' ? 'false' : 'true';
		user.admin_color = r.has('admin_color') ? sanitize_text_field(r.get('admin_color') ?? '') : 'modern';
		user.show_admin_bar_front = r.has('admin_bar_front') ? 'true' : 'false';
	}
	user.comment_shortcuts = r.get('comment_shortcuts') === 'true' ? 'true' : '';
	user.use_ssl = r.get('use_ssl') ? 1 : 0;
	if (user.user_login === '') errors.push({ code: 'user_login', message: '<strong>Error:</strong> Please enter a username.' });
	if (update && !user.nickname) errors.push({ code: 'nickname', message: '<strong>Error:</strong> Please enter a nickname.' });
	if (!update && !pass1) errors.push({ code: 'pass', message: '<strong>Error:</strong> Please enter a password.' });
	if (pass1.includes('\\')) errors.push({ code: 'pass', message: '<strong>Error:</strong> Passwords may not contain the character "\\".' });
	if ((update || pass1) && pass1 !== pass2) errors.push({ code: 'pass', message: '<strong>Error:</strong> Passwords do not match. Please enter the same password in both password fields.' });
	if (pass1) user.user_pass = pass1;
	// validate_username
	if (!update && r.has('user_login') && sanitize_user(r.get('user_login') ?? '', true) !== (r.get('user_login') ?? '')) errors.push({ code: 'user_login', message: '<strong>Error:</strong> This username is invalid because it uses illegal characters. Please enter a valid username.' });
	if (!update && user.user_login && (await username_exists(wp.db, user.user_login))) errors.push({ code: 'user_login', message: '<strong>Error:</strong> This username is already registered. Please choose another one.' });
	if (!user.user_email) {
		if (!errors.some(e => e.code === 'invalid_email')) errors.push({ code: 'empty_email', message: '<strong>Error:</strong> Please enter an email address.' });
	} else {
		const owner = await email_exists(wp.db, user.user_email);
		if (owner && (!update || owner !== user.ID)) errors.push({ code: 'email_exists', message: '<strong>Error:</strong> This email is already registered. Please choose another one.' });
	}
	if (errors.length) return errors;
	if (update) {
		const id = await wp_update_user(wp, user as UserData & { ID: number });
		return typeof id === 'number' ? id : [id];
	}
	const id = await wp_insert_user(wp, user);
	// edit_user_created_user → wp_send_new_user_notifications
	await wp_new_user_notification(wp, (await get_user_by(wp.db, 'id', id))!, r.has('send_user_notification') ? 'both' : 'admin');
	return id;
}

// @ports wp-includes/user.php send_confirmation_on_profile_email 7.2
// Your own new email waits in _new_email until you follow the link mailed to it. Returns the email to save now.
export async function send_confirmation_on_profile_email(wp: WP, user_id: number, email: string): Promise<string> {
	const me = wp.user!;
	if (me.ID !== user_id || me.user_email === email) return email;
	if (!is_email(email)) return me.user_email;
	if (await email_exists(wp.db, email)) {
		await wp.db.prepare("DELETE FROM wp_usermeta WHERE user_id = ? AND meta_key = '_new_email'").bind(me.ID).run();
		return me.user_email;
	}
	const hash = createHash('md5').update(`${email}${Math.floor(Date.now() / 1000)}${randomInt(0, 2 ** 31)}`).digest('hex');
	await update_user_meta(wp.db, me.ID, '_new_email', { hash, newemail: email });
	const sitename = String(await get_option(wp, 'blogname', ''));
	const content = 'Howdy ###USERNAME###,\n\nYou recently requested to have the email address on your account changed.\n\nIf this is correct, please click on the following link to change it:\n###ADMIN_URL###\n\nYou can safely ignore and delete this email if you do not want to\ntake this action.\n\nThis email has been sent to ###EMAIL###\n\nRegards,\nAll at ###SITENAME###\n###SITEURL###'
		.replace('###USERNAME###', me.user_login).replace('###ADMIN_URL###', esc_url(admin_url(wp, `profile.php?newuseremail=${hash}`)))
		.replace('###EMAIL###', email).replaceAll('###SITENAME###', sitename).replace('###SITEURL###', wp.siteurl);
	await wp_mail(wp, email, `[${sitename}] Email Change Request`, content);
	return me.user_email;
}
