// ← wp-content/themes/Divi/includes/builder/module/ContactForm.php: ET_Builder_Module_Contact_Form, the Contact Form module;
// its fields (et_pb_contact_field) render first (ContactFormItem.ts), or the three default ones when it has none. Ported
// for the page being viewed, with its default settings and its main attributes (title, email, captcha on or off,
// submit_button_text, success_message, the Visual Builder's _unique_id, the spam service, redirect and title level): the
// form's nonce and captcha numbers are made per request. A spam provider account and a submitted form (sending the email) are
// not ported yet.
// ← wp-content/themes/Divi/includes/builder/module/type/WithSpamProtection.php: ET_Builder_Module_Type_WithSpamProtection
// (the base render: the module's spam service setting, kept in an option per set of attributes).
import { createHash } from 'node:crypto';
import type { WP } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { wp_nonce_field } from '../../../../../../wp-includes/functions';
import { get_option, update_option } from '../../../../../../wp-includes/option';
import { add_shortcode, do_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { serialize } from '../../../../../../php';
import { THEME } from '../../../theme';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, get_parallax_image_background, get_text_orientation_classname, module_classname, module_id,
	remove_classname, video_background, type Element, get_hover_value, set_style,
} from '../class-et-builder-element';
import { et_pb_process_header_level } from '../functions';
import { et_pb_multi_view_options, get_value, render_attrs, render_element, set_default_value } from './helpers/MultiViewOptions';
import { generate_responsive_css, get_property_values } from './helpers/ResponsiveOptions';
import { is_enabled as hover_is_enabled } from './helpers/HoverOptions';
import { contact_form_globals, render_count } from './ContactFormItem';

// @ports wp-content/themes/Divi/includes/builder/module/type/WithSpamProtection.php ET_Builder_Module_Type_WithSpamProtection::render 4.27.6
// (also the Email Optin's: it returns $this->_checksum)
export async function spam_protection_render(wp: WP, el: Element, attrs: ShortcodeAtts): Promise<string> {
	// A spam provider account (a reCAPTCHA site and secret key) enqueues Google's script on the page (ET_Core_API_Spam_ReCaptcha):
	// not ported yet; without one, the setting only adds the class (the form is checked as it is submitted).
	const options = await get_option(wp, 'et_core_api_spam_options', false) as { accounts?: Record<string, Record<string, { site_key?: unknown; secret_key?: unknown }>> } | false;
	const has_key = Object.values(options && typeof options === 'object' ? options.accounts ?? {} : {})
		.some(provider_accounts => Object.values(provider_accounts ?? {}).some(account => !!account?.site_key && !!account?.secret_key));
	if (has_key) throw new Error("BINA's spam provider accounts (the reCAPTCHA script, ET_Core_API_Spam_ReCaptcha) are not ported yet.");
	const checksum = createHash('md5').update(serialize(Object.fromEntries(attrs))).digest('hex');
	const name = `${el.slug}_${checksum}`;
	const use_spam_service = await get_option(wp, name, false);
	if ((el.props.use_spam_service ?? '') === 'on') {
		add_classname(el, 'et_pb_recaptcha_enabled');
		if (use_spam_service !== 'on') await update_option(wp, name, 'on');
	} else if (use_spam_service !== 'off') await update_option(wp, name, 'off');
	return checksum;
}

// @ports wp-content/themes/Divi/includes/builder/module/ContactForm.php ET_Builder_Module_Contact_Form::predefined_child_modules 4.27.6
const predefined_child_modules = () => `[et_pb_contact_field field_title="${esc_attr('Name')}" field_type="input" field_id="Name" required_mark="on" fullwidth_field="off" /]`
	+ `[et_pb_contact_field field_title="${esc_attr('Email Address')}" field_type="email" field_id="Email" required_mark="on" fullwidth_field="off" /]`
	+ `[et_pb_contact_field field_title="${esc_attr('Message')}" field_type="text" field_id="Message" required_mark="on" fullwidth_field="on" /]`;

// rand( 1, 15 )
const rand = () => 1 + Math.floor(Math.random() * 15);

// @ports wp-content/themes/Divi/includes/builder/module/ContactForm.php ET_Builder_Module_Contact_Form::render 4.27.6 (the
// page viewed, default settings and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	await spam_protection_render(wp, el, attrs);
	const g = contact_form_globals(wp);
	g.et_pb_half_width_counter = 0;
	const multi_view = et_pb_multi_view_options(el);
	set_default_value(multi_view, 'submit_button_text', 'Submit');
	const captcha = el.props.captcha;
	const title = await render_element(wp, multi_view, { tag: et_pb_process_header_level(el.props.title_level, 'h1'), content: '{{title}}', attrs: { class: 'et_pb_contact_main_title' } });
	const use_redirect = el.props.use_redirect, redirect_url = el.props.redirect_url;
	let success_message = _esc_attr(el, 'success_message');
	const use_spam_service = el.props.use_spam_service || 'off';
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// Form Field Text Color (and on Focus) - Radio Checked.
	generate_responsive_css(wp, get_property_values(el.props, 'form_field_text_color'), '%%order_class%% .input[type="radio"]:checked + label i:before', 'background-color', render_slug, '', 'color');
	if (hover_is_enabled('form_field_text_color', el.props)) {
		set_style(wp, render_slug, { selector: '%%order_class%% .input[type="radio"]:checked:hover + label i:before', declaration: `background-color: ${esc_html(get_hover_value(el, 'form_field_text_color') ?? '')};` });
	}
	generate_responsive_css(wp, get_property_values(el.props, 'form_field_focus_text_color'), '%%order_class%% .input[type="radio"]:checked:active + label i:before', 'background-color', render_slug, '', 'color');
	if (hover_is_enabled('form_field_focus_text_color', el.props)) {
		set_style(wp, render_slug, { selector: '%%order_class%% .input[type="radio"]:checked:active:hover + label i:before', declaration: `background-color: ${esc_html(get_hover_value(el, 'form_field_focus_text_color') ?? '')};` });
	}
	success_message = success_message !== '' ? success_message : esc_html('Thanks for contacting us');
	void success_message; // printed once a submitted form is sent (not ported yet)
	const et_pb_contact_form_num = render_count(wp, render_slug);
	g.et_pb_contact_form_num = et_pb_contact_form_num;
	let content = el.content;
	// A submitted form ($_POST['et_pb_contactform_submit_<n>']) is not ported yet; any other request shows the form.
	const type = wp.req?.headers.get('content-type') ?? '';
	if (wp.req?.method === 'POST' && /application\/x-www-form-urlencoded|multipart\/form-data/.test(type)) {
		const posted = await wp.req.clone().formData().catch(() => null);
		if (posted?.has(`et_pb_contactform_submit_${et_pb_contact_form_num}`)) throw new Error("BINA's contact form submissions are not ported yet.");
	}
	const et_error_message = '';
	const et_contact_error = true;
	// generate digits for captcha
	const et_pb_first_digit = rand(), et_pb_second_digit = rand();
	// Contact form should always have the ID. Use saved ID or generate automatically.
	const form_id = module_id(el, false) !== '' ? module_id(el, false) : `et_pb_contact_form_${et_pb_contact_form_num}`;
	const unique_id = el.props._unique_id ?? '';
	let form = '';
	const current_url = `${wp.url.protocol}//${wp.url.host}${wp.url.pathname}${wp.url.search}`;
	const et_pb_captcha = `\n\t\t\t<div class="et_pb_contact_right">\n\t\t\t\t<p class="clearfix">\n\t\t\t\t\t<span class="et_pb_contact_captcha_question">${esc_html(String(et_pb_first_digit))} + ${esc_html(String(et_pb_second_digit))}</span> = `
		+ `<input type="text" size="2" class="input et_pb_contact_captcha" data-first_digit="${et_pb_first_digit}" data-second_digit="${et_pb_second_digit}" value="" name="et_pb_contact_captcha_${et_pb_contact_form_num}" data-required_mark="required" autocomplete="off">\n\t\t\t\t</p>\n\t\t\t</div>`;
	// A form without fields gets the default ones, saved without a builder version (their settings migrations are not
	// ported yet: _render throws for them).
	if (content.trim() === '') content = await do_shortcode(wp, predefined_child_modules());
	if (et_contact_error) {
		const multi_view_data_attr = await render_attrs(wp, multi_view, { content: '{{submit_button_text}}' });
		form = `\n\t\t\t\t<div class="et_pb_contact">\n\t\t\t\t\t<form class="et_pb_contact_form clearfix" method="post" action="${esc_url(current_url)}">\n\t\t\t\t\t\t${content}\n`
			+ `\t\t\t\t\t\t<input type="hidden" value="et_contact_proccess" name="et_pb_contactform_submit_${et_pb_contact_form_num}"/>\n\t\t\t\t\t\t<div class="et_contact_bottom_container">\n`
			+ `\t\t\t\t\t\t\t${captcha === 'on' && use_spam_service === 'off' ? et_pb_captcha : ''}\n`
			+ `\t\t\t\t\t\t\t<button type="submit" name="et_builder_submit_button" class="et_pb_contact_submit et_pb_button"${''}${''}${''}${multi_view_data_attr}>${esc_html(get_value(multi_view, 'submit_button_text'))}</button>\n`
			+ `\t\t\t\t\t\t</div>\n\t\t\t\t\t\t${wp_nonce_field(wp, 'et-pb-contact-form-submit', `_wpnonce-et-pb-contact-form-submitted-${et_pb_contact_form_num}`, true)}\n\t\t\t\t\t</form>\n\t\t\t\t</div>`;
	}
	// Module classnames
	add_classname(el, ['et_pb_contact_form_container', 'clearfix', get_text_orientation_classname(el)]);
	// Remove automatically added classname
	remove_classname(el, render_slug);
	return `\n\t\t\t<div id="${esc_attr(form_id)}" class="${module_classname(el)}" data-form_unique_num="${et_pb_contact_form_num}" data-form_unique_id="${esc_attr(unique_id)}"`
		+ `${use_redirect === 'on' && redirect_url !== '' ? ` data-redirect_url="${esc_attr(redirect_url)}"` : ''}>\n\t\t\t\t${parallax_image_background}\n\t\t\t\t${video}\n`
		+ `\t\t\t\t${background_pattern(el)}\n\t\t\t\t${background_mask(el)}\n\t\t\t\t${title}\n\t\t\t\t<div class="et-pb-contact-message">${et_error_message}</div>\n\t\t\t\t${form}\n\t\t\t</div>\n\t\t\t`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_contact_form', (wp, atts, content) => _render(wp, 'et_pb_contact_form', atts, content ?? '', render, {
	is_structure_element: false,
	// (custom_message and recaptcha_min_score are read only as a form is submitted)
	allowed: {
		title: null, email: null, captcha: ['on', 'off'], submit_button_text: null, success_message: null, _unique_id: null, use_spam_service: ['on', 'off'], recaptcha_min_score: null,
		custom_message: null, use_redirect: ['on', 'off'], redirect_url: null, title_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
	},
	defaults: {
		captcha: 'on', email: '', title: '', custom_message: '', use_redirect: 'off', redirect_url: '', success_message: '', submit_button_text: '', title_level: 'h1',
		custom_button: 'off', use_spam_service: 'off', form_field_text_color: '', form_field_focus_text_color: '', text_orientation: '', module_id: '',
	},
}), THEME);
