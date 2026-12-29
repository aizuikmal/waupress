// ← wp-content/themes/Divi/includes/builder/module/Portfolio.php and FilterablePortfolio.php: the Portfolio and Filterable
// Portfolio modules: the site's projects (Divi's `project` post type) in a list or a grid. Ported with their default settings
// and their main attributes: the query, each project (its thumbnail, the overlay, its title and project categories, linked),
// the Portfolio's pagination links and the Filterable Portfolio's category filters, or Divi's "No Results" template; a module
// limited to some project categories (include_categories). The Portfolio's own pages (?et_portfolio) and WP-PageNavi are not
// ported yet.
import { wp_doing_ajax, type WP } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { empty_wp_query, new_wp_query, wp_post_json, wp_query_json, type Post, type QV, type WP_Query } from '../../../../../../wp-includes/class-wp-query';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { add_query_arg } from '../../../../../../wp-includes/functions';
import { get_pagenum_link, get_permalink } from '../../../../../../wp-includes/link-template';
import { apply_filters } from '../../../../../../wp-includes/plugin';
import { get_the_title } from '../../../../../../wp-includes/post-template';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { get_term, get_term_link, get_the_term_list, get_the_terms, type Term } from '../../../../../../wp-includes/taxonomy';
import { THEME } from '../../../theme';
import { get_thumbnail, php_empty, print_thumbnail } from '../../../epanel/custom_functions';
import { get_post_class_filtered, post_class } from '../../../post-class';
import { no_results_php } from '../../navigation';
import {
	_render, add_classname, background_mask, background_pattern, builder_state, generate_image_css_filters, generate_styles, get_parallax_image_background,
	get_text_orientation_classname, module_classname, module_id, php_intval, remove_classname, video_background, type Element,
} from '../class-et-builder-element';
import { et_fb_conditional_tag, et_pb_process_header_level } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, get_value, has_value, render_attrs, render_element } from './helpers/MultiViewOptions';
import { render_overlay } from './helpers/Overlay';
import { get_property_values } from './helpers/ResponsiveOptions';
import * as sticky_options from './helpers/StickyOptions';
import { render_image } from './Gallery';
import { filter_include_categories, get_no_results_template, is_processing_computed_prop } from './Blog';

// PHP's urldecode(): "+" is a space; a malformed escape stays as it is.
const urldecode = (s: string) => s.replace(/\+/g, ' ').replace(/(%[0-9a-f]{2})+/gi, m => { try { return decodeURIComponent(m); } catch { return m; } });

// The data get_portfolio_item() appends to each project of its query ($query->posts[ $post_index ]->…).
type PortfolioPost = {
	post: Post; post_permalink: string; featured_image: string | null; post_thumbnail: string; post_categories: { id: number; label: string; permalink: string }[];
	post_class_name: string[];
};

// @ports wp-content/themes/Divi/includes/builder/module/Portfolio.php ET_Builder_Module_Portfolio::get_portfolio_item 4.27.6 (not a
// module page (?et_portfolio); no WP-PageNavi)
// Get portfolio objects for portfolio module: the query and what each project shows; for the Visual Builder's computed field
// (conditional tags and the current page given), its page (__page), and without projects the "No Results" template.
async function get_portfolio_item(wp: WP, args: Record<string, unknown> = {}, conditional_tags: Record<string, unknown> = {}, current_page: Record<string, unknown> = {}):
	Promise<{ query: WP_Query; items: PortfolioPost[]; posts_next: { label: string; url: string | null } | null; posts_prev: { label: string; url: string | null } | null } | { posts: string }> {
	const a: Record<string, unknown> = { posts_number: 10, include_categories: '', fullwidth: 'on', ...args }; // wp_parse_args()
	// ($wp_query: an empty query when there is no main one, as on a REST request or in admin-ajax.php)
	const main_query = wp.globals.wp_query ?? empty_wp_query();
	// Native conditional tag only works on page load. Data update needs $conditional_tags data
	const is_front_page = et_fb_conditional_tag(wp, 'is_front_page', conditional_tags);
	// Prepare query arguments
	const query_args: QV = { posts_per_page: php_intval(a.posts_number), post_type: 'project', post_status: ['publish', 'private'], perm: 'readable' };
	// Conditionally get paged data (get_query_var(): '' when the main query has none)
	let et_paged: unknown = wp_doing_ajax(wp) && 'paged' in current_page ? php_intval(current_page.paged) : (is_front_page ? main_query.query_vars.page : main_query.query_vars.paged) ?? '';
	if (wp.url.searchParams.has('et_portfolio')) throw new Error("BINA's Portfolio module pages (?et_portfolio) are not ported yet.");
	// (if ( $is_front_page ) $paged = $et_paged: the global $paged, which nothing reads here)
	// support pagination in VB
	if ('__page' in a) et_paged = a.__page;
	if (!main_query.is_search) query_args.paged = et_paged;
	// Passed categories parameter
	const include_categories = await filter_include_categories(wp, String(a.include_categories), 'project_category');
	if (include_categories.length) query_args.tax_query = [{ taxonomy: 'project_category', field: 'id', terms: include_categories, operator: 'IN', hierarchical: true }];
	// Get portfolio query
	const query = await new_wp_query(wp, query_args);
	// Format portfolio output, and add supplementary data
	const width = Math.trunc(Number(await apply_filters(wp, 'et_pb_portfolio_image_width', a.fullwidth === 'on' ? 1080 : 400)));
	const height = Math.trunc(Number(await apply_filters(wp, 'et_pb_portfolio_image_height', a.fullwidth === 'on' ? 9999 : 284)));
	const items: PortfolioPost[] = [];
	let posts_next: { label: string; url: string | null } | null = null;
	let posts_prev: { label: string; url: string | null } | null = null;
	// Loop portfolio item data and add supplementary data
	if (query.posts.length) {
		const stash_post = wp.globals.post;
		try {
			for (const post of query.posts) {
				wp.globals.post = post; // $query->the_post(), ET_Post_Stack::replace()
				const categories: PortfolioPost['post_categories'] = [];
				for (const category of (await get_the_terms(wp, [post.ID], 'project_category')).get(post.ID) ?? []) {
					categories.push({ id: category.term_id, label: category.name, permalink: await get_term_link(wp, category) });
				}
				// Get thumbnail
				const thumbnail = await get_thumbnail(wp, 'Blogimage');
				// Append value to query post
				items.push({
					post, post_permalink: get_permalink(wp, post), featured_image: thumbnail.fullpath ?? null,
					post_thumbnail: await print_thumbnail(wp, thumbnail.thumb, '', width, height, true), post_categories: categories,
					post_class_name: await get_post_class_filtered(wp, post, ''),
				});
			}
		} finally {
			wp.globals.post = stash_post; // ET_Post_Stack::reset()
		}
		posts_next = { label: esc_html('&laquo; Older Entries'), url: get_next_link(wp, et_paged, query.max_num_pages) };
		posts_prev = { label: esc_html('Next Entries &raquo;'), url: get_previous_link(wp, et_paged) };
	} else if (is_processing_computed_prop(wp)) {
		// This is for the VB
		return { posts: await get_no_results_template() };
	}
	return { query, items, posts_next, posts_prev };
}

// get_portfolio_item() as the Visual Builder's computed field: the query as json_encode() prints the WP_Query, its projects with
// what get_portfolio_item() added, and its links (no WP-PageNavi); or the "No Results" array.
export async function get_portfolio_item_computed(wp: WP, args: Record<string, unknown>, conditional_tags: Record<string, unknown>, current_page: Record<string, unknown>) {
	const result = await get_portfolio_item(wp, args, conditional_tags, current_page);
	if (!('query' in result)) return result;
	const posts = result.items.map(({ post, ...added }) => ({ ...wp_post_json(post), ...added }));
	return wp_query_json(wp, result.query, { posts, global_query: false }, { posts_next: result.posts_next, posts_prev: result.posts_prev, wp_pagenavi: false });
}

// @ports wp-content/themes/Divi/includes/builder/module/Portfolio.php ET_Builder_Module_Portfolio::get_next_link 4.27.6
function get_next_link(wp: WP, paged: unknown, max: number): string | null {
	if (php_empty(paged)) paged = 1;
	const next_page = php_intval(paged) + 1;
	return next_page <= max ? get_pagenum_link(wp, next_page) : null;
}

// @ports wp-content/themes/Divi/includes/builder/module/Portfolio.php ET_Builder_Module_Portfolio::get_previous_link 4.27.6
function get_previous_link(wp: WP, paged: unknown): string | null {
	const previous_page = php_intval(paged) - 1;
	return previous_page >= 1 ? get_pagenum_link(wp, previous_page) : null;
}

// add_query_arg( 'et_portfolio', '', $url ): a key without a value ends without "=".
const add_et_portfolio = (url: string) => add_query_arg({ et_portfolio: '' }, url).replace(/=(&|$)/g, '$1');

// @ports wp-content/themes/Divi/includes/builder/module/Portfolio.php ET_Builder_Module_Portfolio::render 4.27.6 (default settings and
// the main attributes: see the top of this file)
// @ports wp-content/themes/Divi/includes/builder/module/type/PostBased.php ET_Builder_Module_Type_PostBased::get_no_results_template 4.27.6
// (its heading: h1)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	const { fullwidth, posts_number, include_categories } = el.props;
	const header_level = el.props.title_level;
	const processed_header_level = et_pb_process_header_level(header_level, 'h2');
	// Zoom Icon color, Hover Overlay color: no values with default settings.
	await generate_styles(wp, el, { hover: false, base_attr_name: 'zoom_icon_color', selector: '%%order_class%% .et_overlay:before', css_property: 'color', render_slug, type: 'color', important: true });
	await generate_styles(wp, el, { hover: false, base_attr_name: 'hover_overlay_color', selector: '%%order_class%% .et_overlay', css_property: ['background-color', 'border-color'], render_slug, type: 'color' });
	const container_is_closed = false;
	// Get loop data
	const result = await get_portfolio_item(wp, { posts_number, include_categories, fullwidth });
	const portfolio = 'query' in result ? result : { items: [] as PortfolioPost[], posts_next: null, posts_prev: null };
	// setup overlay
	let overlay = '';
	if (fullwidth !== 'on') {
		const hover_icon = el.props.hover_icon;
		const hover_icon_values = get_property_values(el.props, 'hover_icon');
		const hover_icon_tablet = hover_icon_values.tablet ?? '';
		const hover_icon_phone = hover_icon_values.phone ?? '';
		const hover_icon_sticky = sticky_options.get_value('hover_icon', el.props);
		overlay = fullwidth === 'on' ? '' : await render_overlay(wp, { icon: hover_icon, icon_tablet: hover_icon_tablet, icon_phone: hover_icon_phone, icon_sticky: hover_icon_sticky });
		// Overlay Icon Styles.
		await generate_styles(wp, el, { hover: false, utility_arg: 'icon_font_family', render_slug, base_attr_name: 'hover_icon', important: true, selector: '%%order_class%% .et_overlay:before', processor: 'process_extended_icon' });
	}
	const portfolio_order = builder_state(wp).module_order.get(render_slug) ?? 0;
	let items_count = 0;
	let posts = '';
	let pagination: string | undefined;
	if (portfolio.items.length) {
		const stash_post = wp.globals.post;
		try {
			for (const item of portfolio.items) {
				const post = item.post;
				wp.globals.post = post; // $portfolio->the_post(), ET_Post_Stack::replace()
				const post_class_name = [...item.post_class_name, 'et_pb_portfolio_item'];
				const item_class = `et_pb_portfolio_item_${portfolio_order}_${items_count}`;
				post_class_name.push(item_class);
				items_count++;
				if (fullwidth !== 'on') post_class_name.push('et_pb_grid_item');
				const title = get_the_title(post, wp);
				posts += `\t\t\t\t<div id="post-${esc_attr(String(post.ID))}" class="${esc_attr(post_class_name.join(' '))}">\n\n\t\t\t\t\t`;
				if (item.post_thumbnail !== '') {
					posts += `\t\t\t\t\t<a href="${esc_url(item.post_permalink)}" title="${esc_attr(title)}">\n\t\t\t\t\t\t`;
					if (fullwidth === 'on') {
						posts += '\t\t\t\t\t\t\t<span class="et_portfolio_image">\n\t\t\t\t\t\t\t'
							+ await render_image(wp, item.post_thumbnail, { alt: title, width: '1080', height: '9999' })
							+ '\t\t\t\t\t\t\t</span>\n\t\t\t\t\t\t';
					} else {
						const image_attrs: Record<string, string> = { alt: title, width: '400', height: '284' };
						if (item.featured_image) {
							image_attrs.srcset = `${item.featured_image} 479w, ${item.post_thumbnail} 480w`;
							image_attrs.sizes = '(max-width:479px) 479px, 100vw';
						}
						posts += '\t\t\t\t\t\t\t<span class="et_portfolio_image">\n\t\t\t\t\t\t\t\t'
							+ await render_image(wp, item.post_thumbnail, image_attrs)
							+ `\t\t\t\t\t\t\t\t${overlay}\t\t\t\t\t\t\t</span>\n\t\t\t\t\t\t`;
					}
					posts += '\t\t\t\t\t</a>\n\t\t\t\t\t';
				}
				posts += '\n\t\t\t\t\t';
				posts += await render_element(wp, multi_view, {
					tag: processed_header_level, content: `<a href="${esc_url(item.post_permalink)}" title="${esc_attr(title)}">${esc_html(title)}</a>`,
					attrs: { class: 'et_pb_module_header' }, visibility: { show_title: 'on' }, required: { show_title: 'on' },
				});
				if (has_value(multi_view, 'show_categories', 'on') && item.post_categories.length) {
					let categories_links = '';
					let category_index = 0;
					for (const category of item.post_categories) {
						category_index++;
						const separator = category_index < item.post_categories.length ? ', ' : '';
						categories_links += `<a href="${esc_url(category.permalink)}" title="${esc_attr(category.label)}">${esc_html(category.label)}</a>${separator}`;
					}
					posts += await render_element(wp, multi_view, {
						tag: 'p', content: categories_links, attrs: { class: 'post-meta' }, visibility: { show_categories: 'on' }, required: { show_categories: 'on' },
					});
				}
				posts += '\n\t\t\t\t</div>\n\t\t\t\t';
			}
		} finally {
			wp.globals.post = stash_post; // ET_Post_Stack::reset()
		}
		if (has_value(multi_view, 'show_pagination', 'on') && !wp.globals.wp_query?.is_search) {
			// (no WP-PageNavi)
			let next_posts_link_html = '';
			let prev_posts_link_html = '';
			if (portfolio.posts_next?.url) {
				next_posts_link_html = `<div class="alignleft">
								<a href="${add_et_portfolio(esc_url(portfolio.posts_next.url))}">${esc_html(portfolio.posts_next.label)}</a>
							</div>`;
			}
			if (portfolio.posts_prev?.url) {
				prev_posts_link_html = `<div class="alignright">
								<a href="${add_et_portfolio(esc_url(portfolio.posts_prev.url))}">${esc_html(portfolio.posts_prev.label)}</a>
							</div>`;
			}
			pagination = `<div class="pagination clearfix"${await render_attrs(wp, multi_view, { visibility: { show_pagination: 'on' }, required: { show_pagination: 'on' } })}>
							${next_posts_link_html}
							${prev_posts_link_html}
						</div>`;
		}
	}
	if (!posts) posts = await no_results_php();
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// Images: Add CSS Filters and Mix Blend Mode rules (none with default settings).
	add_classname(el, generate_image_css_filters(wp, el, render_slug));
	// Module classnames
	add_classname(el, [get_text_orientation_classname(el)]);
	add_classname(el, get_background_layout_class(el.props));
	if (fullwidth !== 'on') {
		add_classname(el, ['et_pb_portfolio_grid', 'clearfix']);
		remove_classname(el, render_slug);
	}
	const data_background_layout = get_background_layout_attrs(el.props);
	return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}>
				<div class="et_pb_ajax_pagination_container">
					${parallax_image_background}
					${video}
					${background_pattern(el)}
					${background_mask(el)}
					${fullwidth === 'on' ? '' : '<div class="et_pb_portfolio_grid_items">'}
						${posts}
					${fullwidth === 'on' ? '' : '</div>'}
					${pagination ?? ''}
				</div>
			${!container_is_closed ? '</div>' : ''}`;
}

const ON_OFF = ['on', 'off'];

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_portfolio', (wp, atts, content) => _render(wp, 'et_pb_portfolio', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { fullwidth: ON_OFF, posts_number: null, include_categories: null, show_title: ON_OFF, show_categories: ON_OFF, show_pagination: ON_OFF, title_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] },
	defaults: {
		fullwidth: 'on', posts_number: '10', include_categories: '', show_title: 'on', show_categories: 'on', show_pagination: 'on', zoom_icon_color: '', hover_overlay_color: '',
		hover_icon: '', title_level: 'h2', text_orientation: '', background_layout: 'light', module_id: '',
	},
	before_render: (_wp, el) => {
		if (!/^\d+$/.test(el.props.posts_number) || el.props.posts_number === '0') throw new Error(`BINA's [et_pb_portfolio] posts_number="${el.props.posts_number}" is not ported yet.`);
	},
}), THEME);

// @ports wp-content/themes/Divi/includes/builder/module/type/PostBased.php ET_Builder_Module_Type_PostBased::filter_invalid_term_ids 4.27.6
export async function filter_invalid_term_ids(wp: WP, term_ids: string[], taxonomy: string): Promise<number[]> {
	const valid_term_ids: number[] = [];
	for (const raw of term_ids) {
		const term_id = Math.trunc(Number.parseInt(raw, 10)) || 0; // intval()
		if (term_id && await get_term(wp, term_id, taxonomy)) valid_term_ids.push(term_id); // term_exists()
	}
	return valid_term_ids;
}

// What the Filterable Portfolio's get_portfolio_item() appends to each project.
type FilterablePost = {
	post: Post; post_permalink: string; post_thumbnail: string; post_categories: { id: number; slug: string; label: string; permalink: string }[]; post_class_name: string[];
};

// @ports wp-content/themes/Divi/includes/builder/module/FilterablePortfolio.php ET_Builder_Module_Filterable_Portfolio::get_portfolio_item 4.27.6
// Every project, with what the Visual Builder shows of each (and get_portfolio_terms() reads); without projects, there, the "No
// Results" template.
async function get_filterable_portfolio_item(wp: WP, args: Record<string, unknown> = {}): Promise<{ query: WP_Query; items: FilterablePost[] } | { posts: string }> {
	const a: Record<string, unknown> = { show_pagination: 'on', include_categories: '', fullwidth: 'on', nopaging: true, ...args }; // wp_parse_args()
	// (filter_invalid_term_ids( explode( ',', … ) ): the valid term ids)
	const include_categories = await filter_invalid_term_ids(wp, String(a.include_categories).split(','), 'project_category');
	const query_args: QV = { post_type: 'project', post_status: ['publish', 'private'], perm: 'readable', posts_per_page: -1 };
	if (include_categories.length) query_args.tax_query = [{ taxonomy: 'project_category', field: 'id', terms: include_categories, operator: 'IN', hierarchical: true }];
	// Get portfolio query
	const query = await new_wp_query(wp, query_args);
	// Format portfolio output, and add supplementary data
	const width = Math.trunc(Number(await apply_filters(wp, 'et_pb_portfolio_image_width', a.fullwidth === 'on' ? 1080 : 400)));
	const height = Math.trunc(Number(await apply_filters(wp, 'et_pb_portfolio_image_height', a.fullwidth === 'on' ? 9999 : 284)));
	const items: FilterablePost[] = [];
	// Loop portfolio item and add supplementary data
	if (query.posts.length) {
		const stash_post = wp.globals.post;
		try {
			for (const post of query.posts) {
				wp.globals.post = post; // $query->the_post(), ET_Post_Stack::replace()
				const categories: FilterablePost['post_categories'] = [];
				const category_classes = ['et_pb_portfolio_item'];
				if (a.fullwidth !== 'on') category_classes.push('et_pb_grid_item');
				for (const category of (await get_the_terms(wp, [post.ID], 'project_category')).get(post.ID) ?? []) {
					// Update category classes which will be used for post_class
					category_classes.push(`project_category_${urldecode(category.slug)}`);
					// Push category data
					categories.push({ id: category.term_id, slug: category.slug, label: category.name, permalink: await get_term_link(wp, category) });
				}
				// Get thumbnail
				const thumbnail = await get_thumbnail(wp, 'Blogimage');
				// Append value to query post
				items.push({
					post, post_permalink: get_permalink(wp, post), post_thumbnail: await print_thumbnail(wp, thumbnail.thumb, '', width, height, true), post_categories: categories,
					post_class_name: [...await get_post_class_filtered(wp, post, ''), ...category_classes],
				});
			}
		} finally {
			wp.globals.post = stash_post; // ET_Post_Stack::reset()
		}
	} else if (is_processing_computed_prop(wp)) {
		// This is for the VB
		return { posts: await get_no_results_template() };
	}
	return { query, items };
}

// The Filterable Portfolio's get_portfolio_item() as the Visual Builder's computed field (the WP_Query as json_encode() prints it).
export async function filterable_get_portfolio_item_computed(wp: WP, args: Record<string, unknown>) {
	const result = await get_filterable_portfolio_item(wp, args);
	if (!('query' in result)) return result;
	return wp_query_json(wp, result.query, { posts: result.items.map(({ post, ...added }) => ({ ...wp_post_json(post), ...added })), global_query: false });
}

// @ports wp-content/themes/Divi/includes/builder/module/FilterablePortfolio.php ET_Builder_Module_Filterable_Portfolio::get_portfolio_terms 4.27.6
// The categories of the projects, by slug (the Visual Builder's computed field): an array while there are none.
export async function get_portfolio_terms(wp: WP, args: Record<string, unknown> = {}): Promise<Record<string, FilterablePost['post_categories'][number]> | []> {
	const portfolio = await get_filterable_portfolio_item(wp, args);
	const terms: Record<string, FilterablePost['post_categories'][number]> = {};
	if ('query' in portfolio) for (const item of portfolio.items) for (const category of item.post_categories) terms[category.slug] = category;
	return Object.keys(terms).length ? terms : [];
}

// @ports wp-includes/class-wp-term-query.php WP_Term_Query::get_terms 7.2 (get_terms( 'project_category', array( 'include' =>
// explode( ',', $include_categories ), 'orderby' => 'name', 'order' => 'ASC' ) ): the ids given (none when they parse to 0),
// hide_empty: an empty term of the hierarchical taxonomy stays when a descendant has projects)
async function get_project_category_terms(wp: WP, include_categories: string): Promise<Term[]> {
	const { results } = await wp.db.prepare(`SELECT t.term_id, t.name, t.slug, tt.term_taxonomy_id, tt.taxonomy, tt.parent, tt.count FROM wp_terms t
		JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = 'project_category' ORDER BY t.name ASC`).all<Term>();
	const has_posts = (term: Term): boolean => term.count > 0 || results.some(child => child.parent === term.term_id && has_posts(child));
	// wp_parse_id_list(): absint() of each, duplicates out; [0] is no inclusion
	const include = [...new Set(include_categories.split(',').map(v => Math.abs(Math.trunc(Number.parseInt(v, 10)) || 0)))].filter(Boolean);
	return results.filter(term => (!include.length || include.includes(term.term_id)) && has_posts(term));
}

// @ports wp-content/themes/Divi/includes/builder/module/FilterablePortfolio.php ET_Builder_Module_Filterable_Portfolio::render 4.27.6
// (default settings and the main attributes: see the top of this file; not RTL)
async function render_filterable(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	const { fullwidth, posts_number, include_categories } = el.props;
	const header_level = el.props.title_level;
	await generate_styles(wp, el, { hover: false, base_attr_name: 'zoom_icon_color', selector: '%%order_class%% .et_overlay:before', css_property: 'color', render_slug, important: true, type: 'color' });
	await generate_styles(wp, el, { hover: false, base_attr_name: 'hover_overlay_color', selector: '%%order_class%% .et_overlay', css_property: ['background-color', 'border-color'], render_slug, type: 'color' });
	const result = await get_filterable_portfolio_item(wp, { include_categories, fullwidth });
	const projects = 'query' in result ? result.query : empty_wp_query();
	const portfolio_order = builder_state(wp).module_order.get(render_slug) ?? 0;
	let items_count = 0;
	const hover_icon = el.props.hover_icon;
	const hover_icon_sticky = sticky_options.get_value('hover_icon', el.props);
	const overlay_output = fullwidth === 'on' ? '' : await render_overlay(wp, { icon: hover_icon, icon_sticky: hover_icon_sticky });
	if (fullwidth !== 'on') {
		// Overlay Icon Styles.
		await generate_styles(wp, el, { hover: false, utility_arg: 'icon_font_family', render_slug, base_attr_name: 'hover_icon', important: true, selector: '%%order_class%% .et_overlay:before', processor: 'process_extended_icon' });
	}
	let posts = '';
	if (projects.post_count > 0) {
		const stash_post = wp.globals.post;
		try {
			for (const post of projects.posts) {
				wp.globals.post = post; // $projects->the_post(), ET_Post_Stack::replace()
				const categories = (await get_the_terms(wp, [post.ID], 'project_category')).get(post.ID) ?? [];
				const category_classes = categories.map(category => `project_category_${urldecode(category.slug)}`).join(' ');
				const item_class = `et_pb_filterable_portfolio_item_${portfolio_order}_${items_count}`;
				items_count++;
				const main_post_class = `et_pb_portfolio_item${fullwidth !== 'on' ? ' et_pb_grid_item' : ''} ${category_classes} ${item_class}`;
				posts += `\t\t\t\t<div id="post-${post.ID}" ${await post_class(wp, main_post_class)}>\n\t\t\t\t`;
				const width = Math.trunc(Number(await apply_filters(wp, 'et_pb_portfolio_image_width', fullwidth === 'on' ? 1080 : 400)));
				const height = Math.trunc(Number(await apply_filters(wp, 'et_pb_portfolio_image_height', fullwidth === 'on' ? 9999 : 284)));
				const titletext = get_the_title(post, wp);
				const permalink = get_permalink(wp, post);
				const post_meta = await get_the_term_list(wp, post.ID, 'project_category', '', ', ');
				const thumbnail = await get_thumbnail(wp, 'Blogimage');
				const thumb = thumbnail.thumb;
				if (thumb !== '') {
					posts += `\t\t\t\t\t\t<a href="${esc_url(permalink)}">\n\t\t\t\t\t\t\t<span class="et_portfolio_image">\n\t\t\t\t\t\t\t\t`
						+ await print_thumbnail(wp, thumb, titletext, width, height)
						+ `\t\t\t\t\t\t\t\t${fullwidth !== 'on' ? overlay_output : ''}\t\t\t\t\t\t\t</span>\n\t\t\t\t\t\t</a>\n\t\t\t\t\t`;
				}
				posts += await render_element(wp, multi_view, {
					tag: et_pb_process_header_level(header_level, 'h2'), content: `<a href="${esc_url(permalink)}">${titletext}</a>`,
					attrs: { class: 'et_pb_module_header' }, visibility: { show_title: 'on' }, required: { show_title: 'on' },
				});
				posts += await render_element(wp, multi_view, {
					tag: 'p', content: post_meta, attrs: { class: 'post-meta' }, visibility: { show_categories: 'on' }, required: { show_categories: 'on' },
				});
				posts += '\t\t\t\t</div>\n\t\t\t\t';
			}
		} finally {
			wp.globals.post = stash_post; // ET_Post_Stack::reset()
		}
	}
	let category_filters: string;
	if (!posts) {
		posts = await no_results_php();
		category_filters = '';
	} else {
		category_filters = '<ul class="clearfix">';
		category_filters += `<li class="et_pb_portfolio_filter et_pb_portfolio_filter_all"><a href="#" class="active" data-category-slug="all">${esc_html('All')}</a></li>`;
		for (const term of await get_project_category_terms(wp, include_categories)) {
			category_filters += `<li class="et_pb_portfolio_filter"><a href="#" data-category-slug="${esc_attr(urldecode(term.slug))}">${esc_html(term.name)}</a></li>`;
		}
		category_filters += '</ul>';
	}
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// Images: Add CSS Filters and Mix Blend Mode rules (none with default settings).
	add_classname(el, generate_image_css_filters(wp, el, render_slug));
	// Module classnames
	add_classname(el, ['et_pb_portfolio', get_text_orientation_classname(el)]);
	add_classname(el, get_background_layout_class(el.props));
	if (fullwidth === 'on') add_classname(el, 'et_pb_filterable_portfolio_fullwidth');
	else add_classname(el, ['et_pb_filterable_portfolio_grid', 'clearfix']);
	const data_background_layout = get_background_layout_attrs(el.props);
	const pagination_classes_multi_view_attr = await render_attrs(wp, multi_view, { classes: { clearfix: { show_pagination: 'on' }, no_pagination: { show_pagination: 'off' } } });
	const pagination_multi_view = await render_element(wp, multi_view, { tag: 'div', attrs: { class: 'et_pb_portofolio_pagination' }, visibility: { show_pagination: 'on' }, required: { show_pagination: 'on' } });
	return `<div${module_id(el)} class="${module_classname(el)}" data-posts-number="${Math.trunc(Number.parseInt(posts_number, 10)) || 0}"${''}${data_background_layout}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				<div class="et_pb_portfolio_filters clearfix">${category_filters}</div>

				<div class="et_pb_portfolio_items_wrapper ${get_value(multi_view, 'show_pagination') === 'on' ? 'clearfix' : 'no_pagination'}"${pagination_classes_multi_view_attr}>
					<div class="et_pb_portfolio_items">${posts}</div>
				</div>
				${pagination_multi_view}
			</div>`;
}

add_shortcode('et_pb_filterable_portfolio', (wp, atts, content) => _render(wp, 'et_pb_filterable_portfolio', atts, content ?? '', render_filterable, {
	is_structure_element: false,
	allowed: { fullwidth: ON_OFF, posts_number: null, include_categories: null, show_title: ON_OFF, show_categories: ON_OFF, show_pagination: ON_OFF, title_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] },
	defaults: {
		fullwidth: 'on', posts_number: '10', include_categories: '', show_title: 'on', show_categories: 'on', show_pagination: 'on', zoom_icon_color: '', hover_overlay_color: '',
		hover_icon: '', title_level: 'h2', text_orientation: '', background_layout: 'light', module_id: '',
	},
	before_render: (_wp, el) => {
		if (!/^\d+$/.test(el.props.posts_number)) throw new Error(`BINA's [et_pb_filterable_portfolio] posts_number="${el.props.posts_number}" is not ported yet.`);
	},
}), THEME);
