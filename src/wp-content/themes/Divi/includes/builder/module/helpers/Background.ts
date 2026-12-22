// ← wp-content/themes/Divi/includes/builder/module/helpers/Background.php: ET_Builder_Module_Helper_Background, the
// background styles of a module's advanced background fields. Ported for a module whose background color has a default
// (Call To Action, Testimonial): that color, on desktop. Gradients, images, videos, patterns, masks and the responsive,
// hover and sticky backgrounds are not ported yet (their attributes throw before the render).
import type { WP } from '../../../../../../../wp-settings';
import { esc_html } from '../../../../../../../html';
import { set_style, type Element } from '../../class-et-builder-element';

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_advanced_background_options 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/Background.php ET_Builder_Module_Helper_Background::get_background_style 4.27.6
// (desktop: the background color; the selector is the module's main element, no !important)
export function process_advanced_background_options(wp: WP, el: Element, function_name: string, css_element: string) {
	// C. Background Color.
	const use_color_value = el.props.use_background_color || 'on'; // get_any_value( …, 'on', true )
	if (use_color_value === 'off') return;
	const color = el.props.background_color ?? '';
	if (color.startsWith('gcid-')) throw new Error("BINA's global colors (gcid-) are not ported yet.");
	if (color === '') return;
	set_style(wp, function_name, { selector: css_element, declaration: `background-color: ${esc_html(color)};`, priority: el.style_priority });
}
