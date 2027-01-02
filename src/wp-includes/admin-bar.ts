// ← wp-includes/admin-bar.php and class-wp-admin-bar.php: the toolbar at the top of every admin page.
// Nodes are added like WordPress does (add_node with parent / group), then bound into groups and rendered.
import { get_attachment_link } from './link-template';
import { wp_get_loading_optimization_attributes } from './media';
import { createHash } from 'node:crypto';
import { esc_url } from './formatting';
import { brand } from '../brand';
import { esc_attr, esc_html } from '../html';
import type { WP } from '../wp-settings';
import { admin_url, home_url } from '../wp-settings';
import { can_post, current_user_can } from './capabilities';
import { wp_get_icon, wp_is_valid_icon_name } from './icons';
import { get_permalink, get_edit_post_link, get_preview_post_link, type PostRow } from './link-template';
import { get_option } from './option';
import { wp_create_nonce } from './pluggable';
import { current_theme_supports } from './theme';
import { do_action } from './plugin';
import { get_post_type_object, theme_post_types } from './post';
import { wp_is_block_theme } from '../wp-content/themes';
import { CUSTOMIZE_SUPPORT } from '../wp-admin/admin-header';

type Meta = { class?: string; menu_title?: string; html?: string; onclick?: string; target?: string; title?: string; tabindex?: number };
type NodeArgs = { id: string; title?: string | false; parent?: string | false; href?: string | false; group?: boolean; icon?: string | false; meta?: Meta };
type Node = Required<Omit<NodeArgs, 'group'>> & { type: 'item' | 'group' | 'container'; children: Node[]; meta: Meta };

// @ports wp-includes/class-wp-admin-bar.php WP_Admin_Bar 7.2
export class WP_Admin_Bar {
	private nodes = new Map<string, NodeArgs>();

	add_node(args: NodeArgs) {
		const prev = this.nodes.get(args.id);
		this.nodes.set(args.id, { ...prev, ...args, meta: { ...prev?.meta, ...args.meta } });
	}
	add_menu(args: NodeArgs) { this.add_node(args); }
	add_group(args: NodeArgs) { this.add_node({ ...args, group: true }); }
	// @ports wp-includes/class-wp-admin-bar.php WP_Admin_Bar::remove_node 7.2
	remove_node(id: string) { this.nodes.delete(id); }
	remove_menu(id: string) { this.remove_node(id); }

	// @ports wp-includes/class-wp-admin-bar.php WP_Admin_Bar::_bind 7.2
	private bind(): Node {
		const all = new Map<string, Node>();
		const make = (a: NodeArgs): Node => ({
			id: a.id, title: a.title ?? false, parent: a.parent || 'root', href: a.href ?? false, icon: a.icon ?? false,
			meta: { ...a.meta }, type: a.group ? 'group' : 'item', children: [],
		});
		all.set('root', { ...make({ id: 'root', group: false }), parent: false });
		for (const a of this.nodes.values()) all.set(a.id, make(a));
		for (const node of [...all.values()]) { // groups created below are not visited again
			if (node.id === 'root') continue;
			let parent = all.get(node.parent as string);
			if (!parent) continue;
			const group_class = node.parent === 'root' ? 'ab-top-menu' : 'ab-submenu';
			if (node.type === 'group') node.meta.class = node.meta.class ? `${node.meta.class} ${group_class}` : group_class;
			if (parent.type === 'item' && node.type === 'item') {
				const default_id = `${parent.id}-default`;
				let def = all.get(default_id);
				if (!def) {
					def = { ...make({ id: default_id, parent: parent.id, group: true, meta: { class: group_class } }), title: false, href: false };
					all.set(default_id, def);
					parent.children.push(def);
				}
				parent = def;
			}
			node.parent = parent.id;
			parent.children.push(node);
		}
		return all.get('root')!;
	}

	// @ports wp-includes/class-wp-admin-bar.php WP_Admin_Bar::_render 7.2
	// On the site the toolbar comes first in the body (wp_body_open), so it starts with a link past it.
	render(front = false): string {
		const root = this.bind();
		const skip = front ? '\t\t\t\t\t\t\t<a class="screen-reader-shortcut" href="#wp-toolbar-skip-target">Skip toolbar</a>\n' : '';
		const target = front ? '\t\t\t\t\t\t\t<div id="wp-toolbar-skip-target"></div>\n' : '';
		return `<div id="wpadminbar" class="nojq nojs">
${skip}						<div class="quicklinks" id="wp-toolbar" role="navigation" aria-label="Toolbar">
				${root.children.map(g => this.render_group(g)).join('')}			</div>
${target}					</div>
`;
	}

	// @ports wp-includes/class-wp-admin-bar.php WP_Admin_Bar::_render_group 7.2
	private render_group(node: Node, menu_title: string | false = false): string {
		if (node.type !== 'group' || !node.children.length) return '';
		const cls = node.meta.class ? ` class="${esc_attr(node.meta.class.trim())}"` : '';
		const label = menu_title ? ` aria-label='${esc_attr(menu_title)}'` : '';
		return `<ul role='menu'${label} id='${esc_attr(`wp-admin-bar-${node.id}`)}'${cls}>${node.children.map(i => this.render_item(i)).join('')}</ul>`;
	}

	// @ports wp-includes/class-wp-admin-bar.php WP_Admin_Bar::_render_item 7.2
	private render_item(node: Node): string {
		if (node.type !== 'item') return '';
		const is_parent = node.children.length > 0;
		const top = node.parent === 'root-default' || node.parent === 'top-secondary';
		let aria = node.meta.tabindex !== undefined ? ` tabindex="${node.meta.tabindex}"` : '';
		aria += ' role="menuitem"';
		let menuclass = '';
		if (is_parent) { menuclass = 'menupop '; aria += ' aria-expanded="false"'; }
		if (node.meta.class) menuclass += node.meta.class;
		const arrow = !top && is_parent ? '<span class="wp-admin-bar-arrow" aria-hidden="true"></span>' : '';
		const cls = menuclass ? ` class="${esc_attr(menuclass.trim())}"` : '';
		const icon = node.icon && wp_is_valid_icon_name(node.icon) ? _wp_admin_bar_icon(node.icon) : '';
		const attrs = (['onclick', 'target', 'title'] as const).filter(k => node.meta[k]).map(k => ` ${k}='${esc_attr(String(node.meta[k]))}'`).join('');
		let out = `<li role='group' id='${esc_attr(`wp-admin-bar-${node.id}`)}'${cls}>`;
		out += node.href ? `<a class='ab-item'${aria} href='${esc_url(node.href)}'${attrs}>` : `<div class="ab-item ab-empty-item"${aria}${attrs}>`;
		out += `${arrow}${icon}${node.title || ''}${node.href ? '</a>' : '</div>'}`;
		if (is_parent) out += `<div class="ab-sub-wrapper">${node.children.map(g => this.render_group(g, node.meta.menu_title ?? false)).join('')}</div>`;
		return out + (node.meta.html ?? '') + '</li>';
	}
}

// @ports wp-includes/admin-bar.php _wp_admin_bar_icon 7.2
const _wp_admin_bar_icon = (name: string) => {
	const icon = wp_get_icon(name);
	return icon ? `<span class="ab-icon svg-icon" aria-hidden="true">${icon}</span>` : '';
};

// @ports wp-includes/pluggable.php get_avatar 7.2 (Gravatar, as WordPress builds it)
// @ports wp-includes/link-template.php get_avatar_data 7.2 (default image, force_default, the initials avatar's letters)
export async function get_avatar(wp: WP, email: string, size: number, extra_class = '', alt = '', extra_attr = '', args: { default?: string; force_default?: boolean; name?: string } = {}): Promise<string> {
	const hash = createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
	const chosen = args.default ?? String(await get_option(wp, 'avatar_default', 'mystery'));
	const d = ['mystery', 'mysteryman', 'mm'].includes(chosen) ? 'mm' : chosen === 'gravatar_default' ? '' : chosen;
	const r = String(await get_option(wp, 'avatar_rating', 'G')).toLowerCase();
	let initials = '';
	if (chosen === 'initials') {
		const name = args.name ?? (email.includes('@') ? email.slice(0, email.indexOf('@')).replace(/[._-]/g, ' ') : '');
		if (name) initials = !name.includes(' ') ? [...name].slice(0, 2).join('') : [...name][0] + [...name.slice(name.lastIndexOf(' ') + 1)][0];
	}
	const query = (s: number) => [`s=${s}`, d ? `d=${encodeURIComponent(d)}` : '', args.force_default ? 'f=y' : '', `r=${r}`, initials ? `initials=${encodeURIComponent(initials)}` : ''].filter(Boolean).join('&#038;');
	const url = (s: number) => `https://secure.gravatar.com/avatar/${hash}?${query(s)}`;
	const loading = wp_get_loading_optimization_attributes(wp, 'img', { width: size, height: size }, 'get_avatar');
	// (loading, fetchpriority and decoding as wp_get_loading_optimization_attributes() gives them: none inside the_content, as a
	// Comments module's avatars)
	const attrs = [extra_attr, ...(['lazy', 'eager'].includes(loading.loading ?? '') ? [`loading='${loading.loading}'`] : []),
		...(loading.fetchpriority === 'high' || loading.fetchpriority === 'low' || loading.fetchpriority === 'auto' ? [`fetchpriority='${loading.fetchpriority}'`] : []),
		...(['async', 'sync', 'auto'].includes(loading.decoding ?? '') ? [`decoding='${loading.decoding}'`] : [])].filter(Boolean).join(' ');
	return `<img alt='${esc_attr(alt)}' src='${url(size)}' srcset='${url(size * 2)} 2x' class='avatar avatar-${size} photo${args.force_default ? ' avatar-default' : ''}${extra_class ? ' ' + extra_class : ''}' height='${size}' width='${size}' ${attrs}/>`;
}

// The menus WordPress adds to the toolbar in wp-admin (WP_Admin_Bar::add_menus), in hook order.
// `pending` = comments awaiting moderation.
// `editing` = the post an editor screen shows (not a new one): the toolbar links to it.
// `front` = the public site: its menus link to wp-admin, and Edit links follow the page shown.
export async function wp_admin_bar_render(wp: WP, pending: number, editing?: PostRow, front?: { queried_object: unknown; template_id: string; in_footer?: boolean }, view_link?: [string, string], archive?: [string, string]): Promise<string> {
	let customize_support = false;
	const bar = new WP_Admin_Bar();
	const user = wp.user!;
	const blogname = wp.options.get('blogname') ?? '';

	// @ports wp-includes/admin-bar.php wp_admin_bar_my_account_menu 7.2
	bar.add_group({ parent: 'my-account', id: 'user-actions' });
	bar.add_node({ parent: 'user-actions', id: 'user-info', href: admin_url(wp, 'profile.php'),
		title: `${await get_avatar(wp, user.user_email, 64)}<span class='display-name howdy'>Howdy, <span class='user-display-name'>${esc_html(user.display_name)}</span></span><span class='username'${user.display_name === user.user_login ? ' hidden' : ''}>${esc_html(user.user_login)}</span><span class='display-name edit-profile'>Edit Profile</span>` });
	bar.add_node({ parent: 'user-actions', id: 'logout', title: 'Log Out', href: `${wp.siteurl}/wp-login.php?action=logout&#038;_wpnonce=${wp_create_nonce(wp, 'log-out')}` });

	// @ports wp-includes/admin-bar.php wp_admin_bar_sidebar_toggle 7.2 (wp-admin only)
	if (!front) bar.add_node({ id: 'menu-toggle', title: '<span class="screen-reader-text">Menu</span>', href: '#', icon: 'core-admin/menu' });

	// @ports wp-includes/admin-bar.php wp_admin_bar_wp_menu 7.2 (the logo menu, with our brand)
	bar.add_node({ id: 'wp-logo', title: `<span class="ab-icon svg-icon" aria-hidden="true"><img src="${brand.logo}" alt="" width="20" height="20" /></span><span class="screen-reader-text">About ${brand.name}</span>`,
		href: admin_url(wp, 'about.php'), meta: { menu_title: `About ${brand.name}` } });
	bar.add_node({ parent: 'wp-logo', id: 'about', title: `About ${brand.name}`, href: admin_url(wp, 'about.php') });
	bar.add_node({ parent: 'wp-logo', id: 'contribute', title: 'Get Involved', href: admin_url(wp, 'contribute.php') });
	bar.add_group({ parent: 'wp-logo', id: 'wp-logo-external', meta: { class: 'ab-sub-secondary' } });
	bar.add_node({ parent: 'wp-logo-external', id: 'wporg', title: 'WordPress.org', href: 'https://wordpress.org/' });
	bar.add_node({ parent: 'wp-logo-external', id: 'documentation', title: 'Documentation', href: 'https://wordpress.org/documentation/' });
	bar.add_node({ parent: 'wp-logo-external', id: 'learn', title: 'Learn WordPress', href: 'https://learn.wordpress.org/' });
	bar.add_node({ parent: 'wp-logo-external', id: 'support-forums', title: 'Support', href: 'https://wordpress.org/support/forums/' });
	bar.add_node({ parent: 'wp-logo-external', id: 'feedback', title: 'Feedback', href: 'https://wordpress.org/support/forum/requests-and-feedback' });

	// @ports wp-includes/admin-bar.php wp_admin_bar_site_menu 7.2 (in wp-admin: links to the site; on the site: to wp-admin)
	const { get_site_icon_url } = await import('./general-template');
	const icon_32 = await get_site_icon_url(wp, 32), icon_64 = await get_site_icon_url(wp, 64);
	const site_icon = icon_32 ? `<img class="site-icon" src="${esc_url(icon_32)}"${icon_64 && icon_64 !== icon_32 ? ` srcset="${esc_url(icon_64)} 2x"` : ''} alt="" width="20" height="20" />` : '';
	if (!front) {
		bar.add_node({ id: 'site-name', title: site_icon + esc_html(blogname), href: home_url(wp), icon: 'core-admin/home', meta: { menu_title: blogname, ...(site_icon ? { class: 'has-site-icon' } : {}) } });
		bar.add_node({ parent: 'site-name', id: 'view-site', title: 'Visit Site', href: home_url(wp) });
	} else {
		bar.add_node({ id: 'site-name', title: site_icon + esc_html(blogname), href: admin_url(wp), icon: 'core-admin/dashboard', meta: { menu_title: blogname, ...(site_icon ? { class: 'has-site-icon' } : {}) } });
		bar.add_node({ parent: 'site-name', id: 'dashboard', title: 'Dashboard', href: admin_url(wp) });
		// @ports wp-includes/admin-bar.php wp_admin_bar_appearance_menu 7.2 (no custom header here)
		bar.add_group({ parent: 'site-name', id: 'appearance' });
		if (await current_user_can(wp, 'switch_themes')) bar.add_node({ parent: 'appearance', id: 'themes', title: 'Themes', href: admin_url(wp, 'themes.php') });
		if (await current_user_can(wp, 'edit_theme_options')) {
			const widgets = current_theme_supports(wp, 'widgets');
			if (widgets) bar.add_node({ parent: 'appearance', id: 'widgets', title: 'Widgets', href: admin_url(wp, 'widgets.php') });
			if (current_theme_supports(wp, 'menus') || widgets) bar.add_node({ parent: 'appearance', id: 'menus', title: 'Menus', href: admin_url(wp, 'nav-menus.php') });
			if (current_theme_supports(wp, 'custom-background')) bar.add_node({ parent: 'appearance', id: 'background', title: 'Background', href: admin_url(wp, 'themes.php?page=custom-background'), meta: { class: 'hide-if-customize' } });
		}
		if (await current_user_can(wp, 'activate_plugins')) bar.add_node({ parent: 'site-name', id: 'plugins', title: 'Plugins', href: admin_url(wp, 'plugins.php') });
		const block_theme = wp_is_block_theme(wp);
		// @ports wp-includes/admin-bar.php wp_admin_bar_edit_site_menu 7.2
		if (block_theme && await current_user_can(wp, 'edit_theme_options')) {
			bar.add_node({ id: 'site-editor', icon: 'core-admin/brush', title: 'Edit Site',
				href: admin_url(wp, `site-editor.php?postType=wp_template&#038;postId=${front.template_id}&#038;canvas=edit`) });
		}
		// @ports wp-includes/admin-bar.php wp_admin_bar_customize_menu 7.2 (classic themes; not in the Customizer's preview)
		if (!block_theme && await current_user_can(wp, 'customize')) {
			bar.add_node({ id: 'customize', icon: 'core-admin/brush', title: 'Customize', href: admin_url(wp, `customize.php?url=${encodeURIComponent(wp.url.href)}`), meta: { class: 'hide-if-no-customize' } });
			customize_support = true;
		}
	}

	// @ports wp-includes/admin-bar.php wp_admin_bar_command_palette_menu 7.2 (wp-admin only)
	if (!front) bar.add_node({ id: 'command-palette', href: '#', icon: 'core-admin/search',
		title: `<span class="ab-label"><kbd>${/Macintosh|Mac OS X|Mac_PowerPC/i.test(wp.req.headers.get('user-agent') ?? '') ? '⌘K' : 'Ctrl+K'}</kbd><span class="screen-reader-text"> Open command palette</span></span>`,
		meta: { class: 'hide-if-no-js', onclick: 'wp.data.dispatch( "core/commands" ).open(); return false;', html: COMMAND_PALETTE_SCRIPT } });

	// @ports wp-includes/admin-bar.php wp_admin_bar_comments_menu 7.2
	if (await current_user_can(wp, 'edit_posts')) {
		const text = `${pending} Comment${pending === 1 ? '' : 's'} in moderation`;
		bar.add_node({ id: 'comments', href: admin_url(wp, 'edit-comments.php'), icon: 'core-admin/comment',
			title: `<span class="ab-label awaiting-mod pending-count count-${pending}" aria-hidden="true">${pending}</span><span class="screen-reader-text comments-in-moderation-text">${text}</span>` });
	}

	// @ports wp-includes/admin-bar.php wp_admin_bar_new_content_menu 7.2
	const actions: [string, string, string][] = [];
	if (await current_user_can(wp, 'edit_posts')) actions.push(['post-new.php', 'Post', 'new-post']);
	if (await current_user_can(wp, 'upload_files')) actions.push(['media-new.php', 'Media', 'new-media']);
	if (await current_user_can(wp, 'edit_pages')) actions.push(['post-new.php?post_type=page', 'Page', 'new-page']);
	for (const type of theme_post_types(wp)) {
		if (type.show_in_admin_bar && await current_user_can(wp, `edit_${type.capability_type}s`)) actions.push([`post-new.php?post_type=${type.name}`, type.labels.name_admin_bar ?? type.labels.singular_name, `new-${type.name}`]);
	}
	if (await current_user_can(wp, 'create_users')) actions.push(['user-new.php', 'User', 'new-user']);
	if (actions.length) {
		bar.add_node({ id: 'new-content', title: '<span class="ab-label">New</span>', href: admin_url(wp, actions[0][0]), icon: 'core-admin/plus', meta: { menu_title: 'New' } });
		for (const [link, title, id] of actions) bar.add_node({ parent: 'new-content', id, title, href: admin_url(wp, link) });
	}

	// @ports wp-includes/admin-bar.php wp_admin_bar_edit_menu 7.2 (the post screen: View or Preview, for a public type shown in
	// the toolbar)
	const editing_type = editing ? get_post_type_object(wp, editing.post_type) : null;
	if (editing && (editing.post_type === 'attachment' || (editing_type?.public && editing_type.show_in_admin_bar))) {
		const title = editing.post_type === 'attachment' ? 'View Media File' : editing_type!.labels.view_item;
		if (editing.post_type === 'attachment') bar.add_node({ id: 'view', title, href: await get_attachment_link(wp, editing) });
		else if (editing.post_status === 'draft') bar.add_node({ id: 'preview', title, href: get_preview_post_link(wp, editing).replaceAll('&', '&#038;'), meta: { target: `wp-preview-${editing.ID}` } });
		else bar.add_node({ id: 'view', title, href: get_permalink(wp, editing) });
	}
	// term.php: View Category / View Tag; user-edit.php: View User.
	if (view_link) bar.add_node({ id: 'view', title: view_link[0], href: view_link[1] });
	// A posts list: the post type's archive (View Posts).
	if (archive) bar.add_node({ id: 'archive', title: archive[0], href: archive[1] });

	// On the site: Edit Post, Edit Category… for the page shown.
	const obj = front?.queried_object as { ID?: number; post_type?: string; term_id?: number; taxonomy?: string; user_login?: string } | null | undefined;
	if (obj?.post_type && obj.ID) {
		const row = obj as unknown as PostRow;
		if (await can_post(wp, { ...row, post_author: row.post_author }, 'edit')) bar.add_node({ id: 'edit', icon: 'core-admin/pencil', title: obj.post_type === 'page' ? 'Edit Page' : 'Edit Post', href: get_edit_post_link(wp, obj.ID) });
	} else if (obj?.taxonomy && obj.term_id) {
		const label = obj.taxonomy === 'category' ? 'Edit Category' : 'Edit Tag';
		if (await current_user_can(wp, obj.taxonomy === 'category' ? 'manage_categories' : 'manage_categories')) bar.add_node({ id: 'edit', icon: 'core-admin/pencil', title: label, href: admin_url(wp, `term.php?taxonomy=${obj.taxonomy}&#038;tag_ID=${obj.term_id}&#038;post_type=post`) });
	} else if (obj?.user_login && obj.ID && (obj.ID === wp.user!.ID || (await current_user_can(wp, 'edit_users')))) {
		bar.add_node({ id: 'edit', icon: 'core-admin/pencil', title: 'Edit User', href: obj.ID === wp.user!.ID ? admin_url(wp, 'profile.php') : admin_url(wp, `user-edit.php?user_id=${obj.ID}`) });
	}

	// @ports wp-includes/admin-bar.php wp_admin_bar_add_secondary_groups 7.2
	bar.add_group({ id: 'top-secondary', meta: { class: 'ab-top-secondary' } });

	// @ports wp-includes/admin-bar.php wp_admin_bar_my_account_item 7.2
	bar.add_node({ id: 'my-account', parent: 'top-secondary', href: admin_url(wp, 'profile.php'),
		title: `<span class="display-name user-display-name">${esc_html(user.display_name)}</span>${await get_avatar(wp, user.user_email, 28)}`,
		meta: { class: 'with-avatar', menu_title: user.display_name } });

	// @ports wp-includes/admin-bar.php wp_admin_bar_search_menu 7.2
	if (front) {
		const form = `<form action="${esc_url(home_url(wp))}" method="get" id="adminbarsearch">${_wp_admin_bar_icon('core-admin/search')}<input class="adminbar-input" name="s" id="adminbar-search" type="text" value="" maxlength="150" /><label for="adminbar-search" class="screen-reader-text">Search</label><input type="submit" class="adminbar-button" value="Search" /></form>`;
		bar.add_node({ parent: 'top-secondary', id: 'search', title: form, meta: { class: 'admin-bar-search', tabindex: -1 } });
	}

	// What themes add to the toolbar (admin_bar_menu, after WordPress's menus).
	await do_action(wp, 'admin_bar_menu', bar);
	// wp_before_admin_bar_render: the Customize menu's support check prints first (wp_customize_support_script).
	// (the link past it only when it comes first: printed in wp_footer after wp_body_open ran, it has none)
	return (customize_support ? `${CUSTOMIZE_SUPPORT}\n` : '') + bar.render(!!front && !front.in_footer);
}

const COMMAND_PALETTE_SCRIPT = `<script>
( 	( applePattern, appleOSLabel ) => {
		if ( ! ( new RegExp( applePattern, 'i' ) ).test( navigator.userAgent ) ) {
			return;
		}
		const kbd = document.querySelector( '#wp-admin-bar-command-palette .ab-label kbd' );
		if ( kbd ) {
			kbd.textContent = appleOSLabel;
		}
	} )( "Macintosh|Mac OS X|Mac_PowerPC", "\\u2318K" );
//# sourceURL=wp_admin_bar_command_palette_menu
</script>
`;

export { wp_get_loading_optimization_attributes } from './media';
