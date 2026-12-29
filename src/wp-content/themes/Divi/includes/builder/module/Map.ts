// ← wp-content/themes/Divi/includes/builder/module/Map.php, FullwidthMap.php and MapItem.php: the Map modules and their pins. The
// map itself is drawn in the browser by the Google Maps API script the module enqueues (with the site's API key: none is
// set by default, as Divi's option leaves it). Ported with their default settings and their main attributes (the center,
// zoom, mouse wheel and dragging switches, the grayscale filter; a pin's title, place and text), with the API script on
// or turned off in the theme options; the grayscale amounts per device and the map tiles' filters.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr } from '../../../../../../html';
import { wp_enqueue_script } from '../../../../../../wp-includes/class-wp-scripts';
import { get_option } from '../../../../../../wp-includes/option';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, get_parallax_image_background, module_classname, module_id, remove_classname, video_background,
	type Element, generate_css_filters,
} from '../class-et-builder-element';
import { et_pb_multi_view_options, get_value, render_attrs, render_element, type FilterArgs } from './helpers/MultiViewOptions';
import { get_property_values } from './helpers/ResponsiveOptions';

// @ports wp-content/themes/Divi/core/components/data/Utils.php ET_Core_Data_Utils::to_css_decimal 4.27.6
const to_css_decimal = (float: string) => float.replaceAll(',', '.');

// @ports wp-content/themes/Divi/includes/builder/framework.php et_pb_enqueue_google_maps_script 4.27.6 (no filters)
export async function et_pb_enqueue_google_maps_script(wp: WP): Promise<boolean> {
	const google_api_option = await get_option(wp, 'et_google_api_settings', false) as Record<string, unknown> | false;
	return !google_api_option || typeof google_api_option !== 'object' || !('enqueue_google_maps_script' in google_api_option) || google_api_option.enqueue_google_maps_script === 'on';
}

// sprintf( '%d', … ): the leading integer.
const php_d = (value: string) => String(Math.trunc(Number.parseFloat(value)) || 0);

// @ports wp-content/themes/Divi/includes/builder/module/Map.php ET_Builder_Module_Map::render 4.27.6 (default settings and the main
// attributes: see the top of this file)
// @ports wp-content/themes/Divi/includes/builder/module/FullwidthMap.php ET_Builder_Module_Fullwidth_Map::render 4.27.6
function render_for(fullwidth: boolean) {
	return async (wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> => {
		const { address_lat, address_lng, zoom_level, mouse_wheel, mobile_dragging, use_grayscale_filter } = el.props;
		// Grayscale Filter (the Fullwidth Map's: one amount for every device).
		const grayscale_filter_amount_values = fullwidth ? { desktop: el.props.grayscale_filter_amount ?? '', tablet: '', phone: '' } : get_property_values(el.props, 'grayscale_filter_amount');
		if (await et_pb_enqueue_google_maps_script(wp)) wp_enqueue_script(wp, 'google-maps-api');
		const video = await video_background(wp, el);
		const parallax_image_background = await get_parallax_image_background(wp, el);
		const all_pins_content = el.content;
		let grayscale_filter_data = '', grayscale_filter_data_tablet = '', grayscale_filter_data_phone = '';
		if (use_grayscale_filter === 'on') {
			if (grayscale_filter_amount_values.desktop !== '') grayscale_filter_data = ` data-grayscale="${esc_attr(grayscale_filter_amount_values.desktop)}"`;
			if (grayscale_filter_amount_values.tablet !== '') grayscale_filter_data_tablet = ` data-grayscale-tablet="${esc_attr(grayscale_filter_amount_values.tablet)}"`;
			if (grayscale_filter_amount_values.phone !== '') grayscale_filter_data_phone = ` data-grayscale-phone="${esc_attr(grayscale_filter_amount_values.phone)}"`;
		}
		// Map Tiles: Add CSS Filters and Mix Blend Mode rules (if set)
		add_classname(el, generate_css_filters(wp, el, render_slug, 'child_', '%%order_class%% .gm-style>div>div>div>div>div>img'));
		// Module classnames
		add_classname(el, ['et_pb_map_container']);
		remove_classname(el, render_slug);
		const map = `<div class="et_pb_map" data-center-lat="${esc_attr(to_css_decimal(address_lat))}" data-center-lng="${esc_attr(to_css_decimal(address_lng))}" data-zoom="${php_d(esc_attr(zoom_level))}" data-mouse-wheel="${esc_attr(mouse_wheel)}" data-mobile-dragging="${esc_attr(mobile_dragging)}"></div>`;
		if (fullwidth) {
			return `<div${module_id(el)} class="${module_classname(el)}"${grayscale_filter_data}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				${map}
				${all_pins_content}
			</div>`;
		}
		return `<div${module_id(el)} class="${module_classname(el)}"${grayscale_filter_data}${grayscale_filter_data_tablet}${grayscale_filter_data_phone}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				${map}
				${all_pins_content}
			</div>`;
	};
}

// @ports wp-content/themes/Divi/includes/builder/module/MapItem.php ET_Builder_Module_Map_Item::multi_view_filter_value 4.27.6
const pin_filter_value = (el: Element) => (raw_value: string, args: FilterArgs) => (raw_value && args.name === 'title' ? _esc_attr(el, 'title', 'none', raw_value) : raw_value);

// @ports wp-content/themes/Divi/includes/builder/module/MapItem.php ET_Builder_Module_Map_Item::render 4.27.6
async function render_pin(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, _render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el, pin_filter_value(el));
	const title = await render_element(wp, multi_view, { tag: 'h3', content: '{{title}}', styles: { 'margin-top': '10px' } });
	const strip = (v: string) => (v !== '' && v !== '0' ? v.replaceAll('&#8221;', '').replaceAll('&#8243;', '') : v);
	const pin_address_lat = strip(el.props.pin_address_lat), pin_address_lng = strip(el.props.pin_address_lng);
	const content = await render_element(wp, multi_view, { tag: 'div', content: '{{content}}', attrs: { class: 'infowindow' }, required_some: ['title', 'content'] });
	const title_multi_view_data_attr = await render_attrs(wp, multi_view, { attrs: { 'data-title': '{{title}}' } });
	return `<div class="et_pb_map_pin" data-lat="${esc_attr(to_css_decimal(pin_address_lat))}" data-lng="${esc_attr(to_css_decimal(pin_address_lng))}" data-title="${esc_attr(get_value(multi_view, 'title'))}"${title_multi_view_data_attr}>
				${title}
				${content}
			</div>`;
}

const ON_OFF = ['on', 'off'];
// The map tiles' filters (generate_css_filters), any value, every device, hover and sticky.
const CHILD_FILTERS = ['child_filter_hue_rotate', 'child_filter_saturate', 'child_filter_brightness', 'child_filter_contrast', 'child_filter_invert', 'child_filter_sepia', 'child_filter_opacity',
	'child_filter_blur', 'child_mix_blend_mode'];
const map_options = {
	is_structure_element: false,
	allowed: {
		address: null, zoom_level: null, address_lat: null, address_lng: null, mouse_wheel: ON_OFF, mobile_dragging: ON_OFF, use_grayscale_filter: ON_OFF,
		grayscale_filter_amount: null, google_api_key: null, ...Object.fromEntries(CHILD_FILTERS.map(name => [name, null])),
	},
	responsive: ['grayscale_filter_amount', ...CHILD_FILTERS], hover: CHILD_FILTERS, sticky: CHILD_FILTERS,
	defaults: {
		address: '', zoom_level: '18', address_lat: '', address_lng: '', mouse_wheel: 'on', mobile_dragging: 'on', use_grayscale_filter: 'off', grayscale_filter_amount: '0',
		module_id: '',
	},
};

// ET_Builder_Element::__construct: the shortcodes, with the attributes BINA renders.
add_shortcode('et_pb_map', (wp, atts, content) => _render(wp, 'et_pb_map', atts, content ?? '', render_for(false), map_options), THEME);
// (the Fullwidth Map has no grayscale settings)
const { use_grayscale_filter: _u, grayscale_filter_amount: _g, ...fullwidth_allowed } = map_options.allowed;
add_shortcode('et_pb_fullwidth_map', (wp, atts, content) => _render(wp, 'et_pb_fullwidth_map', atts, content ?? '', render_for(true), { ...map_options, allowed: fullwidth_allowed }), THEME);
add_shortcode('et_pb_map_pin', (wp, atts, content) => _render(wp, 'et_pb_map_pin', atts, content ?? '', render_pin, {
	is_structure_element: false, child: true,
	allowed: { title: null, pin_address: null, pin_address_lat: null, pin_address_lng: null, zoom_level: null },
	defaults: { title: '', pin_address: '', zoom_level: '', pin_address_lat: '', pin_address_lng: '' },
}), THEME);
