// ← wp-admin/menu.php (what is in the menu), wp-admin/includes/menu.php (filtered by capability,
// first/last classes) and wp-admin/menu-header.php (the HTML).
import type { WP } from '../wp-settings';
import { current_user_can } from '../wp-includes/capabilities';
import { get_admin_icon_name_for_dashicon, wp_get_icon, wp_is_valid_icon_name } from '../wp-includes/icons';

// [title, capability, slug, page title, classes, id, icon] like WordPress's $menu entries.
type MenuItem = [string, string, string, string, string, string?, string?];
type SubItem = [string, string, string, string?, string?];

export type MenuState = { pending: number; updates: number; critical: number; isBlockTheme: boolean };

// @ports wp-admin/menu.php 7.2
async function menu_items(wp: WP, s: MenuState): Promise<{ menu: Map<number, MenuItem>; submenu: Record<string, Map<number, SubItem>> }> {
	const can = (cap: string) => current_user_can(wp, cap);
	const menu = new Map<number, MenuItem>();
	const submenu: Record<string, Map<number, SubItem>> = {};
	const sub = (parent: string, pos: number, item: SubItem) => { (submenu[parent] ??= new Map()).set(pos, item); };

	menu.set(2, ['Dashboard', 'read', 'index.php', '', 'menu-top menu-top-first menu-icon-dashboard', 'menu-dashboard', 'dashicons-dashboard']);
	sub('index.php', 0, ['Home', 'read', 'index.php']);
	const updateCap = (await can('update_core')) ? 'update_core' : (await can('update_plugins')) ? 'update_plugins' : (await can('update_themes')) ? 'update_themes' : 'update_languages';
	sub('index.php', 10, [`Updates <span class="update-plugins count-${s.updates}"><span class="update-count">${s.updates}</span></span>`, updateCap, 'update-core.php']);
	menu.set(4, ['', 'read', 'separator1', '', 'wp-menu-separator']);

	// Posts (5) and Pages (20) are the built-in post types; Media 10, Links 15, Comments 25.
	menu.set(5, ['Posts', 'edit_posts', 'edit.php', '', 'menu-top menu-icon-post open-if-no-js', 'menu-posts', 'dashicons-admin-post']);
	sub('edit.php', 5, ['All Posts', 'edit_posts', 'edit.php']);
	sub('edit.php', 10, ['Add Post', 'edit_posts', 'post-new.php']);
	sub('edit.php', 15, ['Categories', 'manage_categories', 'edit-tags.php?taxonomy=category']);
	sub('edit.php', 16, ['Tags', 'manage_categories', 'edit-tags.php?taxonomy=post_tag']);
	menu.set(10, ['Media', 'upload_files', 'upload.php', '', 'menu-top menu-icon-media', 'menu-media', 'dashicons-admin-media']);
	sub('upload.php', 5, ['Library', 'upload_files', 'upload.php']);
	sub('upload.php', 10, ['Add Media File', 'upload_files', 'media-new.php']);
	menu.set(15, ['Links', 'manage_links', 'link-manager.php', '', 'menu-top menu-icon-links', 'menu-links', 'dashicons-admin-links']);
	sub('link-manager.php', 5, ['All Links', 'manage_links', 'link-manager.php']);
	sub('link-manager.php', 10, ['Add Link', 'manage_links', 'link-add.php']);
	sub('link-manager.php', 15, ['Link Categories', 'manage_categories', 'edit-tags.php?taxonomy=link_category']);
	menu.set(20, ['Pages', 'edit_pages', 'edit.php?post_type=page', '', 'menu-top menu-icon-page', 'menu-pages', 'dashicons-admin-page']);
	sub('edit.php?post_type=page', 5, ['All Pages', 'edit_pages', 'edit.php?post_type=page']);
	sub('edit.php?post_type=page', 10, ['Add Page', 'edit_pages', 'post-new.php?post_type=page']);
	if (await can('edit_posts')) {
		const text = `${s.pending} Comment${s.pending === 1 ? '' : 's'} in moderation`;
		menu.set(25, [`Comments <span class="awaiting-mod count-${s.pending}"><span class="pending-count" aria-hidden="true">${s.pending}</span><span class="comments-in-moderation-text screen-reader-text">${text}</span></span>`,
			'edit_posts', 'edit-comments.php', '', 'menu-top menu-icon-comments', 'menu-comments', 'dashicons-admin-comments']);
	}
	sub('edit-comments.php', 0, ['All Comments', 'edit_posts', 'edit-comments.php']);
	menu.set(59, ['', 'read', 'separator2', '', 'wp-menu-separator']);

	const appearance = (await can('switch_themes')) ? 'switch_themes' : 'edit_theme_options';
	menu.set(60, ['Appearance', appearance, 'themes.php', '', 'menu-top menu-icon-appearance', 'menu-appearance', 'dashicons-admin-appearance']);
	const themeCount = (await can('update_themes')) ? ` <span class="update-plugins count-0"><span class="theme-count">0</span></span>` : '';
	sub('themes.php', 5, [`Themes${themeCount}`, appearance, 'themes.php']);
	sub('themes.php', 6, ['Add Theme', 'install_themes', 'theme-install.php', '', 'hide-if-no-js']);
	sub('themes.php', 7, s.isBlockTheme ? ['Editor', 'edit_theme_options', 'site-editor.php'] : ['Patterns', 'edit_theme_options', 'site-editor.php?p=/pattern']);
	sub('themes.php', 10, ['Fonts', 'edit_theme_options', 'font-library.php']);
	if (!s.isBlockTheme) sub('themes.php', 8, ['Customize', 'customize', 'customize.php?return=%2Fwp-admin%2F', '', 'hide-if-no-customize']);
	if (!s.isBlockTheme) sub('themes.php', 11, ['Menus', 'edit_theme_options', 'nav-menus.php']);

	const pluginCount = (await can('update_plugins')) ? ` <span class="update-plugins count-0"><span class="plugin-count">0</span></span>` : '';
	menu.set(65, [`Plugins${pluginCount}`, 'activate_plugins', 'plugins.php', '', 'menu-top menu-icon-plugins', 'menu-plugins', 'dashicons-admin-plugins']);
	sub('plugins.php', 5, ['Installed Plugins', 'activate_plugins', 'plugins.php']);
	sub('plugins.php', 10, ['Add Plugin', 'install_plugins', 'plugin-install.php']);
	if (!s.isBlockTheme) sub('plugins.php', 15, ['Plugin File Editor', 'edit_plugins', 'plugin-editor.php']);

	if (await can('list_users')) {
		menu.set(70, ['Users', 'list_users', 'users.php', '', 'menu-top menu-icon-users', 'menu-users', 'dashicons-admin-users']);
		sub('users.php', 5, ['All Users', 'list_users', 'users.php']);
		if (await can('create_users')) sub('users.php', 10, ['Add User', 'create_users', 'user-new.php']);
		sub('users.php', 15, ['Profile', 'read', 'profile.php']);
	} else {
		menu.set(70, ['Profile', 'read', 'profile.php', '', 'menu-top menu-icon-users', 'menu-users', 'dashicons-admin-users']);
		sub('profile.php', 5, ['Profile', 'read', 'profile.php']);
		if (await can('create_users')) sub('profile.php', 10, ['Add User', 'create_users', 'user-new.php']);
	}

	const health = (await can('view_site_health_checks')) ? ` <span class="menu-counter site-health-counter count-${s.critical}"><span class="count">${s.critical}</span></span>` : '';
	menu.set(75, ['Tools', 'edit_posts', 'tools.php', '', 'menu-top menu-icon-tools', 'menu-tools', 'dashicons-admin-tools']);
	sub('tools.php', 5, ['Available Tools', 'edit_posts', 'tools.php']);
	sub('tools.php', 10, ['Import', 'import', 'import.php']);
	sub('tools.php', 15, ['Export', 'export', 'export.php']);
	sub('tools.php', 20, [`Site Health${health}`, 'view_site_health_checks', 'site-health.php']);
	sub('tools.php', 25, ['Export Personal Data', 'export_others_personal_data', 'export-personal-data.php']);
	sub('tools.php', 30, ['Erase Personal Data', 'erase_others_personal_data', 'erase-personal-data.php']);

	menu.set(80, ['Settings', 'manage_options', 'options-general.php', '', 'menu-top menu-icon-settings', 'menu-settings', 'dashicons-admin-settings']);
	for (const [pos, title, slug] of [[10, 'General', 'options-general.php'], [12, 'Connectors', 'options-connectors.php'], [15, 'Writing', 'options-writing.php'],
		[20, 'Reading', 'options-reading.php'], [25, 'Discussion', 'options-discussion.php'], [30, 'Media', 'options-media.php'],
		[40, 'Permalinks', 'options-permalink.php']] as const) sub('options-general.php', pos, [title, 'manage_options', slug]);
	sub('options-general.php', 45, ['Privacy', 'manage_privacy_options', 'options-privacy.php']);
	menu.set(99, ['', 'read', 'separator-last', '', 'wp-menu-separator']);

	// _add_themes_utility_last / _add_plugin_file_editor_to_tools (admin_menu, priority 101).
	sub(s.isBlockTheme ? 'tools.php' : 'themes.php', 100, ['Theme File Editor', 'edit_themes', 'theme-editor.php']);
	if (s.isBlockTheme) sub('tools.php', 101, ['Plugin File Editor', 'edit_plugins', 'plugin-editor.php']);
	return { menu, submenu };
}

// @ports wp-admin/includes/menu.php 7.2 (capability filtering, separators, first/last classes)
async function prepare(wp: WP, s: MenuState) {
	const { menu, submenu } = await menu_items(wp, s);
	const can = (cap: string) => current_user_can(wp, cap);
	const subs: Record<string, SubItem[]> = {};
	for (const [parent, items] of Object.entries(submenu)) {
		const kept: SubItem[] = [];
		for (const pos of [...items.keys()].sort((a, b) => a - b)) if (await can(items.get(pos)![1])) kept.push(items.get(pos)!);
		if (kept.length) subs[parent] = kept;
	}
	let items: MenuItem[] = [];
	for (const pos of [...menu.keys()].sort((a, b) => a - b)) {
		const item = [...menu.get(pos)!] as MenuItem;
		// A top item whose own page is not allowed points to its first allowed submenu item.
		if (subs[item[2]] && subs[item[2]][0][2] !== item[2] && !(await can(item[1]))) {
			const first = subs[item[2]][0][2];
			subs[first] = subs[item[2]];
			delete subs[item[2]];
			item[2] = first;
		}
		if (subs[item[2]]?.length === 1 && subs[item[2]][0][2] === item[2]) delete subs[item[2]];
		if (!subs[item[2]] && !(await can(item[1]))) continue;
		items.push(item);
	}
	// No two separators in a row, none at the end.
	items = items.filter((item, i) => !(item[4].includes('wp-menu-separator') && items[i - 1]?.[4].includes('wp-menu-separator')));
	if (items.at(-1)?.[4] === 'wp-menu-separator') items.pop();
	// add_menu_classes: menu-top-first after each separator, menu-top-last before it and at the end.
	let first = false;
	items.forEach((item, i) => {
		if (i === 0) { item[4] = `${item[4]}`.trim(); return; }
		if (item[2].startsWith('separator')) { first = true; items[i - 1][4] += ' menu-top-last'; return; }
		if (first) { first = false; item[4] += ' menu-top-first'; }
		if (i === items.length - 1) item[4] += ' menu-top-last';
	});
	return { items, subs };
}

// @ports wp-admin/menu-header.php _wp_menu_output 7.2
// parent_file: the top item to open (e.g. 'index.php'); self: the current file (e.g. 'index.php').
export async function adminmenu(wp: WP, s: MenuState, parent_file: string, self: string, submenu_file?: string, typenow = ''): Promise<string> {
	const { items, subs } = await prepare(wp, s);
	let out = '';
	let first = true;
	for (const item of items) {
		const cls: string[] = [];
		let aria = '';
		if (first) { cls.push('wp-first-item'); first = false; }
		const subItems = subs[item[2]] ?? [];
		if (subItems.length) cls.push('wp-has-submenu');
		if (item[2] === parent_file || (!typenow && self === item[2])) {
			if (subItems.length) cls.push('wp-has-current-submenu wp-menu-open');
			else { cls.push('current'); aria += 'aria-current="page"'; }
		} else {
			cls.push('wp-not-current-submenu');
			if (subItems.length) aria += 'data-ariahaspopup';
		}
		if (item[4]) cls.push(item[4]);
		const klass = ` class="${cls.join(' ')}"`;
		const id = item[5] ? ` id="${item[5].replace(/[^a-zA-Z0-9_:.]/g, '-')}"` : '';
		const separator = klass.includes('wp-menu-separator');
		let img = '', imgClass = ' dashicons-before';
		if (item[6]) {
			const icon_name = get_admin_icon_name_for_dashicon(item[6]) ?? item[6];
			if (wp_is_valid_icon_name(icon_name) && wp_get_icon(icon_name)) { img = wp_get_icon(icon_name); imgClass = ' dashicons-before svg-icon'; }
			else if (item[6].startsWith('dashicons-')) { img = '<br />'; imgClass = ` dashicons-before ${item[6]}`; }
		}
		out += `\n\t<li${klass}${id}${separator ? ' aria-hidden="true"' : ''}>`;
		const link = (href: string) => `\n\t<a href='${href}'${klass} ${aria}><div class='wp-menu-image${imgClass}' aria-hidden='true'>${img}</div><div class='wp-menu-name'>${item[0]}</div></a>`;
		if (separator) out += '<div class="separator"></div>';
		else if (subItems.length) out += link(subItems[0][2]);
		else out += link(item[2]);
		if (subItems.length) {
			out += `\n\t<ul class='wp-submenu wp-submenu-wrap'><li class='wp-submenu-head' aria-hidden='true'>${item[0]}</li>`;
			let firstSub = true;
			for (const sub of subItems) {
				const c: string[] = [];
				let a = '';
				if (firstSub) { c.push('wp-first-item'); firstSub = false; }
				if (submenu_file !== undefined ? submenu_file === sub[2] : self === sub[2]) { c.push('current'); a += ' aria-current="page"'; }
				if (sub[4]) c.push(sub[4]);
				const sc = c.length ? ` class="${c.join(' ')}"` : '';
				out += `<li${sc}><a href='${sub[2]}'${sc}${a}>${sub[0]}</a></li>`;
			}
			out += '</ul>';
		}
		out += '</li>';
	}
	out += `<li id="collapse-menu" class="hide-if-no-js"><button type="button" id="collapse-button" aria-label="Collapse Main Menu" aria-expanded="true"><span class="collapse-button-icon" aria-hidden="true">${wp_get_icon('core-admin/chevron-left')}</span><span class="collapse-button-label">Collapse Menu</span></button></li>`;
	return `<div id="adminmenumain" role="navigation" aria-label="Main menu">
<a href="#wpbody-content" class="screen-reader-shortcut">Skip to main content</a>
<a href="#wp-toolbar" class="screen-reader-shortcut">Skip to toolbar</a>
<div id="adminmenuback"></div>
<div id="adminmenuwrap">
<ul id="adminmenu">

${out}</ul>
</div>
</div>
`;
}
