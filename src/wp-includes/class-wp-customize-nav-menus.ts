// ← wp-includes/class-wp-customize-nav-menus.php: the Customizer's Menus panel on the server. The items the panel offers to
// add (load-available-menu-items-customizer, search-available-menu-items-customizer). 
import type { WP } from '../wp-settings';
import { html_entity_decode } from './class-wp-scripts';
import { get_permalink } from './link-template';
import { get_post_type_archive_link } from './nav-menu';
import { apply_filters } from './plugin';
import { get_post, theme_post_types } from './post';
import { get_term_link, theme_taxonomies, type FullTerm } from './taxonomy';
import { get_post_states } from '../wp-admin/includes/template';
import { nav_menu_post_types, nav_menu_taxonomies } from '../wp-admin/includes/nav-menu';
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
// get_taxonomy()->labels->singular_name.
function taxonomy_singular(wp: WP, name: string): string {
	const core: Record<string, string> = { category: 'Category', post_tag: 'Tag', post_format: 'Format' };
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
	// get_terms( taxonomies shown in menus, name__like, number 20, hide_empty false, offset ): by name.
	const taxonomies = nav_menu_taxonomies(wp).map(t => t.name);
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
