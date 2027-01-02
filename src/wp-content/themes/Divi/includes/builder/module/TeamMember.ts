// ← wp-content/themes/Divi/includes/builder/module/TeamMember.php: ET_Builder_Module_Team_Member, the Person module: the name,
// position, image (its animation and filters), the content and the social links with their icon color and size.
import type { WP } from '../../../../../../wp-settings';
import { esc_html } from '../../../../../../html';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, generate_styles, get_parallax_image_background, get_text_orientation_classname,
	module_classname, module_id, video_background, type Element,
	generate_css_filters,
} from '../class-et-builder-element';
import { et_pb_process_header_level } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, has_value, render_attrs, render_element, type FilterArgs, type MultiView } from './helpers/MultiViewOptions';
import { get_image_attachment_class } from './Image';

// @ports wp-content/themes/Divi/includes/builder/module/TeamMember.php ET_Builder_Module_Team_Member::is_svg 4.27.6
function is_svg(image_url: string): boolean {
	if (!image_url || image_url === '0') return false;
	// pathinfo( $image_url )['extension']
	const basename = image_url.slice(image_url.lastIndexOf('/') + 1);
	return basename.includes('.') && basename.slice(basename.lastIndexOf('.') + 1) === 'svg';
}

// @ports wp-content/themes/Divi/includes/builder/module/TeamMember.php ET_Builder_Module_Team_Member::multi_view_filter_value 4.27.6
// (the image's "classes" value is compared with true: given as the string 'true' or 'false')
function filter_value(raw_value: string, args: FilterArgs, mv: MultiView): string {
	const name = args.name ?? '';
	if (raw_value && raw_value !== '0' && ['name', 'position'].includes(name)) return _esc_attr(mv.el, name, 'none', raw_value);
	if (name === 'image_url' && args.context === 'classes') return String(is_svg(raw_value));
	return raw_value;
}

// @ports wp-content/themes/Divi/includes/builder/module/TeamMember.php ET_Builder_Module_Team_Member::render 4.27.6 (default
// settings and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el, filter_value);
	const name = await render_element(wp, multi_view, { tag: et_pb_process_header_level(el.props.header_level, 'h4'), content: '{{name}}', attrs: { class: 'et_pb_module_header' } });
	const position = await render_element(wp, multi_view, { tag: 'p', content: '{{position}}', attrs: { class: 'et_pb_member_position' } });
	let animation = el.props.animation;
	const { facebook_url, twitter_url, linkedin_url, use_icon_font_size } = el.props;
	let image = '', social_links = '';
	// Icon Color (no value with default settings).
	await generate_styles(wp, el, { base_attr_name: 'icon_color', selector: '%%order_class%% .et_pb_member_social_links a', hover_pseudo_selector_location: 'suffix',
		sticky_pseudo_selector_location: 'prefix', css_property: 'color', important: true, render_slug, type: 'color' });
	if (facebook_url !== '') social_links += `<li><a href="${esc_url(facebook_url)}" class="et_pb_font_icon et_pb_facebook_icon"><span>${esc_html('Facebook')}</span></a></li>`;
	if (twitter_url !== '') social_links += `<li><a href="${esc_url(twitter_url)}" class="et_pb_font_icon et_pb_twitter_icon"><span>${esc_html('X')}</span></a></li>`;
	if (linkedin_url !== '') social_links += `<li><a href="${esc_url(linkedin_url)}" class="et_pb_font_icon et_pb_linkedin_icon"><span>${esc_html('LinkedIn')}</span></a></li>`;
	if (social_links !== '') social_links = `<ul class="et_pb_member_social_links">${social_links}</ul>`;
	// Icon Size.
	if (use_icon_font_size !== 'off') {
		await generate_styles(wp, el, { base_attr_name: 'icon_font_size', selector: '%%order_class%% .et_pb_member_social_links .et_pb_font_icon', hover_pseudo_selector_location: 'suffix',
			sticky_pseudo_selector_location: 'prefix', css_property: 'font-size', render_slug, type: 'range' });
	}
	// Added for backward compatibility
	if (!animation || animation === '0') animation = 'top';
	if (has_value(multi_view, 'image_url')) {
		const team_member_image_classes = ['et_pb_team_member_image', 'et-waypoint', `et_pb_animation_${animation}`];
		// Images: Add CSS Filters and Mix Blend Mode rules (if set)
		const css_filters = generate_css_filters(wp, el, render_slug, 'child_', '%%order_class%% .et_pb_team_member_image');
		if (css_filters) team_member_image_classes.push(css_filters);
		const image_attrs: Record<string, string> = { src: '{{image_url}}', alt: '{{name}}' };
		const image_attachment_class = await get_image_attachment_class(wp, el.props, 'image_url');
		if (image_attachment_class) image_attrs.class = image_attachment_class; // esc_attr(): a "wp-image-N" class
		image = await render_element(wp, multi_view, {
			tag: 'div', content: await render_element(wp, multi_view, { tag: 'img', attrs: image_attrs }), attrs: { class: team_member_image_classes.join(' ') },
			classes: { 'et-svg': { image_url: 'true' } },
		});
	}
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// Module classnames
	add_classname(el, ['clearfix', get_text_orientation_classname(el)]);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	if (image === '') add_classname(el, 'et_pb_team_member_no_image');
	const data_background_layout = get_background_layout_attrs(el.props);
	const content = await render_element(wp, multi_view, { tag: 'div', content: '{{content}}' });
	const muti_view_data_attr = await render_attrs(wp, multi_view, { classes: { et_pb_team_member_no_image: { image: '__empty' } } });
	return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}${muti_view_data_attr}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				${image}
				<div class="et_pb_team_member_description">
					${name}
					${position}
					${content}
					${social_links}
				</div>
			</div>`;
}

// The settings render() prints (any value, every device, hover and sticky).
const OWN = ['name', 'header_level', 'position', 'image_url', 'animation', 'facebook_url', 'twitter_url', 'linkedin_url', 'icon_color', 'use_icon_font_size', 'icon_font_size', 'child_filter_hue_rotate',
	'child_filter_saturate', 'child_filter_brightness', 'child_filter_contrast', 'child_filter_invert', 'child_filter_sepia', 'child_filter_opacity', 'child_filter_blur', 'child_mix_blend_mode'];

// ET_Builder_Element::__construct: the shortcode, with the settings its render prints.
add_shortcode('et_pb_team_member', (wp, atts, content) => _render(wp, 'et_pb_team_member', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: Object.fromEntries(OWN.map(name => [name, null])),
	responsive: OWN, hover: OWN, sticky: OWN,
	defaults: {
		name: '', position: '', image_url: '', facebook_url: '', twitter_url: '', linkedin_url: '', icon_color: '', use_icon_font_size: 'off', animation: 'off', header_level: 'h4',
		text_orientation: '', background_layout: 'light', module_id: '',
	},
}), THEME);
