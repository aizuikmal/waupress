// ← wp-content/themes/Divi/includes/builder/module/Gallery.php: ET_Builder_Module_Gallery, the Gallery module: media library
// images (gallery_ids) in a grid with Divi's thumbnails (wp_get_attachment_image_src at 400x284, or 400x516 portrait), their
// titles and captions, the hover overlay and the pagination. Ported with its default settings and its main attributes for the
// grid and the slider (gallery_ids, fullwidth, auto, auto_speed, posts_number, orientation, show_title_and_caption,
// show_pagination, title_level, gallery_orderby, the overlay's colors, the images' filters): one value for every device, but
// the hover icon's.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr } from '../../../../../../html';
import { intval } from '../../../../../../php';
import { wp_post_json, wp_query, type Post } from '../../../../../../wp-includes/class-wp-query';
import { esc_url, wptexturize } from '../../../../../../wp-includes/formatting';
import { wp_get_attachment_image_src } from '../../../../../../wp-includes/media';
import { get_post_meta } from '../../../../../../wp-includes/post';
import { apply_filters } from '../../../../../../wp-includes/plugin';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { et_image_add_srcset_and_sizes, et_is_responsive_images_enabled } from '../../../core/functions';
import {
	_render, add_classname, background_mask, background_pattern, builder_state, generate_styles, get_parallax_image_background, port_setting,
	get_text_orientation_classname, module_classname, module_id, video_background, type Element,
	generate_image_css_filters,
} from '../class-et-builder-element';
import { et_pb_process_header_level } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, has_value, render_element } from './helpers/MultiViewOptions';
import { render_overlay } from './helpers/Overlay';
import { get_property_values } from './helpers/ResponsiveOptions';
import * as sticky_options from './helpers/StickyOptions';

// The images' own CSS filters and blend mode (child_*), which render() passes generate_image_css_filters() for each image, and the
// settings it prints with generate_styles() (the overlay's icon and background colors, the hover icon's font): any value and
// any variant.
port_setting((name, _field, slug) => slug === 'et_pb_gallery' && (/^child_(filter_(hue_rotate|saturate|brightness|contrast|invert|sepia|opacity|blur)|mix_blend_mode)$/.test(name)
	|| /^(zoom_icon_color|hover_overlay_color|hover_icon)$/.test(name)));

type Attachment = Post & { image_alt_text: string; image_src_full: [string, number, number, boolean] | false; image_src_thumb: [string, number, number, boolean] | false };

// @ports wp-includes/functions.php wp_parse_id_list 7.2
const wp_parse_id_list = (list: string) => [...new Set(list.split(/[\s,]+/).filter(Boolean).map(v => Math.abs(Number.parseInt(v, 10) || 0)))];

// @ports wp-content/themes/Divi/includes/builder/module/Gallery.php ET_Builder_Module_Gallery::get_gallery 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/Gallery.php ET_Builder_Module_Gallery::get_attachments 4.27.6
async function get_gallery(wp: WP, args: { gallery_ids: string; gallery_orderby: string; fullwidth: string; orientation: string }): Promise<Attachment[]> {
	const width = Math.trunc(Number(await apply_filters(wp, 'et_pb_gallery_image_width', args.fullwidth === 'on' ? 1080 : 400)));
	const height = Math.trunc(Number(await apply_filters(wp, 'et_pb_gallery_image_height', args.fullwidth === 'on' ? 9999 : args.orientation === 'landscape' ? 284 : 516)));
	// get_posts(): a non-empty include sets post__in and the number of posts, else its default number (numberposts: 5) is
	// queried: no images given shows the first images uploaded, as orderby post__in without post__in falls back to the post
	// date (in `order`, ASC). No filters (suppress_filters).
	const has_include = args.gallery_ids !== '' && args.gallery_ids !== '0'; // ! empty( $parsed_args['include'] )
	const include = has_include ? wp_parse_id_list(args.gallery_ids) : [];
	// (WP_Query: posts_per_page 0 is 1; an empty post__in is left out)
	const { posts } = await wp_query(wp, {
		post_type: 'attachment', post_statuses: ['inherit'], post_mime_type: 'image', post__in: include.length ? include : undefined,
		orderby: args.gallery_orderby === 'rand' ? 'rand' : 'post__in', order: 'ASC',
		posts_per_page: has_include ? include.length || 1 : 5,
	});
	const attachments: Attachment[] = [];
	for (const val of posts) {
		attachments.push({
			...val, image_alt_text: String(await get_post_meta(wp, val.ID, '_wp_attachment_image_alt')), image_src_full: await wp_get_attachment_image_src(wp, val, 'full'),
			image_src_thumb: await wp_get_attachment_image_src(wp, val, [width, height]),
		});
	}
	return attachments;
}

// get_gallery() as the Visual Builder's computed field: its settings through wp_parse_args(), the attachments as json_encode()
// prints them (each WP_Post with its alt text and image sources).
export async function get_gallery_computed(wp: WP, args: Record<string, unknown>) {
	const a = { gallery_ids: '', gallery_orderby: '', gallery_captions: '', fullwidth: 'off', orientation: 'landscape', ...args } as Record<string, string>;
	return (await get_gallery(wp, { gallery_ids: a.gallery_ids, gallery_orderby: a.gallery_orderby, fullwidth: a.fullwidth, orientation: a.orientation }))
		.map(({ image_alt_text, image_src_full, image_src_thumb, ...post }) => ({ ...wp_post_json(post as Post), image_alt_text, image_src_full, image_src_thumb }));
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::render_image 4.27.6 (attributes
// given)
export async function render_image(wp: WP, img_src: string, image_attrs_raw: Record<string, string>): Promise<string> {
	if (!img_src) return '';
	const is_disable_responsive = !(await et_is_responsive_images_enabled(wp));
	const image_attrs: Record<string, string> = {};
	for (const [name, raw] of Object.entries(image_attrs_raw)) {
		// Skip src attributes key; srcset & sizes when the setting is off; empty values.
		if (name === 'src' || (is_disable_responsive && ['srcset', 'sizes'].includes(name)) || !raw.length) continue;
		// et_core_esc_attr(): the attributes given here (alt, srcset, sizes, class) are esc_attr()'d.
		image_attrs[name] = `${esc_attr(name)}="${esc_attr(raw.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, ''))}"`;
	}
	const html = `<img src="${esc_url(img_src)}" ${Object.values(image_attrs).join(' ')} />`;
	return !is_disable_responsive && !('srcset' in image_attrs) && !('sizes' in image_attrs) ? et_image_add_srcset_and_sizes(wp, html) : html;
}

// @ports wp-content/themes/Divi/includes/builder/module/Gallery.php ET_Builder_Module_Gallery::get_pagination_alignment 4.27.6
const get_pagination_alignment = (el: Element) => { const a = el.props.pagination_text_align ?? ''; return a === 'force_left' ? 'left' : a === 'justified' ? 'justify' : a; };

// @ports wp-content/themes/Divi/includes/builder/module/Gallery.php ET_Builder_Module_Gallery::render 4.27.6 (default settings and
// the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	const { gallery_ids, fullwidth, gallery_orderby } = el.props;
	let posts_number = el.props.posts_number;
	const pagination_text_align = get_pagination_alignment(el);
	const header_level = el.props.title_level;
	const hover_icon = el.props.hover_icon;
	const hover_icon_values = get_property_values(el.props, 'hover_icon');
	const hover_icon_tablet = hover_icon_values.tablet ?? '';
	const hover_icon_phone = hover_icon_values.phone ?? '';
	const hover_icon_sticky = sticky_options.get_value('hover_icon', el.props);
	// validate $orientation, it should be either 'landscape' or 'portrait', default to 'landscape'.
	const orientation = el.props.orientation === 'portrait' ? 'portrait' : 'landscape';
	// Zoom Icon Color, Hover Overlay Color: no values with default settings.
	await generate_styles(wp, el, { hover: false, base_attr_name: 'zoom_icon_color', selector: '%%order_class%% .et_overlay:before', css_property: 'color', render_slug, important: true, type: 'color' });
	await generate_styles(wp, el, { hover: false, base_attr_name: 'hover_overlay_color', selector: '%%order_class%% .et_overlay', css_property: ['background-color', 'border-color'], render_slug, type: 'color' });
	// Get gallery item data
	const attachments = await get_gallery(wp, { gallery_ids, gallery_orderby, fullwidth, orientation });
	if (!attachments.length) return '';
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	const per_page = intval(posts_number);
	posts_number = String(per_page === 0 ? 4 : per_page);
	// Module classnames
	add_classname(el, [get_text_orientation_classname(el)]);
	// Background layout class names.
	const background_layout_class_names = get_background_layout_class(el.props);
	add_classname(el, background_layout_class_names);
	if (fullwidth === 'on') add_classname(el, ['et_pb_slider', 'et_pb_gallery_fullwidth']);
	else add_classname(el, 'et_pb_gallery_grid');
	if (el.props.auto === 'on' && fullwidth === 'on') add_classname(el, ['et_slider_auto', `et_slider_speed_${el.props.auto_speed}`, 'clearfix']);
	// Background layout data attributes.
	const data_background_layout = get_background_layout_attrs(el.props);
	let output = `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}>${parallax_image_background}${video}${background_pattern(el)}${background_mask(el)}
				<div class="et_pb_gallery_items et_post_gallery clearfix" data-per_page="${posts_number}">`;
	// Images: Add CSS Filters and Mix Blend Mode rules (if set).
	const generate_css_filters_item = generate_image_css_filters(wp, el, render_slug);
	// Overlay output.
	const overlay_output = fullwidth === 'on' ? '' : await render_overlay(wp, { icon: hover_icon, icon_tablet: hover_icon_tablet, icon_phone: hover_icon_phone, icon_sticky: hover_icon_sticky });
	if (fullwidth !== 'on') {
		// Overlay Icon Styles.
		await generate_styles(wp, el, { hover: false, utility_arg: 'icon_font_family', render_slug, base_attr_name: 'hover_icon', important: true, selector: '%%order_class%% .et_overlay:before', processor: 'process_extended_icon' });
	}
	let images_count = 0;
	for (const attachment of attachments) {
		const full = attachment.image_src_full ? attachment.image_src_full[0] : '', thumb = attachment.image_src_thumb ? attachment.image_src_thumb[0] : '';
		const image_attrs: Record<string, string> = { alt: attachment.image_alt_text };
		if (fullwidth !== 'on') {
			image_attrs.srcset = `${full} 479w, ${thumb} 480w`;
			image_attrs.sizes = '(max-width:479px) 479px, 100vw';
		}
		// get_image_attachment_class( $this->props, '', $attachment->ID )
		if (attachment.ID > 0) image_attrs.class = esc_attr(`wp-image-${attachment.ID}`);
		const image_output = `<a href="${esc_url(full)}" title="${esc_attr(attachment.post_title)}">
					${await render_image(wp, thumb, image_attrs)}
					${overlay_output}
				</a>`;
		const gallery_order = builder_state(wp).module_order.get(render_slug) ?? 0;
		const item_class = ` et_pb_gallery_item_${gallery_order}_${images_count}`;
		output += `<div class="et_pb_gallery_item${fullwidth !== 'on' ? ' et_pb_grid_item' : ''}${esc_attr(` ${background_layout_class_names.join(' ')}`)}${generate_css_filters_item}${item_class}">`;
		images_count++;
		output += `<div class="et_pb_gallery_image ${esc_attr(orientation)}">
					${image_output}
				</div>`;
		if (fullwidth !== 'on' && has_value(multi_view, 'show_title_and_caption', 'on')) {
			if (attachment.post_title.trim()) {
				output += await render_element(wp, multi_view, {
					tag: et_pb_process_header_level(header_level, 'h3'), content: wptexturize(attachment.post_title), attrs: { class: 'et_pb_gallery_title' },
					visibility: { show_title_and_caption: 'on' },
				});
			}
			if (attachment.post_excerpt.trim()) {
				output += await render_element(wp, multi_view, { tag: 'p', content: wptexturize(attachment.post_excerpt), attrs: { class: 'et_pb_gallery_caption' }, visibility: { show_title_and_caption: 'on' } });
			}
		}
		output += '</div>';
	}
	output += '</div>';
	if (fullwidth !== 'on' && has_value(multi_view, 'show_pagination', 'on')) {
		const pagination_classes = ['et_pb_gallery_pagination'];
		if (pagination_text_align === 'justify') pagination_classes.push('et_pb_gallery_pagination_justify');
		output += await render_element(wp, multi_view, { tag: 'div', attrs: { class: pagination_classes.join(' ') }, visibility: { show_pagination: 'on' } });
	}
	output += '</div>';
	return output;
}

const ON_OFF = ['on', 'off'];

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_gallery', (wp, atts, content) => _render(wp, 'et_pb_gallery', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: {
		gallery_ids: null, gallery_orderby: ['off', '', 'rand'], fullwidth: ON_OFF, auto: ON_OFF, auto_speed: null, posts_number: null, orientation: ['landscape', 'portrait'], show_title_and_caption: ON_OFF,
		show_pagination: ON_OFF, title_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'], background_layout: ['light', 'dark'],
	},
	defaults: {
		gallery_ids: '', gallery_orderby: 'off', gallery_captions: '', fullwidth: 'off', auto: 'off', auto_speed: '7000', posts_number: '4', orientation: 'landscape', show_title_and_caption: 'on',
		show_pagination: 'on', zoom_icon_color: '', hover_overlay_color: '', hover_icon: '', title_level: 'h3', pagination_text_align: '', text_orientation: '',
		background_layout: 'light', module_id: '',
	},
}), THEME);
