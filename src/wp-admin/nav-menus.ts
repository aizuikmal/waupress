// ← wp-admin/nav-menus.php: Appearance → Menus. Create, edit and delete classic menus, their items (added from the boxes on
// the left, arranged by nav-menu.js) and the theme's menu locations; the Manage Locations tab assigns them all at once.
import { esc_attr, esc_html, html as h } from '../html';
import { parse_str, type PhpValue } from '../php';
import { admin_url, type WP } from '../wp-settings';
import { current_user_can } from '../wp-includes/capabilities';
import { set_theme_mod } from '../wp-includes/class-wp-customize-manager';
import { wp_localize_script } from '../wp-includes/class-wp-scripts';
import { esc_url } from '../wp-includes/formatting';
import { add_query_arg, remove_query_arg, wp_die, wp_get_admin_notice, wp_nonce_ays, wp_nonce_url, wp_removable_query_args } from '../wp-includes/functions';
import {
	get_nav_menu_locations, get_registered_nav_menus, is_nav_menu, is_nav_menu_item, is_wp_error, wp_delete_nav_menu, wp_get_nav_menu_items, wp_get_nav_menu_object,
	wp_get_nav_menus, wp_setup_nav_menu_item, wp_update_nav_menu_object, _wp_reset_invalid_menu_item_parent,
} from '../wp-includes/nav-menu';
import { get_option } from '../wp-includes/option';
import { wp_create_nonce, wp_verify_nonce } from '../wp-includes/pluggable';
import { get_post, get_post_meta, update_post_meta, wp_delete_post, wp_update_post } from '../wp-includes/post';
import { current_theme_supports } from '../wp-includes/theme';
import { get_user_meta, update_user_meta } from '../wp-includes/user';
import { admin_page } from './admin-header';
import {
	_wp_expand_nav_menu_post_data, do_accordion_sections, nav_menus_state, wp_get_nav_menu_to_edit, wp_initial_nav_menu_meta_boxes, wp_nav_menu_manage_columns,
	wp_nav_menu_setup, wp_nav_menu_update_menu_items, wp_save_nav_menu_items, type MetaBox,
} from './includes/nav-menu';
import { wp_redirect } from './post';

type Request = Record<string, PhpValue>;
const str = (v: PhpValue | undefined) => (v === undefined || v === null || typeof v === 'object' ? '' : String(v));
const notice = (message: string, cls: 'updated' | 'error') => wp_get_admin_notice(message, { id: 'message', additional_classes: [cls], dismissible: true });

// @ports wp-includes/general-template.php wp_is_mobile 7.2
const wp_is_mobile = (wp: WP) => /Mobile|Android|Silk\/|Kindle|BlackBerry|Opera Mini|Opera Mobi/.test(wp.req.headers.get('user-agent') ?? '');

// @ports wp-includes/functions.php wp_nonce_field 7.2 (the referer field: this request, as esc_url prints it)
const wp_nonce_field = (wp: WP, action: string, name: string, referer = true) => `<input type="hidden" id="${name}" name="${name}" value="${wp_create_nonce(wp, action)}" />`
	+ (referer ? `<input type="hidden" name="_wp_http_referer" value="${esc_url(remove_query_arg(['_wp_http_referer'], wp.url.pathname + wp.url.search))}" />` : '');

// The help tabs (Edit Menus, or Manage Locations).
const HELP_EDIT = (wp: WP) => [
	{ id: 'overview', title: 'Overview', content: `<p>This screen is used for managing your navigation menus.</p><p>Menus can be displayed in locations defined by your theme, even used in sidebars by adding a &#8220;Navigation Menu&#8221; widget on the <a href="${admin_url(wp, 'widgets.php')}">Widgets</a> screen. If your theme does not support the navigation menus feature (the default themes, Twenty Twenty and Twenty Twenty-One, do), you can learn about adding this support by following the documentation link to the side.</p><p>From this screen you can:</p><ul><li>Create, edit, and delete menus</li><li>Add, organize, and modify individual menu items</li></ul>` },
	{ id: 'menu-management', title: 'Menu Management', content: '<p>The menu management box at the top of the screen is used to control which menu is opened in the editor below.</p><ul><li>To edit an existing menu, <strong>choose a menu from the dropdown and click Select</strong></li><li>If you have not yet created any menus, <strong>click the &#8217;create a new menu&#8217; link</strong> to get started</li></ul><p>You can assign individual menus to the theme&#8217;s menu locations by <strong>selecting the desired settings</strong> at the bottom of the menu editor. To assign menus to all theme menu locations at once, <strong>visit the Manage Locations tab</strong> at the top of the screen.</p>' },
	{ id: 'editing-menus', title: 'Editing Menus', content: '<p>Each navigation menu may contain a mix of links to pages, categories, custom URLs or other content types. Menu links are added by selecting items from the expanding boxes in the left-hand column below.</p><p><strong>Clicking the arrow to the right of any menu item</strong> in the editor will reveal a standard group of settings. Additional settings such as link target, CSS classes, link relationships, and link descriptions can be enabled and disabled via the Screen Options tab.</p><ul><li>Add one or several items at once by <strong>selecting the checkbox next to each item and clicking Add to Menu</strong></li><li>To add a custom link, <strong>expand the Custom Links section, enter a URL and link text, and click Add to Menu</strong></li><li>To reorganize menu items, <strong>drag and drop items with your mouse or use your keyboard</strong>. Drag or move a menu item a little to the right to make it a submenu</li><li>Delete a menu item by <strong>expanding it and clicking the Remove link</strong></li></ul>' },
];
const HELP_LOCATIONS = [{ id: 'locations-overview', title: 'Overview', content: '<p>This screen is used for globally assigning menus to locations defined by your theme.</p><ul><li>To assign menus to one or more theme menu locations, <strong>select a menu from each location&#8217;s dropdown</strong>. When you are finished, <strong>click Save Changes</strong></li><li>To edit a menu currently assigned to a theme menu location, <strong>click the adjacent &#8217;Edit&#8217; link</strong></li><li>To add a new menu instead of assigning an existing one, <strong>click the &#8217;Use new menu&#8217; link</strong>. Your new menu will be automatically assigned to that location in the theme.</li></ul>' }];
const HELP_SIDEBAR = '<p><strong>For more information:</strong></p><p><a href="https://wordpress.org/documentation/article/appearance-menus-screen/">Documentation on Menus</a></p><p><a href="https://wordpress.org/support/forums/">Support forums</a></p>';

// @ports wp-admin/includes/class-wp-screen.php WP_Screen::render_screen_options 7.2 (nav-menus: the boxes, the advanced
// properties, meta box reordering)
async function screen_options(wp: WP, boxes: MetaBox[]): Promise<string> {
	const hidden = Object.values((await get_user_meta(wp.db, wp.user!.ID, 'metaboxhidden_nav-menus') || {}) as Record<string, string>);
	const hidden_columns = Object.values((await get_user_meta(wp.db, wp.user!.ID, 'managenav-menuscolumnshidden') || {}) as Record<string, string>);
	const reorder = await get_user_meta(wp.db, wp.user!.ID, 'meta-box-reordering');
	const ordered = [...boxes.filter(b => b.priority === 'core'), ...boxes.filter(b => b.priority === 'default')];
	const labels = ordered.map(b => `<label for="${b.id}-hide"><input class="hide-postbox-tog" name="${b.id}-hide" type="checkbox" id="${b.id}-hide" value="${b.id}" ${hidden.includes(b.id) ? '' : " checked='checked'"} />${b.title}</label>`).join('');
	const special = ['_title', 'cb', 'comment', 'media', 'name', 'title', 'username', 'blogname'];
	const columns = wp_nav_menu_manage_columns().filter(([c, t]) => !special.includes(c) && t).map(([c, t]) =>
		`<label><input class="hide-column-tog" name="${c}-hide" type="checkbox" id="${c}-hide" value="${c}"${hidden_columns.includes(c) ? '' : " checked='checked'"} />${t}</label>\n`).join('');
	return `		<fieldset class="metabox-prefs">
		<legend>Screen elements</legend>
		<p>
			Some screen elements can be shown or hidden by using the checkboxes.			Expand or collapse the elements by clicking on their headings, and arrange them by dragging their headings or by clicking on the up and down arrows.							Use the setting below to control whether screen elements can be rearranged.					</p>
		<div class="metabox-prefs-container">
		${labels}		</div>
		</fieldset>
				<fieldset class="metabox-prefs">
		<legend>Show advanced menu properties</legend>
		${columns}		</fieldset>
		<fieldset class="metabox-prefs additional-settings-prefs"><legend>Additional settings</legend><input class="meta-box-reordering-toggle" name="meta-box-reordering" type="checkbox" id="meta-box-reordering" value="enabled"${reorder === 'disabled' ? '' : " checked='checked'"} /><label for="meta-box-reordering">Allow screen elements to be rearranged</label></fieldset>
`;
}

// The menu order maps of wp_get_nav_menu_items' items: id -> position and position -> id.
async function orders(wp: WP, menu_id: number) {
	const items = (await wp_get_nav_menu_items(wp, menu_id)) || [];
	const to_order = new Map<number, number>(), to_id = new Map<number, number>();
	for (const i of items) { to_order.set(i.ID, i.menu_order); to_id.set(i.menu_order, i.ID); }
	return { to_order, to_id };
}
const item_data = async (wp: WP, id: number) => { const p = await get_post(wp, id); return p ? wp_setup_nav_menu_item(wp, { ...p }) : null; };
const menu_of = async (wp: WP, item_id: number, r: Request) => (r.menu !== undefined ? Number(str(r.menu)) || 0
	: (await wp.db.prepare("SELECT tt.term_id FROM wp_term_relationships r JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id WHERE r.object_id = ? AND tt.taxonomy = 'nav_menu'").bind(item_id).first<{ term_id: number }>())?.term_id ?? 0);

// @ports wp-admin/nav-menus.php 7.2 (move-down-menu-item)
async function move_down(wp: WP, item_id: number, r: Request) {
	const menu_id = await menu_of(wp, item_id, r);
	if (!menu_id) return;
	const { to_order, to_id } = await orders(wp, menu_id);
	const item = await item_data(wp, item_id);
	if (!item) return;
	const next_id = to_id.get((to_order.get(item_id) ?? 0) + 1);
	const parent = Number(item.menu_item_parent) || 0;
	if (next_id !== undefined) {
		const next = (await item_data(wp, next_id))!;
		// If not siblings of same parent, bubble menu item up but keep order.
		if (parent && (!Number(next.menu_item_parent) || Number(next.menu_item_parent) !== parent)) {
			const parent_db_id = [...to_id.values()].includes(parent) ? parent : 0;
			const parent_object = await item_data(wp, parent_db_id);
			if (parent_object) {
				item.menu_item_parent = parent_object.menu_item_parent;
				_wp_reset_invalid_menu_item_parent(item);
				await update_post_meta(wp, item.ID, '_menu_item_menu_item_parent', String(Number(item.menu_item_parent) || 0));
			}
		} else {
			// Make menu item a child of its next sibling.
			await update_post_meta(wp, item.ID, '_menu_item_menu_item_parent', String(_wp_reset_invalid_menu_item_parent({ ID: item.ID, menu_item_parent: next.ID }).menu_item_parent));
			await wp_update_post(wp, item.ID, { menu_order: item.menu_order + 1 });
			await wp_update_post(wp, next.ID, { menu_order: next.menu_order - 1 });
		}
	} else if (parent && [...to_id.values()].includes(parent)) {
		// The item is last but still has a parent, so bubble up.
		item.menu_item_parent = Number(await get_post_meta(wp, parent, '_menu_item_menu_item_parent')) || 0;
		_wp_reset_invalid_menu_item_parent(item);
		await update_post_meta(wp, item.ID, '_menu_item_menu_item_parent', String(Number(item.menu_item_parent) || 0));
	}
}

// @ports wp-admin/nav-menus.php 7.2 (move-up-menu-item)
async function move_up(wp: WP, item_id: number, r: Request) {
	const menu_id = await menu_of(wp, item_id, r);
	if (!menu_id) return;
	const { to_order, to_id } = await orders(wp, menu_id);
	const item = await item_data(wp, item_id);
	if (!item) return;
	const position = to_order.get(item_id) ?? 0;
	const previous = to_id.get(position - 1);
	if (!position || !previous) return; // the first item
	const parent = Number(item.menu_item_parent) || 0;
	if (parent && to_order.has(parent) && parent === previous) {
		// A child of the previous item: it moves above its parent.
		const parent_db_id = [...to_id.values()].includes(parent) ? parent : 0;
		const parent_data = await item_data(wp, parent_db_id);
		if (!parent_data) return;
		const parent_position = to_order.get(parent_db_id);
		const before_parent = parent_position ? to_id.get(parent_position - 1) : undefined;
		if (parent_position && before_parent && Number(parent_data.menu_item_parent)) item.menu_item_parent = parent_data.menu_item_parent;
		else if (parent_position && before_parent) {
			const possible = Number(await get_post_meta(wp, before_parent, '_menu_item_menu_item_parent')) || 0;
			item.menu_item_parent = to_order.has(possible) ? possible : 0;
		} else item.menu_item_parent = 0;
		await update_post_meta(wp, item.ID, '_menu_item_menu_item_parent', String(Number(item.menu_item_parent) || 0));
		await wp_update_post(wp, item.ID, { menu_order: item.menu_order - 1 });
		await wp_update_post(wp, parent_data.ID, { menu_order: parent_data.menu_order + 1 });
	} else if (!item.menu_order || !parent || !to_order.has(parent) || previous !== parent) {
		// Just make it a child of the previous; keep the order.
		await update_post_meta(wp, item.ID, '_menu_item_menu_item_parent', String(_wp_reset_invalid_menu_item_parent({ ID: item.ID, menu_item_parent: previous }).menu_item_parent));
		await wp_update_post(wp, item.ID, { menu_order: item.menu_order });
	}
}

// @ports wp-admin/nav-menus.php 7.2
export async function nav_menus_php(wp: WP, form: FormData | null): Promise<Response> {
	if (!current_theme_supports(wp, 'menus') && !current_theme_supports(wp, 'widgets')) return wp_die(h`Your theme does not support navigation menus or widgets.`);
	if (!(await current_user_can(wp, 'edit_theme_options'))) {
		return wp_die(h`<h1>You need a higher level of permission.</h1><p>Sorry, you are not allowed to edit theme options on this site.</p>`, '', 403);
	}
	const q = wp.url.searchParams;
	const post: Request = form ? _wp_expand_nav_menu_post_data(parse_str([...form.entries()].filter((e): e is [string, string] => typeof e[1] === 'string'))) : {};
	const r: Request = { ...Object.fromEntries(q.entries()), ...post }; // $_REQUEST
	const state = nav_menus_state(wp);
	const messages: string[] = [];
	let selected_title = '';
	let selected_id = r.menu !== undefined ? Math.trunc(Number(str(r.menu))) || 0 : 0;
	let locations = get_registered_nav_menus(wp);
	let menu_locations = await get_nav_menu_locations(wp);
	const num_locations = Object.keys(locations).length;
	const action = r.action !== undefined ? str(r.action) : 'edit';
	const verify = (nonce: string, act: string) => wp_verify_nonce(wp, str(r[nonce]), act);
	const absint_map = (v: PhpValue | undefined) => Object.fromEntries(Object.entries((v && typeof v === 'object' ? v : {}) as Request).map(([k, x]) => [k, Math.abs(Math.trunc(Number(str(x)))) || 0]));

	switch (action) {
		case 'add-menu-item':
			if (!verify('menu-settings-column-nonce', 'add-menu_item')) return wp_nonce_ays(wp, 'add-menu_item');
			if (r['nav-menu-locations'] !== undefined) await set_theme_mod(wp, 'nav_menu_locations', absint_map(r['menu-locations']));
			else if (r['menu-item'] !== undefined) await wp_save_nav_menu_items(wp, selected_id, r['menu-item'] as Request);
			break;
		case 'move-down-menu-item':
		case 'move-up-menu-item': {
			if (!verify('_wpnonce', 'move-menu_item')) return wp_nonce_ays(wp, 'move-menu_item');
			const item_id = Math.trunc(Number(str(r['menu-item']))) || 0;
			if (await is_nav_menu_item(wp, item_id)) await (action === 'move-up-menu-item' ? move_up : move_down)(wp, item_id, r);
			break;
		}
		case 'delete-menu-item': {
			const item_id = Math.trunc(Number(str(r['menu-item']))) || 0;
			if (!verify('_wpnonce', `delete-menu_item_${item_id}`)) return wp_nonce_ays(wp, `delete-menu_item_${item_id}`);
			if (await is_nav_menu_item(wp, item_id) && await wp_delete_post(wp, item_id)) messages.push(notice('The menu item has been successfully deleted.', 'updated'));
			break;
		}
		case 'delete': {
			if (!verify('_wpnonce', `delete-nav_menu-${selected_id}`)) return wp_nonce_ays(wp, `delete-nav_menu-${selected_id}`);
			if (await is_nav_menu(wp, selected_id)) {
				const deletion = await wp_delete_nav_menu(wp, selected_id);
				if (is_wp_error(deletion)) messages.push(notice(deletion.message, 'error'));
				else messages.push(notice('The menu has been successfully deleted.', 'updated'));
			} else { selected_id = 0; delete r.menu; }
			break;
		}
		case 'delete_menus':
			throw new Error("The Menus screen's bulk delete is not ported yet.");
		case 'update': {
			if (!verify('update-nav-menu-nonce', 'update-nav_menu')) return wp_nonce_ays(wp, 'update-nav_menu');
			// Merge new and existing menu locations if any new ones are set.
			let new_locations: Record<string, number> = {};
			if (post['menu-locations'] !== undefined) { new_locations = absint_map(post['menu-locations']); menu_locations = { ...menu_locations, ...new_locations }; }
			if (selected_id === 0) {
				// Add Menu.
				const title = esc_html(str(post['menu-name'])).trim();
				if (!title) { messages.push(notice('Please enter a valid menu name.', 'error')); break; }
				const made = await wp_update_nav_menu_object(wp, 0, { 'menu-name': title });
				if (is_wp_error(made)) { messages.push(notice(made.message, 'error')); break; }
				selected_id = made;
				selected_title = (await wp_get_nav_menu_object(wp, made))!.name;
				if (r['menu-item'] !== undefined) await wp_save_nav_menu_items(wp, selected_id, { 0: Math.abs(Number(str(r['menu-item']))) || 0 } as Request);
				if (r['zero-menu-state'] !== undefined || post['auto-add-pages']) await wp_nav_menu_update_menu_items(wp, selected_id, selected_title, post);
				if (r['zero-menu-state'] !== undefined) {
					// Auto-save nav_menu_locations: the first one.
					const locs = await get_nav_menu_locations(wp);
					const first = Object.keys(locs)[0];
					if (first !== undefined) locs[first] = selected_id;
					await set_theme_mod(wp, 'nav_menu_locations', locs);
				} else if (Object.keys(new_locations).length) {
					// If locations have been selected for the new menu, save those.
					const locs = await get_nav_menu_locations(wp);
					for (const loc of Object.keys(new_locations)) locs[loc] = selected_id;
					await set_theme_mod(wp, 'nav_menu_locations', locs);
				}
				if (r['use-location'] !== undefined) {
					const locs = await get_nav_menu_locations(wp);
					if (str(r['use-location']) in get_registered_nav_menus(wp)) locs[str(r['use-location'])] = selected_id;
					await set_theme_mod(wp, 'nav_menu_locations', locs);
				}
				return wp_redirect(wp, admin_url(wp, `nav-menus.php?menu=${made}`));
			}
			// Update existing menu: remove menu locations that have been unchecked.
			const posted = (post['menu-locations'] && typeof post['menu-locations'] === 'object' ? post['menu-locations'] : {}) as Request;
			for (const location of Object.keys(locations)) {
				if (!str(posted[location]) && menu_locations[location] === selected_id) delete menu_locations[location];
			}
			await set_theme_mod(wp, 'nav_menu_locations', menu_locations);
			let menu_object = await wp_get_nav_menu_object(wp, selected_id);
			let title = esc_html(str(post['menu-name'])).trim();
			if (!title) { messages.push(notice('Please enter a valid menu name.', 'error')); title = menu_object?.name ?? ''; }
			if (!menu_object) break;
			const updated = await wp_update_nav_menu_object(wp, selected_id, { 'menu-name': title });
			if (is_wp_error(updated)) { messages.push(notice(updated.message, 'error')); break; }
			menu_object = await wp_get_nav_menu_object(wp, updated);
			selected_title = menu_object!.name;
			messages.push(...await wp_nav_menu_update_menu_items(wp, updated, selected_title, post));
			if (selected_id !== updated) return wp_redirect(wp, admin_url(wp, `nav-menus.php?menu=${updated}`));
			break;
		}
		case 'locations':
			if (!num_locations) return wp_redirect(wp, admin_url(wp, 'nav-menus.php'));
			if (post['menu-locations'] !== undefined) {
				if (!verify('_wpnonce', 'save-menu-locations')) return wp_nonce_ays(wp, 'save-menu-locations');
				menu_locations = { ...menu_locations, ...absint_map(post['menu-locations']) };
				await set_theme_mod(wp, 'nav_menu_locations', menu_locations);
				messages.push(notice('Menu locations updated.', 'updated'));
			}
			break;
	}

	const nav_menus = await wp_get_nav_menus(wp);
	const menu_count = nav_menus.length;
	const add_new_screen = q.has('menu') && (Math.trunc(Number(q.get('menu'))) || 0) === 0;
	const locations_screen = q.get('action') === 'locations';
	const page_count = (await wp.db.prepare("SELECT COUNT(*) n FROM wp_posts WHERE post_type = 'page' AND post_status = 'publish'").first<{ n: number }>())?.n ?? 0;
	// If we have one registered menu location, and zero menus, we take them right into editing their first menu.
	const one_theme_location_no_menus = Object.keys(get_registered_nav_menus(wp)).length === 1 && !add_new_screen && !nav_menus.length && page_count > 0;
	state.one_theme_location_no_menus = one_theme_location_no_menus;
	wp_localize_script(wp, 'nav-menu', 'menus', {
		oneThemeLocationNoMenus: one_theme_location_no_menus, moveUp: 'Move up one', moveDown: 'Move down one', moveToTop: 'Move to the top', moveUnder: 'Move under %s',
		moveOutFrom: 'Move out from under %s', under: 'Under %s', outFrom: 'Out from under %s', menuFocus: 'Edit %1$s (%2$s, %3$d of %4$d)',
		subMenuFocus: 'Edit %1$s (%2$s, sub-item %3$d of %4$d under %5$s)', subMenuMoreDepthFocus: 'Edit %1$s (%2$s, sub-item %3$d of %4$d under %5$s, level %6$d)',
		menuItemDeletion: 'item %s', itemsDeleted: 'Deleted menu item: %s.', itemAdded: 'Menu item added', itemRemoved: 'Menu item removed', movedUp: 'Menu item moved up',
		movedDown: 'Menu item moved down', movedTop: 'Menu item moved to the top', movedLeft: 'Menu item moved out of submenu', movedRight: 'Menu item is now a sub-item',
		parentUpdated: 'Menu parent updated', orderUpdated: 'Menu order updated',
	});
	// Redirect to add screen if there are no menus and this user has either zero or more than one registered menu location
	// (the page is still printed after the Location header, as wp_redirect() without exit does).
	const redirect = menu_count === 0 && !add_new_screen && !one_theme_location_no_menus ? admin_url(wp, 'nav-menus.php?action=edit&menu=0') : '';

	// Get recently edited nav menu.
	let recently_edited = Math.abs(Number(await get_user_meta(wp.db, wp.user!.ID, 'nav_menu_recently_edited')) || 0);
	if (!recently_edited && await is_nav_menu(wp, selected_id)) recently_edited = selected_id;
	// Use $recently_edited if none are selected.
	if (!selected_id && !q.has('menu') && await is_nav_menu(wp, recently_edited)) selected_id = recently_edited;
	// On deletion of menu, if another menu exists, show it.
	if (!add_new_screen && menu_count > 0 && q.get('action') === 'delete') selected_id = nav_menus[0].term_id;
	if (one_theme_location_no_menus) selected_id = 0;
	else if (!selected_id && nav_menus.length && !add_new_screen) selected_id = nav_menus[0].term_id;
	// Update the user's setting.
	if (selected_id !== recently_edited && await is_nav_menu(wp, selected_id)) await update_user_meta(wp.db, wp.user!.ID, 'nav_menu_recently_edited', selected_id);
	// If there's a menu, get its name.
	if (!selected_title && await is_nav_menu(wp, selected_id)) selected_title = (await wp_get_nav_menu_object(wp, selected_id))?.name ?? '';
	state.selected_id = selected_id;
	const truncated = (name: string) => (name.length > 40 ? `${name.slice(0, 40)}&hellip;` : name); // wp_html_excerpt( name, 40, '&hellip;' )
	if (current_theme_supports(wp, 'menus')) { locations = get_registered_nav_menus(wp); menu_locations = await get_nav_menu_locations(wp); }

	// Calling wp_get_nav_menu_to_edit generates $_wp_nav_menu_max_depth.
	state.max_depth = 0;
	let menu_items_count = -1, edit_markup: string | null = null;
	if (await is_nav_menu(wp, selected_id)) {
		menu_items_count = ((await wp_get_nav_menu_items(wp, selected_id, { post_status: 'any' })) || []).length;
		edit_markup = await wp_get_nav_menu_to_edit(wp, selected_id);
	}
	const boxes = await wp_nav_menu_setup(wp);
	await wp_initial_nav_menu_meta_boxes(wp, boxes);
	if (!current_theme_supports(wp, 'menus') && !num_locations) {
		messages.push(notice(`Your theme does not natively support menus, but you can use them in sidebars by adding a &#8220;Navigation Menu&#8221; widget on the <a href="${admin_url(wp, 'widgets.php')}">Widgets</a> screen.`, 'updated'));
	}

	const focus: Record<string, string> = locations_screen ? { 'autofocus[section]': 'menu_locations' } : { 'autofocus[panel]': 'nav_menus' };
	const customize = (await current_user_can(wp, 'customize'))
		? ` <a class="page-title-action hide-if-no-customize" href="${esc_url(add_query_arg({ ...focus, return: remove_query_arg(wp_removable_query_args(), wp.url.pathname + wp.url.search) }, admin_url(wp, 'customize.php')))}">Manage with Live Preview</a>` : '';
	const edit_active = !q.has('action') || q.get('action') !== 'locations';
	const tabs = `	<nav class="nav-tab-wrapper wp-clearfix" aria-label="Secondary menu">
		<a href="${esc_url(admin_url(wp, 'nav-menus.php'))}" class="nav-tab${edit_active ? ' nav-tab-active' : ''}"${edit_active ? ' aria-current="page"' : ''}>Edit Menus</a>
		${num_locations && menu_count ? `			<a href="${esc_url(admin_url(wp, 'nav-menus.php?action=locations'))}" class="nav-tab${locations_screen ? ' nav-tab-active' : ''}"${locations_screen ? ' aria-current="page"' : ''}>Manage Locations</a>
			` : ''}	</nav>
	${messages.map(m => `${m}\n`).join('')}	`;

	let main: string;
	if (locations_screen) {
		const rows = Object.entries(locations).map(([location, name]) => {
			const options = nav_menus.map(menu => {
				const selected = menu_locations[location] === menu.term_id;
				return `									<option ${selected ? 'data-orig="true"' : ''} ${selected ? " selected='selected'" : ''} value="${menu.term_id}">
										${truncated(menu.name)}									</option>
								`;
			}).join('');
			const edit = menu_locations[location] !== undefined && menu_locations[location] !== 0 ? `								<span class="locations-edit-menu-link">
									<a href="${esc_url(add_query_arg({ action: 'edit', menu: menu_locations[location] }, admin_url(wp, 'nav-menus.php')))}">
											<span aria-hidden="true">Edit</span>
											<span class="screen-reader-text">Edit selected menu</span>
										</a>								</span>
								` : '';
			return `					<tr class="menu-locations-row">
						<td class="menu-location-title"><label for="locations-${location}">${name}</label></td>
						<td class="menu-location-menus">
							<select name="menu-locations[${location}]" id="locations-${location}">
								<option value="0">&mdash; Select a Menu &mdash;</option>
								${options}							</select>
							<div class="locations-row-links">
								${edit}								<span class="locations-add-menu-link">
									<a href="${esc_url(add_query_arg({ action: 'edit', menu: 0, 'use-location': location }, admin_url(wp, 'nav-menus.php')))}">Use new menu</a>								</span>
							</div><!-- .locations-row-links -->
						</td><!-- .menu-location-menus -->
					</tr><!-- .menu-locations-row -->
				`;
		}).join('');
		main = `${num_locations === 1 ? '<p>Your theme supports one menu. Select which menu you would like to use.</p>' : `<p>Your theme supports ${num_locations} menus. Select which menu appears in each location.</p>`}	<div id="menu-locations-wrap">
		<form method="post" action="${esc_url(admin_url(wp, 'nav-menus.php?action=locations'))}">
			<table class="widefat fixed" id="menu-locations-table">
				<thead>
				<tr>
					<th scope="col" class="manage-column column-locations">Menu Location</th>
					<th scope="col" class="manage-column column-menus">Assigned Menu</th>
				</tr>
				</thead>
				<tbody class="menu-locations">
				${rows}				</tbody>
			</table>
			<p class="button-controls wp-clearfix"><input type="submit" name="nav-menu-locations" id="nav-menu-locations" class="button button-primary left" value="Save Changes"  /></p>
			${wp_nonce_field(wp, 'save-menu-locations', '_wpnonce')}			<input type="hidden" name="menu" id="nav-menu-meta-object-id" value="${esc_attr(String(selected_id))}" />
		</form>
	</div><!-- #menu-locations-wrap -->
			`;
	} else {
		let manage: string;
		if (menu_count < 1) {
			manage = `		<span class="first-menu-message">
			Create your first menu below.			<span class="screen-reader-text">
				Fill in the Menu Name and click the Create Menu button to create your first menu.			</span>
		</span><!-- /first-menu-message -->
		`;
		} else if (menu_count < 2) {
			manage = `		<span class="add-edit-menu-action">
			Edit your menu below, or <a href="${esc_url(add_query_arg({ action: 'edit', menu: 0 }, admin_url(wp, 'nav-menus.php')))}">create a new menu</a>. Do not forget to save your changes!			<span class="screen-reader-text">
				Click the Save Menu button to save your changes.			</span>
		</span><!-- /add-edit-menu-action -->
		`;
		} else {
			const option = (menu: typeof nav_menus[number]) => {
				let label = esc_html(truncated(menu.name));
				const assigned = Object.entries(menu_locations).filter(([, id]) => id === menu.term_id).map(([loc]) => locations[loc]).filter(Boolean);
				if (assigned.length) label += ` (${assigned.slice(0, 3).join(', ')}${assigned.length > 3 ? ' &hellip;' : ''})`;
				return `									<option value="${esc_attr(String(menu.term_id))}" ${menu.term_id === selected_id ? " selected='selected'" : ''}>
						${label}					</option>
				`;
			};
			manage = `			<form method="get" action="${esc_url(admin_url(wp, 'nav-menus.php'))}">
			<input type="hidden" name="action" value="edit" />
			<label for="select-menu-to-edit" class="selected-menu">Select a menu to edit:</label>
			<select name="menu" id="select-menu-to-edit">
				${add_new_screen ? `					<option value="0" selected="selected">&mdash; Select &mdash;</option>
				` : ''}${nav_menus.map(option).join('')}			</select>
			<span class="submit-btn"><input type="submit" class="button" value="Select"></span>
			<span class="add-new-menu-action">
				or <a href="${esc_url(add_query_arg({ action: 'edit', menu: 0 }, admin_url(wp, 'nav-menus.php')))}">create a new menu</a>. Do not forget to save your changes!				<span class="screen-reader-text">
					Click the Save Menu button to save your changes.				</span>
			</span><!-- /add-new-menu-action -->
		</form>
			`;
		}
		const disabled_class = q.has('menu') && (Math.trunc(Number(q.get('menu'))) || 0) === 0 ? ' metabox-holder-disabled' : '';
		const accordion = await do_accordion_sections(wp, 'nav-menus', boxes);
		const hide_style = menu_items_count === 0 ? 'style="display: none;"' : '';
		const starter = one_theme_location_no_menus
			? 'Edit your default menu by adding or removing items. Drag the items into the order you prefer. Click Create Menu to save your changes.'
			: 'Drag the items into the order you prefer. Click the arrow on the right of the item to reveal additional configuration options.';
		const name_val = one_theme_location_no_menus ? 'value="Menu 1"' : `value="${esc_attr(selected_title)}"`;
		const auto_add_option = (await get_option(wp, 'nav_menu_options', false)) as { auto_add?: Record<string, number> } | false;
		const auto_add = !!auto_add_option && auto_add_option.auto_add !== undefined && Object.values(auto_add_option.auto_add).map(Number).includes(selected_id);
		const location_fields = Object.entries(locations).map(async ([location, description]) => {
			const checked = menu_locations[location] !== undefined && selected_id !== 0 && menu_locations[location] === selected_id;
			const set_id = menu_locations[location] && menu_locations[location] !== selected_id ? `theme-location-set-${location}` : '';
			return `											<div class="menu-settings-input checkbox-input">
												<input type="checkbox"${checked ? " checked='checked'" : ''}													name="menu-locations[${esc_attr(location)}]"
													id="locations-${esc_attr(location)}"
													value="${esc_attr(String(selected_id))}"
													${set_id ? `														aria-describedby="${esc_attr(set_id)}"
													` : ''}												/>
												<label for="locations-${esc_attr(location)}">
													${esc_html(description)}												</label>
												${set_id ? `													<span class="theme-location-set" id="${esc_attr(set_id)}">
														(Currently set to: ${await is_nav_menu(wp, menu_locations[location]) ? esc_html((await wp_get_nav_menu_object(wp, menu_locations[location]))!.name) : 'an unknown menu'})													</span>
												` : ''}											</div>
										`;
		});
		const save_label = selected_id ? 'Save Menu' : 'Create Menu';
		main = `	<div class="manage-menus">
		${manage}	</div><!-- /manage-menus -->
	<div id="nav-menus-frame" class="wp-clearfix">
	<div id="menu-settings-column" class="metabox-holder${disabled_class}">

		<div class="clear"></div>

		<form id="nav-menu-meta" class="nav-menu-meta" method="post" enctype="multipart/form-data">
			<input type="hidden" name="menu" id="nav-menu-meta-object-id" value="${esc_attr(String(selected_id))}" />
			<input type="hidden" name="action" value="add-menu-item" />
			${wp_nonce_field(wp, 'add-menu_item', 'menu-settings-column-nonce')}			<h2>Add menu items</h2>
			${accordion}		</form>

	</div><!-- /#menu-settings-column -->
	<div id="menu-management-liquid">
		<div id="menu-management">
			<form id="update-nav-menu" method="post" enctype="multipart/form-data">
				<h2>Menu structure</h2>
				<div class="menu-edit">
					<input type="hidden" name="nav-menu-data">
					${wp_nonce_field(wp, 'closedpostboxes', 'closedpostboxesnonce', false)}${wp_nonce_field(wp, 'meta-box-order', 'meta-box-order-nonce', false)}${wp_nonce_field(wp, 'update-nav_menu', 'update-nav-menu-nonce')}${one_theme_location_no_menus ? `						<input type="hidden" name="zero-menu-state" value="true" />
						` : ''}					<input type="hidden" name="action" value="update" />
					<input type="hidden" name="menu" id="menu" value="${esc_attr(String(selected_id))}" />
					<div id="nav-menu-header">
						<div class="major-publishing-actions wp-clearfix">
							<label class="menu-name-label" for="menu-name">Menu Name</label>
							<input name="menu-name" id="menu-name" type="text" class="menu-name regular-text menu-item-textbox form-required" required="required" ${name_val}${add_new_screen ? ' aria-describedby="menu-name-desc"' : ''} />
							<div class="publishing-action">
								<input type="submit" name="save_menu" id="save_menu_header" class="button button-primary button-large menu-save" value="${save_label}"  />							</div><!-- END .publishing-action -->
						</div><!-- END .major-publishing-actions -->
					</div><!-- END .nav-menu-header -->
					<div id="post-body">
						<div id="post-body-content" class="wp-clearfix">
							${!add_new_screen ? `																<div class="drag-instructions post-body-plain" ${hide_style}>
									<p>${starter}</p>
								</div>

								<div id="nav-menu-bulk-actions-top" class="bulk-actions" ${hide_style}>
									<label class="bulk-select-button" for="bulk-select-switcher-top">
										<input type="checkbox" id="bulk-select-switcher-top" name="bulk-select-switcher-top" class="bulk-select-switcher">
										<span class="bulk-select-button-label">Bulk Select</span>
									</label>
								</div>

								${edit_markup ?? `									<ul class="menu" id="menu-to-edit"></ul>
								`}
							` : ''}
							${add_new_screen ? `								<p class="post-body-plain" id="menu-name-desc">Give your menu a name, then click Create Menu.</p>
								${q.has('use-location') ? `									<input type="hidden" name="use-location" value="${esc_attr(q.get('use-location')!)}" />
								` : ''}
								` : ''}
							${!add_new_screen ? `								<div id="nav-menu-bulk-actions-bottom" class="bulk-actions" ${hide_style}>
									<label class="bulk-select-button" for="bulk-select-switcher-bottom">
										<input type="checkbox" id="bulk-select-switcher-bottom" name="bulk-select-switcher-top" class="bulk-select-switcher">
										<span class="bulk-select-button-label">Bulk Select</span>
									</label>
									<input type="button" class="deletion menu-items-delete disabled" value="Remove Selected Items">
									<div id="pending-menu-items-to-delete">
										<p>List of menu items selected for deletion:</p>
										<ul></ul>
									</div>
								</div>
							` : ''}
							<div class="menu-settings" ${one_theme_location_no_menus ? 'style="display: none;"' : ''}>
								<h3>Menu Settings</h3>
								
								<fieldset class="menu-settings-group auto-add-pages">
									<legend class="menu-settings-group-name howto">Auto add pages</legend>
									<div class="menu-settings-input checkbox-input">
										<input type="checkbox"${auto_add ? " checked='checked'" : ''} name="auto-add-pages" id="auto-add-pages" value="1" /> <label for="auto-add-pages">Automatically add new top-level pages to this menu</label>
									</div>
								</fieldset>

								${current_theme_supports(wp, 'menus') ? `
									<fieldset class="menu-settings-group menu-theme-locations">
										<legend class="menu-settings-group-name howto">Menu location</legend>
										${(await Promise.all(location_fields)).join('')}									</fieldset>

								` : ''}
							</div>
						</div><!-- /#post-body-content -->
					</div><!-- /#post-body -->
					<div id="nav-menu-footer">
						<div class="major-publishing-actions">
							<div class="publishing-action">
								<input type="submit" name="save_menu" id="save_menu_footer" class="button button-primary button-large menu-save" value="${save_label}"  />							</div><!-- END .publishing-action -->
							${menu_count > 0 ? `
								${add_new_screen ? `								<span class="cancel-action">
									<a class="submitcancel cancellation menu-cancel" href="${esc_url(admin_url(wp, 'nav-menus.php'))}">Cancel</a>								</span><!-- END .cancel-action -->
								` : `								<span class="delete-action">
									<a class="submitdelete deletion menu-delete" href="${esc_url(wp_nonce_url(wp, add_query_arg({ action: 'delete', menu: selected_id }, admin_url(wp, 'nav-menus.php')), `delete-nav_menu-${selected_id}`))}">Delete Menu</a>								</span><!-- END .delete-action -->
								`}
							` : ''}						</div><!-- END .major-publishing-actions -->
					</div><!-- /#nav-menu-footer -->
				</div><!-- /.menu-edit -->
			</form><!-- /#update-nav-menu -->
		</div><!-- /#menu-management -->
	</div><!-- /#menu-management-liquid -->
	</div><!-- /#nav-menus-frame -->
	`;
	}

	const body = `<div class="wrap">
	<h1 class="wp-heading-inline">Menus</h1>
	${customize}
	<hr class="wp-header-end">

${tabs}${main}</div><!-- /.wrap-->
`;
	const response = await admin_page(wp, {
		title: 'Menus', hook_suffix: 'nav-menus.php', screen_id: 'nav-menus', parent_file: 'themes.php', submenu_file: 'nav-menus.php',
		scripts: ['nav-menu', ...(wp_is_mobile(wp) ? ['jquery-touch-punch'] : [])], late_scripts: locations_screen ? [] : ['accordion'], // do_accordion_sections enqueues it
		body_class: ` menu-max-depth-${state.max_depth}`,
		screen: {
			help_tabs: locations_screen ? HELP_LOCATIONS : HELP_EDIT(wp), help_sidebar: HELP_SIDEBAR,
			options: locations_screen ? undefined : await screen_options(wp, boxes), nonce: wp_create_nonce(wp, 'screen-options-nonce'),
		},
		body,
	});
	if (!redirect) return response;
	const headers = new Headers(response.headers);
	headers.set('Location', redirect);
	return new Response(response.body, { status: 302, headers });
}
