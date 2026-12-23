// ← wp-content/themes/Divi/includes/builder/module/helpers/Overlay.php: ET_Builder_Module_Helper_Overlay, the hover overlay
// of the image modules (Gallery, Fullwidth Portfolio). Ported without a custom hover icon (et_pb_extended_process_font_icon
// for its data-icon attributes is not ported yet).

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Overlay.php ET_Builder_Module_Helper_Overlay::render 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/Overlay.php ET_Builder_Module_Helper_Overlay::render_attributes 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/Overlay.php ET_Builder_Module_Helper_Overlay::get_attributes 4.27.6
export function render_overlay(args: { icon: string; icon_tablet: string; icon_phone: string; icon_sticky: string }): string {
	for (const icon of [args.icon, args.icon_tablet, args.icon_phone, args.icon_sticky]) {
		if (icon && icon !== '0') throw new Error("BINA's overlay hover icons (et_pb_extended_process_font_icon) are not ported yet.");
	}
	return '<span class="et_overlay"></span>';
}
