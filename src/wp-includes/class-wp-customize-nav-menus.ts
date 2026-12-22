// ← wp-includes/class-wp-customize-nav-menus.php: the Customizer's Menus panel on the server. The items the panel offers to
// add (load-available-menu-items-customizer, search-available-menu-items-customizer). 
import type { WP } from '../wp-settings';
import { html_entity_decode } from './class-wp-scripts';
import { get_permalink } from './link-template';
import { get_post_type_archive_link, wp_get_nav_menu_items, wp_get_nav_menus, type MenuItem } from './nav-menu';
import type { CustomizeDump } from './class-wp-customize-manager';
import { nav_menu_saved_value, sanitize_nav_menu, sanitize_nav_menu_item } from './customize/class-wp-customize-nav-menu-setting';
import type { PhpValue } from '../php';
import { sanitize_title } from './formatting';
import { apply_the_title } from './post-template';
import { esc_attr, esc_html } from '../html';
import { add_filter, apply_filters } from './plugin';
import { get_post, theme_post_types } from './post';
import { get_term_link, theme_taxonomies, type FullTerm } from './taxonomy';
import { get_post_states } from '../wp-admin/includes/template';
import { nav_menu_post_types } from '../wp-admin/includes/nav-menu';
import { wp_query, type Post } from './class-wp-query';
import { home_url } from '../wp-settings';

export type AvailableItem = {
	id: string; title: string; original_title?: string; type: string; type_label: string; object: string; object_id?: number; url: string;
};

// get_post_type_object()'s labels the panel shows, for WordPress's types and the theme's.
function post_type_object(wp: WP, name: string): { singular_name: string; archives: string; has_archive: boolean } | null {
	if (name === 'post') return { singular_name: 'Post', archives: 'Post Archives', has_archive: false };
	if (name === 'page') return { singular_name: 'Page', archives: 'Page Archives', has_archive: false };
	const t = theme_post_types(wp).find(p => p.name === name);
	return t ? { singular_name: t.labels.singular_name, archives: t.labels.archives ?? t.labels.all_items ?? t.labels.name, has_archive: !!t.has_archive } : null;
}
// WordPress's own taxonomies, as registered (create_initial_taxonomies).
const REGISTERED_TAXONOMIES = ['category', 'post_tag', 'nav_menu', 'link_category', 'post_format', 'wp_theme', 'wp_template_part_area', 'wp_pattern_category'];
// get_taxonomy()->labels->singular_name.
function taxonomy_singular(wp: WP, name: string): string {
	const core: Record<string, string> = {
		category: 'Category', post_tag: 'Tag', post_format: 'Format', nav_menu: 'Navigation Menu', link_category: 'Link Category', wp_theme: 'Theme',
		wp_template_part_area: 'Template Part Area', wp_pattern_category: 'Pattern Category',
	};
	return core[name] ?? theme_taxonomies(wp).find(t => t.name === name)?.labels.singular_name ?? name;
}

// @ports wp-includes/class-wp-customize-nav-menus.php WP_Customize_Nav_Menus::load_available_items_query 7.2 (no
// nav_menus_created_posts yet)
export async function load_available_items_query(wp: WP, object_type = 'post_type', object_name = 'page', page = 0): Promise<AvailableItem[] | { error: string }> {
	let items: AvailableItem[] = [];
	const decode = (s: string) => html_entity_decode(s);
	if (object_type === 'post_type') {
		const post_type = post_type_object(wp, object_name);
		if (!post_type) return { error: 'nav_menus_invalid_post_type' };
		const important: Post[] = [], suppress: number[] = [];
		const on_front = wp.options.get('show_on_front') === 'page';
		if (page === 0 && object_name === 'page') {
			// Insert Front Page or custom "Home" link.
			const front = on_front ? Number(wp.options.get('page_on_front') ?? 0) : 0;
			const front_post = front ? await get_post(wp, front) : null;
			if (front_post) { important.push(front_post); suppress.push(front_post.ID); }
			else items.push({ id: 'home', title: 'Home', type: 'custom', type_label: 'Custom Link', object: '', url: home_url(wp).replace(/\/$/, '') }); // home_url() with no path: no slash
			// Insert Posts Page.
			const posts_page = on_front ? Number(wp.options.get('page_for_posts') ?? 0) : 0;
			const posts_post = posts_page ? await get_post(wp, posts_page) : null;
			if (posts_post) { important.push(posts_post); suppress.push(posts_post.ID); }
			// Insert Privacy Policy Page.
			const privacy = Number(wp.options.get('wp_page_for_privacy_policy') ?? 0);
			const privacy_post = privacy ? await get_post(wp, privacy) : null;
			if (privacy_post && privacy_post.post_status === 'publish') { important.push(privacy_post); suppress.push(privacy_post.ID); }
		} else if (object_name !== 'post' && page === 0 && post_type.has_archive) {
			// Add a post type archive link.
			const title = post_type.archives;
			items.push({ id: `${object_name}-archive`, title, original_title: title, type: 'post_type_archive', type_label: 'Post Type Archive', object: object_name, url: get_post_type_archive_link(wp, object_name) });
		}
		// get_posts( numberposts 10, offset, orderby date DESC, post__not_in ): published posts of the type.
		const not_in = suppress.length ? ` AND ID NOT IN (${suppress.map(() => '?').join(',')})` : '';
		const rows = (await wp.db.prepare(`SELECT * FROM wp_posts WHERE post_type = ? AND post_status = 'publish'${not_in} ORDER BY post_date DESC LIMIT 10 OFFSET ?`)
			.bind(object_name, ...suppress, 10 * page).all<Post>()).results;
		for (const post of [...important, ...rows]) {
			const post_title = post.post_title === '' ? `#${post.ID} (no title)` : post.post_title;
			const states = await get_post_states(wp, post);
			const type_label = states.length ? states.join(',') : post_type_object(wp, post.post_type)?.singular_name ?? post.post_type;
			const title = decode(post_title);
			items.push({ id: `post-${post.ID}`, title, original_title: title, type: 'post_type', type_label, object: post.post_type, object_id: post.ID, url: get_permalink(wp, post) });
		}
	} else if (object_type === 'taxonomy') {
		// get_terms( number 10, offset, orderby count DESC, hide_empty false )
		const terms = (await wp.db.prepare(`SELECT t.term_id, t.name, t.slug, tt.term_taxonomy_id, tt.taxonomy, tt.parent, tt.count, tt.description, t.term_group
			FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = ? ORDER BY tt.count DESC, t.term_id ASC LIMIT 10 OFFSET ?`)
			.bind(object_name, 10 * page).all<FullTerm>()).results;
		for (const term of terms) {
			const title = decode(term.name);
			items.push({ id: `term-${term.term_id}`, title, original_title: title, type: 'taxonomy', type_label: taxonomy_singular(wp, term.taxonomy), object: term.taxonomy, object_id: term.term_id, url: await get_term_link(wp, term) });
		}
	}
	items = await apply_filters(wp, 'customize_nav_menu_available_items', items, object_type, object_name, page);
	return items;
}

// @ports wp-includes/class-wp-customize-nav-menus.php WP_Customize_Nav_Menus::ajax_load_available_items 7.2 (the caller has
// checked the customize-menus nonce and edit_theme_options)
export async function ajax_load_available_items(wp: WP, item_types: { type?: string; object?: string; page?: string }[]): Promise<{ success: boolean; data: unknown }> {
	const all: Record<string, AvailableItem[]> = {};
	for (const it of item_types) {
		if (!it.type || !it.object) return { success: false, data: 'nav_menus_missing_type_or_object_parameter' };
		const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9_-]/g, ''); // sanitize_key
		const items = await load_available_items_query(wp, key(it.type), key(it.object), Math.abs(parseInt(it.page ?? '0', 10) || 0));
		if (!Array.isArray(items)) return { success: false, data: items.error };
		all[`${it.type}:${it.object}`] = items;
	}
	return { success: true, data: { items: all } };
}

// @ports wp-includes/class-wp-customize-nav-menus.php WP_Customize_Nav_Menus::search_available_items_query 7.2 (no
// nav_menus_created_posts yet)
export async function search_available_items_query(wp: WP, args: { pagenum: number; s: string }): Promise<AvailableItem[]> {
	let items: AvailableItem[] = [];
	// WP_Query: the types shown in menus, published, 20 a page, by search relevance.
	const { posts } = await wp_query(wp, {
		post_type: '', post_types: nav_menu_post_types(wp).map(t => t.name), post_status: 'publish', s: args.s, posts_per_page: 20,
		offset: args.pagenum > 1 ? 20 * (args.pagenum - 1) : 0,
	});
	for (const post of posts) {
		const post_title = post.post_title === '' ? `#${post.ID} (no title)` : post.post_title;
		const states = await get_post_states(wp, post);
		const type_label = states.length ? states.join(',') : post_type_object(wp, post.post_type)?.singular_name ?? post.post_type;
		items.push({ id: `post-${post.ID}`, title: html_entity_decode(post_title), type: 'post_type', type_label, object: post.post_type, object_id: post.ID, url: get_permalink(wp, post) });
	}
	// get_terms( 'taxonomies' => …, name__like, number 20, hide_empty false, offset ): by name. 'taxonomies' is not a
	// get_terms() argument, so every registered taxonomy is searched.
	const taxonomies = [...REGISTERED_TAXONOMIES, ...theme_taxonomies(wp).map(t => t.name)];
	const terms = (await wp.db.prepare(`SELECT t.term_id, t.name, t.slug, tt.term_taxonomy_id, tt.taxonomy, tt.parent, tt.count, tt.description, t.term_group
		FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy IN (${taxonomies.map(() => '?').join(',')}) AND t.name LIKE ? ESCAPE '\\'
		ORDER BY t.name COLLATE NOCASE ASC LIMIT 20 OFFSET ?`).bind(...taxonomies, `%${args.s.replace(/[\\%_]/g, c => '\\' + c)}%`, 20 * (args.pagenum - 1)).all<FullTerm>()).results;
	for (const term of terms) {
		items.push({ id: `term-${term.term_id}`, title: html_entity_decode(term.name), type: 'taxonomy', type_label: taxonomy_singular(wp, term.taxonomy), object: term.taxonomy, object_id: term.term_id, url: await get_term_link(wp, term) });
	}
	// Add "Home" link if search term matches, when there's no Front Page.
	const front = wp.options.get('show_on_front') === 'page' ? Number(wp.options.get('page_on_front') ?? 0) : 0;
	if (!front && 'home'.includes(args.s.toLowerCase())) items.push({ id: 'home', title: 'Home', type: 'custom', type_label: 'Custom Link', object: '', url: home_url(wp).replace(/\/$/, '') });
	items = await apply_filters(wp, 'customize_nav_menu_searched_items', items, args);
	return items;
}

// ---- The panel's menus, made from the site (the dump is a site with none) ----

// @ports wp-includes/class-wp-customize-nav-menus.php WP_Customize_Nav_Menus::customize_register 7.2 (each menu: its section,
// its setting, its items' settings and controls; the menus in the panel's data and the Navigation Menu widget's form)
// @ports wp-includes/customize/class-wp-customize-nav-menu-item-setting.php WP_Customize_Nav_Menu_Item_Setting::value 7.2
// (populate_value, get_original_title)
// What the Customizer registers after them is numbered after them (instanceNumber).
// `posted`: the setting ids the request posts (its changeset's too): menus and items among them are registered first
// (add_dynamic_settings, before the locations); the loop over the menus then keeps them where they are.
export async function customize_register_nav_menus(wp: WP, d: CustomizeDump, posted: string[] = []): Promise<CustomizeDump> {
	const menus = await wp_get_nav_menus(wp);
	const dynamic: CustomizeDump['settings'] = posted.filter(id => /^(nav_menu|nav_menu_item)\[-?\d+\]$/.test(id))
		.map(id => [id, { transport: 'postMessage', dirty: false, type: id.startsWith('nav_menu_item[') ? 'nav_menu_item' : 'nav_menu' }, id.startsWith('nav_menu_item[') ? 'WP_Customize_Nav_Menu_Item_Setting' : 'WP_Customize_Nav_Menu_Setting']);
	if (!menus.length && !dynamic.length) return d;
	// Sections: before add_menu (in the printed order), numbered after menu_locations.
	const base_section = Number(d.sections.menu_locations?.instanceNumber ?? 0);
	const sections: CustomizeDump['sections'] = {};
	for (const [id, section] of Object.entries(d.sections)) {
		if (id === 'add_menu') {
			menus.forEach((menu, i) => {
				sections[`nav_menu[${menu.term_id}]`] = {
					id: `nav_menu[${menu.term_id}]`, description: '', priority: 10, panel: 'nav_menus', type: 'nav_menu', description_hidden: false,
					title: html_entity_decode(menu.name), content: '', active: true, instanceNumber: base_section + 1 + i, customizeAction: section.customizeAction, menu_id: menu.term_id,
				};
			});
		}
		const n = Number(section.instanceNumber);
		sections[id] = n > base_section ? { ...section, instanceNumber: n + menus.length } : section;
	}
	// Settings and the items' controls, after the locations'.
	const new_settings: CustomizeDump['settings'] = [], new_controls: CustomizeDump['controls'] = [];
	const last_location = (list: [string, unknown, ...unknown[]][]) => list.reduce((at, [id], i) => (id.startsWith('nav_menu_locations[') ? i : at), -1);
	const location_controls = d.controls.filter(([id]) => id.startsWith('nav_menu_locations['));
	const base_control = Math.max(...location_controls.map(([, c]) => Number(c.instanceNumber)));
	for (const menu of menus) {
		new_settings.push([`nav_menu[${menu.term_id}]`, { value: await nav_menu_saved_value(wp, menu.term_id), transport: 'postMessage', dirty: false, type: 'nav_menu' }, 'WP_Customize_Nav_Menu_Setting']);
		const items = (await wp_get_nav_menu_items(wp, menu.term_id)) || [];
		items.forEach(item => {
			const id = `nav_menu_item[${item.ID}]`;
			new_controls.push([id, {
				settings: { default: id }, type: 'nav_menu_item', priority: 10 + new_controls.filter(([, c]) => c.section === `nav_menu[${menu.term_id}]`).length, active: true,
				section: `nav_menu[${menu.term_id}]`, content: `<li id="customize-control-nav_menu_item-${item.ID}" class="customize-control customize-control-nav_menu_item"></li>`,
				label: item.title, description: '', instanceNumber: base_control + 1 + new_controls.length, menu_item_id: item.ID,
			}]);
		});
		for (const item of items) {
			const value = {
				menu_item_parent: Number(item.menu_item_parent), object_id: Number(item.object_id), object: item.object, type: item.type, type_label: item.type_label,
				url: item.url, title: item.post_title === '' ? '' : item.title, target: item.target, attr_title: item.attr_title, description: item.description,
				classes: item.classes.join(' '), xfn: item.xfn, nav_menu_term_id: menu.term_id, position: item.menu_order, status: item.post_status,
				_invalid: !!item._invalid, original_title: await original_title(wp, item),
			};
			new_settings.push([`nav_menu_item[${item.ID}]`, { value, transport: 'postMessage', dirty: false, type: 'nav_menu_item' }, 'WP_Customize_Nav_Menu_Item_Setting']);
		}
	}
	const settings = [...d.settings];
	const first_location = settings.findIndex(([id]) => id.startsWith('nav_menu_locations['));
	settings.splice(first_location, 0, ...dynamic);
	settings.splice(last_location(settings) + 1, 0, ...new_settings.filter(([id]) => !dynamic.some(([posted_id]) => posted_id === id)));
	const controls = d.controls.map(([id, c]): CustomizeDump['controls'][number] => (Number(c.instanceNumber) > base_control ? [id, { ...c, instanceNumber: Number(c.instanceNumber) + new_controls.length }] : [id, c]));
	controls.splice(last_location(controls) + 1, 0, ...new_controls);
	// The panel's data (allMenus) and the Navigation Menu widget's form (WP_Nav_Menu_Widget::form).
	const all = menus.map(m => ({ term_id: m.term_id, name: m.name, slug: m.slug, term_group: m.term_group, term_taxonomy_id: m.term_taxonomy_id, taxonomy: m.taxonomy, description: m.description, parent: m.parent, count: m.count, filter: 'raw' }));
	const json = (v: unknown) => JSON.stringify(v).replace(/[\u0080-\uffff]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`).replace(/</g, '\\u003C').replace(/>/g, '\\u003E');
	const extra = structuredClone(d.extra);
	const nav = extra.scripts?.['customize-nav-menus'];
	if (nav && typeof nav.data === 'string') nav.data = nav.data.replace('"allMenus":[]', `"allMenus":${json(all)}`);
	// (the control templates' temporary controls are numbered after them too)
	const footer = d.footer.replace(/"instanceNumber":(\d+)/g, (m, n: string) => (Number(n) > base_control ? `"instanceNumber":${Number(n) + new_controls.length}` : m))
		.replace('<p class="nav-menu-widget-no-menus-message" >', '<p class="nav-menu-widget-no-menus-message"  style="display:none" >')
		.replace('<div class="nav-menu-widget-form-controls"  style="display:none" >', '<div class="nav-menu-widget-form-controls" >')
		.replace('<option value="0">&mdash; Select &mdash;</option>\n\t\t\t\t\t\t\t\t\t</select>', `<option value="0">&mdash; Select &mdash;</option>\n\t\t\t\t\t${
			menus.map(m => `\t\t\t\t\t\t<option value="${esc_attr(String(m.term_id))}" >\n\t\t\t\t\t\t\t${esc_html(m.name)}\t\t\t\t\t\t</option>\n\t\t\t\t\t`).join('')}\t\t\t\t</select>`);
	return { ...d, sections, settings, controls, extra, footer };
}

// @ports wp-includes/customize/class-wp-customize-nav-menu-item-setting.php WP_Customize_Nav_Menu_Item_Setting::get_original_title 7.2
async function original_title(wp: WP, item: MenuItem): Promise<string> {
	if (item.type === 'post_type' && Number(item.object_id)) {
		const post = await get_post(wp, Number(item.object_id));
		if (!post) return '';
		const title = apply_the_title(post.post_title);
		return title === '' ? `#${post.ID} (no title)` : title;
	}
	if (item.type === 'taxonomy' && Number(item.object_id)) {
		return (await wp.db.prepare('SELECT name FROM wp_terms WHERE term_id = ?').bind(Number(item.object_id)).first<{ name: string }>())?.name ?? '';
	}
	if (item.type === 'post_type_archive') return post_type_object(wp, item.object)?.archives ?? '';
	return '';
}

// ---- The preview of the panel's menus (WP_Customize_Nav_Menu_Setting / _Item_Setting::preview) ----

// The menus and items the preview shows as posted (made or changed in the panel), sanitized.
function previewed(wp: WP, type: 'nav_menu' | 'nav_menu_item'): [number, PhpValue][] {
	if (!wp.customize) return [];
	const out: [number, PhpValue][] = [];
	for (const [id, v] of Object.entries(wp.customize.post_values)) {
		const m = new RegExp(`^${type}\\[(-?\\d+)\\]$`).exec(id);
		if (!m) continue;
		const value = type === 'nav_menu' ? sanitize_nav_menu(v) : sanitize_nav_menu_item(v);
		if (value !== null) out.push([Number(m[1]), value]);
	}
	return out;
}
const menu_object = (term_id: number, v: Record<string, PhpValue>): FullTerm => ({
	term_id, term_taxonomy_id: term_id, slug: sanitize_title(String(v.name)), count: 0, term_group: 0, taxonomy: 'nav_menu', filter: 'raw', ...v,
} as unknown as FullTerm);

// @ports wp-includes/customize/class-wp-customize-nav-menu-setting.php WP_Customize_Nav_Menu_Setting::filter_wp_get_nav_menus 7.2
add_filter('wp_get_nav_menus', 'WP_Customize_Nav_Menu_Setting::filter_wp_get_nav_menus', (wp: WP, menus: FullTerm[], args: { orderby?: string }) => {
	let list = [...menus];
	for (const [term_id, value] of previewed(wp, 'nav_menu')) {
		const index = list.findIndex(m => m.term_id === term_id);
		if (value === false) { if (index !== -1) list.splice(index, 1); continue; }
		list.splice(index === -1 ? list.length : index, index === -1 ? 0 : 1, menu_object(term_id, value as Record<string, PhpValue>));
		if (args.orderby === 'name') list = [...list].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)); // wp_list_sort
	}
	return list;
});

// @ports wp-includes/customize/class-wp-customize-nav-menu-setting.php WP_Customize_Nav_Menu_Setting::filter_wp_get_nav_menu_object 7.2
add_filter('wp_get_nav_menu_object', 'WP_Customize_Nav_Menu_Setting::filter_wp_get_nav_menu_object', (wp: WP, menu_obj: FullTerm | null, menu_id: unknown) => {
	if (typeof menu_id !== 'number') return menu_obj;
	const found = previewed(wp, 'nav_menu').find(([term_id]) => term_id === menu_id);
	if (!found) return menu_obj;
	return found[1] === false ? null : menu_object(menu_id, found[1] as Record<string, PhpValue>);
});

// @ports wp-includes/customize/class-wp-customize-nav-menu-item-setting.php WP_Customize_Nav_Menu_Item_Setting::filter_wp_get_nav_menu_items 7.2
// @ports wp-includes/customize/class-wp-customize-nav-menu-item-setting.php WP_Customize_Nav_Menu_Item_Setting::value_as_wp_post_nav_menu_item 7.2
add_filter('wp_get_nav_menu_items', 'WP_Customize_Nav_Menu_Item_Setting::filter_wp_get_nav_menu_items', async (wp: WP, items: MenuItem[], menu: FullTerm) => {
	let list = [...items];
	for (const [post_id, value] of previewed(wp, 'nav_menu_item')) {
		const original = list.find(i => i.db_id === post_id);
		const v = value === false ? false : value as Record<string, PhpValue>;
		const current_menu = v ? Number(v.nav_menu_term_id) : null;
		if (!original && current_menu !== menu.term_id) continue; // not this menu's
		if (v === false || v._invalid === true || (original && current_menu !== menu.term_id)) { list = list.filter(i => i.db_id !== post_id); continue; }
		const item = await value_as_wp_post_nav_menu_item(wp, post_id, v);
		if (original) Object.assign(original, item); else list.push(item);
	}
	return list;
});

async function value_as_wp_post_nav_menu_item(wp: WP, post_id: number, v: Record<string, PhpValue>): Promise<MenuItem> {
	const type = String(v.type), object = String(v.object), object_id = Number(v.object_id);
	const original = await original_title(wp, { type, object, object_id } as unknown as MenuItem);
	const title = String(v.title) || original;
	let url = String(v.url ?? '');
	if (type === 'post_type' && object_id) { const p = await get_post(wp, object_id); url = p ? get_permalink(wp, p) : ''; }
	else if (type === 'taxonomy' && object && object_id) {
		const term = await wp.db.prepare('SELECT t.term_id, t.name, t.slug, tt.term_taxonomy_id, tt.taxonomy, tt.parent, tt.count, tt.description, t.term_group FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE t.term_id = ? AND tt.taxonomy = ?').bind(object_id, object).first<FullTerm>();
		url = term ? await get_term_link(wp, term) : '';
	} else if (type === 'post_type_archive' && object) url = get_post_type_archive_link(wp, object);
	// get_type_label()
	const type_label = type === 'post_type' ? post_type_object(wp, object)?.singular_name ?? object : type === 'taxonomy' ? taxonomy_singular(wp, object)
		: type === 'post_type_archive' ? 'Post Type Archive' : 'Custom Link';
	return {
		ID: post_id, db_id: post_id, post_author: wp.user?.ID ?? 0, post_date: '', post_date_gmt: '', post_content: '', post_title: title, post_excerpt: '',
		post_status: String(v.status), comment_status: '', ping_status: '', post_password: '', post_name: '', post_modified: '', post_modified_gmt: '', post_parent: 0,
		guid: '', menu_order: Number(v.position), post_type: 'nav_menu_item', post_mime_type: '', comment_count: 0,
		menu_item_parent: Number(v.menu_item_parent), object_id, object, type, type_label, url, title, target: String(v.target ?? ''), attr_title: String(v.attr_title ?? ''),
		description: String(v.description ?? ''), classes: String(v.classes ?? '').split(' '), xfn: String(v.xfn ?? ''), _invalid: false,
	} as MenuItem;
}

// @ports wp-includes/customize/class-wp-customize-nav-menu-item-setting.php WP_Customize_Nav_Menu_Item_Setting::value 7.2 (a
// posted item: sanitized, with its type label and original title)
// @ports wp-includes/customize/class-wp-customize-nav-menu-setting.php WP_Customize_Nav_Menu_Setting::value 7.2 (a posted menu)
export async function posted_nav_menu_value(wp: WP, type: string, value: PhpValue): Promise<PhpValue> {
	if (type === 'nav_menu') return sanitize_nav_menu(value);
	const v = sanitize_nav_menu_item(value);
	if (!v || typeof v !== 'object') return v;
	const item = v as Record<string, PhpValue>;
	const t = String(item.type), object = String(item.object);
	item.original_title = await original_title(wp, { type: t, object, object_id: Number(item.object_id) } as unknown as MenuItem);
	item.type_label = t === 'post_type' ? post_type_object(wp, object)?.singular_name ?? object : t === 'taxonomy' ? taxonomy_singular(wp, object)
		: t === 'post_type_archive' ? 'Post Type Archive' : 'Custom Link';
	return item;
}
