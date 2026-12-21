// ← wp-admin/includes/class-wp-users-list-table.php: the Users list.
import { esc_attr, esc_html } from '../../html';
import type { WP } from '../../wp-settings';
import { current_user_can } from '../../wp-includes/capabilities';
import { get_avatar } from '../../wp-includes/admin-bar';
import { esc_url } from '../../wp-includes/formatting';
import { add_query_arg } from '../../wp-includes/functions';
import { get_author_posts_url } from '../../wp-includes/link-template';
import { wp_create_nonce } from '../../wp-includes/pluggable';
import { count_many_users_posts, count_users, get_edit_user_link, get_user_meta, get_users, wp_dropdown_roles, wp_roles, type UserRow } from '../../wp-includes/user';
import { WP_List_Table, type Sortable, type View } from './class-wp-list-table';

// @ports wp-admin/includes/class-wp-users-list-table.php WP_Users_List_Table 7.2 (single site)
export class WP_Users_List_Table extends WP_List_Table<UserRow> {
	private role = '';
	private hidden: string[] = [];
	private roles: Record<string, { name: string }> = {};
	private counts: Awaited<ReturnType<typeof count_users>> = { total_users: 0, avail_roles: {} };
	private posts = new Map<number, number>();
	private avatars = new Map<number, string>();
	private roles_dropdown = '';
	private can = { list_users: false, edit_users: false, delete_users: false, promote_users: false };

	constructor(wp: WP) {
		super(wp, { plural: 'users', singular: 'user', screen: 'users' });
	}

	// @ports wp-admin/includes/class-wp-users-list-table.php WP_Users_List_Table::prepare_items 7.2
	async prepare_items() {
		const wp = this.wp, get = (k: string) => wp.url.searchParams.get(k) ?? '';
		for (const cap of Object.keys(this.can) as (keyof typeof this.can)[]) this.can[cap] = await current_user_can(wp, cap);
		this.hidden = Object.values((await get_user_meta(wp.db, wp.user!.ID, 'manageuserscolumnshidden')) || {}) as string[];
		const per_page = Number(await get_user_meta(wp.db, wp.user!.ID, 'users_per_page')) || 20;
		const search = get('s').trim();
		this.role = get('role');
		this.roles = await wp_roles(wp);
		this.counts = await count_users(wp);
		const paged = Math.max(1, Number(get('paged')) || 1);
		let include: number[] | undefined;
		if (this.role === 'none') {
			// wp_get_users_with_no_role
			const { users } = await get_users(wp);
			include = users.filter(u => !u.roles.some(r => this.roles[r])).map(u => u.ID);
		}
		const { users, total } = await get_users(wp, {
			number: per_page, offset: (paged - 1) * per_page, role: this.role === 'none' ? undefined : this.role || undefined, include,
			search: search ? `*${search}*` : '', orderby: get('orderby') || undefined, order: get('order') || undefined,
		});
		this.items = users;
		this.set_pagination_args(total, per_page);
		this.posts = await count_many_users_posts(wp, users.map(u => u.ID));
		for (const u of users) this.avatars.set(u.ID, await get_avatar(wp, u.user_email, 32));
		this.roles_dropdown = await wp_dropdown_roles(wp);
	}

	protected no_items() { return 'No users found.'; }
	protected get_hidden_columns() { return this.hidden; }
	protected get_default_primary_column_name() { return 'username'; }
	protected get_table_classes() { return ['widefat', 'fixed', 'striped', 'table-view-list', 'users']; }

	// @ports wp-admin/includes/class-wp-users-list-table.php WP_Users_List_Table::get_views 7.2
	get_views(): Record<string, View> {
		const views: Record<string, View> = { all: { url: 'users.php', label: `All <span class="count">(${this.counts.total_users})</span>`, current: !this.role } };
		for (const [role, { name }] of Object.entries(this.roles)) {
			const n = this.counts.avail_roles[role];
			if (!n) continue;
			views[role] = { url: esc_url(add_query_arg({ role }, 'users.php')), label: `${name} <span class="count">(${n})</span>`, current: role === this.role };
		}
		if (this.counts.avail_roles.none) views.none = { url: esc_url(add_query_arg({ role: 'none' }, 'users.php')), label: `No role <span class="count">(${this.counts.avail_roles.none})</span>`, current: this.role === 'none' };
		return views;
	}

	// @ports wp-admin/includes/class-wp-users-list-table.php WP_Users_List_Table::get_bulk_actions 7.2
	protected get_bulk_actions() {
		const actions: Record<string, string> = {};
		if (this.can.delete_users) actions.delete = 'Delete';
		if (this.can.edit_users) actions.resetpassword = 'Send password reset';
		return actions;
	}

	// @ports wp-admin/includes/class-wp-users-list-table.php WP_Users_List_Table::extra_tablenav 7.2
	protected extra_tablenav(which: 'top' | 'bottom') {
		const id = which === 'bottom' ? 'new_role2' : 'new_role', button = which === 'bottom' ? 'changeit2' : 'changeit';
		const change = this.can.promote_users && this.has_items() ? `<label class="screen-reader-text" for="${id}">
			Change role to&hellip;		</label>
		<select name="${id}" id="${id}">
			<option value="">Change role to&hellip;</option>
			${this.roles_dropdown}			<option value="none">&mdash; No role for this site &mdash;</option>
		</select>
			<input type="submit" name="${button}" id="${button}" class="button" value="Change"  />` : '';
		return `	<div class="alignleft actions">
				${change}		</div>
		`;
	}

	// @ports wp-admin/includes/class-wp-users-list-table.php WP_Users_List_Table::get_columns 7.2
	get_columns() {
		return { cb: '<input type="checkbox" />', username: 'Username', name: 'Name', email: 'Email', role: 'Role', posts: 'Posts' };
	}

	// @ports wp-admin/includes/class-wp-users-list-table.php WP_Users_List_Table::get_sortable_columns 7.2
	protected get_sortable_columns(): Record<string, Sortable> {
		return { username: ['login', false, 'Username', 'Table ordered by Username.', 'asc'], email: ['email', false, 'E-mail', 'Table ordered by E-mail.'] };
	}

	// @ports wp-admin/includes/class-wp-users-list-table.php WP_Users_List_Table::display_rows 7.2
	protected display_rows(): string {
		return this.items.map(u => '\n\t' + this.single_row(u)).join('');
	}

	// @ports wp-admin/includes/class-wp-users-list-table.php WP_Users_List_Table::single_row 7.2
	protected single_row(user: UserRow): string {
		const wp = this.wp, me = wp.user!.ID;
		const role_list: Record<string, string> = {};
		for (const r of user.roles) if (this.roles[r]) role_list[r] = this.roles[r].name;
		if (!Object.keys(role_list).length) role_list.none = 'None';
		const actions: Record<string, string> = {};
		const nonce = wp_create_nonce(wp, 'bulk-users');
		const edit_link = esc_url(add_query_arg({ wp_http_referer: wp.url.pathname + wp.url.search }, get_edit_user_link(wp, user.ID)));
		// edit_user: admins (edit_users) can edit anyone, everyone can edit themselves.
		const can_edit = this.can.edit_users || user.ID === me;
		let edit = `<strong>${esc_html(user.user_login)}</strong>`;
		let checkbox = '';
		if (this.can.list_users) {
			if (can_edit) {
				edit = `<strong><a href="${edit_link}">${esc_html(user.user_login)}</a></strong><br />`;
				actions.edit = `<a href="${edit_link}">Edit</a>`;
			} else edit = `<strong>${esc_html(user.user_login)}</strong><br />`;
			if (me !== user.ID && this.can.delete_users) actions.delete = `<a class='submitdelete' href='users.php?action=delete&amp;user=${user.ID}&amp;_wpnonce=${nonce}'>Delete</a>`;
			actions.view = `<a href="${esc_url(get_author_posts_url(wp, user))}" aria-label="${esc_attr(`View posts by ${user.display_name}`)}">View</a>`;
			if (me !== user.ID && can_edit) actions.resetpassword = `<a class='resetpassword' href='users.php?action=resetpassword&amp;users=${user.ID}&amp;_wpnonce=${nonce}'>Send password reset</a>`;
			checkbox = `<input type="checkbox" name="users[]" id="user_${user.ID}" class="${esc_attr(Object.keys(role_list).join(' '))}" value="${user.ID}" /><label for="user_${user.ID}"><span class="screen-reader-text">Select ${esc_html(user.user_login)}</span></label>`;
		}
		const [columns, hidden, , primary] = this.get_column_info();
		let row = `<tr id='user-${user.ID}'>`;
		for (const [name, label] of Object.entries(columns)) {
			let classes = `${name} column-${name}`;
			if (primary === name) classes += ' has-row-actions column-primary';
			if (name === 'posts') classes += ' num';
			if (hidden.includes(name)) classes += ' hidden';
			const attributes = `class='${classes}' data-colname="${esc_attr(label)}"`;
			if (name === 'cb') { row += `<td class='check-column'>${checkbox}</td>`; continue; }
			const tag = primary === name ? 'th' : 'td';
			row += `<${tag} ${attributes}${primary === name ? ` scope="row" aria-label="${esc_attr(user.user_login)}"` : ''}>`;
			switch (name) {
				case 'username': row += `${this.avatars.get(user.ID)} ${edit}`; break;
				case 'name': row += user.first_name && user.last_name ? `${user.first_name} ${user.last_name}` : user.first_name || user.last_name || '<span aria-hidden="true">&#8212;</span><span class="screen-reader-text">Unknown</span>'; break;
				case 'email': row += `<a href='${esc_url(`mailto:${user.user_email}`)}'>${user.user_email}</a>`; break;
				case 'role': row += esc_html(Object.values(role_list).join(', ')); break;
				case 'posts': {
					const n = this.posts.get(user.ID) ?? 0;
					row += n > 0 ? `<a href="edit.php?author=${user.ID}" class="edit"><span aria-hidden="true">${n}</span><span class="screen-reader-text">${n === 1 ? '1 post by this author' : `${n.toLocaleString('en-US')} posts by this author`}</span></a>` : '0';
					break;
				}
			}
			if (primary === name) row += this.row_actions(actions);
			row += `</${tag}>`;
		}
		return `${row}</tr>`;
	}
}
