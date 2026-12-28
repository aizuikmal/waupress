// ← wp-content/themes/Divi/includes/builder/module/FullwidthPortfolio.php: ET_Builder_Module_Fullwidth_Portfolio, the Fullwidth
// Portfolio module: the site's projects (Divi's `project` post type) in a carousel or a grid. Ported with its default settings
// and its main attributes for a site without projects (the fixture has none): the query, then the "No Results" template.
// Listing projects (their thumbnails, overlay, title and date) and project categories are not ported yet.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr } from '../../../../../../html';
import { new_wp_query, type QV } from '../../../../../../wp-includes/class-wp-query';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { no_results_php } from '../../navigation';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, generate_css_filters, generate_styles, get_parallax_image_background, module_classname,
	module_id, video_background, port_setting, type Element,
} from '../class-et-builder-element';
import { et_pb_process_header_level } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, render_element, type FilterArgs, type MultiView } from './helpers/MultiViewOptions';
import { render_overlay } from './helpers/Overlay';
import { get_property_values } from './helpers/ResponsiveOptions';
import * as sticky_options from './helpers/StickyOptions';

// The overlay's hover icon render() prints (any value, any variant: generate_styles() and its icon processor; the overlay goes with each project).
port_setting((name, _field, slug) => slug === 'et_pb_fullwidth_portfolio' && name === 'hover_icon');

// @ports wp-content/themes/Divi/includes/builder/module/FullwidthPortfolio.php ET_Builder_Module_Fullwidth_Portfolio::get_portfolio_item 4.27.6
// (the query: no project categories given; its projects' data is not ported yet)
async function get_portfolio_item(wp: WP, args: { posts_number: string; include_categories: string }) {
	if (args.include_categories !== '') throw new Error("BINA's Fullwidth Portfolio module with project categories (project_category) is not ported yet.");
	const query_args: QV = { post_type: 'project', post_status: ['publish', 'private'], perm: 'readable' };
	// is_numeric( $posts_number ) && $posts_number > 0
	if (/^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(args.posts_number) && Number(args.posts_number) > 0) query_args.posts_per_page = args.posts_number;
	else query_args.nopaging = true;
	const query = await new_wp_query(wp, query_args);
	if (query.post_count > 0) throw new Error("BINA's Fullwidth Portfolio module listing projects (their thumbnails, overlay, title and date) is not ported yet.");
	return query;
}

// @ports wp-content/themes/Divi/includes/builder/module/FullwidthPortfolio.php ET_Builder_Module_Fullwidth_Portfolio::multi_view_filter_value 4.27.6
function filter_value(raw_value: string, args: FilterArgs, mv: MultiView): string {
	if (raw_value && raw_value !== '0' && args.name === 'title') return _esc_attr(mv.el, 'title', 'none', raw_value);
	return raw_value;
}

// @ports wp-content/themes/Divi/includes/builder/module/FullwidthPortfolio.php ET_Builder_Module_Fullwidth_Portfolio::render 4.27.6
// (default settings and the main attributes, no projects: see the top of this file)
// @ports wp-content/themes/Divi/includes/builder/module/type/PostBased.php ET_Builder_Module_Type_PostBased::get_no_results_template 4.27.6
// (its heading: h1)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el, filter_value);
	const title = await render_element(wp, multi_view, { tag: et_pb_process_header_level(el.props.portfolio_header_level, 'h2'), content: '{{title}}', attrs: { class: 'et_pb_portfolio_title' } });
	const { fullwidth, include_categories, posts_number } = el.props;
	const zoom_and_hover_selector = '.et_pb_fullwidth_portfolio%%order_class%% .et_pb_portfolio_image';
	// Zoom Icon color, Hover Overlay color: no values with default settings.
	await generate_styles(wp, el, { hover: false, base_attr_name: 'zoom_icon_color', selector: `${zoom_and_hover_selector} .et_overlay:before`, css_property: 'color', render_slug, type: 'color', important: true });
	await generate_styles(wp, el, { hover: false, base_attr_name: 'hover_overlay_color', selector: `${zoom_and_hover_selector} .et_overlay`, css_property: ['background-color', 'border-color'], render_slug, type: 'color' });
	// Overlay (its markup goes with each project).
	const hover_icon = el.props.hover_icon;
	const hover_icon_values = get_property_values(el.props, 'hover_icon');
	const hover_icon_tablet = hover_icon_values.tablet ?? '';
	const hover_icon_phone = hover_icon_values.phone ?? '';
	const hover_icon_sticky = sticky_options.get_value('hover_icon', el.props);
	await render_overlay(wp, { icon: hover_icon, icon_tablet: hover_icon_tablet, icon_phone: hover_icon_phone, icon_sticky: hover_icon_sticky });
	// Overlay Icon Styles.
	await generate_styles(wp, el, { hover: false, utility_arg: 'icon_font_family', render_slug, base_attr_name: 'hover_icon', important: true, selector: `${zoom_and_hover_selector} .et_overlay:before`, processor: 'process_extended_icon' });
	await get_portfolio_item(wp, { posts_number, include_categories });
	// No projects: the "No Results" template.
	const posts = `<div class="et_pb_row et_pb_no_results">${await no_results_php()}</div>`;
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// Images: Add CSS Filters and Mix Blend Mode rules (none with default settings).
	add_classname(el, generate_css_filters(wp, el, render_slug));
	const data_background_layout = get_background_layout_attrs(el.props);
	add_classname(el, get_background_layout_class(el.props));
	// Module classnames
	if (fullwidth === 'on') add_classname(el, 'et_pb_fullwidth_portfolio_carousel');
	else add_classname(el, ['et_pb_fullwidth_portfolio_grid', 'clearfix']);
	const { auto, auto_speed } = el.props;
	const auto_rotate = auto !== '' && ['on', 'off'].includes(auto) ? esc_attr(auto) : 'off';
	const auto_rotate_speed = auto_speed !== '' && /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(auto_speed) ? esc_attr(auto_speed) : '7000'; // is_numeric()
	return `<div${module_id(el)} class="${module_classname(el)}" data-auto-rotate="${auto_rotate}" data-auto-rotate-speed="${auto_rotate_speed}"${data_background_layout}>
				${parallax_image_background}
				${video}
				${title}
				${background_pattern(el)}
				${background_mask(el)}
				<div class="et_pb_portfolio_items clearfix" data-portfolio-columns="">
					${posts}
				</div>
			</div>`;
}

const ON_OFF = ['on', 'off'];

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_fullwidth_portfolio', (wp, atts, content) => _render(wp, 'et_pb_fullwidth_portfolio', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: {
		title: null, fullwidth: ON_OFF, posts_number: null, show_title: ON_OFF, show_date: ON_OFF, portfolio_header_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
		title_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'], background_layout: ['light', 'dark'], auto: ON_OFF, auto_speed: null,
	},
	defaults: {
		title: '', fullwidth: 'on', include_categories: '', posts_number: '', show_title: 'on', show_date: 'on', zoom_icon_color: '', hover_overlay_color: '', hover_icon: '',
		portfolio_header_level: 'h2', title_level: 'h3', text_orientation: 'center', background_layout: 'light', auto: 'off', auto_speed: '7000', module_id: '',
	},
}), THEME);
