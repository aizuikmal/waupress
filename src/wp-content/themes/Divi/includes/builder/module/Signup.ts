// ← wp-content/themes/Divi/includes/builder/module/Signup.php: ET_Builder_Module_Signup, the Email Optin module: a title and
// description beside the subscribe form of a mailing list provider (its custom fields, et_pb_signup_custom_field, render as
// contact fields: ContactFormItem.ts). Ported with its default settings and its main attributes (the provider and its list,
// the name / email fields and their widths, custom fields, the success message or redirect, title, description, footer,
// button text): the form prints as PHP prints it, with the provider accounts the site has (none here: the account
// name comes from the list's value). Subscribing (the et_pb_submit_subscribe_form ajax call and the providers' APIs), spam
// services and a redirect passing the visitor's IP address are not ported yet.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { get_locale } from '../../../../../../wp-includes/l10n';
import { get_option } from '../../../../../../wp-includes/option';
import { apply_filters } from '../../../../../../wp-includes/plugin';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, builder_state, et_pb_process_font_icon, get_parallax_image_background, get_rel_attributes,
	get_text_orientation_classname, module_classname, module_id, php_html_entity_decode, remove_classname, set_style, video_background, type Element,
} from '../class-et-builder-element';
import { et_builder_accent_color, et_pb_process_header_level } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, has_value, render_attrs, render_element, type FilterArgs, type MultiView } from './helpers/MultiViewOptions';
import { get_property_values } from './helpers/ResponsiveOptions';
import { spam_protection_render } from './ContactForm';

// The providers whose forms have a single Name field (their classes' $name_field_only: AWeber, Campaign Monitor, ConvertKit,
// GetResponse).
const NAME_FIELD_ONLY = ['aweber', 'campaign_monitor', 'convertkit', 'getresponse'];
const PROVIDERS = ['activecampaign', 'aweber', 'campaign_monitor', 'constant_contact', 'convertkit', 'emma', 'feedblitz', 'feedburner', 'fluentcrm', 'getresponse',
	'hubspot', 'icontact', 'infusionsoft', 'madmimi', 'mailchimp', 'mailerlite', 'mailpoet', 'mailster', 'ontraport', 'salesforce', 'sendinblue'];

// @ports wp-content/themes/Divi/core/components/api/email/Provider.php ET_Core_API_Email_Provider::get_accounts 4.27.6
async function get_accounts(wp: WP): Promise<Record<string, Record<string, { lists?: Record<string, unknown> }>>> {
	const options = await get_option(wp, 'et_core_api_email_options');
	const accounts = options && typeof options === 'object' ? (options as { accounts?: unknown }).accounts : undefined;
	return accounts && typeof accounts === 'object' ? accounts as Record<string, Record<string, { lists?: Record<string, unknown> }>> : {};
}

// @ports wp-content/themes/Divi/includes/builder/module/Signup.php ET_Builder_Module_Signup::get_account_name_for_list_id 4.27.6
async function get_account_name_for_list_id(wp: WP, provider_slug: string, list_id: string): Promise<string> {
	const all_accounts = await get_accounts(wp);
	let result = '';
	if (!all_accounts[provider_slug]) return result;
	for (const [account_name, account_details] of Object.entries(all_accounts[provider_slug])) {
		const list = account_details?.lists?.[list_id];
		if (list && list !== '0') { result = account_name; break; }
	}
	return result;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_multiple_checkboxes_field_value 4.27.6
function process_multiple_checkboxes_field_value(value_map: string[], value: string): string {
	const result: string[] = [];
	let index = 0;
	for (const checkbox_value of value.split('|')) {
		if (checkbox_value === 'on') result.push(value_map[index]);
		index++;
	}
	return result.join('|');
}

// @ports wp-content/themes/Divi/core/components/data/init.php et_html_attr 4.27.6
const et_html_attr = (name: string, value: string, space_before = true) => { const result = ` ${esc_attr(name)}="${esc_attr(value)}"`; return space_before ? result : result.trim(); };

// @ports wp-content/themes/Divi/includes/builder/module/Signup.php ET_Builder_Module_Signup::multi_view_filter_value 4.27.6
function filter_value(raw_value: string, args: FilterArgs, mv: MultiView): string {
	const name = args.name ?? '';
	if (args.context === 'content' && raw_value && raw_value !== '0' && name === 'title') return _esc_attr(mv.el, 'title', 'none', raw_value);
	if (raw_value && raw_value !== '0' && ['description', 'footer_content'].includes(name)) {
		raw_value = raw_value.replace(/^[\w]?<\/p>/gmi, '');
		raw_value = raw_value.replace(/<p>$/gmi, '');
	}
	return raw_value;
}

// @ports wp-content/themes/Divi/includes/builder/module/Signup.php ET_Builder_Module_Signup::get_form_field_html 4.27.6 (the
// et_pb_signup_form_field_html_* filters run)
async function get_form_field_html(wp: WP, el: Element, checksum: string, field: string, single_name_field = false): Promise<string> {
	let html = '';
	// A name, last name or email field: its label, width class (per device) and input.
	const text_field = (label: string, fullwidth_prop: string, id: string) => {
		const fullwidth = (el.props[fullwidth_prop] ?? 'on') === 'on';
		const fullwidth_values = get_property_values(el.props, fullwidth_prop, 'on', true);
		return `
					<p class="et_pb_newsletter_field${fullwidth ? ' et_pb_contact_field_last' : ' et_pb_contact_field_half'}${fullwidth_values.tablet === 'on' ? ' et_pb_contact_field_last_tablet' : ' et_pb_contact_field_half_tablet'}${fullwidth_values.phone === 'on' ? ' et_pb_contact_field_last_phone' : ' et_pb_contact_field_half_phone'}">
						<label class="et_pb_contact_form_label" for="${id}" style="display: none;">${esc_html(label)}</label>
						<input id="${id}" class="input" type="text" placeholder="${esc_attr(label)}" name="${id}">
					</p>`;
	};
	switch (field) {
		case 'name':
			html = text_field(single_name_field ? 'Name' : 'First Name', single_name_field ? 'name_fullwidth' : 'first_name_fullwidth', 'et_pb_signup_firstname');
			break;
		case 'last_name':
			html = text_field('Last Name', 'last_name_fullwidth', 'et_pb_signup_lastname');
			break;
		case 'email':
			html = text_field('Email', 'email_fullwidth', 'et_pb_signup_email');
			break;
		case 'submit_button': {
			const custom_icon_values = get_property_values(el.props, 'button_icon');
			const button_icon = custom_icon_values.desktop !== '' && el.props.custom_button === 'on';
			const button_icon_tablet = custom_icon_values.tablet !== '' && el.props.custom_button === 'on';
			const button_icon_phone = custom_icon_values.phone !== '' && el.props.custom_button === 'on';
			const icon_attr = button_icon ? php_html_entity_decode(await et_pb_process_font_icon(wp, custom_icon_values.desktop)) : '';
			const icon_attr_tablet = button_icon_tablet ? php_html_entity_decode(await et_pb_process_font_icon(wp, custom_icon_values.tablet)) : '';
			const icon_attr_phone = button_icon_phone ? php_html_entity_decode(await et_pb_process_font_icon(wp, custom_icon_values.phone)) : '';
			const button_text = await render_element(wp, et_pb_multi_view_options(el, filter_value), { content: '{{button_text}}', attrs: { class: 'et_pb_newsletter_button_text' } });
			html = `
					<p class="et_pb_newsletter_button_wrap">
						<a class="et_pb_newsletter_button et_pb_button" href="#"${get_rel_attributes(el.props.button_rel ?? '')} data-icon="${esc_attr(icon_attr)}"${icon_attr_tablet !== '' ? ` data-icon-tablet="${esc_attr(icon_attr_tablet)}"` : ''}${icon_attr_phone !== '' ? ` data-icon-phone="${esc_attr(icon_attr_phone)}"` : ''}>
							<span class="et_subscribe_loader"></span>
							${button_text}
						</a>
					</p>`;
			break;
		}
		case 'hidden': {
			const provider = el.props.provider;
			if (provider === 'feedburner') {
				html = `
						<input type="hidden" value="${esc_attr(el.props.feedburner_uri)}" name="uri" />
						<input type="hidden" name="loc" value="${esc_attr(get_locale())}" />`;
			} else {
				let list = el.props[`${provider}_list`] ?? '';
				const ip_address = el.props.ip_address === 'on' ? 'true' : 'false';
				let account_name: string;
				if (list.includes('|')) {
					const exploded = list.split('|');
					list = exploded.pop()!; // Pops the last index as the list id.
					account_name = exploded.join('|'); // Rebuild the rest array as the account name, in case there is a vertical line `|` in the account name and it was exploded.
				} else {
					account_name = await get_account_name_for_list_id(wp, provider, list);
				}
				html = `
						<input type="hidden" value="${esc_attr(provider)}" name="et_pb_signup_provider" />
						<input type="hidden" value="${esc_attr(list)}" name="et_pb_signup_list_id" />
						<input type="hidden" value="${esc_attr(account_name)}" name="et_pb_signup_account_name" />
						<input type="hidden" value="${esc_attr(ip_address)}" name="et_pb_signup_ip_address" />`;
			}
			html += `<input type="hidden" value="${checksum}" name="et_pb_signup_checksum" />`;
			break;
		}
	}
	return apply_filters(wp, `et_pb_signup_form_field_html_${field}`, html, single_name_field);
}

// @ports wp-content/themes/Divi/includes/builder/module/Signup.php ET_Builder_Module_Signup::render 4.27.6 (default settings and the
// main attributes: see the top of this file)
// @ports wp-content/themes/Divi/includes/builder/module/Signup.php ET_Builder_Module_Signup::providers 4.27.6 (the provider's
// name_field_only flag)
async function render(wp: WP, el: Element, attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	// parent::render(): the spam service setting, and $this->_checksum.
	const checksum = await spam_protection_render(wp, el, attrs);
	(builder_state(wp).globals as { et_pb_half_width_counter?: number }).et_pb_half_width_counter = 0;
	const multi_view = et_pb_multi_view_options(el, filter_value);
	const title = await render_element(wp, multi_view, { tag: et_pb_process_header_level(el.props.header_level, 'h2'), content: '{{title}}', attrs: { class: 'et_pb_module_header' }, required: 'title' });
	const { use_background_color, provider, form_field_text_color, success_action, success_message, use_focus_border_color, use_custom_fields } = el.props;
	const list = provider !== 'feedburner' ? el.props[`${provider}_list`] ?? '' : null; // (feedburner: array())
	let success_redirect_url = el.props.success_redirect_url, success_redirect_query = el.props.success_redirect_query;
	let name_field = false, first_name_field = false, last_name_field = false;
	if (provider !== 'feedburner') {
		const name_field_only = NAME_FIELD_ONLY.includes(provider);
		name_field = el.props[name_field_only ? 'name_field_only' : 'name_field'] === 'on';
		first_name_field = el.props.first_name_field === 'on' && !name_field_only;
		last_name_field = el.props.last_name_field === 'on' && !name_field_only;
	}
	// Apply text color on background color of radio button.
	if (form_field_text_color !== '') {
		set_style(wp, render_slug, { selector: '%%order_class%% .et_pb_newsletter_form p .input[type="radio"] + label i:before', declaration: `background-color: ${esc_html(form_field_text_color)}${''};` });
	}
	if (el.props.layout) add_classname(el, `et_pb_newsletter_layout_${el.props.layout}`);
	if (success_action === 'message' || !success_redirect_url || success_redirect_url === '0') success_redirect_url = success_redirect_query = '';
	if (success_action === 'redirect' && success_redirect_url && success_redirect_url !== '0') {
		success_redirect_url = et_html_attr('data-redirect_url', esc_url(success_redirect_url));
		if (success_redirect_query && success_redirect_query !== '0') {
			const value_map = ['name', 'last_name', 'email', 'ip_address', 'css_id'];
			success_redirect_query = et_html_attr('data-redirect_query', process_multiple_checkboxes_field_value(value_map, success_redirect_query));
			if (success_redirect_query.includes('ip_address')) throw new Error("BINA's Email Optin redirect passing the visitor's IP address (et_core_get_ip_address) is not ported yet.");
		} else {
			success_redirect_query = '';
		}
	}
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	let form = '';
	const list_selected = list === null || !['', 'none'].includes(list);
	const field_html = (field: string, single_name_field = false) => get_form_field_html(wp, el, checksum, field, single_name_field);
	if (list_selected && provider === 'feedburner') {
		form = `
				<div class="et_pb_newsletter_form et_pb_feedburner_form">
					<form action="https://feedburner.google.com/fb/a/mailverify" method="post" target="popupwindow">
						${await field_html('email')}
						${await field_html('submit_button')}
						${await field_html('hidden')}
					</form>
				</div>`;
	} else if (list_selected) {
		let name_field_html = '', last_name_field_html = '';
		if (first_name_field || name_field) name_field_html = await field_html('name', name_field);
		if (last_name_field && !name_field) last_name_field_html = await field_html('last_name');
		const footer_content = await render_element(wp, multi_view, { tag: 'div', content: '{{footer_content}}', attrs: { class: 'et_pb_newsletter_footer' } });
		const email = await field_html('email');
		const submit_button = await field_html('submit_button');
		const hidden = await field_html('hidden');
		form = `
				<div class="et_pb_newsletter_form">
					<form method="post"${use_custom_fields === 'on' ? ' class="et_pb_newsletter_custom_fields"' : ''}>
						<div class="et_pb_newsletter_result et_pb_newsletter_error"></div>
						<div class="et_pb_newsletter_result et_pb_newsletter_success">
							<h2>${esc_html(success_message)}</h2>
						</div>
						<div class="et_pb_newsletter_fields">
							${name_field_html}
							${last_name_field_html}
							${email}
							${use_custom_fields === 'on' ? el.content : ''}
							${submit_button}
							${footer_content}
						</div>
						${hidden}
					</form>
				</div>`;
	}
	// Background layout data attributes.
	const data_background_layout = get_background_layout_attrs(el.props);
	// Module classnames
	add_classname(el, ['et_pb_newsletter', 'et_pb_subscribe', 'clearfix', get_text_orientation_classname(el)]);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	if (use_background_color !== 'on') add_classname(el, 'et_pb_no_bg');
	if (use_focus_border_color === 'on') add_classname(el, 'et_pb_with_focus_border');
	if (!has_value(multi_view, 'title')) add_classname(el, 'et_pb_newsletter_description_no_title');
	if (!has_value(multi_view, 'description')) add_classname(el, 'et_pb_newsletter_description_no_content');
	// Remove automatically added classnames
	remove_classname(el, render_slug);
	const description = await render_element(wp, multi_view, { tag: 'div', content: '{{description}}' });
	const content_wrapper = await render_element(wp, multi_view, {
		tag: 'div', content: `${title}${description}`, attrs: { class: 'et_pb_newsletter_description' }, classes: { et_multi_view_hidden: { title: '__empty', description: '__empty' } },
	});
	// (Divi's: the no-content class follows "content", not "description")
	const wrapper_multi_view_classes = await render_attrs(wp, multi_view, { classes: { et_pb_newsletter_description_no_title: { title: '__empty' }, et_pb_newsletter_description_no_content: { content: '__empty' } } });
	return `<div${module_id(el)} class="${module_classname(el)}"${''}${success_redirect_url}${success_redirect_query}${data_background_layout}${wrapper_multi_view_classes}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				${content_wrapper}
				${form}
			</div>`;
}

const ON_OFF = ['on', 'off'];
const FULLWIDTHS = ['name_fullwidth', 'first_name_fullwidth', 'last_name_fullwidth', 'email_fullwidth'];

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders (the background color's default is the
// accent color, read per request).
add_shortcode('et_pb_signup', async (wp, atts, content) => _render(wp, 'et_pb_signup', atts, content ?? '', render, {
	is_structure_element: false,
	responsive: FULLWIDTHS,
	allowed: {
		title: null, description: null, footer_content: null, button_text: null, provider: PROVIDERS, feedburner_uri: null,
		...Object.fromEntries(PROVIDERS.filter(p => p !== 'feedburner').map(p => [`${p}_list`, null])),
		layout: ['left_right', 'right_left', 'top_bottom', 'bottom_top'], ip_address: ON_OFF, name_field: ON_OFF, first_name_field: ON_OFF, last_name_field: ON_OFF, name_field_only: ON_OFF,
		...Object.fromEntries(FULLWIDTHS.map(f => [f, ON_OFF])), use_custom_fields: ON_OFF, success_action: ['message', 'redirect'], success_message: null, success_redirect_url: null,
		success_redirect_query: null, header_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'], use_focus_border_color: ON_OFF,
		// (use_spam_service on: spam_protection_render's et_pb_recaptcha_enabled class, children-b's ContactForm.ts)
		use_spam_service: ['off'],
		// (recaptcha_min_score: read only as a form is submitted, is_spam_submission)
		recaptcha_min_score: null,
	},
	defaults: {
		background_color: await et_builder_accent_color(wp), use_background_color: 'on', text_orientation: 'left', background_layout: 'dark', custom_button: 'off', button_rel: '',
		module_id: '',
	},
}), THEME);
