// ← wp-content/themes/Divi/includes/builder/module/field/BoxShadow.php: ET_Builder_Module_Field_BoxShadow, a module's box shadows
// (style preset, position, offsets, blur, spread, color; per device, hover and sticky) and the elements whose inset shadow needs an
// overlay, for the front-end script. (get_fields() makes the fields: those come from the dump, module-fields.json.)
import type { WP } from '../../../../../../../wp-settings';
import { wp_localize_script } from '../../../../../../../wp-includes/class-wp-scripts';
import { add_action } from '../../../../../../../wp-includes/plugin';
import { THEME } from '../../../../theme';
import { COMBINED_SCRIPT_HANDLE } from '../../framework';
import { get_module_order_class, type StyleArgs } from '../../class-et-builder-element';
import * as hover_options from '../helpers/HoverOptions';
import * as sticky_options from '../helpers/StickyOptions';
import { get_any_value, is_responsive_enabled } from '../helpers/ResponsiveOptions';

type Props = Record<string, string>;
export type BoxShadowArgs = { suffix?: string; important?: unknown; hover?: boolean; sticky?: boolean; device?: string };

// ET_Builder_Module_Field_BoxShadow::$classes: filled as modules render (register_element()).
const elements = new WeakMap<WP, string[]>();
export const box_shadow_elements = (wp: WP) => elements.get(wp) ?? elements.set(wp, []).get(wp)!;

// @ports wp-content/themes/Divi/includes/builder/module/field/BoxShadow.php ET_Builder_Module_Field_BoxShadow::get_presets 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/field/BoxShadow.php ET_Builder_Module_Field_BoxShadow::get_preset 4.27.6
type Preset = { horizontal: string; vertical: string; blur: string; spread: string; position: string };
const PRESETS: Record<string, Preset> = {
	none: { horizontal: '', vertical: '', blur: '', spread: '', position: 'outer' },
	preset1: { horizontal: '0px', vertical: '2px', blur: '18px', spread: '0px', position: 'outer' },
	preset2: { horizontal: '6px', vertical: '6px', blur: '18px', spread: '0px', position: 'outer' },
	preset3: { horizontal: '0px', vertical: '12px', blur: '18px', spread: '-6px', position: 'outer' },
	preset4: { horizontal: '10px', vertical: '10px', blur: '0px', spread: '0px', position: 'outer' },
	preset5: { horizontal: '0px', vertical: '6px', blur: '0px', spread: '10px', position: 'outer' },
	preset6: { horizontal: '0px', vertical: '0px', blur: '18px', spread: '0px', position: 'inner' },
	preset7: { horizontal: '10px', vertical: '10px', blur: '0px', spread: '0px', position: 'inner' },
};
const get_preset = (name: string): Preset => PRESETS[name] ?? { horizontal: '0', vertical: '0', blur: '0', spread: '0', position: 'outer' };

// @ports wp-content/themes/Divi/includes/builder/module/field/BoxShadow.php ET_Builder_Module_Field_BoxShadow::get_key_value 4.27.6
function get_key_value(key: string, atts: Props, hover = false, device = 'desktop', sticky = false): string | null {
	const is_desktop = device === 'desktop';
	const device_suffix = !hover && !is_desktop && !sticky ? `_${device}` : '';
	const attr_value = get_any_value(atts, `box_shadow_${key}${device_suffix}`, '', true);
	if (sticky) return sticky_options.get_value(`box_shadow_${key}`, atts, attr_value);
	if (hover) return hover_options.get_value(`box_shadow_${key}`, atts, attr_value);
	if (is_desktop) return attr_value;
	// Without responsive settings, tablet and phone show the desktop box shadow.
	if (!is_responsive_enabled(atts, `box_shadow_${key}`)) return get_any_value(atts, `box_shadow_${key}`);
	return attr_value;
}

// @ports wp-content/themes/Divi/includes/builder/module/field/BoxShadow.php ET_Builder_Module_Field_BoxShadow::get_value 4.27.6
export function get_value(atts: Props, args: BoxShadowArgs = {}): string {
	const { suffix = '', hover = false, sticky = false, device = 'desktop' } = args;
	const important = args.important ? '!important' : '';
	const style = get_key_value(`style${suffix}`, atts);
	if (!style || style === '0' || style === 'none') return '';
	// 1. Get preset styles as default; 2. the current device's values over it (array_filter( …, 'strlen' )).
	const preset = get_preset(style);
	const merged: Props = {
		[`box_shadow_position${suffix}`]: preset.position, [`box_shadow_horizontal${suffix}`]: preset.horizontal, [`box_shadow_vertical${suffix}`]: preset.vertical,
		[`box_shadow_blur${suffix}`]: preset.blur, [`box_shadow_spread${suffix}`]: preset.spread, [`box_shadow_color${suffix}`]: 'rgba(0,0,0,0.3)',
		...Object.fromEntries(Object.entries(atts).filter(([, v]) => v !== '')),
	};
	const position = get_key_value(`position${suffix}`, merged, false, device, sticky) === 'inner' ? 'inset' : '';
	const part = (k: string) => get_key_value(`${k}${suffix}`, merged, hover, device, sticky) ?? '';
	const value = `box-shadow: ${position} ${part('horizontal')} ${part('vertical')} ${part('blur')} ${part('spread')} ${part('color')} ${important};`;
	// Do not provide hover style if it is the same as normal style.
	if (hover && get_value(merged, { ...args, hover: false }) === value) return '';
	return value;
}

// @ports wp-content/themes/Divi/includes/builder/module/field/BoxShadow.php ET_Builder_Module_Field_BoxShadow::get_style 4.27.6
export function get_style(selector: string, atts: Props, args: BoxShadowArgs = {}): StyleArgs {
	const value = get_value(atts, args);
	return { selector, declaration: value || '' };
}

// @ports wp-content/themes/Divi/includes/builder/module/field/BoxShadow.php ET_Builder_Module_Field_BoxShadow::get_overlay_selector 4.27.6
const get_overlay_selector = (selector: string) => selector.split(',').map(s => s.trim()).map(s => `${s}>.box-shadow-overlay, ${s}.et-box-shadow-no-overlay`).join(',');

// @ports wp-content/themes/Divi/includes/builder/module/field/BoxShadow.php ET_Builder_Module_Field_BoxShadow::get_overlay_style 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/field/BoxShadow.php ET_Builder_Module_Field_BoxShadow::register_element 4.27.6
export function get_overlay_style(wp: WP, function_name: string, selector: string, atts: Props, args: BoxShadowArgs = {}): StyleArgs {
	const order_class_name = get_module_order_class(wp, function_name);
	let reg_selector = selector.replaceAll('%%order_class%%', `.${order_class_name}`).replaceAll('%order_class%', `.${order_class_name}`);
	// %%parent_class%% only works if child module's slug is `parent_slug` + _item suffix.
	if (reg_selector.includes('%%parent_class%%')) reg_selector = reg_selector.replaceAll('%%parent_class%%', `.${function_name.replace('_item', '')}`);
	const overlay_selector = get_overlay_selector(selector);
	const value = get_value(atts, args);
	if (!value) return { selector: overlay_selector, declaration: '' };
	box_shadow_elements(wp).push(...reg_selector.split(',').map(s => s.trim()));
	return { selector: overlay_selector, declaration: value };
}

// @ports wp-content/themes/Divi/includes/builder/module/field/BoxShadow.php ET_Builder_Module_Field_BoxShadow::is_inset 4.27.6
export const is_inset = (style: string) => style.includes('inset');

// @ports wp-content/themes/Divi/includes/builder/module/field/BoxShadow.php ET_Builder_Module_Field_BoxShadow::is_used 4.27.6
// (the first truthy box_shadow_style attribute decides)
export const is_used = (attrs: Props) => Object.entries(attrs).some(([attr, value]) => !!value && value !== '0' && attr.includes('box_shadow_style'));

// @ports wp-content/themes/Divi/includes/builder/module/field/BoxShadow.php ET_Builder_Module_Field_BoxShadow::has_inset 4.27.6
// (no video background: $atts is undefined there)
export function has_inset(attrs: Props, advanced_options: Record<string, unknown>): boolean {
	for (const [option_name, option_settings] of Object.entries(advanced_options)) {
		if (option_settings === false) continue;
		const css = ((option_settings ?? {}) as { css?: Record<string, unknown> }).css ?? {};
		const declaration_args = { suffix: option_name === 'default' ? '' : `_${option_name}`, important: css.important ?? false };
		const overlay = css.overlay ?? false;
		const inset = is_inset(get_value(attrs, declaration_args));
		if ((inset && overlay === 'inset') || overlay === 'always') return true;
	}
	return false;
}

// @ports wp-content/themes/Divi/includes/builder/module/field/BoxShadow.php _action_et_pb_box_shadow_overlay 4.27.6
// (BoxShadow.php loads with the builder's modules: not in a REST request, which prints the site's footer only for the Legacy
// Widget block's preview)
add_action('wp_footer', '_action_et_pb_box_shadow_overlay', (wp: WP) => {
	if (wp.globals.rest_page) return;
	wp_localize_script(wp, COMBINED_SCRIPT_HANDLE, 'et_pb_box_shadow_elements', box_shadow_elements(wp));
}, 10, THEME);
