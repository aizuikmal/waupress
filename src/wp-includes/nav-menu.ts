// ← wp-includes/nav-menu.php: classic navigation menus, read side. A menu is a `nav_menu` term; its items are
// `nav_menu_item` posts in that term, with what they point at in post meta (_menu_item_type, _object, _object_id, …).
// Theme locations are registered per theme (its functions.php) and assigned in the nav_menu_locations theme mod.
import { add_theme_support } from './theme';
import type { PhpValue } from '../php';
import type { WP } from '../wp-settings';
import type { Post } from './class-wp-query';
import { get_theme_mod } from './class-wp-customize-manager';
import { get_permalink } from './link-template';
import { get_post, get_post_meta } from './post';
import { wp_trim_words } from './post-template';
import { get_term, get_term_link, type FullTerm } from './taxonomy';

// A menu item as wp_setup_nav_menu_item() makes it: the post, plus what the item points at.
export type MenuItem = Post & {
	db_id: number; menu_item_parent: string | number; object_id: string | number; object: string; type: string; type_label: string;
	url: string; title: string; target: string; attr_title: string; description: string; classes: string[]; xfn: string;
	current?: boolean; current_item_ancestor?: boolean; current_item_parent?: boolean; _invalid?: boolean;
};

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
	return found;
}

// @ports wp-includes/nav-menu.php wp_get_nav_menus 7.2 (every menu, by name)
export async function wp_get_nav_menus(wp: WP): Promise<FullTerm[]> {
	return (await wp.db.prepare(`SELECT t.term_id, t.name, t.slug, tt.term_taxonomy_id, tt.taxonomy, tt.parent, tt.count, tt.description, t.term_group
		FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = 'nav_menu' ORDER BY t.name ASC`).all<FullTerm>()).results;
}

const POST_TYPE_LABELS: Record<string, string> = { post: 'Post', page: 'Page', attachment: 'Media', wp_block: 'Pattern' };
const TAXONOMY_SINGULAR: Record<string, string> = { category: 'Category', post_tag: 'Tag', post_format: 'Format' };
const str = (v: PhpValue) => (v === null || v === false ? '' : String(v));

// @ports wp-includes/nav-menu.php wp_setup_nav_menu_item 7.2 (a nav_menu_item post; the admin's post states are not
// in type_label)
export async function wp_setup_nav_menu_item(wp: WP, post: Post): Promise<MenuItem> {
	const item = post as MenuItem;
	const meta = async (k: string) => str(await get_post_meta(wp, post.ID, k));
	item.db_id = post.ID;
	item.menu_item_parent = await meta('_menu_item_menu_item_parent');
	item.object_id = await meta('_menu_item_object_id');
	item.object = await meta('_menu_item_object');
	item.type = await meta('_menu_item_type');
	if (item.type === 'post_type') {
		item.type_label = POST_TYPE_LABELS[item.object] ?? item.object;
		if (!POST_TYPE_LABELS[item.object]) item._invalid = true;
		const original = await get_post(wp, Number(item.object_id));
		let original_title = '';
		if (original) {
			if (original.post_status === 'trash') item._invalid = true;
			item.url = get_permalink(wp, original);
			original_title = original.post_title; // the_title, which the walker applies to the title again
		} else { item.url = ''; item._invalid = true; }
		if (original_title === '') original_title = `#${item.object_id} (no title)`;
		item.title = post.post_title === '' ? original_title : post.post_title;
	} else if (item.type === 'taxonomy') {
		item.type_label = TAXONOMY_SINGULAR[item.object] ?? item.object;
		const original = await get_term(wp, Number(item.object_id), item.object);
		let original_title = '';
		if (original) { item.url = await get_term_link(wp, original); original_title = original.name; } else { item.url = ''; item._invalid = true; }
		if (original_title === '') original_title = `#${item.object_id} (no title)`;
		item.title = post.post_title === '' ? original_title : post.post_title;
	} else {
		item.type_label = 'Custom Link';
		item.title = post.post_title;
		item.url = await meta('_menu_item_url');
	}
	item.target = await meta('_menu_item_target');
	item.attr_title = post.post_excerpt; // nav_menu_attr_title (trim, strip_tags of the excerpt)
	item.description = wp_trim_words(post.post_content, 200); // nav_menu_description
	const classes = await get_post_meta(wp, post.ID, '_menu_item_classes');
	item.classes = Array.isArray(classes) ? classes.map(String) : classes && typeof classes === 'object' ? Object.values(classes).map(String) : classes === '' || classes === null || classes === false ? [] : [String(classes)];
	item.xfn = await meta('_menu_item_xfn');
	return item;
}

// @ports wp-includes/nav-menu.php _is_valid_nav_menu_item 7.2
const _is_valid_nav_menu_item = (item: MenuItem) => !item._invalid;

// @ports wp-includes/nav-menu.php wp_get_nav_menu_items 7.2 (published items in menu order, renumbered 1, 2, …; the
// invalid ones dropped on the public site)
export async function wp_get_nav_menu_items(wp: WP, menu: unknown, opts: { admin?: boolean } = {}): Promise<MenuItem[] | false> {
	const term = await wp_get_nav_menu_object(wp, menu);
	if (!term) return false;
	const posts = (await wp.db.prepare(`SELECT p.* FROM wp_posts p JOIN wp_term_relationships r ON r.object_id = p.ID
		WHERE r.term_taxonomy_id = ? AND p.post_type = 'nav_menu_item' AND p.post_status = 'publish' ORDER BY p.menu_order ASC, p.ID ASC`).bind(term.term_taxonomy_id).all<Post>()).results;
	let items: MenuItem[] = [];
	for (const p of posts) items.push(await wp_setup_nav_menu_item(wp, p));
	if (!opts.admin) items = items.filter(_is_valid_nav_menu_item);
	items.forEach((item, i) => { item.menu_order = i + 1; });
	return items;
}
