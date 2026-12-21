// ← wp-admin/user-new.php: Add User (single site: create a brand new user).
import { esc_attr, html as h } from '../html';
import { current_user_can } from '../wp-includes/capabilities';
import { wp_die, wp_nonce_ays } from '../wp-includes/functions';
import { get_option } from '../wp-includes/option';
import { wp_create_nonce, wp_generate_password, wp_verify_nonce } from '../wp-includes/pluggable';
import { wp_dropdown_roles } from '../wp-includes/user';
import { esc_url } from '../wp-includes/formatting';
import { type WP } from '../wp-settings';
import { admin_page } from './admin-header';
import { request_fields } from './edit-tags';
import { edit_user, type UserError } from './includes/user';
import { wp_redirect } from './post';

const HELP_TABS = [
	{ id: 'overview', title: 'Overview', content: '<p>To add a new user to your site, fill in the form on this screen and click the Add User button at the bottom.</p><p>New users are automatically assigned a password, which they can change after logging in. You can view or edit the assigned password by clicking the Show Password button. The username cannot be changed once the user has been added.</p><p>By default, new users will receive an email letting them know they&#8217;ve been added as a user for your site. This email will also contain a password reset link. Uncheck the box if you do not want to send the new user a welcome email.</p><p>Remember to click the Add User button at the bottom of this screen when you are finished.</p>' },
	{ id: 'user-roles', title: 'User Roles', content: '<p>Here is a basic overview of the different user roles and the permissions associated with each one:</p><ul><li>Subscribers can read comments/comment/receive newsletters, etc. but cannot create regular site content.</li><li>Contributors can write and manage their posts but not publish posts or upload media files.</li><li>Authors can publish and manage their own posts, and are able to upload files.</li><li>Editors can publish posts, manage posts as well as manage other people&#8217;s posts, etc.</li><li>Administrators have access to all the administration features.</li></ul>' },
];
const HELP_SIDEBAR = '<p><strong>For more information:</strong></p><p><a href="https://wordpress.org/documentation/article/users-add-new-screen/">Documentation on Adding New Users</a></p><p><a href="https://wordpress.org/support/forums/">Support forums</a></p>';

// @ports wp-admin/user-new.php 7.2 (single site)
export async function user_new_php(wp: WP, form: FormData | null): Promise<Response> {
	if (!(await current_user_can(wp, 'create_users'))) return wp_die(h`<h1>You need a higher level of permission.</h1><p>Sorry, you are not allowed to create users.</p>`, '', 403);
	const r = request_fields(wp, form);
	let errors: UserError[] = [];
	if (r.get('action') === 'createuser') {
		if (!wp_verify_nonce(wp, r.get('_wpnonce_create-user'), 'create-user')) return wp_nonce_ays(wp, 'create-user');
		const id = await edit_user(wp, r);
		if (id === 'forbidden-role') return wp_die(h`Sorry, you are not allowed to give users that role.`, '', 403);
		if (typeof id === 'number') return wp_redirect(wp, (await current_user_can(wp, 'list_users')) ? `users.php?update=add&id=${id}` : 'user-new.php?update=add');
		errors = id;
	}
	// Load up the posted data, else the defaults.
	const creating = !!form?.has('createuser');
	const v = (k: string) => (creating ? form?.get(k)?.toString() ?? '' : '');
	const role = v('role') || String(await get_option(wp, 'default_role', 'subscriber'));
	const notify = creating && !form?.has('send_user_notification') ? false : true;
	const add_errors = errors.length ? `<div class="notice error">${errors.map(e => `<p>${e.message}</p>\n`).join('')}</div>` : '';
	const messages = wp.url.searchParams.get('update') === 'add' && !(await current_user_can(wp, 'list_users')) ? '<div id="message" class="updated notice is-dismissible"><p>User added.</p></div>' : '';
	const body = `<div class="wrap">
<h1 id="add-new-user">
Add User</h1>

${messages}${add_errors}
<div id="ajax-response"></div>

<p>Create a brand new user and add them to this site.</p>
<form method="post" name="createuser" id="createuser" class="validate" novalidate="novalidate"
	>
<input name="action" type="hidden" value="createuser" />
	<input type="hidden" id="_wpnonce_create-user" name="_wpnonce_create-user" value="${wp_create_nonce(wp, 'create-user')}" /><input type="hidden" name="_wp_http_referer" value="${esc_url(wp.url.pathname + wp.url.search)}" />	<table class="form-table" role="presentation">
	<tr class="form-field form-required">
		<th scope="row"><label for="user_login">Username <span class="description">(required)</span></label></th>
		<td><input name="user_login" type="text" id="user_login" class="ltr" value="${esc_attr(v('user_login'))}" aria-required="true" autocapitalize="none" autocorrect="off" autocomplete="off" maxlength="60" /></td>
	</tr>
	<tr class="form-field form-required">
		<th scope="row"><label for="email">Email <span class="description">(required)</span></label></th>
		<td><input name="email" type="email" id="email" value="${esc_attr(v('email'))}" /></td>
	</tr>
		<tr class="form-field">
		<th scope="row"><label for="first_name">First Name </label></th>
		<td><input name="first_name" type="text" id="first_name" value="${esc_attr(v('first_name'))}" /></td>
	</tr>
	<tr class="form-field">
		<th scope="row"><label for="last_name">Last Name </label></th>
		<td><input name="last_name" type="text" id="last_name" value="${esc_attr(v('last_name'))}" /></td>
	</tr>
	<tr class="form-field">
		<th scope="row"><label for="url">Website</label></th>
		<td><input name="url" type="url" id="url" class="code" value="${esc_attr(v('url'))}" /></td>
	</tr>
			<tr class="form-field form-required user-pass1-wrap">
		<th scope="row">
			<label for="pass1">
				Password				<span class="description hide-if-js">(required)</span>
			</label>
		</th>
		<td>
			<input type="hidden" value=" " /><!-- #24364 workaround -->
			<button type="button" class="button wp-generate-pw hide-if-no-js">Generate password</button>
			<div class="wp-pwd">
								<div class="password-input-wrapper">
					<input type="password" name="pass1" id="pass1" class="regular-text ltr" autocomplete="new-password" spellcheck="false" data-reveal="1" data-pw="${esc_attr(wp_generate_password(24))}" aria-describedby="pass-strength-result" />
					<div style="display:none" id="pass-strength-result" aria-live="polite"></div>
				</div>
				<button type="button" class="button wp-hide-pw user-new-password-toggle hide-if-no-js" data-toggle="0" aria-label="Hide password">
					<span class="dashicons dashicons-hidden" aria-hidden="true"></span>
					<span class="text">Hide</span>
				</button>
			</div>
		</td>
	</tr>
	<tr class="form-field form-required user-pass2-wrap hide-if-js">
		<th scope="row"><label for="pass2">Repeat Password <span class="description">(required)</span></label></th>
		<td>
		<input type="password" name="pass2" id="pass2" autocomplete="new-password" spellcheck="false" aria-describedby="pass2-desc" />
		<p class="description" id="pass2-desc">Type the password again.</p>
		</td>
	</tr>
	<tr class="pw-weak">
		<th>Confirm Password</th>
		<td>
			<label>
				<input type="checkbox" name="pw_weak" class="pw-checkbox" />
				Confirm use of weak password			</label>
		</td>
	</tr>
	<tr>
		<th scope="row">Send User Notification</th>
		<td>
			<input type="checkbox" name="send_user_notification" id="send_user_notification" value="1" ${notify ? " checked='checked'" : ''} />
			<label for="send_user_notification">Send the new user an email about their account</label>
		</td>
	</tr>
	${(await current_user_can(wp, 'promote_users')) ? `		<tr class="form-field">
		<th scope="row"><label for="role">Role</label></th>
		<td><select name="role" id="role">
			${await wp_dropdown_roles(wp, role)}			</select>
		</td>
	</tr>
	` : ''}	</table>


	<p class="submit"><input type="submit" name="createuser" id="createusersub" class="button button-primary" value="Add User"  /></p>
</form>
</div>
`;
	return admin_page(wp, {
		title: 'Add User', hook_suffix: 'user-new.php', screen_id: 'user', parent_file: 'users.php', submenu_file: 'user-new.php',
		scripts: ['wp-ajax-response', 'user-profile'], styles: [],
		screen: { help_tabs: HELP_TABS, help_sidebar: HELP_SIDEBAR, nonce: '' },
		body,
	});
}
