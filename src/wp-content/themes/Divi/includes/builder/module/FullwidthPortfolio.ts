// ← wp-content/themes/Divi/includes/builder/module/FullwidthPortfolio.php: ET_Builder_Module_Fullwidth_Portfolio, the Fullwidth
// Portfolio module: the site's projects (Divi's `project` post type) in a carousel or a grid. Ported with its default settings
// and its main attributes: the query, each project (its thumbnail at 510x382, the overlay, its title and date, linked) or the
// "No Results" template; a module limited to some project categories (include_categories).
import type { WP } from '../../../../../../wp-settings';
import { esc_attr } from '../../../../../../html';
import { empty_wp_query, new_wp_query, wp_post_json, wp_query_json, type Post, type QV, type WP_Query } from '../../../../../../wp-includes/class-wp-query';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { get_the_date } from '../../../../../../wp-includes/general-template';
import { get_permalink } from '../../../../../../wp-includes/link-template';
import { wp_get_attachment_image_src } from '../../../../../../wp-includes/media';
import { apply_filters } from '../../../../../../wp-includes/plugin';
import { get_post } from '../../../../../../wp-includes/post';
import { get_the_title } from '../../../../../../wp-includes/post-template';
import { get_post_thumbnail_id, get_the_post_thumbnail_url } from '../../../../../../wp-includes/post-thumbnail-template';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { get_post_class_filtered, post_class } from '../../../post-class';
import { no_results_php } from '../../navigation';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, builder_state, generate_css_filters, generate_styles, get_parallax_image_background, module_classname,
	module_id, video_background, type Element,
	generate_image_css_filters,
} from '../class-et-builder-element';
import { et_pb_process_header_level } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, render_element, type FilterArgs, type MultiView } from './helpers/MultiViewOptions';
import { render_overlay } from './helpers/Overlay';
import { get_property_values } from './helpers/ResponsiveOptions';
import * as sticky_options from './helpers/StickyOptions';
import { render_image } from './Gallery';
import { filter_include_categories, get_no_results_template, is_processing_computed_prop } from './Blog';

// What get_portfolio_item() appends to each project, for the Visual Builder.
type FullwidthPortfolioPost = { post: Post; post_permalink: string; post_thumbnail: string | false; post_thumbnail_orientation: string | false; post_date_readable: string; post_class_name: string[] };

// @ports wp-content/themes/Divi/includes/builder/module/FullwidthPortfolio.php ET_Builder_Module_Fullwidth_Portfolio::get_portfolio_item 4.27.6
// Get portfolio objects for portfolio module: the query, and what the Visual Builder shows of each project; without projects,
// there, the "No Results" template.
async function get_portfolio_item(wp: WP, args: Record<string, unknown> = {}): Promise<{ query: WP_Query; items: FullwidthPortfolioPost[] } | { posts: string }> {
	const a = { posts_number: '', include_categories: '', ...args } as Record<string, string>; // wp_parse_args()
	const query_args: QV = { post_type: 'project', post_status: ['publish', 'private'], perm: 'readable' };
	// is_numeric( $posts_number ) && $posts_number > 0
	if (/^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(a.posts_number) && Number(a.posts_number) > 0) query_args.posts_per_page = a.posts_number;
	else query_args.nopaging = true;
	const include_categories = await filter_include_categories(wp, String(a.include_categories), 'project_category');
	if (include_categories.length) query_args.tax_query = [{ taxonomy: 'project_category', field: 'id', terms: include_categories, operator: 'IN', hierarchical: true }];
	// Get portfolio query
	const query = await new_wp_query(wp, query_args);
	// Format portfolio output, add supplementary data
	const width = Math.trunc(Number(await apply_filters(wp, 'et_pb_portfolio_image_width', 510)));
	const height = Math.trunc(Number(await apply_filters(wp, 'et_pb_portfolio_image_height', 382)));
	const items: FullwidthPortfolioPost[] = [];
	if (query.post_count > 0) {
		const stash_post = wp.globals.post;
		try {
			for (const post of query.posts) {
				wp.globals.post = post; // $query->the_post(), ET_Post_Stack::replace()
				// Get thumbnail
				const attachment = await get_post(wp, await get_post_thumbnail_id(wp, post.ID));
				const thumbnail = attachment ? await wp_get_attachment_image_src(wp, attachment, [width, height]) : false;
				const orientation = thumbnail ? (thumbnail[2] > thumbnail[1] ? 'portrait' : 'landscape') : false;
				// Append value to query post
				items.push({
					post, post_permalink: get_permalink(wp, post), post_thumbnail: thumbnail ? thumbnail[0] : false, post_thumbnail_orientation: orientation,
					post_date_readable: get_the_date(wp, '', post), post_class_name: await get_post_class_filtered(wp, post, 'et_pb_portfolio_item et_pb_grid_item '),
				});
			}
		} finally {
			wp.globals.post = stash_post; // ET_Post_Stack::reset()
		}
	} else if (is_processing_computed_prop(wp)) {
		// This is for the VB
		return { posts: `<div class="et_pb_row et_pb_no_results">${await get_no_results_template()}</div>` };
	}
	return { query, items };
}

// get_portfolio_item() as the Visual Builder's computed field: the query as json_encode() prints the WP_Query, or the "No
// Results" array.
export async function get_portfolio_item_computed(wp: WP, args: Record<string, unknown>) {
	const result = await get_portfolio_item(wp, args);
	if (!('query' in result)) return result;
	return wp_query_json(wp, result.query, { posts: result.items.map(({ post, ...added }) => ({ ...wp_post_json(post), ...added })), global_query: false });
}

// @ports wp-content/themes/Divi/includes/builder/module/FullwidthPortfolio.php ET_Builder_Module_Fullwidth_Portfolio::multi_view_filter_value 4.27.6
function filter_value(raw_value: string, args: FilterArgs, mv: MultiView): string {
	if (raw_value && raw_value !== '0' && args.name === 'title') return _esc_attr(mv.el, 'title', 'none', raw_value);
	return raw_value;
}

// @ports wp-content/themes/Divi/includes/builder/module/FullwidthPortfolio.php ET_Builder_Module_Fullwidth_Portfolio::render 4.27.6
// (default settings and the main attributes: see the top of this file)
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
	// Overlay.
	const hover_icon = el.props.hover_icon;
	const hover_icon_values = get_property_values(el.props, 'hover_icon');
	const hover_icon_tablet = hover_icon_values.tablet ?? '';
	const hover_icon_phone = hover_icon_values.phone ?? '';
	const hover_icon_sticky = sticky_options.get_value('hover_icon', el.props);
	const overlay = await render_overlay(wp, { icon: hover_icon, icon_tablet: hover_icon_tablet, icon_phone: hover_icon_phone, icon_sticky: hover_icon_sticky });
	// Overlay Icon Styles.
	await generate_styles(wp, el, { hover: false, utility_arg: 'icon_font_family', render_slug, base_attr_name: 'hover_icon', important: true, selector: `${zoom_and_hover_selector} .et_overlay:before`, processor: 'process_extended_icon' });
	const result = await get_portfolio_item(wp, { posts_number, include_categories });
	const projects = 'query' in result ? result.query : empty_wp_query();
	const portfolio_order = builder_state(wp).module_order.get(render_slug) ?? 0;
	let items_count = 0;
	const header_level = el.props.title_level;
	let posts = '';
	if (projects.post_count > 0) {
		const stash_post = wp.globals.post;
		try {
			for (const post of projects.posts) {
				wp.globals.post = post; // $projects->the_post(), ET_Post_Stack::replace()
				const item_class = `et_pb_fullwidth_portfolio_item_${portfolio_order}_${items_count}`;
				items_count++;
				posts += `\t\t\t\t<div id="post-${post.ID}" ${await post_class(wp, `et_pb_portfolio_item et_pb_grid_item ${item_class}`)}>\n\t\t\t\t`;
				const width = Math.trunc(Number(await apply_filters(wp, 'et_pb_portfolio_image_width', 510)));
				const height = Math.trunc(Number(await apply_filters(wp, 'et_pb_portfolio_image_height', 382)));
				// list( $thumb_src, $thumb_width, $thumb_height ) = wp_get_attachment_image_src(): nulls without a thumbnail.
				const thumbnail_id = await get_post_thumbnail_id(wp, post.ID);
				const attachment = thumbnail_id ? await get_post(wp, thumbnail_id) : null;
				const thumb = attachment ? await wp_get_attachment_image_src(wp, attachment, [width, height]) : false;
				const [thumb_src, thumb_width, thumb_height] = thumb ? thumb : [null, null, null];
				const orientation = thumb_height !== null && thumb_width !== null && thumb_height > thumb_width ? 'portrait' : 'landscape';
				if (thumb_src !== '') {
					const image_attrs: Record<string, string> = { alt: get_the_title(post, wp) };
					const full_src = await get_the_post_thumbnail_url(wp, post.ID);
					if (full_src) {
						image_attrs.srcset = `${full_src} 479w, ${thumb_src} 480w`;
						image_attrs.sizes = '(max-width:479px) 479px, 100vw';
					}
					// et_pb_media_options()->get_image_attachment_class( $this->props, '', get_post_thumbnail_id() )
					const image_attachment_class = thumbnail_id > 0 ? `wp-image-${thumbnail_id}` : '';
					if (image_attachment_class !== '') image_attrs.class = esc_attr(image_attachment_class);
					posts += `\t\t\t\t\t\t<div class="et_pb_portfolio_image ${esc_attr(orientation)}">\n\t\t\t\t\t\t\t`
						+ (thumb_src ? await render_image(wp, thumb_src, image_attrs) : '')
						+ `\t\t\t\t\t\t\t<div class="meta">\n\t\t\t\t\t\t\t<a href="${esc_url(get_permalink(wp, post))}">\n\t\t\t\t\t\t\t`
						+ overlay
						+ await render_element(wp, multi_view, { tag: et_pb_process_header_level(header_level, 'h3'), content: get_the_title(post, wp), attrs: { class: 'et_pb_module_header' }, visibility: { show_title: 'on' } })
						+ await render_element(wp, multi_view, { tag: 'p', content: get_the_date(wp, '', post), attrs: { class: 'post-meta' }, visibility: { show_date: 'on' } })
						+ '\t\t\t\t\t\t\t\t</a>\n\t\t\t\t\t\t\t</div>\n\t\t\t\t\t\t</div>\n\t\t\t\t';
				}
				posts += '\t\t\t\t</div>\n\t\t\t\t';
			}
		} finally {
			wp.globals.post = stash_post; // ET_Post_Stack::reset()
		}
	}
	if (!posts) posts = `<div class="et_pb_row et_pb_no_results">${await no_results_php()}</div>`;
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// Images: Add CSS Filters and Mix Blend Mode rules (none with default settings).
	add_classname(el, generate_image_css_filters(wp, el, render_slug));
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
		title: null, fullwidth: ON_OFF, posts_number: null, include_categories: null, show_title: ON_OFF, show_date: ON_OFF, portfolio_header_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
		title_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'], auto: ON_OFF, auto_speed: null,
	},
	defaults: {
		title: '', fullwidth: 'on', include_categories: '', posts_number: '', show_title: 'on', show_date: 'on', zoom_icon_color: '', hover_overlay_color: '', hover_icon: '',
		portfolio_header_level: 'h2', title_level: 'h3', text_orientation: 'center', background_layout: 'light', auto: 'off', auto_speed: '7000', module_id: '',
	},
}), THEME);
