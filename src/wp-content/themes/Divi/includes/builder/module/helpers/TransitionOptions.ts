// ← wp-content/themes/Divi/includes/builder/module/helpers/TransitionOptions.php: ET_Builder_Module_Helper_Transition_Options, a
// module's hover transition duration, speed curve and delay (per device).
import { get_any_value, is_responsive_enabled } from './ResponsiveOptions';

type Props = Record<string, string>;

// @ports wp-content/themes/Divi/includes/builder/module/helpers/TransitionOptions.php ET_Builder_Module_Helper_Transition_Options::get_value 4.27.6
function get_value(key: string, list: Props, default_value: string, device = 'desktop'): string {
	let value = list[key] ?? '';
	if (device !== 'desktop') value = is_responsive_enabled(list, key) ? get_any_value(list, `${key}_${device}`, value, true) : value;
	return value === '' ? default_value : value;
}
// @ports wp-content/themes/Divi/includes/builder/module/helpers/TransitionOptions.php ET_Builder_Module_Helper_Transition_Options::get_duration 4.27.6
export const get_duration = (props: Props, device = 'desktop') => get_value('hover_transition_duration', props, '300ms', device);
// @ports wp-content/themes/Divi/includes/builder/module/helpers/TransitionOptions.php ET_Builder_Module_Helper_Transition_Options::get_easing 4.27.6
export const get_easing = (props: Props, device = 'desktop') => get_value('hover_transition_speed_curve', props, 'ease', device);
// @ports wp-content/themes/Divi/includes/builder/module/helpers/TransitionOptions.php ET_Builder_Module_Helper_Transition_Options::get_delay 4.27.6
export const get_delay = (props: Props, device = 'desktop') => get_value('hover_transition_delay', props, '0ms', device);
// @ports wp-content/themes/Divi/includes/builder/module/helpers/TransitionOptions.php ET_Builder_Module_Helper_Transition_Options::get_style 4.27.6
// (Divi passes desktop for every device here)
export const get_style = (property: string, props: Props) => `${property} ${get_duration(props)} ${get_easing(props)} ${get_delay(props)}`;
