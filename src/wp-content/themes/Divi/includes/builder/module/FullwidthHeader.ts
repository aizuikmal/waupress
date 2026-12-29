// ← wp-content/themes/Divi/includes/builder/module/FullwidthHeader.php: ET_Builder_Module_Fullwidth_Header, the Fullwidth
// Header module (in a fullwidth section): the title, subhead, content, two buttons, a logo and a header image (their filters),
// fullscreen, the scroll down icon, the overlay color, the content width and alignments, per device, hover and sticky.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr } from '../../../../../../html';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, generate_css_filters, generate_styles, get_parallax_image_background, module_classname,
	module_id, render_button, video_background, type Element,
	custom_icons, et_pb_process_font_icon, php_html_entity_decode, get_text_orientation,
	generate_image_css_filters,
} from '../class-et-builder-element';
import { et_builder_accent_color, et_pb_generate_responsive_css, et_pb_get_font_down_icon_symbols, et_pb_get_responsive_status, et_pb_process_header_level } from '../functions';
import { get_property_values } from './helpers/ResponsiveOptions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, has_value, render_attrs, render_element, type FilterArgs, type MultiView } from './helpers/MultiViewOptions';
import { get_image_attachment_class } from './Image';

// @ports wp-content/themes/Divi/includes/builder/module/FullwidthHeader.php ET_Builder_Module_Fullwidth_Header::multi_view_filter_value 4.27.6
function filter_value(raw_value: string, args: FilterArgs, mv: MultiView): string {
	const name = args.name ?? '';
	if (raw_value && args.context === 'content' && ['title', 'subhead'].includes(name)) return _esc_attr(mv.el, name, 'full', raw_value);
	if (raw_value && args.context === 'content' && ['button_one_text', 'button_two_text'].includes(name)) return _esc_attr(mv.el, name, 'limited');
	return raw_value;
}

// @ports wp-content/themes/Divi/includes/builder/module/FullwidthHeader.php ET_Builder_Module_Fullwidth_Header::render 4.27.6
// (default settings and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el, filter_value);
	const p = el.props;
	const text_orientation = get_text_orientation(el);
	const button_one_text = _esc_attr(el, 'button_one_text', 'limited');
	const button_two_text = _esc_attr(el, 'button_two_text', 'limited');
	const { header_fullscreen, header_scroll_down, content_orientation, image_orientation } = p;
	const logo_title = _esc_attr(el, 'logo_title'), logo_alt_text = _esc_attr(el, 'logo_alt_text');
	const image_alt_text = _esc_attr(el, 'image_alt_text'), image_title = _esc_attr(el, 'image_title');
	// Scroll Down Icon color and size, Background Overlay color.
	const scroll_down_icon = p.scroll_down_icon ?? '';
	const scroll_down_icon_values = get_property_values(p, 'scroll_down_icon');
	const scroll_down_icon_tablet = scroll_down_icon_values.tablet ?? '', scroll_down_icon_phone = scroll_down_icon_values.phone ?? '';
	// Scroll Down Icon color and size.
	for (const [base_attr_name, css_property, type] of [['scroll_down_icon_color', 'color', 'color'], ['scroll_down_icon_size', 'font-size', 'range']]) {
		await generate_styles(wp, el, {
			base_attr_name, selector: '%%order_class%%.et_pb_fullwidth_header .et_pb_fullwidth_header_scroll a .et-pb-icon',
			hover_selector: '%%order_class%%.et_pb_fullwidth_header .et_pb_fullwidth_header_scroll a:hover .et-pb-icon', css_property, render_slug, type,
		});
	}
	const content_max_width = p.content_max_width ?? '', content_max_width_tablet = p.content_max_width_tablet ?? '', content_max_width_phone = p.content_max_width_phone ?? '';
	if (content_max_width_tablet !== '' || content_max_width_phone !== '' || content_max_width !== '') {
		const content_max_width_responsive_active = et_pb_get_responsive_status(p.content_max_width_last_edited);
		const content_max_width_values = {
			desktop: content_max_width,
			tablet: content_max_width_responsive_active ? content_max_width_tablet : '',
			phone: content_max_width_responsive_active ? content_max_width_phone : '',
		};
		et_pb_generate_responsive_css(wp, content_max_width_values, '%%order_class%%.et_pb_fullwidth_header .et_pb_fullwidth_header_container .header-content', 'max-width', render_slug);
	}
	await generate_styles(wp, el, { base_attr_name: 'background_overlay_color', selector: '%%order_class%%.et_pb_fullwidth_header .et_pb_fullwidth_header_overlay', css_property: 'background-color', render_slug, type: 'color' });
	let button_output = '';
	button_output += await render_button(wp, {
		button_classname: ['et_pb_more_button', 'et_pb_button_one'], button_custom: p.custom_button_one, button_rel: p.button_one_rel, button_text: button_one_text,
		button_text_escaped: true, button_url: p.button_one_url, ...custom_icons(el.props, 'button_one_icon'), has_wrapper: false,
		multi_view_data: await render_attrs(wp, multi_view, { content: '{{button_one_text}}', visibility: { button_one_text: '__not_empty' } }),
	});
	button_output += await render_button(wp, {
		button_classname: ['et_pb_more_button', 'et_pb_button_two'], button_custom: p.custom_button_two, button_rel: p.button_two_rel, button_text: button_two_text,
		button_text_escaped: true, button_url: p.button_two_url, ...custom_icons(el.props, 'button_two_icon'), has_wrapper: false,
		multi_view_data: await render_attrs(wp, multi_view, { content: '{{button_two_text}}', visibility: { button_two_text: '__not_empty' } }),
	});
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// Images: Add CSS Filters and Mix Blend Mode rules (none with default settings).
	add_classname(el, generate_image_css_filters(wp, el, render_slug));
	let header_content = '';
	if (has_value(multi_view, 'title') || has_value(multi_view, 'subhead') || has_value(multi_view, 'content') || button_output !== '' || has_value(multi_view, 'logo_image_url')) {
		const title = await render_element(wp, multi_view, { tag: et_pb_process_header_level(p.title_level, 'h1'), content: '{{title}}', attrs: { class: 'et_pb_module_header' } });
		const subhead = await render_element(wp, multi_view, { content: '{{subhead}}', attrs: { class: 'et_pb_fullwidth_header_subhead' } });
		let logo_image_class = 'header-logo';
		const logo_image_attachment_class = await get_image_attachment_class(wp, p, 'logo_image_url');
		if (logo_image_attachment_class) logo_image_class += ` ${logo_image_attachment_class}`;
		const logo_image_url = await render_element(wp, multi_view, {
			tag: 'img', attrs: { src: '{{logo_image_url}}', class: esc_attr(logo_image_class), title: esc_attr(logo_title), alt: esc_attr(logo_alt_text) }, required: 'logo_image_url',
		});
		const content = await render_element(wp, multi_view, { tag: 'div', content: '{{content}}', attrs: { class: 'et_pb_header_content_wrapper' }, required: false });
		header_content = `<div class="header-content-container${content_orientation !== '' ? ` ${esc_attr(content_orientation)}` : ''}">\n\t\t\t\t\t<div class="header-content">\n`
			+ `\t\t\t\t\t\t${logo_image_url}\n\t\t\t\t\t\t${title}\n\t\t\t\t\t\t${subhead}\n\t\t\t\t\t\t${content}\n\t\t\t\t\t\t${button_output}\n\t\t\t\t\t</div>\n\t\t\t\t</div>`;
	}
	let header_image = '';
	if (has_value(multi_view, 'header_image_url')) {
		const header_image_attrs: Record<string, string> = { src: '{{header_image_url}}', alt: esc_attr(image_alt_text), title: esc_attr(image_title) };
		const header_image_attachment_class = await get_image_attachment_class(wp, p, 'header_image_url');
		if (header_image_attachment_class) header_image_attrs.class = esc_attr(header_image_attachment_class);
		header_image = `<div class="header-image-container${image_orientation !== '' ? ` ${esc_attr(image_orientation)}` : ''}">\n\t\t\t\t\t<div class="header-image">\n\t\t\t\t\t`
			+ `${await render_element(wp, multi_view, { tag: 'img', attrs: header_image_attrs })}\n\t\t\t\t\t</div>\n\t\t\t\t</div>`;
		add_classname(el, 'et_pb_header_with_image');
	}
	// Responsive Scroll Down Icon.
	let scroll_down_output = '';
	if (header_scroll_down !== 'off' || scroll_down_icon !== '' || scroll_down_icon_tablet !== '' || scroll_down_icon_phone !== '') {
		const down_icon = async (icon: string) => php_html_entity_decode(await et_pb_process_font_icon(wp, icon, et_pb_get_font_down_icon_symbols));
		let scroll_down_container_classes = '';
		let scroll_down_icon_markup_tablet = '';
		if (scroll_down_icon_tablet !== '') {
			scroll_down_container_classes += ' scroll-down-container-tablet';
			scroll_down_icon_markup_tablet = `<span class="scroll-down-tablet et-pb-icon">${await down_icon(scroll_down_icon_tablet)}</span>`;
		}
		let scroll_down_icon_markup_phone = '';
		if (scroll_down_icon_phone !== '') {
			scroll_down_container_classes += ' scroll-down-container-phone';
			scroll_down_icon_markup_phone = `<span class="scroll-down-phone et-pb-icon">${await down_icon(scroll_down_icon_phone)}</span>`;
		}
		scroll_down_output += `<a href="#" class="scroll-down-container${scroll_down_container_classes}">\n\t\t\t\t\t<span class="scroll-down et-pb-icon">${await down_icon(scroll_down_icon)}</span>\n`
			+ `\t\t\t\t\t${scroll_down_icon_markup_tablet}\n\t\t\t\t\t${scroll_down_icon_markup_phone}\n\t\t\t\t</a>`;
	}
	const data_background_layout = get_background_layout_attrs(p);
	// Module classnames
	add_classname(el, [`et_pb_text_align_${text_orientation}`]);
	// Background layout class names.
	add_classname(el, get_background_layout_class(p));
	if (header_fullscreen !== 'off') add_classname(el, 'et_pb_fullscreen');
	const muti_view_data_attr = await render_attrs(wp, multi_view, { classes: { et_pb_header_with_image: { header_image_url: '__not_empty' } } });
	return `<section${module_id(el)} class="${module_classname(el)}"${data_background_layout}${muti_view_data_attr}>\n\t\t\t\t${parallax_image_background}\n\t\t\t\t${video}\n`
		+ `\t\t\t\t${background_pattern(el)}\n\t\t\t\t${background_mask(el)}\n`
		+ `\t\t\t\t<div class="et_pb_fullwidth_header_container${text_orientation !== '' ? ` ${esc_attr(text_orientation)}` : ''}">\n\t\t\t\t\t${header_content}\n\t\t\t\t\t${header_image}\n\t\t\t\t</div>\n`
		+ `\t\t\t\t<div class="et_pb_fullwidth_header_overlay"></div>\n\t\t\t\t<div class="et_pb_fullwidth_header_scroll">${header_scroll_down !== 'off' ? scroll_down_output : ''}</div>\n\t\t\t</section>`;
}

// The settings render() prints (any value, every device, hover and sticky).
const OWN = ['title', 'subhead', 'header_fullscreen', 'header_scroll_down', 'scroll_down_icon', 'scroll_down_icon_color', 'scroll_down_icon_size', 'button_one_text', 'button_one_url',
	'button_two_text', 'button_two_url', 'background_overlay_color', 'logo_image_url', 'logo_alt_text', 'logo_title', 'content_orientation', 'header_image_url', 'image_alt_text', 'image_title',
	'image_orientation', 'content_max_width', 'title_level', 'background_image', 'child_filter_hue_rotate', 'child_filter_saturate', 'child_filter_brightness', 'child_filter_contrast',
	'child_filter_invert', 'child_filter_sepia', 'child_filter_opacity', 'child_filter_blur', 'child_mix_blend_mode'];

// ET_Builder_Element::__construct: the shortcode, with the settings its render prints (the background color's default is the
// accent color, read per request).
add_shortcode('et_pb_fullwidth_header', async (wp, atts, content) => _render(wp, 'et_pb_fullwidth_header', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: Object.fromEntries(OWN.map(name => [name, null])),
	responsive: OWN, hover: OWN, sticky: OWN,
	defaults: {
		title: '', subhead: '', text_orientation: 'left', header_fullscreen: 'off', header_scroll_down: 'off', scroll_down_icon: ';', scroll_down_icon_color: '',
		scroll_down_icon_size: '', button_one_text: '', button_one_url: '', button_one_rel: '', custom_button_one: 'off', button_two_text: '', button_two_url: '',
		button_two_rel: '', custom_button_two: 'off', background_overlay_color: '', logo_image_url: '', logo_alt_text: '', logo_title: '', content_orientation: 'center',
		header_image_url: '', image_alt_text: '', image_title: '', image_orientation: 'center', content_max_width: '', title_level: 'h1',
		background_color: await et_builder_accent_color(wp), use_background_color: 'on', background_layout: 'dark', module_id: '',
	},
}), THEME);
