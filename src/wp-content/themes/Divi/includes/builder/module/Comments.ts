// ← wp-content/themes/Divi/includes/builder/module/Comments.php: ET_Builder_Module_Comments, the Comments module: the page's
// comments section, from the builder's own comments template (comments_template.ts). Ported with its default settings and
// its main attributes (the avatar, reply button, count and meta switches, the heading levels), comments open or closed:
// custom buttons are not ported yet.
import type { WP } from '../../../../../../wp-settings';
import { comments_template } from '../../../../../../wp-includes/class-walker-comment';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { add_filter } from '../../../../../../wp-includes/plugin';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, get_parallax_image_background, get_text_orientation_classname, module_classname, module_id,
	builder_state, remove_classname, video_background, type Element,
	et_pb_process_font_icon, php_html_entity_decode, generate_css_filters,
} from '../class-et-builder-element';
import { builder_comments_template } from '../comments_template';
import { et_pb_process_header_level } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, render_attrs } from './helpers/MultiViewOptions';
import { get_property_values } from './helpers/ResponsiveOptions';
import { esc_attr, esc_html } from '../../../../../../html';

// @ports wp-content/themes/Divi/includes/builder/module/Comments.php ET_Builder_Module_Comments::get_comments 4.27.6 (no
// __return_zero, __return_false or __return_empty_array filters were added; no et_fb_*_comments_template actions)
// @ports wp-content/themes/Divi/includes/builder/module/Comments.php ET_Builder_Module_Comments::get_comments_content 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/Comments.php ET_Builder_Module_Comments::before_comments_content 4.27.6 (its
// pre_get_comments change does not change the comments; its comment_form_submit_button filter stays on for the rest of the
// request, as in PHP: the flag below)
// @ports wp-content/themes/Divi/includes/builder/module/Comments.php ET_Builder_Module_Comments::et_pb_comments_template 4.27.6
async function get_comments_content(wp: WP, el: Element): Promise<string> {
	// before_comments_content(): Modify submit button to be advanced button style ready.
	builder_state(wp).globals.et_pb_comments_submit_button = true;
	const header_level_processed = et_pb_process_header_level(el.props.header_level ?? '', 'h1');
	const form_title_level_processed = et_pb_process_header_level(el.props.title_level ?? '', 'h3');
	// comments_template( '', true ) with the builder's template.
	return comments_template(wp, wp.globals.post ?? null, true, w => builder_comments_template(w, header_level_processed, form_title_level_processed));
}

// @ports wp-content/themes/Divi/includes/builder/module/Comments.php ET_Builder_Module_Comments::render 4.27.6 (default settings and
// the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const { show_avatar, show_reply, show_count, show_meta } = el.props;
	const show_rating = el.props.show_rating ?? '';
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	const comments_content = await get_comments_content(wp, el);
	// Image - CSS Filters.
	add_classname(el, generate_css_filters(wp, el, el.slug, 'child_', '%%order_class%% .commentlist img.avatar'));
	const data_background_layout = get_background_layout_attrs(el.props);
	// Module classname
	add_classname(el, ['et_pb_comments_module', get_text_orientation_classname(el)]);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	if (show_avatar === 'off') add_classname(el, 'et_pb_no_avatar');
	if (show_reply === 'off') add_classname(el, 'et_pb_no_reply_button');
	if (show_count === 'off') add_classname(el, 'et_pb_no_comments_count');
	if (show_meta === 'off') add_classname(el, 'et_pb_no_comments_meta');
	if (show_rating === 'off') add_classname(el, 'et_pb_no_comments_rating');
	// Removed automatically added classname
	remove_classname(el, render_slug);
	const custom_icon_values = get_property_values(el.props, 'button_icon');
	const data_icon = async (attribute: string, icon: string) => (el.props.custom_button === 'on' && icon !== ''
		? ` ${attribute}="${esc_attr(php_html_entity_decode(await et_pb_process_font_icon(wp, icon)))}"` : '');
	const multi_view = et_pb_multi_view_options(el);
	const multi_view_data_attr = await render_attrs(wp, multi_view, { classes: {
		et_pb_no_avatar: { show_avatar: 'off' }, et_pb_no_reply_button: { show_reply: 'off' }, et_pb_no_comments_count: { show_count: 'off' }, et_pb_no_comments_meta: { show_meta: 'off' },
		et_pb_no_comments_rating: { show_rating: 'off' }, // (WooCommerce Reviews Module uses this class)
	} });
	return `<div${module_id(el)} class="${module_classname(el)}"${await data_icon('data-icon', custom_icon_values.desktop)}${data_background_layout}`
		+ `${await data_icon('data-icon-tablet', custom_icon_values.tablet)}${await data_icon('data-icon-phone', custom_icon_values.phone)}${multi_view_data_attr}>
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				${parallax_image_background}
				${comments_content}
			</div>`;
}

// @ports wp-content/themes/Divi/includes/builder/module/Comments.php ET_Builder_Module_Comments::et_pb_comments_submit_button 4.27.6
// (added by before_comments_content(): on once a Comments module has rendered in this request)
add_filter('comment_form_submit_button', 'ET_Builder_Module_Comments::et_pb_comments_submit_button', (wp, submit_button: string) => (builder_state(wp).globals.et_pb_comments_submit_button
	? `<button name="${esc_attr('submit')}" type="submit" id="${esc_attr('et_pb_submit')}" class="${esc_attr('submit')}">${esc_html('Submit Comment')}</button>`
	: submit_button), 10, THEME);

const ON_OFF = ['on', 'off'];
// The avatars' filters (generate_css_filters), any value, every device, hover and sticky; use_focus_border_color shows only the
// focus border options in the builder (the border processor reads it for the Login and Email Optin modules only).
const CHILD_FILTERS = ['child_filter_hue_rotate', 'child_filter_saturate', 'child_filter_brightness', 'child_filter_contrast', 'child_filter_invert', 'child_filter_sepia', 'child_filter_opacity',
	'child_filter_blur', 'child_mix_blend_mode'];

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_comments', (wp, atts, content) => _render(wp, 'et_pb_comments', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: {
		show_avatar: ON_OFF, show_reply: ON_OFF, show_count: ON_OFF, show_meta: ON_OFF, header_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'], title_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
		use_focus_border_color: ON_OFF, ...Object.fromEntries(CHILD_FILTERS.map(name => [name, null])),
	},
	responsive: CHILD_FILTERS, hover: CHILD_FILTERS, sticky: CHILD_FILTERS,
	defaults: {
		show_avatar: 'on', show_reply: 'on', show_count: 'on', show_meta: 'on', custom_button: 'off', header_level: 'h1', title_level: 'h3', background_layout: 'light',
		text_orientation: '', module_id: '',
	},
}), THEME);
