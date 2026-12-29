// ← wp-content/themes/Divi/includes/builder/module/PostTitle.php and FullwidthPostTitle.php: ET_Builder_Module_Post_Title and
// ET_Builder_Module_Fullwidth_Post_Title, the title, meta and featured image of the page (or post) they are on. Ported with
// their default settings (the featured image below the title at full width, dark text) and their main attributes (the
// elements shown, the date format, the title level, the image above or below, its size and alignment (force_fullwidth
// off), light text, the text background): the categories of a post, the featured image as the background, the builder's
// preview of an unsaved title and the Theme Builder are not ported yet.
import type { WP } from '../../../../../../wp-settings';
import type { Post } from '../../../../../../wp-includes/class-wp-query';
import { get_post, get_post_meta } from '../../../../../../wp-includes/post';
import { get_the_title } from '../../../../../../wp-includes/post-template';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { esc_attr, esc_html } from '../../../../../../html';
import { wp_get_attachment_image_src } from '../../../../../../wp-includes/media';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, generate_styles, get_parallax_image_background, get_text_orientation_classname, module_classname,
	module_id, port_setting, remove_classname, set_style, video_background, type Element,
} from '../class-et-builder-element';
import { et_pb_postinfo_meta, et_pb_process_header_level } from '../functions';
import { et_pb_multi_view_options, get_value, has_value, render_attrs, render_element, set_custom_prop, type FilterArgs } from './helpers/MultiViewOptions';
import { generate_responsive_css, get_property_values } from './helpers/ResponsiveOptions';

// The featured image's sizes and alignment (every device; no hover).
port_setting((name, _field, slug) => ['et_pb_post_title', 'et_pb_fullwidth_post_title'].includes(slug)
	&& ['image_width', 'image_max_width', 'image_height', 'image_max_height', 'image_alignment'].includes(name));

// The post the module shows: the main query's (get_the_ID()); none outside a singular page.
const current_post = (wp: WP): Post | null => (wp.globals.wp_query?.is_singular ? wp.globals.post ?? null : null);

// get_the_title( 0 ): an empty post is the global post, so a missing featured image is titled with the page's title.
const get_the_title_of = async (wp: WP, id: number) => {
	const post = id ? await get_post(wp, id) : wp.globals.post;
	return post ? get_the_title(post as Post, wp) : '';
};

// @ports wp-content/themes/Divi/includes/builder/module/PostTitle.php ET_Builder_Module_Post_Title::multi_view_filter_value 4.27.6
function filter_value(wp: WP, el: Element, post: Post | null) {
	return async (raw_value: string, args: FilterArgs): Promise<string> => {
		if (raw_value && args.name === 'post_metas' && args.context === 'content' && post) {
			// The categories only on a post (is_singular( 'post' )).
			const post_metas = raw_value.split(',').filter(meta => !(meta === 'categories' && post.post_type !== 'post'));
			return et_pb_postinfo_meta(wp, post, post_metas, el.props.date_format, esc_html('0 comments'), esc_html('1 comment'), `% ${esc_html('comments')}`);
		}
		return raw_value;
	};
}

// @ports wp-content/themes/Divi/includes/builder/module/PostTitle.php ET_Builder_Module_Post_Title::render 4.27.6 (default settings and
// the main attributes: see the top of this file)
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthPostTitle.php ET_Builder_Module_Fullwidth_Post_Title::render 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/post-content.php et_builder_get_current_title 4.27.6 (a singular page:
// its title)
function render_for(fullwidth: boolean) {
	return async (wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> => {
		const { featured_placement, text_color, text_background, date_format, featured_image } = el.props;
		// display the shortcode only on singlular pages
		const post = current_post(wp);
		const multi_view = et_pb_multi_view_options(el, fullwidth ? undefined : filter_value(wp, el, post));
		let output = '';
		let featured_image_output = '';
		const parallax_image_background = await get_parallax_image_background(wp, el);
		if (post && has_value(multi_view, 'featured_image', 'on') && (featured_placement === 'above' || featured_placement === 'below')) {
			const post_thumbnail_id = Number(await get_post_meta(wp, post.ID, '_thumbnail_id')) || 0;
			// The fullwidth module: 'large', or the largest size for a post on a full width layout (Divi's own size).
			const featured_image_size = !fullwidth ? 'full' : post.post_type === 'post' && (await get_post_meta(wp, post.ID, '_et_pb_page_layout')) === 'et_full_width_page' ? 'et-pb-post-main-image-fullwidth-large' : 'large';
			const attachment = post_thumbnail_id ? await get_post(wp, post_thumbnail_id) : null;
			const src = attachment ? await wp_get_attachment_image_src(wp, attachment as Post, featured_image_size) : false;
			// No featured image: no src, no alt, and get_the_title( 0 ) is the page's own title.
			const featured_image_attrs: Record<string, string> = {
				src: src ? src[0] : '', alt: post_thumbnail_id ? String(await get_post_meta(wp, post_thumbnail_id, '_wp_attachment_image_alt')) : '', title: await get_the_title_of(wp, post_thumbnail_id),
			};
			// get_image_attachment_class( $this->props, '', $post_thumbnail_id )
			if (post_thumbnail_id > 0) featured_image_attrs.class = esc_attr(`wp-image-${post_thumbnail_id}`);
			const featured_image_content = await render_element(wp, multi_view, { tag: 'img', attrs: featured_image_attrs });
			featured_image_output = await render_element(wp, multi_view, {
				tag: 'div',
				content: fullwidth ? `<div class="et_pb_title_featured_image"><span class="et_pb_image_wrap">${featured_image_content}</span></div>` : `<span class="et_pb_image_wrap">${featured_image_content}</span>`,
				attrs: { class: 'et_pb_title_featured_container' }, visibility: { featured_image: 'on' }, ...(fullwidth ? { required: { featured_image: 'on' } } : {}),
			});
			// Image height, max height.
			await generate_styles(wp, el, { hover: false, base_attr_name: 'image_height', selector: '%%order_class%% .et_pb_title_featured_container img', css_property: 'height', render_slug, type: 'range' });
			await generate_styles(wp, el, { hover: false, base_attr_name: 'image_max_height', selector: '%%order_class%% .et_pb_title_featured_container img', css_property: 'max-height', render_slug, type: 'range' });
			if (el.props.force_fullwidth === 'off') {
				// (the fullwidth module sizes its .et_pb_title_featured_image)
				const image_selector = fullwidth ? '%%order_class%% .et_pb_title_featured_image' : '%%order_class%% .et_pb_title_featured_container';
				// Image width.
				await generate_styles(wp, el, { hover: false, base_attr_name: 'image_width', selector: image_selector, css_property: 'width', render_slug, type: 'range' });
				// Image max width.
				await generate_styles(wp, el, { hover: false, base_attr_name: 'image_max_width', selector: image_selector, css_property: 'max-width', render_slug, type: 'range' });
				// Image alignment style
				const image_alignment_values = get_property_values(el.props, 'image_alignment', 'none');
				generate_responsive_css(wp, image_alignment_values, image_selector, 'text-align', render_slug, '', 'align');
				const image_alignments: Record<string, string> = { left: 'auto auto auto 0', center: 'auto', right: 'auto 0 auto auto' };
				for (const breakpoint of Object.keys(image_alignment_values) as (keyof typeof image_alignment_values)[]) {
					image_alignment_values[breakpoint] = image_alignments[image_alignment_values[breakpoint]] ?? '';
				}
				generate_responsive_css(wp, image_alignment_values, image_selector, 'margin', render_slug, '', 'align');
				set_style(wp, render_slug, { selector: '%%order_class%% .et_pb_image_wrap', declaration: 'width: auto;' });
			}
		}
		if (has_value(multi_view, 'title', 'on')) {
			// Unescaped for backwards compat reasons. et_builder_get_current_title(): outside a Theme Builder layout, the title of
			// get_the_ID() (the global post) on any page, singular or not.
			const post_title = wp.globals.post ? get_the_title(wp.globals.post as Post, wp) : '';
			output += await render_element(wp, multi_view, { tag: et_pb_process_header_level(el.props.title_level, 'h1'), content: post_title, attrs: { class: 'entry-title' }, visibility: { title: 'on' } });
		}
		if (post && has_value(multi_view, 'meta', 'on')) {
			if (fullwidth) {
				const meta_array: string[] = [];
				for (const single_meta of ['author', 'date', 'categories', 'comments']) {
					if (single_meta === 'categories' && post.post_type !== 'post') continue;
					meta_array.push(await render_element(wp, multi_view, {
						content: await et_pb_postinfo_meta(wp, post, [single_meta], date_format, esc_html('0 comments'), esc_html('1 comment'), `% ${esc_html('comments')}`),
						classes: { 'et_pb_title_meta_item--visible': { [single_meta]: 'on', meta: 'on' } }, visibility: { [single_meta]: 'on', meta: 'on' },
						required: { [single_meta]: 'on', meta: 'on' },
					}));
				}
				output += await render_element(wp, multi_view, { tag: 'p', content: meta_array.join(''), attrs: { class: 'et_pb_title_meta_container' }, visibility: { meta: 'on' } });
			} else {
				set_custom_prop(multi_view, 'post_metas', ['author', 'date', 'categories', 'comments'].filter(key => has_value(multi_view, key, 'on')).join(','));
				output += await render_element(wp, multi_view, { tag: 'p', content: '{{post_metas}}', attrs: { class: 'et_pb_title_meta_container' }, visibility: { meta: 'on' } });
			}
		}
		if (text_background === 'on') {
			// Text Background Color.
			await generate_styles(wp, el, { base_attr_name: 'text_bg_color', selector: '%%order_class%% .et_pb_title_container', css_property: 'background-color', render_slug, type: 'color', additional_css: 'padding: 1em 1.5em;' });
		}
		const video = await video_background(wp, el);
		const background_layout = text_color === 'dark' ? 'light' : 'dark';
		// (no hover text color: no data-background-layout attributes)
		const data_background_layout = '', data_background_layout_hover = '';
		// Module classnames
		add_classname(el, fullwidth ? ['et_pb_post_title', get_text_orientation_classname(el), `et_pb_bg_layout_${background_layout}`] : [`et_pb_bg_layout_${background_layout}`, get_text_orientation_classname(el)]);
		if (get_value(multi_view, 'featured_image') === 'on' && featured_placement === 'background') add_classname(el, 'et_pb_featured_bg');
		if (fullwidth) {
			if (featured_placement === 'above') add_classname(el, 'et_pb_image_above');
			if (featured_placement === 'below') add_classname(el, 'et_pb_image_below');
			// Remove automatically added classnames
			remove_classname(el, ['et_pb_fullwidth_post_title']);
		}
		const muti_view_data_attr = await render_attrs(wp, multi_view, { classes: { et_pb_featured_bg: { featured_image: 'on', featured_placement: 'background' } } });
		const above = (!fullwidth || featured_image === 'on') && featured_placement === 'above' ? featured_image_output : '';
		const below = (!fullwidth || featured_image === 'on') && featured_placement === 'below' ? featured_image_output : '';
		return `<div${module_id(el)} class="${module_classname(el)}" ${data_background_layout} ${data_background_layout_hover} ${muti_view_data_attr}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				${above}
				<div class="et_pb_title_container">
					${output}
				</div>
				${below}
			</div>`;
	};
}

const ON_OFF = ['on', 'off'];
const options = (fullwidth: boolean) => ({
	is_structure_element: false,
	allowed: {
		title: ON_OFF, meta: ON_OFF, author: ON_OFF, date: ON_OFF, date_format: null, categories: ON_OFF, comments: ON_OFF, featured_image: ON_OFF,
		featured_placement: ['below', 'above', 'background'], force_fullwidth: ON_OFF, text_color: ['dark', 'light'], text_background: ON_OFF, text_bg_color: null,
		title_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'], text_orientation: ['left', 'center', 'right'],
	},
	defaults: {
		title: 'on', meta: 'on', author: 'on', date: 'on', date_format: 'M j, Y', categories: 'on', comments: 'on', featured_image: 'on', featured_placement: 'below',
		force_fullwidth: 'on', image_width: '100%', image_max_width: 'none', image_height: 'auto', image_max_height: 'none', image_alignment: 'center', text_color: 'dark',
		text_background: 'off', text_bg_color: 'rgba(255,255,255,0.9)', title_level: 'h1', text_orientation: 'left', module_id: '',
	},
});

// ET_Builder_Element::__construct: the shortcodes, with the attributes BINA renders.
add_shortcode('et_pb_post_title', (wp, atts, content) => _render(wp, 'et_pb_post_title', atts, content ?? '', render_for(false), options(false)), THEME);
add_shortcode('et_pb_fullwidth_post_title', (wp, atts, content) => _render(wp, 'et_pb_fullwidth_post_title', atts, content ?? '', render_for(true), options(true)), THEME);
