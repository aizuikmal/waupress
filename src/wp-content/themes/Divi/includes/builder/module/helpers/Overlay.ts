// ← wp-content/themes/Divi/includes/builder/module/helpers/Overlay.php: ET_Builder_Module_Helper_Overlay, the hover overlay
// of the image modules (Gallery, Image, Fullwidth Image, Blog, the Portfolios), with its custom hover icon per device and
// sticky (the data-icon* attributes and et_pb_inline_icon* classes the theme's script reads).
import type { WP } from '../../../../../../../wp-settings';
import { et_pb_extended_process_font_icon } from '../../feature/icon-manager/ExtendedFontIcons';

// (the Filterable Portfolio passes no tablet or phone icon)
type OverlayArgs = { icon: string; icon_tablet?: string; icon_phone?: string; icon_sticky: string | null };

// ! empty() of an icon value.
const has_icon = (icon: string | null | undefined): icon is string => !!icon && icon !== '0';

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Overlay.php ET_Builder_Module_Helper_Overlay::get_attributes 4.27.6
async function get_attributes(wp: WP, args: OverlayArgs): Promise<Record<string, string>> {
	const attributes: Record<string, string> = {};
	if (has_icon(args.icon)) attributes['data-icon'] = await et_pb_extended_process_font_icon(wp, args.icon);
	if (has_icon(args.icon_tablet)) attributes['data-icon-tablet'] = await et_pb_extended_process_font_icon(wp, args.icon_tablet);
	if (has_icon(args.icon_phone)) attributes['data-icon-phone'] = await et_pb_extended_process_font_icon(wp, args.icon_phone);
	if (has_icon(args.icon_sticky)) attributes['data-icon-sticky'] = await et_pb_extended_process_font_icon(wp, args.icon_sticky);
	return attributes;
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Overlay.php ET_Builder_Module_Helper_Overlay::render_attributes 4.27.6
async function render_attributes(wp: WP, args: OverlayArgs): Promise<string> {
	const attributes = await get_attributes(wp, args);
	// (et_core_esc_previously(): the values print as they are)
	return Object.entries(attributes).map(([attribute, value]) => `${attribute}="${value}"`).join(' ');
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Overlay.php ET_Builder_Module_Helper_Overlay::render 4.27.6
export async function render_overlay(wp: WP, args: OverlayArgs): Promise<string> {
	const attributes = await render_attributes(wp, args);
	const classes = ['et_overlay'];
	if (has_icon(args.icon)) classes.push('et_pb_inline_icon');
	if (has_icon(args.icon_tablet)) classes.push('et_pb_inline_icon_tablet');
	if (has_icon(args.icon_phone)) classes.push('et_pb_inline_icon_phone');
	if (has_icon(args.icon_sticky)) classes.push('et_pb_inline_icon_sticky');
	return `<span class="${classes.join(' ')}"${attributes !== '' ? ` ${attributes}` : ''}></span>`;
}
