// ← wp-content/themes/Divi/includes/builder/module/Icon.php: ET_Builder_Module_Icon, the Icon module. Ported with its default
// settings (the arrow icon, 96px, the accent color, centered) and its main attributes (font_icon: Divi's extended icons,
// icon_color, align, url, url_new_window, title_text): no Font Awesome icons, box shadow, animation or icon width, one
// value for every device (the alignment's tablet and phone rules print as Divi prints them).
import type { WP } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { get_post_meta } from '../../../../../../wp-includes/post';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import { _render, add_classname, background_mask, background_pattern, generate_styles, module_classname, module_id, type Element } from '../class-et-builder-element';
import { et_builder_accent_color, et_pb_get_alignment } from '../functions';
import { et_pb_get_extended_font_icon_value, et_pb_maybe_fa_font_icon } from '../feature/icon-manager/ExtendedFontIcons';
import { et_pb_multi_view_options, render_element, type FilterArgs } from './helpers/MultiViewOptions';
import { generate_responsive_css } from './helpers/ResponsiveOptions';

const icon_element_selector = '%%order_class%% .et_pb_icon_wrap .et-pb-icon';
const icon_element_classname = 'et-pb-icon';

// @ports wp-content/themes/Divi/includes/builder/module/Icon.php ET_Builder_Module_Icon::get_alignment 4.27.6 (not responsive:
// tablet and phone have none)
const get_alignment = (el: Element, device = 'desktop') => et_pb_get_alignment(device === 'desktop' ? el.props.align ?? '' : '');

// @ports wp-content/themes/Divi/includes/builder/module/Icon.php ET_Builder_Module_Icon::multi_view_filter_value 4.27.6 (the
// icon's glyph is looked up in the icon list: done before the render, which cannot wait)
const filter_value = (icon_glyph: string) => (raw_value: string, args: FilterArgs) => (raw_value && raw_value !== '0' && args.name === 'font_icon' ? icon_glyph : raw_value);

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_filter_resolve_default_dynamic_content 4.27.6
// (post_featured_image_title_text, for a singular post: its featured image's title)
async function post_featured_image_title_text(wp: WP): Promise<string> {
	const post = wp.globals.post;
	if (!post) return '';
	const thumbnail_id = Number.parseInt(String(await get_post_meta(wp, post.ID, '_thumbnail_id') || '0'), 10) || 0;
	if (thumbnail_id) throw new Error("BINA's Icon title from the page's featured image (post_featured_image_title_text) is not ported yet.");
	return '';
}

// @ports wp-content/themes/Divi/includes/builder/module/Icon.php ET_Builder_Module_Icon::render 4.27.6 (default settings and the
// main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	if (et_pb_maybe_fa_font_icon(el.props.font_icon)) throw new Error("BINA's Font Awesome icons (et_pb_icon) are not ported yet.");
	const glyph = el.props.font_icon ? await et_pb_get_extended_font_icon_value(wp, el.props.font_icon, true) : '';
	const multi_view = et_pb_multi_view_options(el, filter_value(glyph));
	let title_text = el.props.title_text;
	const { url, url_new_window } = el.props;
	const align = get_alignment(el), align_tablet = get_alignment(el, 'tablet'), align_phone = get_alignment(el, 'phone');
	const animation_style = el.props.animation_style ?? '';
	const box_shadow_style = el.props.box_shadow_style ?? '';
	// Responsive Icon Alignment (every device: tablet and phone have no alignment of their own, so their margins print).
	const align_values: Record<string, Record<string, string>> = {
		desktop: { 'text-align': esc_html(align), [`margin-${align}`]: align !== '' && align !== '0' && align !== 'center' ? '0' : '' },
		tablet: {
			'text-align': esc_html(align_tablet), 'margin-left': align_tablet !== 'left' ? 'auto' : '', 'margin-right': align_tablet !== 'left' ? 'auto' : '',
			[`margin-${align_tablet}`]: align_tablet !== '' && align_tablet !== '0' && align_tablet !== 'center' ? '0' : '',
		},
		phone: {
			'text-align': esc_html(align_phone), 'margin-left': align_phone !== 'left' ? 'auto' : '', 'margin-right': align_phone !== 'left' ? 'auto' : '',
			[`margin-${align_phone}`]: align_phone !== '' && align_phone !== '0' && align_phone !== 'center' ? '0' : '',
		},
	};
	generate_responsive_css(wp, align_values, '%%order_class%%', '', render_slug, '', 'alignment');
	if (!title_text || title_text === '0') title_text = await post_featured_image_title_text(wp);
	const icon_hover_selector = icon_element_selector.replace(icon_element_classname, `${icon_element_classname}:hover`);
	// Font Icon Style.
	await generate_styles(wp, el, { utility_arg: 'icon_font_family', render_slug, base_attr_name: 'font_icon', important: true, selector: icon_element_selector, hover_selector: icon_hover_selector, processor: 'process_extended_icon' });
	// Font Icon Color Style.
	await generate_styles(wp, el, { base_attr_name: 'icon_color', selector: icon_element_selector, css_property: 'color', render_slug, type: 'color', hover_selector: icon_hover_selector });
	// Font Icon Size Style.
	await generate_styles(wp, el, { base_attr_name: 'icon_width', selector: icon_element_selector, css_property: 'font-size', render_slug, type: 'range', hover_selector: icon_hover_selector });
	let output = await render_element(wp, multi_view, { content: '{{font_icon}}', attrs: { class: icon_element_classname } });
	const box_shadow_overlay_wrap_class = box_shadow_style !== 'none' ? 'has-box-shadow-overlay' : '';
	const box_shadow_overlay_element = box_shadow_style !== 'none' ? '<div class="box-shadow-overlay"></div>' : '';
	output = `<span class="et_pb_icon_wrap ${box_shadow_overlay_wrap_class}">${box_shadow_overlay_element}${background_pattern(el)}${background_mask(el)}${output}</span>`;
	const title_attr = title_text && title_text !== '0' ? `title="${esc_attr(title_text)}"` : '';
	if (url !== '') output = `<a href="${esc_url(url)}"${url_new_window === 'on' ? ' target="_blank"' : ''} ${title_attr}>${output}</a>`;
	// Module classnames.
	if (!['', 'none'].includes(animation_style)) add_classname(el, 'et-waypoint');
	return `<div${module_id(el)} class="${module_classname(el)}">
				${output}
			</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders (the icon color's default is the accent
// color, read per request).
add_shortcode('et_pb_icon', async (wp, atts, content) => _render(wp, 'et_pb_icon', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { font_icon: null, icon_color: null, icon_width: null, align: ['left', 'center', 'right'], url: null, url_new_window: ['on', 'off'], title_text: null },
	// The color and size go through generate_styles: their tablet, phone and hover values print.
	responsive: ['icon_color', 'icon_width'], hover: ['icon_color', 'icon_width'],
	defaults: {
		font_icon: '&#x21;||divi', icon_color: await et_builder_accent_color(wp), icon_width: '96px', title_text: '', url: '', url_new_window: 'off', align: 'center',
		animation_style: '', box_shadow_style: 'none', module_id: '',
	},
}), THEME);
