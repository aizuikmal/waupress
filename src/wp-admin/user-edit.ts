// ← wp-admin/user-edit.php (and profile.php, which is user-edit.php for yourself).
import { esc_attr, esc_html, html as h } from '../html';
import { current_user_can, user_can } from '../wp-includes/capabilities';
import { get_avatar } from '../wp-includes/admin-bar';
import { get_author_posts_url } from '../wp-includes/link-template';
import { WP_Session_Tokens } from '../wp-includes/class-wp-session-tokens';
import { esc_textarea, esc_url } from '../wp-includes/formatting';
import { add_query_arg, remove_query_arg, wp_die, wp_nonce_ays } from '../wp-includes/functions';
import { get_option } from '../wp-includes/option';
import { wp_create_nonce, wp_generate_password, wp_verify_nonce } from '../wp-includes/pluggable';
import { get_edit_user_link, get_editable_roles, get_user_by, get_user_to_edit, wp_dropdown_roles, wp_update_user } from '../wp-includes/user';
import { admin_url, type WP } from '../wp-settings';
import { admin_page } from './admin-header';
import { request_fields } from './edit-tags';
import { edit_user, send_confirmation_on_profile_email, type UserError } from './includes/user';
import { wp_redirect } from './post';
import settings from './settings.json' with { type: 'json' };

const PROFILE_HELP = '<p>Your profile contains information about you (your &#8220;account&#8221;) as well as some personal options related to using WordPress.</p><p>You can change your password, turn on keyboard shortcuts, change the color scheme of your WordPress administration screens, and turn off the WYSIWYG (Visual) editor, among other things. You can hide the Toolbar (formerly called the Admin Bar) from the front end of your site, however it cannot be disabled on the admin screens.</p><p>You can select the language you wish to use while using the WordPress administration screen without affecting the language site visitors see.</p><p>Your username cannot be changed, but you can use other fields to enter your real name or a nickname, and change which name to display on your posts.</p><p>You can log out of other devices, such as your phone or a public computer, by clicking the Log Out Everywhere Else button.</p><p>Required fields are indicated; the rest are optional. Profile information will only be displayed if your theme is set up to do so.</p><p>Remember to click the Update Profile button when you are finished.</p>';
const HELP_SIDEBAR = '<p><strong>For more information:</strong></p><p><a href="https://wordpress.org/documentation/article/users-your-profile-screen/">Documentation on User Profiles</a></p><p><a href="https://wordpress.org/support/forums/">Support forums</a></p>';

type Scheme = { name: string; url: string | false; colors: string[]; icon_colors: Record<string, string> };

// @ports wp-admin/includes/misc.php admin_color_scheme_picker 7.2
function admin_color_scheme_picker(wp: WP, current: string): string {
	const all = settings.admin_colors as Record<string, Scheme>;
	// ksort, then Modern, Fresh and Light first.
	const keys = ['modern', 'fresh', 'light', ...Object.keys(all).sort().filter(k => !['modern', 'fresh', 'light'].includes(k))];
	const schemes = Object.fromEntries(keys.map(k => [k, all[k]]));
	const options = Object.entries(schemes).map(([key, c]) => `			<div class="color-option ${key === current ? 'selected' : ''}">
				<input name="admin_color" id="admin_color_${esc_attr(key)}" type="radio" value="${esc_attr(key)}" ${key === current ? " checked='checked'" : ''} />
				<input type="hidden" class="css_url" value="${c.url ? esc_url(c.url.replace('{{siteurl}}', wp.siteurl)) : ''}" />
				<input type="hidden" class="icon_colors" value="${esc_attr(JSON.stringify({ icons: c.icon_colors }))}" />
				<input type="hidden" class="menu_icon_styles" value="" />
				<label for="admin_color_${esc_attr(key)}">${esc_html(c.name)}</label>
				<div class="color-palette">
				${c.colors.map(color => `					<div class="color-palette-shade" style="background-color: ${esc_attr(color)}">&nbsp;</div>
					`).join('')}				</div>
			</div>
			`).join('');
	return `	<fieldset id="color-picker" class="scheme-list">
		<legend class="screen-reader-text"><span>Administration Color Scheme</span></legend>
		<input type="hidden" id="color-nonce" name="color-nonce" value="${wp_create_nonce(wp, 'save-color-scheme')}" />${options}	</fieldset>
	`;
}

// @ports wp-includes/l10n.php wp_dropdown_languages 7.2 (only English installed; the rest offered for download)
export function wp_dropdown_languages(a: { name: string; id: string; selected: string; show_available_translations: boolean; show_option_site_default?: boolean }): string {
	const sel = (v: string) => (a.selected === v ? " selected='selected'" : '');
	let out = `<select name="${esc_attr(a.name)}" id="${esc_attr(a.id)}">`;
	const installed = `${a.show_option_site_default ? `<option value="site-default" data-installed="1"${sel('site-default')}>Site Default</option>\n` : ''}<option value="" lang="en" data-installed="1"${sel('')}>English (United States)</option>\n`;
	if (a.show_available_translations) {
		out += `<optgroup label="Installed">\n${installed}</optgroup>\n<optgroup label="Available">\n`;
		out += settings.translations.map(t => `<option value="${esc_attr(t.language)}" lang="${esc_attr(t.iso[0])}"${sel(t.language)}>${esc_html(t.native_name)}</option>\n`).join('');
		out += '</optgroup>';
	} else out += installed;
	return `${out}</select>`;
}

// @ports wp-admin/user-edit.php 7.2 (single site; application passwords show WordPress's "requires HTTPS" notice)
export async function user_edit_php(wp: WP, form: FormData | null, profile: boolean): Promise<Response> {
	const r = request_fields(wp, form);
	const me = wp.user!;
	let user_id = Math.abs(parseInt(r.get('user_id') ?? '', 10) || 0);
	const is_profile = profile && (!user_id || user_id === me.ID) || user_id === me.ID;
	if (!user_id && is_profile) user_id = me.ID;
	else if (!user_id || !(await get_user_by(wp.db, 'id', user_id))) return wp_die(h`Invalid user ID.`);
	let wp_http_referer = remove_query_arg(['update', 'delete_count', 'user_id'], r.get('wp_http_referer') ?? '');
	const can_edit_users = await current_user_can(wp, 'edit_users');
	const can_edit_user = is_profile || can_edit_users;
	const q = wp.url.searchParams;

	// The confirmed email change (the link mailed by send_confirmation_on_profile_email), or cancelling it.
	if (is_profile && q.has('newuseremail')) {
		const pending = (await get_user_to_edit(wp, me.ID))!.new_email;
		if (pending && pending.hash === q.get('newuseremail')) {
			await wp_update_user(wp, { ID: me.ID, user_email: esc_html(pending.newemail.trim()) });
			await wp.db.prepare("DELETE FROM wp_usermeta WHERE user_id = ? AND meta_key = '_new_email'").bind(me.ID).run();
			return wp_redirect(wp, add_query_arg({ updated: 'true' }, admin_url(wp, 'profile.php')));
		}
		return wp_redirect(wp, add_query_arg({ error: 'new-email' }, admin_url(wp, 'profile.php')));
	}
	if (is_profile && q.get('dismiss') === `${me.ID}_new_email`) {
		if (!wp_verify_nonce(wp, q.get('_wpnonce'), `dismiss-${me.ID}_new_email`)) return wp_nonce_ays(wp, '');
		await wp.db.prepare("DELETE FROM wp_usermeta WHERE user_id = ? AND meta_key = '_new_email'").bind(me.ID).run();
		return wp_redirect(wp, add_query_arg({ updated: 'true' }, admin_url(wp, 'profile.php')));
	}

	let errors: UserError[] = [];
	if (r.get('action') === 'update' && form) {
		if (!wp_verify_nonce(wp, r.get('_wpnonce'), `update-user_${user_id}`)) return wp_nonce_ays(wp, `update-user_${user_id}`);
		if (!can_edit_user) return wp_die(h`Sorry, you are not allowed to edit this user.`);
		// personal_options_update → send_confirmation_on_profile_email: your own new email waits for confirmation.
		if (is_profile && form.has('email')) form.set('email', await send_confirmation_on_profile_email(wp, user_id, String(form.get('email'))));
		const result = await edit_user(wp, r, user_id);
		if (result === 'forbidden-role') return wp_die(h`Sorry, you are not allowed to give users that role.`, '', 403);
		if (typeof result === 'number') {
			let redirect = add_query_arg({ updated: 1 }, get_edit_user_link(wp, user_id));
			if (wp_http_referer) redirect = add_query_arg({ wp_http_referer: wp_http_referer }, redirect);
			return wp_redirect(wp, redirect);
		}
		errors = result;
	}
	if (!can_edit_user) return wp_die(h`Sorry, you are not allowed to edit this user.`);
	const u = (await get_user_to_edit(wp, user_id))!;
	const title = is_profile ? 'Profile' : `Edit User ${u.display_name}`;
	const sessions = await new WP_Session_Tokens(wp.db, user_id).get_all();
	const user_can_edit = (await current_user_can(wp, 'edit_posts')) || (await current_user_can(wp, 'edit_pages'));
	const profile_user = { ...me, ID: u.ID };
	const show_syntax = (await user_can(wp, profile_user, 'edit_theme_options')) || (await user_can(wp, profile_user, 'edit_plugins')) || (await user_can(wp, profile_user, 'edit_themes'));

	let notices = '';
	if (q.has('updated')) {
		let message = `<p><strong>${is_profile ? 'Profile updated.' : 'User updated.'}</strong></p>`;
		if (wp_http_referer && !wp_http_referer.includes('user-new.php') && !is_profile) message += `<p><a href="${esc_url(wp_http_referer)}">&larr; Go to Users</a></p>`;
		notices += `<div id="message" class="notice is-dismissible updated">${message}</div>`;
	}
	if (q.has('error')) notices += `<div class="notice notice-error"><p>${q.get('error') === 'new-email' ? 'Error while saving the new email address. Please try again.' : ''}</p></div>`;
	if (errors.length) notices += `<div class="notice error"><p>${errors.map(e => e.message).join('</p>\n<p>')}</p></div>`;

	// new_user_email_admin_notice
	let pending_notice = '';
	if (is_profile && u.new_email) {
		const cancel = esc_url(admin_url(wp, `profile.php?dismiss=${me.ID}_new_email&_wpnonce=${wp_create_nonce(wp, `dismiss-${me.ID}_new_email`)}`));
		pending_notice = `<div class="notice notice-info"><p>Your email address has not been updated yet. Please check your inbox at <code>${esc_html(u.new_email.newemail)}</code> for a confirmation email. <a href="${cancel}">Cancel request</a></p></div>`;
	}

	const roles = await get_editable_roles(wp);
	const user_role = u.roles.find(role => roles[role]) ?? '';
	const role_row = !is_profile && (await current_user_can(wp, 'promote_users')) ? `						<tr class="user-role-wrap">
							<th><label for="role">Role</label></th>
							<td>
								<select name="role" id="role">
									${await wp_dropdown_roles(wp, user_role)}${user_role ? '<option value="">&mdash; No role for this site &mdash;</option>' : '<option value="" selected="selected">&mdash; No role for this site &mdash;</option>'}							</select>
							</td>
						</tr>
					` : '';
	const ac = (s: string) => (is_profile ? ` autocomplete="${s}"` : '');
	// The names the user can show publicly.
	const display: string[] = [];
	const add = (v: string) => { v = v.trim(); if (!display.includes(v)) display.push(v); };
	const options = [u.nickname, u.user_login, ...(u.first_name ? [u.first_name] : []), ...(u.last_name ? [u.last_name] : []), ...(u.first_name && u.last_name ? [`${u.first_name} ${u.last_name}`, `${u.last_name} ${u.first_name}`] : [])];
	if (!options.includes(u.display_name)) add(u.display_name);
	for (const o of options) add(o);
	const display_options = display.map(item => `<option ${item === u.display_name ? " selected='selected'" : ''}>${esc_html(item)}</option>`).join('\n\t\t\t\t\t\t\t\t\t');
	const email_row = u.ID === me.ID
		? `								<input type="email" name="email" id="email" aria-describedby="email-description" value="${esc_attr(u.user_email)}" autocomplete="email" class="regular-text ltr" />
								<p class="description" id="email-description">
									If you change this, an email will be sent at your new address to confirm it. <strong>The new address will not become active until confirmed.</strong>								</p>
							`
		: `								<input type="email" name="email" id="email" value="${esc_attr(u.user_email)}" class="regular-text ltr" />
							`;
	const pending_inline = u.new_email && u.new_email.newemail !== me.user_email && u.ID === me.ID
		? `<div class="notice notice-info inline"><p>There is a pending change of your email to <code>${esc_html(u.new_email.newemail)}</code>. <a href="${esc_url(admin_url(wp, `profile.php?dismiss=${me.ID}_new_email&_wpnonce=${wp_create_nonce(wp, `dismiss-${me.ID}_new_email`)}`))}">Cancel request</a></p></div>` : '';
	const avatar = (await get_option(wp, 'show_avatars', '1')) ? `						<tr class="user-profile-picture">
							<th>Profile Picture</th>
							<td>
								${await get_avatar(wp, u.user_email, 96)}								<p class="description">
									${is_profile ? '<a href="https://gravatar.com/">You can change your profile picture on Gravatar</a>.' : ''}								</p>
							</td>
						</tr>
					` : '';
	let session_row = '';
	if (is_profile && sessions.length === 1) session_row = `								<tr class="user-sessions-wrap hide-if-no-js">
									<th>Sessions</th>
									<td aria-live="assertive">
										<div class="destroy-sessions"><button type="button" disabled class="button" aria-describedby="sessions-description">Log Out Everywhere Else</button></div>
										<p class="description" id="sessions-description">
											You are only logged in at this location.										</p>
									</td>
								</tr>
							`;
	else if (is_profile && sessions.length > 1) session_row = `								<tr class="user-sessions-wrap hide-if-no-js">
									<th>Sessions</th>
									<td aria-live="assertive">
										<div class="destroy-sessions"><button type="button" class="button" id="destroy-sessions" aria-describedby="sessions-description">Log Out Everywhere Else</button></div>
										<p class="description" id="sessions-description">
											Did you lose your phone or leave your account logged in at a public computer? You can log out everywhere else, and stay logged in here.										</p>
									</td>
								</tr>
							`;
	else if (!is_profile && sessions.length) session_row = `								<tr class="user-sessions-wrap hide-if-no-js">
									<th>Sessions</th>
									<td>
										<p><button type="button" class="button" id="destroy-sessions" aria-describedby="sessions-description">Log Out Everywhere</button></p>
										<p class="description" id="sessions-description">
											Log ${esc_html(u.display_name)} out of all locations.										</p>
									</td>
								</tr>
							`;
	const reset_row = !is_profile ? `								<tr class="user-generate-reset-link-wrap hide-if-no-js">
									<th>Password Reset</th>
									<td>
										<div class="generate-reset-link">
											<button type="button" class="button button-secondary" id="generate-reset-link" aria-describedby="generate-reset-link-description">
												Send Reset Link											</button>
										</div>
										<p class="description" id="generate-reset-link-description">
											Send ${esc_html(u.display_name)} a link to reset their password. This will not change their password, nor will it force a change.										</p>
									</td>
								</tr>
							` : '';
	const body = `${notices}		<div class="wrap" id="profile-page">
			<h1 class="wp-heading-inline">
				${esc_html(title)}			</h1>

			${pending_notice}
			${!is_profile && (await current_user_can(wp, 'create_users')) ? `									<a href="user-new.php" class="page-title-action">Add User</a>
							` : ''}
			<hr class="wp-header-end">

			<form id="your-profile" action="${esc_url(admin_url(wp, is_profile ? 'profile.php' : 'user-edit.php'))}" method="post" novalidate="novalidate"
								>
				<input type="hidden" id="_wpnonce" name="_wpnonce" value="${wp_create_nonce(wp, `update-user_${user_id}`)}" /><input type="hidden" name="_wp_http_referer" value="${esc_url(remove_query_arg(['_wp_http_referer'], wp.url.pathname + wp.url.search))}" />${wp_http_referer ? `
									<input type="hidden" name="wp_http_referer" value="${esc_url(wp_http_referer)}" />
								` : ''}				<p>
					<input type="hidden" name="from" value="profile" />
					<input type="hidden" name="checkuser_id" value="${me.ID}" />
				</p>

				<h2>Personal Options</h2>

				<table class="form-table" role="presentation">
					${!(is_profile && !user_can_edit) && u.rich_editing === 'false' ? `						<tr class="user-rich-editing-wrap">
							<th scope="row">Visual Editor</th>
							<td>
								<label for="rich_editing"><input name="rich_editing" type="checkbox" id="rich_editing" value="false"  checked='checked' />
									Disable the visual editor when writing								</label>
							</td>
						</tr>
					` : ''}
					${show_syntax ? `					<tr class="user-syntax-highlighting-wrap">
						<th scope="row">Syntax Highlighting</th>
						<td>
							<label for="syntax_highlighting"><input name="syntax_highlighting" type="checkbox" id="syntax_highlighting" value="false" ${u.syntax_highlighting === 'false' ? " checked='checked'" : ''} />
								Disable syntax highlighting when editing code							</label>
						</td>
					</tr>
					` : ''}
					<tr class="user-admin-color-wrap">
						<th scope="row">Administration Color Scheme</th>
						<td>
							${admin_color_scheme_picker(wp, u.admin_color)}						</td>
					</tr>

					${!(is_profile && !user_can_edit) ? `					<tr class="user-comment-shortcuts-wrap">
						<th scope="row">Keyboard Shortcuts</th>
						<td>
							<label for="comment_shortcuts">
								<input type="checkbox" name="comment_shortcuts" id="comment_shortcuts" value="true" ${u.comment_shortcuts === 'true' ? " checked='checked'" : ''} />
								Enable keyboard shortcuts for comment moderation.							</label>
							<a href="https://wordpress.org/documentation/article/keyboard-shortcuts-classic-editor/#keyboard-shortcuts-for-comments">Documentation on Keyboard Shortcuts</a>						</td>
					</tr>
					` : ''}
					<tr class="show-admin-bar user-admin-bar-front-wrap">
						<th scope="row">Toolbar</th>
						<td>
							<label for="admin_bar_front">
								<input name="admin_bar_front" type="checkbox" id="admin_bar_front" value="1"${u.show_admin_bar_front === 'true' ? " checked='checked'" : ''} />
								Show Toolbar when viewing site							</label><br />
						</td>
					</tr>

					${(await user_can(wp, profile_user, 'upload_files')) ? `					<tr class="user-infinite-scrolling-wrap">
						<th scope="row">Infinite Scrolling</th>
						<td>
							<label for="infinite_scrolling"><input name="infinite_scrolling" type="checkbox" id="infinite_scrolling" value="false" ${u.infinite_scrolling === 'false' ? " checked='checked'" : ''} />
								Disable infinite scrolling in the Media Library grid view							</label>
						</td>
					</tr>
					` : ''}

					${(await current_user_can(wp, 'install_languages')) ? `										<tr class="user-language-wrap">
						<th scope="row">
														<label for="locale">Language<span class="dashicons dashicons-translation" aria-hidden="true"></span></label>
						</th>
						<td>
							${wp_dropdown_languages({ name: 'locale', id: 'locale', selected: u.locale === 'en_US' ? '' : 'site-default', show_available_translations: true, show_option_site_default: true })}						</td>
					</tr>
					` : ''}
									</table>


				<h2>Name</h2>

				<table class="form-table" role="presentation">
					<tr class="user-user-login-wrap">
						<th><label for="user_login">Username</label></th>
						<td><input type="text" name="user_login" id="user_login" aria-describedby="user-login-description" value="${esc_attr(u.user_login)}" readonly="readonly" class="regular-text ltr" /> <span class="description" id="user-login-description">Usernames cannot be changed.</span></td>
					</tr>

					${role_row}

					<tr class="user-first-name-wrap">
						<th><label for="first_name">First Name</label></th>
						<td>
													<input type="text" name="first_name" id="first_name" value="${esc_attr(u.first_name)}"${ac('given-name')} class="regular-text" />
												</td>
					</tr>

					<tr class="user-last-name-wrap">
						<th><label for="last_name">Last Name</label></th>
						<td>
													<input type="text" name="last_name" id="last_name" value="${esc_attr(u.last_name)}"${ac('family-name')} class="regular-text" />
												</td>
					</tr>

					<tr class="user-nickname-wrap">
						<th><label for="nickname">Nickname <span class="description">(required)</span></label></th>
						<td>
													<input type="text" name="nickname" id="nickname" value="${esc_attr(u.nickname)}"${ac('nickname')} class="regular-text" />
												</td>
					</tr>

					<tr class="user-display-name-wrap">
						<th>
							<label for="display_name">Display name publicly as</label>
						</th>
						<td>
							<select name="display_name" id="display_name">
																									${display_options}
															</select>
						</td>
					</tr>
				</table>

				<h2>Contact Info</h2>

				<table class="form-table" role="presentation">
					<tr class="user-email-wrap">
						<th><label for="email">Email <span class="description">(required)</span></label></th>
						<td>
							${email_row}${pending_inline}
													</td>
					</tr>

					<tr class="user-url-wrap">
						<th><label for="url">Website</label></th>
						<td><input type="url" name="url" id="url" value="${esc_attr(u.user_url)}" class="regular-text code" /></td>
					</tr>

									</table>

				<h2>${is_profile ? 'About Yourself' : 'About the user'}</h2>

				<table class="form-table" role="presentation">
					<tr class="user-description-wrap">
						<th><label for="description">Biographical Info</label></th>
						<td><textarea name="description" id="description" rows="5" cols="30" aria-describedby="description-description">${esc_textarea(u.description)}</textarea>
						<p class="description" id="description-description">Share a little biographical information to fill out your profile. This may be shown publicly.</p></td>
					</tr>

					${avatar}								</table>

						<h2>Account Management</h2>

						<table class="form-table" role="presentation">
							<tr id="password" class="user-pass1-wrap">
								<th><label for="pass1">New Password</label></th>
								<td>
									<input type="hidden" value=" " /><!-- #24364 workaround -->
									<button type="button" class="button wp-generate-pw hide-if-no-js" aria-expanded="false">Set New Password</button>
									<div class="wp-pwd hide-if-js">
										<div class="password-input-wrapper">
											<input type="password" name="pass1" id="pass1" class="regular-text ltr" value="" autocomplete="new-password" spellcheck="false" data-pw="${esc_attr(wp_generate_password(24))}" aria-describedby="pass-strength-result" />
											<div style="display:none" id="pass-strength-result" aria-live="polite"></div>
										</div>
										<button type="button" class="button wp-hide-pw user-new-password-toggle hide-if-no-js" data-toggle="0" aria-label="Hide password">
											<span class="dashicons dashicons-hidden" aria-hidden="true"></span>
											<span class="text">Hide</span>
										</button>
										<button type="button" class="button wp-cancel-pw hide-if-no-js" data-toggle="0" aria-label="Cancel password change">
											<span class="dashicons dashicons-no" aria-hidden="true"></span>
											<span class="text">Cancel</span>
										</button>
									</div>
								</td>
							</tr>
							<tr class="user-pass2-wrap hide-if-js">
								<th scope="row"><label for="pass2">Repeat New Password</label></th>
								<td>
								<input type="password" name="pass2" id="pass2" class="regular-text" value="" autocomplete="new-password" spellcheck="false" aria-describedby="pass2-desc" />
																			<p class="description" id="pass2-desc">${is_profile ? 'Type your new password again.' : 'Type the new password again.'}</p>
																	</td>
							</tr>
							<tr class="pw-weak">
								<th>Confirm Password</th>
								<td>
									<label>
										<input type="checkbox" name="pw_weak" class="pw-checkbox" />
										<span id="pw-weak-text-label">Confirm use of weak password</span>
									</label>
								</td>
							</tr>

							${reset_row}
							${session_row}						</table>

											<div class="application-passwords hide-if-no-js" id="application-passwords-section">
							<h2>Application Passwords</h2>
							<p>Application passwords allow authentication via non-interactive systems, such as XML-RPC or the REST API, without providing your actual password. Application passwords can be easily revoked. They cannot be used for traditional logins to your website.</p>
															<p>The application password feature requires HTTPS, which is not enabled on this site.</p>
								<p>
									If this is a local website, you can <a href="https://developer.wordpress.org/apis/wp-config-php/#wp-environment-type">set the environment type</a> as <code>local</code> to enable application passwords.								</p>
													</div>




				<input type="hidden" name="action" value="update" />
				<input type="hidden" name="user_id" id="user_id" value="${esc_attr(String(user_id))}" />

				<p class="submit"><input type="submit" name="submit" id="submit" class="button button-primary" value="${is_profile ? 'Update Profile' : 'Update User'}"  /></p>
			</form>
		</div>
		<script>
	if (window.location.hash == '#password') {
		document.getElementById('pass1').focus();
	}
</script>

<script>
	jQuery( function( $ ) {
		var languageSelect = $( '#locale' );
		$( 'form' ).on( 'submit', function() {
			/*
			 * Don't show a spinner for English and installed languages,
			 * as there is nothing to download.
			 */
			if ( ! languageSelect.find( 'option:selected' ).data( 'installed' ) ) {
				$( '#submit', this ).after( '<span class="spinner language-install-spinner is-active" />' );
			}
		});
	} );
</script>

`;
	return admin_page(wp, {
		title, hook_suffix: is_profile ? 'profile.php' : 'user-edit.php', screen_id: is_profile ? 'profile' : 'user-edit',
		parent_file: can_edit_users ? 'users.php' : 'profile.php', submenu_file: can_edit_users && !is_profile ? 'users.php' : 'profile.php',
		scripts: ['user-profile'], styles: [],
		screen: { help_tabs: [{ id: 'overview', title: 'Overview', content: PROFILE_HELP }], help_sidebar: HELP_SIDEBAR, nonce: '' },
		view_link: is_profile ? undefined : ['View User', get_author_posts_url(wp, u)],
		body,
	});
}
