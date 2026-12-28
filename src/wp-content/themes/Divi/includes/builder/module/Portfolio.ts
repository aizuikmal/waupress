// ← wp-content/themes/Divi/includes/builder/module/Portfolio.php and FilterablePortfolio.php: the Portfolio and Filterable
// Portfolio modules: the site's projects (Divi's `project` post type) in a list or a grid. Ported with their default settings
// and their main attributes for a site without projects (the fixture has none): the query, then Divi's "No Results" template
// (and no category filters). Listing projects (their thumbnails, overlay, categories and pagination) and project categories
// are not ported yet.
import type { WP } from '../../../../../../wp-settings';
import { empty_wp_query, new_wp_query, type QV } from '../../../../../../wp-includes/class-wp-query';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { no_results_php } from '../../navigation';
import {
	_render, add_classname, background_mask, background_pattern, generate_styles, get_parallax_image_background, get_text_orientation_classname, module_classname,
	module_id, remove_classname, video_background, port_setting, type Element,
} from '../class-et-builder-element';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, get_value, render_attrs, render_element } from './helpers/MultiViewOptions';

// The overlay's hover icon render() prints (any value, any variant: generate_styles() and its icon processor; the overlay goes with each project).
port_setting((name, _field, slug) => (slug === 'et_pb_portfolio' || slug === 'et_pb_filterable_portfolio') && name === 'hover_icon');

// @ports wp-content/themes/Divi/includes/builder/module/Portfolio.php ET_Builder_Module_Portfolio::get_portfolio_item 4.27.6 (the
// query: no project categories given, the main query's page; its projects' data is not ported yet)
async function get_portfolio_item(wp: WP, args: { posts_number: string; include_categories: string }) {
	// ($wp_query: an empty query when there is no main one, as on a REST request)
	const main_query = wp.globals.wp_query ?? empty_wp_query();
	if (wp.url.searchParams.has('et_portfolio')) throw new Error("BINA's Portfolio module pages (?et_portfolio) are not ported yet.");
	if (args.include_categories !== '') throw new Error("BINA's Portfolio module with project categories (project_category) is not ported yet.");
	const query_args: QV = { posts_per_page: Math.trunc(Number.parseInt(args.posts_number, 10)) || 0, post_type: 'project', post_status: ['publish', 'private'], perm: 'readable' };
	if (!main_query.is_search) query_args.paged = Number(main_query.is_front_page ? main_query.query_vars.page : main_query.query_vars.paged) || 0;
	const query = await new_wp_query(wp, query_args);
	if (query.posts.length) throw new Error("BINA's Portfolio module listing projects (their thumbnails, overlay, categories and pagination) is not ported yet.");
	return query;
}

// @ports wp-content/themes/Divi/includes/builder/module/Portfolio.php ET_Builder_Module_Portfolio::render 4.27.6 (default settings and
// the main attributes, no projects: see the top of this file)
// @ports wp-content/themes/Divi/includes/builder/module/type/PostBased.php ET_Builder_Module_Type_PostBased::get_no_results_template 4.27.6
// (its heading: h1)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const { fullwidth, posts_number, include_categories } = el.props;
	// Zoom Icon color, Hover Overlay color: no values with default settings.
	await generate_styles(wp, el, { hover: false, base_attr_name: 'zoom_icon_color', selector: '%%order_class%% .et_overlay:before', css_property: 'color', render_slug, type: 'color', important: true });
	await generate_styles(wp, el, { hover: false, base_attr_name: 'hover_overlay_color', selector: '%%order_class%% .et_overlay', css_property: ['background-color', 'border-color'], render_slug, type: 'color' });
	const container_is_closed = false;
	await get_portfolio_item(wp, { posts_number, include_categories });
	if (fullwidth !== 'on') {
		// The overlay's icon styles (its markup goes with each project).
		await generate_styles(wp, el, { hover: false, utility_arg: 'icon_font_family', render_slug, base_attr_name: 'hover_icon', important: true, selector: '%%order_class%% .et_overlay:before', processor: 'process_extended_icon' });
	}
	// No projects: the "No Results" template.
	const posts = await no_results_php();
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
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
					${''}
				</div>
			${!container_is_closed ? '</div>' : ''}`;
}

const ON_OFF = ['on', 'off'];

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_portfolio', (wp, atts, content) => _render(wp, 'et_pb_portfolio', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { fullwidth: ON_OFF, posts_number: null, show_title: ON_OFF, show_categories: ON_OFF, show_pagination: ON_OFF, title_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] },
	defaults: {
		fullwidth: 'on', posts_number: '10', include_categories: '', show_title: 'on', show_categories: 'on', show_pagination: 'on', zoom_icon_color: '', hover_overlay_color: '',
		hover_icon: '', title_level: 'h2', text_orientation: '', background_layout: 'light', module_id: '',
	},
	before_render: (_wp, el) => {
		if (!/^\d+$/.test(el.props.posts_number) || el.props.posts_number === '0') throw new Error(`BINA's [et_pb_portfolio] posts_number="${el.props.posts_number}" is not ported yet.`);
	},
}), THEME);

// @ports wp-content/themes/Divi/includes/builder/module/FilterablePortfolio.php ET_Builder_Module_Filterable_Portfolio::get_portfolio_item 4.27.6
// (every project: no project categories given; their data is not ported yet)
async function get_filterable_portfolio_item(wp: WP, args: { include_categories: string }) {
	if (args.include_categories !== '') throw new Error("BINA's Filterable Portfolio module with project categories (project_category) is not ported yet.");
	const query = await new_wp_query(wp, { post_type: 'project', post_status: ['publish', 'private'], perm: 'readable', posts_per_page: -1 });
	if (query.posts.length) throw new Error("BINA's Filterable Portfolio module listing projects (their thumbnails, overlay, categories and filters) is not ported yet.");
	return query;
}

// @ports wp-content/themes/Divi/includes/builder/module/FilterablePortfolio.php ET_Builder_Module_Filterable_Portfolio::render 4.27.6
// (default settings and the main attributes, no projects: see the top of this file; not RTL)
async function render_filterable(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	const { fullwidth, posts_number, include_categories } = el.props;
	await generate_styles(wp, el, { hover: false, base_attr_name: 'zoom_icon_color', selector: '%%order_class%% .et_overlay:before', css_property: 'color', render_slug, important: true, type: 'color' });
	await generate_styles(wp, el, { hover: false, base_attr_name: 'hover_overlay_color', selector: '%%order_class%% .et_overlay', css_property: ['background-color', 'border-color'], render_slug, type: 'color' });
	await get_filterable_portfolio_item(wp, { include_categories });
	if (fullwidth !== 'on') {
		// Overlay Icon Styles (the overlay's markup goes with each project).
		await generate_styles(wp, el, { hover: false, utility_arg: 'icon_font_family', render_slug, base_attr_name: 'hover_icon', important: true, selector: '%%order_class%% .et_overlay:before', processor: 'process_extended_icon' });
	}
	// No projects: the "No Results" template, no category filters.
	const posts = await no_results_php();
	const category_filters = '';
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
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
	allowed: { fullwidth: ON_OFF, posts_number: null, show_title: ON_OFF, show_categories: ON_OFF, show_pagination: ON_OFF, title_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] },
	defaults: {
		fullwidth: 'on', posts_number: '10', include_categories: '', show_title: 'on', show_categories: 'on', show_pagination: 'on', zoom_icon_color: '', hover_overlay_color: '',
		hover_icon: '', title_level: 'h2', text_orientation: '', background_layout: 'light', module_id: '',
	},
	before_render: (_wp, el) => {
		if (!/^\d+$/.test(el.props.posts_number)) throw new Error(`BINA's [et_pb_filterable_portfolio] posts_number="${el.props.posts_number}" is not ported yet.`);
	},
}), THEME);
