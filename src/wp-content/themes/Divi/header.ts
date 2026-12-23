// ← wp-content/themes/Divi/header.php: the document head, the top bar, the slide-in menu and the main header with the
// logo, the primary menu and the search. The literal markup is as the template prints it (tools/php-template.ts).
import { esc_attr, esc_html } from '../../../html';
import { home_url, type WP } from '../../../wp-settings';
import { is_customize_preview } from '../../../wp-includes/customize-preview';
import { esc_url } from '../../../wp-includes/formatting';
import { get_body_class } from '../../../wp-includes/general-template';
import { wp_nav_menu } from '../../../wp-includes/nav-menu-template';
import { apply_filters, do_action } from '../../../wp-includes/plugin';
import { wp_head } from '../../../wp-includes/template-canvas';
import { get_template_part } from '..';
import { et_get_option, php_empty, show_categories_menu, show_page_menu, strval } from './epanel/custom_functions';
import { et_divi_get_top_nav_items } from './functions';
import { brand, brand_theme_on } from '../../../brand';

// get_search_query(): the search terms, escaped for an attribute.
const get_search_query = (wp: WP) => esc_attr(String(wp.globals.wp_query?.query_vars.s ?? ''));
// The search field both headers print.
const search_field = (wp: WP) => `<input type="search" class="et-search-field" placeholder="${esc_attr('Search &hellip;')}" value="${get_search_query(wp)}" name="s" title="${esc_attr('Search for:')}" />`;

// @ports wp-content/themes/Divi/header.php 4.27.6 (no product tour: it needs the Visual Builder)
export async function header_php(wp: WP): Promise<string> {
	const q = wp.globals.wp_query!;
	let out = '<!DOCTYPE html>\n<html lang="en-US">\n<head>\n\t<meta charset="UTF-8" />\n';
	// elegant_description(), elegant_keywords(), elegant_canonical(): ePanel's SEO, off unless its options are on.
	out += await elegant_seo(wp);
	out += await do_action(wp, 'et_head_meta');
	const template_directory_uri = `${wp.siteurl}/wp-content/themes/Divi`;
	out += `\n\t<link rel="pingback" href="${esc_url(`${wp.siteurl}/xmlrpc.php`)}" />\n\n\t<script type="text/javascript">\n\t\tdocument.documentElement.className = 'js';\n\t</script>\n\n\t`;
	out += await wp_head(wp);
	out += `</head>\n<body class="${(await get_body_class(wp, q, wp.globals.admin_bar)).join(' ')}">\n`;
	out += await do_action(wp, 'wp_body_open');
	out += '\t<div id="page-container">\n';
	if (wp.globals.classic_template === 'page-template-blank.php') return out;
	const nav = await et_divi_get_top_nav_items(wp);
	const header_style = strval(await et_get_option(wp, 'header_style', 'left'));
	const slide_header = header_style === 'slide' || header_style === 'fullscreen';
	const preview = is_customize_preview(wp);
	const show_search_icon = ((await et_get_option(wp, 'show_search_icon', true)) !== false && !slide_header) || preview;
	out += '\n\t';
	const social = () => get_template_part(wp, 'includes/social_icons', 'header');
	const et_info = async () => {
		let s = '\n\t\t\t\t<div id="et-info">\n\t\t\t\t';
		const phone = await et_get_option(wp, 'phone_number');
		if (!php_empty(phone)) s += `\t\t\t\t\t<span id="et-info-phone">${et_sanitize_html_input_text(strval(phone))}</span>\n\t\t\t\t`;
		s += '\n\t\t\t\t';
		const email = await et_get_option(wp, 'header_email');
		if (!php_empty(email)) s += `\t\t\t\t\t<a href="${esc_attr(`mailto:${strval(email)}`)}"><span id="et-info-email">${esc_html(strval(email))}</span></a>\n\t\t\t\t`;
		return s;
	};
	if ((nav.top_info_defined && !slide_header) || preview) {
		out += '\t\t';
		let top = `\t\t<div id="top-header"${nav.top_info_defined ? '' : 'style="display: none;"'}>\n\t\t\t<div class="container clearfix">\n\n\t\t\t`;
		if (nav.contact_info_defined) {
			top += await et_info();
			top += '\n\t\t\t\t';
			if (nav.show_header_social_icons === true) top += await social();
			top += '\t\t\t\t</div>\n\n\t\t\t';
		}
		top += '\n\t\t\t\t<div id="et-secondary-menu">\n\t\t\t\t';
		if (!nav.contact_info_defined && nav.show_header_social_icons === true) top += await social();
		else if (nav.contact_info_defined && nav.show_header_social_icons === true) top += `<div class="et_duplicate_social_icons">\n\t\t\t\t\t\t\t\t${await social()}\n\t\t\t\t\t\t\t</div>`;
		if (nav.secondary_nav) top += nav.secondary_nav;
		top += '\t\t\t\t</div>\n\n\t\t\t</div>\n\t\t</div>\n\t'; // et_show_cart_total(): nothing without WooCommerce
		out += strval(await apply_filters(wp, 'et_html_top_header', top));
		out += '\t';
	}
	out += '\n\t';
	if (slide_header || preview) {
		out += '\t\t';
		let slide = '\t\t<div class="et_slide_in_menu_container">\n\t\t\t';
		if (header_style === 'fullscreen' || preview) slide += '\t\t\t\t<span class="mobile_menu_bar et_toggle_fullscreen_menu"></span>\n\t\t\t';
		slide += '\n\t\t\t';
		const search_option = (await et_get_option(wp, 'show_search_icon', true)) !== false;
		const slide_top = nav.contact_info_defined || nav.show_header_social_icons === true || search_option || preview;
		if (slide_top) {
			slide += '\t\t\t\t\t<div class="et_slide_menu_top">\n\n\t\t\t\t\t';
			if (header_style === 'fullscreen') slide += '\t\t\t\t\t\t<div class="et_pb_top_menu_inner">\n\t\t\t\t\t';
			slide += '\t\t\t';
		}
		if (nav.show_header_social_icons === true) slide += await social();
		slide += '\t\t\t';
		if (search_option || preview) {
			slide += '\t\t\t\t';
			if (header_style !== 'fullscreen') slide += '\t\t\t\t\t<div class="clear"></div>\n\t\t\t\t';
			slide += `\t\t\t\t<form role="search" method="get" class="et-search-form" action="${esc_url(home_url(wp, '/'))}">\n\t\t\t\t\t${search_field(wp)}`;
			slide += await do_action(wp, 'et_search_form_fields');
			slide += '\t\t\t\t\t<button type="submit" id="searchsubmit_header"></button>\n\t\t\t\t</form>\n\t\t\t';
		}
		slide += '\n\t\t\t';
		if (nav.contact_info_defined) slide += `${await et_info()}\t\t\t\t</div>\n\n\t\t\t`;
		slide += '\t\t\t';
		if (slide_top) {
			slide += '\t\t\t\t';
			if (header_style === 'fullscreen') slide += '\t\t\t\t\t</div>\n\t\t\t\t';
			slide += '\n\t\t\t\t</div>\n\t\t\t';
		}
		slide += '\n\t\t\t<div class="et_pb_fullscreen_nav_container">\n\t\t\t\t';
		const slide_menu_class = 'et_mobile_menu';
		let slide_nav = strval(await wp_nav_menu(wp, { theme_location: 'primary-menu', container: '', fallback_cb: '', echo: false, items_wrap: '%3$s' }));
		slide_nav += strval(await wp_nav_menu(wp, { theme_location: 'secondary-menu', container: '', fallback_cb: '', echo: false, items_wrap: '%3$s' }));
		slide += `\n\t\t\t\t<ul id="mobile_menu_slide" class="${esc_attr(slide_menu_class)}">\n\n\t\t\t\t`;
		if (slide_nav === '') {
			slide += '\t\t\t\t\t\t';
			if ((await et_get_option(wp, 'divi_home_link')) === 'on') slide += `\t\t\t\t\t\t\t<li ${q.is_home ? 'class="current_page_item"' : ''}><a href="${esc_url(home_url(wp, '/'))}">${esc_html('Home')}</a></li>\n\t\t\t\t\t\t`;
			slide += '\n\t\t\t\t\t\t';
			slide += await show_page_menu(wp, slide_menu_class, false, false);
			slide += '\t\t\t\t\t\t';
			slide += await show_categories_menu(wp, slide_menu_class, false);
			slide += '\t\t\t\t';
		} else slide += slide_nav;
		slide += '\n\t\t\t\t</ul>\n\t\t\t</div>\n\t\t</div>\n\t';
		out += strval(await apply_filters(wp, 'et_html_slide_header', slide));
		out += '\t';
	}
	out += '\n\t';
	let main = `\t\t<header id="main-header" data-height-onload="${esc_attr(strval(await et_get_option(wp, 'menu_height', '66')))}">\n\t\t\t<div class="container clearfix et_menu_container">\n\t\t\t`;
	const user_logo = await et_get_option(wp, 'divi_logo');
	// (the theme's own logo is Divi's wordmark: BINA's while branding is on, src/brand.ts)
	const logo = user_logo && !php_empty(user_logo) ? strval(user_logo) : brand_theme_on(wp) ? brand.theme.logo : `${template_directory_uri}/images/logo.png`;
	// et_get_attachment_size_by_url(): the size of an uploaded logo; the theme's own logo is 93 × 43.
	const logo_size = await et_get_attachment_size_by_url(wp, logo);
	const logo_width = logo_size ? String(logo_size[0]) : '93', logo_height = logo_size ? String(logo_size[1]) : '43';
	const logo_container = `\t\t\t\t<div class="logo_container">\n\t\t\t\t\t<span class="logo_helper"></span>\n\t\t\t\t\t<a href="${esc_url(home_url(wp, '/'))}">\n\t\t\t\t\t\t<img src="${esc_attr(logo)}" width="${esc_attr(logo_width)}" height="${esc_attr(logo_height)}" alt="${esc_attr(wp.options.get('blogname') ?? '')}" id="logo" data-height-percentage="${esc_attr(strval(await et_get_option(wp, 'logo_height', '54')))}" />\n\t\t\t\t\t</a>\n\t\t\t\t</div>\n\t\t\t`;
	main += strval(await apply_filters(wp, 'et_html_logo_container', logo_container));
	main += `\t\t\t\t<div id="et-top-navigation" data-height="${esc_attr(strval(await et_get_option(wp, 'menu_height', '66')))}" data-fixed-height="${esc_attr(strval(await et_get_option(wp, 'minimized_menu_height', '40')))}">\n\t\t\t\t\t`;
	if (!slide_header || preview) {
		main += '\t\t\t\t\t\t<nav id="top-menu-nav">\n\t\t\t\t\t\t';
		let menu_class = 'nav';
		if ((await et_get_option(wp, 'divi_disable_toptier')) === 'on') menu_class += ' et_disable_top_tier';
		const primary_nav = await wp_nav_menu(wp, { theme_location: 'primary-menu', container: '', fallback_cb: '', menu_class, menu_id: 'top-menu', echo: false });
		if (php_empty(primary_nav)) {
			main += `\t\t\t\t\t\t\t<ul id="top-menu" class="${esc_attr(menu_class)}">\n\t\t\t\t\t\t\t\t`;
			if ((await et_get_option(wp, 'divi_home_link')) === 'on') main += `\t\t\t\t\t\t\t\t\t<li ${q.is_home ? 'class="current_page_item"' : ''}><a href="${esc_url(home_url(wp, '/'))}">${esc_html('Home')}</a></li>\n\t\t\t\t\t\t\t\t`;
			main += '\n\t\t\t\t\t\t\t\t';
			main += await show_page_menu(wp, menu_class, false, false);
			main += '\t\t\t\t\t\t\t\t';
			main += await show_categories_menu(wp, menu_class, false);
			main += '\t\t\t\t\t\t\t</ul>\n\t\t\t\t\t\t';
		} else main += strval(primary_nav);
		main += '\t\t\t\t\t\t</nav>\n\t\t\t\t\t';
	}
	main += '\n\t\t\t\t\t'; // et_show_cart_total( no_text ): nothing without WooCommerce
	main += '\n\t\t\t\t\t';
	if (slide_header || preview) main += `\t\t\t\t\t\t<span class="mobile_menu_bar et_pb_header_toggle et_toggle_${esc_attr(header_style)}_menu"></span>\n\t\t\t\t\t`;
	main += '\n\t\t\t\t\t';
	if (show_search_icon) main += '\t\t\t\t\t\t<div id="et_top_search">\n\t\t\t\t\t\t\t<span id="et_search_icon"></span>\n\t\t\t\t\t\t</div>\n\t\t\t\t\t';
	main += '\n\t\t\t\t\t';
	main += await do_action(wp, 'et_header_top');
	main += '\t\t\t\t</div> <!-- #et-top-navigation -->\n\t\t\t</div> <!-- .container -->\n\t\t\t';
	if (show_search_icon) {
		main += `\t\t\t<div class="et_search_outer">\n\t\t\t\t<div class="container et_search_form_container">\n\t\t\t\t\t<form role="search" method="get" class="et-search-form" action="${esc_url(home_url(wp, '/'))}">\n\t\t\t\t\t${search_field(wp)}`;
		main += await do_action(wp, 'et_search_form_fields');
		main += '\t\t\t\t\t</form>\n\t\t\t\t\t<span class="et_close_search_field"></span>\n\t\t\t\t</div>\n\t\t\t</div>\n\t\t\t';
	}
	main += '\t\t</header> <!-- #main-header -->\n\t';
	out += strval(await apply_filters(wp, 'et_html_main_header', main));
	out += '\t\t<div id="et-main-area">\n\t';
	out += await do_action(wp, 'et_before_main_content');
	return out;
}

// ePanel's SEO meta (elegant_description, elegant_keywords, elegant_canonical): printed only when its options are on.
async function elegant_seo(wp: WP): Promise<string> {
	for (const option of ['divi_seo_home_description', 'divi_seo_home_keywords', 'divi_seo_home_canonical', 'divi_seo_single_description', 'divi_seo_single_keywords',
		'divi_seo_single_canonical', 'divi_seo_index_description', 'divi_seo_index_canonical']) {
		if ((await et_get_option(wp, option)) === 'on') throw new Error(`Divi's SEO option ${option} is not ported yet.`);
	}
	return '';
}

// @ports wp-content/themes/Divi/core/functions.php et_sanitize_html_input_text 4.27.6 (wp_kses with a few inline tags)
const et_sanitize_html_input_text = (s: string) => s.replace(/<(?!\/?(?:a|span|strong|em|b|i|br)\b)[^>]*>/gi, '');

// @ports wp-content/themes/Divi/core/functions.php et_get_attachment_size_by_url 4.27.6 (an uploaded image's full size; none
// for the theme's own files)
async function et_get_attachment_size_by_url(wp: WP, url: string): Promise<[number, number] | false> {
	const uploads = `${wp.siteurl}/wp-content/uploads/`;
	if (!url.startsWith(uploads)) return false;
	const file = url.slice(uploads.length);
	const row = await wp.db.prepare("SELECT post_id FROM wp_postmeta WHERE meta_key = '_wp_attached_file' AND meta_value = ? LIMIT 1").bind(file).first<{ post_id: number }>();
	if (!row) return false;
	const { wp_get_attachment_metadata } = await import('../../../wp-includes/post');
	const meta = await wp_get_attachment_metadata(wp, row.post_id) as { width?: number; height?: number } | false;
	return meta && meta.width && meta.height ? [meta.width, meta.height] : false;
}
