// ← wp-content/themes/Divi/includes/builder/module/Button.php: ET_Builder_Module_Button, the Button module. Ported with its
// default settings and its main attributes (button_text, button_url, url_new_window, button_alignment): no custom
// button styles or icon, no rel attributes, one alignment for every device.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_esc_attr, _render, add_classname, get_module_order_class, module_classname, module_id, remove_classname, render_button, set_style, type Element,
} from '../class-et-builder-element';
import { et_pb_get_alignment } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';

// @ports wp-content/themes/Divi/includes/builder/module/Button.php ET_Builder_Module_Button::get_button_alignment 4.27.6 (desktop)
const get_button_alignment = (el: Element) => et_pb_get_alignment(el.props.button_alignment ?? '');

// @ports wp-content/themes/Divi/includes/builder/module/helpers/TransitionOptions.php ET_Builder_Module_Helper_TransitionOptions::get_duration 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/TransitionOptions.php ET_Builder_Module_Helper_TransitionOptions::get_easing 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/TransitionOptions.php ET_Builder_Module_Helper_TransitionOptions::get_delay 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_transition_style 4.27.6
// (desktop: the transition attributes are not ported yet, so their defaults; not a sticky module)
export function get_transition_style(el: Element, props: string[] = ['all']): string {
	const duration = el.props.hover_transition_duration || '300ms', easing = el.props.hover_transition_speed_curve || 'ease';
	const delay = el.props.hover_transition_delay || '0ms';
	return `transition: ${props.map(prop => `${esc_attr(prop)} ${esc_attr(duration)} ${esc_attr(easing)} ${esc_attr(delay)}`).join(', ')};`;
}

// @ports wp-content/themes/Divi/includes/builder/module/Button.php ET_Builder_Module_Button::render 4.27.6 (default settings
// and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	let button_url = el.props.button_url;
	const button_text = _esc_attr(el, 'button_text', 'limited');
	const button_alignment = get_button_alignment(el);
	// Button Alignment.
	const button_alignments: string[] = [];
	if (button_alignment) button_alignments.push(`et_pb_button_alignment_${esc_attr(button_alignment)}`);
	const button_alignment_classes = button_alignments.join(' ');
	// Nothing to output if neither Button Text nor Button URL defined
	button_url = button_url.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
	if (button_text === '' && button_url === '') return '';
	// Background layout data attributes and class names.
	const data_background_layout = get_background_layout_attrs(el.props);
	add_classname(el, get_background_layout_class(el.props));
	// Module classnames
	remove_classname(el, 'et_pb_module');
	const button = render_button({
		button_id: module_id(el, false), button_classname: module_classname(el).split(' '), button_custom: el.props.custom_button, button_rel: el.props.button_rel,
		button_text, button_text_escaped: true, button_url, has_wrapper: false, url_new_window: el.props.url_new_window, multi_view_data: '', // render_attrs(): one view
	});
	const output = `<div class="et_pb_button_module_wrapper ${esc_attr(get_module_order_class(wp, el.slug) || '')}_wrapper ${esc_attr(button_alignment_classes)} et_pb_module "${data_background_layout}>\n\t\t\t\t${button}\n\t\t\t</div>`;
	// The transition (tablet and phone have the desktop one).
	set_style(wp, render_slug, { selector: '%%order_class%%, %%order_class%%:after', declaration: esc_html(get_transition_style(el, ['all'])) });
	return output;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_button', (wp, atts, content) => _render(wp, 'et_pb_button', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { button_text: null, button_url: null, url_new_window: ['on', 'off'], button_alignment: ['left', 'center', 'right'], custom_button: ['off'] },
	defaults: { button_url: '', button_rel: '', button_text: '', url_new_window: 'off', custom_button: 'off', button_alignment: '', background_layout: 'light', module_id: '' },
}), THEME);
