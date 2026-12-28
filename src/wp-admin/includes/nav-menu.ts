// ← wp-admin/includes/nav-menu.php: the Menus screen's parts. The "Add menu items" boxes (pages, posts, custom links,
// terms, each a checklist), saving the posted items, the menu as edited, and the quick search.
import { esc_attr, esc_html } from '../../html';
import type { PhpValue } from '../../php';
import { home_url, type WP } from '../../wp-settings';
import type { Post } from '../../wp-includes/class-wp-query';
import { add_query_arg, remove_query_arg, wp_get_admin_notice } from '../../wp-includes/functions';
import { paginate_links } from '../../wp-includes/general-template';
import { esc_url } from '../../wp-includes/formatting';
import { get_option, update_option } from '../../wp-includes/option';
import { do_action } from '../../wp-includes/plugin';
import { get_post, theme_post_types, wp_delete_post } from '../../wp-includes/post';
import {
	get_post_type_archive_link, is_nav_menu, is_nav_menu_item, is_wp_error, wp_get_nav_menu_items, wp_get_nav_menu_object, wp_get_nav_menus, wp_setup_nav_menu_item,
	wp_update_nav_menu_item, type MenuItem, type MenuItemData, type MenuItemSource,
} from '../../wp-includes/nav-menu';
import type { NavMenuArgs } from '../../wp-includes/nav-menu-template';
import type { Walker } from '../../wp-includes/class-wp-walker';
import { theme_taxonomies, type FullTerm } from '../../wp-includes/taxonomy';
import { current_theme_supports } from '../../wp-includes/theme';
import { get_user_meta, update_user_meta } from '../../wp-includes/user';
import { Walker_Nav_Menu_Checklist } from './class-walker-nav-menu-checklist';
import { Walker_Nav_Menu_Edit } from './class-walker-nav-menu-edit';

// The screen's globals: $_nav_menu_placeholder, $nav_menu_selected_id, $one_theme_location_no_menus,
// $_wp_nav_menu_max_depth.
export type NavMenusState = { placeholder: number; selected_id: number | null; one_theme_location_no_menus: boolean; max_depth: number };
const states = new WeakMap<WP, NavMenusState>();
export function nav_menus_state(wp: WP): NavMenusState {
	if (!states.has(wp)) states.set(wp, { placeholder: 0, selected_id: null, one_theme_location_no_menus: false, max_depth: 0 }); // unset in admin-ajax
	return states.get(wp)!;
}

// What the boxes read of a post type or taxonomy (WordPress's own, then the theme's).
type ObjectInfo = { name: string; title: string; all_items: string; search_items: string; most_used: string; archives: string; hierarchical: boolean; has_archive: boolean };
const CORE_TYPES: ObjectInfo[] = [
	{ name: 'post', title: 'Posts', all_items: 'All Posts', search_items: 'Search Posts', most_used: '', archives: 'Post Archives', hierarchical: false, has_archive: false },
	{ name: 'page', title: 'Pages', all_items: 'All Pages', search_items: 'Search Pages', most_used: '', archives: 'Page Archives', hierarchical: true, has_archive: false },
];
const CORE_TAXONOMIES: ObjectInfo[] = [
	{ name: 'category', title: 'Categories', all_items: 'All Categories', search_items: 'Search Categories', most_used: 'Most Used', archives: '', hierarchical: true, has_archive: false },
	{ name: 'post_tag', title: 'Tags', all_items: 'All Tags', search_items: 'Search Tags', most_used: 'Most Used', archives: '', hierarchical: false, has_archive: false },
];
// get_post_types( array( 'show_in_nav_menus' => true ) ), in the order they were registered.
export function nav_menu_post_types(wp: WP): ObjectInfo[] {
	return [...CORE_TYPES, ...theme_post_types(wp).filter(t => t.show_in_nav_menus).map(t => ({
		name: t.name, title: t.labels.name, all_items: t.labels.all_items ?? t.labels.name, search_items: t.labels.search_items ?? `Search ${t.labels.name}`,
		most_used: '', archives: t.labels.archives ?? t.labels.all_items ?? t.labels.name, hierarchical: !!t.hierarchical, has_archive: !!t.has_archive,
	}))];
}
// get_taxonomies( array( 'show_in_nav_menus' => true ) ): post_format shows when the theme supports post formats.
export function nav_menu_taxonomies(wp: WP): ObjectInfo[] {
	const formats: ObjectInfo[] = current_theme_supports(wp, 'post-formats')
		? [{ name: 'post_format', title: 'Formats', all_items: 'All Tags', search_items: 'Search Tags', most_used: 'Most Used', archives: '', hierarchical: false, has_archive: false }] : [];
	return [...CORE_TAXONOMIES, ...formats, ...theme_taxonomies(wp).filter(t => t.show_in_nav_menus).map(t => ({
		name: t.name, title: t.labels.name, all_items: t.labels.all_items ?? (t.hierarchical ? 'All Categories' : 'All Tags'),
		search_items: t.labels.search_items ?? (t.hierarchical ? 'Search Categories' : 'Search Tags'), most_used: t.labels.most_used ?? 'Most Used', archives: '', hierarchical: t.hierarchical, has_archive: false,
	}))];
}

// @ports wp-admin/includes/nav-menu.php wp_nav_menu_disabled_check 7.2 (returned)
export function wp_nav_menu_disabled_check(wp: WP, selected_id: number | null): string {
	if (nav_menus_state(wp).one_theme_location_no_menus) return '';
	return String(selected_id ?? '') === '0' ? " disabled='disabled'" : ''; // disabled( $nav_menu_selected_id, 0 ): compared as strings
}

// @ports wp-includes/nav-menu-template.php walk_nav_menu_tree 7.2 (with the given walker)
export const walk_nav_menu_tree = (walker: Walker<MenuItem, [NavMenuArgs]>, items: MenuItem[], depth: number) =>
	walker.walk(items, depth, {} as NavMenuArgs);

// add_meta_box( …, 'nav-menus', 'side', … ): the boxes in the left column.
export type MetaBox = { id: string; title: string; priority: 'core' | 'default'; callback: (wp: WP) => Promise<string> };

// @ports wp-admin/includes/nav-menu.php wp_nav_menu_setup 7.2
// @ports wp-admin/includes/nav-menu.php wp_nav_menu_post_type_meta_boxes 7.2
// @ports wp-admin/includes/nav-menu.php wp_nav_menu_taxonomy_meta_boxes 7.2
export async function wp_nav_menu_setup(wp: WP): Promise<MetaBox[]> {
	const boxes: MetaBox[] = [];
	for (const type of nav_menu_post_types(wp)) {
		boxes.push({ id: `add-post-type-${type.name}`, title: type.title, priority: type.name === 'page' ? 'core' : 'default', callback: w => wp_nav_menu_item_post_type_meta_box(w, type) });
	}
	boxes.push({ id: 'add-custom-links', title: 'Custom Links', priority: 'default', callback: wp_nav_menu_item_link_meta_box });
	for (const tax of nav_menu_taxonomies(wp)) boxes.push({ id: `add-${tax.name}`, title: tax.title, priority: 'default', callback: w => wp_nav_menu_item_taxonomy_meta_box(w, tax) });
	// If first time editing, disable advanced items by default.
	if (await get_user_meta(wp.db, wp.user!.ID, 'managenav-menuscolumnshidden') === '') {
		await update_user_meta(wp.db, wp.user!.ID, 'managenav-menuscolumnshidden', ['link-target', 'css-classes', 'xfn', 'description', 'title-attribute']);
	}
	return boxes;
}

// @ports wp-admin/includes/nav-menu.php wp_initial_nav_menu_meta_boxes 7.2 (first visit: only pages, posts, custom links and
// categories show)
export async function wp_initial_nav_menu_meta_boxes(wp: WP, boxes: MetaBox[]) {
	if (await get_user_meta(wp.db, wp.user!.ID, 'metaboxhidden_nav-menus') !== '') return;
	const initial = ['add-post-type-page', 'add-post-type-post', 'add-custom-links', 'add-category'];
	const order = [...boxes.filter(b => b.priority === 'core'), ...boxes.filter(b => b.priority === 'default')];
	await update_user_meta(wp.db, wp.user!.ID, 'metaboxhidden_nav-menus', order.map(b => b.id).filter(id => !initial.includes(id)));
}

// @ports wp-admin/includes/screen.php get_hidden_meta_boxes 7.2 (nav-menus)
export async function get_hidden_meta_boxes(wp: WP): Promise<string[]> {
	const hidden = await get_user_meta(wp.db, wp.user!.ID, 'metaboxhidden_nav-menus');
	return hidden && typeof hidden === 'object' ? Object.values(hidden).map(String) : [];
}

// @ports wp-admin/includes/template.php postbox_classes 7.2
async function postbox_classes(wp: WP, box_id: string, screen_id: string): Promise<string> {
	if (wp.url.searchParams.get('edit') === box_id) return '';
	const closed = await get_user_meta(wp.db, wp.user!.ID, `closedpostboxes_${screen_id}`);
	return closed && typeof closed === 'object' && Object.values(closed).map(String).includes(box_id) ? 'closed' : '';
}

// @ports wp-admin/includes/template.php do_accordion_sections 7.2 (the left column's boxes; accordion is enqueued by the caller)
export async function do_accordion_sections(wp: WP, screen_id: string, boxes: MetaBox[]): Promise<string> {
	const hidden = await get_hidden_meta_boxes(wp);
	let out = `	<div id="side-sortables" class="accordion-container">
		<ul class="outer-border">
	`;
	let first_open = false;
	for (const priority of ['core', 'default'] as const) {
		for (const box of boxes.filter(b => b.priority === priority)) {
			if (!box.title) continue;
			const hidden_class = hidden.includes(box.id) ? 'hide-if-js' : '';
			let open_class = '', aria_expanded = 'false';
			if (!first_open && !hidden_class) { first_open = true; open_class = 'open'; aria_expanded = 'true'; }
			out += `					<li class="control-section accordion-section ${hidden_class} ${open_class} ${esc_attr(box.id)}" id="${esc_attr(box.id)}">
						<h3 class="accordion-section-title hndle">
							<button type="button" class="accordion-trigger" aria-expanded="${aria_expanded}" aria-controls="${esc_attr(box.id)}-content">
								<span class="accordion-title">
									${esc_html(box.title)}									<span class="dashicons dashicons-arrow-down" aria-hidden="true"></span>
								</span>
							</button>
						</h3>
						<div class="accordion-section-content ${await postbox_classes(wp, box.id, screen_id)}" id="${esc_attr(box.id)}-content">
							<div class="inside">
								${await box.callback(wp)}							</div><!-- .inside -->
						</div><!-- .accordion-section-content -->
					</li><!-- .accordion-section -->
					`;
		}
	}
	return `${out}		</ul><!-- .outer-border -->
	</div><!-- .accordion-container -->
	`;
}

// @ports wp-admin/includes/nav-menu.php wp_nav_menu_item_link_meta_box 7.2
async function wp_nav_menu_item_link_meta_box(wp: WP): Promise<string> {
	const state = nav_menus_state(wp);
	state.placeholder = state.placeholder < 0 ? state.placeholder - 1 : -1;
	const p = state.placeholder;
	const disabled = wp_nav_menu_disabled_check(wp, state.selected_id);
	return `	<div class="customlinkdiv" id="customlinkdiv">
		<input type="hidden" value="custom" name="menu-item[${p}][menu-item-type]" />
		<p id="menu-item-url-wrap" class="wp-clearfix">
			<label for="custom-menu-item-url">URL</label>
			<input id="custom-menu-item-url" name="menu-item[${p}][menu-item-url]"
				type="text"${disabled}				class="code menu-item-textbox form-required" placeholder="https://"
			/>
			<span id="custom-url-error" class="error-message" style="display: none;">Please provide a valid link.</span>
		</p>

		<p id="menu-item-name-wrap" class="wp-clearfix">
			<label for="custom-menu-item-name">Link Text</label>
			<input id="custom-menu-item-name" name="menu-item[${p}][menu-item-title]"
				type="text"${disabled}				class="regular-text menu-item-textbox"
			/>
		</p>

		<p class="button-controls button-controls-customlinkdiv">
			<span class="add-to-menu">
				<input id="submit-customlinkdiv" name="add-custom-menu-item"
					type="submit"${disabled}					class="button submit-add-to-menu right" value="Add to Menu"
				/>
				<span class="spinner"></span>
			</span>
		</p>

	</div><!-- /.customlinkdiv -->
	`;
}

// The posts a box lists (WP_Query with the box's arguments: published, by the type's order).
async function box_posts(wp: WP, type: string, orderby: 'title' | 'menu_order title' | 'post_date', limit: number, offset: number, exclude: number[] = []): Promise<Post[]> {
	const order = orderby === 'post_date' ? 'p.post_date DESC, p.ID DESC' : orderby === 'title' ? 'p.post_title COLLATE NOCASE ASC' : 'p.menu_order ASC, p.post_title COLLATE NOCASE ASC';
	return (await wp.db.prepare(`SELECT p.* FROM wp_posts p WHERE p.post_type = ? AND p.post_status = 'publish'${exclude.length ? ` AND p.ID NOT IN (${exclude.map(() => '?').join(',')})` : ''}
		ORDER BY ${order} LIMIT ? OFFSET ?`).bind(type, ...exclude, limit, offset).all<Post>()).results;
}
const count_posts = async (wp: WP, type: string, exclude: number[]) => (await wp.db.prepare(`SELECT COUNT(*) n FROM wp_posts WHERE post_type = ? AND post_status = 'publish'${exclude.length ? ` AND ID NOT IN (${exclude.map(() => '?').join(',')})` : ''}`)
	.bind(type, ...exclude).first<{ n: number }>())?.n ?? 0;

const setup_all = async (wp: WP, items: MenuItemSource[]) => { const out: MenuItem[] = []; for (const i of items) out.push(await wp_setup_nav_menu_item(wp, i)); return out; };

const REMOVED_ARGS = ['action', 'customlink-tab', 'edit-menu-item', 'menu-item', 'page-tab', '_wpnonce'];
const tab_url = (wp: WP, tab_name: string, value: string) => add_query_arg({ [tab_name]: value }, remove_query_arg(REMOVED_ARGS, wp.url.pathname + wp.url.search));

// PHP's urlencode(): what add_query_arg does to the arguments a URL already has.
const php_urlencode = (v: string) => encodeURIComponent(v).replace(/[!'()*~]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`).replace(/%20/g, '+');
// add_query_arg( $args ) on the request URI: the request's own arguments decoded and urlencoded again, the new ones as given
// (paginate_links' %#% stays as it is).
function request_with_args(wp: WP, args: Record<string, string>): string {
	const qs = new Map<string, string>();
	for (const [k, v] of new URLSearchParams(wp.url.search)) qs.set(php_urlencode(k), php_urlencode(v));
	for (const [k, v] of Object.entries(args)) qs.set(k, v);
	return `${wp.url.pathname}?${[...qs].map(([k, v]) => `${k}=${v}`).join('&')}`;
}
// The paginate_links() a box prints above and below its View All list (wp_nav_menu_item_post_type_meta_box and
// wp_nav_menu_item_taxonomy_meta_box: 50 items a page).
function box_page_links(wp: WP, tab_name: string, item_type: string, item_object: string, num_pages: number, pagenum: number): string {
	const links = paginate_links(wp, {
		base: request_with_args(wp, { [tab_name]: 'all', paged: '%#%', 'item-type': item_type, 'item-object': item_object }),
		format: '',
		prev_text: `<span aria-label="${esc_attr('Previous page')}">&laquo;</span>`,
		next_text: `<span aria-label="${esc_attr('Next page')}">&raquo;</span>`,
		before_page_number: '<span class="screen-reader-text">Page</span> ',
		total: num_pages,
		current: pagenum,
	}) as string | null;
	return links ? `\t\t\t\t<div class="add-menu-item-pagelinks">\n\t\t\t\t\t${links}\t\t\t\t</div>\n\t\t\t` : '';
}

// @ports wp-admin/includes/nav-menu.php wp_nav_menu_item_post_type_meta_box 7.2 (50 items a page)
async function wp_nav_menu_item_post_type_meta_box(wp: WP, type: ObjectInfo): Promise<string> {
	const state = nav_menus_state(wp);
	const q = wp.url.searchParams;
	const name = type.name, tab_name = `${name}-tab`;
	const per_page = 50;
	const pagenum = q.has(tab_name) && q.has('paged') ? Math.abs(Number(q.get('paged')) || 0) : 1;
	const offset = pagenum > 0 ? per_page * (pagenum - 1) : 0;
	// Pages: the Front Page (or a Home link), the Posts Page and the Privacy Policy page go first.
	const important: MenuItemSource[] = [];
	const suppress: number[] = [];
	if (name === 'page') {
		const front = wp.options.get('show_on_front') === 'page' ? Number(wp.options.get('page_on_front')) : 0;
		const front_obj = front ? await get_post(wp, front) : null;
		let home: MenuItemSource;
		if (front_obj) { home = { ...front_obj, front_or_home: true }; important.push(home); suppress.push(front_obj.ID); }
		else {
			state.placeholder = state.placeholder < 0 ? state.placeholder - 1 : -1;
			home = { front_or_home: true, ID: 0, object_id: state.placeholder, post_content: '', post_excerpt: '', post_parent: '', post_title: 'Home', post_type: 'nav_menu_item', type: 'custom', url: home_url(wp, '/') };
			important.push(home);
		}
		const posts_page = wp.options.get('show_on_front') === 'page' ? Number(wp.options.get('page_for_posts')) : 0;
		const posts_obj = posts_page ? await get_post(wp, posts_page) : null;
		if (posts_obj) { home.posts_page = true; important.push(posts_obj); suppress.push(posts_obj.ID); }
		const privacy = Number(wp.options.get('wp_page_for_privacy_policy')) || 0;
		const privacy_obj = privacy ? await get_post(wp, privacy) : null;
		if (privacy_obj?.post_status === 'publish') { important.push({ ...privacy_obj, privacy_policy_page: true }); suppress.push(privacy_obj.ID); }
	}
	const view_order = name === 'page' ? 'menu_order title' as const : 'title' as const;
	let exclude = suppress;
	let posts: MenuItemSource[] = await box_posts(wp, name, view_order, per_page, offset, exclude);
	// Only suppress and insert when more than just suppression pages available.
	if (!posts.length) {
		if (suppress.length) { exclude = []; posts = await box_posts(wp, name, view_order, per_page, offset); }
		else return '<p>No items.</p>';
	} else if (important.length) posts = [...important, ...posts];
	const num_pages = Math.ceil(await count_posts(wp, name, exclude) / per_page);
	const page_links = box_page_links(wp, tab_name, 'post_type', name, num_pages, pagenum);
	const walker = new Walker_Nav_Menu_Checklist(wp, type.hierarchical ? { parent: 'post_parent', id: 'ID' } : false);
	let current_tab = 'most-recent';
	if (['all', 'search'].includes(q.get(tab_name) ?? '')) current_tab = q.get(tab_name)!;
	if (q.get(`quick-search-posttype-${name}`)) current_tab = 'search';
	const url = (v: string) => (state.selected_id ? tab_url(wp, tab_name, v) : '');
	const recent = await setup_all(wp, await box_posts(wp, name, 'post_date', 15, offset, exclude));
	const recent_html = await walk_nav_menu_tree(walker, recent, 0);
	const searched = q.has(`quick-search-posttype-${name}`) ? esc_attr(q.get(`quick-search-posttype-${name}`)!) : '';
	if (searched) throw new Error("The Menus screen's search without JavaScript is not ported yet.");
	if (type.has_archive) {
		state.placeholder = state.placeholder < 0 ? state.placeholder - 1 : -1;
		posts.unshift({ ID: 0, object_id: state.placeholder, object: name, post_content: '', post_excerpt: '', post_title: type.archives, post_type: 'nav_menu_item', type: 'post_type_archive', url: get_post_type_archive_link(wp, name) });
	}
	const all_html = await walk_nav_menu_tree(walker, await setup_all(wp, posts), 0);
	const disabled = wp_nav_menu_disabled_check(wp, state.selected_id);
	const active = (tab: string) => (current_tab === tab ? 'tabs-panel-active' : 'tabs-panel-inactive');
	const li = (tab: string) => (current_tab === tab ? ' class="tabs"' : '');
	return `	<div id="posttype-${esc_attr(name)}" class="posttypediv">
		<ul id="posttype-${esc_attr(name)}-tabs" class="posttype-tabs add-menu-item-tabs">
			<li ${li('most-recent')}>
				<a class="nav-tab-link"
					data-type="tabs-panel-posttype-${esc_attr(name)}-most-recent"
					href="${esc_url(`${url('most-recent')}#tabs-panel-posttype-${name}-most-recent`)}"
				>
					Most Recent				</a>
			</li>
			<li ${li('all')}>
				<a class="nav-tab-link"
					data-type="${esc_attr(`${name}-all`)}"
					href="${esc_url(`${url('all')}#${name}-all`)}"
				>
					View All				</a>
			</li>
			<li ${li('search')}>
				<a class="nav-tab-link"
					data-type="tabs-panel-posttype-${esc_attr(name)}-search"
					href="${esc_url(`${url('search')}#tabs-panel-posttype-${name}-search`)}"
				>
					Search				</a>
			</li>
		</ul><!-- .posttype-tabs -->

		<div id="tabs-panel-posttype-${esc_attr(name)}-most-recent"
			class="tabs-panel ${active('most-recent')}"
			role="region" aria-label="Most Recent" tabindex="0"
		>
			<ul id="${esc_attr(`${name}checklist-most-recent`)}"
				class="categorychecklist form-no-clear"
			>
				${recent_html}			</ul>
		</div><!-- /.tabs-panel -->

		<div id="tabs-panel-posttype-${esc_attr(name)}-search"
			class="tabs-panel ${active('search')}"
			role="region" aria-label="${esc_attr(type.search_items)}" tabindex="0"
		>
						<p class="quick-search-wrap">
				<label for="quick-search-posttype-${esc_attr(name)}" class="screen-reader-text">
					Search				</label>
				<input type="search"${disabled}					class="quick-search" value="${searched}"
					name="quick-search-posttype-${esc_attr(name)}"
					id="quick-search-posttype-${esc_attr(name)}"
				/>
				<span class="spinner"></span>
				<input type="submit" name="submit" id="submit-quick-search-posttype-${esc_attr(name)}" class="button button-small quick-search-submit hide-if-js" value="Search"  />			</p>

			<ul id="${esc_attr(`${name}-search-checklist`)}"
				data-wp-lists="${esc_attr(`list:${name}`)}"
				class="categorychecklist form-no-clear"
			>
						</ul>
		</div><!-- /.tabs-panel -->

		<div id="${esc_attr(`${name}-all`)}"
			class="tabs-panel tabs-panel-view-all ${active('all')}"
			role="region" aria-label="${esc_attr(type.all_items)}" tabindex="0"
		>
			${page_links}
			<ul id="${esc_attr(`${name}checklist`)}"
				data-wp-lists="${esc_attr(`list:${name}`)}"
				class="categorychecklist form-no-clear"
			>
				${all_html}			</ul>

			${page_links}		</div><!-- /.tabs-panel -->

		<p class="button-controls" data-items-type="${esc_attr(`posttype-${name}`)}">
			<span class="list-controls hide-if-no-js">
				<input type="checkbox"${disabled}					id="${esc_attr(tab_name)}" class="select-all"
				/>
				<label for="${esc_attr(tab_name)}">Select All</label>
			</span>

			<span class="add-to-menu">
				<input type="submit"${disabled}					class="button submit-add-to-menu right" value="Add to Menu"
					name="add-post-type-menu-item" id="${esc_attr(`submit-posttype-${name}`)}"
				/>
				<span class="spinner"></span>
			</span>
		</p>

	</div><!-- /.posttypediv -->
	`;
}

// The terms a taxonomy box lists (get_terms).
async function box_terms(wp: WP, taxonomy: string, q: { orderby: 'name' | 'count'; number: number; offset?: number; hide_empty?: boolean; name_like?: string }): Promise<FullTerm[]> {
	return (await wp.db.prepare(`SELECT t.term_id, t.name, t.slug, tt.term_taxonomy_id, tt.taxonomy, tt.parent, tt.count, tt.description, t.term_group
		FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = ?${q.hide_empty ? ' AND tt.count > 0' : ''}${q.name_like !== undefined ? ' AND t.name LIKE ?' : ''}
		ORDER BY ${q.orderby === 'count' ? 'tt.count DESC, t.term_id ASC' : 't.name COLLATE NOCASE ASC'} LIMIT ? OFFSET ?`)
		.bind(taxonomy, ...(q.name_like !== undefined ? [`%${q.name_like}%`] : []), q.number, q.offset ?? 0).all<FullTerm>()).results;
}

// @ports wp-admin/includes/nav-menu.php wp_nav_menu_item_taxonomy_meta_box 7.2 (50 items a page)
async function wp_nav_menu_item_taxonomy_meta_box(wp: WP, tax: ObjectInfo): Promise<string> {
	const state = nav_menus_state(wp);
	const q = wp.url.searchParams;
	const name = tax.name, tab_name = `${name}-tab`;
	const per_page = 50;
	const pagenum = q.has(tab_name) && q.has('paged') ? Math.abs(Number(q.get('paged')) || 0) : 1;
	const offset = pagenum > 0 ? per_page * (pagenum - 1) : 0;
	const terms = await box_terms(wp, name, { orderby: 'name', number: per_page, offset });
	if (!terms.length) return '<p>No items.</p>';
	const total = (await wp.db.prepare('SELECT COUNT(*) n FROM wp_term_taxonomy WHERE taxonomy = ?').bind(name).first<{ n: number }>())?.n ?? 0;
	const page_links = box_page_links(wp, tab_name, 'taxonomy', name, Math.ceil(total / per_page), pagenum);
	const walker = new Walker_Nav_Menu_Checklist(wp, tax.hierarchical ? { parent: 'parent', id: 'term_id' } : false);
	let current_tab = 'most-used';
	if (['all', 'most-used', 'search'].includes(q.get(tab_name) ?? '')) current_tab = q.get(tab_name)!;
	if (q.get(`quick-search-taxonomy-${name}`)) current_tab = 'search';
	const url = (v: string) => (state.selected_id ? tab_url(wp, tab_name, v) : '');
	const popular = await box_terms(wp, name, { orderby: 'count', number: 10, hide_empty: true });
	const popular_html = await walk_nav_menu_tree(walker, await setup_all(wp, popular), 0);
	const all_html = await walk_nav_menu_tree(walker, await setup_all(wp, terms), 0);
	const searched = q.has(`quick-search-taxonomy-${name}`) ? esc_attr(q.get(`quick-search-taxonomy-${name}`)!) : '';
	if (searched) throw new Error("The Menus screen's search without JavaScript is not ported yet.");
	const disabled = wp_nav_menu_disabled_check(wp, state.selected_id);
	const active = (tab: string) => (current_tab === tab ? 'tabs-panel-active' : 'tabs-panel-inactive');
	const li = (tab: string) => (current_tab === tab ? ' class="tabs"' : '');
	return `	<div id="taxonomy-${esc_attr(name)}" class="taxonomydiv">
		<ul id="taxonomy-${esc_attr(name)}-tabs" class="taxonomy-tabs add-menu-item-tabs">
			<li ${li('most-used')}>
				<a class="nav-tab-link"
					data-type="tabs-panel-${esc_attr(name)}-pop"
					href="${esc_url(`${url('most-used')}#tabs-panel-${name}-pop`)}"
				>
					${esc_html(tax.most_used)}				</a>
			</li>
			<li ${li('all')}>
				<a class="nav-tab-link"
					data-type="tabs-panel-${esc_attr(name)}-all"
					href="${esc_url(`${url('all')}#tabs-panel-${name}-all`)}"
				>
					View All				</a>
			</li>
			<li ${li('search')}>
				<a class="nav-tab-link"
					data-type="tabs-panel-search-taxonomy-${esc_attr(name)}"
					href="${esc_url(`${url('search')}#tabs-panel-search-taxonomy-${name}`)}"
				>
					Search				</a>
			</li>
		</ul><!-- .taxonomy-tabs -->

		<div id="tabs-panel-${esc_attr(name)}-pop"
			class="tabs-panel ${active('most-used')}"
			role="region" aria-label="${esc_attr(tax.most_used)}" tabindex="0"
		>
			<ul id="${esc_attr(`${name}checklist-pop`)}"
				class="categorychecklist form-no-clear"
			>
				${popular_html}			</ul>
		</div><!-- /.tabs-panel -->

		<div id="tabs-panel-${esc_attr(name)}-all"
			class="tabs-panel tabs-panel-view-all ${active('all')}"
			role="region" aria-label="${esc_attr(tax.all_items)}" tabindex="0"
		>
			${page_links}
			<ul id="${esc_attr(`${name}checklist`)}"
				data-wp-lists="${esc_attr(`list:${name}`)}"
				class="categorychecklist form-no-clear"
			>
				${all_html}			</ul>

			${page_links}		</div><!-- /.tabs-panel -->

		<div id="tabs-panel-search-taxonomy-${esc_attr(name)}"
			class="tabs-panel ${active('search')}"
			role="region" aria-label="${esc_attr(tax.search_items)}" tabindex="0">
						<p class="quick-search-wrap">
				<label for="quick-search-taxonomy-${esc_attr(name)}" class="screen-reader-text">
					Search				</label>
				<input type="search"
					class="quick-search" value="${searched}"
					name="quick-search-taxonomy-${esc_attr(name)}"
					id="quick-search-taxonomy-${esc_attr(name)}"
				/>
				<span class="spinner"></span>
				<input type="submit" name="submit" id="submit-quick-search-taxonomy-${esc_attr(name)}" class="button button-small quick-search-submit hide-if-js" value="Search"  />			</p>

			<ul id="${esc_attr(`${name}-search-checklist`)}"
				data-wp-lists="${esc_attr(`list:${name}`)}"
				class="categorychecklist form-no-clear"
			>
						</ul>
		</div><!-- /.tabs-panel -->

		<p class="button-controls" data-items-type="${esc_attr(`taxonomy-${name}`)}">
			<span class="list-controls hide-if-no-js">
				<input type="checkbox"${disabled}					id="${esc_attr(tab_name)}" class="select-all"
				/>
				<label for="${esc_attr(tab_name)}">Select All</label>
			</span>

			<span class="add-to-menu">
				<input type="submit"${disabled}					class="button submit-add-to-menu right" value="Add to Menu"
					name="add-taxonomy-menu-item" id="${esc_attr(`submit-taxonomy-${name}`)}"
				/>
				<span class="spinner"></span>
			</span>
		</p>

	</div><!-- /.taxonomydiv -->
	`;
}

type Posted = Record<string, PhpValue>;
const field = (v: PhpValue | undefined): string | number => (v === undefined || v === null || typeof v === 'object' ? '' : typeof v === 'boolean' ? (v ? '1' : '') : v);

// @ports wp-admin/includes/nav-menu.php wp_save_nav_menu_items 7.2
export async function wp_save_nav_menu_items(wp: WP, menu_id: number, menu_data: Posted): Promise<number[]> {
	const saved: number[] = [];
	if (menu_id !== 0 && !(await is_nav_menu(wp, menu_id))) return saved;
	for (const [possible_db_id, raw] of Object.entries(menu_data)) {
		const d = (raw && typeof raw === 'object' ? raw : {}) as Posted;
		const empty = (v: PhpValue | undefined) => v === undefined || v === '' || v === '0' || v === 0 || v === null || v === false;
		// Checkbox not checked, and the item not a new custom link (custom links don't have an object ID).
		if (empty(d['menu-item-object-id']) && (d['menu-item-type'] === undefined || (d['menu-item-url'] !== undefined && ['https://', 'http://', ''].includes(String(d['menu-item-url'])))
			|| !(d['menu-item-type'] === 'custom' && d['menu-item-db-id'] === undefined) || !empty(d['menu-item-db-id']))) continue;
		const actual_db_id = empty(d['menu-item-db-id']) || Number(possible_db_id) < 0 || Number(possible_db_id) !== Number(d['menu-item-db-id']) ? 0 : Number(d['menu-item-db-id']);
		const args: MenuItemData = {};
		for (const k of ['menu-item-db-id', 'menu-item-object-id', 'menu-item-object', 'menu-item-parent-id', 'menu-item-position', 'menu-item-type', 'menu-item-title', 'menu-item-url',
			'menu-item-description', 'menu-item-attr-title', 'menu-item-target', 'menu-item-classes', 'menu-item-xfn'] as const) args[k] = field(d[k]);
		const id = await wp_update_nav_menu_item(wp, menu_id, actual_db_id, args);
		if (!is_wp_error(id)) saved.push(id);
	}
	return saved;
}

// @ports wp-admin/includes/nav-menu.php wp_get_nav_menu_to_edit 7.2
export async function wp_get_nav_menu_to_edit(wp: WP, menu_id: number): Promise<string | null> {
	const menu = await wp_get_nav_menu_object(wp, menu_id);
	if (!menu) return null;
	const items = (await wp_get_nav_menu_items(wp, menu.term_id, { post_status: 'any' })) || [];
	let result = `<div id="menu-instructions" class="post-body-plain${items.length ? ' menu-instructions-inactive">' : '">'}<p>Add menu items from the column on the left.</p></div>`;
	if (!items.length) return `${result} <ul class="menu" id="menu-to-edit"> </ul>`;
	if (items.some(i => i.post_status === 'draft')) result += wp_get_admin_notice('Click Save Menu to make pending menu items public.', { type: 'info', additional_classes: ['notice-alt', 'inline'] });
	if (items.some(i => i._invalid)) result += wp_get_admin_notice('There are some invalid menu items. Please check or delete them.', { type: 'error', additional_classes: ['notice-alt', 'inline'] });
	result += '<ul class="menu" id="menu-to-edit"> ';
	result += await walk_nav_menu_tree(new Walker_Nav_Menu_Edit(wp), items, 0);
	return `${result} </ul> `;
}


// @ports wp-admin/includes/nav-menu.php wp_nav_menu_manage_columns 7.2
export const wp_nav_menu_manage_columns = (): [string, string][] => [
	['_title', 'Show advanced menu properties'], ['cb', '<input type="checkbox" />'], ['link-target', 'Link Target'], ['title-attribute', 'Title Attribute'],
	['css-classes', 'CSS Classes'], ['xfn', 'Link Relationship (XFN)'], ['description', 'Description'],
];

// @ports wp-admin/includes/nav-menu.php wp_nav_menu_update_menu_items 7.2 (the messages, as wp_get_admin_notice prints them)
export async function wp_nav_menu_update_menu_items(wp: WP, selected_id: number, selected_title: string, post: Posted): Promise<string[]> {
	const unsorted = (await wp_get_nav_menu_items(wp, selected_id, { post_status: 'draft,publish' })) || [];
	const messages: string[] = [];
	const menu_items = new Map<number, MenuItem>(unsorted.map(i => [i.db_id, i]));
	const fields = ['menu-item-db-id', 'menu-item-object-id', 'menu-item-object', 'menu-item-parent-id', 'menu-item-position', 'menu-item-type', 'menu-item-title',
		'menu-item-url', 'menu-item-description', 'menu-item-attr-title', 'menu-item-target', 'menu-item-classes', 'menu-item-xfn'] as const;
	const db_ids = post['menu-item-db-id'];
	if (db_ids && typeof db_ids === 'object') {
		for (const [key, k] of Object.entries(db_ids as Posted)) {
			// Menu item title can't be blank.
			const titles = post['menu-item-title'] as Posted | undefined;
			if (!titles || titles[key] === undefined || titles[key] === '') continue;
			const args: MenuItemData = {};
			for (const f of fields) args[f] = field((post[f] as Posted | undefined)?.[key]);
			const id = await wp_update_nav_menu_item(wp, selected_id, Number(k) !== Number(key) ? 0 : Number(key), args);
			if (is_wp_error(id)) messages.push(wp_get_admin_notice(id.message, { id: 'message', additional_classes: ['error'] }));
			else menu_items.delete(id);
		}
	}
	// Remove menu items from the menu that weren't in $_POST.
	for (const id of menu_items.keys()) if (await is_nav_menu_item(wp, id)) await wp_delete_post(wp, id);
	// Store 'auto-add' pages.
	const auto_add = !!post['auto-add-pages'];
	const option = { ...((await get_option(wp, 'nav_menu_options', {})) as Record<string, PhpValue> || {}) };
	let list = Object.values((option.auto_add ?? {}) as Record<string, number>).map(Number);
	if (auto_add) { if (!list.includes(selected_id)) list.push(selected_id); } else list = list.filter(id => id !== selected_id);
	// Remove non-existent/deleted menus.
	const menus = (await wp_get_nav_menus(wp)).map(m => m.term_id);
	option.auto_add = list.filter(id => menus.includes(id));
	await update_option(wp, 'nav_menu_options', option);
	await do_action(wp, 'wp_update_nav_menu', selected_id, []);
	messages.push(wp_get_admin_notice(`<strong>${selected_title}</strong> has been updated.`, { id: 'message', dismissible: true, additional_classes: ['updated'] }));
	return messages;
}

// @ports wp-admin/includes/nav-menu.php _wp_expand_nav_menu_post_data 7.2 (nav-menu.js posts the menu as one JSON field)
export function _wp_expand_nav_menu_post_data(post: Posted): Posted {
	if (typeof post['nav-menu-data'] !== 'string') return post;
	let data: { name: string; value: string }[] | null = null;
	try { data = JSON.parse(post['nav-menu-data']); } catch { /* not JSON: left as it is */ }
	if (!data || !Array.isArray(data)) return post;
	for (const { name, value } of data) {
		const m = /^([^[]*)(\[(.+)\])?/.exec(name)!;
		const bits = [m[1], ...(m[3] !== undefined ? m[3].split('][') : [])];
		let node = post;
		bits.forEach((bit, i) => {
			if (i === bits.length - 1) node[bit] = value;
			else node = (node[bit] && typeof node[bit] === 'object' ? node[bit] : (node[bit] = {})) as Posted;
		});
	}
	return post;
}

// @ports wp-admin/includes/nav-menu.php _wp_ajax_menu_quick_search 7.2 (markup or JSON lines)
export async function _wp_ajax_menu_quick_search(wp: WP, request: Record<string, string>): Promise<string> {
	const type = request.type ?? '', object_type = request.object_type ?? '', query = request.q ?? '';
	const format = request['response-format'] === 'markup' ? 'markup' : 'json';
	const walker = new Walker_Nav_Menu_Checklist(wp);
	const types = nav_menu_post_types(wp).map(t => t.name);
	const taxonomies = nav_menu_taxonomies(wp).map(t => t.name);
	let out = '';
	const emit = async (source: MenuItemSource, json: Record<string, unknown>) => {
		out += format === 'markup' ? await walk_nav_menu_tree(walker, [await wp_setup_nav_menu_item(wp, source)], 0) : `${JSON.stringify(json)}\n`;
	};
	if (type === 'get-post-item') {
		if (request.ID === undefined) return '';
		const id = Number(request.ID) || 0;
		if (types.includes(object_type)) {
			const post = await get_post(wp, id);
			if (post) await emit(post, { ID: id, post_title: post.post_title, post_type: post.post_type });
		} else if (taxonomies.includes(object_type)) {
			const term = (await box_terms(wp, object_type, { orderby: 'name', number: 1000 })).find(t => t.term_id === id);
			if (term) await emit(term, { ID: id, post_title: term.name, post_type: object_type });
		}
		return out;
	}
	const m = /quick-search-(posttype|taxonomy)-([a-zA-Z0-9_-]*\b)/.exec(type);
	if (!m) return out;
	if (m[1] === 'posttype' && types.includes(m[2])) {
		// WP_Query: 10 published posts whose title has the words. Pages keep their default query's orderby, menu_order
		// title, in WP_Query's default order (DESC); the others go by relevance (parse_search_order), then newest first.
		const words = query.trim().split(/\s+/).filter(Boolean);
		// Several words: the whole sentence in the title first, then the titles with every word (the search's own condition:
		// the later WHENs of the CASE never match). A sentence with a negative word is not ordered as a sentence.
		const sentence = m[2] !== 'page' && words.length > 1 && !/(?:\s|^)-/.test(query);
		const order = m[2] === 'page' ? 'menu_order DESC, post_title COLLATE NOCASE DESC' : `${sentence ? '(CASE WHEN post_title LIKE ? THEN 1 ELSE 2 END), ' : ''}post_date DESC, ID DESC`;
		const posts = (await wp.db.prepare(`SELECT * FROM wp_posts WHERE post_type = ? AND post_status = 'publish'${words.map(() => ' AND post_title LIKE ?').join('')} ORDER BY ${order} LIMIT 10`)
			.bind(m[2], ...words.map(w => `%${w}%`), ...(sentence ? [`%${query}%`] : [])).all<Post>()).results;
		for (const post of posts) await emit(post, { ID: post.ID, post_title: post.post_title, post_type: m[2] });
	} else if (m[1] === 'taxonomy') {
		for (const term of await box_terms(wp, m[2], { orderby: 'name', number: 10, name_like: query })) await emit(term, { ID: term.term_id, post_title: term.name, post_type: m[2] });
	}
	return out;
}


// @ports wp-admin/includes/ajax-actions.php wp_ajax_menu_get_metabox 7.2 (the box's markup, for the box shown again)
export async function menu_get_metabox(wp: WP, item_type: string, item_object: string): Promise<{ 'replace-id': string; markup: string } | null> {
	if (item_type === 'post_type') {
		const type = nav_menu_post_types(wp).find(t => t.name === item_object);
		return type ? { 'replace-id': `posttype-${type.name}`, markup: await wp_nav_menu_item_post_type_meta_box(wp, type) } : null;
	}
	if (item_type === 'taxonomy') {
		const tax = nav_menu_taxonomies(wp).find(t => t.name === item_object);
		return tax ? { 'replace-id': `taxonomy-${tax.name}`, markup: await wp_nav_menu_item_taxonomy_meta_box(wp, tax) } : null;
	}
	return null;
}

// @ports wp-admin/includes/ajax-actions.php wp_ajax_add_menu_item 7.2 (the new items, drafts in no menu yet, as the editor
// shows them)
export async function add_menu_item(wp: WP, posted: Posted): Promise<string> {
	const data: Posted = {};
	for (const [key, raw] of Object.entries(posted)) {
		const d = { ...((raw && typeof raw === 'object' ? raw : {}) as Posted) };
		const type = String(d['menu-item-type'] ?? '');
		// For performance, the checklist omits the description: restore it for non-custom items.
		if (type && type !== 'custom' && d['menu-item-object-id'] && d['menu-item-object-id'] !== '0') {
			let source: MenuItemSource | null = null;
			if (type === 'post_type') source = await get_post(wp, Number(d['menu-item-object-id']));
			else if (type === 'taxonomy') source = (await box_terms(wp, String(d['menu-item-object']), { orderby: 'name', number: 100000 })).find(t => t.term_id === Number(d['menu-item-object-id'])) ?? null;
			// A post type archive: the post type object, which wp_setup_nav_menu_item leaves as it is (its description).
			else if (type === 'post_type_archive') {
				const post_type = theme_post_types(wp).find(t => t.name === String(d['menu-item-object']));
				d['menu-item-description'] = post_type ? String((post_type as { description?: string }).description ?? '') : '';
				data[key] = d;
				continue;
			}
			d['menu-item-description'] = source ? (await wp_setup_nav_menu_item(wp, { ...source })).description : '';
		}
		data[key] = d;
	}
	const items: MenuItem[] = [];
	for (const id of await wp_save_nav_menu_items(wp, 0, data)) {
		const post = await get_post(wp, id);
		if (!post) continue;
		const item = await wp_setup_nav_menu_item(wp, { ...post });
		item.title = item.title || 'Menu Item';
		item.label = item.title; // Don't show "(pending)" in ajax-added items.
		items.push(item);
	}
	return items.length ? walk_nav_menu_tree(new Walker_Nav_Menu_Edit(wp), items, 0) : '';
}
