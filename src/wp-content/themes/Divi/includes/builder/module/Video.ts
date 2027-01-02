// ← wp-content/themes/Divi/includes/builder/module/Video.php: ET_Builder_Module_Video, the Video module: a video file (src,
// src_webm: the browser's own <video> player, Divi's markup) or a YouTube / Vimeo URL (the provider's oEmbed iframe,
// et_builder_get_oembed) per view, an overlay image (image_src, a YouTube thumbnail in its high resolution when there is one),
// the play icon, its color and size and the overlay's hover color; and its computed fields for the Visual Builder (the video,
// the overlay image).
import type { WP } from '../../../../../../wp-settings';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { wp_enqueue_script, wp_enqueue_style } from '../../../../../../wp-includes/class-wp-scripts';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, background_mask, background_pattern, generate_styles, get_parallax_image_background, module_classname, module_id, php_intval, video_background, type Element,
} from '../class-et-builder-element';
import { can_post } from '../../../../../../wp-includes/capabilities';
import { get_post } from '../../../../../../wp-includes/post';
import { et_builder_parse_dynamic_content, get_the_ID } from '../feature/dynamic-content';
import { et_builder_get_oembed, et_pb_check_oembed_provider, et_pb_normalize_youtube_url, et_pb_set_video_oembed_thumbnail_resolution, et_pb_validate_youtube_url } from '../functions';
import { et_pb_multi_view_options, get_inherit_value, get_modes, render_element, set_custom_prop, type FilterArgs, type Mode } from './helpers/MultiViewOptions';


// @ports wp-content/themes/Divi/includes/builder/module/Video.php ET_Builder_Module_Video::get_video 4.27.6
// The video: an oEmbed provider's embed for its URL (false: none), or the browser's player for video files.
export async function get_video(wp: WP, args: { src: string; src_webm: string }): Promise<string | false> {
	if (args.src === '' && args.src_webm === '') return '';
	let video_src: string | false = '';
	if (et_pb_check_oembed_provider(wp, esc_url(args.src)) !== false) {
		video_src = await et_builder_get_oembed(wp, esc_url(args.src));
	} else if (et_pb_validate_youtube_url(esc_url(args.src)) !== false) {
		args.src = et_pb_normalize_youtube_url(esc_url(args.src));
		video_src = await et_builder_get_oembed(wp, esc_url(args.src));
	} else {
		video_src = `
				<video controls>
					${args.src !== '' ? `<source type="video/mp4" src="${esc_url(args.src)}" />` : ''}
					${args.src_webm !== '' ? `<source type="video/webm" src="${esc_url(args.src_webm)}" />` : ''}
				</video>`;
		wp_enqueue_style(wp, 'wp-mediaelement');
		wp_enqueue_script(wp, 'wp-mediaelement');
	}
	return video_src;
}

// PHP's stripslashes().
const stripslashes = (s: string) => s.replace(/\\(.?)/gs, (_m, c: string) => (c === '0' ? '\0' : c));

// @ports wp-content/themes/Divi/includes/builder/module/Video.php ET_Builder_Module_Video::get_video_cover_src 4.27.6
// The overlay image (in YouTube's high resolution when there is one), a dynamic one resolved for a user who may edit the post;
// also the Visual Builder's computed field (the post: current_page's, else the main post, self::get_current_post_id()).
export async function get_video_cover_src(wp: WP, args: Record<string, unknown> = {}, _conditional_tags: Record<string, unknown> = {}, current_page: Record<string, unknown> = {}): Promise<string> {
	const post_id = 'id' in current_page ? php_intval(current_page.id) : get_the_ID(wp);
	const a = { image_src: '', ...args } as Record<string, string>; // wp_parse_args()
	if (a.image_src !== undefined) {
		const dynamic_value = et_builder_parse_dynamic_content(stripslashes(a.image_src));
		const post = dynamic_value.is_dynamic() ? await get_post(wp, post_id) : null;
		if (post && await can_post(wp, post, 'edit')) a.image_src = await dynamic_value.resolve(wp, post_id); // current_user_can( 'edit_post', $post_id )
	}
	let image_output = '';
	if (a.image_src !== '') image_output = await et_pb_set_video_oembed_thumbnail_resolution(wp, a.image_src, 'high');
	return image_output;
}

// @ports wp-content/themes/Divi/includes/builder/module/Video.php ET_Builder_Module_Video::multi_view_filter_value 4.27.6
const filter_value = (wp: WP) => async (raw_value: string, args: FilterArgs): Promise<string> => {
	if (raw_value && raw_value !== '0' && args.name === 'image_src') return get_video_cover_src(wp, { image_src: raw_value });
	return raw_value;
};

// @ports wp-content/themes/Divi/includes/builder/module/Video.php ET_Builder_Module_Video::render 4.27.6 (default settings and the
// main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el, filter_value(wp));
	const video_srcs: Partial<Record<Mode, string>> = {};
	for (const mode of get_modes()) {
		video_srcs[mode] = (await get_video(wp, { src: get_inherit_value(multi_view, 'src', mode), src_webm: get_inherit_value(multi_view, 'src_webm', mode) })) || '';
	}
	set_custom_prop(multi_view, 'video_srcs', video_srcs);
	const video_src = await render_element(wp, multi_view, { tag: 'div', content: '{{video_srcs}}', attrs: { class: 'et_pb_video_box' } });
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// Play Icon color, the play icon's font and size.
	await generate_styles(wp, el, {
		base_attr_name: 'play_icon_color', selector: '%%order_class%% .et_pb_video_overlay .et_pb_video_play', hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix',
		css_property: 'color', render_slug, type: 'color',
	});
	await generate_styles(wp, el, {
		utility_arg: 'icon_font_family_and_content', render_slug, base_attr_name: 'font_icon', important: true, selector: '%%order_class%% .et_pb_video_overlay .et_pb_video_play:before',
		processor: 'process_extended_icon',
	});
	// Icon Size.
	if (el.props.use_icon_font_size !== 'off') {
		// Icon Font Size.
		await generate_styles(wp, el, { base_attr_name: 'icon_font_size', selector: '%%order_class%% .et_pb_video_overlay .et_pb_video_play', hover_pseudo_selector_location: 'suffix',
			sticky_pseudo_selector_location: 'prefix', render_slug, type: 'range', processor: 'process_overlay_icon_font_size' });
	}
	// Thumbnail Overlay Color.
	// ('hover' => 'false': a string, so on)
	await generate_styles(wp, el, {
		base_attr_name: 'thumbnail_overlay_color', selector: '%%order_class%% .et_pb_video_overlay_hover:hover', hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix',
		css_property: 'background-color', render_slug, type: 'color',
	});
	const muti_view_video_overlay = await render_element(wp, multi_view, {
		tag: 'div', content: '<div class="et_pb_video_overlay_hover"><a href="#" class="et_pb_video_play"></a></div>', attrs: { class: 'et_pb_video_overlay' },
		styles: { 'background-image': 'url({{image_src}})' }, visibility: { image_src: '__not_empty' }, required: 'image_src',
	});
	return `<div${module_id(el)} class="${module_classname(el)}">
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				${video_src}
				${muti_view_video_overlay}
			</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_video', (wp, atts, content) => _render(wp, 'et_pb_video', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { src: null, src_webm: null, image_src: null, play_icon_color: null, thumbnail_overlay_color: null },
	// The colors through generate_styles: their tablet, phone, hover and sticky values print.
	responsive: ['play_icon_color', 'thumbnail_overlay_color'], hover: ['play_icon_color', 'thumbnail_overlay_color'], sticky: ['play_icon_color', 'thumbnail_overlay_color'],
	defaults: {
		src: '', src_webm: '', image_src: '', play_icon_color: '', font_icon: '', use_icon_font_size: 'off', icon_font_size: '', thumbnail_overlay_color: 'rgba(0,0,0,.6)',
		module_id: '',
	},
}), THEME);
