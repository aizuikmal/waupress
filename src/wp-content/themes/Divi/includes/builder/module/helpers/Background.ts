// ← wp-content/themes/Divi/includes/builder/module/helpers/Background.php: ET_Builder_Module_Helper_Background, the
// background styles of a module's advanced background fields. Ported for a background image and a background color
// (Call To Action, Testimonial, Fullwidth Header, a slide, a social network, a post slider's slides, a post title's featured
// image): on desktop (tablet and phone inherit them, so they print nothing). An image's size, position, repeat and blend
// left at their defaults print nothing; other values, gradients, parallax, videos, patterns, masks and the responsive, hover
// and sticky backgrounds are not ported yet (their attributes throw).
import type { WP } from '../../../../../../../wp-settings';
import { esc_html } from '../../../../../../../html';
import { set_style, type Element } from '../../class-et-builder-element';

// The image settings whose values print (their defaults, or values equal to the global settings, print nothing).
const IMAGE_SETTINGS = ['size', 'image_width', 'image_height', 'position', 'horizontal_offset', 'vertical_offset', 'repeat', 'blend'];

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Background.php ET_Builder_Module_Helper_Background::get_background_style 4.27.6
// (desktop: B. the image, C. the color; see the top of this file)
// The declarations, or '' (A. gradients throw).
export function get_background_style(el: Element, args: { image?: string; important?: string; use_background_image?: true | 'fields_only'; use_background_color?: true | 'fields_only' }): string {
	const props = el.props;
	const important = args.important ?? '';
	let style = '';
	// A. Background Gradient.
	if ((props.use_background_color_gradient ?? 'off') === 'on') throw new Error("BINA's background gradients are not ported yet.");
	// B. Background Image.
	if (args.use_background_image !== 'fields_only') {
		const image = args.image ?? props.background_image ?? '';
		const parallax = props.parallax ?? 'off';
		if (image !== '' && parallax === 'on') throw new Error("BINA's parallax background images are not ported yet.");
		if (image !== '') {
			for (const setting of IMAGE_SETTINGS) {
				if (el.attrs.has(`background_${setting}`)) throw new Error(`BINA's background image setting background_${setting} is not ported yet.`);
			}
			// Size, repeat, position and blend: their defaults print nothing. Only append background image when the image is exist.
			style += `background-image: url(${esc_html(image)})${important};`;
		}
	}
	// C. Background Color.
	if (args.use_background_color !== 'fields_only') {
		const use_color_value = props.use_background_color || 'on'; // get_any_value( …, 'on', true )
		if (use_color_value !== 'off') {
			const color = props.background_color ?? '';
			if (color.startsWith('gcid-')) throw new Error("BINA's global colors (gcid-) are not ported yet.");
			if (color !== '') style += `background-color: ${esc_html(color)}${esc_html(important)}; `;
		}
	}
	return style.replace(/[ \t\n\r\0\x0B]+$/, ''); // rtrim()
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_advanced_background_options 4.27.6
// (the selector is the module's main element or its background css.main, css.important adds !important, use_background_*
// 'fields_only' prints no style of that kind; a module with featured_image_background passes the main post's featured image)
export function process_advanced_background_options(wp: WP, el: Element, function_name: string, css_element: string, important = false, use_color_options: true | 'fields_only' = true,
	extra: { use_background_image?: true | 'fields_only'; image?: string } = {}) {
	const declaration = get_background_style(el, { important: important ? ' !important' : '', use_background_color: use_color_options, use_background_image: extra.use_background_image, image: extra.image });
	if (declaration !== '') set_style(wp, function_name, { selector: css_element, declaration, priority: el.style_priority });
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Slider.php ET_Builder_Module_Helper_Slider::reapply_module_background_on_slide 4.27.6
// (desktop: the featured image shown in the background, no parallax; the module's size, position, repeat and blend are
// cleared as global settings, and get_background_style() is given no fields definition: only the image and the color)
export function reapply_module_background_on_slide(wp: WP, el: Element, args: { slide_post_id: number; post_featured_image: string; render_slug: string }) {
	// 1. Exit if featured image doesn't exist on current slide
	if (!args.post_featured_image) return;
	// 2. Exit if featured image is not shown; 3. not placed in background; 4. parallax is activated
	if (el.props.show_image !== 'on' || el.props.image_placement !== 'background' || el.props.parallax === 'on') return;
	const declaration = get_background_style(el, { image: args.post_featured_image });
	if (declaration !== '') set_style(wp, args.render_slug, { selector: `%%order_class%% .et_pb_post_slide-${args.slide_post_id}`, declaration, priority: el.style_priority });
}
