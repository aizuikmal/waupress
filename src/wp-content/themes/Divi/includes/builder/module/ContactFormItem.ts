// ← wp-content/themes/Divi/includes/builder/module/ContactFormItem.php: ET_Builder_Module_Contact_Form_Item, a Contact Form
// module's field (et_pb_contact_field). Ported with its default settings and its main attributes (field_id, field_title,
// an input, email, textarea, checkbox, radio or select field and its options, required_mark, fullwidth_field, the length
// and symbol limits, the conditional logic): the page is viewed (a submitted form is not ported yet). Also the Email Optin's
// custom fields (et_pb_signup_custom_field, one of its additional shortcode slugs: ET_Builder_Module_Signup_Item does not render).
import type { WP } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { esc_url, wp_strip_all_tags } from '../../../../../../wp-includes/formatting';
import { wp_json_encode } from '../../../../../../wp-includes/functions';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, builder_state, get_module_order_class, get_parallax_image_background, get_text_orientation_classname,
	module_classname, remove_classname, video_background, type Element, generate_styles, get_hover_value, set_style,
} from '../class-et-builder-element';
import { generate_responsive_css, get_property_values } from './helpers/ResponsiveOptions';
import { et_pb_multi_view_options, render_attrs } from './helpers/MultiViewOptions';
import { is_enabled as hover_is_enabled } from './helpers/HoverOptions';

// global $et_pb_half_width_counter, $et_pb_contact_form_num (the last Contact Form's number: its fields render before it).
export const contact_form_globals = (wp: WP) => builder_state(wp).globals as { et_pb_half_width_counter?: number; et_pb_contact_form_num?: number };

// ET_Builder_Element::render_count(): how many times the module rendered before (its order class's index).
export const render_count = (wp: WP, render_slug: string) => Number((get_module_order_class(wp, render_slug) || '_0').split('_').pop());

// @ports wp-content/themes/Divi/includes/builder/module/ContactFormItem.php ET_Builder_Module_Contact_Form_Item::_has_background 4.27.6
// (a field's background toggles: a child module's defaults are cleared, so none is on)
const _has_background = (el: Element) => ['background_enable_color', 'background_enable_image', 'background_enable_video_mp4', 'background_enable_video_webm',
	'background_enable_pattern_style', 'background_enable_mask_style'].some(name => el.props[name] === 'on');

// A sortable list's options: json_decode() of the value with its &#91; and &#93; back as brackets, iterated as PHP's foreach
// (an array's indexes, an object's keys); a value that is not JSON gives none.
type ListOption = { value?: unknown; checked?: unknown; id?: unknown; dragID?: unknown; link_url?: unknown; link_text?: unknown };
function json_options(value: string): [string, ListOption][] {
	let decoded: unknown;
	try { decoded = JSON.parse(value.replaceAll('&#91;', '[').replaceAll('&#93;', ']')); } catch { return []; }
	if (!decoded || typeof decoded !== 'object') return [];
	return Object.entries(decoded as Record<string, unknown>).map(([index, option]) => [index, (option && typeof option === 'object' ? option : {}) as ListOption]);
}
const isset = (v: unknown) => v !== undefined && v !== null;
// trim() of a decoded JSON value (a number or boolean as PHP's string conversion).
const php_trim_value = (v: unknown) => (v === true ? '1' : v === false || v === null ? '' : String(v)).replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
// PHP's empty() of a string or a decoded JSON value.
const php_empty = (v: unknown) => v === undefined || v === null || v === false || v === '' || v === '0' || v === 0;

// @ports wp-content/themes/Divi/includes/builder/module/ContactFormItem.php ET_Builder_Module_Contact_Form_Item::render 4.27.6
// (default settings and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const g = contact_form_globals(wp);
	const { field_type, required_mark, fullwidth_field, allowed_symbols, checkbox_checked, radio_options, select_options } = el.props;
	let { field_title, checkbox_options } = el.props;
	const booleancheckbox_options = (el.props.booleancheckbox_options as string | undefined) ?? false;
	let field_id = el.props.field_id;
	const count = render_count(wp, render_slug);
	const current_module_num = g.et_pb_contact_form_num === undefined ? 0 : g.et_pb_contact_form_num + 1;
	// A submitted form (its values printed back) is not ported yet; any other request shows the empty field.
	const type = wp.req?.headers.get('content-type') ?? '';
	if (wp.req?.method === 'POST' && /application\/x-www-form-urlencoded|multipart\/form-data/.test(type)) {
		const posted = await wp.req.clone().formData().catch(() => null);
		if (posted?.has(`et_pb_contactform_submit_${current_module_num}`)) throw new Error("BINA's contact form submissions are not ported yet.");
	}
	if (attrs.get('form_field_text_color')) {
		await generate_styles(wp, el, { type: 'color', render_slug, base_attr_name: 'form_field_text_color', css_property: 'color', selector: '%%order_class%% .input + label, %%order_class%% .input + label i:before', important: true });
	}
	// set a field ID.
	if (field_id === '') field_id = `field_${g.et_pb_contact_form_num ?? 0}_${count}`;
	if (render_slug === 'et_pb_signup_custom_field') add_classname(el, 'et_pb_newsletter_field');
	else field_id = field_id.toLowerCase();
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	g.et_pb_half_width_counter ??= 0;
	// count fields to add the et_pb_contact_field_last properly
	if (fullwidth_field === 'off') g.et_pb_half_width_counter++;
	else g.et_pb_half_width_counter = 0;
	// Form Field Text Color (and on Focus) - Radio Checked.
	generate_responsive_css(wp, get_property_values(el.props, 'form_field_text_color'), '%%order_class%%.et_pb_contact_field .input[type="radio"]:checked + label i:before', 'background-color', render_slug, '', 'color');
	if (hover_is_enabled('form_field_text_color', el.props)) {
		set_style(wp, render_slug, { selector: '%%order_class%%.et_pb_contact_field .input[type="radio"]:checked:hover + label i:before', declaration: `background-color: ${esc_html(get_hover_value(el, 'form_field_text_color') ?? '')};` });
	}
	generate_responsive_css(wp, get_property_values(el.props, 'form_field_focus_text_color'), '%%order_class%%.et_pb_contact_field .input[type="radio"]:checked:active + label i:before', 'background-color', render_slug, '', 'color');
	if (hover_is_enabled('form_field_focus_text_color', el.props)) {
		set_style(wp, render_slug, { selector: '%%order_class%%.et_pb_contact_field .input[type="radio"]:checked:active:hover + label i:before', declaration: `background-color: ${esc_html(get_hover_value(el, 'form_field_focus_text_color') ?? '')};` });
	}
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
	let conditional_logic_attr = '';
	const { conditional_logic, conditional_logic_relation } = el.props;
	const conditional_logic_rules = el.props.conditional_logic_rules ?? '';
	if (conditional_logic === 'on' && !php_empty(conditional_logic_rules)) {
		let condition_rows: unknown, decoded = true;
		try { condition_rows = JSON.parse(conditional_logic_rules.replaceAll('&#91;', '[').replaceAll('&#93;', ']')); } catch { decoded = false; }
		// Ensure the JSON has been decoded successfully without any errors.
		if (decoded) {
			const ruleset: unknown[][] = [];
			// (foreach over an array's items or an object's properties; each row read as an object: a missing property is null)
			for (const condition_row of condition_rows !== null && typeof condition_rows === 'object' ? Object.values(condition_rows as object) : []) {
				const row = (condition_row && typeof condition_row === 'object' ? condition_row : {}) as Record<string, unknown>;
				const condition_value = isset(row.value) ? row.value : '';
				ruleset.push([row.field ?? null, row.condition ?? null, php_trim_value(condition_value)]);
			}
			if (ruleset.length) {
				const json = wp_json_encode(ruleset);
				const relation = conditional_logic_relation === 'off' ? 'any' : 'all';
				conditional_logic_attr = ` data-conditional-logic="${esc_attr(json)}" data-conditional-relation="${relation}"`;
			}
		}
	}
	const required = required_mark === 'off' ? 'not_required' : 'required';
	const multi_view = et_pb_multi_view_options(el);
	const placeholder_multi_view_attrs = await render_attrs(wp, multi_view, { attrs: { placeholder: '{{field_title}}' } });
	let input_field = '';
	switch (field_type) {
		case 'text':
		case 'textarea':
			input_field = `<textarea name="et_pb_contact_${esc_attr(field_id)}_${current_module_num}" id="et_pb_contact_${esc_attr(field_id)}_${current_module_num}" class="et_pb_contact_message input" `
				+ `data-required_mark="${required}" data-field_type="${esc_attr(field_type)}" data-original_id="${esc_attr(field_id)}" placeholder="${esc_attr(field_title)}"${placeholder_multi_view_attrs}>${''}</textarea>`;
			break;
		case 'input':
		case 'email':
			if (field_type === 'email') pattern = '';
			input_field = `<input type="text" id="et_pb_contact_${esc_attr(field_id)}_${current_module_num}" class="input" value="${''}" name="et_pb_contact_${esc_attr(field_id)}_${current_module_num}" `
				+ `data-required_mark="${required}" data-field_type="${esc_attr(field_type)}" data-original_id="${esc_attr(field_id)}" placeholder="${esc_attr(field_title)}"${pattern}${title}${max_length_attr}${placeholder_multi_view_attrs}>`;
			break;
		case 'checkbox': {
			input_field = '';
			if (php_empty(checkbox_options)) {
				const is_checked = !php_empty(checkbox_checked) && checkbox_checked === 'on';
				checkbox_options = `[{"value":"${esc_attr(field_title)}","checked":${is_checked ? 1 : 0}}]`;
				field_title = '';
			}
			for (const [index, option] of json_options(checkbox_options)) {
				const is_checked = option.checked === 1;
				let option_value = wp_strip_all_tags(String(option.value ?? ''));
				const drag_id = isset(option.dragID) ? String(option.dragID) : '';
				const option_id = ` data-id="${esc_attr(isset(option.id) ? String(option.id) : drag_id)}"`;
				const option_label = wp_strip_all_tags(String(option.value ?? ''));
				let option_link = '';
				if (!php_empty(option.link_url)) {
					const link_text = isset(option.link_text) ? String(option.link_text) : '';
					option_link = ` <a href="${esc_url(String(option.link_url))}" target="_blank">${esc_html(link_text)}</a>`;
				}
				// The required field needs a value, use link information if the option value is empty
				if (required_mark !== 'off' && php_empty(option_value) && !php_empty(option_link)) {
					option_value = isset(option.link_text) && !php_empty(option.link_text) ? esc_html(String(option.link_text)) : esc_url(String(option.link_url));
				}
				input_field += `<span class="et_pb_contact_field_checkbox">
							<input type="checkbox" id="et_pb_contact_${esc_attr(field_id)}_${count}_${esc_attr(index)}" class="input" value="${esc_attr(option_value)}"${is_checked ? ' checked="checked"' : ''}${option_id}>
							<label for="et_pb_contact_${esc_attr(field_id)}_${count}_${esc_attr(index)}"><i></i>${option_label}${option_link}</label>
						</span>`;
			}
			input_field = `<input class="et_pb_checkbox_handle" type="hidden" name="et_pb_contact_${esc_attr(field_id)}_${current_module_num}" data-required_mark="${required}" data-field_type="${esc_attr(field_type)}" data-original_id="${esc_attr(field_id)}">
					<span class="et_pb_contact_field_options_wrapper">
						<span class="et_pb_contact_field_options_title"${await render_attrs(wp, multi_view, { content: '{{field_title}}' })}>${esc_html(field_title)}</span>
						<span class="et_pb_contact_field_options_list">${input_field}</span>
					</span>`;
			break;
		}
		case 'booleancheckbox': {
			if (booleancheckbox_options === false) throw new Error("BINA's boolean checkbox contact field without options is not ported yet.");
			const option = json_options(booleancheckbox_options)[0]?.[1];
			if (!option) throw new Error("BINA's boolean checkbox contact field without options is not ported yet.");
			const is_checked = option.checked === 1;
			const option_value = wp_strip_all_tags(String(option.value ?? ''));
			const drag_id = isset(option.dragID) ? String(option.dragID) : '';
			const option_id = ` data-id="${esc_attr(isset(option.id) ? String(option.id) : drag_id)}"`;
			input_field = `<input type="checkbox" id="et_pb_contact_${esc_attr(field_id)}_${count}_${esc_attr('0')}" class="input" value="${esc_attr(option_value)}"${is_checked ? ' checked="checked"' : ''}${option_id}>
					<label for="et_pb_contact_${esc_attr(field_id)}_${count}_${esc_attr('0')}"><i></i><span class="et_pb_contact_field_options_title">${esc_html(field_title)}</span></label>`;
			input_field = `<input class="et_pb_checkbox_handle" type="hidden" name="et_pb_contact_${esc_attr(field_id)}_${current_module_num}" data-required_mark="${required}" data-field_type="${esc_attr(field_type)}" data-original_id="${esc_attr(field_id)}">
					<span class="et_pb_contact_field_options_wrapper">
						${input_field}
						${await render_attrs(wp, multi_view, { content: '{{field_title}}' })}
					</span>`;
			break;
		}
		case 'radio': {
			input_field = '';
			if (!php_empty(radio_options)) {
				for (const [index, option] of json_options(radio_options)) {
					const is_checked = isset(option.checked) && option.checked === 1;
					const drag_id = isset(option.dragID) ? String(option.dragID) : '';
					const option_id = ` data-id="${esc_attr(isset(option.id) ? String(option.id) : drag_id)}"`;
					let option_link = '';
					if (!php_empty(option.link_url)) {
						const link_text = isset(option.link_text) ? String(option.link_text) : '';
						option_link = ` <a href="${esc_url(String(option.link_url))}" target="_blank">${esc_html(link_text)}</a>`;
					}
					const value = esc_attr(wp_strip_all_tags(isset(option.value) ? String(option.value) : ''));
					input_field += `<span class="et_pb_contact_field_radio">
								<input type="radio" id="et_pb_contact_${esc_attr(field_id)}_${current_module_num}_${count}_${esc_attr(index)}" class="input" value="${value}" name="et_pb_contact_${esc_attr(field_id)}_${current_module_num}" data-required_mark="${required}" data-field_type="${esc_attr(field_type)}" data-original_id="${esc_attr(field_id)}" ${is_checked ? " checked='checked'" : ''}${option_id}>
								<label for="et_pb_contact_${esc_attr(field_id)}_${current_module_num}_${count}_${esc_attr(index)}"><i></i>${value}${option_link}</label>
							</span>`;
				}
			} else {
				input_field += esc_html('No options added.');
			}
			input_field = `<span class="et_pb_contact_field_options_wrapper">
						<span class="et_pb_contact_field_options_title"${await render_attrs(wp, multi_view, { content: '{{field_title}}' })}>${esc_html(field_title)}</span>
						<span class="et_pb_contact_field_options_list">${input_field}</span>
					</span>`;
			break;
		}
		case 'select': {
			let options = `<option value=""${await render_attrs(wp, multi_view, { content: '{{field_title}}' })}>${esc_html(field_title)}</option>`;
			if (!php_empty(select_options)) {
				for (const [, option] of json_options(select_options)) {
					const option_id = isset(option.id) ? ` data-id="${esc_attr(String(option.id))}"` : '';
					options += `<option value="${esc_attr(wp_strip_all_tags(String(option.value ?? '')))}"${option_id}>${wp_strip_all_tags(String(option.value ?? ''))}</option>`;
				}
			}
			input_field = `<select id="et_pb_contact_${esc_attr(field_id)}_${current_module_num}" class="et_pb_contact_select input" name="et_pb_contact_${esc_attr(field_id)}_${current_module_num}" data-required_mark="${required}" data-field_type="${esc_attr(field_type)}" data-original_id="${esc_attr(field_id)}">
						${options}
					</select>`;
			break;
		}
		case 'none':
			// (an Email Optin custom field's default type: no case prints a field for it)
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
		+ `\t\t\t\t<label for="et_pb_contact_${esc_attr(field_id)}_${current_module_num}" class="et_pb_contact_form_label"${await render_attrs(wp, multi_view, { content: '{{field_title}}' })}>${esc_html(field_title)}</label>\n\t\t\t\t${input_field}\n\t\t\t</p>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_contact_field', (wp, atts, content) => _render(wp, 'et_pb_contact_field', atts, content ?? '', render, {
	is_structure_element: false, child: true,
	allowed: {
		field_id: null, field_title: null, field_type: ['input', 'email', 'text', 'checkbox', 'radio', 'select', 'booleancheckbox'], checkbox_checked: ['on', 'off'], checkbox_options: null,
		radio_options: null, select_options: null, booleancheckbox_options: null, required_mark: ['on', 'off'], fullwidth_field: ['on', 'off'], min_length: null, max_length: null,
		allowed_symbols: ['all', 'letters', 'numbers', 'alphanumeric'], conditional_logic: ['on', 'off'], conditional_logic_relation: ['on', 'off'], conditional_logic_rules: null,
	},
	defaults: {
		field_id: '', field_title: 'New Field', field_type: 'input', checkbox_checked: 'off', checkbox_options: '', radio_options: '', select_options: '', min_length: '0', max_length: '0', allowed_symbols: 'all', required_mark: 'on',
		fullwidth_field: 'off', conditional_logic: 'off', conditional_logic_relation: 'off', conditional_logic_rules: '', form_field_text_color: '', form_field_focus_text_color: '', text_orientation: '',
		module_id: '',
	},
}), THEME);

// $additional_shortcode_slugs: the Email Optin's custom fields render as contact fields, with the Signup Item's defaults merged
// over the contact field's (resolve_conditional_defaults: an Optin's fullwidth_field follows its parent:layout).
add_shortcode('et_pb_signup_custom_field', (wp, atts, content) => _render(wp, 'et_pb_signup_custom_field', atts, content ?? '', render, {
	is_structure_element: false, child: true, slug: 'et_pb_contact_field',
	allowed: {
		field_id: null, field_title: null, field_type: ['input', 'email', 'text', 'none'], required_mark: ['on', 'off'], fullwidth_field: ['on', 'off'], min_length: null, max_length: null,
		allowed_symbols: ['all', 'letters', 'numbers', 'alphanumeric'], predefined_field: ['none'],
	},
	defaults: { module_id: '' },
}), THEME);
