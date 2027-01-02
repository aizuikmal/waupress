// ← wp-content/themes/Divi/includes/builder/module/Login.php: ET_Builder_Module_Login, the Login module: a title, a text and the
// login form (or, logged in, a "Logged in as" line with a log out link), also in the Customizer's preview. (The builder's
// preview, is_et_pb_preview(), throws before the modules render.)
import type { WP } from '../../../../../../wp-settings';
import { site_url } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { is_customize_preview } from '../../../../../../wp-includes/customize-preview';
import { wp_logout_url, wp_lostpassword_url } from '../../../../../../wp-includes/general-template';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, et_pb_process_font_icon, get_parallax_image_background, get_text_orientation_classname,
	module_classname, module_id, php_html_entity_decode, video_background, type Element,
} from '../class-et-builder-element';
import { get_property_values } from './helpers/ResponsiveOptions';
import { et_builder_accent_color, et_pb_process_header_level } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, has_value, render_attrs, render_element, type FilterArgs, type MultiView } from './helpers/MultiViewOptions';

// The page's own URL ($_SERVER's host and request URI).
const current_url = (wp: WP) => `${wp.url.protocol === 'https:' ? 'https://' : 'http://'}${wp.url.host}${wp.url.pathname}${wp.url.search}`;

// PHP's uniqid(): the time in seconds and microseconds, in hex.
function uniqid(): string {
	const now = Date.now() * 1000 + Math.floor((performance.now() % 1) * 1000);
	return Math.floor(now / 1e6).toString(16) + (now % 1e6).toString(16).padStart(5, '0');
}

// @ports wp-content/themes/Divi/includes/builder/module/Login.php ET_Builder_Module_Login::multi_view_filter_value 4.27.6 (desktop)
function filter_value(wp: WP, el: Element) {
	return (raw_value: string, args: FilterArgs, mv: MultiView): string => {
		const name = args.name ?? '';
		if (wp.user && !is_customize_preview(wp) && name === 'content') {
			const redirect_url = el.props.current_page_redirect === 'on' ? current_url(wp) : '';
			raw_value += `${raw_value === '' && !has_value(mv, 'title') ? '' : '<br/>'}${`Logged in as ${esc_html(wp.user.display_name)}`} <a href="${esc_url(wp_logout_url(wp, esc_url(redirect_url)))}">${esc_html('Log out')}</a>`;
		}
		if (raw_value && name === 'title') return _esc_attr(el, name, 'none', raw_value);
		return raw_value;
	};
}

// @ports wp-content/themes/Divi/includes/builder/module/Login.php ET_Builder_Module_Login::render 4.27.6 (default settings and the
// main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el, filter_value(wp, el));
	const { module_id: id, use_background_color, current_page_redirect, custom_button: button_custom, use_focus_border_color } = el.props;
	const { desktop: custom_icon, tablet: custom_icon_tablet, phone: custom_icon_phone } = get_property_values(el.props, 'button_icon');
	// (the button's data-icon attributes)
	const data_icon = async (attr: string, icon: string) => (icon !== '' && button_custom === 'on' ? ` ${attr}="${esc_attr(php_html_entity_decode(await et_pb_process_font_icon(wp, icon)))}"` : '');
	const title = await render_element(wp, multi_view, { tag: et_pb_process_header_level(el.props.header_level, 'h2'), content: '{{title}}', attrs: { class: 'et_pb_module_header' } });
	const redirect_url = current_page_redirect === 'on' ? current_url(wp) : '';
	// (the "Logged in as" line added to $content here is replaced by the content element below: the filter adds it there)
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	let form = '';
	if (!wp.user || is_customize_preview(wp)) {
		const username = esc_html('Username'), password = esc_html('Password');
		// Prevent an accidental "duplicate ID" error if there's more than one instance of this module
		const form_id = id !== '' ? esc_attr(id) : uniqid();
		form = `
				<div class="et_pb_newsletter_form et_pb_login_form">
					<form action="${esc_url(site_url(wp, 'wp-login.php'))}" method="post">
						<p class="et_pb_contact_form_field">
							<label class="et_pb_contact_form_label" for="user_login_${form_id}" style="display: none;">${esc_html(username)}</label>
							<input id="user_login_${form_id}" placeholder="${esc_attr(username)}" class="input" type="text" value="" name="log" />
						</p>
						<p class="et_pb_contact_form_field">
							<label class="et_pb_contact_form_label" for="user_pass_${form_id}" style="display: none;">${esc_html(password)}</label>
							<input id="user_pass_${form_id}" placeholder="${esc_attr(password)}" class="input" type="password" value="" name="pwd" />
						</p>
						<p class="et_pb_forgot_password"><a href="${esc_url(wp_lostpassword_url(wp))}">${esc_html('Forgot your password?')}</a></p>
						<p>
							<button type="submit" name="et_builder_submit_button" class="et_pb_newsletter_button et_pb_button"${await data_icon('data-icon', custom_icon)}${await data_icon('data-icon-tablet', custom_icon_tablet)}${await data_icon('data-icon-phone', custom_icon_phone)}>${esc_html('Login')}</button>
							${current_page_redirect === 'on' ? `<input type="hidden" name="redirect_to" value="${esc_url(redirect_url)}" />` : ''}
						</p>
					</form>
				</div>`;
	}
	// Background layout data attributes.
	const data_background_layout = get_background_layout_attrs(el.props);
	// Module classnames
	add_classname(el, ['et_pb_newsletter', 'clearfix', get_text_orientation_classname(el)]);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	if (is_customize_preview(wp)) add_classname(el, 'et_pb_in_customizer');
	if (use_focus_border_color === 'on') add_classname(el, 'et_pb_with_focus_border');
	if (use_background_color !== 'on') add_classname(el, 'et_pb_no_bg');
	if (!has_value(multi_view, 'title')) add_classname(el, 'et_pb_newsletter_description_no_title');
	if (!has_value(multi_view, 'content')) add_classname(el, 'et_pb_newsletter_description_no_content');
	const content = await render_element(wp, multi_view, { tag: 'div', content: '{{content}}', required: false, attrs: { class: 'et_pb_newsletter_description_content' } });
	const content_wrapper = await render_element(wp, multi_view, {
		tag: 'div', content: `${title}${content}`, attrs: { class: 'et_pb_newsletter_description' }, classes: { et_multi_view_hidden: { title: '__empty', content: '__empty' } },
	});
	const wrapper_multi_view_classes = await render_attrs(wp, multi_view, { classes: { et_pb_newsletter_description_no_title: { title: '__empty' }, et_pb_newsletter_description_no_content: { content: '__empty' } } });
	return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}${wrapper_multi_view_classes}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				${content_wrapper}
				${form}
			</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders (the background color's default is the
// accent color, read per request).
add_shortcode('et_pb_login', async (wp, atts, content) => _render(wp, 'et_pb_login', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: {
		title: null, current_page_redirect: ['on', 'off'], header_level: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'], use_focus_border_color: ['on', 'off'], module_id: null,
	},
	defaults: {
		title: '', current_page_redirect: 'off', custom_button: 'off', use_focus_border_color: 'off', header_level: 'h2', background_color: await et_builder_accent_color(wp),
		use_background_color: 'on', text_orientation: 'left', background_layout: 'dark', module_id: '',
	},
}), THEME);
