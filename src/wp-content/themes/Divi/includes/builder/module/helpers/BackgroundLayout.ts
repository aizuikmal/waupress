// ← wp-content/themes/Divi/includes/builder/module/helpers/BackgroundLayout.php: ET_Builder_Module_Helper_Background_Layout,
// the light / dark text classes of the modules with a "Text Color" setting. One layout for every device (the responsive,
// hover and sticky layouts are not ported yet).
import { get_property_values } from './ResponsiveOptions';

// @ports wp-content/themes/Divi/includes/builder/module/helpers/BackgroundLayout.php ET_Builder_Module_Helper_Background_Layout::get_background_layout_class 4.27.6
// (is_text_color: the et_pb_text_color_dark class of a light layout)
export function get_background_layout_class(props: Record<string, string>, is_skip_desktop = false, is_text_color = false): string[] {
	const background_layout = get_property_values(props, 'background_layout').desktop;
	const background_layout_class_names = !is_skip_desktop ? [`et_pb_bg_layout_${background_layout}`] : [];
	// Text color class names.
	if (is_text_color && background_layout === 'light') background_layout_class_names.push('et_pb_text_color_dark');
	return background_layout_class_names;
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/BackgroundLayout.php ET_Builder_Module_Helper_Background_Layout::get_background_layout_attrs 4.27.6
// (no hover or sticky layout)
export const get_background_layout_attrs = (_props: Record<string, string>) => '';
