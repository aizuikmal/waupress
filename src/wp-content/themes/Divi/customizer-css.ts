// ← wp-content/themes/Divi/functions.php et_divi_add_customizer_css and its helpers (et_pb_print_css,
// et_pb_print_styles_css, et_pb_print_font_style): the CSS for what the Customizer sets (fonts, colours, sizes,
// header, buttons…), kept out of functions.ts for its size. Only what differs from Divi's defaults prints.
// The CSS is minified (et_core_data_utils_minify_css), so the whitespace written here does not matter.
// WooCommerce is not supported here: et_is_woocommerce_plugin_active() is false and its selectors are left out.
import type { WP } from '../../../wp-settings';
import type { PhpValue } from '../../../php';
import { esc_attr, esc_html } from '../../../html';
import { sanitize_text_field } from '../../../wp-includes/formatting';
import { apply_filters } from '../../../wp-includes/plugin';
import { et_get_option, strval } from './epanel/custom_functions';

// PHP's conversions, as the PHP code relies on them.
const intval = (v: unknown): number => {
	if (typeof v === 'number') return Math.trunc(v);
	if (typeof v === 'boolean') return v ? 1 : 0;
	const m = /^\s*[+-]?\d+/.exec(strval(v));
	return m ? Number.parseInt(m[0], 10) : 0;
};
const absint = (v: unknown) => Math.abs(intval(v));
const floatval = (v: unknown): number => {
	if (typeof v === 'number') return v;
	if (typeof v === 'boolean') return v ? 1 : 0;
	const m = /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(strval(v));
	return m ? Number.parseFloat(m[0]) : 0;
};
// A number as PHP prints it (floats with 14 significant digits).
const num = (n: number) => (Number.isInteger(n) ? String(n) : String(Number(n.toPrecision(14))));
// round(): halves away from zero.
const round = (n: number) => Math.sign(n) * Math.round(Math.abs(n));
const E = (v: unknown) => esc_html(typeof v === 'number' ? num(v) : strval(v));
const empty = (v: unknown) => v === undefined || v === null || v === false || v === '' || v === '0' || v === 0;
const is_none = (v: string) => v === '' || v === 'none';

// et_builder_maybe_wrap_css_selector() as the CSS below calls it ($css): wrapped on a custom post type's builder page or a Theme
// Builder layout's (core.ts), else as it is.
type Css = (selector: string, suffix?: string | false) => string;
const plain_css: Css = (selector, suffix = '') => `${selector} ${suffix === false ? '' : suffix}`.trim();
const wrapped_css: Css = (selector, suffix = '') => et_builder_wrap_css_selector(selector, suffix);

// ET_BUILDER_CSS_WRAPPER_PREFIX, ET_BUILDER_CSS_LAYOUT_PREFIX, ET_BUILDER_CSS_PREFIX (framework.php)
const ET_BUILDER_CSS_WRAPPER_PREFIX = '.et-db', ET_BUILDER_CSS_LAYOUT_PREFIX = '#et-boc .et-l';
const ET_BUILDER_CSS_PREFIX = `${ET_BUILDER_CSS_WRAPPER_PREFIX} ${ET_BUILDER_CSS_LAYOUT_PREFIX}`;
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_maybe_wrap_css_selector 4.27.6 (the wrapping, once it is decided
// that selectors are wrapped: et_builder_should_wrap_css_selectors, or the builder's styles in a Theme Builder layout; the inside
// selectors put in the pattern as they are, as PHP does)
export function et_builder_wrap_css_selector(selector: string, suffix: string | boolean = '', clone = true, inside_selectors = ''): string {
	if (typeof suffix === 'boolean') { clone = suffix; suffix = ''; }
	let result = '';
	if (clone) result += suffix ? `${selector} ${suffix}, ` : `${selector}, `;
	const inside_selector_pattern = `\\.et[_-](?:pb|fb)[_-]${inside_selectors !== '' ? `|${inside_selectors}` : ''}`;
	const m = new RegExp(`^(html[^ ]*)?(?: *)(body[^ ]*)?(?: *)(.*?)(?: *)([^ ]*(?:${inside_selector_pattern}).+)`).exec(selector);
	if (suffix) {
		// Selector targets html element using a custom class, else the body element either directly or using a custom class.
		result += /et_fb_preview|et_fb_desktop_mode/.test(selector) ? `${selector} ${ET_BUILDER_CSS_PREFIX} ${suffix}` : `${selector}${ET_BUILDER_CSS_PREFIX} ${suffix}`;
	} else if (m) {
		// The selector includes elements outside builder content so we can't just prepend the wrapper to it.
		const [, html = '', body = '', outside = '', inside = ''] = m;
		result += [html, body + ET_BUILDER_CSS_WRAPPER_PREFIX, outside, ET_BUILDER_CSS_LAYOUT_PREFIX, inside].filter(p => p !== '').join(' ');
	} else result += `${ET_BUILDER_CSS_PREFIX} ${selector}`;
	return result.trim();
}

// @ports wp-content/themes/Divi/functions.php et_pb_print_font_style 4.27.6
export function et_pb_print_font_style(styles: PhpValue = '', important = ''): string {
	let out = '';
	if (styles !== '' && styles !== false && styles !== null && styles !== undefined) {
		const list = strval(styles).split('|');
		if (important) important = ` ${important}`;
		out += list.includes('bold') ? `font-weight: bold${important}; ` : `font-weight: normal${important}; `;
		out += list.includes('italic') ? `font-style: italic${important}; ` : `font-style: normal${important}; `;
		out += list.includes('uppercase') ? `text-transform: uppercase${important}; ` : `text-transform: none${important}; `;
		out += list.includes('underline') ? `text-decoration: underline${important}; ` : `text-decoration: none${important}; `;
	}
	return esc_html(out);
}

type PrintSetting = { key: string; type: string; default: PhpValue; selector: string; important?: boolean };

// @ports wp-content/themes/Divi/functions.php et_pb_print_css 4.27.6
async function et_pb_print_css(wp: WP, setting: PrintSetting): Promise<string> {
	const important = setting.important ? '!important' : '';
	const value = await et_get_option(wp, setting.key, setting.default);
	// $value != $setting['default']: PHP's loose comparison (numbers as numbers).
	const loose_equal = (a: PhpValue, b: PhpValue) => {
		const numeric = (x: PhpValue) => typeof x === 'number' || (typeof x === 'string' && x.trim() !== '' && !Number.isNaN(Number(x)));
		return numeric(a) && numeric(b) ? Number(a) === Number(b) : strval(a) === strval(b);
	};
	if (value === false || loose_equal(value, setting.default)) return '';
	const s = esc_html(setting.selector), v = E(value);
	switch (setting.type) {
		case 'font-size': return `${s} { font-size: ${v}px ${important}; }`;
		case 'font-size-post-header': {
			const posts_font_size = intval(value) * (26 / 30);
			return `body.home-posts #left-area .et_pb_post h2, body.archive #left-area .et_pb_post h2, body.search #left-area .et_pb_post h2 { font-size:${E(posts_font_size)}px }
						body.single .et_post_meta_wrapper h1 { font-size:${v}px; }`;
		}
		case 'font-style': return `${s} { ${et_pb_print_font_style(value, important)} }`;
		case 'letter-spacing': return `${s} { letter-spacing: ${v}px ${important}; }`;
		case 'line-height': return `${s} { line-height: ${v}em ${important}; }`;
		case 'color': return `${s} { color: ${v}; }`;
		case 'background-color': return `${s} { background-color: ${v}; }`;
		case 'border-radius': return `${s} { -moz-border-radius: ${v}px; -webkit-border-radius: ${v}px; border-radius: ${v}px; }`;
		case 'width': return `${s} { width: ${v}px; }`;
		case 'height': return `${s} { height: ${v}px; }`;
		case 'padding': return `${s} { padding: ${v}px; }`;
		case 'padding-top-bottom': return `${s} { padding: ${v}px 0; }`;
		case 'padding-tabs': return `${s} { padding: ${E(intval(value) * 0.5)}px ${v}px; }`;
		case 'padding-fullwidth-slider': return `${s} { padding: ${v}% 0; }`;
		case 'padding-slider': return `${s} { padding: ${v}% ${E(intval(value) / 2)}%; }`;
		case 'social-icon-size': {
			const margin = intval(value) * 0.57, dimension = intval(value) * 2;
			return `.et_pb_social_media_follow li a.icon{ margin-right: ${E(margin)}px; width: ${E(dimension)}px; height: ${E(dimension)}px; }
					.et_pb_social_media_follow li a.icon::before{ width: ${E(dimension)}px; height: ${E(dimension)}px; font-size: ${v}px; line-height: ${E(dimension)}px; }`;
		}
	}
	return '';
}

// @ports wp-content/themes/Divi/functions.php et_pb_print_styles_css 4.27.6
async function et_pb_print_styles_css(wp: WP, settings: PrintSetting[]): Promise<string> {
	let out = '';
	for (const setting of settings) out += await et_pb_print_css(wp, setting);
	return out;
}

// The quote, link and post text that follow the body's font size and weight.
const BODY_TEXT = ['.et_pb_column_1_2 .et_quote_content blockquote cite', '.et_pb_column_1_2 .et_link_content a.et_link_main_url', '.et_pb_column_1_3 .et_quote_content blockquote cite',
	'.et_pb_column_3_8 .et_quote_content blockquote cite', '.et_pb_column_1_4 .et_quote_content blockquote cite', '.et_pb_blog_grid .et_quote_content blockquote cite',
	'.et_pb_column_1_3 .et_link_content a.et_link_main_url', '.et_pb_column_3_8 .et_link_content a.et_link_main_url', '.et_pb_column_1_4 .et_link_content a.et_link_main_url',
	'.et_pb_blog_grid .et_link_content a.et_link_main_url'];
// The headings that take h4's size.
const H4_LIKE = ['.et_pb_circle_counter h3', '.et_pb_number_counter h3', '.et_pb_column_1_3 .et_pb_post h2', '.et_pb_column_1_4 .et_pb_post h2', '.et_pb_blog_grid h2',
	'.et_pb_column_1_3 .et_quote_content blockquote p', '.et_pb_column_3_8 .et_quote_content blockquote p', '.et_pb_column_1_4 .et_quote_content blockquote p',
	'.et_pb_blog_grid .et_quote_content blockquote p', '.et_pb_column_1_3 .et_link_content h2', '.et_pb_column_3_8 .et_link_content h2', '.et_pb_column_1_4 .et_link_content h2',
	'.et_pb_blog_grid .et_link_content h2', '.et_pb_column_1_3 .et_audio_content h2', '.et_pb_column_3_8 .et_audio_content h2', '.et_pb_column_1_4 .et_audio_content h2',
	'.et_pb_blog_grid .et_audio_content h2', '.et_pb_column_3_8 .et_pb_audio_module_content h2', '.et_pb_column_1_3 .et_pb_audio_module_content h2',
	'.et_pb_gallery_grid .et_pb_gallery_item h3', '.et_pb_portfolio_grid .et_pb_portfolio_item h2', '.et_pb_filterable_portfolio_grid .et_pb_portfolio_item h2'];
// The grid titles that take h5's size.
const GRID_TITLES = ['.et_pb_gallery_grid .et_pb_gallery_item h3', '.et_pb_portfolio_grid .et_pb_portfolio_item h2', '.et_pb_filterable_portfolio_grid .et_pb_portfolio_item h2',
	'.et_pb_column_1_4 .et_pb_audio_module_content h2'];
const list = (css: Css, selectors: string[], suffix: string | false = false) => selectors.map(s => css(s, suffix)).join(',\n');
const H1_LIKE = (css: Css) => [css('h1'), css('h1.et_pb_contact_main_title'), css('.et_pb_title_container h1')].join(',\n');
const H2_LIKE = (css: Css) => [css('h2'), css('.product .related h2'), css('.et_pb_column_1_2 .et_quote_content blockquote p', false)].join(',\n');

// The heading sizes for a header font size (the main, tablet and phone blocks; the tablet and phone ones size h1
// alone and the slide title in the slider module).
function heading_sizes(css: Css, size: number, responsive: boolean): string {
	let out = responsive ? `${css('h1')} { font-size: ${E(size)}px; }` : `${H1_LIKE(css)} { font-size: ${E(size)}px; }`;
	out += `${H2_LIKE(css)} { font-size: ${E(intval(size * 0.86))}px; }
		${css('h3')} { font-size: ${E(intval(size * 0.73))}px; }
		${css('h4')},
		${list(css, H4_LIKE)} { font-size: ${E(intval(size * 0.6))}px; }`;
	if (responsive) {
		out += `${css('.et_pb_slider.et_pb_module .et_pb_slides .et_pb_slide_description .et_pb_slide_title', false)} { font-size: ${E(intval(size * 1.53))}px; }
			${list(css, GRID_TITLES)} { font-size: ${E(intval(size * 0.53))}px; }
			${css('h5')} { font-size: ${E(intval(size * 0.53))}px; }
			${css('h6')} { font-size: ${E(intval(size * 0.47))}px; }`;
	} else {
		out += `${css('h5')} { font-size: ${E(intval(size * 0.53))}px; }
			${css('h6')} { font-size: ${E(intval(size * 0.47))}px; }
			${css('.et_pb_slide_description .et_pb_slide_title', false)} { font-size: ${E(intval(size * 1.53))}px; }
			${list(css, GRID_TITLES)} { font-size: ${E(intval(size * 0.53))}px; }`;
	}
	return out;
}

// The body text sizes (the tablet and phone blocks).
const body_sizes = (css: Css, body: string, size: number) => `${body},
	${list(css, BODY_TEXT)} { font-size: ${E(size)}px; }
	${css('.et_pb_slider.et_pb_module .et_pb_slides .et_pb_slide_content', false)},
	${css('.et_pb_best_value', false)} { font-size: ${E(intval(size * 1.14))}px; }`;

// @ports wp-content/themes/Divi/functions.php et_divi_add_customizer_css 4.27.6 (the CSS; the page resource is
// et_divi_customizer_css_resource in core/components/PageResource.ts)
export async function et_divi_customizer_css(wp: WP): Promise<string> {
	// (imported here: the builder's core.ts adds hooks when it loads)
	const { et_builder_should_wrap_css_selectors } = await import('./includes/builder/core');
	const css = (await et_builder_should_wrap_css_selectors(wp)) ? wrapped_css : plain_css;
	const opt = (name: string, fallback: PhpValue = '', force = false) => et_get_option(wp, name, fallback, force);
	const str = async (name: string, fallback: PhpValue = '', force = false) => strval(await opt(name, fallback, force));
	const css_output: string[] = [];

	// Legacy settings
	const legacy_primary_nav_color = (await opt('primary_nav_text_color', 'Dark')) === 'Light' ? '#ffffff' : 'rgba(0,0,0,0.6)';
	const legacy_secondary_nav_color = (await opt('secondary_nav_text_color', 'Light')) === 'Light' ? '#ffffff' : 'rgba(0,0,0,0.7)';

	const color_scheme = await str('color_schemes', 'none');
	const body_font_size = absint(await opt('body_font_size', '14'));
	const body_font_height = floatval(await opt('body_font_height', '1.7'));
	const body_header_size = absint(await opt('body_header_size', '30'));
	const body_header_style = await opt('body_header_style', '', true);
	const body_header_spacing = intval(await opt('body_header_spacing', '0'));
	const body_header_height = floatval(await opt('body_header_height', '1'));
	const body_font_color = await opt('font_color', '#666666');
	const body_header_color = await opt('header_color', '#666666');
	const heading_font_weight = absint(await opt('heading_font_weight', '500'));
	const body_font_weight = absint(await opt('body_font_weight', '500'));
	const accent_color = await opt('accent_color', '#2ea3f2');
	const link_color = await opt('link_color', accent_color);
	const content_width = absint(await opt('content_width', '1080'));
	const large_content_width = intval(content_width * 1.25);
	const use_sidebar_width = await opt('use_sidebar_width', false);
	const sidebar_width = intval(await opt('sidebar_width', 21));
	const section_padding = absint(await opt('section_padding', '4'));
	const row_padding = absint(await opt('row_padding', '2'));
	const tablet_header_font_size = absint(await opt('tablet_header_font_size', '30'));
	const tablet_body_font_size = absint(await opt('tablet_body_font_size', '14'));
	const tablet_section_height = absint(await opt('tablet_section_height', '50'));
	const tablet_row_height = absint(await opt('tablet_row_height', '30'));
	const phone_header_font_size = absint(await opt('phone_header_font_size', tablet_header_font_size));
	const phone_body_font_size = absint(await opt('phone_body_font_size', tablet_body_font_size));
	const phone_section_height = absint(await opt('phone_section_height', tablet_section_height));
	const phone_row_height = absint(await opt('phone_row_height', tablet_row_height));
	const header_style = await opt('header_style', 'left');
	const menu_height = absint(await opt('menu_height', '66'));
	const logo_height = absint(await opt('logo_height', '54'));
	const menu_margin_top = absint(await opt('menu_margin_top', '0'));
	const menu_link = await opt('menu_link', legacy_primary_nav_color);
	const menu_link_active = await opt('menu_link_active', '#2ea3f2');
	const vertical_nav = await opt('vertical_nav', false);
	const hide_primary_logo = await opt('hide_primary_logo', 'false');
	const hide_fixed_logo = await opt('hide_fixed_logo', 'false');
	const default_primary_nav_font_size = 14;
	const primary_nav_font_size = absint(await opt('primary_nav_font_size', default_primary_nav_font_size));
	const primary_nav_font_spacing = intval(await opt('primary_nav_font_spacing', '0'));
	const primary_nav_bg = await opt('primary_nav_bg', '#ffffff');
	const primary_nav_font_style = await opt('primary_nav_font_style', '', true);
	const primary_nav_dropdown_bg = await opt('primary_nav_dropdown_bg', primary_nav_bg);
	const primary_nav_dropdown_link_color = await opt('primary_nav_dropdown_link_color', menu_link);
	const primary_nav_dropdown_line_color = await opt('primary_nav_dropdown_line_color', accent_color);
	const mobile_menu_link = await opt('mobile_menu_link', menu_link);
	const mobile_primary_nav_bg = await opt('mobile_primary_nav_bg', primary_nav_bg);
	const secondary_nav_font_size = absint(await opt('secondary_nav_font_size', '12'));
	const secondary_nav_font_spacing = intval(await opt('secondary_nav_font_spacing', '0'));
	const secondary_nav_font_style = await opt('secondary_nav_font_style', '', true);
	const secondary_nav_text_color_new = await opt('secondary_nav_text_color_new', legacy_secondary_nav_color);
	const secondary_nav_bg = await opt('secondary_nav_bg', await opt('accent_color', '#2ea3f2'));
	const secondary_nav_dropdown_bg = await opt('secondary_nav_dropdown_bg', secondary_nav_bg);
	const secondary_nav_dropdown_link_color = await opt('secondary_nav_dropdown_link_color', secondary_nav_text_color_new);
	const fixed_primary_nav_font_size = absint(await opt('fixed_primary_nav_font_size', primary_nav_font_size));
	const fixed_primary_nav_bg = await opt('fixed_primary_nav_bg', primary_nav_bg);
	const fixed_secondary_nav_bg = await opt('fixed_secondary_nav_bg', secondary_nav_bg);
	const fixed_menu_height = absint(await opt('minimized_menu_height', '40'));
	const fixed_menu_link = await opt('fixed_menu_link', menu_link);
	const fixed_menu_link_active = await opt('fixed_menu_link_active', menu_link_active);
	const fixed_secondary_menu_link = await opt('fixed_secondary_menu_link', secondary_nav_text_color_new);
	const footer_bg = await opt('footer_bg', '#222222');
	const footer_widget_link_color = await opt('footer_widget_link_color', '#ffffff');
	const footer_widget_text_color = await opt('footer_widget_text_color', '#ffffff');
	const footer_widget_header_color = await opt('footer_widget_header_color', accent_color);
	const footer_widget_bullet_color = await opt('footer_widget_bullet_color', accent_color);
	const widget_header_font_size = intval(await opt('widget_header_font_size', body_header_size * 0.6));
	const widget_body_font_size = absint(await opt('widget_body_font_size', body_font_size));
	const widget_body_line_height = floatval(await opt('widget_body_line_height', '1.7'));
	const button_text_size = absint(await opt('all_buttons_font_size', '20'));
	const button_text_color = await opt('all_buttons_text_color', '');
	const button_bg_color = await opt('all_buttons_bg_color', 'rgba(0,0,0,0)');
	const button_border_width = absint(await opt('all_buttons_border_width', '2'));
	const button_border_color = await opt('all_buttons_border_color', '#ffffff');
	const button_border_radius = absint(await opt('all_buttons_border_radius', '3'));
	const button_text_style = await opt('all_buttons_font_style', '', true);
	const button_icon = await opt('all_buttons_selected_icon', '5');
	const button_spacing = intval(await opt('all_buttons_spacing', '0'));
	const button_icon_color = await opt('all_buttons_icon_color', '#ffffff');
	const button_text_color_hover = await opt('all_buttons_text_color_hover', '');
	const button_bg_color_hover = await opt('all_buttons_bg_color_hover', 'rgba(255,255,255,0.2)');
	const button_border_color_hover = await opt('all_buttons_border_color_hover', 'rgba(0,0,0,0)');
	const button_border_radius_hover = absint(await opt('all_buttons_border_radius_hover', '3'));
	const button_spacing_hover = intval(await opt('all_buttons_spacing_hover', '0'));
	const button_icon_size = 1.6 * button_text_size;
	const slide_nav_show_top_bar = await opt('slide_nav_show_top_bar', true);
	const slide_nav_bg = await opt('slide_nav_bg', accent_color);
	const slide_nav_links_color = await opt('slide_nav_links_color', '#ffffff');
	const slide_nav_links_color_active = await opt('slide_nav_links_color_active', '#ffffff');
	const slide_nav_top_color = await opt('slide_nav_top_color', 'rgba(255,255,255,0.6)');
	const slide_nav_search = await opt('slide_nav_search', 'rgba(255,255,255,0.6)');
	const slide_nav_search_bg = await opt('slide_nav_search_bg', 'rgba(0,0,0,0.2)');
	const slide_nav_width = intval(await opt('slide_nav_width', '320'));
	const slide_nav_font_style = await opt('slide_nav_font_style', '', true);
	const slide_nav_font_size = intval(await opt('slide_nav_font_size', '14'));
	const slide_nav_top_font_size = intval(await opt('slide_nav_top_font_size', '14'));
	const slide_nav_font_spacing = intval(await opt('slide_nav_font_spacing', '0'));
	const fullscreen_nav_font_size = intval(await opt('fullscreen_nav_font_size', '30'));
	const fullscreen_nav_top_font_size = intval(await opt('fullscreen_nav_top_font_size', '18'));

	// The Visual Builder styles its post content, not the body (not ported yet: always the body).
	const body = 'body';
	const nonempty_style = (v: PhpValue) => v !== '';
	const rgba = (v: PhpValue) => strval(v).slice(0, 4) === 'rgba';

	// --------->>> BEGIN THEME CUSTOMIZER CSS <<<---------
	let o = '';
	o += `${body},
		${list(css, BODY_TEXT)},
		${css('body', '.et_pb_bg_layout_light .et_pb_post p')},
		${css('body', '.et_pb_bg_layout_dark .et_pb_post p')} { font-size: ${E(body_font_size)}px; }
		${css('.et_pb_slide_content', false)},
		${css('.et_pb_best_value', false)} { font-size: ${E(intval(body_font_size * 1.14))}px; }`;
	if (body_font_color !== '#666666') o += `${body} { color: ${E(body_font_color)}; }`;
	if (body_header_color !== '#666666') o += `${['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map(h => css(h)).join(',\n')} { color: ${E(body_header_color)}; }`;
	if (body_font_height !== 1.7) o += `${body} { line-height: ${E(body_font_height)}em; }`;
	if (body_font_weight !== 500) {
		o += `${body},
			${list(css, BODY_TEXT)},
			${css('body', '.et_pb_bg_layout_light .et_pb_post p')},
			${css('body', '.et_pb_bg_layout_dark .et_pb_post p')} { font-weight: ${E(body_font_weight)}; }
			${css('.et_pb_slide_content', false)},
			${css('.et_pb_best_value', false)} { font-weight: ${E(body_font_weight)}; }`;
	}
	if (accent_color !== '#2ea3f2') {
		const a = E(accent_color);
		o += `#et_search_icon:hover, .mobile_menu_bar:before, .mobile_menu_bar:after, .et_toggle_slide_menu:after, .et-social-icon a:hover,
			${css('.et_pb_sum')}, ${css('.et_pb_pricing li a', false)}, ${css('.et_pb_pricing_table_button', false)}, ${css('.et_overlay:before')},
			${css('.entry-summary p.price ins')}, ${css('.et_pb_member_social_links a:hover', false)}, ${css('.et_pb_widget li a:hover')},
			${css('.et_pb_filterable_portfolio .et_pb_portfolio_filters li a.active', false)}, ${css('.et_pb_filterable_portfolio .et_pb_portofolio_pagination ul li a.active', false)},
			${css('.et_pb_gallery .et_pb_gallery_pagination ul li a.active', false)}, .wp-pagenavi span.current, .wp-pagenavi a:hover,
			${css('.nav-single a')}, ${css('.tagged_as a')}, ${css('.posted_in a')} { color: ${a}; }
			${css('.et_pb_contact_submit', false)}, ${css('.et_password_protected_form .et_submit_button', false)}, ${css('.et_pb_bg_layout_light .et_pb_newsletter_button', false)},
			${css('.comment-reply-link', false)}, ${css('.form-submit .et_pb_button', false)}, ${css('.et_pb_bg_layout_light .et_pb_promo_button', false)},
			${css('.et_pb_bg_layout_light .et_pb_more_button', false)}, ${css('.et_pb_contact p input[type="checkbox"]:checked + label i:before', false)},
			${css('.et_pb_bg_layout_light.et_pb_module.et_pb_button', false)} { color: ${a}; }
			${css('.footer-widget h4')} { color: ${a}; }
			${css('.et-search-form')}, ${css('.nav li ul')}, ${css('.et_mobile_menu')}, ${css('.footer-widget li:before')}, ${css('.et_pb_pricing li:before', false)},
			${css('blockquote')} { border-color: ${a}; }
			${css('.et_pb_counter_amount', false)}, ${css('.et_pb_featured_table .et_pb_pricing_heading', false)}, ${css('.et_quote_content')}, ${css('.et_link_content')},
			${css('.et_audio_content')}, ${css('.et_pb_post_slider.et_pb_bg_layout_dark', false)}, ${css('.et_slide_in_menu_container')},
			${css('.et_pb_contact p input[type="radio"]:checked + label i:before', false)} { background-color: ${a}; }`;
	}
	if (content_width !== 1080) {
		o += `${css('.container')}, ${css('.et_pb_row', false)}, ${css('.et_pb_slider .et_pb_container', false)}, ${css('.et_pb_fullwidth_section .et_pb_title_container', false)},
			${css('.et_pb_fullwidth_section .et_pb_title_featured_container', false)},
			${css('.et_pb_fullwidth_header:not(.et_pb_fullscreen) .et_pb_fullwidth_header_container', false)} { max-width: ${E(content_width)}px; }
			.et_boxed_layout #page-container, .et_boxed_layout.et_non_fixed_nav.et_transparent_nav #page-container #top-header,
			.et_boxed_layout.et_non_fixed_nav.et_transparent_nav #page-container #main-header, .et_fixed_nav.et_boxed_layout #page-container #top-header,
			.et_fixed_nav.et_boxed_layout #page-container #main-header, .et_boxed_layout #page-container .container,
			${css('.et_boxed_layout', '#page-container .et_pb_row')} { max-width: ${E(intval(await opt('content_width', '1080')) + 160)}px; }`;
	}
	if (link_color !== '#2ea3f2') o += `${css('a')} { color: ${E(link_color)}; }`;
	if (primary_nav_bg !== '#ffffff') o += `#main-header, #main-header .nav li ul, .et-search-form, #main-header .et_mobile_menu { background-color: ${E(primary_nav_bg)}; }`;
	if (primary_nav_dropdown_bg !== primary_nav_bg) o += `#main-header .nav li ul { background-color: ${E(primary_nav_dropdown_bg)}; }`;
	if (primary_nav_dropdown_line_color !== accent_color) o += `${css('.nav li ul')} { border-color: ${E(primary_nav_dropdown_line_color)}; }`;
	if (secondary_nav_bg === '#2ea3f2' && accent_color !== '#2ea3f2') {
		o += `#page-container #top-header { background-color: ${E(accent_color)} !important; }
			#et-secondary-nav li ul { background-color: ${E(accent_color)}; }`;
	}
	if (secondary_nav_bg !== '#2ea3f2') {
		o += `.et_secondary_nav_enabled #page-container #top-header { background-color: ${E(secondary_nav_bg)} !important; }
			#et-secondary-nav li ul { background-color: ${E(secondary_nav_bg)}; }`;
	}
	if (secondary_nav_dropdown_bg !== secondary_nav_bg) o += `#et-secondary-nav li ul { background-color: ${E(secondary_nav_dropdown_bg)}; }`;
	if (secondary_nav_text_color_new !== '#ffffff') o += `#top-header, #top-header a { color: ${E(secondary_nav_text_color_new)}; }`;
	if (secondary_nav_dropdown_link_color !== secondary_nav_text_color_new) o += `#et-secondary-nav li ul a { color: ${E(secondary_nav_dropdown_link_color)}; }`;
	if (menu_link !== 'rgba(0,0,0,0.6)') {
		const m = E(menu_link);
		o += `.et_header_style_centered .mobile_nav .select_page, .et_header_style_split .mobile_nav .select_page, .et_nav_text_color_light #top-menu > li > a,
			.et_nav_text_color_dark #top-menu > li > a, #top-menu a, ${css('.et_mobile_menu li a')}, ${css('.et_nav_text_color_light .et_mobile_menu li a')},
			${css('.et_nav_text_color_dark .et_mobile_menu li a')}, #et_search_icon:before, .et_search_form_container input, span.et_close_search_field:after,
			#et-top-navigation .et-cart-info { color: ${m}; }
			.et_search_form_container input::-moz-placeholder { color: ${m}; }
			.et_search_form_container input::-webkit-input-placeholder { color: ${m}; }
			.et_search_form_container input:-ms-input-placeholder { color: ${m}; }`;
	}
	if (primary_nav_dropdown_link_color !== menu_link) o += `#main-header .nav li ul a { color: ${E(primary_nav_dropdown_link_color)}; }`;
	if (secondary_nav_font_size !== 12 || secondary_nav_font_style !== '' || secondary_nav_font_spacing !== 0) {
		o += `#top-header, #top-header a, #et-secondary-nav li li a, #top-header .et-social-icon a:before {
			${secondary_nav_font_size !== 12 ? `font-size: ${E(secondary_nav_font_size)}px;` : ''}
			${secondary_nav_font_style !== '' ? esc_html(et_pb_print_font_style(secondary_nav_font_style)) : ''}
			${secondary_nav_font_spacing !== 0 ? `letter-spacing: ${E(secondary_nav_font_spacing)}px;` : ''} }`;
	}
	if (primary_nav_font_size !== default_primary_nav_font_size) {
		o += `#top-menu li a { font-size: ${E(primary_nav_font_size)}px; }
			body.et_vertical_nav .container.et_search_form_container .et-search-form input { font-size: ${E(primary_nav_font_size)}px !important; }`;
	}
	if (primary_nav_font_spacing !== 0 || primary_nav_font_style !== '') {
		const rules = `${primary_nav_font_style !== '' ? esc_html(et_pb_print_font_style(primary_nav_font_style)) : ''}
			${primary_nav_font_spacing !== 0 ? `letter-spacing: ${E(primary_nav_font_spacing)}px;` : ''}`;
		o += `#top-menu li a, .et_search_form_container input { ${rules} }
			.et_search_form_container input::-moz-placeholder { ${rules} }
			.et_search_form_container input::-webkit-input-placeholder { ${rules} }
			.et_search_form_container input:-ms-input-placeholder { ${rules} }`;
	}
	if (menu_link_active !== '#2ea3f2') {
		if (color_scheme !== 'none') {
			o += ['red', 'pink', 'orange', 'green'].map(c => `.et_color_scheme_${c} #top-menu li.current-menu-ancestor > a, .et_color_scheme_${c} #top-menu li.current-menu-item > a, .et_color_scheme_${c} #top-menu li.current_page_item${c === 'pink' ? '>' : ' >'} a,`).join('\n');
		}
		o += `#top-menu li.current-menu-ancestor > a, #top-menu li.current-menu-item > a, #top-menu li.current_page_item > a { color: ${E(menu_link_active)}; }`;
	}
	if (footer_bg !== '#222222') o += `#main-footer { background-color: ${E(footer_bg)}; }`;
	if (footer_widget_link_color !== '#fff' && footer_widget_link_color !== '#ffffff') {
		o += `#footer-widgets .footer-widget a, #footer-widgets .footer-widget li a, #footer-widgets .footer-widget li a:hover { color: ${E(footer_widget_link_color)}; }`;
	}
	if (footer_widget_text_color !== '#fff' && footer_widget_text_color !== '#ffffff') o += `.footer-widget { color: ${E(footer_widget_text_color)}; }`;
	if (footer_widget_header_color !== '#2ea3f2') {
		o += `#main-footer .footer-widget h4, #main-footer .widget_block h1, #main-footer .widget_block h2, #main-footer .widget_block h3, #main-footer .widget_block h4,
			#main-footer .widget_block h5, #main-footer .widget_block h6 { color: ${E(footer_widget_header_color)}; }`;
	}
	if (footer_widget_bullet_color !== '#2ea3f2') o += `.footer-widget li:before { border-color: ${E(footer_widget_bullet_color)}; }`;
	if (body_font_size !== widget_body_font_size) o += `.footer-widget, .footer-widget li, .footer-widget li a, #footer-info { font-size: ${E(widget_body_font_size)}px; }`;
	// Widget
	const footer_widget_body = '.footer-widget .et_pb_widget div, .footer-widget .et_pb_widget ul, .footer-widget .et_pb_widget ol, .footer-widget .et_pb_widget label';
	o += await et_pb_print_styles_css(wp, [
		{ key: 'widget_header_font_style', type: 'font-style', default: '', selector: '#main-footer .footer-widget h4, #main-footer .widget_block h1, #main-footer .widget_block h2, #main-footer .widget_block h3, #main-footer .widget_block h4, #main-footer .widget_block h5, #main-footer .widget_block h6' },
		{ key: 'widget_body_font_style', type: 'font-style', default: '', selector: footer_widget_body },
		{ key: 'widget_body_line_height', type: 'line-height', default: '', selector: footer_widget_body },
	]);
	// Footer widget bullet fix: half the line height, less half the bullet.
	if (widget_body_line_height !== 1.7 || widget_body_font_size !== 14) {
		const top = (widget_body_line_height * widget_body_font_size) / 2 - 3;
		o += `#footer-widgets .footer-widget li:before { top: ${E(top)}px; }`;
	}
	// Footer Menu
	o += await et_pb_print_styles_css(wp, [
		{ key: 'footer_menu_background_color', type: 'background-color', default: 'rgba(255,255,255,0.05)', selector: '#et-footer-nav' },
		{ key: 'footer_menu_text_color', type: 'color', default: '#bbbbbb', selector: '.bottom-nav, .bottom-nav a, .bottom-nav li.current-menu-item a' },
		{ key: 'footer_menu_active_link_color', type: 'color', default: '#bbbbbb', selector: '#et-footer-nav .bottom-nav li.current-menu-item a' },
		{ key: 'footer_menu_letter_spacing', type: 'letter-spacing', default: 0, selector: '.bottom-nav' },
		{ key: 'footer_menu_font_style', type: 'font-style', default: '', selector: '.bottom-nav a' },
		{ key: 'footer_menu_font_size', type: 'font-size', default: 14, selector: '.bottom-nav, .bottom-nav a' },
	]);
	// Bottom Bar
	o += await et_pb_print_styles_css(wp, [
		{ key: 'bottom_bar_background_color', type: 'background-color', default: 'rgba(0,0,0,0.32)', selector: '#footer-bottom' },
		{ key: 'bottom_bar_text_color', type: 'color', default: '#666666', selector: '#footer-info, #footer-info a' },
		{ key: 'bottom_bar_font_style', type: 'font-style', default: '', selector: '#footer-info, #footer-info a' },
		{ key: 'bottom_bar_font_size', type: 'font-size', default: 14, selector: '#footer-info' },
		{ key: 'bottom_bar_social_icon_size', type: 'font-size', default: 24, selector: '#footer-bottom .et-social-icon a' },
		{ key: 'bottom_bar_social_icon_color', type: 'color', default: '#666666', selector: '#footer-bottom .et-social-icon a' },
	]);
	if (rgba(primary_nav_bg)) o += '#main-header { box-shadow: none; }';
	if (rgba(fixed_primary_nav_bg) || (rgba(primary_nav_bg) && fixed_primary_nav_bg === '#ffffff')) o += '.et-fixed-header#main-header { box-shadow: none !important; }';
	if (button_text_size !== 20 || !empty(button_text_color) || button_bg_color !== 'rgba(0,0,0,0)' || button_border_width !== 2 || button_border_color !== '#ffffff'
		|| button_border_radius !== 3 || button_text_style !== '' || button_spacing !== 0) {
		o += `${css('body', '.et_pb_button')} {
			${button_text_size !== 20 ? `font-size: ${E(button_text_size)}px;` : ''}
			${button_bg_color !== 'rgba(0,0,0,0)' ? `background-color: ${E(button_bg_color)};` : ''}
			${button_border_width !== 2 ? `border-width: ${E(button_border_width)}px !important;` : ''}
			${button_border_color !== '#ffffff' ? `border-color: ${E(button_border_color)};` : ''}
			${button_border_radius !== 3 ? `border-radius: ${E(button_border_radius)}px;` : ''}
			${button_text_style !== '' ? `${esc_html(et_pb_print_font_style(button_text_style))};` : ''}
			${button_spacing !== 0 ? `letter-spacing: ${E(button_spacing)}px;` : ''} }
			${css('body.et_pb_button_helper_class', '.et_pb_button')},
			${css('body.et_pb_button_helper_class', '.et_pb_module.et_pb_button')} { ${!empty(button_text_color) ? `color: ${E(button_text_color)};` : ''} }`;
	}
	if (button_icon !== '5' || button_icon_color !== '#ffffff' || button_text_size !== 20) {
		let rules = '';
		if (button_icon !== '5') {
			const icon = strval(button_icon).replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); // htmlspecialchars_decode
			rules += button_icon === "'" ? `content: "${icon}";` : `content: '${icon}';`;
			rules += `font-size: ${E(button_text_size)}px;`;
		} else rules += `font-size: ${E(button_icon_size)}px;`;
		if (button_icon_color !== '#ffffff') rules += `color: ${E(button_icon_color)};`;
		o += `${css('body', '.et_pb_button:after')} { ${rules} }`;
	}
	if (!empty(button_text_color_hover) || button_bg_color_hover !== 'rgba(255,255,255,0.2)' || button_border_color_hover !== 'rgba(0,0,0,0)' || button_border_radius_hover !== 3 || button_spacing_hover !== 0) {
		o += `${esc_attr(css('body', '.et_pb_bg_layout_light.et_pb_button:hover'))},
			${esc_attr(css('body', '.et_pb_bg_layout_light .et_pb_button:hover'))},
			${esc_attr(css('body', '.et_pb_button:hover'))} {
			${!empty(button_text_color_hover) ? `color: ${E(button_text_color_hover)} !important;` : ''}
			${button_bg_color_hover !== 'rgba(255,255,255,0.2)' ? `background-color: ${E(button_bg_color_hover)};` : ''}
			${button_border_color_hover !== 'rgba(0,0,0,0)' ? `border-color: ${E(button_border_color_hover)} !important;` : ''}
			${button_border_radius_hover !== 3 ? `border-radius: ${E(button_border_radius_hover)}px;` : ''}
			${button_spacing_hover !== 0 ? `letter-spacing: ${E(button_spacing_hover)}px;` : ''} }`;
	}
	if (body_header_style !== '' || body_header_spacing !== 0 || body_header_height !== 1.0) {
		o += `${['h1', 'h2', 'h3', 'h4', 'h5', 'h6', '.et_quote_content blockquote p'].map(h => css(h)).join(',\n')},
			${css('.et_pb_slide_description .et_pb_slide_title', false)} {
			${body_header_style !== '' ? esc_html(et_pb_print_font_style(body_header_style)) : ''}
			${body_header_spacing !== 0 ? `letter-spacing: ${E(body_header_spacing)}px;` : ''}
			${body_header_height !== 1.0 ? `line-height: ${E(body_header_height)}em;` : ''} }`;
	}
	// Blog Meta
	const post_meta = 'body.home-posts #left-area .et_pb_post .post-meta, body.archive #left-area .et_pb_post .post-meta, body.search #left-area .et_pb_post .post-meta, body.single #left-area .et_pb_post .post-meta';
	o += await et_pb_print_styles_css(wp, [
		{ key: 'post_meta_height', type: 'line-height', default: 1, selector: post_meta },
		{ key: 'post_meta_spacing', type: 'letter-spacing', default: 0, selector: post_meta },
		{ key: 'post_meta_style', type: 'font-style', default: '', selector: post_meta },
	]);
	// Blog Title
	const post_header = 'body.home-posts #left-area .et_pb_post h2, body.archive #left-area .et_pb_post h2, body.search #left-area .et_pb_post h2, body.single .et_post_meta_wrapper h1';
	o += await et_pb_print_styles_css(wp, [
		{ key: 'post_header_height', type: 'line-height', default: 1, selector: post_header },
		{ key: 'post_header_spacing', type: 'letter-spacing', default: 0, selector: post_header },
		{ key: 'post_header_style', type: 'font-style', default: '', selector: post_header },
	]);
	if (header_style === 'slide' || header_style === 'fullscreen') o += slide_in_menu_css();
	o += `@media only screen and ( min-width: 981px ) { ${await desktop_css()} }
		@media only screen and ( min-width: ${E(large_content_width)}px) {
			${css('.et_pb_row', false)} { padding: ${E(intval(large_content_width * row_padding / 100))}px 0; }
			${css('.et_pb_section', false)} { padding: ${E(intval(large_content_width * section_padding / 100))}px 0; }
			.single.et_pb_pagebuilder_layout.et_full_width_page .et_post_meta_wrapper { padding-top: ${E(intval(large_content_width * row_padding / 100 * 3))}px; }
			${css('.et_pb_fullwidth_section', false)} { padding: 0; }
		}`;
	if (body_header_size !== 30) o += heading_sizes(css, body_header_size, false);
	if (heading_font_weight !== 500) {
		const w = E(heading_font_weight);
		o += `${H1_LIKE(css)} { font-weight: ${w}; }
			${H2_LIKE(css)} { font-weight: ${w}; }
			${css('h3')} { font-weight: ${w}; }
			${css('h4')}, ${list(css, H4_LIKE)} { font-weight: ${w}; }
			${css('h5')} { font-weight: ${w}; }
			${css('h6')} { font-weight: ${w}; }
			${css('.et_pb_slide_description .et_pb_slide_title', false)} { font-weight: ${w}; }
			${list(css, GRID_TITLES)} { font-weight: ${w}; }`;
	}
	o += `@media only screen and ( max-width: 980px ) {`;
	if (mobile_primary_nav_bg !== primary_nav_bg) o += `#main-header, #main-header .nav li ul, .et-search-form, #main-header .et_mobile_menu { background-color: ${E(mobile_primary_nav_bg)}; }`;
	if (menu_link !== mobile_menu_link) {
		const m = E(mobile_menu_link);
		o += `.et_header_style_centered .mobile_nav .select_page, .et_header_style_split .mobile_nav .select_page, .et_mobile_menu li a, .mobile_menu_bar:before, .et_nav_text_color_light #top-menu > li > a, .et_nav_text_color_dark #top-menu > li > a, #top-menu a, .et_mobile_menu li a, #et_search_icon:before, #et_top_search .et-search-form input, .et_search_form_container input, #et-top-navigation .et-cart-info { color: ${m}; }
			.et_close_search_field:after { color: ${m} !important; }
			.et_search_form_container input::-moz-placeholder { color: ${m}; }
			.et_search_form_container input::-webkit-input-placeholder { color: ${m}; }
			.et_search_form_container input:-ms-input-placeholder { color: ${m}; }`;
	}
	if (tablet_body_font_size !== 14 && body_font_size !== tablet_body_font_size) o += body_sizes(css, body, tablet_body_font_size);
	if (tablet_header_font_size !== 30 && tablet_header_font_size !== body_header_size) o += heading_sizes(css, tablet_header_font_size, true);
	if (tablet_section_height !== 50) {
		o += `${css('.et_pb_section', false)} { padding: ${E(tablet_section_height)}px 0; }
			${css('.et_pb_section.et_pb_fullwidth_section', false)} { padding: 0; }`;
	}
	if (tablet_row_height !== 30) o += `${css('.et_pb_row', false)}, ${css('.et_pb_column .et_pb_row_inner', false)} { padding: ${E(tablet_row_height)}px 0; }`;
	o += `}
		@media only screen and ( max-width: 767px ) {`;
	if (phone_body_font_size !== 14 && phone_body_font_size !== tablet_body_font_size) o += body_sizes(css, body, phone_body_font_size);
	if (phone_header_font_size !== 30 && tablet_header_font_size !== phone_header_font_size) o += heading_sizes(css, phone_header_font_size, true);
	if (phone_section_height !== 50 && tablet_section_height !== phone_section_height) {
		o += `${css('.et_pb_section', false)} { padding: ${E(phone_section_height)}px 0; }
			${css('.et_pb_section.et_pb_fullwidth_section', false)} { padding: 0; }`;
	}
	if (phone_row_height !== 30 && tablet_row_height !== phone_row_height) o += `${css('.et_pb_row', false)}, ${css('.et_pb_column .et_pb_row_inner', false)} { padding: ${E(phone_row_height)}px 0; }`;
	o += '}';
	css_output.push(await apply_filters(wp, 'et_divi_theme_customizer_css_output', o));

	// --------->>> BEGIN FONTS CSS <<<---------
	// (imported here: functions.ts and the builder's core.ts load after this file, so static imports would move their callbacks)
	const { et_pb_get_specific_default_font } = await import('./functions');
	const { et_builder_get_font_family } = await import('./includes/builder/core');
	const font_family = async (font: string) => sanitize_text_field(await et_builder_get_font_family(wp, font));
	const fonts: string[] = [];
	for (const name of ['heading_font', 'body_font', 'all_buttons_font', 'primary_nav_font', 'secondary_nav_font', 'slide_nav_font']) {
		fonts.push(sanitize_text_field(et_pb_get_specific_default_font(await str(name, 'none'))));
	}
	const [et_gf_heading_font, et_gf_body_font, et_gf_buttons_font, et_gf_primary_nav_font, et_gf_secondary_nav_font, et_gf_slide_nav_font] = fonts;
	// (each rule as the template indents it: the minifier keeps one tab of the first one's, after the parts' "\n")
	let fonts_css = '';
	if (fonts.some(f => !is_none(f))) {
		if (!is_none(et_gf_heading_font)) {
			fonts_css += `\t\t\t\t${['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map(h => css(h)).join(',\n')} { ${await font_family(et_gf_heading_font)} }`;
		}
		if (!is_none(et_gf_body_font)) fonts_css += `\t\t\t\tbody, ${css('input')}, ${css('textarea')}, ${css('select')} { ${await font_family(et_gf_body_font)} }`;
		if (!is_none(et_gf_buttons_font)) fonts_css += `\t\t\t\t${css('.et_pb_button', false)} { ${await font_family(et_gf_buttons_font)} }`;
		if (!is_none(et_gf_primary_nav_font)) fonts_css += `\t\t\t\t#main-header, #et-top-navigation { ${await font_family(et_gf_primary_nav_font)} }`;
		if (!is_none(et_gf_secondary_nav_font)) fonts_css += `\t\t\t\t#top-header .container { ${await font_family(et_gf_secondary_nav_font)} }`;
		if (!is_none(et_gf_slide_nav_font)) fonts_css += `\t\t\t\t.et_slide_in_menu_container, .et_slide_in_menu_container .et-search-field{ ${await font_family(et_gf_slide_nav_font)} }`;
	} // <<<--------- END FONTS CSS --------->>>
	css_output.push(await apply_filters(wp, 'et_divi_fonts_css_output', fonts_css));

	// The sidebar width (kept apart so the Customizer's preview can switch it).
	if (!empty(use_sidebar_width) && sidebar_width !== 21 && sidebar_width >= 19 && sidebar_width <= 33) {
		const content = `${100 - sidebar_width}%`, sidebar = `${sidebar_width}%`;
		css_output.push(await apply_filters(wp, 'et_divi_sidebar_width_css_output', `body #page-container #sidebar { width:${E(sidebar)}; }
				body #page-container #left-area { width:${E(content)}; }
				.et_right_sidebar #main-content .container:before { right:${E(sidebar)} !important; }
				.et_left_sidebar #main-content .container:before { left:${E(sidebar)} !important; }`));
	}
	// The module customizer CSS prints only on builder pages with font sizes not yet migrated to the global defaults
	// (et_core_is_builder_used_on_current_request() && builder_custom_defaults_unmigrated): builder pages take the
	// unified styles instead, which are not ported yet.
	return css_output.join('\\n'); // implode( '\n', … ): a backslash and an n, which set_data() removes

	// The slide-in and fullscreen header's menu.
	function slide_in_menu_css(): string {
		let s = '';
		if (empty(slide_nav_show_top_bar)) s += '.et_slide_menu_top { display: none; }';
		if (accent_color !== slide_nav_bg) s += `body #page-container .et_slide_in_menu_container { background: ${E(slide_nav_bg)}; }`;
		if (slide_nav_links_color !== '#ffffff') {
			s += `.et_slide_in_menu_container #mobile_menu_slide li span.et_mobile_menu_arrow:before,
				.et_slide_in_menu_container #mobile_menu_slide li a { color: ${E(slide_nav_links_color)}; }`;
		}
		if (slide_nav_links_color_active !== '#ffffff') {
			s += `.et_slide_in_menu_container #mobile_menu_slide li.current-menu-item span.et_mobile_menu_arrow:before,
				.et_slide_in_menu_container #mobile_menu_slide li.current-menu-item a { color: ${E(slide_nav_links_color_active)}; }`;
		}
		if (slide_nav_top_color !== 'rgba(255,255,255,0.6)') {
			const c = E(slide_nav_top_color);
			s += `.et_slide_in_menu_container .et_slide_menu_top, .et_slide_in_menu_container .et_slide_menu_top a, .et_slide_in_menu_container .et_slide_menu_top input { color: ${c}; }
				.et_slide_in_menu_container .et_slide_menu_top .et-search-form input, .et_slide_in_menu_container .et_slide_menu_top .et-search-form button#searchsubmit_header:before { color: ${c}; }
				.et_slide_in_menu_container .et_slide_menu_top .et-search-form input::-webkit-input-placeholder { color: ${c}; }
				.et_slide_in_menu_container .et_slide_menu_top .et-search-form input::-moz-placeholder { color: ${c}; }
				.et_slide_in_menu_container .et_slide_menu_top .et-search-form input:-ms-input-placeholder { color: ${c}; }
				.et_header_style_fullscreen .et_slide_in_menu_container span.mobile_menu_bar.et_toggle_fullscreen_menu:before { color: ${c}; }
				.et_header_style_fullscreen .et_slide_menu_top .et-search-form { border-color: ${c}; }`;
		}
		if (slide_nav_search !== 'rgba(255,255,255,0.6)') {
			const c = E(slide_nav_search), f = '.et_header_style_slide .et_slide_in_menu_container .et_slide_menu_top .et-search-form';
			s += `${f} input, ${f} button#searchsubmit_header:before { color: ${c}; }
				${f} input::-webkit-input-placeholder { color: ${c}; }
				${f} input::-moz-placeholder { color: ${c}; }
				${f} input:-ms-input-placeholder { color: ${c}; }`;
		}
		if (slide_nav_search_bg !== 'rgba(0,0,0,0.2)') s += `.et_header_style_slide .et_slide_in_menu_container .et_slide_menu_top .et-search-form { background: ${E(slide_nav_search_bg)} !important; }`;
		if (slide_nav_width !== 320) s += `.et_header_style_slide .et_slide_in_menu_container { width: ${E(slide_nav_width)}px; }`;
		if (slide_nav_font_style !== '') {
			s += `.et_slide_in_menu_container, .et_slide_in_menu_container .et-search-field, .et_slide_in_menu_container a,
				.et_slide_in_menu_container #et-info span { ${esc_html(et_pb_print_font_style(slide_nav_font_style))} }`;
		}
		if (slide_nav_font_size !== 14) s += `.et_header_style_slide .et_slide_in_menu_container .et_mobile_menu li a { font-size: ${E(slide_nav_font_size)}px; }`;
		const top_sizes = (style: string, size: number) => `.et_header_style_${style} .et_slide_in_menu_container, .et_header_style_${style} .et_slide_in_menu_container input.et-search-field,
				.et_header_style_${style} .et_slide_in_menu_container a, .et_header_style_${style} .et_slide_in_menu_container #et-info span,
				.et_header_style_${style} .et_slide_menu_top ul.et-social-icons a, .et_header_style_${style} .et_slide_menu_top span { font-size: ${E(size)}px; }
				.et_header_style_${style} .et_slide_in_menu_container .et-search-field::-moz-placeholder { font-size: ${E(size)}px; }
				.et_header_style_${style} .et_slide_in_menu_container .et-search-field::-webkit-input-placeholder { font-size: ${E(size)}px; }
				.et_header_style_${style} .et_slide_in_menu_container .et-search-field:-ms-input-placeholder { font-size: ${E(size)}px; }`;
		if (slide_nav_top_font_size !== 14) s += top_sizes('slide', slide_nav_top_font_size);
		if (fullscreen_nav_font_size !== 30) {
			s += `.et_header_style_fullscreen .et_slide_in_menu_container .et_mobile_menu li a { font-size: ${E(fullscreen_nav_font_size)}px; }
				.et_slide_in_menu_container #mobile_menu_slide li.current-menu-item a,
				.et_slide_in_menu_container #mobile_menu_slide li a { padding: ${E(fullscreen_nav_font_size / 2)}px 0; }`;
		}
		if (fullscreen_nav_top_font_size !== 18) s += top_sizes('fullscreen', fullscreen_nav_top_font_size);
		if (slide_nav_font_spacing !== 0) {
			const v = E(slide_nav_font_spacing);
			s += `.et_slide_in_menu_container, .et_slide_in_menu_container .et-search-field { letter-spacing: ${v}px; }
				.et_slide_in_menu_container .et-search-field::-moz-placeholder { letter-spacing: ${v}px; }
				.et_slide_in_menu_container .et-search-field::-webkit-input-placeholder { letter-spacing: ${v}px; }
				.et_slide_in_menu_container .et-search-field:-ms-input-placeholder { letter-spacing: ${v}px; }`;
		}
		return s;
	}

	// The desktop sizes (min-width: 981px).
	async function desktop_css(): Promise<string> {
		let s = '';
		if (section_padding !== 4) {
			s += `${css('.et_pb_section', false)} { padding: ${E(section_padding)}% 0; }
				${css('.et_pb_fullwidth_section', false)} { padding: 0; }`;
		}
		if (row_padding !== 2) s += `${css('.et_pb_row', false)} { padding: ${E(row_padding)}% 0; }`;
		if (intval(body_header_size * 0.6) !== widget_header_font_size) {
			s += `#main-footer .footer-widget h4, #main-footer .widget_block h1, #main-footer .widget_block h2, #main-footer .widget_block h3, #main-footer .widget_block h4,
				#main-footer .widget_block h5, #main-footer .widget_block h6 { font-size: ${E(widget_header_font_size)}px; }`;
		}
		if (menu_height !== 66) {
			s += `.et_header_style_left #et-top-navigation, .et_header_style_split #et-top-navigation  { padding: ${E(round(menu_height / 2))}px 0 0 0; }
				.et_header_style_left #et-top-navigation nav > ul > li > a, .et_header_style_split #et-top-navigation nav > ul > li > a { padding-bottom: ${E(round(menu_height / 2))}px; }
				.et_header_style_split .centered-inline-logo-wrap { width: ${E(menu_height)}px; margin: -${E(menu_height)}px 0; }
				.et_header_style_split .centered-inline-logo-wrap #logo { max-height: ${E(menu_height)}px; }
				.et_pb_svg_logo.et_header_style_split .centered-inline-logo-wrap #logo { height: ${E(menu_height)}px; }
				.et_header_style_centered #top-menu > li > a { padding-bottom: ${E(round(menu_height * 0.18))}px; }
				.et_header_style_slide #et-top-navigation, .et_header_style_fullscreen #et-top-navigation { padding: ${E(round((menu_height - 18) / 2))}px 0 ${E(round((menu_height - 18) / 2))}px 0 !important; }
				${empty(vertical_nav) ? `.et_header_style_centered #main-header .logo_container { height: ${E(menu_height)}px; }` : ''}`;
		}
		if (logo_height !== 54 && ['left', 'slide', 'fullscreen'].includes(strval(header_style))) {
			s += `#logo { max-height: ${E(`${logo_height}%`)}; }
				.et_pb_svg_logo #logo { height: ${E(`${logo_height}%`)}; }`;
		}
		if (logo_height !== 64 && header_style === 'centered') {
			s += `.et_header_style_centered #logo { max-height: ${E(`${logo_height}%`)}; }
				.et_pb_svg_logo.et_header_style_centered #logo { height: ${E(`${logo_height}%`)}; }`;
		}
		if (!empty(vertical_nav) && !empty(await opt('logo_height'))) {
			s += `#main-header .logo_container { width: ${E(`${logo_height}%`)}; }
				.et_header_style_centered #main-header .logo_container, .et_header_style_split #main-header .logo_container { margin: 0 auto; }`;
		}
		if (!empty(vertical_nav) && menu_margin_top !== 0) s += `.et_vertical_nav #et-top-navigation { margin-top: ${E(`${menu_margin_top}px`)};}`;
		if (hide_primary_logo !== 'false' || hide_fixed_logo !== 'false') {
			s += `.et_header_style_centered.et_hide_primary_logo #main-header:not(.et-fixed-header) .logo_container, .et_header_style_centered.et_hide_fixed_logo #main-header.et-fixed-header .logo_container { height: ${E(menu_height * 0.18)}px; }`;
		}
		if (fixed_menu_height !== 40) {
			const h = E(fixed_menu_height), half = E(round((fixed_menu_height - 18) / 2));
			s += `.et_header_style_left .et-fixed-header #et-top-navigation, .et_header_style_split .et-fixed-header #et-top-navigation { padding: ${E(intval(round(fixed_menu_height / 2)))}px 0 0 0; }
				.et_header_style_left .et-fixed-header #et-top-navigation nav > ul > li > a, .et_header_style_split .et-fixed-header #et-top-navigation nav > ul > li > a  { padding-bottom: ${E(round(fixed_menu_height / 2))}px; }
				.et_header_style_centered header#main-header.et-fixed-header .logo_container { height: ${h}px; }
				.et_header_style_split #main-header.et-fixed-header .centered-inline-logo-wrap { width: ${h}px; margin: -${h}px 0;  }
				.et_header_style_split .et-fixed-header .centered-inline-logo-wrap #logo { max-height: ${h}px; }
				.et_pb_svg_logo.et_header_style_split .et-fixed-header .centered-inline-logo-wrap #logo { height: ${h}px; }
				.et_header_style_slide .et-fixed-header #et-top-navigation, .et_header_style_fullscreen .et-fixed-header #et-top-navigation { padding: ${half}px 0 ${half}px 0 !important; }`;
		}
		if (logo_height !== 54 && header_style === 'split') {
			s += `.et_header_style_split #main-header .centered-inline-logo-wrap { width: auto; height: ${E((menu_height / 100) * logo_height + 14)}px; }
				.et_header_style_split #main-header.et-fixed-header .centered-inline-logo-wrap { width: auto; height: ${E((fixed_menu_height / 100) * logo_height + 14)}px; }
				.et_header_style_split .centered-inline-logo-wrap #logo, .et_header_style_split .et-fixed-header .centered-inline-logo-wrap #logo { height: auto; max-height: 100%; }`;
		}
		if (fixed_secondary_nav_bg !== '#2ea3f2') {
			s += `.et_fixed_nav #page-container .et-fixed-header#top-header { background-color: ${E(fixed_secondary_nav_bg)} !important; }
				.et_fixed_nav #page-container .et-fixed-header#top-header #et-secondary-nav li ul { background-color: ${E(fixed_secondary_nav_bg)}; }`;
		}
		if (fixed_primary_nav_bg !== primary_nav_bg) s += `.et-fixed-header#main-header, .et-fixed-header#main-header .nav li ul, .et-fixed-header .et-search-form { background-color: ${E(fixed_primary_nav_bg)}; }`;
		if (fixed_primary_nav_font_size !== primary_nav_font_size) s += `.et-fixed-header #top-menu li a { font-size: ${E(fixed_primary_nav_font_size)}px; }`;
		if (fixed_menu_link !== 'rgba(0,0,0,0.6)') {
			const c = E(fixed_menu_link);
			s += `.et-fixed-header #top-menu a, .et-fixed-header #et_search_icon:before, .et-fixed-header #et_top_search .et-search-form input, .et-fixed-header .et_search_form_container input, .et-fixed-header .et_close_search_field:after, .et-fixed-header #et-top-navigation .et-cart-info { color: ${c} !important; }
				.et-fixed-header .et_search_form_container input::-moz-placeholder { color: ${c} !important; }
				.et-fixed-header .et_search_form_container input::-webkit-input-placeholder { color: ${c} !important; }
				.et-fixed-header .et_search_form_container input:-ms-input-placeholder { color: ${c} !important; }`;
		}
		if (fixed_menu_link_active !== '#2ea3f2') {
			s += `.et-fixed-header #top-menu li.current-menu-ancestor > a, .et-fixed-header #top-menu li.current-menu-item > a,
				.et-fixed-header #top-menu li.current_page_item > a { color: ${E(fixed_menu_link_active)} !important; }`;
		}
		if (fixed_secondary_menu_link !== '#ffffff') s += `.et-fixed-header#top-header a { color: ${E(fixed_secondary_menu_link)}; }`;
		// Blog Meta & Title
		s += await et_pb_print_styles_css(wp, [
			{ key: 'post_meta_font_size', type: 'font-size', default: 14, selector: post_meta },
			{ key: 'post_header_font_size', type: 'font-size-post-header', default: 30, selector: '' },
		]);
		return s;
	}
}
