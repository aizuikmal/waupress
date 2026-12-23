// ← wp-admin/menu.php (what is in the menu), wp-admin/includes/menu.php (admin_menu, filtered by capability,
// first/last classes) and wp-admin/menu-header.php (the HTML).
import type { WP } from '../wp-settings';
import { current_user_can } from '../wp-includes/capabilities';
import { esc_url } from '../wp-includes/formatting';
import { add_query_arg, remove_query_arg, wp_json_encode, wp_removable_query_args } from '../wp-includes/functions';
import { get_admin_icon_name_for_dashicon, wp_get_icon, wp_is_valid_icon_name } from '../wp-includes/icons';
import { do_action } from '../wp-includes/plugin';
import { theme_post_types } from '../wp-includes/post';
import { theme_taxonomies } from '../wp-includes/taxonomy';
import { current_theme_supports } from '../wp-includes/theme';
import { wp_theme_has_theme_json } from '../wp-includes/global-styles-and-settings';
import { add_submenu_page, get_plugin_page_hook, menu_page_url, new_admin_menu, type MenuItem, type SubItem } from './includes/plugin';
import './includes/class-custom-background';

export type MenuState = { pending: number; updates: number; critical: number; isBlockTheme: boolean };

// The pages WordPress names after their menu ($compat in wp-admin/menu.php).
const COMPAT: Record<string, string> = { index: 'dashboard', edit: 'posts', upload: 'media', 'link-manager': 'links', 'edit-pages': 'pages', 'edit-comments': 'comments', 'options-general': 'settings', themes: 'appearance' };

// @ports wp-admin/menu.php 7.2
// @ports wp-admin/includes/menu.php 7.2 (admin_page_hooks, then admin_menu)
export async function menu_items(wp: WP, s: MenuState) {
	const can = (cap: string) => current_user_can(wp, cap);
	const m = wp.globals.admin_menu = new_admin_menu();
	const { menu, submenu } = m;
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

	// The theme's post types that show in the menu, after Comments (25), and their taxonomies.
	let last_object_menu = 25;
	for (const type of theme_post_types(wp)) {
		if (type.show_in_menu !== true) continue;
		let position = typeof type.menu_position === 'number' ? type.menu_position : ++last_object_menu;
		while (menu.has(position) || [59, 60, 65, 70, 75, 80, 85, 99].includes(position)) ++position;
		const file = `edit.php?post_type=${type.name}`;
		const cap = type.capability_type === 'page' ? 'edit_pages' : 'edit_posts';
		menu.set(position, [type.labels.menu_name ?? type.labels.name, cap, file, '', `menu-top menu-icon-${type.name}`, `menu-posts-${type.name}`, type.menu_icon ?? 'dashicons-admin-post']);
		sub(file, 5, [type.labels.all_items ?? type.labels.name, cap, file]);
		sub(file, 10, [type.labels.add_new_item ?? 'Add New Post', cap, `post-new.php?post_type=${type.name}`]);
		let i = 15;
		for (const tax of theme_taxonomies(wp)) {
			if (!tax.show_ui || !tax.show_in_menu || !tax.object_type.includes(type.name)) continue;
			sub(file, i++, [tax.labels.menu_name ?? tax.labels.name, 'manage_categories', `edit-tags.php?taxonomy=${tax.name}&amp;post_type=${type.name}`]);
		}
	}
	menu.set(59, ['', 'read', 'separator2', '', 'wp-menu-separator']);

	const appearance = (await can('switch_themes')) ? 'switch_themes' : 'edit_theme_options';
	menu.set(60, ['Appearance', appearance, 'themes.php', '', 'menu-top menu-icon-appearance', 'menu-appearance', 'dashicons-admin-appearance']);
	const themeCount = (await can('update_themes')) ? ` <span class="update-plugins count-0"><span class="theme-count">0</span></span>` : '';
	sub('themes.php', 5, [`Themes${themeCount}`, appearance, 'themes.php']);
	sub('themes.php', 6, ['Add Theme', 'install_themes', 'theme-install.php', '', 'hide-if-no-js']);
	if (s.isBlockTheme) sub('themes.php', 7, ['Editor', 'edit_theme_options', 'site-editor.php']);
	else if (current_theme_supports(wp, 'editor-styles') || wp_theme_has_theme_json(wp)) sub('themes.php', 7, ['Design', 'edit_theme_options', 'site-editor.php']);
	else sub('themes.php', 7, ['Patterns', 'edit_theme_options', 'site-editor.php?p=/pattern']);
	sub('themes.php', 10, ['Fonts', 'edit_theme_options', 'font-library.php']);
	const customize_url = add_query_arg({ return: remove_query_arg(wp_removable_query_args(), wp.url.pathname + wp.url.search) }, 'customize.php');
	// Block themes show Customize only when something hooks customize_register (nothing does here).
	if (!s.isBlockTheme) sub('themes.php', 8, ['Customize', 'customize', esc_url(customize_url), '', 'hide-if-no-customize']);
	if (current_theme_supports(wp, 'menus') || current_theme_supports(wp, 'widgets')) sub('themes.php', 11, ['Menus', 'edit_theme_options', 'nav-menus.php']);
	if (current_theme_supports(wp, 'custom-header') && await can('customize')) {
		sub('themes.php', 15, ['Header', appearance, esc_url(add_query_arg({ 'autofocus[control]': 'header_image' }, customize_url)), '', 'hide-if-no-customize']);
	}
	if (current_theme_supports(wp, 'custom-background') && await can('customize')) {
		sub('themes.php', 20, ['Background', appearance, esc_url(add_query_arg({ 'autofocus[control]': 'background_image' }, customize_url)), '', 'hide-if-no-customize']);
	}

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

	// @ports wp-includes/functions.php wp_widgets_add_menu 7.2 (_admin_menu)
	if (current_theme_supports(wp, 'widgets')) {
		if (s.isBlockTheme) { const t = submenu['themes.php']; t.set(Math.max(...t.keys()) + 1, ['Widgets', 'edit_theme_options', 'widgets.php']); }
		else sub('themes.php', 9, ['Widgets', 'edit_theme_options', 'widgets.php']);
	}

	// The hook names of the top-level pages, for the pages added under them.
	for (const item of menu.values()) {
		const q = item[2].indexOf('?');
		let hook_name = q >= 0 ? (new URLSearchParams(item[2].slice(q + 1)).get('post_type') ?? item[2].slice(0, q).replace(/\.php$/, '')) : item[2].replace(/\.php$/, '');
		hook_name = COMPAT[hook_name] ?? hook_name;
		if (hook_name) m.admin_page_hooks[item[2]] = hook_name;
	}
	await do_action(wp, 'admin_menu', '');
	// _add_themes_utility_last / _add_plugin_file_editor_to_tools (admin_menu, priority 101).
	await add_submenu_page(wp, s.isBlockTheme ? 'tools.php' : 'themes.php', 'Theme File Editor', 'Theme File Editor', 'edit_themes', 'theme-editor.php');
	if (s.isBlockTheme) await add_submenu_page(wp, 'tools.php', 'Plugin File Editor', 'Plugin File Editor', 'edit_plugins', 'plugin-editor.php');
	return m;
}

// @ports wp-admin/includes/menu.php 7.2 (capability filtering, separators, first/last classes)
async function prepare(wp: WP, s: MenuState) {
	const { menu, submenu } = wp.globals.admin_menu ?? await menu_items(wp, s);
	const can = (cap: string) => current_user_can(wp, cap);
	const subs: Record<string, SubItem[]> = {};
	for (const [parent, items] of Object.entries(submenu)) {
		const kept: SubItem[] = [];
		for (const pos of [...items.keys()].sort((a, b) => a - b)) if (await can(items.get(pos)![1])) kept.push(items.get(pos)!);
		if (kept.length) subs[parent] = kept;
	}
	let items: MenuItem[] = [];
	for (const pos of [...menu.keys()].sort((a, b) => a - b)) { // uksort( $menu, 'strnatcasecmp' )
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
	// @ports wp-admin/includes/plugin.php get_admin_page_parent 7.2 (menu-header.php calls it: a screen of a post type opens the
	// menu that lists "<file>?post_type=<type>", whatever $parent_file said; e.g. the Divi Library under Divi)
	if (typenow) for (const [parent, list] of Object.entries(subs)) if (list.some(sub => sub[2] === `${self}?post_type=${typenow}`)) { parent_file = parent; break; }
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
		// A page added with a callback opens through admin.php?page=… (and its <a> starts the line).
		const link = (href: string, nl = true) => `${nl ? '\n\t' : ''}<a href='${href}'${klass} ${aria}><div class='wp-menu-image${imgClass}' aria-hidden='true'>${img}</div><div class='wp-menu-name'>${item[0]}</div></a>`;
		let admin_is_parent = false;
		if (separator) out += '<div class="separator"></div>';
		else if (subItems.length) {
			if (get_plugin_page_hook(wp, subItems[0][2], item[2])) { admin_is_parent = true; out += link(`admin.php?page=${subItems[0][2]}`, false); }
			else out += link(subItems[0][2]);
		} else if (get_plugin_page_hook(wp, item[2], 'admin.php')) { admin_is_parent = true; out += link(`admin.php?page=${item[2]}`, false); }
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
				let href = sub[2];
				if (get_plugin_page_hook(wp, sub[2], item[2])) {
					// The parent is one of WordPress's own screens (a file), or the page goes through admin.php.
					const menu_file = item[2].split('?')[0];
					href = esc_url(!admin_is_parent && menu_file.endsWith('.php') ? add_query_arg({ page: sub[2] }, item[2]) : add_query_arg({ page: sub[2] }, 'admin.php'));
				}
				out += `<li${sc}><a href='${href}'${sc}${a}>${sub[0]}</a></li>`;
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

// The text a menu label shows outside its tags ("Comments" of "Comments <span …>0</span>").
function extract_root_text(label: string): string {
	const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
	let depth = 0, text = '';
	for (const [token, close, tag] of label.matchAll(/<(\/?)([a-zA-Z][\w-]*)[^>]*>|[^<]+/g)) {
		if (tag === undefined) { if (!depth) text += token; continue; }
		if (close) { if (depth > 0) --depth; } else if (!VOID.has(tag.toLowerCase())) ++depth;
	}
	return text.replaceAll('&amp;', '&').trim();
}
const decode_attribute = (s: string) => s.replaceAll('&#038;', '&').replaceAll('&amp;', '&');

// @ports wp-includes/script-loader.php wp_enqueue_command_palette_assets 7.2 (the menu as palette commands)
export async function command_palette_settings(wp: WP): Promise<string> {
	const { menu, submenu } = wp.globals.admin_menu!;
	const can = (cap: string) => current_user_can(wp, cap);
	const url_of = (slug: string) => (/\.php($|\?)/.test(slug) || /^https?:\/\//.test(slug) ? slug : decode_attribute(menu_page_url(wp, slug)));
	const commands: { label: string; url: string; name: string }[] = [];
	for (const pos of [...menu.keys()].sort((a, b) => a - b)) {
		const item = menu.get(pos)!;
		if (!item[0] || (item[1] && !(await can(item[1])))) continue;
		const label = extract_root_text(item[0]);
		const url = url_of(item[2]);
		if (url) commands.push({ label, url, name: item[2] });
		const subs: SubItem[] = [];
		for (const k of [...(submenu[item[2]]?.keys() ?? [])].sort((a, b) => a - b)) if (await can(submenu[item[2]].get(k)![1])) subs.push(submenu[item[2]].get(k)!);
		if (subs.length === 1 && subs[0][2] === item[2]) continue; // includes/menu.php drops a submenu that is only the parent
		for (const sub of subs) {
			if (!sub[0]) continue;
			const sub_url = url_of(sub[2]);
			if (sub_url) commands.push({ label: `${label} > ${extract_root_text(sub[0])}`, url: sub_url, name: `${item[2]}-${sub[2]}` });
		}
	}
	return wp_json_encode({ is_network_admin: false, menu_commands: commands }, { unescaped_slashes: true, hex_tag: true });
}
