// ← wp-content/themes/Divi/includes/builder/module/ContactFormItem.php: ET_Builder_Module_Contact_Form_Item, a Contact Form
// module's field (et_pb_contact_field). Ported with its default settings and its main attributes (field_id, field_title,
// an input, email or textarea field, required_mark, fullwidth_field, the length and symbol limits): no checkboxes, radio
// buttons or selects, conditional logic or field colors; the page is viewed (a submitted form is not ported yet).
import type { WP } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, builder_state, get_module_order_class, get_parallax_image_background, get_text_orientation_classname,
	module_classname, remove_classname, video_background, type Element,
} from '../class-et-builder-element';
import { generate_responsive_css, get_property_values } from './helpers/ResponsiveOptions';

// global $et_pb_half_width_counter, $et_pb_contact_form_num (the last Contact Form's number: its fields render before it).
export const contact_form_globals = (wp: WP) => builder_state(wp).globals as { et_pb_half_width_counter?: number; et_pb_contact_form_num?: number };

// ET_Builder_Element::render_count(): how many times the module rendered before (its order class's index).
export const render_count = (wp: WP, render_slug: string) => Number((get_module_order_class(wp, render_slug) || '_0').split('_').pop());

// @ports wp-content/themes/Divi/includes/builder/module/ContactFormItem.php ET_Builder_Module_Contact_Form_Item::_has_background 4.27.6
// (a field's background toggles: a child module's defaults are cleared, so none is on)
const _has_background = (el: Element) => ['background_enable_color', 'background_enable_image', 'background_enable_video_mp4', 'background_enable_video_webm',
	'background_enable_pattern_style', 'background_enable_mask_style'].some(name => el.props[name] === 'on');

// @ports wp-content/themes/Divi/includes/builder/module/ContactFormItem.php ET_Builder_Module_Contact_Form_Item::render 4.27.6
// (default settings and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const g = contact_form_globals(wp);
	const { field_title, field_type, required_mark, fullwidth_field, allowed_symbols } = el.props;
	let field_id = el.props.field_id;
	const count = render_count(wp, render_slug);
	const current_module_num = g.et_pb_contact_form_num === undefined ? 0 : g.et_pb_contact_form_num + 1;
	// A submitted form (its values printed back) is not ported yet; any other request shows the empty field.
	const type = wp.req?.headers.get('content-type') ?? '';
	if (wp.req?.method === 'POST' && /application\/x-www-form-urlencoded|multipart\/form-data/.test(type)) {
		const posted = await wp.req.clone().formData().catch(() => null);
		if (posted?.has(`et_pb_contactform_submit_${current_module_num}`)) throw new Error("BINA's contact form submissions are not ported yet.");
	}
	// The text colors (form_field_text_color is not ported yet: no values).
	if (attrs.get('form_field_text_color')) throw new Error("BINA's contact field text color is not ported yet.");
	// set a field ID.
	if (field_id === '') field_id = `field_${g.et_pb_contact_form_num ?? 0}_${count}`;
	field_id = field_id.toLowerCase();
	const video = video_background(el);
	const parallax_image_background = get_parallax_image_background(el);
	g.et_pb_half_width_counter ??= 0;
	// count fields to add the et_pb_contact_field_last properly
	if (fullwidth_field === 'off') g.et_pb_half_width_counter++;
	else g.et_pb_half_width_counter = 0;
	// Form Field Text Color (and on Focus) - Radio Checked: no values with default settings.
	generate_responsive_css(wp, get_property_values(el.props, 'form_field_text_color'), '%%order_class%%.et_pb_contact_field .input[type="radio"]:checked + label i:before', 'background-color', render_slug, '', 'color');
	generate_responsive_css(wp, get_property_values(el.props, 'form_field_focus_text_color'), '%%order_class%%.et_pb_contact_field .input[type="radio"]:checked:active + label i:before', 'background-color', render_slug, '', 'color');
	let pattern = '', title = '';
	let min_length = Number.parseInt(el.props.min_length, 10) || 0, max_length = Number.parseInt(el.props.max_length, 10) || 0;
	let max_length_attr = '', symbols_pattern = '.', length_pattern = '*';
	const symbols: Record<string, [string, string]> = {
		letters: ['[A-Za-z\\s\\-]', 'Only letters allowed.'], numbers: ['[0-9\\s\\-]', 'Only numbers allowed.'], alphanumeric: ['[\\w\\s\\-]', 'Only letters and numbers allowed.'],
	};
	if (symbols[allowed_symbols]) [symbols_pattern, title] = symbols[allowed_symbols];
	if (min_length !== 0 && max_length !== 0) {
		max_length = Math.max(min_length, max_length);
		min_length = Math.min(min_length, max_length);
		if (max_length > 0) max_length_attr = ` maxlength="${max_length}"`;
	}
	if (min_length !== 0 || max_length !== 0) {
		length_pattern = '{';
		if (min_length !== 0) {
			length_pattern += min_length;
			title += `Minimum length: ${min_length} characters. `;
		}
		if (max_length === 0) length_pattern += ',';
		if (min_length === 0) length_pattern += '0';
		if (max_length !== 0) {
			length_pattern += `,${max_length}`;
			title += `Maximum length: ${max_length} characters.`;
		}
		length_pattern += '}';
	}
	if (symbols_pattern !== '.' || length_pattern !== '*') pattern = ` pattern="${esc_attr(symbols_pattern)}${esc_attr(length_pattern)}"`;
	if (title !== '') title = ` title="${esc_attr(title)}"`;
	// Conditional logic: not ported yet (off).
	const conditional_logic_attr = '';
	const required = required_mark === 'off' ? 'not_required' : 'required';
	const multi_view_attrs = ''; // render_attrs(): one view
	let input_field = '';
	switch (field_type) {
		case 'text':
		case 'textarea':
			input_field = `<textarea name="et_pb_contact_${esc_attr(field_id)}_${current_module_num}" id="et_pb_contact_${esc_attr(field_id)}_${current_module_num}" class="et_pb_contact_message input" `
				+ `data-required_mark="${required}" data-field_type="${esc_attr(field_type)}" data-original_id="${esc_attr(field_id)}" placeholder="${esc_attr(field_title)}"${multi_view_attrs}>${''}</textarea>`;
			break;
		case 'input':
		case 'email':
			if (field_type === 'email') pattern = '';
			input_field = `<input type="text" id="et_pb_contact_${esc_attr(field_id)}_${current_module_num}" class="input" value="${''}" name="et_pb_contact_${esc_attr(field_id)}_${current_module_num}" `
				+ `data-required_mark="${required}" data-field_type="${esc_attr(field_type)}" data-original_id="${esc_attr(field_id)}" placeholder="${esc_attr(field_title)}"${pattern}${title}${max_length_attr}${multi_view_attrs}>`;
			break;
		default:
			throw new Error(`BINA's contact field type "${field_type}" is not ported yet.`);
	}
	// Module classnames
	add_classname(el, [get_text_orientation_classname(el)]);
	if (fullwidth_field === 'off') add_classname(el, 'et_pb_contact_field_half');
	if (g.et_pb_half_width_counter % 2 === 0) add_classname(el, 'et_pb_contact_field_last');
	if (el.props.hidden === 'on') add_classname(el, 'et_pb_contact_field--hidden');
	if (_has_background(el)) add_classname(el, 'has-background');
	// Remove automatically added classname
	remove_classname(el, 'et_pb_module');
	return `<p class="${module_classname(el)}"${conditional_logic_attr} data-id="${esc_attr(field_id)}" data-type="${field_type}">\n\t\t\t\t${parallax_image_background}\n\t\t\t\t${video}\n`
		+ `\t\t\t\t${background_pattern(el)}\n\t\t\t\t${background_mask(el)}\n`
		+ `\t\t\t\t<label for="et_pb_contact_${esc_attr(field_id)}_${current_module_num}" class="et_pb_contact_form_label"${multi_view_attrs}>${esc_html(field_title)}</label>\n\t\t\t\t${input_field}\n\t\t\t</p>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_contact_field', (wp, atts, content) => _render(wp, 'et_pb_contact_field', atts, content ?? '', render, {
	is_structure_element: false, child: true,
	allowed: {
		field_id: null, field_title: null, field_type: ['input', 'email', 'text'], required_mark: ['on', 'off'], fullwidth_field: ['on', 'off'], min_length: null, max_length: null,
		allowed_symbols: ['all', 'letters', 'numbers', 'alphanumeric'],
	},
	defaults: {
		field_id: '', field_title: 'New Field', field_type: 'input', checkbox_checked: 'off', min_length: '0', max_length: '0', allowed_symbols: 'all', required_mark: 'on',
		fullwidth_field: 'off', conditional_logic: 'off', conditional_logic_relation: 'off', form_field_text_color: '', form_field_focus_text_color: '', text_orientation: '',
		module_id: '',
	},
}), THEME);
