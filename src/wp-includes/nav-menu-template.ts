// ← wp-includes/nav-menu-template.php and class-walker-nav-menu.php: printing a classic menu. wp_nav_menu() finds the
// menu (by menu, then theme location, then the first menu with items), marks the items that match the page shown
// (_wp_menu_item_classes_by_context) and walks them with Walker_Nav_Menu. Also default-filters.php's callbacks on the
// item filters: _nav_menu_item_id_use_once and wp_nav_menu_remove_menu_item_has_children_class.
import { esc_attr } from '../html';
import { home_url, type WP } from '../wp-settings';
import { empty_wp_query, get_queried_object, type Post } from './class-wp-query';
import { Walker, type Out } from './class-wp-walker';
import { esc_url } from './formatting';
import { get_permalink } from './link-template';
import { get_nav_menu_locations, wp_get_nav_menu_items, wp_get_nav_menu_object, wp_get_nav_menus, type MenuItem } from './nav-menu';
import { get_post } from './post';
import { apply_the_title } from './post-template';
import { apply_filters } from './plugin';
import type { PhpValue } from '../php';
import type { FullTerm, Term } from './taxonomy';

// wp_nav_menu()'s arguments (its defaults below).
export type NavMenuArgs = {
	menu: unknown; container: string | false; container_class: string; container_id: string; container_aria_label: string;
	menu_class: string; menu_id: string; echo: boolean; fallback_cb: ((wp: WP, args: NavMenuArgs) => Promise<string | false>) | '' | false;
	before: string; after: string; link_before: string; link_after: string; items_wrap: string; item_spacing: 'preserve' | 'discard';
	depth: number; walker: string; theme_location: string;
	// the Customizer's preview (WP_Customize_Nav_Menus::filter_wp_nav_menu_args)
	can_partial_refresh?: boolean; customize_preview_nav_menus_args?: Record<string, PhpValue>;
};
const DEFAULTS: NavMenuArgs = {
	menu: '', container: 'div', container_class: '', container_id: '', container_aria_label: '', menu_class: 'menu', menu_id: '', echo: true,
	fallback_cb: false, before: '', after: '', link_before: '', link_after: '', items_wrap: '<ul id="%1$s" class="%2$s">%3$s</ul>', item_spacing: 'preserve',
	depth: 0, walker: '', theme_location: '',
};

// wp_nav_menu()'s static $menu_id_slugs and _nav_menu_item_id_use_once()'s static $_used_ids: per request.
const used_menu_ids = new WeakMap<WP, string[]>();
const used_item_ids = new WeakMap<WP, Set<number>>();

// @ports wp-includes/nav-menu-template.php wp_nav_menu 7.2 (the menu as a string: echo is the caller's; no
// pre_wp_nav_menu, and the default fallback is none, as when fallback_cb is not wp_page_menu)
export async function wp_nav_menu(wp: WP, given: Partial<NavMenuArgs> = {}): Promise<string | false> {
	let args: NavMenuArgs = { ...DEFAULTS, fallback_cb: false, ...given };
	if (!['preserve', 'discard'].includes(args.item_spacing)) args.item_spacing = DEFAULTS.item_spacing;
	args = await apply_filters(wp, 'wp_nav_menu_args', args);
	// Get the nav menu based on the requested menu, then on the theme location.
	let menu = await wp_get_nav_menu_object(wp, args.menu);
	const locations = await get_nav_menu_locations(wp);
	if (!menu && args.theme_location && locations[args.theme_location]) menu = await wp_get_nav_menu_object(wp, locations[args.theme_location]);
	// Get the first menu that has items if we still can't find a menu.
	let items: MenuItem[] | false | undefined;
	if (!menu && !args.theme_location) {
		for (const maybe of await wp_get_nav_menus(wp)) {
			items = await wp_get_nav_menu_items(wp, maybe.term_id);
			if (items && items.length) { menu = maybe; break; }
		}
	}
	if (!args.menu) args.menu = menu;
	if (menu && items === undefined) items = await wp_get_nav_menu_items(wp, menu.term_id);
	// No menu, or an empty one with no location: the fallback.
	if ((!menu || (items !== undefined && !(items && items.length) && !args.theme_location)) && args.fallback_cb) return args.fallback_cb(wp, { ...args });
	if (!menu) return false;
	let nav_menu = '', show_container = false;
	if (args.container && ['div', 'nav'].includes(args.container)) {
		show_container = true;
		const cls = args.container_class ? ` class="${esc_attr(args.container_class)}"` : ` class="menu-${menu.slug}-container"`;
		const id = args.container_id ? ` id="${esc_attr(args.container_id)}"` : '';
		const aria = args.container === 'nav' && args.container_aria_label ? ` aria-label="${esc_attr(args.container_aria_label)}"` : '';
		nav_menu += `<${args.container}${id}${cls}${aria}>`;
	}
	const list = items || [];
	await _wp_menu_item_classes_by_context(wp, list);
	// $sorted_menu_items[ $menu_item->menu_order ] = $menu_item: a later item with the same order replaces the earlier one.
	const sorted = new Map<number, MenuItem>();
	const with_children = new Set<number>();
	for (const item of list) {
		if (String(item.ID) === String(item.menu_item_parent)) item.menu_item_parent = 0; // an item can't be its own parent (#56926)
		sorted.set(Number(item.menu_order), item);
		if (Number(item.menu_item_parent)) with_children.add(Number(item.menu_item_parent));
	}
	for (const item of sorted.values()) if (with_children.has(item.ID)) item.classes = [...item.classes, 'menu-item-has-children'];
	const walked = await walk_nav_menu_tree(wp, [...sorted.values()], args.depth, args);
	// The list's id: menu_id, else menu-{slug}, made unique on the page.
	let wrap_id = args.menu_id;
	const used = used_menu_ids.get(wp) ?? [];
	if (!wrap_id) {
		wrap_id = `menu-${menu.slug}`;
		while (used.includes(wrap_id)) {
			const m = /-(\d+)$/.exec(wrap_id);
			wrap_id = m ? wrap_id.replace(/-(\d+)$/, `-${Number(m[1]) + 1}`) : `${wrap_id}-1`;
		}
	}
	used.push(wrap_id);
	used_menu_ids.set(wp, used);
	if (!walked) return false; // no markup without items
	nav_menu += args.items_wrap.replace('%1$s', esc_attr(wrap_id)).replace('%2$s', esc_attr(args.menu_class)).replace('%3$s', walked);
	if (show_container) nav_menu += `</${args.container}>`;
	return apply_filters(wp, 'wp_nav_menu', nav_menu, args);
}

// @ports wp-includes/nav-menu-template.php walk_nav_menu_tree 7.2 (Walker_Nav_Menu)
async function walk_nav_menu_tree(wp: WP, items: MenuItem[], depth: number, args: NavMenuArgs): Promise<string> {
	return new Walker_Nav_Menu(await get_privacy_policy_url(wp)).init(wp).walk(items, depth, args);
}

// @ports wp-includes/link-template.php get_privacy_policy_url 7.2
async function get_privacy_policy_url(wp: WP): Promise<string> {
	const id = Number(wp.options.get('wp_page_for_privacy_policy') ?? 0);
	const page = id ? await get_post(wp, id) : null;
	return page && page.post_status === 'publish' ? get_permalink(wp, page) : '';
}

// _get_term_hierarchy(): each parent term's children.
async function term_hierarchy(wp: WP, taxonomy: string): Promise<Map<number, number[]>> {
	const rows = (await wp.db.prepare('SELECT term_id, parent FROM wp_term_taxonomy WHERE taxonomy = ? AND parent > 0').bind(taxonomy).all<{ term_id: number; parent: number }>()).results;
	const out = new Map<number, number[]>();
	for (const r of rows) { if (!out.has(r.parent)) out.set(r.parent, []); out.get(r.parent)!.push(r.term_id); }
	return out;
}
// get_post_ancestors()
async function get_post_ancestors(wp: WP, post: Post): Promise<number[]> {
	const out: number[] = [];
	let parent = post.post_parent;
	while (parent && !out.includes(parent)) {
		out.push(parent);
		parent = (await get_post(wp, parent))?.post_parent ?? 0;
	}
	return out;
}
const HIERARCHICAL_TYPES = ['page'];
const HIERARCHICAL_TAXONOMIES = ['category'];
const untrailingslashit = (s: string) => s.replace(/[/\\]+$/, '');

// @ports wp-includes/nav-menu-template.php _wp_menu_item_classes_by_context 7.2
export async function _wp_menu_item_classes_by_context(wp: WP, items: MenuItem[]): Promise<void> {
	// ($wp_query: an empty query where there is no main one, as in admin-ajax.php)
	const q = wp.globals.wp_query ?? empty_wp_query();
	const queried = (await get_queried_object(wp, q)) as (Partial<Post> & Partial<Term>) | null;
	const qo = queried ?? {};
	const queried_object_id = Number(q.queried_object_id) || 0;
	let active_object = '';
	const active_ancestor_item_ids: number[] = [], active_parent_item_ids: number[] = [], active_parent_object_ids: number[] = [];
	const possible_taxonomy_ancestors = new Map<string, number[]>();
	let possible_object_parents: number[] = [];
	const home_page_id = Number(wp.options.get('page_for_posts') ?? 0);
	const climb = (taxonomy: string, start: number, term_to_ancestor: Map<number, number>) => {
		let desc = start;
		do {
			if (!possible_taxonomy_ancestors.has(taxonomy)) possible_taxonomy_ancestors.set(taxonomy, []);
			possible_taxonomy_ancestors.get(taxonomy)!.push(desc);
			if (term_to_ancestor.has(desc)) { const next = term_to_ancestor.get(desc)!; term_to_ancestor.delete(desc); desc = next; } else desc = 0;
		} while (desc);
	};
	const ancestors_of = async (taxonomy: string) => {
		const m = new Map<number, number>();
		for (const [ancestor, descendants] of await term_hierarchy(wp, taxonomy)) for (const d of descendants) m.set(d, ancestor);
		return m;
	};
	if (q.is_singular && qo.post_type && !HIERARCHICAL_TYPES.includes(qo.post_type)) {
		// The post's terms in each hierarchical taxonomy, and their ancestors.
		for (const taxonomy of qo.post_type === 'post' ? HIERARCHICAL_TAXONOMIES : []) {
			const term_to_ancestor = await ancestors_of(taxonomy);
			const ids = (await wp.db.prepare(`SELECT tt.term_id FROM wp_term_relationships r JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id
				WHERE r.object_id = ? AND tt.taxonomy = ? ORDER BY tt.term_id`).bind(queried_object_id, taxonomy).all<{ term_id: number }>()).results.map(r => r.term_id);
			possible_object_parents = [...possible_object_parents, ...ids];
			for (const desc of ids) climb(taxonomy, desc, term_to_ancestor);
		}
	} else if (qo.taxonomy && HIERARCHICAL_TAXONOMIES.includes(qo.taxonomy)) {
		climb(qo.taxonomy, Number(qo.term_id), await ancestors_of(qo.taxonomy));
	}
	possible_object_parents = possible_object_parents.filter(Boolean);
	const front_page_url = home_url(wp, '/').replace(/\/$/, '');
	const front_page_id = Number(wp.options.get('page_on_front') ?? 0);
	const privacy_policy_page_id = Number(wp.options.get('wp_page_for_privacy_policy') ?? 0);
	const parent_of = async (id: number) => (id ? Number((await wp.db.prepare("SELECT meta_value FROM wp_postmeta WHERE post_id = ? AND meta_key = '_menu_item_menu_item_parent' LIMIT 1").bind(id).first<{ meta_value: string }>())?.meta_value ?? 0) : 0);
	const climb_items = async (db_id: number) => {
		let ancestor_id = db_id;
		while ((ancestor_id = await parent_of(ancestor_id)) && !active_ancestor_item_ids.includes(ancestor_id)) active_ancestor_item_ids.push(ancestor_id);
	};
	for (const item of items) {
		item.current = false;
		const classes = [...item.classes, 'menu-item', `menu-item-type-${item.type}`, `menu-item-object-${item.object}`];
		if (item.type === 'post_type' && front_page_id === Number(item.object_id)) classes.push('menu-item-home');
		if (item.type === 'post_type' && privacy_policy_page_id === Number(item.object_id)) classes.push('menu-item-privacy-policy');
		if (q.is_singular && item.type === 'taxonomy' && possible_object_parents.includes(Number(item.object_id))) {
			active_parent_object_ids.push(Number(item.object_id));
			active_parent_item_ids.push(item.db_id);
			active_object = qo.post_type ?? '';
		} else if (Number(item.object_id) === queried_object_id && (
			(home_page_id && item.type === 'post_type' && q.is_home && home_page_id === Number(item.object_id))
			|| (item.type === 'post_type' && q.is_singular)
			|| (item.type === 'taxonomy' && (q.is_category || q.is_tag || q.is_tax) && qo.taxonomy === item.object))) {
			classes.push('current-menu-item');
			item.current = true;
			await climb_items(item.db_id);
			if (item.type === 'post_type' && item.object === 'page') classes.push('page_item', `page-item-${item.object_id}`, 'current_page_item');
			active_parent_item_ids.push(Number(item.menu_item_parent));
			active_parent_object_ids.push(item.post_parent);
			active_object = item.object;
		} else if (item.type === 'post_type_archive' && q.is_post_type_archive) {
			classes.push('current-menu-item');
			item.current = true;
			await climb_items(item.db_id);
			active_parent_item_ids.push(Number(item.menu_item_parent));
		} else if (item.object === 'custom') {
			// A custom link to this very page (the URL as requested, with and without index.php, decoded or not).
			const root_relative_current = untrailingslashit(wp.url.pathname + wp.url.search);
			const current_url = `${wp.url.protocol}//${wp.url.host}${root_relative_current}`;
			const raw_item_url = item.url.includes('#') && item.url.indexOf('#') > 0 ? item.url.slice(0, item.url.indexOf('#')) : item.url;
			const item_url = untrailingslashit(raw_item_url);
			const indexless_current = untrailingslashit(current_url.replace(/index\.php$/, ''));
			const dec = (s: string) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; } };
			const matches = [current_url, dec(current_url), indexless_current, dec(indexless_current), root_relative_current, dec(root_relative_current)];
			if (raw_item_url && matches.includes(item_url)) {
				classes.push('current-menu-item');
				item.current = true;
				await climb_items(item.db_id);
				if ([untrailingslashit(current_url), untrailingslashit(indexless_current)].includes(front_page_url)) classes.push('current_page_item');
				active_parent_item_ids.push(Number(item.menu_item_parent));
				active_parent_object_ids.push(item.post_parent);
				active_object = item.object;
			} else if (item_url === front_page_url && q.is_front_page) classes.push('current-menu-item');
			if (untrailingslashit(item_url) === front_page_url) classes.push('menu-item-home');
		}
		// Back-compat with wp_page_menu(): the posts page's item is the parent of any non-page view.
		if (home_page_id && item.type === 'post_type' && !q.is_page && home_page_id === Number(item.object_id)) classes.push('current_page_parent');
		item.classes = [...new Set(classes)];
	}
	const unique = (l: number[]) => [...new Set(l)].filter(Boolean);
	const ancestor_ids = unique(active_ancestor_item_ids), parent_ids = unique(active_parent_item_ids), parent_object_ids = unique(active_parent_object_ids);
	const queried_ancestors = qo.post_type && HIERARCHICAL_TYPES.includes(qo.post_type) ? await get_post_ancestors(wp, qo as Post) : [];
	// The parents' classes.
	for (const parent of items) {
		const classes = [...parent.classes];
		parent.current_item_ancestor = false;
		parent.current_item_parent = false;
		let is_ancestor = false;
		if (parent.type === 'post_type' && qo.post_type && HIERARCHICAL_TYPES.includes(qo.post_type) && Number(parent.object_id) !== qo.ID) is_ancestor = queried_ancestors.includes(Number(parent.object_id));
		else if (parent.type === 'taxonomy' && possible_taxonomy_ancestors.get(parent.object)?.includes(Number(parent.object_id)) && (qo.term_id === undefined || Number(parent.object_id) !== qo.term_id)) is_ancestor = true;
		if (is_ancestor) classes.push(qo.taxonomy ? `current-${qo.taxonomy}-ancestor` : `current-${qo.post_type}-ancestor`);
		if (ancestor_ids.includes(parent.db_id)) { classes.push('current-menu-ancestor'); parent.current_item_ancestor = true; }
		if (parent_ids.includes(parent.db_id)) { classes.push('current-menu-parent'); parent.current_item_parent = true; }
		if (parent_object_ids.includes(Number(parent.object_id))) classes.push(`current-${active_object}-parent`);
		if (parent.type === 'post_type' && parent.object === 'page') {
			if (classes.includes('current-menu-parent')) classes.push('current_page_parent');
			if (classes.includes('current-menu-ancestor')) classes.push('current_page_ancestor');
		}
		parent.classes = [...new Set(classes)];
	}
}

// @ports wp-includes/class-walker-nav-menu.php Walker_Nav_Menu 7.2
export class Walker_Nav_Menu extends Walker<MenuItem, [NavMenuArgs]> {
	override tree_type = ['post_type', 'taxonomy', 'custom'];
	override db_fields = { parent: 'menu_item_parent', id: 'db_id' };
	private wp!: WP;
	constructor(private privacy_policy_url: string) { super(); }
	init(wp: WP) { this.wp = wp; return this; }

	private spacing(args: NavMenuArgs) { return args.item_spacing === 'discard' ? { t: '', n: '' } : { t: '\t', n: '\n' }; }

	// @ports wp-includes/class-walker-nav-menu.php Walker_Nav_Menu::start_lvl 7.2
	override async start_lvl(out: Out, depth: number, args: NavMenuArgs) {
		const { t, n } = this.spacing(args);
		out.s += `${n}${t.repeat(depth)}<ul${this.build_atts({ class: 'sub-menu' })}>${n}`;
	}
	// @ports wp-includes/class-walker-nav-menu.php Walker_Nav_Menu::end_lvl 7.2
	override async end_lvl(out: Out, depth: number, args: NavMenuArgs) {
		const { t, n } = this.spacing(args);
		out.s += `${t.repeat(depth)}</ul>${n}`;
	}
	// @ports wp-includes/class-walker-nav-menu.php Walker_Nav_Menu::start_el 7.2
	override async start_el(out: Out, item: MenuItem, depth: number, args: NavMenuArgs) {
		const { t } = this.spacing(args);
		const indent = depth ? t.repeat(depth) : '';
		let classes = [...item.classes, `menu-item-${item.ID}`].filter(Boolean);
		// wp_nav_menu_remove_menu_item_has_children_class: no has-children class at the last level shown.
		if (args.depth && depth + 1 >= args.depth) classes = classes.filter(c => c !== 'menu-item-has-children');
		// _nav_menu_item_id_use_once: an item's id is printed once per page.
		const used = used_item_ids.get(this.wp) ?? new Set<number>();
		used_item_ids.set(this.wp, used);
		const id = used.has(item.ID) ? '' : `menu-item-${item.ID}`;
		used.add(item.ID);
		out.s += `${indent}<li${this.build_atts({ id, class: classes.join(' ') })}>`;
		const title = apply_the_title(item.title); // the_title
		const atts: Record<string, string> = { target: item.target || '', rel: item.xfn || '' };
		if (item.url) {
			if (this.privacy_policy_url === item.url) atts.rel = atts.rel ? `${atts.rel} privacy-policy` : 'privacy-policy';
			atts.href = item.url;
		} else atts.href = '';
		atts['aria-current'] = item.current ? 'page' : '';
		// A title attribute only when it is not the link text.
		const cmp = (v: string) => v.trim().toLowerCase();
		atts.title = item.attr_title && cmp(item.attr_title) !== cmp(item.title) && cmp(item.attr_title) !== cmp(title) ? item.attr_title : '';
		out.s += `${args.before}<a${this.build_atts(atts)}>${args.link_before}${title}${args.link_after}</a>${args.after}`;
	}
	// @ports wp-includes/class-walker-nav-menu.php Walker_Nav_Menu::end_el 7.2
	override async end_el(out: Out, _item: MenuItem, _depth: number, args: NavMenuArgs) {
		out.s += `</li>${this.spacing(args).n}`;
	}
	// @ports wp-includes/class-walker-nav-menu.php Walker_Nav_Menu::build_atts 7.2
	private build_atts(atts: Record<string, string>): string {
		let s = '';
		for (const [attr, value] of Object.entries(atts)) if (value !== '') s += ` ${attr}="${attr === 'href' ? esc_url(value) : esc_attr(value)}"`;
		return s;
	}
}

export type { FullTerm };
