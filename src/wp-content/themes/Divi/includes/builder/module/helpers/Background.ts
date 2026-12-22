// ← wp-content/themes/Divi/includes/builder/module/helpers/Background.php: ET_Builder_Module_Helper_Background, the
// background styles of a module's advanced background fields. Ported for a background color that has a default or is
// saved with the module (Call To Action, Testimonial, Fullwidth Header, a slide, a social network): that color, on
// desktop (tablet and phone inherit it, so they print nothing). Gradients, images, videos, patterns, masks and the
// responsive, hover and sticky backgrounds are not ported yet (their attributes throw before the render).
import type { WP } from '../../../../../../../wp-settings';
import { esc_html } from '../../../../../../../html';
import { set_style, type Element } from '../../class-et-builder-element';

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_advanced_background_options 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/Background.php ET_Builder_Module_Helper_Background::get_background_style 4.27.6
// (desktop: the background color; the selector is the module's main element or its background css.main, css.important
// adds !important, use_background_color 'fields_only' prints no color)
export function process_advanced_background_options(wp: WP, el: Element, function_name: string, css_element: string, important = false, use_color_options: true | 'fields_only' = true) {
	// C. Background Color.
	if (use_color_options === 'fields_only') return;
	const use_color_value = el.props.use_background_color || 'on'; // get_any_value( …, 'on', true )
	if (use_color_value === 'off') return;
	const color = el.props.background_color ?? '';
	if (color.startsWith('gcid-')) throw new Error("BINA's global colors (gcid-) are not ported yet.");
	if (color === '') return;
	set_style(wp, function_name, { selector: css_element, declaration: `background-color: ${esc_html(color)}${important ? ' !important' : ''};`, priority: el.style_priority });
}
