// ← wp-content/themes/Divi/includes/builder/module/Menu.php and FullwidthMenu.php: ET_Builder_Module_Menu and
// ET_Builder_Module_Fullwidth_Menu, the Menu modules (the fullwidth one in a fullwidth section: an et_pb_row inside, its own
// class names, its "Make Menu Links Fullwidth" switch). Ported with their default
// settings (a white background, the logo area's sizes and the icons' accent color print) and its main attributes
// (menu_id, menu_style, submenu_direction): a menu that is not found shows Divi's fallback (the site's pages and
// categories, as the header's); rendering a menu's items (the module's wp_setup_nav_menu_item filter), a logo, the search
// and cart icons and the menu colors are not ported yet.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { home_url } from '../../../../../../wp-settings';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { wp_nav_menu } from '../../../../../../wp-includes/nav-menu-template';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { et_get_option, php_empty, show_categories_menu, show_page_menu } from '../../../epanel/custom_functions';
import {
	_render, add_classname, background_mask, background_pattern, generate_styles, get_parallax_image_background, get_text_orientation_classname, module_classname, module_id,
	set_style, video_background, type Element,
} from '../class-et-builder-element';
import { et_builder_accent_color } from '../functions';
import { process_advanced_background_options } from './helpers/Background';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { generate_responsive_css, get_property_values } from './helpers/ResponsiveOptions';

// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::get_fullwidth_menu 4.27.6 (no et_menu_args
// filters)
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::get_fullwidth_menu 4.27.6
async function get_fullwidth_menu(wp: WP, menu_slug: string, args: { submenu_direction: string; menu_id: string }): Promise<string> {
	const is_fullwidth = menu_slug === 'et_pb_fullwidth_menu';
	let menu = '<nav class="et-menu-nav">';
	let menu_class = 'et-menu nav';
	if (is_fullwidth) {
		menu = '<nav class="et-menu-nav fullwidth-menu-nav">';
		menu_class = 'et-menu fullwidth-menu nav';
	}
	// divi_disable_toptier option available in Divi theme only
	if ((await et_get_option(wp, 'divi_disable_toptier')) === 'on') menu_class += ' et_disable_top_tier';
	menu_class += args.submenu_direction !== '' ? ` ${esc_attr(args.submenu_direction)}` : '';
	const menu_args: Record<string, unknown> = { theme_location: '', container: '', fallback_cb: '', menu_class, menu_id: '', echo: false };
	// When menu ID is not preset, let's use the primary menu.
	if (args.menu_id !== '') menu_args.menu = Math.trunc(Number(args.menu_id)) || 0;
	else menu_args.theme_location = 'primary-menu';
	const primary_nav = await wp_nav_menu(wp, menu_args);
	if (php_empty(primary_nav)) {
		const q = wp.globals.wp_query;
		const home = (await et_get_option(wp, 'divi_home_link')) === 'on'
			? `<li${q?.is_home ? ' class="current_page_item"' : ''}><a href="${esc_url(home_url(wp, '/'))}">${esc_html('Home')}</a></li>` : '';
		menu += `<ul class="${esc_attr(menu_class)}">\n\t\t\t\t\t${home}`;
		menu += await show_page_menu(wp, menu_class, false, false);
		menu += await show_categories_menu(wp, menu_class, false);
		menu += '</ul>';
	} else {
		throw new Error("BINA's Menu module with a menu (its wp_setup_nav_menu_item filter) is not ported yet.");
	}
	menu += '</nav>';
	return menu;
}

// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::apply_logo_styles 4.27.6 (no hover
// values)
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::apply_logo_styles 4.27.6
async function apply_logo_styles(wp: WP, el: Element, render_slug: string, inner: string) {
	const { logo_width, logo_height, logo_max_height } = el.props;
	// Only height or max-height is set, no width set.
	if ((logo_width === 'auto' && logo_height !== 'auto') || logo_max_height !== 'none') {
		set_style(wp, render_slug, { selector: '%%order_class%% .et_pb_menu__logo-wrap .et_pb_menu__logo img', declaration: 'width: auto;' });
	}
	const logo_width_selector = `%%order_class%% .${inner} > .et_pb_menu__logo-wrap, %%order_class%% .et_pb_menu__logo-slot`;
	const logo_height_selector = `%%order_class%% .${inner} > .et_pb_menu__logo-wrap .et_pb_menu__logo img, %%order_class%% .et_pb_menu__logo-slot .et_pb_menu__logo-wrap img`;
	for (const [base_attr_name, selector, css_property] of [['logo_width', logo_width_selector, 'width'], ['logo_max_width', logo_width_selector, 'max-width'],
		['logo_height', logo_height_selector, 'height'], ['logo_max_height', logo_height_selector, 'max-height']]) {
		await generate_styles(wp, el, { base_attr_name, selector, css_property, render_slug, type: 'range' });
	}
}

// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::is_icon_enabled 4.27.6 (no hover value)
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::is_icon_enabled 4.27.6
const is_icon_enabled = (el: Element, icon: string) => Object.values(get_property_values(el.props, `show_${icon}_icon`, 'off', true)).join('').includes('on');

// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::apply_icon_styles 4.27.6 (the icons
// are off: no display styles)
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::apply_icon_styles 4.27.6
async function apply_icon_styles(wp: WP, el: Element, render_slug: string, icon: string, selector: string) {
	if (icon !== 'menu' && is_icon_enabled(el, icon)) throw new Error(`BINA's Menu ${icon} icon is not ported yet.`);
	await generate_styles(wp, el, { base_attr_name: `${icon}_icon_font_size`, selector, css_property: 'font-size', render_slug, type: 'range' });
	await generate_styles(wp, el, { base_attr_name: `${icon}_icon_color`, selector, css_property: 'color', render_slug, type: 'color' });
}

// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::render 4.27.6 (default settings and the
// main attributes: see the top of this file)
// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::render_logo 4.27.6 (no logo)
// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::render_cart 4.27.6 (off)
// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::render_search 4.27.6 (off)
// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::render_search_form 4.27.6 (off)
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::render 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::render_logo 4.27.6 (no logo)
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::render_cart 4.27.6 (off)
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::render_search 4.27.6 (off)
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::render_search_form 4.27.6 (off)
const render_for = (menu_slug: string) => async (wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> => {
	const fullwidth = menu_slug === 'et_pb_fullwidth_menu';
	const inner = fullwidth ? 'et_pb_row' : 'et_pb_menu_inner_container';
	const { background_color, menu_id, submenu_direction, menu_style, dropdown_menu_bg_color, dropdown_menu_animation } = el.props;
	let mobile_menu_bg_color = el.props.mobile_menu_bg_color;
	const style = '';
	const video = video_background(el);
	const parallax_image_background = get_parallax_image_background(el);
	const menu = await get_fullwidth_menu(wp, menu_slug, { menu_id, submenu_direction });
	// Active Link Color: no value with default settings.
	await generate_styles(wp, el, { base_attr_name: 'active_link_color', selector: `%%order_class%%.${menu_slug} ul li.current-menu-item a`, css_property: 'color', render_slug, important: true, type: 'color' });
	// Dropdown Menu Background Color.
	if (background_color !== '' || dropdown_menu_bg_color !== '') {
		const et_menu_bg_color = dropdown_menu_bg_color !== '' ? dropdown_menu_bg_color : background_color;
		set_style(wp, render_slug, { selector: `%%order_class%%.${menu_slug} .nav li ul`, declaration: `background-color: ${esc_html(et_menu_bg_color)} !important;` });
	}
	const dropdown_menu_line_color_selector = submenu_direction === 'upwards' ? `%%order_class%%.${menu_slug} .et-menu-nav > ul.upwards li ul` : `%%order_class%%.${menu_slug} .nav li ul`;
	// Dropdown Menu Line Color: no value with default settings.
	const dropdown_menu_line_color_values = get_property_values(el.props, 'dropdown_menu_line_color');
	generate_responsive_css(wp, dropdown_menu_line_color_values, dropdown_menu_line_color_selector, 'border-color', render_slug, '', 'color');
	generate_responsive_css(wp, dropdown_menu_line_color_values, `%%order_class%%.${menu_slug} .et_mobile_menu`, 'border-color', render_slug, '', 'color');
	// Dropdown Menu Text Color, Active Link Color: no values with default settings.
	await generate_styles(wp, el, { base_attr_name: 'dropdown_menu_text_color', selector: `%%order_class%%.${menu_slug} .nav li ul.sub-menu a`, css_property: 'color', important: true, render_slug, type: 'color' });
	await generate_styles(wp, el, { base_attr_name: 'dropdown_menu_active_link_color', selector: `%%order_class%%.${menu_slug} .nav li ul.sub-menu li.current-menu-item a`, css_property: 'color', important: true, render_slug, type: 'color' });
	// Mobile Menu Background Color: the module's background color (no responsive values).
	mobile_menu_bg_color = mobile_menu_bg_color === '' ? background_color : mobile_menu_bg_color;
	generate_responsive_css(wp, { desktop: esc_html(mobile_menu_bg_color), tablet: '', phone: '' }, `%%order_class%%.${menu_slug} .et_mobile_menu, %%order_class%%.${menu_slug} .et_mobile_menu ul`, 'background-color', render_slug, ' !important;', 'color');
	// Mobile Menu Text Color: no value with default settings.
	await generate_styles(wp, el, { base_attr_name: 'mobile_menu_text_color', selector: `%%order_class%%.${menu_slug} .et_mobile_menu a`, css_property: 'color', important: true, render_slug, type: 'color' });
	await apply_logo_styles(wp, el, render_slug, inner);
	await apply_icon_styles(wp, el, render_slug, 'menu', '%%order_class%% .mobile_nav .mobile_menu_bar:before');
	await apply_icon_styles(wp, el, render_slug, 'search', '%%order_class%% .et_pb_menu__icon.et_pb_menu__search-button, %%order_class%% .et_pb_menu__icon.et_pb_menu__close-search-button');
	await apply_icon_styles(wp, el, render_slug, 'cart', '%%order_class%% .et_pb_menu__icon.et_pb_menu__cart-button');
	const data_background_layout = get_background_layout_attrs(el.props);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	// Module classnames
	add_classname(el, [get_text_orientation_classname(el), `et_dropdown_animation_${dropdown_menu_animation}`]);
	if (fullwidth && el.props.fullwidth_menu === 'on') add_classname(el, `${menu_slug}_fullwidth`);
	add_classname(el, `${menu_slug}--without-logo`);
	add_classname(el, `${menu_slug}--style-${menu_style}`);
	const mobile_menu = `<div class="et_mobile_nav_menu">\n\t\t\t\t<div class="mobile_nav closed${submenu_direction === 'upwards' ? ' et_pb_mobile_menu_upwards' : ''}">\n`
		+ '\t\t\t\t\t<span class="mobile_menu_bar"></span>\n\t\t\t\t</div>\n\t\t\t</div>';
	const logo = '', cart = '', search = '', search_form = '';
	const open = `<div${module_id(el)} class="${module_classname(el)}"${style}${data_background_layout}>\n\t\t\t\t\t${parallax_image_background}\n\t\t\t\t\t${video}\n`
		+ `\t\t\t\t\t${background_pattern(el)}\n\t\t\t\t\t${background_mask(el)}\n\t\t\t\t\t<div class="${inner} clearfix">\n\t\t\t\t\t\t${logo}\n`
		+ '\t\t\t\t\t\t<div class="et_pb_menu__wrap">\n';
	const menu_block = `\t\t\t\t\t\t\t<div class="et_pb_menu__menu">\n\t\t\t\t\t\t\t\t${menu}\n\t\t\t\t\t\t\t</div>\n`;
	const close = `\t\t\t\t\t\t</div>\n\t\t\t\t\t\t${search_form}\n\t\t\t\t\t</div>\n\t\t\t\t</div>`;
	if (menu_style === 'inline_centered_logo') {
		return `${open}\t\t\t\t\t\t\t${cart}\n${menu_block}\t\t\t\t\t\t\t${search}\n\t\t\t\t\t\t\t${mobile_menu}\n${close}`;
	}
	return `${open}${menu_block}\t\t\t\t\t\t\t${cart}\n\t\t\t\t\t\t\t${search}\n\t\t\t\t\t\t\t${mobile_menu}\n${close}`;
};

// ET_Builder_Element::__construct: the shortcodes, with the attributes BINA renders (the icons' color defaults are the
// accent color, read per request).
for (const menu_slug of ['et_pb_menu', 'et_pb_fullwidth_menu']) {
	const fullwidth = menu_slug === 'et_pb_fullwidth_menu';
	add_shortcode(menu_slug, async (wp, atts, content) => _render(wp, menu_slug, atts, content ?? '', render_for(menu_slug), {
		is_structure_element: false,
		allowed: {
			menu_id: null, menu_style: ['left_aligned', 'centered', 'inline_centered_logo'], submenu_direction: ['downwards', 'upwards'],
			...(fullwidth ? { fullwidth_menu: ['on', 'off'] } : {}),
		},
		defaults: {
			menu_id: '', menu_style: 'left_aligned', submenu_direction: '', active_link_color: '', dropdown_menu_bg_color: '', dropdown_menu_line_color: '',
			dropdown_menu_text_color: '', dropdown_menu_active_link_color: '', mobile_menu_bg_color: '', mobile_menu_text_color: '', logo: '', logo_width: 'auto',
			logo_max_width: '100%', logo_height: 'auto', logo_max_height: 'none', show_cart_icon: 'off', show_search_icon: 'off', cart_icon_color: await et_builder_accent_color(wp),
			search_icon_color: await et_builder_accent_color(wp), menu_icon_color: await et_builder_accent_color(wp), cart_icon_font_size: '', search_icon_font_size: '',
			menu_icon_font_size: '', dropdown_menu_animation: 'fade', background_color: '#ffffff', use_background_color: 'on', text_orientation: 'left', background_layout: 'light',
			...(fullwidth ? { fullwidth_menu: '' } : {}), module_id: '',
		},
		// process_advanced_background_options(): the background color, on the module's main element.
		process_additional_options: (w, el, render_slug) => process_advanced_background_options(w, el, render_slug, `%%order_class%%.${menu_slug}`),
	}), THEME);
}
