// ← wp-includes/nav-menu.php: classic navigation menus, read side. A menu is a `nav_menu` term; its items are
// `nav_menu_item` posts in that term, with what they point at in post meta (_menu_item_type, _object, _object_id, …).
// Theme locations are registered per theme (its functions.php) and assigned in the nav_menu_locations theme mod.
import { add_theme_support } from './theme';
import type { PhpValue } from '../php';
import { esc_html } from '../html';
import { home_url, is_admin, type WP } from '../wp-settings';
import { get_post_states } from '../wp-admin/includes/template';
import type { Post } from './class-wp-query';
import { get_theme_mod, set_theme_mod } from './class-wp-customize-manager';
import { sanitize_url } from './formatting';
import { get_permalink } from './link-template';
import { get_option } from './option';
import { add_action, apply_filters, do_action } from './plugin';
import { delete_post_meta, get_post, get_post_meta, theme_post_types, update_post_meta, wp_delete_post, wp_insert_post, wp_update_post } from './post';
import { wp_trim_words } from './post-template';
import { get_term, get_term_link, theme_taxonomies, wp_delete_term, wp_insert_term, wp_update_term, type FullTerm } from './taxonomy';

// A menu item as wp_setup_nav_menu_item() makes it: the post, plus what the item points at.
export type MenuItem = Post & {
	db_id: number; menu_item_parent: string | number; object_id: string | number; object: string; type: string; type_label: string;
	url: string; title: string; target: string; attr_title: string; description: string; classes: string[]; xfn: string;
	current?: boolean; current_item_ancestor?: boolean; current_item_parent?: boolean; _invalid?: boolean;
	label?: string; front_or_home?: boolean; post_parent: number; // the Menus screen's checklists
};
// What wp_setup_nav_menu_item takes: a menu item, another post, a term, or a stand-in object (the Menus screen's Home link
// and post type archives) with some fields set already.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type MenuItemSource = Record<string, any>;

const locations_by_theme = new Map<string, Record<string, string>>();

// @ports wp-includes/nav-menu.php register_nav_menus 7.2 (`theme`: the theme whose functions.php registers them)
export function register_nav_menus(theme: string, locations: Record<string, string>) {
	add_theme_support(theme, 'menus');
	locations_by_theme.set(theme, { ...locations_by_theme.get(theme), ...locations });
}
// @ports wp-includes/nav-menu.php get_registered_nav_menus 7.2
export const get_registered_nav_menus = (wp: WP) => locations_by_theme.get(wp.options.get('stylesheet') ?? '') ?? {};

// @ports wp-includes/nav-menu.php get_nav_menu_locations 7.2
export async function get_nav_menu_locations(wp: WP): Promise<Record<string, number>> {
	const locations = await get_theme_mod(wp, 'nav_menu_locations');
	return locations && typeof locations === 'object' ? Object.fromEntries(Object.entries(locations).map(([k, v]) => [k, Number(v) || 0])) : {};
}

// @ports wp-includes/nav-menu.php has_nav_menu 7.2
export async function has_nav_menu(wp: WP, location: string): Promise<boolean> {
	if (!(location in get_registered_nav_menus(wp))) return false;
	return !!(await get_nav_menu_locations(wp))[location];
}

// @ports wp-includes/nav-menu.php wp_get_nav_menu_object 7.2 (by term id, then slug, then name)
export async function wp_get_nav_menu_object(wp: WP, menu: unknown): Promise<FullTerm | null> {
	if (!menu) return null;
	if (typeof menu === 'object') return (menu as FullTerm).taxonomy === 'nav_menu' ? menu as FullTerm : null;
	let found: FullTerm | null = null;
	if (/^\d+$/.test(String(menu))) found = await get_term(wp, Number(menu), 'nav_menu');
	for (const field of ['slug', 'name'] as const) {
		if (found) break;
		found = (await wp.db.prepare(`SELECT t.term_id, t.name, t.slug, tt.term_taxonomy_id, tt.taxonomy, tt.parent, tt.count, tt.description, t.term_group
			FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = 'nav_menu' AND t.${field} = ? LIMIT 1`).bind(String(menu)).first<FullTerm>()) ?? null;
	}
	return apply_filters(wp, 'wp_get_nav_menu_object', found, menu);
}

// @ports wp-includes/nav-menu.php wp_get_nav_menus 7.2 (every menu, by name)
export async function wp_get_nav_menus(wp: WP): Promise<FullTerm[]> {
	const menus = (await wp.db.prepare(`SELECT t.term_id, t.name, t.slug, tt.term_taxonomy_id, tt.taxonomy, tt.parent, tt.count, tt.description, t.term_group
		FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = 'nav_menu' ORDER BY t.name ASC`).all<FullTerm>()).results;
	return apply_filters(wp, 'wp_get_nav_menus', menus, { orderby: 'name' });
}

// The singular names WordPress's own types and taxonomies have (their labels->singular_name), and the theme's.
const POST_TYPE_LABELS: Record<string, string> = { post: 'Post', page: 'Page', attachment: 'Media', wp_block: 'Pattern' };
const TAXONOMY_SINGULAR: Record<string, string> = { category: 'Category', post_tag: 'Tag', post_format: 'Format' };
const post_type_label = (wp: WP, type: string) => POST_TYPE_LABELS[type] ?? theme_post_types(wp).find(t => t.name === type)?.labels.singular_name;
const taxonomy_label = (wp: WP, tax: string) => TAXONOMY_SINGULAR[tax] ?? theme_taxonomies(wp).find(t => t.name === tax)?.labels.singular_name;
const str = (v: PhpValue) => (v === null || v === false ? '' : String(v));

// @ports wp-includes/link-template.php get_post_type_archive_link 7.2 (a theme's post type with has_archive and its
// rewrite slug, the type's name)
export function get_post_type_archive_link(wp: WP, type: string): string {
	if (type === 'post') return wp.options.get('show_on_front') === 'page' && Number(wp.options.get('page_for_posts')) ? get_permalink(wp, { ID: Number(wp.options.get('page_for_posts')), post_type: 'page' } as Post) : home_url(wp, '/');
	if (!theme_post_types(wp).find(t => t.name === type)?.has_archive) return '';
	return wp.options.get('permalink_structure') ? home_url(wp, `${type}/`) : home_url(wp, `?post_type=${type}`);
}

// @ports wp-includes/nav-menu.php wp_setup_nav_menu_item 7.2 (the fields already set on the object are kept; then the
// wp_setup_nav_menu_item filter)
export async function wp_setup_nav_menu_item(wp: WP, source: MenuItemSource): Promise<MenuItem> {
	const item = source as MenuItem;
	const meta = async (k: string) => str(await get_post_meta(wp, item.ID, k));
	const keep = async <K extends keyof MenuItem>(field: K, value: () => Promise<MenuItem[K]> | MenuItem[K]) => { if (item[field] === undefined) item[field] = await value(); };
	if (item.post_type !== undefined && item.post_type === 'nav_menu_item') {
		item.db_id = Number(item.ID);
		await keep('menu_item_parent', () => meta('_menu_item_menu_item_parent'));
		await keep('object_id', () => meta('_menu_item_object_id'));
		await keep('object', () => meta('_menu_item_object'));
		await keep('type', () => meta('_menu_item_type'));
		if (item.type === 'post_type') {
			const label = post_type_label(wp, item.object);
			if (label) {
				item.type_label = label;
				// Denote post states for special pages (only in the admin).
				if (is_admin(wp)) {
					const target = await get_post(wp, Number(item.object_id));
					const states = target ? await get_post_states(wp, target) : [];
					if (states.length) item.type_label = states.join(', ').replace(/<[^>]*>/g, '').trim();
				}
			} else { item.type_label = item.object; item._invalid = true; }
			const original = await get_post(wp, Number(item.object_id));
			if (original?.post_status === 'trash') item._invalid = true;
			let original_title = '';
			if (original) { item.url = get_permalink(wp, original); original_title = original.post_title; } // the_title: the walker applies it
			else { item.url = ''; item._invalid = true; }
			if (original_title === '') original_title = `#${item.object_id} (no title)`;
			item.title = item.post_title === '' ? original_title : item.post_title;
		} else if (item.type === 'post_type_archive') {
			const type = theme_post_types(wp).find(t => t.name === item.object);
			if (type) item.title = item.post_title === '' ? (type.labels.archives ?? type.labels.name) : item.post_title;
			else item._invalid = true;
			item.type_label = 'Post Type Archive';
			item.url = get_post_type_archive_link(wp, item.object);
		} else if (item.type === 'taxonomy') {
			const label = taxonomy_label(wp, item.object);
			if (label) item.type_label = label; else { item.type_label = item.object; item._invalid = true; }
			const original = await get_term(wp, Number(item.object_id), item.object);
			let original_title = '';
			if (original) { item.url = await get_term_link(wp, original); original_title = original.name; } else { item.url = ''; item._invalid = true; }
			if (original_title === '') original_title = `#${item.object_id} (no title)`;
			item.title = item.post_title === '' ? original_title : item.post_title;
		} else {
			item.type_label = 'Custom Link';
			item.title = item.post_title;
			await keep('url', () => meta('_menu_item_url'));
		}
		await keep('target', () => meta('_menu_item_target'));
		await keep('attr_title', () => item.post_excerpt); // nav_menu_attr_title
		await keep('description', () => wp_trim_words(item.post_content, 200)); // nav_menu_description
		await keep('classes', async () => {
			const classes = await get_post_meta(wp, item.ID, '_menu_item_classes');
			return Array.isArray(classes) ? classes.map(String) : classes && typeof classes === 'object' ? Object.values(classes).map(String) : classes === '' || classes === null || classes === false ? [] : [String(classes)];
		});
		await keep('xfn', () => meta('_menu_item_xfn'));
	} else if (item.post_type !== undefined) {
		// Another post, as a menu item to add (the Menus screen's checklists).
		item.db_id = 0;
		item.menu_item_parent = 0;
		item.object_id = Number(item.ID);
		item.type = 'post_type';
		item.object = item.post_type;
		item.type_label = post_type_label(wp, item.post_type) ?? item.post_type;
		if (item.post_title === '') item.post_title = `#${item.ID} (no title)`;
		item.title = item.post_title;
		item.url = get_permalink(wp, item);
		item.target = '';
		item.attr_title = '';
		item.description = '';
		item.classes = [];
		item.xfn = '';
	} else if (source.taxonomy !== undefined) {
		// A term, as a menu item to add.
		const term = item as unknown as FullTerm;
		item.ID = term.term_id;
		item.db_id = 0;
		item.menu_item_parent = 0;
		item.object_id = term.term_id;
		item.post_parent = term.parent;
		item.type = 'taxonomy';
		item.object = term.taxonomy;
		item.type_label = taxonomy_label(wp, term.taxonomy) ?? term.taxonomy;
		item.title = term.name;
		item.url = await get_term_link(wp, term);
		item.target = '';
		item.attr_title = '';
		item.description = term.description;
		item.classes = [];
		item.xfn = '';
	}
	return apply_filters(wp, 'wp_setup_nav_menu_item', item);
}

// @ports wp-includes/nav-menu.php _is_valid_nav_menu_item 7.2
const _is_valid_nav_menu_item = (item: MenuItem) => !item._invalid;

// @ports wp-includes/nav-menu.php wp_get_nav_menu_items 7.2 (items in menu order, renumbered 1, 2, …; the invalid ones
// dropped outside wp-admin. post_status: 'publish', a list like 'draft,publish', or 'any')
export async function wp_get_nav_menu_items(wp: WP, menu: unknown, opts: { post_status?: string } = {}): Promise<MenuItem[] | false> {
	const term = await wp_get_nav_menu_object(wp, menu);
	if (!term) return false;
	const status = opts.post_status ?? 'publish';
	// 'any': every status but those excluded from search (trash, auto-draft).
	const statuses = status === 'any' ? ['publish', 'future', 'draft', 'pending', 'private'] : status.split(',').map(s => s.trim());
	const posts = (await wp.db.prepare(`SELECT p.* FROM wp_posts p JOIN wp_term_relationships r ON r.object_id = p.ID
		WHERE r.term_taxonomy_id = ? AND p.post_type = 'nav_menu_item' AND p.post_status IN (${statuses.map(() => '?').join(',')}) ORDER BY p.menu_order ASC, p.ID ASC`)
		.bind(term.term_taxonomy_id, ...statuses).all<Post>()).results;
	let items: MenuItem[] = [];
	for (const p of posts) items.push(await wp_setup_nav_menu_item(wp, p));
	if (!is_admin(wp)) items = items.filter(_is_valid_nav_menu_item);
	items.forEach((item, i) => { item.menu_order = i + 1; });
	return apply_filters(wp, 'wp_get_nav_menu_items', items, term);
}

// @ports wp-includes/nav-menu.php is_nav_menu 7.2
export async function is_nav_menu(wp: WP, menu: unknown): Promise<boolean> {
	if (!menu) return false;
	return (await wp_get_nav_menu_object(wp, menu))?.taxonomy === 'nav_menu';
}

// @ports wp-includes/nav-menu.php is_nav_menu_item 7.2
export const is_nav_menu_item = async (wp: WP, id: number) => !!id && (await get_post(wp, id))?.post_type === 'nav_menu_item';

export type WP_Error = { error: string; message: string };
export const is_wp_error = (v: unknown): v is WP_Error => !!v && typeof v === 'object' && 'error' in v;

// get_term_by( 'name', … , 'nav_menu' ): MySQL compares names without case.
const menu_by_name = (wp: WP, name: string) => wp.db.prepare(`SELECT t.term_id FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id
	WHERE tt.taxonomy = 'nav_menu' AND t.name = ? COLLATE NOCASE LIMIT 1`).bind(name).first<{ term_id: number }>();

// @ports wp-includes/nav-menu.php wp_create_nav_menu 7.2
export const wp_create_nav_menu = (wp: WP, menu_name: string) => wp_update_nav_menu_object(wp, 0, { 'menu-name': menu_name });

// @ports wp-includes/nav-menu.php wp_update_nav_menu_object 7.2
export async function wp_update_nav_menu_object(wp: WP, menu_id: number, menu_data: { 'menu-name'?: string; description?: string; parent?: number }): Promise<number | WP_Error> {
	const _menu = menu_id ? await wp_get_nav_menu_object(wp, menu_id) : null;
	const name = menu_data['menu-name'] ?? '';
	const conflict = (): WP_Error => ({ error: 'menu_exists', message: `The menu name <strong>${esc_html(name)}</strong> conflicts with another menu name. Please try another.` });
	// Double-check that we're not going to have one menu take the name of another.
	const existing = await menu_by_name(wp, name);
	if (existing && existing.term_id !== menu_id) return conflict();
	const args = { description: menu_data.description ?? '', parent: Number(menu_data.parent ?? 0) || 0 };
	if (!_menu) {
		// Menu doesn't already exist, so create a new menu.
		const made = await wp_insert_term(wp, name, 'nav_menu', args);
		if ('error' in made) return made;
		await do_action(wp, 'wp_create_nav_menu', made.term_id, menu_data);
		return made.term_id;
	}
	// 'slug' => null: the slug is made from the name again.
	const updated = await wp_update_term(wp, _menu.term_id, 'nav_menu', { ...args, name, slug: '' });
	if ('error' in updated) return updated;
	await do_action(wp, 'wp_update_nav_menu', updated.term_id, menu_data);
	return updated.term_id;
}

// @ports wp-includes/nav-menu.php wp_delete_nav_menu 7.2
export async function wp_delete_nav_menu(wp: WP, menu: unknown): Promise<boolean | WP_Error> {
	const term = await wp_get_nav_menu_object(wp, menu);
	if (!term) return false;
	const objects = (await wp.db.prepare('SELECT object_id id FROM wp_term_relationships WHERE term_taxonomy_id = ?').bind(term.term_taxonomy_id).all<{ id: number }>()).results;
	for (const { id } of objects) await wp_delete_post(wp, id);
	const result = await wp_delete_term(wp, term.term_id, 'nav_menu');
	// Remove this menu from any locations.
	const locations = await get_nav_menu_locations(wp);
	for (const [location, id] of Object.entries(locations)) if (id === term.term_id) locations[location] = 0;
	await set_theme_mod(wp, 'nav_menu_locations', locations);
	if (result) await do_action(wp, 'wp_delete_nav_menu', term.term_id);
	return !!result;
}

// @ports wp-includes/formatting.php sanitize_key 7.2
const sanitize_key = (key: string) => key.toLowerCase().replace(/[^a-z0-9_-]/g, '');
// @ports wp-includes/formatting.php sanitize_html_class 7.2
const sanitize_html_class = (c: string) => c.replace(/%[a-fA-F0-9][a-fA-F0-9]/g, '').replace(/[^A-Za-z0-9_-]/g, '');

export type MenuItemData = Partial<Record<'menu-item-db-id' | 'menu-item-object-id' | 'menu-item-object' | 'menu-item-parent-id' | 'menu-item-position' | 'menu-item-type'
	| 'menu-item-title' | 'menu-item-url' | 'menu-item-description' | 'menu-item-attr-title' | 'menu-item-target' | 'menu-item-classes' | 'menu-item-xfn' | 'menu-item-status', string | number>>;

// @ports wp-includes/nav-menu.php wp_update_nav_menu_item 7.2 (post dates are not taken: items are dated now)
export async function wp_update_nav_menu_item(wp: WP, menu_id: number, menu_item_db_id: number, data: MenuItemData = {}): Promise<number | WP_Error> {
	menu_id = Math.trunc(Number(menu_id)) || 0;
	menu_item_db_id = Math.trunc(Number(menu_item_db_id)) || 0;
	// Make sure that we don't convert non-nav_menu_item objects into nav_menu_item objects.
	if (menu_item_db_id && !(await is_nav_menu_item(wp, menu_item_db_id))) return { error: 'update_nav_menu_item_failed', message: 'The given object ID is not that of a menu item.' };
	const menu = menu_id ? await wp_get_nav_menu_object(wp, menu_id) : null;
	if (!menu && menu_id !== 0) return { error: 'invalid_menu_id', message: 'Invalid menu ID.' };
	const a = (k: keyof MenuItemData, d: string | number = '') => (data[k] === undefined ? d : data[k]!);
	let position = Number(a('menu-item-position', 0)) || 0;
	const type = String(a('menu-item-type', 'custom'));
	let title = String(a('menu-item-title'));
	let url = String(a('menu-item-url'));
	let description = String(a('menu-item-description'));
	let object_id = Number(a('menu-item-object-id', 0)) || 0;
	let object = String(a('menu-item-object'));
	let parent_id = Number(a('menu-item-parent-id', 0)) || 0;
	const status = String(a('menu-item-status'));
	if (menu_id === 0) position = 1;
	else if (position === 0) {
		const items = (await wp_get_nav_menu_items(wp, menu_id, { post_status: 'publish,draft' })) || [];
		const last = items.at(-1);
		position = last ? 1 + Number(last.menu_order) : items.length;
	}
	let original_parent = menu_item_db_id ? (await get_post(wp, menu_item_db_id))?.post_parent ?? 0 : 0;
	if (type === 'custom') url = url.trim();
	else {
		// If non-custom menu item, then: use original object's URL; blank default title to sync with the original object's.
		url = '';
		let original_title = '';
		if (type === 'taxonomy') {
			const term = await get_term(wp, object_id, object);
			if (term) { original_parent = term.parent; original_title = term.name; }
		} else if (type === 'post_type') {
			const post = await get_post(wp, object_id);
			if (post) { original_parent = post.post_parent; original_title = post.post_title; }
		} else if (type === 'post_type_archive') {
			const pt = theme_post_types(wp).find(t => t.name === object);
			if (pt) original_title = pt.labels.archives ?? pt.labels.name;
		}
		if (title === original_title) title = '';
		// Hack to get wp to create a post object when too many properties are empty.
		if (title === '' && description === '') description = ' ';
	}
	const post = { menu_order: position, post_content: description, post_excerpt: String(a('menu-item-attr-title')), post_parent: original_parent, post_title: title, post_type: 'nav_menu_item' };
	const update = menu_item_db_id !== 0;
	if (!update) {
		// New menu item. Default is draft status.
		menu_item_db_id = await wp_insert_post(wp, { ...post, post_status: status === 'publish' ? 'publish' : 'draft' });
		if (!menu_item_db_id) return { error: 'db_insert_error', message: 'Could not insert post into the database.' };
		await do_action(wp, 'wp_add_nav_menu_item', menu_id, menu_item_db_id, data);
	}
	// Associate the menu item with the menu term (only if it isn't already).
	if (menu && !(await wp.db.prepare('SELECT 1 FROM wp_term_relationships WHERE object_id = ? AND term_taxonomy_id = ?').bind(menu_item_db_id, menu.term_taxonomy_id).first())) {
		await wp.db.prepare('DELETE FROM wp_term_relationships WHERE object_id = ? AND term_taxonomy_id IN (SELECT term_taxonomy_id FROM wp_term_taxonomy WHERE taxonomy = ?)').bind(menu_item_db_id, 'nav_menu').run();
		await wp.db.prepare('INSERT INTO wp_term_relationships (object_id, term_taxonomy_id, term_order) VALUES (?, ?, 0)').bind(menu_item_db_id, menu.term_taxonomy_id).run();
		await update_nav_menu_count(wp);
	}
	if (type === 'custom') { object_id = menu_item_db_id; object = 'custom'; }
	// Reset invalid `menu_item_parent`.
	if (parent_id === menu_item_db_id) parent_id = 0;
	await update_post_meta(wp, menu_item_db_id, '_menu_item_type', sanitize_key(type));
	await update_post_meta(wp, menu_item_db_id, '_menu_item_menu_item_parent', String(parent_id));
	await update_post_meta(wp, menu_item_db_id, '_menu_item_object_id', String(object_id));
	await update_post_meta(wp, menu_item_db_id, '_menu_item_object', sanitize_key(object));
	await update_post_meta(wp, menu_item_db_id, '_menu_item_target', sanitize_key(String(a('menu-item-target'))));
	await update_post_meta(wp, menu_item_db_id, '_menu_item_classes', String(a('menu-item-classes')).split(' ').map(sanitize_html_class));
	await update_post_meta(wp, menu_item_db_id, '_menu_item_xfn', String(a('menu-item-xfn')).split(' ').map(sanitize_html_class).join(' '));
	await update_post_meta(wp, menu_item_db_id, '_menu_item_url', sanitize_url(url));
	if (menu_id === 0) await update_post_meta(wp, menu_item_db_id, '_menu_item_orphaned', String(Math.floor(Date.now() / 1000)));
	else if (await get_post_meta(wp, menu_item_db_id, '_menu_item_orphaned')) await delete_post_meta(wp, menu_item_db_id, '_menu_item_orphaned');
	// Update existing menu item. Default is publish status.
	if (update) {
		await wp_update_post(wp, menu_item_db_id, { ...post, post_status: status === 'draft' ? 'draft' : 'publish' });
		await update_nav_menu_count(wp);
	}
	await do_action(wp, 'wp_update_nav_menu_item', menu_id, menu_item_db_id, data);
	return menu_item_db_id;
}

// @ports wp-includes/taxonomy.php _update_post_term_count 7.2 (nav_menu: its published menu items)
export async function update_nav_menu_count(wp: WP) {
	await wp.db.prepare(`UPDATE wp_term_taxonomy SET count = (SELECT COUNT(*) FROM wp_term_relationships r JOIN wp_posts p ON p.ID = r.object_id
		WHERE r.term_taxonomy_id = wp_term_taxonomy.term_taxonomy_id AND p.post_status = 'publish' AND p.post_type = 'nav_menu_item') WHERE taxonomy = 'nav_menu'`).run();
}

// @ports wp-includes/nav-menu.php _wp_reset_invalid_menu_item_parent 7.2
export function _wp_reset_invalid_menu_item_parent<T extends { ID: number; menu_item_parent: string | number }>(item: T): T {
	if (Number(item.menu_item_parent) === item.ID) item.menu_item_parent = 0;
	return item;
}

// @ports wp-includes/nav-menu.php wp_get_associated_nav_menu_items 7.2 (the menu items pointing at a post or term)
export async function wp_get_associated_nav_menu_items(wp: WP, object_id: number, object_type: 'post_type' | 'taxonomy', taxonomy = ''): Promise<number[]> {
	const rows = (await wp.db.prepare(`SELECT p.ID FROM wp_posts p JOIN wp_postmeta m ON m.post_id = p.ID AND m.meta_key = '_menu_item_object_id'
		WHERE p.post_type = 'nav_menu_item' AND p.post_status NOT IN ('trash', 'auto-draft') AND m.meta_value = ?`).bind(String(object_id)).all<{ ID: number }>()).results;
	const out: number[] = [];
	for (const { ID } of rows) {
		if (String(await get_post_meta(wp, ID, '_menu_item_type')) !== object_type) continue;
		if (object_type === 'taxonomy' && String(await get_post_meta(wp, ID, '_menu_item_object')) !== taxonomy) continue;
		out.push(ID);
	}
	return out;
}

// @ports wp-includes/nav-menu.php _wp_delete_post_menu_item 7.2 (delete_post: the post's menu items go with it)
export async function _wp_delete_post_menu_item(wp: WP, object_id: number) {
	for (const id of await wp_get_associated_nav_menu_items(wp, object_id, 'post_type')) await wp_delete_post(wp, id);
}
// @ports wp-includes/nav-menu.php _wp_delete_tax_menu_item 7.2 (delete_term)
export async function _wp_delete_tax_menu_item(wp: WP, object_id: number, taxonomy: string) {
	for (const id of await wp_get_associated_nav_menu_items(wp, object_id, 'taxonomy', taxonomy)) await wp_delete_post(wp, id);
}

// @ports wp-includes/nav-menu.php _wp_auto_add_pages_to_menu 7.2 (transition_post_status: a top-level page published for
// the first time joins the menus set to add new pages)
export async function _wp_auto_add_pages_to_menu(wp: WP, new_status: string, old_status: string, post: Post) {
	if (new_status !== 'publish' || old_status === 'publish' || post.post_type !== 'page' || post.post_parent) return;
	const options = (await get_option(wp, 'nav_menu_options', {})) as { auto_add?: Record<string, number> | number[] };
	const auto_add = Object.values(options?.auto_add ?? {}).map(Number);
	for (const menu_id of auto_add) {
		const items = (await wp_get_nav_menu_items(wp, menu_id, { post_status: 'publish,draft' })) || [];
		if (items.some(i => i.type === 'post_type' && i.object === 'page' && Number(i.object_id) === post.ID)) continue;
		await wp_update_nav_menu_item(wp, menu_id, 0, { 'menu-item-object-id': post.ID, 'menu-item-object': post.post_type, 'menu-item-type': 'post_type', 'menu-item-status': 'publish' });
	}
}

add_action('delete_post', '_wp_delete_post_menu_item', (wp: WP, id: number) => _wp_delete_post_menu_item(wp, id));
add_action('delete_term', '_wp_delete_tax_menu_item', (wp: WP, id: number, _tt: number, taxonomy: string) => _wp_delete_tax_menu_item(wp, id, taxonomy));
add_action('transition_post_status', '_wp_auto_add_pages_to_menu', _wp_auto_add_pages_to_menu);
