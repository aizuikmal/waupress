// ← wp-content/themes/Divi/includes/builder/module/helpers/BackgroundLayout.php: ET_Builder_Module_Helper_Background_Layout,
// the light / dark text classes of the modules with a "Text Color" setting. One layout for every device (the responsive,
// hover and sticky layouts are not ported yet).
import { get_property_values } from './ResponsiveOptions';

// @ports wp-content/themes/Divi/includes/builder/module/helpers/BackgroundLayout.php ET_Builder_Module_Helper_Background_Layout::get_background_layout_class 4.27.6
export function get_background_layout_class(props: Record<string, string>, is_skip_desktop = false): string[] {
	const background_layout = get_property_values(props, 'background_layout').desktop;
	return !is_skip_desktop ? [`et_pb_bg_layout_${background_layout}`] : [];
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/BackgroundLayout.php ET_Builder_Module_Helper_Background_Layout::get_background_layout_attrs 4.27.6
// (no hover or sticky layout)
export const get_background_layout_attrs = (_props: Record<string, string>) => '';
