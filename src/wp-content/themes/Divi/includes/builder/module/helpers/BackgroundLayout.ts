// ← wp-content/themes/Divi/includes/builder/module/helpers/BackgroundLayout.php: ET_Builder_Module_Helper_Background_Layout,
// the light / dark text classes of the modules with a "Text Color" setting: per device (et_pb_bg_layout_dark_tablet), and the
// data attributes Divi's script switches the classes by on hover and while sticky.
import { esc_attr } from '../../../../../../../html';
import * as hover_options from './HoverOptions';
import { get_property_values } from './ResponsiveOptions';
import * as sticky_options from './StickyOptions';

// ! empty() of a layout value.
const filled = (v: string) => v !== '' && v !== '0';

// @ports wp-content/themes/Divi/includes/builder/module/helpers/BackgroundLayout.php ET_Builder_Module_Helper_Background_Layout::get_background_layout_class 4.27.6
// (is_skip_desktop: not all modules need to print desktop background layout; is_text_color: not all modules need text color
// layout class name)
export function get_background_layout_class(props: Record<string, string>, is_skip_desktop = false, is_text_color = false): string[] {
	// Background layout values (Divi also reads the hover one, which it does not use).
	const background_layouts = get_property_values(props, 'background_layout');
	const background_layout = background_layouts.desktop ?? '';
	const background_layout_tablet = background_layouts.tablet ?? '';
	const background_layout_phone = background_layouts.phone ?? '';
	// Background layout class names.
	const background_layout_class_names = !is_skip_desktop ? [`et_pb_bg_layout_${background_layout}`] : [];
	if (filled(background_layout_tablet)) background_layout_class_names.push(`et_pb_bg_layout_${background_layout_tablet}_tablet`);
	if (filled(background_layout_phone)) background_layout_class_names.push(`et_pb_bg_layout_${background_layout_phone}_phone`);
	// Text color class names.
	if (is_text_color) {
		if (background_layout === 'light') background_layout_class_names.push('et_pb_text_color_dark');
		if (background_layout_tablet === 'light') background_layout_class_names.push('et_pb_text_color_dark_tablet');
		if (background_layout_phone === 'light') background_layout_class_names.push('et_pb_text_color_dark_phone');
	}
	return background_layout_class_names;
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/BackgroundLayout.php ET_Builder_Module_Helper_Background_Layout::get_background_layout_attrs 4.27.6
export function get_background_layout_attrs(props: Record<string, string>): string {
	// Background layout data attributes is only needed by hover or sticky effect.
	if (!hover_options.is_enabled('background_layout', props) && !sticky_options.is_enabled('background_layout', props)) return '';
	// Background layout values.
	const background_layouts = get_property_values(props, 'background_layout');
	const background_layout = background_layouts.desktop ?? '';
	const background_layout_tablet = background_layouts.tablet ?? '';
	const background_layout_phone = background_layouts.phone ?? '';
	const background_layout_hover = hover_options.get_value('background_layout', props, '') ?? '';
	const background_layout_sticky = sticky_options.get_value('background_layout', props, '') ?? '';
	let data_background_layout = ` data-background-layout="${esc_attr(background_layout)}"`;
	if (filled(background_layout_hover)) data_background_layout += ` data-background-layout-hover="${esc_attr(background_layout_hover)}"`;
	if (filled(background_layout_sticky)) data_background_layout += ` data-background-layout-sticky="${esc_attr(background_layout_sticky)}"`;
	if (filled(background_layout_tablet)) data_background_layout += ` data-background-layout-tablet="${esc_attr(background_layout_tablet)}"`;
	if (filled(background_layout_phone)) data_background_layout += ` data-background-layout-phone="${esc_attr(background_layout_phone)}"`;
	return data_background_layout;
}
