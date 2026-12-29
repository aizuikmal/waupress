// ← wp-content/themes/Divi/includes/builder/module/helpers/StyleProcessor.php: ET_Builder_Module_Helper_Style_Processor,
// generate_styles()' processors for settings that are not one CSS property. Ported: the icons' font (process_extended_icon).
import type { WP } from '../../../../../../../wp-settings';
import { get_media_query, set_style } from '../../class-et-builder-element';
import { et_pb_get_extended_icon_value_for_css, et_pb_get_icon_font_family, et_pb_get_icon_font_weight } from '../../feature/icon-manager/ExtendedFontIcons';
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
