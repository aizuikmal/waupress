// ← wp-content/themes/Divi/includes/builder/module/helpers/StyleProcessor.php: ET_Builder_Module_Helper_Style_Processor,
// generate_styles()' processors for settings that are not one CSS property: the icons' font (process_extended_icon) and the
// icon sizes of the toggles, the social media icons and the overlay icons, for their responsive, hover and sticky values.
import type { WP } from '../../../../../../../wp-settings';
import { esc_html } from '../../../../../../../html';
import { get_media_query, set_style } from '../../class-et-builder-element';
import { et_builder_multiply_value_has_unit } from '../../core';
import { et_pb_get_extended_icon_value_for_css, et_pb_get_icon_font_family, et_pb_get_icon_font_weight } from '../../feature/icon-manager/ExtendedFontIcons';
import * as hover_options from './HoverOptions';
import { generate_responsive_css } from './ResponsiveOptions';
import * as sticky_options from './StickyOptions';

// The option type a processor is called for, and the generate_styles() arguments it reads ($args, with the defaults).
export type OptionType = 'responsive' | 'hover' | 'sticky';
export type ProcessorArgs = {
	render_slug: string; base_attr_name: string; attrs: Record<string, string>; css_property: string | string[]; important: boolean; utility_arg: string;
	processor_declaration_format: string; selector_wrapper?: string; is_sticky_module: boolean | null;
};
// The value a processor gets: the responsive values per device, or the hover / sticky value (null: none).
export type ProcessorValue = Record<string, string> | string | null;

// PHP's (int) of a value (str_replace( $int, '', $value ) then leaves its unit).
const php_int = (v: string) => { const m = /^\s*([+-]?\d+)/.exec(v); return m ? Number(m[1]) : 0; };
// PHP's round(): halves away from zero.
const php_round = (x: number) => Math.sign(x) * Math.round(Math.abs(x));
const media_query_of = (device: string) => (device === 'tablet' ? get_media_query('max_width_980') : device === 'phone' ? get_media_query('max_width_767') : 'general') || 'general';
const mode_helper = (option_type: OptionType) => (option_type === 'sticky' ? sticky_options : hover_options);

// @ports wp-content/themes/Divi/includes/builder/module/helpers/StyleProcessor.php ET_Builder_Module_Helper_Style_Processor::process_toggle_title_icon_font_size 4.27.6
// The toggle title's icon size and its right position (Accordion, Toggle).
export function process_toggle_title_icon_font_size(wp: WP, selector: string, option_value: ProcessorValue, args: ProcessorArgs, option_type: OptionType) {
	const icon_font_size_default = '16px'; // Default toggle icon size.
	if (option_type === 'responsive') {
		const values = option_value as Record<string, string>;
		const icon_font_size_right_values: Record<string, string> = {};
		for (const device of Object.keys(values)) {
			const icon_font_size_active = values[device] ?? '';
			if (icon_font_size_active !== '' && icon_font_size_active !== '0' && icon_font_size_active !== icon_font_size_default) {
				const icon_font_size_active_int = php_int(icon_font_size_active);
				const icon_font_size_active_unit = icon_font_size_active.replaceAll(String(icon_font_size_active_int), '');
				const icon_font_size_active_diff = php_int(icon_font_size_default) - icon_font_size_active_int;
				if (icon_font_size_active_diff !== 0) {
					// 2 is representation of left & right sides.
					icon_font_size_right_values[device] = `${php_round(icon_font_size_active_diff / 2)}${icon_font_size_active_unit}`;
				}
			}
		}
		// Icon Font Size.
		generate_responsive_css(wp, values, selector, args.css_property, args.render_slug);
		// Right property.
		generate_responsive_css(wp, icon_font_size_right_values, selector, 'right', args.render_slug);
	} else {
		const is_enabled = mode_helper(option_type).is_enabled(args.base_attr_name, args.attrs);
		if (is_enabled && option_value !== icon_font_size_default && option_value !== '') {
			const value = (option_value as string | null) ?? '';
			const icon_font_size_mode_int = php_int(value);
			const icon_font_size_mode_unit = value.replaceAll(String(icon_font_size_mode_int), '');
			const icon_font_size_mode_diff = php_int(icon_font_size_default) - icon_font_size_mode_int;
			// Icon Font Size.
			set_style(wp, args.render_slug, { selector, declaration: `font-size:${esc_html(value)};` });
			if (icon_font_size_mode_diff !== 0) {
				// 2 is representation of left & right sides.
				const icon_font_size_right_mode = `${php_round(icon_font_size_mode_diff / 2)}${icon_font_size_mode_unit}`;
				// Right property.
				set_style(wp, args.render_slug, { selector, declaration: `right:${esc_html(icon_font_size_right_mode)};` });
			}
		}
	}
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/StyleProcessor.php ET_Builder_Module_Helper_Style_Processor::_set_icon_styles 4.27.6
async function _set_icon_styles(wp: WP, icon_value: string, render_slug: string, selector: string, render_type: string, media_query: string, important: boolean) {
	const declarations: [string, string | number][] = [['font-family:%1$s;', et_pb_get_icon_font_family(icon_value)], ['font-weight:%1$s;', et_pb_get_icon_font_weight(icon_value)]];
	if (render_type === 'icon_font_family_and_content') declarations.push(['content:%1$s;', await et_pb_get_extended_icon_value_for_css(wp, icon_value)]);
	for (const [declaration, value] of declarations) {
		set_style(wp, render_slug, { selector, declaration: declaration.replace('%1$s', `${value}${important ? ' !important' : ''}`), media_query });
	}
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/StyleProcessor.php ET_Builder_Module_Helper_Style_Processor::process_extended_icon 4.27.6
export async function process_extended_icon(wp: WP, selector: string, option_value: ProcessorValue, args: ProcessorArgs, option_type: OptionType) {
	const is_important = args.important;
	if (!['icon_font_family_and_content', 'icon_font_family'].includes(args.utility_arg)) return;
	const type = args.utility_arg;
	if (option_type === 'responsive') {
		for (const [breakpoint, icon_value] of Object.entries((option_value ?? {}) as Record<string, string>)) {
			if (!icon_value || icon_value === '0') continue;
			await _set_icon_styles(wp, icon_value, args.render_slug, selector, type, media_query_of(breakpoint), is_important);
		}
	} else {
		const is_enabled = mode_helper(option_type).is_enabled(args.base_attr_name, args.attrs);
		if (is_enabled && option_value && option_value !== '0') await _set_icon_styles(wp, option_value as string, args.render_slug, selector, type, 'general', is_important);
	}
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/StyleProcessor.php ET_Builder_Module_Helper_Style_Processor::process_social_media_icon_font_size 4.27.6
// The social media icons' size and their wrapper's (Social Media Follow and its networks).
export function process_social_media_icon_font_size(wp: WP, selector: string, option_value: ProcessorValue, args: ProcessorArgs, option_type: OptionType) {
	const selector_wrapper = args.selector_wrapper ?? '';
	if (option_type === 'responsive') {
		for (const [font_size_key, font_size_value] of Object.entries(option_value as Record<string, string>)) {
			if (font_size_value === '') continue;
			const media_query = media_query_of(font_size_key);
			const font_size_value_double = et_builder_multiply_value_has_unit(font_size_value, 2, 0);
			// Icon.
			set_style(wp, args.render_slug, {
				selector, media_query,
				declaration: `font-size:${esc_html(font_size_value)}; line-height:${esc_html(font_size_value_double)}; height:${esc_html(font_size_value_double)}; width:${esc_html(font_size_value_double)};`,
			});
			// Icon Wrapper.
			set_style(wp, args.render_slug, { selector: selector_wrapper, media_query, declaration: `height:${esc_html(font_size_value_double)}; width:${esc_html(font_size_value_double)};` });
		}
	} else {
		const is_enabled = mode_helper(option_type).is_enabled(args.base_attr_name, args.attrs);
		if (is_enabled && option_value !== '') {
			const value = (option_value as string | null) ?? '';
			const option_value_double = et_builder_multiply_value_has_unit(value, 2, 0);
			// Selector wrapper isn't default argument so it needs to be turned into sticky / hover selector manually here.
			const mode_selector_wrapper = option_type === 'hover' ? hover_options.add_hover_to_selectors(selector_wrapper)
				: sticky_options.add_sticky_to_selectors(selector_wrapper, !!args.is_sticky_module);
			// Icon.
			set_style(wp, args.render_slug, {
				selector,
				declaration: `font-size:${esc_html(value)}; line-height:${esc_html(option_value_double)}; height:${esc_html(option_value_double)}; width:${esc_html(option_value_double)};`,
			});
			// Icon Wrapper.
			set_style(wp, args.render_slug, { selector: mode_selector_wrapper, declaration: `height:${esc_html(option_value_double)}; width:${esc_html(option_value_double)};` });
		}
	}
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/StyleProcessor.php ET_Builder_Module_Helper_Style_Processor::process_overlay_icon_font_size 4.27.6
// The overlay icon's size (Testimonial, Video, Video Slider and its items).
export function process_overlay_icon_font_size(wp: WP, selector: string, value: ProcessorValue, args: ProcessorArgs, option_type: OptionType) {
	const declaration_format = args.processor_declaration_format !== '' ? args.processor_declaration_format
		: 'font-size:%1$s; line-height:%1$s; margin-top:-%2$s; margin-left:-%2$s;';
	// sprintf( $declaration_format, … ).
	const declaration = (v: string, half: string) => declaration_format.replaceAll('%1$s', esc_html(v)).replaceAll('%2$s', esc_html(half));
	if (option_type === 'responsive') {
		for (const [breakpoint, font_size_value] of Object.entries(value as Record<string, string>)) {
			if (font_size_value === '') continue;
			const font_size_value_half = et_builder_multiply_value_has_unit(font_size_value, 0.5, 0);
			set_style(wp, args.render_slug, { selector, declaration: declaration(font_size_value, font_size_value_half), media_query: media_query_of(breakpoint) });
		}
	} else {
		const is_enabled = mode_helper(option_type).is_enabled(args.base_attr_name, args.attrs);
		if (is_enabled && value !== '') {
			const v = (value as string | null) ?? '';
			set_style(wp, args.render_slug, { selector, declaration: declaration(v, et_builder_multiply_value_has_unit(v, 0.5, 0)) });
		}
	}
}

// generate_styles()' processors, by the name modules pass ( array( 'ET_Builder_Module_Helper_Style_Processor', … ) ).
export const STYLE_PROCESSORS = {
	process_extended_icon, process_toggle_title_icon_font_size, process_social_media_icon_font_size, process_overlay_icon_font_size,
};
export type StyleProcessorName = keyof typeof STYLE_PROCESSORS;
