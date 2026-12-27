// ← wp-content/themes/Divi/includes/builder/module/Button.php: ET_Builder_Module_Button, the Button module.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_esc_attr, _render, add_classname, get_module_order_class, module_classname, module_id, remove_classname, render_button, set_style, type Element,
	custom_icons, get_media_query, get_transition_style,
} from '../class-et-builder-element';
import { is_responsive_enabled } from './helpers/ResponsiveOptions';
import { et_pb_multi_view_options, render_attrs } from './helpers/MultiViewOptions';
import { et_pb_get_alignment } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';

// @ports wp-content/themes/Divi/includes/builder/module/Button.php ET_Builder_Module_Button::get_button_alignment 4.27.6
const get_button_alignment = (el: Element, device = 'desktop') => et_pb_get_alignment(el.props[`button_alignment${device !== 'desktop' ? `_${device}` : ''}`] ?? '');

// @ports wp-content/themes/Divi/includes/builder/module/Button.php ET_Builder_Module_Button::render 4.27.6
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	let button_url = el.props.button_url;
	const button_text = _esc_attr(el, 'button_text', 'limited');
	const button_alignment = get_button_alignment(el);
	const is_button_aligment_responsive = is_responsive_enabled(el.props, 'button_alignment');
	const button_alignment_tablet = is_button_aligment_responsive ? get_button_alignment(el, 'tablet') : '';
	const button_alignment_phone = is_button_aligment_responsive ? get_button_alignment(el, 'phone') : '';
	// Button Alignment.
	const button_alignments: string[] = [];
	if (button_alignment) button_alignments.push(`et_pb_button_alignment_${esc_attr(button_alignment)}`);
	if (button_alignment_tablet) button_alignments.push(`et_pb_button_alignment_tablet_${esc_attr(button_alignment_tablet)}`);
	if (button_alignment_phone) button_alignments.push(`et_pb_button_alignment_phone_${esc_attr(button_alignment_phone)}`);
	const button_alignment_classes = button_alignments.join(' ');
	// Nothing to output if neither Button Text nor Button URL defined
	button_url = button_url.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
	if (button_text === '' && button_url === '') return '';
	// Background layout data attributes and class names.
	const data_background_layout = get_background_layout_attrs(el.props);
	add_classname(el, get_background_layout_class(el.props));
	// Module classnames
	remove_classname(el, 'et_pb_module');
	const button = await render_button(wp, {
		button_id: module_id(el, false), button_classname: module_classname(el).split(' '), button_custom: el.props.custom_button, button_rel: el.props.button_rel,
		button_text, button_text_escaped: true, button_url, ...custom_icons(el.props, 'button_icon'), has_wrapper: false, url_new_window: el.props.url_new_window,
		multi_view_data: await render_attrs(wp, et_pb_multi_view_options(el), { content: '{{button_text}}', hover_selector: '%%order_class%%.et_pb_button', visibility: { button_text: '__not_empty' } }),
	});
	const output = `<div class="et_pb_button_module_wrapper ${esc_attr(get_module_order_class(wp, el.slug) || '')}_wrapper ${esc_attr(button_alignment_classes)} et_pb_module "${data_background_layout}>\n\t\t\t\t${button}\n\t\t\t</div>`;
	const selector = '%%order_class%%, %%order_class%%:after';
	const transition_style = get_transition_style(el, ['all']);
	set_style(wp, render_slug, { selector, declaration: esc_html(transition_style) });
	// Tablet.
	const transition_style_tablet = get_transition_style(el, ['all'], 'tablet');
	if (transition_style_tablet !== transition_style) set_style(wp, render_slug, { selector, declaration: esc_html(transition_style_tablet), media_query: get_media_query('max_width_980') });
	// Phone.
	const transition_style_phone = get_transition_style(el, ['all'], 'phone');
	if (transition_style_phone !== transition_style || transition_style_phone !== transition_style_tablet) {
		set_style(wp, render_slug, { selector, declaration: esc_html(transition_style_phone), media_query: get_media_query('max_width_767') });
	}
	return output;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_button', (wp, atts, content) => _render(wp, 'et_pb_button', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { button_text: null, button_url: null, url_new_window: ['on', 'off'] },
	defaults: { button_url: '', button_rel: '', button_text: '', url_new_window: 'off', custom_button: 'off', button_alignment: '', background_layout: 'light', module_id: '' },
}), THEME);
