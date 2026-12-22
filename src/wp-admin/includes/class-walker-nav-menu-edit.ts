// ← wp-admin/includes/class-walker-nav-menu-edit.php: a menu's items as the Menus screen edits them (each with its
// settings panel); the nesting is drawn by depth classes, not by nested lists.
import { esc_attr, esc_html } from '../../html';
import { admin_url, type WP } from '../../wp-settings';
import { esc_textarea, esc_url } from '../../wp-includes/formatting';
import { add_query_arg, remove_query_arg, wp_nonce_url } from '../../wp-includes/functions';
import type { MenuItem } from '../../wp-includes/nav-menu';
import { Walker_Nav_Menu, type NavMenuArgs } from '../../wp-includes/nav-menu-template';
import { theme_post_types, get_post } from '../../wp-includes/post';
import { get_term } from '../../wp-includes/taxonomy';
import type { Out } from '../../wp-includes/class-wp-walker';
import { nav_menus_state } from './nav-menu';

const REMOVED_ARGS = ['action', 'customlink-tab', 'edit-menu-item', 'menu-item', 'page-tab', '_wpnonce'];

// @ports wp-admin/includes/class-walker-nav-menu-edit.php Walker_Nav_Menu_Edit 7.2
export class Walker_Nav_Menu_Edit extends Walker_Nav_Menu {
	constructor(private wp_: WP) { super(''); this.init(wp_); }

	override async start_lvl() { /* no nested lists */ }
	override async end_lvl() { /* no nested lists */ }

	// @ports wp-admin/includes/class-walker-nav-menu-edit.php Walker_Nav_Menu_Edit::start_el 7.2
	override async start_el(out: Out, item: MenuItem, depth: number, _args: NavMenuArgs) {
		const wp = this.wp_;
		const state = nav_menus_state(wp);
		state.max_depth = Math.max(depth, state.max_depth);
		const item_id = esc_attr(String(item.ID));
		const editing = wp.url.searchParams.get('edit-menu-item');
		let original_title: string | false = false;
		if (item.type === 'taxonomy') {
			const term = await get_term(wp, Number(item.object_id), item.object);
			if (term) original_title = term.name;
		} else if (item.type === 'post_type') {
			const post = await get_post(wp, Number(item.object_id));
			if (post) original_title = post.post_title; // get_the_title: no prefixes in wp-admin
		} else if (item.type === 'post_type_archive') {
			const type = theme_post_types(wp).find(t => t.name === item.object);
			if (type) original_title = type.labels.archives ?? type.labels.name;
		}
		const classes = [`menu-item menu-item-depth-${depth}`, `menu-item-${esc_attr(item.object)}`, `menu-item-edit-${editing === item_id ? 'active' : 'inactive'}`];
		let title = item.title;
		if (item._invalid) { classes.push('menu-item-invalid'); title = `${item.title} (Invalid)`; }
		else if (item.post_status === 'draft') { classes.push('pending'); title = `${item.title} (Pending)`; }
		title = item.label === undefined || item.label === '' ? title : item.label;
		const submenu_text = depth === 0 ? 'style="display: none;"' : '';
		const base = remove_query_arg(REMOVED_ARGS, admin_url(wp, 'nav-menus.php'));
		const move = (dir: 'up' | 'down') => wp_nonce_url(wp, add_query_arg({ action: `move-${dir}-menu-item`, 'menu-item': item_id }, base), 'move-menu_item');
		const edit_url = editing === item_id ? admin_url(wp, 'nav-menus.php')
			: add_query_arg({ 'edit-menu-item': item_id }, remove_query_arg(REMOVED_ARGS, admin_url(wp, `nav-menus.php`))) + `#menu-item-settings-${item_id}`;
		const delete_url = wp_nonce_url(wp, add_query_arg({ action: 'delete-menu-item', 'menu-item': item_id }, admin_url(wp, 'nav-menus.php')), `delete-menu_item_${item_id}`);
		const cancel_url = esc_url(add_query_arg({ 'edit-menu-item': item_id, cancel: Math.floor(Date.now() / 1000) }, admin_url(wp, 'nav-menus.php')));
		out.s += `		<li id="menu-item-${item_id}" class="${classes.join(' ')}">
			<div class="menu-item-bar">
				<div class="menu-item-handle">
					<label class="item-title" for="menu-item-checkbox-${item_id}">
						<input id="menu-item-checkbox-${item_id}" type="checkbox" class="menu-item-checkbox" data-menu-item-id="${item_id}" disabled="disabled" />
						<span class="menu-item-title">${esc_html(title)}</span>
						<span class="is-submenu" ${submenu_text}>sub item</span>
					</label>
					<span class="item-controls">
						<span class="item-type">${esc_html(item.type_label)}</span>
						<span class="item-order hide-if-js">
							<a href="${move('up')}" class="item-move-up" aria-label="Move up">&#8593;</a>							|
							<a href="${move('down')}" class="item-move-down" aria-label="Move down">&#8595;</a>						</span>
						<a class="item-edit" id="edit-${item_id}" href="${esc_url(edit_url)}" aria-label="Edit menu item"><span class="screen-reader-text">Edit</span></a>					</span>
				</div>
			</div>

			<div class="menu-item-settings wp-clearfix" id="menu-item-settings-${item_id}">
				${item.type === 'custom' ? `					<p class="field-url description description-wide">
						<label for="edit-menu-item-url-${item_id}">
							URL<br />
							<input type="text" id="edit-menu-item-url-${item_id}" class="widefat code edit-menu-item-url" name="menu-item-url[${item_id}]" value="${esc_url(item.url)}" />
						</label>
					</p>
				` : ''}				<p class="description description-wide">
					<label for="edit-menu-item-title-${item_id}">
						Navigation Label<br />
						<input type="text" id="edit-menu-item-title-${item_id}" class="widefat edit-menu-item-title" name="menu-item-title[${item_id}]" value="${esc_textarea(item.title)}" />
					</label>
				</p>
				<p class="field-title-attribute field-attr-title description description-wide">
					<label for="edit-menu-item-attr-title-${item_id}">
						Title Attribute<br />
						<input type="text" id="edit-menu-item-attr-title-${item_id}" class="widefat edit-menu-item-attr-title" name="menu-item-attr-title[${item_id}]" value="${esc_textarea(item.post_excerpt)}" />
					</label>
				</p>
				<p class="field-link-target description">
					<label for="edit-menu-item-target-${item_id}">
						<input type="checkbox" id="edit-menu-item-target-${item_id}" value="_blank" name="menu-item-target[${item_id}]"${item.target === '_blank' ? " checked='checked'" : ''} />
						Open link in a new tab					</label>
				</p>
				<div class="description-group">
					<p class="field-css-classes description description-thin">
						<label for="edit-menu-item-classes-${item_id}">
							CSS Classes (optional)<br />
							<input type="text" id="edit-menu-item-classes-${item_id}" class="widefat code edit-menu-item-classes" name="menu-item-classes[${item_id}]" value="${esc_textarea(item.classes.join(' '))}" />
						</label>
					</p>
					<p class="field-xfn description description-thin">
						<label for="edit-menu-item-xfn-${item_id}">
							Link Relationship (XFN)<br />
							<input type="text" id="edit-menu-item-xfn-${item_id}" class="widefat code edit-menu-item-xfn" name="menu-item-xfn[${item_id}]" value="${esc_textarea(item.xfn)}" />
						</label>
					</p>
				</div>
				<p class="field-description description description-wide">
					<label for="edit-menu-item-description-${item_id}">
						Description<br />
						<textarea id="edit-menu-item-description-${item_id}" class="widefat edit-menu-item-description" rows="3" cols="20" name="menu-item-description[${item_id}]">${esc_textarea(item.description)}</textarea>
						<span class="description">The description will be displayed in the menu if the active theme supports it.</span>
					</label>
				</p>

					
				<div class="field-move-combo description-group">
					<p class="description description-wide">
						<label for="edit-menu-item-parent-${item_id}">
							Menu Parent						</label>
						<select class="edit-menu-item-parent widefat" id="edit-menu-item-parent-${item_id}" name="menu-item-parent[${item_id}]">
						</select>
					</p>
					<p class="description description-wide">
						<label for="edit-menu-item-order-${item_id}">
							Menu Order						</label>
						<select class="edit-menu-item-order widefat" id="edit-menu-item-order-${item_id}" name="menu-item-order[${item_id}]">
						</select>
					</p>
				</div>

				
				<fieldset class="field-move hide-if-no-js description description-wide">
					<span class="field-move-visual-label" aria-hidden="true">Move</span>
					<button type="button" class="button-link menus-move menus-move-up" data-dir="up">Up one</button>
					<button type="button" class="button-link menus-move menus-move-down" data-dir="down">Down one</button>
					<button type="button" class="button-link menus-move menus-move-left" data-dir="left"></button>
					<button type="button" class="button-link menus-move menus-move-right" data-dir="right"></button>
					<button type="button" class="button-link menus-move menus-move-top" data-dir="top">To the top</button>
				</fieldset>

				<div class="menu-item-actions description-wide submitbox">
					${item.type !== 'custom' && original_title !== false ? `						<p class="link-to-original">
							Original: <a href="${esc_url(item.url)}">${esc_html(original_title)}</a>						</p>
					` : ''}
					<a class="item-delete submitdelete deletion" id="delete-${item_id}" href="${delete_url}">Remove</a>					<span class="meta-sep hide-if-no-js"> | </span>
					<a class="item-cancel submitcancel hide-if-no-js" id="cancel-${item_id}" href="${cancel_url}#menu-item-settings-${item_id}">Cancel</a>				</div>

				<input class="menu-item-data-db-id" type="hidden" name="menu-item-db-id[${item_id}]" value="${item_id}" />
				<input class="menu-item-data-object-id" type="hidden" name="menu-item-object-id[${item_id}]" value="${esc_attr(String(item.object_id))}" />
				<input class="menu-item-data-object" type="hidden" name="menu-item-object[${item_id}]" value="${esc_attr(item.object)}" />
				<input class="menu-item-data-parent-id" type="hidden" name="menu-item-parent-id[${item_id}]" value="${esc_attr(String(item.menu_item_parent))}" />
				<input class="menu-item-data-position" type="hidden" name="menu-item-position[${item_id}]" value="${esc_attr(String(item.menu_order))}" />
				<input class="menu-item-data-type" type="hidden" name="menu-item-type[${item_id}]" value="${esc_attr(item.type)}" />
			</div><!-- .menu-item-settings-->
			<ul class="menu-item-transport"></ul>
		`;
	}
}
