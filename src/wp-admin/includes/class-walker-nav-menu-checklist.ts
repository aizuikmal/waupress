// ← wp-admin/includes/class-walker-nav-menu-checklist.php: the Menus screen's lists of things to add (pages, posts,
// terms) as checkboxes, each with the hidden fields of the menu item it would make.
import { esc_attr } from '../../html';
import type { WP } from '../../wp-settings';
import { esc_textarea, esc_url } from '../../wp-includes/formatting';
import type { MenuItem } from '../../wp-includes/nav-menu';
import { Walker_Nav_Menu } from '../../wp-includes/nav-menu-template';
import { apply_the_title } from '../../wp-includes/post-template';
import type { Out } from '../../wp-includes/class-wp-walker';
import type { NavMenuArgs } from '../../wp-includes/nav-menu-template';
import { esc_html } from '../../html';
import { nav_menus_state, wp_nav_menu_disabled_check } from './nav-menu';
import { _post_states, get_post_states } from './template';

// @ports wp-admin/includes/class-walker-nav-menu-checklist.php Walker_Nav_Menu_Checklist 7.2
export class Walker_Nav_Menu_Checklist extends Walker_Nav_Menu {
	constructor(private wp_: WP, fields: { parent: string; id: string } | false = false) {
		super('');
		this.init(wp_);
		if (fields) this.db_fields = fields;
	}

	// @ports wp-admin/includes/class-walker-nav-menu-checklist.php Walker_Nav_Menu_Checklist::start_lvl 7.2
	override async start_lvl(out: Out, depth: number) {
		out.s += `\n${'\t'.repeat(depth)}<ul class='children'>\n`;
	}
	// @ports wp-admin/includes/class-walker-nav-menu-checklist.php Walker_Nav_Menu_Checklist::end_lvl 7.2
	override async end_lvl(out: Out, depth: number) {
		out.s += `\n${'\t'.repeat(depth)}</ul>`;
	}
	// @ports wp-admin/includes/class-walker-nav-menu-checklist.php Walker_Nav_Menu_Checklist::start_el 7.2
	override async start_el(out: Out, item: MenuItem, depth: number, _args: NavMenuArgs) {
		const wp = this.wp_;
		const state = nav_menus_state(wp);
		state.placeholder = state.placeholder < 0 ? state.placeholder - 1 : -1;
		const possible_object_id = item.post_type === 'nav_menu_item' ? item.object_id : state.placeholder;
		const possible_db_id = item.ID && Number(possible_object_id) > 0 ? Number(item.ID) : 0;
		const indent = depth ? '\t'.repeat(depth) : '';
		const name = (field: string) => `menu-item[${possible_object_id}][${field}]`;
		out.s += `${indent}<li><label class="menu-item-title"><input type="checkbox"${wp_nav_menu_disabled_check(wp, state.selected_id)} class="menu-item-checkbox${item.front_or_home ? ' add-to-top' : ''}" name="${name('menu-item-object-id')}" value="${esc_attr(String(item.object_id))}" /> `;
		const title = item.label ? item.label : item.post_type !== undefined ? apply_the_title(item.post_title) : undefined;
		out.s += esc_html(title ?? item.title);
		// Append post states.
		if (!item.label && item.post_type === 'page') out.s += _post_states(await get_post_states(wp, item));
		out.s += '</label>';
		// Menu item hidden fields.
		out.s += `<input type="hidden" class="menu-item-db-id" name="${name('menu-item-db-id')}" value="${possible_db_id}" />`;
		out.s += `<input type="hidden" class="menu-item-object" name="${name('menu-item-object')}" value="${esc_attr(item.object ?? '')}" />`;
		out.s += `<input type="hidden" class="menu-item-parent-id" name="${name('menu-item-parent-id')}" value="${esc_attr(String(item.menu_item_parent ?? ''))}" />`;
		out.s += `<input type="hidden" class="menu-item-type" name="${name('menu-item-type')}" value="${esc_attr(item.type ?? '')}" />`;
		out.s += `<input type="hidden" class="menu-item-title" name="${name('menu-item-title')}" value="${esc_textarea(item.title)}" />`;
		out.s += `<input type="hidden" class="menu-item-url" name="${name('menu-item-url')}" value="${esc_url(item.url)}" />`;
		out.s += `<input type="hidden" class="menu-item-target" name="${name('menu-item-target')}" value="${esc_attr(item.target ?? '')}" />`;
		out.s += `<input type="hidden" class="menu-item-attr-title" name="${name('menu-item-attr-title')}" value="${esc_textarea(item.attr_title ?? '')}" />`;
		out.s += `<input type="hidden" class="menu-item-classes" name="${name('menu-item-classes')}" value="${esc_textarea(item.classes.join(' '))}" />`;
		out.s += `<input type="hidden" class="menu-item-xfn" name="${name('menu-item-xfn')}" value="${esc_textarea(item.xfn ?? '')}" />`;
	}
}
