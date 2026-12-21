// ← wp-admin/users.php: the Users list, its role changes, password resets and the Delete Users screen.
import { esc_attr, esc_html, html as h } from '../html';
import { current_user_can } from '../wp-includes/capabilities';
import { esc_url } from '../wp-includes/formatting';
import { add_query_arg, remove_query_arg, wp_die, wp_nonce_ays } from '../wp-includes/functions';
import { wp_create_nonce, wp_verify_nonce } from '../wp-includes/pluggable';
import { get_editable_roles, get_user_by, get_user_meta, get_users, retrieve_password, set_role, wp_delete_user } from '../wp-includes/user';
import { admin_url, type WP } from '../wp-settings';
import { admin_page } from './admin-header';
import { request_fields, type Fields } from './edit-tags';
import { WP_Users_List_Table } from './includes/class-wp-users-list-table';
import { wp_redirect } from './post';

const HELP_TABS = [
	{ id: 'overview', title: 'Overview', content: '<p>This screen lists all the existing users for your site. Each user has one of five defined roles as set by the site admin: Site Administrator, Editor, Author, Contributor, or Subscriber. Users with roles other than Administrator will see fewer options in the dashboard navigation when they are logged in, based on their role.</p><p>To add a new user for your site, click the Add User button at the top of the screen or Add User in the Users menu section.</p>' },
	{ id: 'screen-content', title: 'Screen Content', content: '<p>You can customize the display of this screen in a number of ways:</p><ul><li>You can hide/display columns based on your needs and decide how many users to list per screen using the Screen Options tab.</li><li>You can filter the list of users by User Role using the text links above the users list to show All, Administrator, Editor, Author, Contributor, or Subscriber. The default view is to show all users. Unused User Roles are not listed.</li><li>You can view all posts made by a user by clicking on the number under the Posts column.</li></ul>' },
	{ id: 'action-links', title: 'Available Actions', content: '<p>Hovering over a row in the users list will display action links that allow you to manage users. You can perform the following actions:</p><ul><li><strong>Edit</strong> takes you to the editable profile screen for that user. You can also reach that screen by clicking on the username.</li><li><strong>Delete</strong> brings you to the Delete Users screen for confirmation, where you can permanently remove a user from your site and delete their content. You can also delete multiple users at once by using bulk actions.</li><li><strong>View</strong> takes you to a public author archive which lists all the posts published by the user.</li><li><strong>Send password reset</strong> sends the user an email with a link to set a new password.</li></ul>' },
];
const HELP_SIDEBAR = '<p><strong>For more information:</strong></p><p><a href="https://wordpress.org/documentation/article/users-screen/">Documentation on Managing Users</a></p><p><a href="https://wordpress.org/documentation/article/roles-and-capabilities/">Descriptions of Roles and Capabilities</a></p><p><a href="https://wordpress.org/support/forums/">Support forums</a></p>';

const notice = (message: string, cls = 'updated') => `<div id="message" class="${cls} notice is-dismissible"><p>${message}</p></div>`;

// @ports wp-admin/includes/class-wp-screen.php WP_Screen::render_screen_options 7.2 (columns, per page)
function screen_options(hidden: string[], per_page: number): string {
	const cols = [['email', 'Email'], ['role', 'Role'], ['posts', 'Posts']];
	return `		<fieldset class="metabox-prefs">
		<legend>Columns</legend>
		${cols.map(([k, label]) => `<label><input class="hide-column-tog" name="${k}-hide" type="checkbox" id="${k}-hide" value="${k}"${hidden.includes(k) ? '' : " checked='checked'"} />${label}</label>\n`).join('')}		</fieldset>
				<fieldset class="screen-options">
		<legend>Pagination</legend>
							<label for="users_per_page">Number of items per page:</label>
				<input type="number" step="1" min="1" max="999" class="screen-per-page small-text" name="wp_screen_options[value]"
					id="users_per_page"
					value="${per_page}" />
							<input type="hidden" name="wp_screen_options[option]" value="users_per_page" />
		</fieldset>
		<p class="submit"><input type="submit" name="screen-options-apply" id="screen-options-apply" class="button button-primary" value="Apply"  /></p>
`;
}

// The notices after an action (?update=…).
function messages(wp: WP): string {
	const q = wp.url.searchParams;
	const count = Number(q.get('delete_count')) || 0;
	switch (q.get('update')) {
		case 'del': case 'del_many': return notice(count === 1 ? 'User deleted.' : `${count} users deleted.`);
		case 'add': {
			const id = Number(q.get('id')) || 0;
			const edit = id ? ` <a href="${esc_url(add_query_arg({ wp_http_referer: wp.url.pathname + wp.url.search }, admin_url(wp, `user-edit.php?user_id=${id}`)))}">Edit user</a>` : '';
			return notice(`New user created.${edit}`);
		}
		case 'resetpassword': {
			const n = Number(q.get('reset_count')) || 0;
			return notice(n === 1 ? 'Password reset link sent.' : `Password reset links sent to ${n} users.`);
		}
		case 'promote': return notice('Changed roles.');
		case 'err_admin_role': return notice('You cannot change your own role to one that does not allow managing other users. Your role was not changed.', 'error')
			+ (count > 0 ? notice('Other user roles have been changed.') : '');
		case 'err_admin_del': return notice('You cannot delete the current user.', 'error') + (count > 0 ? notice('Other users have been deleted.') : '');
		case 'err_missing_reassign': return notice('Users could not be deleted because no user was selected for content reassignment.', 'error') + (count > 0 ? notice('Other users have been deleted.') : '');
	}
	return '';
}

// The ids posted as users[] (or one as user=).
const user_ids = (r: Fields) => [...r.all('users[]'), ...r.all('users')].map(Number).filter(Boolean);
// delete_option[3]=reassign → { 3: 'reassign' } (and reassign_user[3]).
function keyed(form: FormData | null, name: string): Record<number, string> {
	const out: Record<number, string> = {};
	for (const [k, v] of form?.entries() ?? []) {
		const m = k.match(new RegExp(`^${name}\\[(\\d+)\\]$`));
		if (m) out[Number(m[1])] = String(v);
	}
	return out;
}

// @ports wp-admin/users.php 7.2 (the Delete Users confirmation)
async function delete_screen(wp: WP, r: Fields, ids: number[]): Promise<Response> {
	const me = wp.user!.ID;
	const deleting = ids.filter(id => id !== me);
	const others = (await get_users(wp, { exclude: deleting, orderby: 'display_name' })).users;
	let go_delete = 0;
	const items: string[] = [];
	for (const id of ids) {
		const user = await get_user_by(wp.db, 'id', id);
		if (!user) continue;
		if (id === me) { items.push(`<li>ID #${id}: ${esc_html(user.user_login)} <strong>The current user will not be deleted.</strong></li>\n`); continue; }
		const has_content = !!(await wp.db.prepare('SELECT ID FROM wp_posts WHERE post_author = ? LIMIT 1').bind(id).first())
			|| !!(await wp.db.prepare('SELECT link_id FROM wp_links WHERE link_owner = ? LIMIT 1').bind(id).first());
		let li = `<li><input type="hidden" name="users[]" value="${esc_attr(String(id))}" />`;
		if (!has_content) {
			li += `					<input type="hidden" name="delete_option[${id}]" value="delete" required />
					<p>
					<strong>${esc_html(user.user_login)}</strong> (ID #${id}): This user does not have any content.					</p>
					`;
		} else {
			// @ports wp-includes/user.php wp_dropdown_users 7.2 (display_name_with_login, show_option_none)
			const options = others.map(u => `\t<option value='${u.ID}'>${esc_html(u.display_name)} (${esc_html(u.user_login)})</option>\n`).join('');
			li += `					<fieldset>
					<legend>
					<strong>${esc_html(user.user_login)}</strong> (ID #${id}): What should be done with the content owned by this user?					</legend>

					<ul>
						<li>
							<input type="radio" id="delete_option_${id}" name="delete_option[${id}]" value="delete" required />
							<label for="delete_option_${id}">Delete all content.</label>
						</li>
						<li>
							<input type="radio" id="reassign_option_${id}" name="delete_option[${id}]" value="reassign" required />
							<label for="reassign_option_${id}">Attribute all content to another user.</label>

							<label for="reassign_user_${id}" class="screen-reader-text">Select a user to attribute the content to.</label>
							<select name='reassign_user[${id}]' id='reassign_user_${id}' class=''>
	<option value=''>Select a user</option>
${options}</select>						</li>
					</ul>
					</fieldset>
					`;
		}
		items.push(`${li}</li>\n`);
		go_delete++;
	}
	const referer_field = r.has('wp_http_referer') ? `<input type="hidden" name="wp_http_referer" value="${esc_attr(remove_query_arg(['wp_http_referer', 'updated', 'delete_count'], r.get('wp_http_referer') ?? ''))}" />` : '';
	const error = r.has('error') ? '<div class="notice error"><p><strong>Error:</strong> Please select an option.</p></div>' : '';
	const body = `		<form method="post" name="updateusers" id="updateusers" class="delete-and-reassign-users-form">
		<input type="hidden" id="_wpnonce" name="_wpnonce" value="${wp_create_nonce(wp, 'delete-users')}" /><input type="hidden" name="_wp_http_referer" value="${esc_url(remove_query_arg(['_wp_http_referer'], wp.url.pathname + wp.url.search))}" />		${referer_field}
		<div class="wrap">
		<h1>Delete Users</h1>

		${error}
		${ids.length === 1 ? '			<p>You have specified this user for deletion:</p>' : '			<p>You have specified these users for deletion:</p>'}

		<ul>
		${items.join('')}		</ul>

		${go_delete ? `			<input type="hidden" name="action" value="dodelete" />
			<p class="submit"><input type="submit" name="submit" id="submit" class="button button-primary" value="Confirm Deletion"  /></p>
		` : '			<p>There are no valid users selected for deletion.</p>\n		'}		</div><!-- .wrap -->
		</form><!-- #updateusers -->
		`;
	return page(wp, body);
}

const page = (wp: WP, body: string, options?: string) => admin_page(wp, {
	title: 'Users', hook_suffix: 'users.php', screen_id: 'users', parent_file: 'users.php', submenu_file: 'users.php',
	scripts: [], styles: [],
	screen: { help_tabs: HELP_TABS, help_sidebar: HELP_SIDEBAR, options, nonce: wp_create_nonce(wp, 'screen-options-nonce') },
	body,
});

// @ports wp-admin/users.php 7.2 (single site: no remove/doremove)
export async function users_php(wp: WP, form: FormData | null): Promise<Response> {
	if (!(await current_user_can(wp, 'list_users'))) return wp_die(h`<h1>You need a higher level of permission.</h1><p>Sorry, you are not allowed to list users.</p>`, '', 403);
	const r = request_fields(wp, form);
	const me = wp.user!.ID;
	const has_request = [...wp.url.searchParams.keys()].length > 0 || !!form;
	const redirect = !has_request ? '' : r.has('wp_http_referer') ? remove_query_arg(['wp_http_referer', 'updated', 'delete_count'], r.get('wp_http_referer') ?? '') : 'users.php';
	const pick = (k: string) => (r.get(k) && r.get(k) !== '-1' ? r.get(k)! : '');
	const action = r.has('changeit') ? 'promote' : pick('action') || pick('action2');
	const verify = (action_name: string) => wp_verify_nonce(wp, r.get('_wpnonce'), action_name);
	switch (action) {
		case 'promote': {
			if (!verify('bulk-users')) return wp_nonce_ays(wp, 'bulk-users');
			if (!(await current_user_can(wp, 'promote_users'))) return wp_die(h`Sorry, you are not allowed to edit this user.`, '', 403);
			const ids = user_ids(r);
			if (!ids.length) return wp_redirect(wp, redirect);
			const roles = await get_editable_roles(wp);
			let role = r.get('new_role') ?? '';
			if (!role || (role !== 'none' && !roles[role])) return wp_die(h`Sorry, you are not allowed to give users that role.`, '', 403);
			if (role === 'none') role = '';
			let update = 'promote';
			for (const id of ids) {
				if (id === me) {
					if (role === '') return wp_die(h`Sorry, you cannot remove your own role.`, '', 403);
					if (!roles[role]?.capabilities.promote_users) update = 'err_admin_role';
					continue;
				}
				await set_role(wp, id, role);
			}
			return wp_redirect(wp, add_query_arg({ update }, redirect));
		}
		case 'dodelete': {
			if (!verify('delete-users')) return wp_nonce_ays(wp, 'delete-users');
			const ids = user_ids(r);
			if (!ids.length) return wp_redirect(wp, redirect);
			const options = keyed(form, 'delete_option'), reassign = keyed(form, 'reassign_user');
			if (!Object.keys(options).length) {
				return wp_redirect(wp, admin_url(wp, `users.php?action=delete&users[]=${ids.join('&users[]=')}&error=true&_wpnonce=${wp_create_nonce(wp, 'bulk-users')}`));
			}
			if (!(await current_user_can(wp, 'delete_users'))) return wp_die(h`Sorry, you are not allowed to delete users.`, '', 403);
			let update = 'del', delete_count = 0;
			for (const id of ids) {
				if (id === me) { update = 'err_admin_del'; continue; }
				if (options[id] === 'reassign' && !reassign[id]) { update = 'err_missing_reassign'; continue; }
				if (options[id] === 'delete') await wp_delete_user(wp, id);
				else if (options[id] === 'reassign') await wp_delete_user(wp, id, Number(reassign[id]));
				delete_count++;
			}
			return wp_redirect(wp, add_query_arg({ delete_count, update }, redirect));
		}
		case 'resetpassword': {
			if (!verify('bulk-users')) return wp_nonce_ays(wp, 'bulk-users');
			const ids = user_ids(r);
			if (!ids.length) return wp_redirect(wp, redirect);
			let reset_count = 0;
			for (const id of ids) {
				if (!(await current_user_can(wp, 'edit_users')) && id !== me) return wp_die(h`Sorry, you are not allowed to edit this user.`);
				if (id === me) continue;
				const user = await get_user_by(wp.db, 'id', id);
				if (user && !(await retrieve_password(wp, user.user_login)).length) reset_count++;
			}
			return wp_redirect(wp, add_query_arg({ reset_count, update: 'resetpassword' }, redirect));
		}
		case 'delete': {
			if (!verify('bulk-users')) return wp_nonce_ays(wp, 'bulk-users');
			const ids = user_ids(r).length ? user_ids(r) : r.get('user') ? [Number(r.get('user'))] : [];
			if (!ids.length) return wp_redirect(wp, redirect);
			return delete_screen(wp, r, ids);
		}
	}
	if (wp.url.searchParams.get('_wp_http_referer')) return wp_redirect(wp, remove_query_arg(['_wp_http_referer', '_wpnonce'], wp.url.pathname + wp.url.search));

	const table = new WP_Users_List_Table(wp);
	await table.prepare_items();
	const total_pages = table.get_pagination_arg('total_pages');
	if ((Number(r.get('paged')) || 1) > total_pages && total_pages > 0) return wp_redirect(wp, add_query_arg({ paged: total_pages }, wp.url.pathname + wp.url.search));
	const s = wp.url.searchParams.get('s') ?? '';
	const role = wp.url.searchParams.get('role');
	const hidden = Object.values((await get_user_meta(wp.db, me, 'manageuserscolumnshidden')) || {}) as string[];
	const per_page = Number(await get_user_meta(wp.db, me, 'users_per_page')) || 20;
	const body = `${messages(wp)}		<div class="wrap">
		<h1 class="wp-heading-inline">
			Users		</h1>

		${(await current_user_can(wp, 'create_users')) ? `<a href="${admin_url(wp, 'user-new.php')}" class="page-title-action">Add User</a>` : ''}${s ? `<span class="subtitle">Search results for: <strong>${esc_html(s)}</strong></span>` : ''}
		<hr class="wp-header-end">

		${table.views(table.get_views(), 'Filter users list')}
		<form method="get">

		${table.search_box('Search Users', 'user')}
		${role ? `<input type="hidden" name="role" value="${esc_attr(role)}" />` : ''}
		${table.display(wp_create_nonce(wp, 'bulk-users'), 'Users list')}
		</form>

		<div class="clear"></div>
		</div><!-- .wrap -->
		`;
	return page(wp, body, screen_options(hidden, per_page));
}
