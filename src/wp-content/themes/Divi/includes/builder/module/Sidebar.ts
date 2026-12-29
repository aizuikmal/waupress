// ← wp-content/themes/Divi/includes/builder/module/Sidebar.php: ET_Builder_Module_Sidebar, the Sidebar module: a widget area's
// widgets (wp-includes/widgets.ts). Ported with its default settings (the first widget area, left, with its border, light
// background layout) and its main attributes (area, orientation, show_border): no fonts, one value for every device.
import type { WP } from '../../../../../../wp-settings';
import { dynamic_sidebar, is_active_sidebar, registered_sidebars } from '../../../../../../wp-includes/widgets';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, get_parallax_image_background, get_text_orientation_classname, module_classname, module_id,
	remove_classname, video_background, type Element,
} from '../class-et-builder-element';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';

// @ports wp-content/themes/Divi/includes/builder/module/Sidebar.php ET_Builder_Module_Sidebar::get_default_area 4.27.6
const get_default_area = (wp: WP) => registered_sidebars(wp)[0]?.id ?? '';

// @ports wp-content/themes/Divi/includes/builder/module/Sidebar.php ET_Builder_Module_Sidebar::get_sidebar 4.27.6
// The widget area's widgets (the Visual Builder's computed field): the area given, else the first one.
export async function get_sidebar(wp: WP, args: Record<string, unknown> = {}): Promise<string> {
	let area = String(args.area ?? '');
	// Get any available widget areas so it isn't empty
	if (area === '') area = get_default_area(wp);
	// Outputs sidebar (ob_start(): what dynamic_sidebar() prints)
	return (await is_active_sidebar(wp, area)) ? (await dynamic_sidebar(wp, area)).html : '';
}

// @ports wp-content/themes/Divi/includes/builder/module/Sidebar.php ET_Builder_Module_Sidebar::render 4.27.6 (default settings and
// the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const { orientation, show_border } = el.props;
	const area = el.props.area === '' ? get_default_area(wp) : el.props.area;
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// ob_start(); dynamic_sidebar( $area ): the widgets.
	const widgets = (await is_active_sidebar(wp, area)) ? (await dynamic_sidebar(wp, area)).html : '';
	// Module classnames
	add_classname(el, ['et_pb_widget_area', 'clearfix', `et_pb_widget_area_${orientation}`, get_text_orientation_classname(el)]);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	if (show_border !== 'on') add_classname(el, 'et_pb_sidebar_no_border');
	// Remove automatically added classnames
	remove_classname(el, [render_slug]);
	const data_background_layout = get_background_layout_attrs(el.props);
	return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				${widgets}
			</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_sidebar', (wp, atts, content) => _render(wp, 'et_pb_sidebar', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { area: null, orientation: ['left', 'right'], show_border: ['on', 'off'] },
	defaults: { orientation: 'left', area: '', show_border: 'on', text_orientation: '', background_layout: 'light', module_id: '' },
}), THEME);
