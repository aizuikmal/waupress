// ← wp-content/themes/Divi/includes/builder/module/helpers/StyleProcessor.php: ET_Builder_Module_Helper_Style_Processor,
// generate_styles()' processors for settings that are not one CSS property. Ported: the icons' font (process_extended_icon), the
// Social Media Follow icons' size (process_social_media_icon_font_size).
import type { WP } from '../../../../../../../wp-settings';
import { get_media_query, set_style } from '../../class-et-builder-element';
import { et_pb_get_extended_icon_value_for_css, et_pb_get_icon_font_family, et_pb_get_icon_font_weight } from '../../feature/icon-manager/ExtendedFontIcons';
import { esc_html } from '../../../../../../../html';
import { et_builder_multiply_value_has_unit } from '../../core';
import * as hover_options from './HoverOptions';
import * as sticky_options from './StickyOptions';

// @ports wp-content/themes/Divi/includes/builder/module/helpers/StyleProcessor.php ET_Builder_Module_Helper_Style_Processor::_set_icon_styles 4.27.6
async function _set_icon_styles(wp: WP, icon_value: string, render_slug: string, selector: string, render_type: string, media_query: string, important: boolean) {
	const declarations: [string, string | number][] = [['font-family:%1$s;', et_pb_get_icon_font_family(icon_value)], ['font-weight:%1$s;', et_pb_get_icon_font_weight(icon_value)]];
	if (render_type === 'icon_font_family_and_content') declarations.push(['content:%1$s;', await et_pb_get_extended_icon_value_for_css(wp, icon_value)]);
	for (const [declaration, value] of declarations) {
		set_style(wp, render_slug, { selector, declaration: declaration.replace('%1$s', `${value}${important ? ' !important' : ''}`), media_query });
	}
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/StyleProcessor.php ET_Builder_Module_Helper_Style_Processor::process_extended_icon 4.27.6
// (option_value: the responsive values, or the hover or sticky value)
export async function process_extended_icon(wp: WP, selector: string, option_value: Record<string, string> | string | null, args: { render_slug: string; important: boolean; utility_arg: string; base_attr_name: string; attrs: Record<string, string> },
	option_type: 'responsive' | 'hover' | 'sticky') {
	if (!['icon_font_family_and_content', 'icon_font_family'].includes(args.utility_arg)) return;
	if (option_type === 'responsive') {
		for (const [breakpoint, icon_value] of Object.entries((option_value ?? {}) as Record<string, string>)) {
			if (!icon_value || icon_value === '0') continue;
			const media_query = breakpoint === 'tablet' ? get_media_query('max_width_980') : breakpoint === 'phone' ? get_media_query('max_width_767') : 'general';
			await _set_icon_styles(wp, icon_value, args.render_slug, selector, args.utility_arg, media_query || 'general', args.important);
		}
	} else {
		const is_enabled = option_type === 'sticky' ? sticky_options.is_enabled(args.base_attr_name, args.attrs) : hover_options.is_enabled(args.base_attr_name, args.attrs);
		if (is_enabled && typeof option_value === 'string' && option_value !== '' && option_value !== '0') {
			await _set_icon_styles(wp, option_value, args.render_slug, selector, args.utility_arg, 'general', args.important);
		}
	}
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/StyleProcessor.php ET_Builder_Module_Helper_Style_Processor::process_social_media_icon_font_size 4.27.6
// (option_value: the responsive values, or the hover or sticky value)
export function process_social_media_icon_font_size(wp: WP, selector: string, option_value: Record<string, string> | string | null,
	args: { render_slug: string; base_attr_name: string; attrs: Record<string, string>; selector_wrapper: string; is_sticky_module: boolean | null }, option_type: 'responsive' | 'hover' | 'sticky') {
	if (option_type === 'responsive') {
		for (const [font_size_key, font_size_value] of Object.entries((option_value ?? {}) as Record<string, string>)) {
			if (font_size_value === '') continue;
			let media_query = 'general';
			if (font_size_key === 'tablet') media_query = get_media_query('max_width_980') || 'general';
			else if (font_size_key === 'phone') media_query = get_media_query('max_width_767') || 'general';
			const font_size_value_double = et_builder_multiply_value_has_unit(font_size_value, 2, 0);
			// Icon.
			set_style(wp, args.render_slug, { selector, declaration: `font-size:${esc_html(font_size_value)}; line-height:${esc_html(font_size_value_double)}; height:${esc_html(font_size_value_double)}; width:${esc_html(font_size_value_double)};`, media_query });
			// Icon Wrapper.
			set_style(wp, args.render_slug, { selector: args.selector_wrapper, declaration: `height:${esc_html(font_size_value_double)}; width:${esc_html(font_size_value_double)};`, media_query });
		}
	} else {
		const is_enabled = option_type === 'sticky' ? sticky_options.is_enabled(args.base_attr_name, args.attrs) : hover_options.is_enabled(args.base_attr_name, args.attrs);
		if (is_enabled && typeof option_value === 'string' && option_value !== '') {
			const option_value_double = et_builder_multiply_value_has_unit(option_value, 2, 0);
			// Selector wrapper isn't default argument so it needs to be turned into sticky / hover selector manually here.
			const selector_wrapper = option_type === 'hover' ? hover_options.add_hover_to_selectors(args.selector_wrapper)
				: sticky_options.add_sticky_to_selectors(args.selector_wrapper, !!args.is_sticky_module);
			// Icon.
			set_style(wp, args.render_slug, { selector, declaration: `font-size:${esc_html(option_value)}; line-height:${esc_html(option_value_double)}; height:${esc_html(option_value_double)}; width:${esc_html(option_value_double)};` });
			// Icon Wrapper.
			set_style(wp, args.render_slug, { selector: selector_wrapper, declaration: `height:${esc_html(option_value_double)}; width:${esc_html(option_value_double)};` });
		}
	}
}
