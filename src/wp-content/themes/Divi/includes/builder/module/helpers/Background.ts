// ← wp-content/themes/Divi/includes/builder/module/helpers/Background.php: ET_Builder_Module_Helper_Background, the background
// styles of a module's advanced background fields: gradient, image (size, repeat, position, blend), color, pattern and mask, per
// device, hover and sticky. (A parallax image or a video is an element of the module's markup: ET_Builder_Element's
// get_parallax_image_background() and video_background(), class-et-builder-element.ts; here a parallax image only leaves
// the background image out.)
import type { WP } from '../../../../../../../wp-settings';
import { replace_global_colors } from '../../core';
import { esc_html } from '../../../../../../../html';
import { get_post, get_post_meta } from '../../../../../../../wp-includes/post';
import type { Post } from '../../../../../../../wp-includes/class-wp-query';
import { wp_get_attachment_image_src } from '../../../../../../../wp-includes/media';
import { get_media_query, is_inside_sticky_module, set_style, type Element } from '../../class-et-builder-element';
import { et_builder_process_range_value } from '../../functions';
import { global_setting_default, type ModuleDefinition } from '../../module-fields';
import * as hover_options from './HoverOptions';
import * as sticky_options from './StickyOptions';
import { get_any_value, get_inheritance_background_value, get_property_values, is_responsive_enabled } from './ResponsiveOptions';
import { load_background_styles, mask_svg, pattern_svg } from '../../feature/background-masks/Functions';

type Props = Record<string, string>;
type Fields = ModuleDefinition['fields'];
const empty = (v: unknown) => v === undefined || v === null || v === '' || v === '0' || v === false;

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Background.php ET_Builder_Module_Helper_Background::get_prop_name_alias 4.27.6
const get_prop_name_alias = (aliases: Record<string, string>, prop_name: string) => aliases[prop_name] ?? prop_name;

export type Gradient = Record<'repeat' | 'type' | 'direction' | 'radial_direction' | 'stops' | 'unit' | 'color_start' | 'color_end' | 'start_position' | 'end_position', string>;

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Background.php ET_Builder_Module_Helper_Background::get_gradient_properties 4.27.6
export function get_gradient_properties(props: Props, base: string, suffix: string): Gradient {
	const v = (name: string) => get_any_value(props, `${base}_color_gradient_${name}${suffix}`, '', true);
	return { repeat: v('repeat'), type: v('type'), direction: v('direction'), radial_direction: v('direction_radial'), stops: v('stops'), unit: v('unit'),
		color_start: v('start'), color_end: v('end'), start_position: v('start_position'), end_position: v('end_position') };
}

type ModeHelper = { get_raw_value: (setting: string, attrs: Props, default_value?: string | null) => string | null };
const mode_helper = (mode: string): ModeHelper => (mode === 'hover' ? hover_options : sticky_options);

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Background.php ET_Builder_Module_Helper_Background::get_gradient_mode_properties 4.27.6
export function get_gradient_mode_properties(mode: string, props: Props, base: string, desktop: Partial<Gradient>): Gradient {
	const helper = mode_helper(mode);
	const repeat_desktop = get_any_value(props, `${base}_color_repeat_image`, '', true);
	const raw = (name: string, d: string) => helper.get_raw_value(`${base}_color_${name}`, props, d) ?? '';
	const pick = (mode_value: string, d: string) => (mode_value !== '' ? mode_value : d);
	const d = (k: keyof Gradient) => desktop[k] ?? '';
	return {
		repeat: pick(raw('repeat_image', repeat_desktop), repeat_desktop),
		type: pick(raw('gradient_type', d('type')), d('type')),
		direction: pick(raw('gradient_direction', d('direction')), d('direction')),
		radial_direction: pick(raw('gradient_direction_radial', d('radial_direction')), d('radial_direction')),
		stops: pick(raw('gradient_stops', d('stops')), d('stops')),
		color_start: pick(raw('gradient_start', d('color_start')), d('color_start')),
		color_end: pick(raw('gradient_end', d('color_end')), d('color_end')),
		start_position: pick(raw('gradient_start_position', d('start_position')), d('start_position')),
		end_position: pick(raw('gradient_end_position', d('end_position')), d('end_position')),
		unit: pick(raw('gradient_unit', d('unit')), d('stops')), // (Divi falls back to the stops here)
	};
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Background.php ET_Builder_Module_Helper_Background::get_gradient_style 4.27.6
// (no et_pb_default_gradient filters)
export function get_gradient_style(wp: WP, args: Partial<Gradient>): string {
	const defaults: Partial<Gradient> = {
		repeat: global_setting_default('all_background_gradient_repeat'), type: global_setting_default('all_background_gradient_type'),
		direction: global_setting_default('all_background_gradient_direction'), radial_direction: global_setting_default('all_background_gradient_direction_radial'),
		stops: global_setting_default('all_background_gradient_stops'),
	};
	const a = { ...defaults, ...Object.fromEntries(Object.entries(args).filter(([, v]) => !empty(v))) } as Gradient; // wp_parse_args( array_filter() )
	const stops = get_color_value(wp, a.stops.replaceAll('|', ', '));
	let type: string, direction: string;
	switch (a.type) {
		case 'conic': type = 'conic'; direction = `from ${a.direction} at ${a.radial_direction}`; break;
		case 'elliptical': type = 'radial'; direction = `ellipse at ${a.radial_direction}`; break;
		case 'radial': case 'circular': type = 'radial'; direction = `circle at ${a.radial_direction}`; break;
		default: type = 'linear'; direction = a.direction;
	}
	if (a.repeat === 'on') type = `repeating-${type}`;
	return esc_html(`${type}-gradient( ${direction}, ${stops} )`);
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Background.php ET_Builder_Module_Helper_Background::get_attr_default 4.27.6
function get_attr_default(attr: string, base: string, fields: Fields, is_prev_device_active = true): string {
	const d = fields[`${base}_${attr}`]?.default;
	return is_prev_device_active && d !== undefined && d !== null ? String(d) : '';
}
// @ports wp-content/themes/Divi/includes/builder/module/helpers/Background.php ET_Builder_Module_Helper_Background::get_attr_value 4.27.6
function get_attr_value(attr: string, base: string, suffix: string, props: Props, fields: Fields, is_prev_device_active = true): string {
	return get_any_value(props, `${base}_${attr}${suffix}`, get_attr_default(attr, base, fields, is_prev_device_active), !is_prev_device_active);
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Background.php ET_Builder_Module_Helper_Background::get_transform_state 4.27.6
function get_transform_state(values: string, state: string): boolean {
	const flip = values !== '' ? values.split('|') : [];
	return flip.includes(({ horizontal: 'flip_horizontal', invert: 'invert', rotate: 'rotate_90_degree', vertical: 'flip_vertical' } as Record<string, string>)[state] ?? '\0');
}
// @ports wp-content/themes/Divi/includes/builder/module/helpers/Background.php ET_Builder_Module_Helper_Background::get_transform_css 4.27.6
const get_transform_css = (horizontal: boolean, vertical: boolean) => `scale(${horizontal ? '-1' : '1'}, ${vertical ? '-1' : '1'})`;

const php_int = (v: string) => { const m = /^\s*([+-]?\d+)/.exec(v); return m ? Number(m[1]) : 0; };

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Background.php ET_Builder_Module_Helper_Background::get_background_position_css 4.27.6
type PositionCss = { 'position-x': string; 'position-y': string; position: string };
function get_background_position_css(position: string, horizontal_offset: string, vertical_offset: string, position_default = ''): PositionCss {
	const position_array = (empty(position) ? position_default : position).split('_');
	const h = et_builder_process_range_value(horizontal_offset), v = et_builder_process_range_value(vertical_offset);
	let y = 'center', x = 'center';
	if (position_array[0] === 'top') y = php_int(vertical_offset) === 0 ? 'top' : `top ${v}`; // (Top doesn't need suffix when value is 0)
	else if (position_array[0] === 'bottom') y = `bottom ${v}`;
	if (position_array[1] === 'left') x = php_int(horizontal_offset) === 0 ? 'left' : `left ${h}`;
	else if (position_array[1] === 'right') x = `right ${h}`;
	return { 'position-y': y, 'position-x': x, position: x === 'center' && y === 'center' ? 'center' : `${x} ${y}` };
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Background.php ET_Builder_Module_Helper_Background::get_background_size_css 4.27.6
function get_background_size_css(size: string, width: string, height: string, size_default = '', type = ''): { size: string } {
	const size_value = size === '' ? size_default : size;
	switch (size_value) {
		case 'custom': {
			const width_auto = width === 'auto' || width === '' || php_int(width) === 0;
			const height_auto = height === 'auto' || height === '' || php_int(height) === 0;
			if (width_auto && height_auto) return { size: 'initial' };
			return { size: `${width_auto ? 'auto' : et_builder_process_range_value(width)} ${height_auto ? 'auto' : et_builder_process_range_value(height)}` };
		}
		case 'stretch': return { size: type === 'mask' ? 'calc(100% + 2px) calc(100% + 2px)' : '100% 100%' }; // (a mask's 2px more: Chrome/Safari's sub-pixel rendering)
		case 'cover': case 'contain': case 'initial': return { size: size_value };
		default: return { size: '' };
	}
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Background.php ET_Builder_Module_Helper_Background::get_color_value 4.27.6
export function get_color_value(wp: WP, color: string): string {
	if (!color.includes('gcid-')) return color;
	return replace_global_colors(wp, color);
}

export type BackgroundArgs = {
	base_prop_name?: string; props: Props; important?: string; fields_definition: Fields; selector: string; selector_hover?: string; selector_sticky?: string;
	selector_pattern?: string; selector_mask?: string; function_name: string; module: { featured_image_background?: boolean; style_priority: number };
	has_background_color_toggle?: boolean; use_background_color?: boolean | string; use_background_color_gradient?: boolean | string; use_background_image?: boolean | string;
	use_background_color_reset?: boolean | string; use_background_pattern?: boolean | string; use_background_mask?: boolean | string; prop_name_aliases?: Record<string, string>;
	featured_image_src?: string; // the main post's featured image (full size), for a module with featured_image_background
};

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Background.php ET_Builder_Module_Helper_Background::get_background_style 4.27.6
export async function get_background_style(wp: WP, args: BackgroundArgs) {
	await load_background_styles(wp);
	const base = args.base_prop_name ?? 'background';
	const { props, function_name, module } = args;
	const fields = args.fields_definition;
	const important = args.important ?? '';
	const selector = args.selector, selector_pattern = args.selector_pattern ?? '', selector_mask = args.selector_mask ?? '';
	const has_color_toggle_options = args.has_background_color_toggle ?? false;
	const use_gradient_options = args.use_background_color_gradient ?? true, use_image_options = args.use_background_image ?? true;
	const use_color_options = args.use_background_color ?? true, use_color_reset_options = args.use_background_color_reset ?? true;
	const use_pattern_options = args.use_background_pattern ?? true, use_mask_options = args.use_background_mask ?? true;
	const aliases = args.prop_name_aliases ?? {};
	const on = (option: boolean | string) => !!option && option !== 'fields_only';
	const priority = module.style_priority;
	const set = (sel: string, declaration: string, media_query?: string | false) => set_style(wp, function_name, { selector: sel, declaration, priority, ...(media_query ? { media_query } : {}) });
	let processed_color = '';
	let gradient_properties_desktop: Partial<Gradient> = {};
	const image_status: Record<string, boolean> = { desktop: false, tablet: false, phone: false };
	let processed_image_size_style: unknown = { size: get_attr_default('size', base, fields) };
	let processed_image = '';
	let processed_image_position_style: unknown = '';
	let processed_image_blend_style = '';
	const pattern_base = `${base}_pattern`;
	const pattern_status: Record<string, boolean> = { desktop: false, tablet: false, phone: false };
	let processed_pattern_transform_style = '', processed_pattern_svg = '';
	let processed_pattern_size_style: unknown = { size: get_attr_default('size', pattern_base, fields) };
	let processed_pattern_position_style: unknown = '';
	const mask_base = `${base}_mask`;
	const mask_status: Record<string, boolean> = { desktop: false, tablet: false, phone: false };
	let processed_mask_transform_style = '', processed_mask_svg = '';
	let processed_mask_size_style: unknown = { size: get_attr_default('size', mask_base, fields) };
	let processed_mask_position_style: unknown = '';
	const featured_image = () => (module.featured_image_background && props.featured_image === 'on' && props.featured_placement === 'background' && args.featured_image_src ? args.featured_image_src : null);
	const base_prop_name_parsed = get_prop_name_alias(aliases, base);
	for (const device of ['desktop', 'tablet', 'phone']) {
		const is_desktop = device === 'desktop';
		const suffix = !is_desktop ? `_${device}` : '';
		let style = '', style_pattern = '', style_mask = '';
		let has_gradient = false, has_gradient_and_image = false, is_gradient_disabled = false, is_image_disabled = false;
		if (!is_desktop && !is_responsive_enabled(props, base_prop_name_parsed)) continue;
		let image_style = '', color_style = '';
		let images: string[] = [];
		let image_size_style: unknown = '', image_position_style: unknown = '';
		let pattern_transform_style = '', pattern_style_svg = '', mask_transform_style = '', mask_style_svg = '';
		let pattern_size_style: unknown = '', pattern_position_style: unknown = '', mask_size_style: unknown = '', mask_position_style: unknown = '';
		// A. Background Gradient.
		if (on(use_gradient_options)) {
			const use_gradient = get_inheritance_background_value(props, get_prop_name_alias(aliases, `use_${base}_color_gradient`), device, base, fields);
			if (use_gradient === 'on') {
				const gradient_properties = get_gradient_properties(props, base, suffix);
				if (is_desktop) gradient_properties_desktop = gradient_properties;
				images.push(get_gradient_style(wp, gradient_properties));
				has_gradient = true;
			} else if (use_gradient === 'off') is_gradient_disabled = true;
		}
		// B. Background Image.
		if (on(use_image_options)) {
			let image = String(get_inheritance_background_value(props, `${base}_image`, device, base, fields));
			const parallax = get_any_value(props, `parallax${suffix}`, 'off');
			image = featured_image() ?? image;
			const is_image_active = image !== '' && parallax !== 'on';
			image_status[device] = is_image_active;
			if (is_image_active) {
				const is_prev_image_active = is_desktop ? true : device === 'tablet' ? image_status.desktop : image_status.tablet;
				const image_size_default = get_attr_default('size', base, fields);
				const image_size_inherit = get_attr_value('size', base, suffix, props, fields, false);
				const image_width_inherit = get_attr_value('image_width', base, suffix, props, fields, false);
				const image_height_inherit = get_attr_value('image_height', base, suffix, props, fields, false);
				if (image_size_inherit !== '' || !empty(image_width_inherit) || !empty(image_height_inherit)) {
					image_size_style = get_background_size_css(image_size_inherit, image_width_inherit, image_height_inherit, image_size_default, 'image');
					const size = (image_size_style as { size: string }).size;
					if (!same(processed_image_size_style, image_size_style) && size) style += `background-size: ${esc_html(size)}; `;
				}
				const is_image_size_stretch = get_attr_value('size', base, suffix, props, fields, false) === 'stretch';
				const image_repeat = get_attr_value('repeat', base, suffix, props, fields, is_prev_image_active);
				if (!is_image_size_stretch && image_repeat !== '') style += `background-repeat: ${esc_html(image_repeat)}; `;
				const image_position_default = get_attr_default(`${base}_position${suffix}`, base, fields);
				const image_position_inherit = get_attr_value('position', base, suffix, props, fields, is_prev_image_active);
				const image_horizontal_offset_inherit = get_attr_value('horizontal_offset', base, suffix, props, fields, is_prev_image_active);
				const image_vertical_offset_inherit = get_attr_value('vertical_offset', base, suffix, props, fields, is_prev_image_active);
				const is_image_repeat_space = get_attr_value('repeat', base, suffix, props, fields, false) === 'space';
				if (!is_image_size_stretch && !is_image_repeat_space && (image_position_inherit !== '' || !empty(image_horizontal_offset_inherit) || !empty(image_vertical_offset_inherit))) {
					image_position_style = get_background_position_css(image_position_inherit, image_horizontal_offset_inherit, image_vertical_offset_inherit, image_position_default);
					if (!same(processed_image_position_style, image_position_style)) style += `background-position: ${esc_html((image_position_style as PositionCss).position)}; `;
				}
				const image_blend_inherit = get_attr_value('blend', base, suffix, props, fields, is_prev_image_active);
				const image_blend_default = get_attr_default('blend', base, fields);
				if (image_blend_inherit !== '') {
					if (processed_image_blend_style !== image_blend_inherit) style += `background-blend-mode: ${esc_html(image_blend_inherit)}; `;
					if (has_gradient && use_color_reset_options !== 'fields_only' && image_blend_inherit !== image_blend_default) {
						has_gradient_and_image = true;
						color_style = 'initial';
						style += `background-color: initial${esc_html(important)}; `;
					}
					processed_image_blend_style = image_blend_inherit;
				}
				images.push(`url(${esc_html(image)})`);
			} else if (image === '') {
				if (processed_image_blend_style !== '') {
					style += 'background-blend-mode: normal; ';
					processed_image_blend_style = '';
				}
				is_image_disabled = true;
			}
		}
		if (images.length) {
			const gradient_overlays_image = get_any_value(props, `${base}_color_gradient_overlays_image${suffix}`, 'off', true);
			const parallax = get_any_value(props, `parallax${suffix}`, 'off', true);
			if (gradient_overlays_image !== 'on') images = images.reverse();
			image_style = use_gradient_options && gradient_overlays_image === 'on' && parallax === 'on' ? 'initial' : images.join(', ');
			if (processed_image !== image_style) style += `background-image: ${esc_html(image_style)}${important};`;
		} else if (!is_desktop && is_gradient_disabled && is_image_disabled) {
			image_style = 'initial';
			style += `background-image: ${esc_html(image_style)}${important};`;
		}
		processed_image = image_style;
		processed_image_size_style = image_size_style;
		processed_image_position_style = image_position_style;
		// C. Background Color.
		if (on(use_color_options)) {
			const use_color_value = get_any_value(props, `use_${base}_color${suffix}`, 'on', true);
			if (!has_gradient_and_image && use_color_value !== 'off') {
				let color = String(get_inheritance_background_value(props, `${base}_color`, device, base, fields));
				color = !is_desktop && color === '' ? 'initial' : color;
				color_style = color;
				if (color !== '' && processed_color !== color) style += `background-color: ${esc_html(get_color_value(wp, color))}${esc_html(important)}; `;
			} else if (has_color_toggle_options && use_color_value === 'off' && !is_desktop) style += `background-color: initial ${esc_html(important)}; `;
		}
		processed_color = color_style;
		// D. Background Pattern.
		if (on(use_pattern_options)) {
			const pattern_style_name = String(get_inheritance_background_value(props, `${pattern_base}_style`, device, base, fields));
			const is_pattern_active = pattern_style_name !== '';
			pattern_status[device] = is_pattern_active;
			if (is_pattern_active) {
				const is_prev_pattern_active = is_desktop ? true : device === 'tablet' ? pattern_status.desktop : pattern_status.tablet;
				const transform_inherit = get_any_value(props, `${pattern_base}_transform${suffix}`, '', true);
				const is_horizontal = get_transform_state(transform_inherit, 'horizontal'), is_vertical = get_transform_state(transform_inherit, 'vertical');
				const is_rotated = get_transform_state(transform_inherit, 'rotate'), is_inverted = get_transform_state(transform_inherit, 'invert');
				pattern_transform_style = get_transform_css(is_horizontal, is_vertical);
				const different = processed_pattern_transform_style !== pattern_transform_style;
				if (different && (is_horizontal || is_vertical || !is_desktop)) style_pattern += `transform: ${esc_html(pattern_transform_style)}; `;
				const pattern_color = get_any_value(props, `${pattern_base}_color${suffix}`, '', true);
				pattern_style_svg = pattern_svg(wp, pattern_style_name, pattern_color, 'default', is_rotated, is_inverted);
				if (processed_pattern_svg !== pattern_style_svg) style_pattern += `background-image: ${esc_html(pattern_style_svg)}; `;
				const size_default = get_attr_default('size', pattern_base, fields);
				const size_inherit = get_attr_value('size', pattern_base, suffix, props, fields, is_prev_pattern_active);
				const width_inherit = get_attr_value('width', pattern_base, suffix, props, fields, is_prev_pattern_active);
				const height_inherit = get_attr_value('height', pattern_base, suffix, props, fields, is_prev_pattern_active);
				if (size_inherit !== '' || !empty(width_inherit) || !empty(height_inherit)) {
					pattern_size_style = get_background_size_css(size_inherit, width_inherit, height_inherit, size_default);
					const size = (pattern_size_style as { size: string }).size;
					if (!same(processed_pattern_size_style, pattern_size_style) && size) style_pattern += `background-size: ${esc_html(size)}; `;
				}
				const is_stretch = get_attr_value('size', pattern_base, suffix, props, fields, false) === 'stretch';
				const repeat_inherit = get_attr_value('repeat', pattern_base, suffix, props, fields, is_prev_pattern_active);
				if (!is_stretch && repeat_inherit !== '') style_pattern += `background-repeat: ${esc_html(repeat_inherit)}; `;
				const position_default = get_attr_default('repeat_origin', pattern_base, fields);
				const position_inherit = get_attr_value('repeat_origin', pattern_base, suffix, props, fields, is_prev_pattern_active);
				const h_inherit = get_attr_value('horizontal_offset', pattern_base, suffix, props, fields, is_prev_pattern_active);
				const v_inherit = get_attr_value('vertical_offset', pattern_base, suffix, props, fields, is_prev_pattern_active);
				const is_space = get_attr_value('repeat', pattern_base, suffix, props, fields, false) === 'space';
				if (!is_stretch && !is_space && (position_inherit !== '' || !empty(h_inherit) || !empty(v_inherit))) {
					pattern_position_style = get_background_position_css(position_inherit, h_inherit, v_inherit, position_default);
					if (!same(processed_pattern_position_style, pattern_position_style)) style_pattern += `background-position: ${esc_html((pattern_position_style as PositionCss).position)}; `;
				}
				const blend_inherit = get_attr_value('blend_mode', pattern_base, suffix, props, fields, is_prev_pattern_active);
				if (blend_inherit !== '') style_pattern += `mix-blend-mode: ${esc_html(blend_inherit)}; `;
			} else if (!is_desktop && processed_pattern_svg !== pattern_style_svg) {
				pattern_style_svg = 'initial';
				style_pattern += `background-image: ${esc_html(pattern_style_svg)}; `;
			}
		}
		processed_pattern_transform_style = pattern_transform_style;
		processed_pattern_svg = pattern_style_svg;
		processed_pattern_size_style = pattern_size_style;
		processed_pattern_position_style = pattern_position_style;
		// E. Background Mask.
		if (on(use_mask_options)) {
			const mask_style_name = String(get_inheritance_background_value(props, `${mask_base}_style`, device, base, fields));
			const is_mask_active = mask_style_name !== '';
			mask_status[device] = is_mask_active;
			if (is_mask_active) {
				const is_prev_mask_active = is_desktop ? true : device === 'tablet' ? mask_status.desktop : mask_status.tablet;
				const transform_inherit = get_any_value(props, `${mask_base}_transform${suffix}`, '', true);
				const is_horizontal = get_transform_state(transform_inherit, 'horizontal'), is_vertical = get_transform_state(transform_inherit, 'vertical');
				const is_rotated = get_transform_state(transform_inherit, 'rotate'), is_inverted = get_transform_state(transform_inherit, 'invert');
				mask_transform_style = get_transform_css(is_horizontal, is_vertical);
				const different = processed_mask_transform_style !== mask_transform_style;
				if (different && (is_horizontal || is_vertical || !is_desktop)) style_mask += `transform: ${esc_html(mask_transform_style)}; `;
				const size_default = get_attr_default('size', mask_base, fields);
				const size_inherit = get_attr_value('size', mask_base, suffix, props, fields, is_prev_mask_active);
				const width_inherit = get_attr_value('width', mask_base, suffix, props, fields, is_prev_mask_active);
				const height_inherit = get_attr_value('height', mask_base, suffix, props, fields, is_prev_mask_active);
				if (size_inherit !== '' || !empty(width_inherit) || !empty(height_inherit)) {
					mask_size_style = get_background_size_css(size_inherit, width_inherit, height_inherit, size_default, 'mask');
					const size = (mask_size_style as { size: string }).size;
					if (!same(processed_mask_size_style, mask_size_style) && size) style_mask += `background-size: ${esc_html(size)}; `;
				}
				const is_stretch = size_inherit === 'stretch';
				const mask_color = get_any_value(props, `${mask_base}_color${suffix}`, '', true);
				const mask_ratio = get_any_value(props, `${mask_base}_aspect_ratio${suffix}`, '', true);
				mask_style_svg = mask_svg(wp, mask_style_name, mask_color, mask_ratio, is_rotated, is_inverted, size_inherit);
				if (processed_mask_svg !== mask_style_svg) style_mask += `background-image: ${esc_html(mask_style_svg)}; `;
				const position_default = get_any_value(props, `${mask_base}_position${suffix}`, '', true);
				const position_inherit = get_attr_value('position', mask_base, suffix, props, fields, is_prev_mask_active);
				const h_inherit = get_attr_value('horizontal_offset', mask_base, suffix, props, fields, is_prev_mask_active);
				const v_inherit = get_attr_value('vertical_offset', mask_base, suffix, props, fields, is_prev_mask_active);
				if (!is_stretch && (position_inherit !== '' || !empty(h_inherit) || !empty(v_inherit))) {
					mask_position_style = get_background_position_css(position_inherit, h_inherit, v_inherit, position_default);
					if (!same(processed_mask_position_style, mask_position_style)) style_mask += `background-position: ${esc_html((mask_position_style as PositionCss).position)}; `;
				}
				const blend_inherit = get_attr_value('blend_mode', mask_base, suffix, props, fields, is_prev_mask_active);
				if (blend_inherit !== '') style_mask += `mix-blend-mode: ${esc_html(blend_inherit)}; `;
			} else if (!is_desktop && processed_mask_svg !== mask_style_svg) {
				mask_style_svg = 'initial';
				style_mask += `background-image: ${esc_html(mask_style_svg)}; `;
			}
		}
		processed_mask_transform_style = mask_transform_style;
		processed_mask_svg = mask_style_svg;
		processed_mask_size_style = mask_size_style;
		processed_mask_position_style = mask_position_style;
		const media_query = !is_desktop ? get_media_query(device === 'tablet' ? 'max_width_980' : 'max_width_767') : false;
		const rtrim = (s: string) => s.replace(/[ \t\n\r\0\x0B]+$/, '');
		if (style !== '') set(selector, rtrim(style), media_query);
		if (style_pattern !== '') set(selector_pattern, rtrim(style_pattern), media_query);
		if (style_mask !== '') set(selector_mask, rtrim(style_mask), media_query);
	}
	// Hover and sticky backgrounds.
	for (const mode of ['hover', 'sticky'] as const) {
		const helper = mode_helper(mode);
		let selector_mode = (mode === 'hover' ? args.selector_hover : args.selector_sticky) ?? '';
		const is_sticky_module = sticky_options.is_sticky_module(props, is_inside_sticky_module(wp));
		if (selector_mode === '') selector_mode = mode === 'hover' ? hover_options.add_hover_to_selectors(selector) : sticky_options.add_sticky_to_order_class(selector, is_sticky_module);
		const is_enabled_mode = mode === 'hover' ? hover_options.is_enabled(get_prop_name_alias(aliases, base), props) : sticky_options.is_enabled(get_prop_name_alias(aliases, base), props);
		const selector_pattern_mode = mode === 'hover' ? hover_options.add_hover_to_order_class(selector_pattern) : sticky_options.add_sticky_to_order_class(selector_pattern, is_sticky_module);
		const selector_mask_mode = mode === 'hover' ? hover_options.add_hover_to_order_class(selector_mask) : sticky_options.add_sticky_to_order_class(selector_mask, is_sticky_module);
		if (!is_enabled_mode) continue;
		let images_mode: string[] = [];
		let style_mode = '', style_pattern_mode = '', style_mask_mode = '';
		let has_gradient_mode = false, has_image_mode = false, has_gradient_and_image_mode = false, is_gradient_mode_disabled = false, is_image_mode_disabled = false;
		const raw = (setting: string, d: string | null = null) => helper.get_raw_value(setting, props, d);
		// A desktop value falls back in where the mode's is empty.
		const mode_or_desktop = (setting: string) => { const m = raw(setting) ?? ''; const d = props[setting] ?? ''; return empty(m) && !empty(d) ? d : m; };
		if (on(use_gradient_options)) {
			const use_gradient_mode = get_inheritance_background_value(props, get_prop_name_alias(aliases, `use_${base}_color_gradient`), mode, base, fields);
			if (use_gradient_mode === 'on') {
				has_gradient_mode = true;
				images_mode.push(get_gradient_style(wp, get_gradient_mode_properties(mode, props, base, gradient_properties_desktop)));
			} else if (use_gradient_mode === 'off') is_gradient_mode_disabled = true;
		}
		if (on(use_image_options)) {
			let image_mode = get_inheritance_background_value(props, `${base}_image`, mode, base, fields) as string | null;
			const parallax_mode = raw('parallax');
			image_mode = featured_image() ?? image_mode;
			if (image_mode !== '' && image_mode !== null && parallax_mode !== 'on') {
				has_image_mode = true;
				const image_size_default = get_attr_default('size', base, fields);
				let image_size_mode = raw(`${base}_size`) ?? '';
				const image_size_desktop = props[`${base}_size`] ?? '';
				if (empty(image_size_mode) && !empty(image_size_desktop)) image_size_mode = image_size_desktop;
				if (!empty(image_size_mode) && image_size_mode !== image_size_desktop) {
					const w_d = props[`${base}_image_width`] ?? '', h_d = props[`${base}_image_height`] ?? '';
					const desktop_style = get_background_size_css(image_size_desktop, w_d, h_d, image_size_default, 'image');
					const mode_style = get_background_size_css(image_size_mode, raw(`${base}_image_width`, w_d) ?? '', raw(`${base}_image_height`, h_d) ?? '', image_size_default, 'image');
					if (!same(mode_style, desktop_style) && mode_style.size) style_mode += `background-size: ${esc_html(mode_style.size)}; `;
				}
				const is_stretch_mode = image_size_mode === 'stretch';
				let image_repeat_mode = raw(`${base}_repeat`) ?? '';
				const image_repeat_desktop = props[`${base}_repeat`] ?? '';
				const is_same_repeat = image_repeat_mode === image_repeat_desktop;
				if (empty(image_repeat_mode) && !empty(image_repeat_desktop)) image_repeat_mode = image_repeat_desktop;
				if (!empty(image_repeat_mode) && !is_same_repeat && !is_stretch_mode) style_mode += `background-repeat: ${esc_html(image_repeat_mode)}; `;
				const image_position_mode = mode_or_desktop(`${base}_position`);
				const image_position_desktop = props[`${base}_position`] ?? '';
				if (!empty(image_position_mode) && image_repeat_mode !== 'space' && !is_stretch_mode) {
					const hd = props[`${base}_horizontal_offset`] ?? '', vd = props[`${base}_vertical_offset`] ?? '';
					const desktop_style = get_background_position_css(image_position_desktop, hd, vd);
					const mode_style = get_background_position_css(image_position_mode, raw(`${base}_horizontal_offset`, hd) ?? '', raw(`${base}_vertical_offset`, vd) ?? '');
					if (!same(mode_style, desktop_style)) style_mode += `background-position: ${esc_html(mode_style.position)}; `;
				}
				let image_blend_mode = raw(`${base}_blend`) ?? '';
				const image_blend_default = get_attr_default('blend', base, fields);
				const image_blend_desktop = props[`${base}_blend`] ?? '';
				const is_same_blend = image_blend_mode === image_blend_desktop;
				if (empty(image_blend_mode) && !empty(image_blend_desktop)) image_blend_mode = image_blend_desktop;
				if (!empty(image_blend_mode)) {
					if (!is_same_blend) style_mode += `background-blend-mode: ${esc_html(image_blend_mode)}; `;
					if (has_gradient_mode && has_image_mode && image_blend_mode !== image_blend_default) {
						has_gradient_and_image_mode = true;
						style_mode += `background-color: initial${esc_html(important)}; `;
					}
				}
				images_mode.push(`url(${esc_html(image_mode)})`);
			} else if (image_mode === '') is_image_mode_disabled = true;
		}
		if (images_mode.length) {
			const overlays_desktop = get_any_value(props, `${base}_color_gradient_overlays_image`, 'off', true);
			const overlays_mode = raw(`${base}_color_gradient_overlays_image`, overlays_desktop);
			const parallax_mode = raw('parallax', get_any_value(props, 'parallax', 'off', true));
			if (overlays_mode !== 'on') images_mode = images_mode.reverse();
			style_mode += `background-image: ${esc_html(use_gradient_options && overlays_mode === 'on' && parallax_mode === 'on' ? 'initial' : images_mode.join(', '))}${important};`;
		} else if (is_gradient_mode_disabled && is_image_mode_disabled) style_mode += `background-image: initial ${important};`;
		if (on(use_color_options)) {
			const use_color_mode_default = props[`use_${base}_color`] ?? 'on';
			const use_color_mode_value = !empty(raw(`use_${base}_color`)) ? raw(`use_${base}_color`)! : use_color_mode_default;
			if (!has_gradient_and_image_mode && use_color_mode_value !== 'off') {
				const color_mode = String(get_inheritance_background_value(props, `${base}_color`, mode, base, fields)) || 'transparent';
				style_mode += `background-color: ${esc_html(get_color_value(wp, color_mode))}${esc_html(important)}; `;
			}
			// (Divi adds a color reset to the desktop style here, after it was printed: nothing shows)
		}
		if (on(use_pattern_options)) {
			const name = String(get_inheritance_background_value(props, `${pattern_base}_style`, mode, base, fields));
			if (name !== '') {
				const transform_mode = mode_or_desktop(`${pattern_base}_transform`);
				const is_h = get_transform_state(transform_mode, 'horizontal'), is_v = get_transform_state(transform_mode, 'vertical');
				const is_r = get_transform_state(transform_mode, 'rotate'), is_i = get_transform_state(transform_mode, 'invert');
				if (!empty(transform_mode) && (is_h || is_v)) style_pattern_mode += `transform: ${esc_html(get_transform_css(is_h, is_v))}; `;
				style_pattern_mode += `background-image: ${esc_html(pattern_svg(wp, name, mode_or_desktop(`${pattern_base}_color`), 'default', is_r, is_i))}; `;
				const size_mode = mode_or_desktop(`${pattern_base}_size`);
				const size_desktop = props[`${pattern_base}_size`] ?? '';
				if (!empty(size_mode)) {
					const wd = props[`${pattern_base}_width`] ?? '', hd = props[`${pattern_base}_height`] ?? '';
					const desktop_style = get_background_size_css(size_desktop, wd, hd);
					const mode_style = get_background_size_css(size_mode, raw(`${pattern_base}_width`, wd) ?? '', raw(`${pattern_base}_height`, hd) ?? '');
					if (!same(mode_style, desktop_style) && mode_style.size) style_pattern_mode += `background-size: ${esc_html(mode_style.size)}; `;
				}
				const is_stretch_mode = size_mode === 'stretch';
				const repeat_mode = mode_or_desktop(`${pattern_base}_repeat`);
				if (!empty(repeat_mode) && repeat_mode !== (props[`${pattern_base}_repeat`] ?? '') && !is_stretch_mode) style_pattern_mode += `background-repeat: ${esc_html(repeat_mode)}; `;
				const position_mode = mode_or_desktop(`${pattern_base}_repeat_origin`);
				if (!empty(position_mode) && repeat_mode !== 'space' && !is_stretch_mode) {
					const hd = props[`${pattern_base}_horizontal_offset`] ?? '', vd = props[`${pattern_base}_vertical_offset`] ?? '';
					const desktop_style = get_background_position_css(props[`${pattern_base}_repeat_origin`] ?? '', hd, vd);
					const mode_style = get_background_position_css(position_mode, raw(`${pattern_base}_horizontal_offset`, hd) ?? '', raw(`${pattern_base}_vertical_offset`, vd) ?? '');
					if (!same(mode_style, desktop_style)) style_pattern_mode += `background-position: ${esc_html(mode_style.position)}; `;
				}
				const blend_mode = mode_or_desktop(`${pattern_base}_blend_mode`);
				if (!empty(blend_mode) && blend_mode !== (props[`${pattern_base}_blend_mode`] ?? '')) style_pattern_mode += `mix-blend-mode: ${esc_html(blend_mode)}; `;
			}
		}
		if (on(use_mask_options)) {
			const name = String(get_inheritance_background_value(props, `${base}_mask_style`, mode, base, fields));
			if (name !== '') {
				const transform_mode = mode_or_desktop(`${mask_base}_transform`);
				const is_h = get_transform_state(transform_mode, 'horizontal'), is_v = get_transform_state(transform_mode, 'vertical');
				const is_r = get_transform_state(transform_mode, 'rotate'), is_i = get_transform_state(transform_mode, 'invert');
				if (!empty(transform_mode) && (is_h || is_v)) style_mask_mode += `transform: ${esc_html(get_transform_css(is_h, is_v))}; `;
				const size_default = get_attr_default('size', mask_base, fields);
				const size_mode = mode_or_desktop(`${mask_base}_size`);
				const size_desktop = props[`${mask_base}_size`] ?? '';
				if (!empty(size_mode)) {
					const wd = props[`${mask_base}_width`] ?? '', hd = props[`${mask_base}_height`] ?? '';
					const desktop_style = get_background_size_css(size_desktop, wd, hd, size_default, 'mask');
					const mode_style = get_background_size_css(size_mode, raw(`${mask_base}_width`, wd) ?? '', raw(`${mask_base}_height`, hd) ?? '', size_default, 'mask');
					if (!same(mode_style, desktop_style) && mode_style.size) style_mask_mode += `background-size: ${esc_html(mode_style.size)}; `;
				}
				style_mask_mode += `background-image: ${esc_html(mask_svg(wp, name, mode_or_desktop(`${mask_base}_color`), mode_or_desktop(`${mask_base}_aspect_ratio`), is_r, is_i, size_mode))}; `;
				const position_mode = mode_or_desktop(`${mask_base}_position`);
				if (!empty(position_mode) && !empty(size_mode) && size_mode !== 'stretch') {
					const hd = props[`${mask_base}_horizontal_offset`] ?? '', vd = props[`${mask_base}_vertical_offset`] ?? '';
					const desktop_style = get_background_position_css(props[`${mask_base}_position`] ?? '', hd, vd);
					const mode_style = get_background_position_css(position_mode, raw(`${mask_base}_horizontal_offset`, hd) ?? '', raw(`${mask_base}_vertical_offset`, vd) ?? '');
					if (!same(mode_style, desktop_style)) style_mask_mode += `background-position: ${esc_html(mode_style.position)}; `;
				}
				const blend_mode = mode_or_desktop(`${mask_base}_blend_mode`);
				if (!empty(blend_mode) && blend_mode !== (props[`${mask_base}_blend_mode`] ?? '')) style_mask_mode += `mix-blend-mode: ${esc_html(blend_mode)}; `;
			}
		}
		const rtrim = (s: string) => s.replace(/[ \t\n\r\0\x0B]+$/, '');
		if (style_mode !== '') set(selector_mode, rtrim(style_mode));
		if (style_pattern_mode !== '') set(selector_pattern_mode, rtrim(style_pattern_mode));
		if (style_mask_mode !== '') set(selector_mask_mode, rtrim(style_mask_mode));
	}
}

// The main post's featured image, full size (wp_get_attachment_image_src( get_post_thumbnail_id( self::_get_main_post_id() ), 'full' )).
export async function main_post_featured_image(wp: WP): Promise<string> {
	const main_query = wp.globals.wp_query;
	const main_post = main_query?.post_count ? main_query.posts[0] : wp.globals.post; // _get_main_post_id()
	const thumbnail_id = main_post ? Number(await get_post_meta(wp, main_post.ID, '_thumbnail_id')) || 0 : 0;
	const attachment = thumbnail_id ? await get_post(wp, thumbnail_id) : null;
	return attachment ? (await wp_get_attachment_image_src(wp, attachment as Post, 'full') || [''])[0] : '';
}

// ET_Builder_Element::add_suffix_to_selectors()
const add_suffix_to_selectors = (suffix: string, selector: string) => selector.split(',').map(s => `${s.trim()}${suffix}`).join(', ');

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_advanced_background_options 4.27.6
export async function process_advanced_background_options(wp: WP, el: Element, function_name: string, definition: ModuleDefinition) {
	const settings = definition.advanced_fields.background as Record<string, unknown> & { css?: Record<string, unknown> } | undefined;
	if (!settings || typeof settings !== 'object') return;
	const css = settings.css ?? {};
	const css_element = css.main ? String(css.main) : definition.main_css_element;
	await get_background_style(wp, {
		base_prop_name: 'background', props: el.props, selector: css_element,
		selector_pattern: css.pattern ? String(css.pattern) : add_suffix_to_selectors(' > .et_pb_background_pattern', css_element),
		selector_mask: css.mask ? String(css.mask) : add_suffix_to_selectors(' > .et_pb_background_mask', css_element),
		selector_hover: css.hover ? String(css.hover) : '', function_name, fields_definition: definition.fields,
		important: css.important ? ' !important' : '',
		has_background_color_toggle: settings.has_background_color_toggle as boolean, use_background_color: settings.use_background_color as boolean | string,
		use_background_color_gradient: settings.use_background_color_gradient as boolean | string, use_background_image: settings.use_background_image as boolean | string,
		use_background_pattern: (settings.use_background_pattern || false) as boolean | string, use_background_mask: (settings.use_background_mask || false) as boolean | string,
		use_background_color_reset: (settings.use_background_color_reset ?? true) as boolean | string,
		module: { featured_image_background: definition.featured_image_background, style_priority: el.style_priority },
		featured_image_src: definition.featured_image_background ? await main_post_featured_image(wp) : '',
	});
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Slider.php ET_Builder_Module_Helper_Slider::reapply_module_background_on_slide 4.27.6
// A post slider's slide with a featured image shown in the background: the module's background again, with that image.
export async function reapply_module_background_on_slide(wp: WP, el: Element, args: { slide_post_id: number; post_featured_image: string; render_slug: string }) {
	// 1. Exit if featured image doesn't exist on current slide
	if (!args.post_featured_image) return;
	const props = { ...el.props };
	const any_on = (name: string) => is_responsive_enabled(props, name) ? Object.values(get_property_values(props, name)).includes('on') : props[name] === 'on';
	// 2. Exit if featured image is not shown; 3. not placed in background; 4. parallax is activated
	if (!any_on('show_image') || props.image_placement !== 'background' || any_on('parallax')) return;
	props.background_image = args.post_featured_image;
	props.background_enable_image = 'on';
	// (the background's responsive values keep the featured image on each device)
	if (is_responsive_enabled(props, 'background')) {
		props.background_image_last_edited = '';
		props.background_image_tablet = props.background_image_phone = args.post_featured_image;
	}
	if (hover_options.is_enabled('background', props)) props.background_image__hover = args.post_featured_image;
	await get_background_style(wp, {
		props, selector: `%%order_class%% .et_pb_post_slide-${args.slide_post_id}`, selector_hover: `%%order_class%%:hover .et_pb_post_slide-${args.slide_post_id}`,
		function_name: args.render_slug, fields_definition: {}, module: { style_priority: el.style_priority },
	});
}
