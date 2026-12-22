// ← wp-includes/customize/class-wp-customize-nav-menu-setting.php and class-wp-customize-nav-menu-item-setting.php: the
// Menus panel's settings, `nav_menu[<term id>]` and `nav_menu_item[<post id>]` (a negative id: made in the panel, not saved
// yet), saved when the changeset publishes.
import type { PhpValue } from '../../php';
import type { WP } from '../../wp-settings';
import { get_option, update_option } from '../option';
import { wp_delete_nav_menu, wp_get_nav_menu_object, wp_update_nav_menu_item, wp_update_nav_menu_object } from '../nav-menu';
import { wp_delete_post } from '../post';
import { esc_html } from '../../html';
import { sanitize_text_field, sanitize_url } from '../formatting';
import { sanitize_html_class } from '../general-template';

type Status = 'inserted' | 'updated' | 'deleted' | 'error';
export type NavMenuUpdate = { term_id: number; previous_term_id: number | null; error: string | null; status: Status; saved_value: PhpValue };
export type NavMenuItemUpdate = { post_id: number; previous_post_id: number | null; error: string | null; status: Status };

// One publish: the settings saved so far (a menu item saves its new menu first), and what the save response reports.
export type NavMenusSave = {
	values: Record<string, PhpValue>; menus: Map<number, NavMenuUpdate>; items: Map<number, NavMenuItemUpdate>;
	set_location?: (setting_id: string, term_id: number) => Promise<void>;
};
export const new_nav_menus_save = (values: Record<string, PhpValue>): NavMenusSave => ({ values, menus: new Map(), items: new Map() });

// @ports wp-includes/customize/class-wp-customize-nav-menu-setting.php WP_Customize_Nav_Menu_Setting::value 7.2 (saved)
export async function nav_menu_saved_value(wp: WP, term_id: number): Promise<PhpValue> {
	const value: Record<string, PhpValue> = { name: '', description: '', parent: 0, auto_add: false };
	const term = term_id > 0 ? await wp_get_nav_menu_object(wp, term_id) : null;
	if (!term) return value;
	const options = await get_option(wp, 'nav_menu_options', []);
	const auto_add = options && typeof options === 'object' ? (options as Record<string, PhpValue>).auto_add : null;
	return { name: term.name, description: term.description, parent: term.parent, auto_add: Array.isArray(auto_add) && auto_add.map(Number).includes(term.term_id) };
}

// @ports wp-includes/customize/class-wp-customize-nav-menu-setting.php WP_Customize_Nav_Menu_Setting::filter_nav_menu_options_value 7.2
function filter_nav_menu_options_value(options: Record<string, PhpValue>, menu_id: number, auto_add: boolean): Record<string, PhpValue> {
	const list = (Array.isArray(options.auto_add) ? options.auto_add : []).map(Number).filter(id => id !== menu_id);
	if (auto_add) list.push(menu_id);
	return { ...options, auto_add: list.sort((a, b) => a - b) };
}

// @ports wp-includes/customize/class-wp-customize-nav-menu-setting.php WP_Customize_Nav_Menu_Setting::update 7.2 (no nav menu
// widgets yet)
export async function nav_menu_update(wp: WP, save: NavMenusSave, term_id: number, value: PhpValue): Promise<NavMenuUpdate> {
	const done = save.menus.get(term_id);
	if (done) return done;
	const is_placeholder = term_id < 0;
	const r: NavMenuUpdate = { term_id, previous_term_id: null, error: null, status: 'updated', saved_value: null };
	save.menus.set(term_id, r);
	let auto_add: boolean | null = null;
	if (value === false) {
		if (!is_placeholder) {
			const deleted = await wp_delete_nav_menu(wp, term_id);
			if (deleted && typeof deleted === 'object') { r.status = 'error'; r.error = deleted.error; } else { r.status = 'deleted'; auto_add = false; }
		} else r.status = 'deleted';
	} else {
		const v = value as Record<string, PhpValue>;
		const original = String(v.name ?? '');
		const data = { description: String(v.description ?? ''), parent: Number(v.parent ?? 0), 'menu-name': original };
		let result = await wp_update_nav_menu_object(wp, is_placeholder ? 0 : term_id, data);
		for (let suffix = 2; typeof result === 'object' && result.error === 'menu_exists'; suffix++) {
			data['menu-name'] = `${original} (${suffix})`;
			result = await wp_update_nav_menu_object(wp, is_placeholder ? 0 : term_id, data);
		}
		if (typeof result === 'object') { r.status = 'error'; r.error = result.error; }
		else {
			if (is_placeholder) { r.previous_term_id = term_id; r.term_id = result; r.status = 'inserted'; }
			auto_add = !!v.auto_add;
		}
	}
	if (auto_add !== null) {
		const options = await get_option(wp, 'nav_menu_options', []);
		await update_option(wp, 'nav_menu_options', filter_nav_menu_options_value(options && typeof options === 'object' ? options as Record<string, PhpValue> : {}, r.term_id, auto_add));
	}
	// A location given the new menu's placeholder id gets its real one.
	if (r.status === 'inserted') {
		for (const [id, v] of Object.entries(save.values)) {
			if (/^nav_menu_locations\[/.test(id) && v !== null && Number(v) === r.previous_term_id) {
				save.values[id] = r.term_id;
				await save.set_location?.(id, r.term_id);
			}
		}
	}
	r.saved_value = r.status === 'deleted' ? null : await nav_menu_saved_value(wp, r.term_id);
	return r;
}

// @ports wp-includes/customize/class-wp-customize-nav-menu-item-setting.php WP_Customize_Nav_Menu_Item_Setting::update 7.2
export async function nav_menu_item_update(wp: WP, save: NavMenusSave, post_id: number, value: PhpValue): Promise<NavMenuItemUpdate> {
	const done = save.items.get(post_id);
	if (done) return done;
	const is_placeholder = post_id < 0;
	const r: NavMenuItemUpdate = { post_id, previous_post_id: null, error: null, status: 'updated' };
	save.items.set(post_id, r);
	const fail = (error: string) => { r.status = 'error'; r.error = error; return r; };
	if (value === false) {
		if (!is_placeholder) { if (!(await wp_delete_post(wp, post_id))) return fail('delete_failure'); }
		r.status = 'deleted';
		return r;
	}
	const v = { ...(value as Record<string, PhpValue>) };
	// A menu item of a menu made in the panel: the menu first.
	if (Number(v.nav_menu_term_id) < 0) {
		const menu_id = `nav_menu[${v.nav_menu_term_id}]`;
		if (!(menu_id in save.values)) return fail('unexpected_nav_menu_setting');
		const menu = await nav_menu_update(wp, save, Number(v.nav_menu_term_id), save.values[menu_id]);
		if (menu.status === 'error') return fail('nav_menu_setting_failure');
		if (Number(v.nav_menu_term_id) !== menu.previous_term_id) return fail('unexpected_previous_term_id');
		v.nav_menu_term_id = menu.term_id;
	}
	// A child of an item made in the panel: the parent first.
	if (Number(v.menu_item_parent) < 0) {
		const parent_id = `nav_menu_item[${v.menu_item_parent}]`;
		if (!(parent_id in save.values)) return fail('unexpected_nav_menu_item_setting');
		const parent = await nav_menu_item_update(wp, save, Number(v.menu_item_parent), save.values[parent_id]);
		if (parent.status === 'error') return fail('nav_menu_item_setting_failure');
		if (Number(v.menu_item_parent) !== parent.previous_post_id) return fail('unexpected_previous_post_id');
		v.menu_item_parent = parent.post_id;
	}
	const result = await wp_update_nav_menu_item(wp, Number(v.nav_menu_term_id), is_placeholder ? 0 : post_id, {
		'menu-item-object-id': Number(v.object_id), 'menu-item-object': String(v.object ?? ''), 'menu-item-parent-id': Number(v.menu_item_parent),
		'menu-item-position': Number(v.position), 'menu-item-type': String(v.type ?? ''), 'menu-item-title': String(v.title ?? ''), 'menu-item-url': String(v.url ?? ''),
		'menu-item-description': String(v.description ?? ''), 'menu-item-attr-title': String(v.attr_title ?? ''), 'menu-item-target': String(v.target ?? ''),
		'menu-item-classes': String(v.classes ?? ''), 'menu-item-xfn': String(v.xfn ?? ''), 'menu-item-status': String(v.status ?? ''),
	});
	if (typeof result === 'object') return fail(result.error);
	if (is_placeholder) { r.previous_post_id = post_id; r.post_id = result; r.status = 'inserted'; }
	return r;
}

// @ports wp-includes/formatting.php sanitize_key 7.2
const sanitize_key = (key: PhpValue) => String(key ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
const intval = (v: PhpValue) => Math.trunc(Number(v)) || 0;

// @ports wp-includes/customize/class-wp-customize-nav-menu-setting.php WP_Customize_Nav_Menu_Setting::sanitize 7.2 (false: delete;
// null: invalid)
export function sanitize_nav_menu(value: PhpValue): PhpValue {
	if (value === false) return false;
	if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
	const v = value as Record<string, PhpValue>;
	const name = esc_html(String(v.name ?? '')).trim();
	return { name: name === '' ? '(unnamed)' : name, description: sanitize_text_field(String(v.description ?? '')), parent: Math.max(0, intval(v.parent ?? 0)), auto_add: !!v.auto_add && v.auto_add !== '0' };
}

// @ports wp-includes/customize/class-wp-customize-nav-menu-item-setting.php WP_Customize_Nav_Menu_Item_Setting::sanitize 7.2
// (title_save_pre / excerpt_save_pre / content_save_pre: no filters here; an invalid URL: null)
export function sanitize_nav_menu_item(value: PhpValue): PhpValue {
	if (value === false) return false;
	if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
	const given = value as Record<string, PhpValue>;
	const defaults: Record<string, PhpValue> = {
		object_id: 0, object: '', menu_item_parent: 0, position: 0, type: 'custom', title: '', url: '', target: '', attr_title: '', description: '',
		classes: '', xfn: '', status: 'publish', original_title: '', nav_menu_term_id: 0, _invalid: false,
	};
	const v: Record<string, PhpValue> = Object.fromEntries(Object.keys(defaults).map(k => [k, k in given ? given[k] : defaults[k]]));
	v.position = intval(v.position);
	for (const k of ['object_id', 'menu_item_parent', 'nav_menu_term_id']) v[k] = intval(v[k]);
	for (const k of ['type', 'object', 'target']) v[k] = sanitize_key(v[k]);
	for (const k of ['xfn', 'classes']) v[k] = (Array.isArray(v[k]) ? (v[k] as PhpValue[]).map(String) : String(v[k] ?? '').split(' ')).map(sanitize_html_class).join(' ');
	if (v.url !== '') {
		v.url = sanitize_url(String(v.url));
		if (v.url === '') return null; // 'invalid_url'
	}
	if (v.status !== 'publish') v.status = 'draft';
	v._invalid = !!v._invalid;
	return v;
}
