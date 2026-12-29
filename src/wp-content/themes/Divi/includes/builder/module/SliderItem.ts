// ← wp-content/themes/Divi/includes/builder/module/SliderItem.php: ET_Builder_Module_Slider_Item, a Slider module's slide
// (et_pb_slide). Ported with its default settings (the accent color background, light text, media centered), its main
// attributes (heading, button_text, button_link, url_new_window, an image and its alt, a video URL's oEmbed, alignment,
// background_layout, the content), its overlays and navigation colors, and what it inherits from its Slider. A video file
// (wp_video_shortcode) throws.
import { is_admin, type WP } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { add_shortcode, has_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { autoembed } from '../../../../../../wp-includes/class-wp-embed';
import { THEME } from '../../../theme';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, generate_styles, get_module_order_class, get_parallax_image_background,
	module_classname, remove_classname, render_button, set_style, video_background, type Element,
	generate_image_css_filters,
} from '../class-et-builder-element';
import { get_property_values, is_responsive_enabled } from './helpers/ResponsiveOptions';
import * as sticky_options from './helpers/StickyOptions';
import { et_core_is_fb_enabled, et_fb_is_enabled } from '../frontend-builder/init';
import { version_compare as migration_version_compare } from './settings/Migration';
import { et_builder_get_global_color_info } from '../core';
import { et_builder_accent_color, et_builder_get_oembed, et_pb_process_header_level } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, get_name_by_mode, get_values, has_value, render_attrs, render_element, type FilterArgs, type MultiView } from './helpers/MultiViewOptions';
import { get_image_attachment_class } from './Image';
import { slider_globals } from './Slider';
import { get_arrows_selector, get_dots_selector } from './helpers/Slider';
import { module_definition } from '../module-fields';

// ET_Builder_Element::HIDE_ON_MOBILE
const HIDE_ON_MOBILE = 'et-hide-mobile';

// @ports wp-content/themes/Divi/includes/builder/module/SliderItem.php ET_Builder_Module_Slider_Item::get_video_embed 4.27.6 (a local
// video file, wp_video_shortcode, is not ported yet)
// The slide's video (also the Visual Builder's computed field): its oEmbed.
export async function get_video_embed(wp: WP, args: Record<string, unknown> = {}): Promise<string> {
	const video_url = esc_url(String(args.video_url ?? ''));
	// Bail early if video URL is empty.
	if (video_url === '' || video_url === '0') return '';
	const post_id = wp.globals.post?.ID ?? 0; // get_post() in WP_Embed::shortcode
	const embed = await autoembed(wp, post_id, video_url);
	const is_local_video = has_shortcode(wp, embed, 'video');
	if (is_local_video) throw new Error(`BINA's [et_pb_slide] video files (wp_video_shortcode, ${video_url}) are not ported yet.`);
	// (preg_replace() on false: '')
	let video_embed = (await et_builder_get_oembed(wp, video_url)) || '';
	video_embed = video_embed.replace(/<embed /g, '<embed wmode="transparent" ');
	return video_embed.replace(/<\/object>/g, '<param name="wmode" value="transparent" /></object>');
}

// @ports wp-content/themes/Divi/includes/builder/module/SliderItem.php ET_Builder_Module_Slider_Item::maybe_inherit_values 4.27.6
// The values a slide takes from its Slider (global $et_pb_slider, its before_render()'s): its empty or default settings on the
// front end only; in the Visual Builder and wp-admin a slide saved before Divi 3.2 drops its default background color for the
// Slider's; everywhere the overlay, text, arrow and dot colors' tablet and phone values and sticky values where the slide has
// none of its own, and the Slider's sticky transition.
async function maybe_inherit_values(wp: WP, el: Element) {
	const et_pb_slider = slider_globals(wp).et_pb_slider ?? {};
	const has_slider = Object.keys(et_pb_slider).length > 0;
	// Check if current slide item version is made before Divi v3.2 (UI Improvement release). v3.2 changed default background
	// color for slide item for usability and inheritance mechanism requires custom treatment on FE and VB
	const is_prior_v32 = migration_version_compare(el.props._builder_version ?? '3.0.47', '3.2') < 0;
	// Attribute inheritance should be done on front-end / published page only. Don't run attribute inheritance in VB and Backend to
	// avoid attribute inheritance accidentally being saved on VB / BB
	if (has_slider && !is_admin(wp) && !(await et_fb_is_enabled(wp))) {
		const fields = module_definition('et_pb_slide')?.fields ?? {};
		// (the background color's default is the accent color, read per request; the dump holds the reference's)
		const accent = await et_builder_accent_color(wp);
		for (const [slider_attr, slider_attr_value] of Object.entries(et_pb_slider)) {
			// Do not inherit the background color off from the parent slider
			if (['', '__hover', '_phone', '_tablet'].some(mode => slider_attr === `background_enable_color${mode}`)) {
				el.props[slider_attr] = el.props[slider_attr] === 'off' ? 'off' : 'on';
				continue;
			}
			// Get default value
			const default_value = slider_attr === 'background_color' ? accent : String(fields[slider_attr]?.default ?? '');
			// Slide item isn't empty nor default
			if (!['', default_value].includes(el.props[slider_attr] ?? '')) continue;
			// Slider value is equal to empty or slide item's default
			if (['', default_value].includes(slider_attr_value)) continue;
			// Overwrite slider item's empty / default value
			el.props[slider_attr] = slider_attr_value;
		}
	}
	// In VB, inheritance is done in VB side. However in migrating changing default that is affected by inheritance, the value needs
	// to be modified before being set to avoid sudden color change when _builder_version is bumped when settings modal is opened.
	if (has_slider && (is_admin(wp) || await et_core_is_fb_enabled(wp)) && is_prior_v32) {
		const slider_background_color = et_pb_slider.background_color ?? '';
		const is_slide_background_color_empty = ['', '#ffffff', await et_builder_accent_color(wp)].includes(el.props.background_color ?? '');
		if (is_slide_background_color_empty && slider_background_color !== '') el.props.background_color = '';
	}
	// For background, text overlay, arrow, and dot colors, we have to consider about the responsive settings status to inherit the
	// value. If it's disabled on slider item, we have to use the value from slider instead.
	if (has_slider) {
		const empty = (v: string | undefined) => v === undefined || v === '' || v === '0';
		for (const name of ['bg_overlay_color', 'text_overlay_color', 'text_border_radius', 'arrows_custom_color', 'dot_nav_custom_color']) {
			const is_slider_responsive = is_responsive_enabled(et_pb_slider, `${name}_slider`);
			const is_responsive = is_responsive_enabled(el.props, name);
			if (!is_responsive && is_slider_responsive) {
				el.props[`${name}_tablet`] = !empty(et_pb_slider[`${name}_tablet`]) ? et_pb_slider[`${name}_tablet`] : el.props[`${name}_tablet`];
				el.props[`${name}_phone`] = !empty(et_pb_slider[`${name}_phone`]) ? et_pb_slider[`${name}_phone`] : el.props[`${name}_phone`];
				el.props[`${name}_last_edited`] = !empty(et_pb_slider[`${name}_slider_last_edited`]) ? et_pb_slider[`${name}_slider_last_edited`] : el.props[`${name}_last_edited`];
			}
			// Inherit value from parent if current sticky value is empty.
			if ((sticky_options.get_value(name, el.props, '') ?? '') === '' && !empty(et_pb_slider[`${name}__sticky`])) {
				el.props[`${name}__sticky_enabled`] = 'on';
				el.props[`${name}__sticky`] = et_pb_slider[`${name}__sticky`];
			}
		}
		// Module item has no sticky option hence sticky_transition which is needed to setup transition needs to be inherited from
		// parent (slider) module.
		if (!empty(et_pb_slider.sticky_transition)) el.props.sticky_transition = et_pb_slider.sticky_transition;
	}
}

// @ports wp-content/themes/Divi/includes/builder/module/SliderItem.php ET_Builder_Module_Slider_Item::multi_view_filter_value 4.27.6
const filter_value = (wp: WP) => async (raw_value: string, args: FilterArgs, mv: MultiView): Promise<string> => {
	const name = args.name ?? '', mode = args.mode, context = args.context;
	if (name === 'heading') return _esc_attr(mv.el, get_name_by_mode(name, mode), 'full');
	if (name === 'button_text' && context === 'content') return _esc_attr(mv.el, get_name_by_mode(name, mode), 'limited');
	if (name === 'image' && context === 'classes') return raw_value ? raw_value : get_values(mv, 'video_url', false)[mode] ?? '';
	if (name === 'video_url') return get_video_embed(wp, { video_url: esc_url(raw_value) });
	return raw_value;
};

// @ports wp-content/themes/Divi/includes/builder/module/SliderItem.php ET_Builder_Module_Slider_Item::get_slider_item_background_color 4.27.6
function get_slider_item_background_color(wp: WP, el: Element): string {
	const background_color = el.props.background_color;
	if (background_color.startsWith('gcid-')) return esc_attr(et_builder_get_global_color_info(wp, background_color)?.color ?? '');
	return background_color;
}

// @ports wp-content/themes/Divi/includes/builder/module/SliderItem.php ET_Builder_Module_Slider_Item::render 4.27.6 (default
// settings and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el, filter_value(wp));
	const { alignment, button_link, url_new_window, image_alt, use_bg_overlay, use_text_overlay, header_level } = el.props;
	const button_text = _esc_attr(el, 'button_text', 'limited');
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	const pattern_background = background_pattern(el), mask_background = background_mask(el);
	const background_color = get_slider_item_background_color(wp, el);
	const g = slider_globals(wp);
	g.et_pb_slider_item_num = (g.et_pb_slider_item_num ?? 0) + 1;
	const show_mobile = g.et_pb_slider_show_mobile ?? { show_content_on_mobile: '', show_cta_on_mobile: '' };
	const is_text_overlay_applied = use_text_overlay === 'on';
	const custom_icon_values = get_property_values(el.props, 'button_icon');
	const button_custom = el.props.custom_button === 'on';
	const custom_slide_icon = button_custom && custom_icon_values.desktop !== '' ? custom_icon_values.desktop : g.et_pb_slider_custom_icon ?? '';
	const custom_slide_icon_tablet = button_custom && custom_icon_values.tablet !== '' ? custom_icon_values.tablet : g.et_pb_slider_custom_icon_tablet ?? '';
	const custom_slide_icon_phone = button_custom && custom_icon_values.phone !== '' ? custom_icon_values.phone : g.et_pb_slider_custom_icon_phone ?? '';
	// Overwrite button rel with pricin tables' button_rel if needed
	let button_rel = el.props.button_rel;
	if (['', 'off|off|off|off|off'].includes(button_rel) && (g.et_pb_slider_button_rel ?? '') !== '') button_rel = g.et_pb_slider_button_rel!;
	// render button
	const button_classname = ['et_pb_more_button'];
	if (show_mobile.show_cta_on_mobile !== 'on') button_classname.push(HIDE_ON_MOBILE);
	const button = await render_button(wp, {
		button_classname, button_custom: custom_slide_icon !== '' || custom_slide_icon_tablet !== '' || custom_slide_icon_phone !== '' ? 'on' : 'off', button_rel, button_text, button_text_escaped: true, button_url: button_link,
		url_new_window, custom_icon: custom_slide_icon, custom_icon_tablet: custom_slide_icon_tablet, custom_icon_phone: custom_slide_icon_phone, display_button: true,
		multi_view_data: await render_attrs(wp, multi_view, { content: '{{button_text}}', visibility: { button_text: '__not_empty' } }),
	});
	if (use_bg_overlay === 'on') {
		// Background Overlay Color.
		await generate_styles(wp, el, {
			hover: false, base_attr_name: 'bg_overlay_color', selector: '%%order_class%%.et_pb_slide .et_pb_slide_overlay_container', css_property: 'background-color', render_slug, type: 'color',
			// The selector points to module item, thus current module is definitely not sticky.
			is_sticky_module: false,
		});
	}
	if (background_color !== '' && el.props.background_enable_color !== 'off') {
		set_style(wp, render_slug, { selector: '%%order_class%%', declaration: `background-color: ${esc_html(background_color)};` });
	}
	if (is_text_overlay_applied) {
		// Text Overlay Color.
		await generate_styles(wp, el, {
			hover: false, base_attr_name: 'text_overlay_color', selector: '%%order_class%%.et_pb_slide .et_pb_text_overlay_wrapper', css_property: 'background-color', render_slug, type: 'color',
			// The selector points to module item, thus current module is definitely not sticky.
			is_sticky_module: false,
		});
	}
	// Text Border Radius.
	await generate_styles(wp, el, {
		hover: false, base_attr_name: 'text_border_radius', selector: '%%order_class%%.et_pb_slide .et_pb_text_overlay_wrapper', css_property: 'border-radius', render_slug, type: 'range',
		// The selector points to module item, thus current module is definitely not sticky.
		is_sticky_module: false,
	});
	let image = '';
	if (has_value(multi_view, 'image')) {
		const image_attrs: Record<string, string> = { src: '{{image}}', alt: esc_attr(image_alt) };
		const image_attachment_class = await get_image_attachment_class(wp, el.props, 'image');
		if (image_attachment_class) image_attrs.class = esc_attr(image_attachment_class);
		const image_html = await render_element(wp, multi_view, { tag: 'img', attrs: image_attrs, required: 'image' });
		image = await render_element(wp, multi_view, { tag: 'div', content: image_html, attrs: { class: 'et_pb_slide_image' }, required: 'image' });
	}
	if (has_value(multi_view, 'video_url')) {
		image = await render_element(wp, multi_view, { tag: 'div', content: '{{video_url}}', attrs: { class: 'et_pb_slide_video' } });
	}
	// Images: Add CSS Filters and Mix Blend Mode rules (none with default settings).
	add_classname(el, generate_image_css_filters(wp, el, render_slug));
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	// Module classnames
	if (has_value(multi_view, 'image') || has_value(multi_view, 'video_url')) add_classname(el, 'et_pb_slide_with_image');
	if (has_value(multi_view, 'video_url')) add_classname(el, 'et_pb_slide_with_video');
	if (alignment !== 'bottom') add_classname(el, `et_pb_media_alignment_${alignment}`);
	if (use_bg_overlay === 'on') add_classname(el, 'et_pb_slider_with_overlay');
	if (use_text_overlay === 'on') add_classname(el, 'et_pb_slider_with_text_overlay');
	if (g.et_pb_slider_item_num === 1) add_classname(el, 'et-pb-active-slide');
	const parent_class = g.et_pb_slider?.order_class ?? 'et_pb_slider';
	const order_class = get_module_order_class(wp, render_slug) || '';
	const prefix = `.${parent_class}[data-active-slide="${order_class}"]`;
	const is_slider_sticky = !!(g.et_pb_slider?.is_sticky_module ?? false);
	await generate_styles(wp, el, {
		base_attr_name: 'arrows_custom_color', selector: get_arrows_selector(prefix), hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix',
		css_property: 'color', render_slug, type: 'color',
		// Selector is started by slider parent's DOM, hence sticky classname prefix depends
		// to whether the slider parent is sticky or not.
		is_sticky_module: is_slider_sticky,
	});
	await generate_styles(wp, el, {
		base_attr_name: 'dot_nav_custom_color', selector: get_dots_selector(prefix), hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix',
		css_property: 'background-color', render_slug, type: 'color',
		// Selector is started by slider parent's DOM, hence sticky classname prefix depends
		// to whether the slider parent is sticky or not.
		is_sticky_module: is_slider_sticky,
	});
	// Remove automatically added classnames
	remove_classname(el, ['et_pb_module']);
	let heading = has_value(multi_view, 'heading') ? '{{heading}}' : '';
	if (heading) {
		if (button_link && button_link !== '#') heading = await render_element(wp, multi_view, { tag: 'a', content: heading, attrs: { href: esc_url(button_link) } });
		heading = await render_element(wp, multi_view, { tag: et_pb_process_header_level(header_level, 'h2'), content: heading, attrs: { class: 'et_pb_slide_title' } });
	}
	const slide_content_class = ['et_pb_slide_content'];
	if (show_mobile.show_content_on_mobile !== 'on') slide_content_class.push(HIDE_ON_MOBILE);
	const content = await render_element(wp, multi_view, { tag: 'div', content: '{{content}}', attrs: { class: slide_content_class.join(' ') } });
	let slide_content = `${heading}${content}`;
	// apply text overlay wrapper
	if (is_text_overlay_applied) slide_content = `<div class="et_pb_text_overlay_wrapper">\n\t\t\t\t\t${slide_content}\n\t\t\t\t</div>`;
	const data_background_layout = get_background_layout_attrs(el.props);
	const multi_view_classes = await render_attrs(wp, multi_view, { classes: { et_pb_slide_with_image: { image: '__not_empty' }, et_pb_slide_with_video: { video_url: '__not_empty' } } });
	return `<div class="${module_classname(el)}"${''}${''}${data_background_layout} data-slide-id="${get_module_order_class(wp, render_slug) || ''}"${multi_view_classes}>\n`
		+ `\t\t\t\t${parallax_image_background}\n\t\t\t\t${use_bg_overlay === 'on' ? '<div class="et_pb_slide_overlay_container"></div>' : ''}\n`
		+ `\t\t\t\t<div class="et_pb_container clearfix">\n\t\t\t\t\t<div class="et_pb_slider_container_inner">\n\t\t\t\t\t\t${image}\n`
		+ `\t\t\t\t\t\t<div class="et_pb_slide_description">\n\t\t\t\t\t\t\t${slide_content}\n\t\t\t\t\t\t\t${button}\n\t\t\t\t\t\t</div>\n\t\t\t\t\t</div>\n\t\t\t\t</div>\n`
		+ `\t\t\t\t${video}\n\t\t\t\t${pattern_background}\n\t\t\t\t${mask_background}\n\t\t\t</div>\n\t\t\t`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders (the background color's default is the
// accent color, read per request; a child module keeps it: default_on_child).
// The settings render prints through generate_styles().
const STYLED = ['bg_overlay_color', 'text_overlay_color', 'text_border_radius', 'arrows_custom_color', 'dot_nav_custom_color'];
add_shortcode('et_pb_slide', async (wp, atts, content) => _render(wp, 'et_pb_slide', atts, content ?? '', render, {
	is_structure_element: false, child: true,
	allowed: {
		admin_title: null, heading: null, button_text: null, button_link: null, url_new_window: ['on', 'off'], image: null, image_alt: null, video_url: null, alignment: ['center', 'bottom'],
		header_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'], use_bg_overlay: ['on', 'off'], use_text_overlay: ['on', 'off'],
		...Object.fromEntries(STYLED.map(n => [n, null])),
	}, // (the background, every variant: the background processor's)
	responsive: STYLED, hover: ['arrows_custom_color', 'dot_nav_custom_color'], sticky: STYLED,
	defaults: {
		heading: '', button_text: '', button_link: '#', url_new_window: 'off', image: '', image_alt: '', alignment: 'center', video_url: '', button_rel: '',
		custom_button: 'off', use_bg_overlay: '', use_text_overlay: '', header_level: '', text_border_radius: '', background_color: await et_builder_accent_color(wp),
		use_background_color: 'on', background_enable_color: 'on', background_layout: 'dark', module_id: '',
	},
	maybe_inherit_values,
}), THEME);
