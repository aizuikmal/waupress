// ← wp-content/themes/Divi/includes/builder/module/Menu.php and FullwidthMenu.php: ET_Builder_Module_Menu and
// ET_Builder_Module_Fullwidth_Menu, the Menu modules (the fullwidth one in a fullwidth section: an et_pb_row inside, its own
// class names, its "Make Menu Links Fullwidth" switch). The menu (wp_nav_menu() with the module's wp_setup_nav_menu_item filter,
// or Divi's fallback: the site's pages and categories, as the header's), the logo, the search and cart icons, the menu,
// dropdown and mobile menu colors and the logo and icon sizes. The cart button needs WooCommerce, which WauPress does not have:
// it prints nothing, as on a site without it (its display styles still print).
import type { WP } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { home_url } from '../../../../../../wp-settings';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { attachment_url_to_postid } from '../../../../../../wp-includes/media';
import { wp_nav_menu } from '../../../../../../wp-includes/nav-menu-template';
import type { MenuItem } from '../../../../../../wp-includes/nav-menu';
import { add_request_filter, apply_filters, remove_filter } from '../../../../../../wp-includes/plugin';
import { get_post_meta } from '../../../../../../wp-includes/post';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { et_get_option, php_empty, show_categories_menu, show_page_menu } from '../../../epanel/custom_functions';
import {
	_render, add_classname, background_mask, background_pattern, generate_css_filters, generate_styles, get_hover_value, get_parallax_image_background,
	get_text_orientation_classname, is_inside_sticky_module, module_classname, module_id, port_setting, set_style, video_background, type Element,
} from '../class-et-builder-element';
import { et_builder_accent_color } from '../functions';
import { module_definition } from '../module-fields';
import { get_image_attachment_class } from './Image';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import * as hover_options from './helpers/HoverOptions';
import { et_pb_multi_view_options, render_element } from './helpers/MultiViewOptions';
import { generate_responsive_css, get_property_values, is_responsive_enabled } from './helpers/ResponsiveOptions';
import * as sticky_options from './helpers/StickyOptions';

const MENU_SLUGS = ['et_pb_menu', 'et_pb_fullwidth_menu'];
// The modules' own settings, which render() prints for every value and variant (tablet, phone, hover, sticky).
const MENU_SETTINGS = new Set([
	'menu_id', 'menu_style', 'submenu_direction', 'fullwidth_menu', 'active_link_color', 'dropdown_menu_bg_color', 'dropdown_menu_line_color', 'dropdown_menu_text_color',
	'dropdown_menu_active_link_color', 'mobile_menu_bg_color', 'mobile_menu_text_color', 'logo', 'logo_url', 'logo_url_new_window', 'logo_alt', 'logo_width', 'logo_max_width',
	'logo_height', 'logo_max_height', 'show_cart_icon', 'show_cart_quantity', 'show_search_icon', 'cart_icon_color', 'search_icon_color', 'menu_icon_color',
	'cart_icon_font_size', 'search_icon_font_size', 'menu_icon_font_size', 'dropdown_menu_animation',
]);
port_setting((name, _field, slug) => MENU_SLUGS.includes(slug) && MENU_SETTINGS.has(name));
// The logo's own CSS filters and blend mode (child_*), which render() passes generate_css_filters() when there is a logo.
port_setting((name, _field, slug) => MENU_SLUGS.includes(slug) && /^child_(filter_(hue_rotate|saturate|brightness|contrast|invert|sepia|opacity|blur)|mix_blend_mode)$/.test(name));

// PHP's (int) cast of a setting.
const php_intval = (v: string) => { const m = /^\s*([+-]?\d+)/.exec(v); return m ? Number(m[1]) : 0; };

// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::modify_fullwidth_menu_item 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::modify_fullwidth_menu_item 4.27.6
// Add the class with page ID to menu item so it can be easily found by ID in Frontend Builder
function modify_fullwidth_menu_item(wp: WP, menu_item: MenuItem): MenuItem {
	// Since PHP 7.1 silent conversion to array is no longer supported.
	const classes: unknown = menu_item.classes;
	menu_item.classes = Array.isArray(classes) ? [...classes] : classes === null || classes === undefined ? [] : [String(classes)];
	const fw_menu_custom_class = esc_url(home_url(wp, '/')) === menu_item.url ? 'et_pb_menu_page_id-home' : `et_pb_menu_page_id-${menu_item.object_id}`;
	menu_item.classes.push(fw_menu_custom_class);
	return menu_item;
}

// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::get_fullwidth_menu 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::get_fullwidth_menu 4.27.6
// Get menu markup for menu module
async function get_fullwidth_menu(wp: WP, menu_slug: string, args: { submenu_direction: string; menu_id: string }): Promise<string> {
	const is_fullwidth = menu_slug === 'et_pb_fullwidth_menu';
	const callback = is_fullwidth ? 'ET_Builder_Module_Fullwidth_Menu::modify_fullwidth_menu_item' : 'ET_Builder_Module_Menu::modify_fullwidth_menu_item';
	// modify the menu item to include the required data
	add_request_filter(wp, 'wp_setup_nav_menu_item', callback, modify_fullwidth_menu_item);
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
	if (args.menu_id !== '') {
		menu_args.menu = php_intval(args.menu_id);
	} else {
		// When menu ID is not preset, let's use the primary menu.
		// However, it's highly unlikely that the menu module won't have an ID.
		// When were're using menu module via the `menu_id` we dont need the menu's theme location.
		// We only need it when the menu doesn't have any ID and that occurs only used on headers and/or footers,
		// Or any other static places where we need menu by location and not by ID.
		menu_args.theme_location = 'primary-menu';
	}
	const filter = is_fullwidth ? 'et_fullwidth_menu_args' : 'et_menu_args';
	const primary_nav = await wp_nav_menu(wp, await apply_filters(wp, filter, menu_args));
	if (php_empty(primary_nav)) {
		const q = wp.globals.wp_query;
		const home = (await et_get_option(wp, 'divi_home_link')) === 'on'
			? `<li${q?.is_home ? ' class="current_page_item"' : ''}><a href="${esc_url(home_url(wp, '/'))}">${esc_html('Home')}</a></li>` : '';
		menu += `<ul class="${esc_attr(menu_class)}">\n\t\t\t\t\t${home}`;
		menu += await show_page_menu(wp, menu_class, false, false);
		menu += await show_categories_menu(wp, menu_class, false);
		menu += '</ul>';
	} else {
		menu += primary_nav;
	}
	menu += '</nav>';
	remove_filter(wp, 'wp_setup_nav_menu_item', callback);
	return menu;
}

// get_fullwidth_menu() as the Visual Builder's computed field: the module class's own slug (self::$menu_slug), its settings through
// wp_parse_args().
export const get_fullwidth_menu_computed = (wp: WP, menu_slug: string, args: Record<string, unknown>) =>
	get_fullwidth_menu(wp, menu_slug, { submenu_direction: '', menu_id: '', ...args } as { submenu_direction: string; menu_id: string });

// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::apply_logo_styles 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::apply_logo_styles 4.27.6
async function apply_logo_styles(wp: WP, el: Element, render_slug: string, inner: string) {
	const main_css_element = module_definition(el.slug)?.main_css_element ?? '%%order_class%%';
	// Remove default opacity if hover color is enabled for links (et_builder_is_hover_enabled).
	if (hover_options.is_enabled('menu_text_color', el.props)) set_style(wp, render_slug, { selector: `${main_css_element} nav > ul > li > a:hover`, declaration: 'opacity: 1;' });
	if (hover_options.is_enabled('dropdown_menu_text_color', el.props)) set_style(wp, render_slug, { selector: `${main_css_element} nav > ul > li li a:hover`, declaration: 'opacity: 1;' });
	if (hover_options.is_enabled('dropdown_menu_active_link_color', el.props)) {
		set_style(wp, render_slug, { selector: `${main_css_element} nav > ul > li li.current-menu-item a:hover`, declaration: 'opacity: 1;' });
	}
	const { logo_width, logo_height, logo_max_height } = el.props;
	// Only height or max-height is set, no width set.
	if ((logo_width === 'auto' && logo_height !== 'auto') || logo_max_height !== 'none') {
		set_style(wp, render_slug, { selector: '%%order_class%% .et_pb_menu__logo-wrap .et_pb_menu__logo img', declaration: 'width: auto;' });
	}
	const logo_width_selector = `%%order_class%% .${inner} > .et_pb_menu__logo-wrap, %%order_class%% .et_pb_menu__logo-slot`;
	const logo_height_selector = `%%order_class%% .${inner} > .et_pb_menu__logo-wrap .et_pb_menu__logo img, %%order_class%% .et_pb_menu__logo-slot .et_pb_menu__logo-wrap img`;
	// Width, max width, height, max height.
	for (const [base_attr_name, selector, css_property] of [['logo_width', logo_width_selector, 'width'], ['logo_max_width', logo_width_selector, 'max-width'],
		['logo_height', logo_height_selector, 'height'], ['logo_max_height', logo_height_selector, 'max-height']]) {
		await generate_styles(wp, el, { base_attr_name, selector, hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix', css_property, render_slug, type: 'range' });
	}
}

// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::is_icon_enabled 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::is_icon_enabled 4.27.6
// Determine if icon is enabled.
function is_icon_enabled(el: Element, icon: string): boolean {
	const icon_show_prop = `show_${icon}_icon`;
	const values: (string | null)[] = Object.values(get_property_values(el.props, icon_show_prop, 'off', true));
	values.push(get_hover_value(el, icon_show_prop));
	return values.join('').includes('on');
}

// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::apply_icon_styles 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::apply_icon_styles 4.27.6
async function apply_icon_styles(wp: WP, el: Element, render_slug: string, icon: string, selector: string) {
	const font_size_prop = `${icon}_icon_font_size`;
	const color_prop = `${icon}_icon_color`;
	// (the Fullwidth Menu module asks the sticky options; the Menu module has it as $this->is_sticky_module: the same answer)
	const is_sticky_module = el.slug === 'et_pb_fullwidth_menu' ? sticky_options.is_sticky_module(el.props, is_inside_sticky_module(wp)) : el.is_sticky_module;
	if (icon !== 'menu' && is_icon_enabled(el, icon)) {
		const icon_show_prop = `show_${icon}_icon`;
		if (is_responsive_enabled(el.props, icon_show_prop)) {
			const replacements: Record<string, string> = { off: 'none', on: 'flex' };
			const values = Object.fromEntries(Object.entries(get_property_values(el.props, icon_show_prop, 'off', true)).map(([device, v]) => [device, replacements[v] ?? v]));
			generate_responsive_css(wp, values, selector, 'display', render_slug, '', '');
		}
		if (hover_options.is_enabled(icon_show_prop, el.props)) {
			const hover_display = get_hover_value(el, icon_show_prop) === 'on' ? 'flex' : 'none';
			set_style(wp, render_slug, { selector: selector.replaceAll('%%order_class%%', '%%order_class%%:hover'), declaration: `display: ${esc_html(hover_display)};` });
		}
		if (sticky_options.is_enabled(icon_show_prop, el.props)) {
			const sticky_display = sticky_options.get_value(icon_show_prop, el.props) === 'on' ? 'flex' : 'none';
			set_style(wp, render_slug, { selector: sticky_options.add_sticky_to_selectors(selector, is_sticky_module), declaration: `display: ${esc_html(sticky_display)};` });
		}
	}
	// Font size.
	await generate_styles(wp, el, { base_attr_name: font_size_prop, selector, hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix', css_property: 'font-size', render_slug, type: 'range' });
	// Color.
	await generate_styles(wp, el, { base_attr_name: color_prop, selector, hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix', css_property: 'color', render_slug, type: 'color' });
}

// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::render_logo 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::render_logo 4.27.6
async function render_logo(wp: WP, el: Element): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	let logo_alt = el.props.logo_alt;
	const { logo_url, logo_url_new_window } = el.props;
	if (php_empty(logo_alt) && !php_empty(el.props.logo)) {
		const logo_id = await attachment_url_to_postid(wp, esc_url(el.props.logo));
		const alt = await get_post_meta(wp, logo_id, '_wp_attachment_image_alt');
		logo_alt = typeof alt === 'string' ? alt : '';
	}
	const logo_image_attrs: Record<string, string> = { src: '{{logo}}', alt: logo_alt };
	const logo_image_attachment_class = await get_image_attachment_class(wp, el.props, 'logo');
	if (!php_empty(logo_image_attachment_class)) logo_image_attrs.class = esc_attr(logo_image_attachment_class);
	let logo_html = await render_element(wp, multi_view, { tag: 'img', attrs: logo_image_attrs, required: 'logo', hover_selector: '%%order_class%% .et_pb_menu__logo-wrap .et_pb_menu__logo img' });
	if (php_empty(logo_html)) return '';
	if (!php_empty(logo_url)) {
		const target = logo_url_new_window === 'on' ? 'target="_blank"' : '';
		logo_html = `<a href="${esc_url(logo_url)}" ${target}>${logo_html}</a>`;
	}
	return `<div class="et_pb_menu__logo-wrap">\n\t\t\t  <div class="et_pb_menu__logo">\n\t\t\t\t${logo_html}\n\t\t\t  </div>\n\t\t\t</div>`;
}

// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::render_cart 4.27.6 (no WooCommerce)
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::render_cart 4.27.6 (no WooCommerce)
function render_cart(el: Element): string {
	if (!is_icon_enabled(el, 'cart')) return '';
	// class_exists( 'woocommerce' ): WauPress has no WooCommerce, so no cart (the button, its count and the
	// et_pb_menu_module_cart_output filter are WooCommerce's).
	return '';
}

// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::render_search 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::render_search 4.27.6
function render_search(el: Element): string {
	if (!is_icon_enabled(el, 'search')) return '';
	return '<button type="button" class="et_pb_menu__icon et_pb_menu__search-button"></button>';
}

// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::render_search_form 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::render_search_form 4.27.6
function render_search_form(wp: WP, el: Element): string {
	if (!is_icon_enabled(el, 'search')) return '';
	return '<div class="et_pb_menu__search-container et_pb_menu__search-container--disabled">\n\t\t\t\t<div class="et_pb_menu__search">\n'
		+ `\t\t\t\t\t<form role="search" method="get" class="et_pb_menu__search-form" action="${esc_url(home_url(wp, '/'))}">\n`
		+ `\t\t\t\t\t\t<input type="search" class="et_pb_menu__search-input" placeholder="${esc_attr('Search &hellip;')}" name="s" title="${esc_attr('Search for:')}" />\n`
		+ '\t\t\t\t\t</form>\n\t\t\t\t\t<button type="button" class="et_pb_menu__icon et_pb_menu__close-search-button"></button>\n\t\t\t\t</div>\n\t\t\t</div>';
}

// @ports wp-content/themes/Divi/includes/builder/module/Menu.php ET_Builder_Module_Menu::render 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMenu.php ET_Builder_Module_Fullwidth_Menu::render 4.27.6
const render_for = (menu_slug: string) => async (wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> => {
	const fullwidth = menu_slug === 'et_pb_fullwidth_menu';
	const inner = fullwidth ? 'et_pb_row' : 'et_pb_menu_inner_container';
	const { background_color, menu_id, submenu_direction, menu_style, dropdown_menu_bg_color, dropdown_menu_animation } = el.props;
	let mobile_menu_bg_color = el.props.mobile_menu_bg_color;
	const mobile_menu_bg_color_values = get_property_values(el.props, 'mobile_menu_bg_color');
	let mobile_menu_bg_color_tablet = mobile_menu_bg_color_values.tablet ?? '';
	let mobile_menu_bg_color_phone = mobile_menu_bg_color_values.phone ?? '';
	const style = '';
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	const menu = await get_fullwidth_menu(wp, menu_slug, { menu_id, submenu_direction });
	// Active Link Color.
	await generate_styles(wp, el, {
		base_attr_name: 'active_link_color', selector: `%%order_class%%.${menu_slug} ul li.current-menu-item a`, hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix',
		css_property: 'color', render_slug, important: true, type: 'color',
	});
	// Dropdown Menu Background Color.
	if (background_color !== '' || dropdown_menu_bg_color !== '') {
		const et_menu_bg_color = dropdown_menu_bg_color !== '' ? dropdown_menu_bg_color : background_color;
		set_style(wp, render_slug, { selector: `%%order_class%%.${menu_slug} .nav li ul`, declaration: `background-color: ${esc_html(et_menu_bg_color)} !important;` });
	}
	await generate_styles(wp, el, {
		responsive: false, base_attr_name: 'dropdown_menu_bg_color', selector: `%%order_class%%.${menu_slug} .nav li ul`, hover_pseudo_selector_location: 'suffix',
		sticky_pseudo_selector_location: 'prefix', css_property: 'background-color', render_slug, important: true, type: 'color',
	});
	const dropdown_menu_line_color_selector = submenu_direction === 'upwards' ? `%%order_class%%.${menu_slug} .et-menu-nav > ul.upwards li ul` : `%%order_class%%.${menu_slug} .nav li ul`;
	// Dropdown Menu Line Color.
	if (fullwidth) {
		await generate_styles(wp, el, {
			base_attr_name: 'dropdown_menu_line_color', selector: dropdown_menu_line_color_selector, hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix',
			css_property: 'border-color', render_slug, type: 'color',
		});
		await generate_styles(wp, el, {
			base_attr_name: 'dropdown_menu_line_color', selector: `%%order_class%%.${menu_slug} .et_mobile_menu`, hover_pseudo_selector_location: 'suffix',
			sticky_pseudo_selector_location: 'prefix', css_property: 'border-color', render_slug, type: 'color',
		});
	} else {
		const dropdown_menu_line_color_values = get_property_values(el.props, 'dropdown_menu_line_color');
		generate_responsive_css(wp, dropdown_menu_line_color_values, dropdown_menu_line_color_selector, 'border-color', render_slug, '', 'color');
		generate_responsive_css(wp, dropdown_menu_line_color_values, `%%order_class%%.${menu_slug} .et_mobile_menu`, 'border-color', render_slug, '', 'color');
		await generate_styles(wp, el, {
			responsive: false, base_attr_name: 'dropdown_menu_line_color', selector: `${dropdown_menu_line_color_selector}, %%order_class%%.${menu_slug} .et_mobile_menu`,
			hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix', css_property: ['background-color', 'border-color'], render_slug, type: 'color',
		});
	}
	// Dropdown Menu Text Color.
	await generate_styles(wp, el, {
		base_attr_name: 'dropdown_menu_text_color', selector: `%%order_class%%.${menu_slug} .nav li ul.sub-menu a`, hover_pseudo_selector_location: 'suffix',
		sticky_pseudo_selector_location: 'prefix', css_property: 'color', important: true, render_slug, type: 'color',
	});
	// Dropdown Menu Active Link Color.
	await generate_styles(wp, el, {
		base_attr_name: 'dropdown_menu_active_link_color', selector: `%%order_class%%.${menu_slug} .nav li ul.sub-menu li.current-menu-item a`, hover_pseudo_selector_location: 'suffix',
		sticky_pseudo_selector_location: 'prefix', css_property: 'color', important: true, render_slug, type: 'color',
	});
	// Mobile Menu Background Color.
	const is_mobile_menu_bg_responsive = is_responsive_enabled(el.props, 'mobile_menu_bg_color');
	mobile_menu_bg_color = php_empty(mobile_menu_bg_color) ? background_color : mobile_menu_bg_color;
	mobile_menu_bg_color_tablet = php_empty(mobile_menu_bg_color_tablet) ? mobile_menu_bg_color : mobile_menu_bg_color_tablet;
	mobile_menu_bg_color_phone = php_empty(mobile_menu_bg_color_phone) ? mobile_menu_bg_color_tablet : mobile_menu_bg_color_phone;
	generate_responsive_css(wp, {
		desktop: esc_html(mobile_menu_bg_color),
		tablet: is_mobile_menu_bg_responsive ? esc_html(mobile_menu_bg_color_tablet) : '',
		phone: is_mobile_menu_bg_responsive ? esc_html(mobile_menu_bg_color_phone) : '',
	}, `%%order_class%%.${menu_slug} .et_mobile_menu, %%order_class%%.${menu_slug} .et_mobile_menu ul`, 'background-color', render_slug, ' !important;', 'color');
	// (the Menu module's 'default' argument is not one generate_styles() reads)
	await generate_styles(wp, el, {
		responsive: false, base_attr_name: 'mobile_menu_bg_color', selector: `%%order_class%%.${menu_slug} .et_mobile_menu, %%order_class%%.${menu_slug} .et_mobile_menu ul`,
		hover_selector: `%%order_class%%.${menu_slug} .et_mobile_menu:hover, %%order_class%%.${menu_slug} .et_mobile_menu ul:hover, %%order_class%%.${menu_slug} .et_mobile_menu:hover ul`,
		...(fullwidth ? {} : { hover_pseudo_selector_location: 'suffix' }), sticky_pseudo_selector_location: 'prefix', css_property: 'background-color', important: true, render_slug, type: 'color',
	});
	// Mobile Menu Text Color.
	await generate_styles(wp, el, {
		base_attr_name: 'mobile_menu_text_color', selector: `%%order_class%%.${menu_slug} .et_mobile_menu a`, hover_pseudo_selector_location: 'suffix',
		sticky_pseudo_selector_location: 'prefix', css_property: 'color', important: true, render_slug, type: 'color',
	});
	await apply_logo_styles(wp, el, render_slug, inner);
	await apply_icon_styles(wp, el, render_slug, 'menu', '%%order_class%% .mobile_nav .mobile_menu_bar:before');
	await apply_icon_styles(wp, el, render_slug, 'search', '%%order_class%% .et_pb_menu__icon.et_pb_menu__search-button, %%order_class%% .et_pb_menu__icon.et_pb_menu__close-search-button');
	await apply_icon_styles(wp, el, render_slug, 'cart', '%%order_class%% .et_pb_menu__icon.et_pb_menu__cart-button');
	// Background layout data attributes.
	const data_background_layout = get_background_layout_attrs(el.props);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	// Module classnames
	add_classname(el, [get_text_orientation_classname(el), `et_dropdown_animation_${dropdown_menu_animation}`]);
	// (the Menu module's $background_layout_tablet and $background_layout_phone are never set: no classes)
	if (fullwidth && el.props.fullwidth_menu === 'on') add_classname(el, `${menu_slug}_fullwidth`);
	if (!php_empty(el.props.logo)) add_classname(el, `${menu_slug}--with-logo`);
	else add_classname(el, `${menu_slug}--without-logo`);
	add_classname(el, `${menu_slug}--style-${menu_style}`);
	// Logo: Add CSS Filters and Mix Blend Mode rules (if set).
	const image_css = (module_definition(el.slug)?.advanced_fields.image as { css?: { main?: string } } | undefined)?.css;
	if (!php_empty(el.props.logo) && image_css) add_classname(el, generate_css_filters(wp, el, render_slug, 'child_', image_css.main ?? '%%order_class%%'));
	const mobile_menu = `<div class="et_mobile_nav_menu">\n\t\t\t\t<div class="mobile_nav closed${submenu_direction === 'upwards' ? ' et_pb_mobile_menu_upwards' : ''}">\n`
		+ '\t\t\t\t\t<span class="mobile_menu_bar"></span>\n\t\t\t\t</div>\n\t\t\t</div>';
	const logo = await render_logo(wp, el), cart = render_cart(el), search = render_search(el), search_form = render_search_form(wp, el);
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

// ET_Builder_Element::__construct: the shortcodes (their settings: the port_setting() calls above), with their defaults (the
// icons' color defaults are the accent color, read per request).
for (const menu_slug of MENU_SLUGS) {
	const fullwidth = menu_slug === 'et_pb_fullwidth_menu';
	add_shortcode(menu_slug, async (wp, atts, content) => _render(wp, menu_slug, atts, content ?? '', render_for(menu_slug), {
		is_structure_element: false,
		// (one text orientation and background layout for every device: their tablet, phone, hover and sticky values are not ported)
		allowed: { text_orientation: ['left', 'center', 'right', 'justified'], background_layout: ['light', 'dark'] },
		defaults: {
			menu_id: '', menu_style: 'left_aligned', submenu_direction: '', active_link_color: '', dropdown_menu_bg_color: '', dropdown_menu_line_color: '',
			dropdown_menu_text_color: '', dropdown_menu_active_link_color: '', mobile_menu_bg_color: '', mobile_menu_text_color: '', logo: '', logo_url: '', logo_url_new_window: 'off',
			logo_alt: '', logo_width: 'auto', logo_max_width: '100%', logo_height: 'auto', logo_max_height: 'none', show_cart_icon: 'off', show_cart_quantity: 'off',
			show_search_icon: 'off', cart_icon_color: await et_builder_accent_color(wp), search_icon_color: await et_builder_accent_color(wp),
			menu_icon_color: await et_builder_accent_color(wp), cart_icon_font_size: '', search_icon_font_size: '', menu_icon_font_size: '', dropdown_menu_animation: 'fade',
			background_color: '#ffffff', use_background_color: 'on', text_orientation: 'left', background_layout: 'light', ...(fullwidth ? { fullwidth_menu: '' } : {}), module_id: '',
		},
	}), THEME);
}
