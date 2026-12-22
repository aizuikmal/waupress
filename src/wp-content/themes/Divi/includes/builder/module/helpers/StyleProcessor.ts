// ← wp-content/themes/Divi/includes/builder/module/helpers/StyleProcessor.php: ET_Builder_Module_Helper_Style_Processor,
// generate_styles()' processors for settings that are not one CSS property. Ported: the icons' font (process_extended_icon).
import type { WP } from '../../../../../../../wp-settings';
import { get_media_query, set_style } from '../../class-et-builder-element';
import { et_pb_get_extended_icon_value_for_css, et_pb_get_icon_font_family, et_pb_get_icon_font_weight } from '../../feature/icon-manager/ExtendedFontIcons';

// @ports wp-content/themes/Divi/includes/builder/module/helpers/StyleProcessor.php ET_Builder_Module_Helper_Style_Processor::_set_icon_styles 4.27.6
async function _set_icon_styles(wp: WP, icon_value: string, render_slug: string, selector: string, render_type: string, media_query: string, important: boolean) {
	const declarations: [string, string | number][] = [['font-family:%1$s;', et_pb_get_icon_font_family(icon_value)], ['font-weight:%1$s;', et_pb_get_icon_font_weight(icon_value)]];
	if (render_type === 'icon_font_family_and_content') declarations.push(['content:%1$s;', await et_pb_get_extended_icon_value_for_css(wp, icon_value)]);
	for (const [declaration, value] of declarations) {
		set_style(wp, render_slug, { selector, declaration: declaration.replace('%1$s', `${value}${important ? ' !important' : ''}`), media_query });
	}
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/StyleProcessor.php ET_Builder_Module_Helper_Style_Processor::process_extended_icon 4.27.6
// (the responsive values: hover and sticky ones are not ported yet)
export async function process_extended_icon(wp: WP, selector: string, option_value: Record<string, string>, args: { render_slug: string; important: boolean; utility_arg: string }) {
	if (!['icon_font_family_and_content', 'icon_font_family'].includes(args.utility_arg)) return;
	for (const [breakpoint, icon_value] of Object.entries(option_value)) {
		if (!icon_value || icon_value === '0') continue;
		const media_query = breakpoint === 'tablet' ? get_media_query('max_width_980') : breakpoint === 'phone' ? get_media_query('max_width_767') : 'general';
		await _set_icon_styles(wp, icon_value, args.render_slug, selector, args.utility_arg, media_query || 'general', args.important);
	}
}
