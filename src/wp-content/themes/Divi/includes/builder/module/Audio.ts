// ← wp-content/themes/Divi/includes/builder/module/Audio.php: ET_Builder_Module_Audio, the Audio module: WordPress's [audio]
// player (wp_audio_shortcode) with a title, the artist and album, and a cover image (its filters), per device and on hover.
import type { WP } from '../../../../../../wp-settings';
import { wp_enqueue_script, wp_enqueue_style } from '../../../../../../wp-includes/class-wp-scripts';
import { add_shortcode, do_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { et_get_safe_localization } from '../../../core/functions';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, generate_css_filters, get_parallax_image_background, module_classname, module_id,
	remove_classname, video_background, type Element,
	generate_image_css_filters,
} from '../class-et-builder-element';
import { et_builder_accent_color, et_pb_process_header_level } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, render_attrs, render_element, type FilterArgs, type MultiView } from './helpers/MultiViewOptions';

// @ports wp-content/themes/Divi/includes/builder/module/Audio.php ET_Builder_Module_Audio::get_audio 4.27.6
// (remove_all_filters( 'wp_audio_shortcode…' ): none are added here)
// The player for the audio file; also the Visual Builder's computed field.
export const get_audio = (wp: WP, args: Record<string, unknown> = {}) => do_shortcode(wp, `[audio src="${String(args.audio ?? '')}" /]`);

// @ports wp-content/themes/Divi/includes/builder/module/Audio.php ET_Builder_Module_Audio::multi_view_filter_value 4.27.6
function filter_value(raw_value: string, args: FilterArgs, mv: MultiView): string {
	const name = args.name ?? '';
	if (raw_value && raw_value !== '0' && ['title', 'artist_name', 'album_name'].includes(name)) return _esc_attr(mv.el, name, 'none', raw_value);
	return raw_value;
}

// @ports wp-content/themes/Divi/includes/builder/module/Audio.php ET_Builder_Module_Audio::render 4.27.6 (default settings and the
// main attributes: see the top of this file; WordPress 4.9 or later)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el, filter_value);
	const audio = el.props.audio;
	const title = await render_element(wp, multi_view, { tag: et_pb_process_header_level(el.props.title_level, 'h2'), content: '{{title}}', attrs: { class: 'et_pb_module_header' } });
	const image_url = await render_element(wp, multi_view, {
		tag: 'div', styles: { 'background-image': 'url({{image_url}})' }, classes: { et_pb_audio_cover_art: { image_url: '__not_empty' } }, required: 'image_url',
	});
	// Background layout data attributes.
	const data_background_layout = get_background_layout_attrs(el.props);
	let meta = '';
	const metas: string[] = [];
	const artist_name = await render_element(wp, multi_view, { tag: 'strong', content: '{{artist_name}}' });
	if (artist_name) metas.push(et_get_safe_localization('by %1$s').replace('%1$s', artist_name));
	const album_name = await render_element(wp, multi_view, { content: '{{album_name}}' });
	if (album_name) metas.push(album_name);
	if (metas.length) meta = `<p class="et_audio_module_meta">${metas.join(' | ')}</p>`;
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// some themes do not include these styles/scripts so we need to enqueue them in this module (et-builder-mediaelement is
	// not registered: nothing prints for it)
	wp_enqueue_style(wp, 'wp-mediaelement');
	wp_enqueue_script(wp, 'et-builder-mediaelement');
	const video = await video_background(wp, el);
	// Module classnames
	add_classname(el, ['et_pb_audio_module', 'clearfix']);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props, false, true));
	if (image_url === '') add_classname(el, 'et_pb_audio_no_image');
	// Remove automatically added module (backward compat)
	remove_classname(el, render_slug);
	// Images: Add CSS Filters and Mix Blend Mode rules (none with default settings).
	add_classname(el, generate_image_css_filters(wp, el, render_slug));
	const muti_view_data_attr = await render_attrs(wp, multi_view, { classes: { et_pb_audio_no_image: { image_url: '__empty' } } });
	return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}${muti_view_data_attr}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				${image_url}
				<div class="et_pb_audio_module_content et_audio_container">
					${title}
					${meta}
					${await get_audio(wp, { audio })}
				</div>
			</div>`;
}

// The settings render() prints (any value, every device, hover and sticky).
const OWN = ['audio', 'title', 'title_level', 'artist_name', 'album_name', 'image_url', 'child_filter_hue_rotate', 'child_filter_saturate', 'child_filter_brightness', 'child_filter_contrast',
	'child_filter_invert', 'child_filter_sepia', 'child_filter_opacity', 'child_filter_blur', 'child_mix_blend_mode'];

// ET_Builder_Element::__construct: the shortcode, with the settings its render prints (the background color's default is the
// accent color, read per request).
add_shortcode('et_pb_audio', async (wp, atts, content) => _render(wp, 'et_pb_audio', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: Object.fromEntries(OWN.map(name => [name, null])),
	responsive: OWN, hover: OWN, sticky: OWN,
	defaults: {
		audio: '', title: '', artist_name: '', album_name: '', image_url: '', title_level: 'h2', background_color: await et_builder_accent_color(wp), use_background_color: 'on',
		text_orientation: 'center', background_layout: 'dark', module_id: '',
	},
	before_render: (_wp, el) => {
		// get_audio() puts the file in a shortcode's attribute: a quote or bracket would end it.
		if (/["\]]/.test(el.props.audio)) throw new Error(`BINA's [et_pb_audio] audio="${el.props.audio}" is not ported yet.`);
	},
}), THEME);
