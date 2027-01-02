// ← wp-content/themes/Divi/includes/builder/class-et-builder-element.php: ET_Builder_Element, what every builder shortcode
// runs (_render) around its module's own render(), and the module styles (set_style / get_style). Ported for the
// structure elements and the batch-1 modules with their default settings and main content attributes (what a fresh
// element saved by the Visual Builder carries): any other attribute, a global preset, dynamic content or A/B testing
// throws "not ported yet". Content saved by an older builder (_builder_version) is migrated first
// (module/settings/Migration.ts), and its migrated settings are checked the same way.
//
// With default settings most of Divi's option processing (process_additional_options, process_custom_css_fields, sticky,
// scroll effects, animations, hover, link options, disabled_on) sets no styles and adds no classes, so it is left out; a
// module whose advanced fields do print with their defaults (a background color) passes that part as
// `process_additional_options`. The per-request state that shows (the order classes, the column settings and
// completion, the styles) is kept per request.
import { wp_doing_ajax, type WP } from '../../../../../wp-settings';
import { add_filter } from '../../../../../wp-includes/plugin';
import { BUILDER_FRAMEWORK, THEME } from '../../theme';
import { php_class, type PhpValue } from '../../../../../php';
import { esc_attr, esc_html } from '../../../../../html';
import { get_option } from '../../../../../wp-includes/option';
import { get_post_meta } from '../../../../../wp-includes/post';
import { do_shortcode, has_shortcode, shortcode_parse_atts, type ShortcodeAtts } from '../../../../../wp-includes/shortcodes';
import { esc_url, sanitize_url } from '../../../../../wp-includes/formatting';
import { et_builder_convert_line_breaks, et_builder_get_element_style_css, et_builder_process_range_value, et_builder_replace_code_content_entities, et_builder_set_element_font, et_builder_set_reset_font_style, et_fb_process_shortcode, et_pb_fix_shortcodes, et_pb_get_alignment, et_sanitize_input_unit,
	et_set_parallax_bg_wrap_border_radius, et_pb_get_font_icon_symbols } from './functions';
import { generate_responsive_css, get_any_value, get_checked_property_value, get_default_value, get_property_values, get_responsive_status, is_any_responsive_enabled, is_enabled as responsive_is_enabled, is_responsive_enabled,
	get_value as responsive_get_value, get_inheritance_background_value, get_inheritance_background_video_value, get_property_value, get_field_name, type DeviceValues, type VideoStatus,
	type VideoValues } from './module/helpers/ResponsiveOptions';
import * as text_shadow from './module/field/TextShadow';
import * as border_field from './module/field/Border';
import * as box_shadow from './module/field/BoxShadow';
import * as position_field from './module/field/Position';
import * as transform_field from './module/field/Transform';
import * as motion from './module/helpers/motion/Motions';
import * as margin_padding from './module/field/MarginPadding';
import * as transition_options from './module/helpers/TransitionOptions';
import * as sticky_options from './module/helpers/StickyOptions';
import { get_background_style, get_gradient_mode_properties, get_gradient_properties, get_gradient_style, main_post_featured_image, process_advanced_background_options, type Gradient } from './module/helpers/Background';
import { wp_enqueue_script, wp_enqueue_style } from '../../../../../wp-includes/class-wp-scripts';
import { get_breakpoint_by_font_value, get_font_selector } from './module/helpers/Font';
import { STYLE_PROCESSORS, type ProcessorArgs, type StyleProcessorName } from './module/helpers/StyleProcessor';
import { et_pb_check_and_convert_icon_raw_value, et_pb_get_extended_font_icon_value, et_pb_get_icon_font_family, et_pb_get_icon_font_weight, et_pb_maybe_extended_icon } from './feature/icon-manager/ExtendedFontIcons';
import { vb_dump, type VbField } from './frontend-builder/dump';
import { et_get_option } from '../../epanel/custom_functions';
import { et_builder_get_all_global_colors, global_colors, load_global_colors, replace_global_colors } from './core';
import { wp_json_encode } from '../../../../../wp-includes/functions';
import { et_builder_wrap_css_selector } from '../../customizer-css'; // (no hooks)
import * as hover_options from './module/helpers/HoverOptions';
import { et_global_settings_get_value, field_base_name, get_global_setting_name, global_setting_default, module_definition, type ModuleDefinition, type ModuleField } from './module-fields';
import { _should_handle_render, get_migrations, maybe_override_content, maybe_override_shortcode_attributes, version_compare as migration_version_compare } from './module/settings/Migration';
import { _encode_legacy_dynamic_content_value, _get_enabled_dynamic_attributes, _is_dynamic_value, _resolve_value, et_maybe_enable_embed_shortcode, get_the_ID, resolve_dynamic_attrs } from './feature/dynamic-content';

// A module instance while it renders ($this): its slug (the module class's: et_pb_toggle renders et_pb_accordion_item),
// its unprocessed attributes, props, classes, processed content, and its styles' priority (a child module's is 11).
export type Element = {
	slug: string; attrs: ShortcodeAtts; props: Record<string, string>; classname: string[]; content: string; content_unprocessed: string;
	style_priority: number;
	is_sticky_module: boolean; // $this->is_sticky_module: a module that sticks (sticky_position), not inside another sticky one
	inside_sticky_module: boolean; // global $is_inside_sticky_module while it renders (rendered after a sticky module)
	position_locations?: Record<string, string>; // set_position_locations(): the position origin per view, which the transforms read
};
export type Render = (wp: WP, el: Element, attrs: ShortcodeAtts, content: string, render_slug: string) => Promise<string>;
// const DEFAULT_PRIORITY
export const DEFAULT_PRIORITY = 10;

// What a row tells its columns ($et_pb_all_column_settings[ regular_row | internal_row ]).
// (a specialty section's: its columns' background videos and parallax, from its own column settings)
type ColumnSettings = {
	keep_column_padding_mobile: string; et_pb_columns_counter: number;
	et_pb_column_backgrounds_video?: Record<string, string>[]; et_pb_column_parallax?: [string, string][];
};
// A style as self::$styles keeps it (per media query, per selector).
type Style = { declaration: string; priority?: number; critical?: boolean };
type State = {
	module_order: Map<string, number>;                        // self::$_indices[ <the current layout's group> ][ INDEX_MODULE_ORDER ]
	indices: Map<string, Map<string, number>>;                // the module orders by group: 'default', or a Theme Builder layout's post type
	address_indices: Map<string, Map<string, number>>;        // self::$_indices[ <group> ][ section | row | row_inner | column | … ]: the element addresses
	theme_builder_layout: { id: number; type: string }[];     // self::$theme_builder_layout
	modules_used: Set<string>;                                // ET_Builder_Module_Use_Detection's _modules_used (logged as each renders)
	module_attr_values_used: Map<string, Set<string>>;        // ET_Builder_Module_Use_Detection's _module_attr_values_used (the same)
	all_column_settings: Record<string, ColumnSettings>;      // global $et_pb_all_column_settings
	column_completion: number;                                // global $et_pb_column_completion
	styles: Map<string, Map<string, Map<string, Style>>>;     // self::$styles: style key ('post', or a layout's id) -> media query -> selector -> style
	atf_sections: Map<string, number>;                        // ET_Builder_Critical_CSS::$_atf_sections (the sections' attributes)
	critical_styles: boolean;                                 // ET_Builder_Critical_CSS::set_style is on et_builder_set_style
	globals: Record<string, unknown>;                         // the modules' globals ($et_pb_accordion_item_number, $et_pb_tab_titles, …)
	wrap_selectors: Map<number, boolean>;                     // et_builder_maybe_wrap_css_selectors()'s static, by layout id (decided before each renders)
};
const states = new WeakMap<WP, State>();
export function builder_state(wp: WP): State {
	let s = states.get(wp);
	if (!s) {
		const indices = new Map<string, Map<string, number>>();
		const theme_builder_layout: State['theme_builder_layout'] = [];
		states.set(wp, s = {
			// _get_index() / _set_index(): the group is the current Theme Builder layout's type ('default' outside one)
			get module_order() {
				const group = theme_builder_layout.length ? theme_builder_layout[theme_builder_layout.length - 1].type : 'default';
				if (!indices.has(group)) indices.set(group, new Map());
				return indices.get(group)!;
			},
			indices, address_indices: new Map(), theme_builder_layout, modules_used: new Set(), module_attr_values_used: new Map(), all_column_settings: {}, column_completion: 0, styles: new Map(), atf_sections: new Map(), critical_styles: false, globals: {}, wrap_selectors: new Map(),
		});
	}
	return s;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::set_order_class 4.27.6
// (outside a specialty section's column content: $et_pb_rendering_column_content is false)
function set_order_class(wp: WP, function_name: string) {
	const order = builder_state(wp).module_order;
	order.set(function_name, (order.get(function_name) ?? -1) + 1);
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_module_order_class 4.27.6
// (no WP editor template suffix)
export function get_module_order_class(wp: WP, function_name: string): string | false {
	const index = builder_state(wp).module_order.get(function_name) ?? -1;
	return index === -1 ? false : `${function_name}_${index}${_get_theme_builder_order_class_suffix(wp)}`;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_get_index 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_set_index 4.27.6
// (the element address indexes, by the current layout's group: no WP Editor templates)
const address_index_group = (wp: WP) => {
	const indices = builder_state(wp).address_indices, group = get_theme_builder_layout_type(wp);
	if (!indices.has(group)) indices.set(group, new Map());
	return indices.get(group)!;
};
const _get_index = (wp: WP, key: string) => address_index_group(wp).get(key) ?? -1;
const _set_index = (wp: WP, key: string, index: number) => { address_index_group(wp).set(key, index); };

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::generate_element_address 4.27.6
// The element's address on the page ("1.0.2": its section, row, column and module indexes; a module item's index after its
// module's), as the elements render. (Not reset after each the_content: reset_element_indexes() is not ported; the addresses
// only pair a row with its columns, which render together.)
export function generate_element_address(wp: WP, render_slug = ''): string {
	// Flag child module. $this->type isn't accurate in this context since some modules reuse other
	// modules' render() method for rendering their output (ie. accordion item).
	// Even though Column and Column Inner are child elements of Row they shouldn't be processed as child items.
	const is_child_module = module_definition(render_slug)?.type === 'child' && !render_slug.includes('_column_inner') && !render_slug.includes('_column');
	if (render_slug.includes('_section')) {
		_set_index(wp, 'section', _get_index(wp, 'section') + 1);
		// Reset every module index inside section.
		for (const key of ['row', 'row_inner', 'column', 'column_inner', 'module', 'module_item']) _set_index(wp, key, -1);
	} else if (render_slug.includes('_row_inner')) {
		_set_index(wp, 'row_inner', _get_index(wp, 'row_inner') + 1);
		// Reset every module index inside row inner.
		for (const key of ['column_inner', 'module', 'module_item']) _set_index(wp, key, -1);
	} else if (render_slug.includes('_row')) {
		_set_index(wp, 'row', _get_index(wp, 'row') + 1);
		// Reset every module index inside row.
		for (const key of ['column', 'module', 'module_item']) _set_index(wp, key, -1);
	} else if (render_slug.includes('_column_inner')) {
		_set_index(wp, 'column_inner', _get_index(wp, 'column_inner') + 1);
		// Reset every module index inside column inner.
		for (const key of ['module', 'module_item']) _set_index(wp, key, -1);
	} else if (render_slug.includes('_column') && _get_index(wp, 'row') === -1) {
		_set_index(wp, 'column', _get_index(wp, 'column') + 1);
		// Reset every module index inside column of specialty section.
		for (const key of ['row_inner', 'column_inner', 'module', 'module_item']) _set_index(wp, key, -1);
	} else if (render_slug.includes('_column')) {
		_set_index(wp, 'column', _get_index(wp, 'column') + 1);
		// Reset every module index inside column of regular section.
		for (const key of ['module', 'module_item']) _set_index(wp, key, -1);
	} else if (is_child_module) {
		_set_index(wp, 'module_item', _get_index(wp, 'module_item') + 1);
	} else {
		_set_index(wp, 'module', _get_index(wp, 'module') + 1);
		// Reset module item index inside module.
		_set_index(wp, 'module_item', -1);
	}
	let address = String(_get_index(wp, 'section'));
	let parts: number[];
	// Fullwidth & Specialty (without column inner) Section's module.
	if (_get_index(wp, 'row') === -1 && _get_index(wp, 'row_inner') === -1) parts = [_get_index(wp, 'column'), _get_index(wp, 'module')];
	// Specialty (inside column inner) Section's module.
	else if (_get_index(wp, 'row_inner') >= 0) parts = [_get_index(wp, 'column'), _get_index(wp, 'row_inner'), _get_index(wp, 'column_inner'), _get_index(wp, 'module')];
	// Regular section's module.
	else parts = [_get_index(wp, 'row'), _get_index(wp, 'column'), _get_index(wp, 'module')];
	for (const part of parts) if (part > -1) address += `.${part}`;
	if (is_child_module) address += `.${_get_index(wp, 'module_item')}`;
	return address;
}

// ---- Theme Builder layouts ----

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::begin_theme_builder_layout 4.27.6
// (`type`: get_post_type( $layout_id ), 'default' when it is not a layout's)
export function begin_theme_builder_layout(wp: WP, layout_id: number, type: string) {
	const layout_types = ['et_header_layout', 'et_body_layout', 'et_footer_layout'];
	builder_state(wp).theme_builder_layout.push({ id: layout_id, type: layout_types.includes(type) ? type : 'default' });
}
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::end_theme_builder_layout 4.27.6
export function end_theme_builder_layout(wp: WP) { builder_state(wp).theme_builder_layout.pop(); }
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_theme_builder_layout_type 4.27.6
export function get_theme_builder_layout_type(wp: WP): string {
	const stack = builder_state(wp).theme_builder_layout;
	return stack.length ? stack[stack.length - 1].type : 'default';
}
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::is_theme_builder_layout 4.27.6
export const is_theme_builder_layout = (wp: WP) => get_theme_builder_layout_type(wp) !== 'default';
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_theme_builder_layout_id 4.27.6
export function get_theme_builder_layout_id(wp: WP): number {
	const stack = builder_state(wp).theme_builder_layout;
	return stack.length ? stack[stack.length - 1].id : 0;
}
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_get_theme_builder_order_class_suffix 4.27.6
function _get_theme_builder_order_class_suffix(wp: WP): string {
	return ({ et_header_layout: '_tb_header', et_body_layout: '_tb_body', et_footer_layout: '_tb_footer' } as Record<string, string>)[get_theme_builder_layout_type(wp)] ?? '';
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::add_classname 4.27.6
export function add_classname(el: Element, to_add: string | (string | false)[] | false, position?: number) {
	if (!to_add || (Array.isArray(to_add) && !to_add.length)) return; // empty()
	const classname = (Array.isArray(to_add) ? to_add : [to_add]) as string[];
	if (position !== undefined) el.classname.splice(position, 0, ...classname);
	else el.classname.push(...classname);
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::remove_classname 4.27.6
export function remove_classname(el: Element, to_remove: string | string[]) {
	const remove = (Array.isArray(to_remove) ? to_remove : [to_remove]).filter(c => !!c);
	el.classname = el.classname.filter(c => !!c && !remove.includes(c)); // array_filter(), array_diff()
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::module_classname 4.27.6
// (no et_builder_{$module_name}_classes filters)
export const module_classname = (el: Element) => [...new Set(el.classname.map(String))].map(esc_attr).join(' ');

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::module_id 4.27.6
export function module_id(el: Element, include_attribute = true): string {
	const id = esc_attr(el.props.module_id ?? '');
	return id !== '' ? (include_attribute ? ` id="${id}"` : id) : '';
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_module_data_attributes 4.27.6
// (no {$slug}_data_attributes filters on the front end)
export const get_module_data_attributes = (_el: Element) => '';

// What get_video_background() reads: a mode's video settings ({$base_name}_video_mp4{$suffix}, …) and which mode they are.
export type VideoBackgroundArgs = Record<string, unknown> & { computed_variables?: { base_name?: string; device?: string } };

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_video_background 4.27.6
// (the conditional tags and current page, for the Visual Builder's computed field, are not used)
export async function get_video_background(wp: WP, args: VideoBackgroundArgs = {}): Promise<string | false> {
	const base_name = args.computed_variables?.base_name ?? 'background';
	const device = args.computed_variables?.device ?? 'desktop';
	const suffix = device !== '' && device !== 'desktop' ? `_${device}` : '';
	// wp_parse_args() with the defaults: each setting, '' when unset.
	const arg = (name: string) => { const v = args[`${base_name}_${name}${suffix}`]; return v === undefined || v === null ? '' : String(v); };
	const mp4 = arg('video_mp4'), webm = arg('video_webm'), width = arg('video_width'), height = arg('video_height');
	if (mp4 === '' && webm === '') return false;
	return do_shortcode(wp, `
			<video loop="loop" autoplay playsinline muted ${width !== '' ? ` width="${esc_attr(String(php_intval(width)))}"` : ''}${height !== '' ? ` height="${esc_attr(String(php_intval(height)))}"` : ''}>
				${mp4 !== '' ? `<source type="video/mp4" src="${esc_url(mp4)}" />` : ''}
				${webm !== '' ? `<source type="video/webm" src="${esc_url(webm)}" />` : ''}
			</video>`);
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_column_video_background 4.27.6
// A specialty section's or a row's column video, the Visual Builder's computed field: its settings carry the column's number
// (background_video_mp4_1, …), taken off for get_video_background().
export async function get_column_video_background(wp: WP, args: Record<string, unknown> = {}): Promise<string | false> {
	if (!Object.keys(args).length) return false;
	const formatted_args: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(args)) formatted_args[key.slice(0, key.length - 2)] = value;
	return get_video_background(wp, formatted_args);
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::video_background 4.27.6
// The background video's element per mode (desktop, hover, tablet, phone), each only where it differs from the wider mode's;
// with `args` (a module item's or a specialty column's own video settings), the desktop video of those.
export async function video_background(wp: WP, el: Element, args: Record<string, string> = {}, base_name = 'background'): Promise<string> {
	const attr_prefix = `${base_name}_`;
	const custom_prefix = base_name === 'background' ? '' : `${base_name}_`;
	const props = el.props;
	// Default background class for each devices.
	let background_video_class = '';
	let background_video_class_tablet = 'et_pb_section_video_bg_tablet';
	const background_video_class_phone = 'et_pb_section_video_bg_phone';
	const background_video_class_hover = 'et_pb_section_video_bg_hover';
	// Hover and Responsive Status.
	const is_background_hover = hover_options.is_enabled(base_name, props);
	const is_background_mobile = is_responsive_enabled(props, base_name);
	let background_video: string | false, background_video_tablet: string | false = '', background_video_phone: string | false = '', background_video_hover: string | false = '';
	if (Object.keys(args).length) {
		background_video = await get_video_background(wp, args);
		// (the video's pause settings read from `args` here are read again from the props below)
	} else {
		const background_videos: VideoValues = {};
		const any = (name: string, force_return = false) => get_any_value(props, name, '', force_return);
		const status_value = (status: VideoStatus | '', key: keyof VideoStatus) => (status === '' ? '' : status[key]);
		// Desktop.
		background_videos.desktop = await get_video_background(wp, {
			[`${attr_prefix}video_mp4`]: any(`${attr_prefix}video_mp4`), [`${attr_prefix}video_webm`]: any(`${attr_prefix}video_webm`),
			[`${attr_prefix}video_width`]: any(`${attr_prefix}video_width`, true), [`${attr_prefix}video_height`]: any(`${attr_prefix}video_height`, true),
			computed_variables: { base_name },
		});
		// Get video and display status.
		const background_video_status = get_inheritance_background_video_value(props, background_videos, 'desktop', base_name);
		background_video = status_value(background_video_status, 'video');
		// Hover.
		let background_display_hover = '';
		if (is_background_hover) {
			background_videos.hover = await get_video_background(wp, {
				[`${attr_prefix}video_mp4__hover`]: any(`${attr_prefix}video_mp4__hover`), [`${attr_prefix}video_webm__hover`]: any(`${attr_prefix}video_webm__hover`),
				[`${attr_prefix}video_width__hover`]: any(`${attr_prefix}video_width__hover`, true), [`${attr_prefix}video_height__hover`]: any(`${attr_prefix}video_height__hover`, true),
				computed_variables: { base_name, device: '_hover' },
			});
			const background_video_status_hover = get_inheritance_background_video_value(props, background_videos, 'hover', base_name);
			background_video_hover = status_value(background_video_status_hover, 'video');
			background_display_hover = status_value(background_video_status_hover, 'display');
		}
		// Tablet and Phone.
		let background_display_tablet = '', background_display_phone = '';
		if (is_background_mobile) {
			for (const device of ['tablet', 'phone'] as const) {
				background_videos[device] = await get_video_background(wp, {
					[`${attr_prefix}video_mp4_${device}`]: any(`${attr_prefix}video_mp4_${device}`), [`${attr_prefix}video_webm_${device}`]: any(`${attr_prefix}video_webm_${device}`),
					[`${attr_prefix}video_width_${device}`]: any(`${attr_prefix}video_width_${device}`, true), [`${attr_prefix}video_height_${device}`]: any(`${attr_prefix}video_height_${device}`, true),
					computed_variables: { base_name, device },
				});
			}
			const background_video_status_tablet = get_inheritance_background_video_value(props, background_videos, 'tablet', base_name);
			background_video_tablet = status_value(background_video_status_tablet, 'video');
			background_display_tablet = status_value(background_video_status_tablet, 'display');
			const background_video_status_phone = get_inheritance_background_video_value(props, background_videos, 'phone', base_name);
			background_video_phone = status_value(background_video_status_phone, 'video');
			background_display_phone = status_value(background_video_status_phone, 'display');
		}
		// Set background video and class. Inherit is used to avoid rendering the same video.
		if (background_display_phone !== '') {
			if (background_display_phone === 'hide') {
				background_video_class = 'et_pb_section_video_bg_desktop_tablet';
				background_video_class_tablet = 'et_pb_section_video_bg_tablet_only';
			} else if (background_display_phone === 'inherit') {
				background_video_phone = '';
			}
		}
		if (background_display_tablet !== '') {
			if (background_display_tablet === 'hide') background_video_class = 'et_pb_section_video_bg_desktop_only';
			else if (background_display_tablet === 'inherit') background_video_tablet = '';
		}
		if (background_display_hover !== '' && background_display_hover === 'inherit') {
			background_video_class += ' et_pb_section_video_bg_hover_inherit';
			background_video_hover = '';
		}
	}
	const truthy = (v: string | false) => !!v && v !== '0';
	// A mode's element, its pause settings from the props.
	const element = (video: string | false, classname: string, view: string, indent: string) => {
		const pause_outside_viewport = props[`${attr_prefix}video_pause_outside_viewport${view}`] ?? '';
		const allow_player_pause = props[`${custom_prefix}allow_player_pause${view}`] ?? 'off';
		return `<span class="et_pb_section_video_bg ${classname} ${allow_player_pause === 'on' ? ' et_pb_allow_player_pause' : ''}${pause_outside_viewport === 'off' ? ' et_pb_video_play_outside_viewport' : ''}">
${indent}\t${video}
${indent}</span>`;
	};
	let video_background = '';
	// Desktop.
	if (truthy(background_video)) video_background += element(background_video, background_video_class, '', '\t\t\t\t');
	// Hover.
	if (is_background_hover) {
		if (truthy(background_video_hover)) video_background += element(background_video_hover, background_video_class_hover, '__hover', '\t\t\t\t\t');
		add_classname(el, 'et_pb_section_video_on_hover');
	}
	// Tablet.
	if (truthy(background_video_tablet) && is_background_mobile) video_background += element(background_video_tablet, background_video_class_tablet, '_tablet', '\t\t\t\t');
	// Phone.
	if (truthy(background_video_phone) && is_background_mobile) video_background += element(background_video_phone, background_video_class_phone, '_phone', '\t\t\t\t');
	// Added classname for module wrapper.
	if (video_background !== '') {
		wp_enqueue_style(wp, 'wp-mediaelement');
		wp_enqueue_script(wp, 'wp-mediaelement');
		add_classname(el, ['et_pb_section_video', 'et_pb_preload']);
	}
	return video_background;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_parallax_image_background 4.27.6
// The parallax image's element per mode (hover, sticky, phone, tablet, desktop) whose background image has parallax on, each
// telling the modes processed before it, with the gradient over it when the gradient overlays the image. (`main_css_element`:
// the module's, which the wrapper's border radius styles; a section passes its order class: ET_Builder_Section's own copy of
// this method, main-structure-elements.ts)
export async function get_parallax_image_background(wp: WP, el: Element, base_name = 'background', props: Record<string, string> = {}, main_css_element?: string): Promise<string> {
	props = Object.keys(props).length ? props : el.props;
	const definition = module_definition(el.slug);
	const fields_unprocessed = definition?.fields ?? {};
	const attr_prefix = `${base_name}_`;
	const custom_prefix = base_name === 'background' ? '' : `${base_name}_`;
	const parallax_processed: string[] = [];
	let parallax_background = '';
	const hover_suffix = '__hover'; // et_pb_hover_options()->get_suffix()
	const sticky_suffix = '__sticky'; // et_pb_sticky_options()->get_suffix()
	const preview_modes = [hover_suffix, sticky_suffix, '_phone', '_tablet', ''];
	// Featured Image as Background.
	let featured_image = '', featured_placement = '', featured_image_src = '';
	if (definition?.featured_image_background) {
		featured_image = props.featured_image ?? '';
		featured_placement = props.featured_placement ?? '';
		featured_image_src = await main_post_featured_image(wp);
	}
	// Parallax Gradient.
	let is_gradient_on = false;
	for (const suffix of preview_modes) {
		const is_hover = hover_suffix === suffix;
		const is_sticky = sticky_suffix === suffix;
		// A. Bail early if hover or responsive settings disabled on mobile/hover.
		if (suffix !== '') {
			// Ensure responsive settings is enabled on mobile.
			if (!is_hover && !is_sticky && !is_responsive_enabled(props, base_name)) continue;
			// Ensure hover settings is enabled.
			if (is_hover && !hover_options.is_enabled(base_name, props)) continue;
			// Ensure sticky setting is enabled.
			if (is_sticky && !sticky_options.is_enabled(base_name, props)) continue;
		}
		// Prepare preview mode.
		let mode = suffix !== '' ? suffix.replaceAll('_', '') : 'desktop';
		mode = is_hover ? 'hover' : mode;
		mode = is_sticky ? 'sticky' : mode;
		// B.1. Get inherited background value.
		const use_gradient_options = get_inheritance_background_value(props, `use_${base_name}_color_gradient`, mode, base_name, fields_unprocessed);
		let background_image = get_inheritance_background_value(props, `${attr_prefix}image`, mode, base_name, fields_unprocessed);
		let parallax = get_any_value(props, `parallax${suffix}`, '', true);
		let parallax_method = get_any_value(props, `parallax_method${suffix}`, '', true);
		let gradient_overlays_image = get_any_value(props, `${base_name}_color_gradient_overlays_image${suffix}`, '', true);
		let background_gradient_blend = get_any_value(props, `${base_name}_blend${suffix}`, 'normal', true);
		// B.2. Set default value for parallax and parallax method on hover when they are empty.
		let gradient_properties: Partial<Gradient>;
		if (is_hover || is_sticky) {
			parallax = hover_options.get_raw_value(`${custom_prefix}parallax`, props, parallax) ?? '';
			parallax_method = hover_options.get_raw_value(`${custom_prefix}parallax_method`, props, parallax_method) ?? '';
			gradient_overlays_image = hover_options.get_raw_value(`${base_name}_color_gradient_overlays_image`, props, gradient_overlays_image) ?? '';
			background_gradient_blend = hover_options.get_raw_value(`${base_name}_blend`, props, background_gradient_blend) ?? '';
			const gradient_properties_desktop = get_gradient_properties(props, base_name, '');
			gradient_properties = get_gradient_mode_properties(mode, props, base_name, gradient_properties_desktop);
		} else {
			gradient_properties = get_gradient_properties(props, base_name, suffix);
		}
		const background_gradient_style = get_gradient_style(wp, gradient_properties);
		if (use_gradient_options === 'on' && gradient_overlays_image === 'on' && parallax === 'on') is_gradient_on = background_gradient_style !== '';
		// B.3. Override background image with featured image if needed.
		if (featured_image === 'on' && featured_placement === 'background' && featured_image_src !== '') background_image = featured_image_src;
		// C.1. Parallax BG Class to inform if other modes exist.
		const parallax_classname: string[] = [];
		const parallax_gradient_classname: string[] = [];
		if ((suffix === '_tablet' || suffix === '') && parallax_processed.includes('_phone')) {
			parallax_classname.push('et_parallax_bg_phone_exist');
			parallax_gradient_classname.push('et_parallax_gradient_phone_exist');
		}
		if (suffix === '' && parallax_processed.includes('_tablet')) {
			parallax_classname.push('et_parallax_bg_tablet_exist');
			parallax_gradient_classname.push('et_parallax_gradient_tablet_exist');
		}
		if (parallax_processed.includes(hover_suffix)) {
			parallax_classname.push('et_parallax_bg_hover_exist');
			parallax_gradient_classname.push('et_parallax_gradient_hover_exist');
		}
		if (parallax_processed.includes(sticky_suffix)) {
			parallax_classname.push('et_parallax_bg_sticky_exist');
			parallax_gradient_classname.push('et_parallax_gradient_sticky_exist');
		}
		// C.2. Set up parallax class and wrapper.
		if (background_image !== '' && parallax === 'on') {
			parallax_classname.push('et_parallax_bg');
			parallax_gradient_classname.push('et_parallax_gradient');
			if (parallax_method === 'off') {
				parallax_classname.push('et_pb_parallax_css');
				parallax_gradient_classname.push('et_pb_parallax_css');
				if (props.inner_shadow !== undefined && props.inner_shadow !== 'off') parallax_classname.push('et_pb_inner_shadow');
			}
			// Parallax BG Class with suffix.
			if (suffix !== '') {
				parallax_classname.push(`et_parallax_bg${suffix}`);
				parallax_gradient_classname.push(`et_parallax_gradient${suffix}`);
			}
			const background_gradient_image = `background-image: ${esc_html(background_gradient_style)};`;
			const background_gradient_blend_style = background_gradient_blend !== 'normal' ? `mix-blend-mode: ${esc_html(background_gradient_blend)};` : '';
			const parallax_gradient = `<span
						class="${esc_attr(parallax_gradient_classname.join(' '))}"
						style="${background_gradient_image}${background_gradient_blend_style}"
					></span>`;
			parallax_background += `<span class="et_parallax_bg_wrap"><span
						class="${esc_attr(parallax_classname.join(' '))}"
						style="background-image: url(${esc_url(background_image)});"
					></span>${is_gradient_on ? parallax_gradient : ''}</span>`;
			// set `.et_parallax_bg_wrap` border-radius.
			et_set_parallax_bg_wrap_border_radius(wp, props, el.slug, main_css_element ?? definition?.main_css_element ?? '%%order_class%%');
		}
		// C.3. Hover parallax class.
		if (background_image !== '' && is_hover) add_classname(el, 'et_pb_section_parallax_hover');
		// C.4. Sticky parallax class.
		if (background_image !== '' && is_sticky) add_classname(el, 'et_pb_section_parallax_sticky');
		parallax_processed.push(suffix);
	}
	// Added classname for module wrapper.
	if (parallax_background !== '') add_classname(el, 'et_pb_section_parallax');
	return parallax_background;
}
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::background_pattern 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::background_mask 4.27.6
// The pattern's or mask's element, when a mode (desktop, hover, sticky, tablet, phone) has a style for it.
function background_layer(el: Element, kind: 'pattern' | 'mask', props: Record<string, string> = el.props, base_name = 'background'): string {
	const fields = module_definition(el.slug)?.fields ?? {};
	const is_active = ['desktop', 'hover', 'sticky', 'tablet', 'phone'].some(mode => !php_empty_value(get_inheritance_background_value(props, `${base_name}_${kind}_style`, mode, 'background', fields)));
	return is_active ? `<span class="et_pb_background_${kind}"></span>` : '';
}
export const background_pattern = (el: Element, props?: Record<string, string>, base_name?: string) => background_layer(el, 'pattern', props, base_name);
export const background_mask = (el: Element, props?: Record<string, string>, base_name?: string) => background_layer(el, 'mask', props, base_name);

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_text_orientation_classname 4.27.6
// The text orientation classes, with the tablet and phone ones (et_pb_text_align_center-tablet).
export function get_text_orientation_classname(el: Element, print_default = false): string {
	let text_orientation = get_text_orientation(el);
	let text_orientation_tablet = get_text_orientation(el, 'tablet');
	let text_orientation_phone = get_text_orientation(el, 'phone');
	// Should be `justified` instead of justify in classname.
	text_orientation = text_orientation === 'justify' ? 'justified' : text_orientation;
	text_orientation_tablet = text_orientation_tablet === 'justify' ? 'justified' : text_orientation_tablet;
	text_orientation_phone = text_orientation_phone === 'justify' ? 'justified' : text_orientation_phone;
	const default_classname = print_default ? ' et_pb_text_align_left' : '';
	let text_orientation_classname = '';
	if (text_orientation !== '') text_orientation_classname += ` et_pb_text_align_${text_orientation}`;
	if (text_orientation_tablet !== '') text_orientation_classname += ` et_pb_text_align_${text_orientation_tablet}-tablet`;
	if (text_orientation_phone !== '') text_orientation_classname += ` et_pb_text_align_${text_orientation_phone}-phone`;
	return text_orientation_classname !== '' ? text_orientation_classname : default_classname;
}

// et_pb_sticky_options()->is_inside_sticky_module(): global $is_inside_sticky_module as it is now: set by the last module whose _render began, so a parent module's processing
// (after its children rendered) reads its last child's.
export const is_inside_sticky_module = (wp: WP) => !!(builder_state(wp).globals as { is_inside_sticky_module?: boolean }).is_inside_sticky_module;

// The attributes every element may carry with their default (no-op) values; each element adds its own.
const COMMON_DEFAULTS: Record<string, string[] | null> = {
	_builder_version: null,     // an older one: the settings are migrated first
	_module_preset: null,       // a global preset's id (its settings are merged first), or "default"
	global_colors_info: null, // which settings hold global colors (process_global_colors replaces them in any color setting)
	_dynamic_attributes: null, // which settings hold dynamic content (resolved in _render: feature/dynamic-content.ts)
	admin_label: null,          // the element's name in the builder (printed nowhere on the page)
	hover_enabled: ['0', '1'],
	sticky_enabled: ['0'],
};

// The settings whose processing is ported, beyond each module's own `allowed` list: a predicate per processor (a field of
// that kind, by its name and definition), any value and any variant (tablet, phone, hover, sticky) rendered.
type PortedSetting = (name: string, field: ModuleField, slug: string) => boolean;
const ported_settings: PortedSetting[] = [];
export const port_setting = (predicate: PortedSetting) => { ported_settings.push(predicate); };

// Each module's settings its multi view output shows per device and on hover (the {{…}} values, visibility, classes and has_value()
// checks of its render, which have per-device or hover views): their tablet, phone and hover values render.
type MultiViewFields = string[] | { responsive: string[]; hover: string[] };
const MULTI_VIEW_FIELDS: Record<string, MultiViewFields> = {
	et_pb_accordion_item: ['content', 'title'],
	et_pb_audio: ['album_name', 'artist_name', 'image_url', 'title'],
	et_pb_blog: ['show_author', 'show_categories', 'show_comments', 'show_content', 'show_date', 'show_excerpt', 'show_more', 'show_pagination', 'show_thumbnail'],
	et_pb_blurb: ['content', 'font_icon', 'image', 'title'],
	et_pb_button: ['button_text'],
	et_pb_circle_counter: ['number', 'percent_sign', 'title'],
	et_pb_code: ['raw_content'],
	et_pb_comments: ['show_avatar', 'show_count', 'show_meta', 'show_reply'],
	et_pb_contact_field: ['field_title'],
	et_pb_contact_form: ['submit_button_text', 'title'],
	et_pb_countdown_timer: ['title'],
	et_pb_counter: ['content', 'percent'],
	et_pb_cta: ['button_text', 'content', 'title'],
	et_pb_divider: ['show_divider'],
	et_pb_filterable_portfolio: ['show_categories', 'show_pagination', 'show_title'],
	et_pb_fullwidth_code: ['raw_content'],
	et_pb_fullwidth_header: ['button_one_text', 'button_two_text', 'content', 'header_image_url', 'logo_image_url', 'subhead', 'title'],
	et_pb_fullwidth_image: ['src'],
	et_pb_fullwidth_portfolio: ['show_date', 'show_title', 'title'],
	et_pb_fullwidth_post_slider: ['content_source', 'more_text', 'show_arrows', 'show_image', 'show_meta', 'show_more_button', 'show_pagination'],
	et_pb_fullwidth_post_title: { responsive: ['featured_image', 'meta', 'title'], hover: ['featured_image', 'meta', 'text_color', 'title'] },
	et_pb_fullwidth_slider: ['show_arrows', 'show_pagination'],
	et_pb_gallery: ['show_pagination', 'show_title_and_caption'],
	et_pb_heading: ['title'],
	et_pb_image: ['src'],
	et_pb_login: ['content', 'title'],
	et_pb_map_pin: ['content', 'title'],
	et_pb_number_counter: ['number', 'percent_sign', 'title'],
	et_pb_portfolio: ['show_categories', 'show_pagination', 'show_title'],
	et_pb_post_nav: ['next_text', 'prev_text', 'show_next', 'show_prev'],
	et_pb_post_slider: ['content_source', 'more_text', 'show_arrows', 'show_image', 'show_meta', 'show_more_button', 'show_pagination'],
	et_pb_post_title: { responsive: ['featured_image', 'meta', 'title'], hover: ['featured_image', 'meta', 'text_color', 'title'] },
	et_pb_pricing_table: ['button_text', 'content', 'currency', 'per', 'subtitle', 'sum', 'title'],
	et_pb_pricing_tables: ['show_bullet'],
	et_pb_search: ['placeholder', 'show_button'],
	et_pb_signup: ['button_text', 'description', 'footer_content', 'title'],
	et_pb_slide: ['button_text', 'content', 'heading', 'image', 'video_url'],
	et_pb_slider: ['show_arrows', 'show_pagination'],
	et_pb_social_media_follow: ['follow_button'],
	et_pb_tab: ['content', 'title'],
	et_pb_team_member: ['content', 'image_url', 'name', 'position'],
	et_pb_testimonial: ['author', 'company_name', 'content', 'job_title', 'portrait_url', 'quote_icon'],
	et_pb_text: ['content'],
	et_pb_toggle: ['content', 'title'],
	et_pb_video: ['image_src', 'src', 'src_webm'],
	et_pb_video_slider: ['show_arrows', 'show_image_overlay', 'show_thumbnails'],
	et_pb_video_slider_item: ['image_src', 'src', 'src_webm'],
};
const multi_view_fields = (slug: string, kind: 'responsive' | 'hover'): string[] => { const f = MULTI_VIEW_FIELDS[slug]; return !f ? [] : Array.isArray(f) ? f : f[kind]; };

// Whether a module has the sticky options (a sticky_position setting; module items have none).
const has_sticky_options = (slug: string) => { const d = module_definition(slug); return !d || !!d.fields.sticky_position || 'sticky_position' in d.default_props; };

// What BINA renders: an attribute the module lists in `allowed` (or a common one), a setting of the module (its fields, from
// module-fields.json) left at its default (or a variant left empty / off), or a setting whose processing is ported. Anything
// else is a feature not ported yet, named.
async function check_default_settings(wp: WP, slug: string, attrs: ShortcodeAtts, allowed: Record<string, string[] | null>, options: Pick<ModuleOptions, 'responsive' | 'hover' | 'sticky'> = {}) {
	const definition = module_definition(slug);
	const enabled_dynamic_attributes = _get_enabled_dynamic_attributes(attrs);
	for (const [name, value] of attrs) {
		// A dynamic content value ("@ET-DC@…@", in the Visual Builder: the public site checks the resolved value).
		if (_is_dynamic_value(name, value, enabled_dynamic_attributes)) continue;
		// A sticky position on a module without sticky options (its advanced fields' sticky off: a module item): shortcode_atts() leaves
		// it out of the props, as _render does here.
		if (name === 'sticky_position' && !has_sticky_options(slug)) continue;
		// A positional attribute (shortcode_parse_atts' numbered values: what is left of a broken attribute, as when a "]" in a value
		// ends the shortcode early): shortcode_atts() keeps only the module's own names.
		if (/^\d+$/.test(name)) continue;
		const variant = /^(.+?)(_tablet|_phone|_last_edited|__hover_enabled|__hover|__sticky_enabled|__sticky)$/.exec(name);
		const mode = !variant ? '' : variant[2].startsWith('__hover') ? 'hover' : variant[2].startsWith('__sticky') ? 'sticky' : 'responsive';
		if (variant && options[mode as 'responsive' | 'hover' | 'sticky']?.includes(variant[1])) continue;
		if (variant && mode !== 'sticky' && multi_view_fields(slug, mode as 'responsive' | 'hover').includes(variant[1])) continue;
		const values = name in allowed ? allowed[name] : name in COMMON_DEFAULTS ? COMMON_DEFAULTS[name] : undefined;
		if (values === null || (values !== undefined && values.includes(value))) continue;
		const { base, variant: suffix } = field_base_name(name);
		// (the background's own hover / responsive / sticky toggles, background__hover_enabled and the like, have no field of their own)
		const field = definition?.fields[base] ?? (definition && base in definition.default_props ? { type: 'prop', default: definition.default_props[base] } : undefined)
			?? (definition && base === 'background' && suffix !== '' ? { type: 'background' } as ModuleField : undefined);
		if (field && !(base in allowed)) {
			if (suffix === '' && [field.default, field.default_on_front].some(d => typeof d === 'string' && d === value)) continue;
			if (suffix === '' && value === '' && [field.default, field.default_on_front].every(d => d === undefined || d === null || d === '')) continue;
			if (suffix !== '' && (value === '' || (/_enabled$|_last_edited$/.test(suffix) && value.startsWith('off')))) continue;
			if (ported_settings.some(p => p(base, field, slug))) continue;
		}
		if (wp.not_ported) { wp.not_ported.push(`[${slug}] ${name}="${value}"`); continue; }
		throw new Error(`BINA's [${slug}] attribute ${name}="${value}" is not ported yet.`);
	}
}

// What the settings check reads for an element whose settings were migrated: its attributes with the values the migrations
// changed, less the old attributes a migration moved into another setting (when they are no longer settings of the module:
// nothing reads them after the migration). A default a migration cleared ('' where the element had no attribute: the
// BackgroundGradientStops migration clears every gradient's type and stops) is left out too: it is read only with its
// option, whose own attribute is checked. A setting a migration adds that is not one of the module's (the HoverOptions migration
// gives every button module the Fullwidth Header's button_one_* / button_two_* hover toggles: its get_modules( 'buttons' ) falls
// through to every module) is left out: nothing reads it.
function migrated_attrs_to_check(slug: string, attrs: ShortcodeAtts, before: Record<string, string>, after: Record<string, string>, consumed: Set<string>): ShortcodeAtts {
	const fields = module_definition(slug)?.fields ?? {};
	const checked: ShortcodeAtts = new Map(attrs);
	for (const name of consumed) if (!fields[field_base_name(name).base]) checked.delete(name);
	for (const [name, value] of Object.entries(after)) {
		if (before[name] === value) continue;
		if (value === '' && !attrs.has(name)) continue;
		if (!attrs.has(name) && !fields[field_base_name(name).base]) continue;
		checked.set(name, value);
	}
	return checked;
}

// The modules' own code for content saved before a version (after its migrations: their _builder_version), which BINA's
// modules leave out: the old drop and inner shadows printed as a <style> (Blog::drop_shadow_back_compatibility,
// Slider / PostSlider / FullwidthSlider / FullwidthPostSlider::inner_shadow_back_compatibility,
// PricingTables::keep_box_shadow_compatibility; the Pricing Tables' only with an inset box shadow: any box shadow here).
function check_legacy_version(slug: string, props: Record<string, string>) {
	const version = props._builder_version || '3.0.93'; // array_get( $atts, '_builder_version', '3.0.93' )
	const before = (v: string) => migration_version_compare(version, v) < 0;
	const legacy = (slug === 'et_pb_blog' && before('3.0.94') && props.fullwidth !== 'on' && props.use_dropshadow === 'on')
		|| (['et_pb_slider', 'et_pb_post_slider', 'et_pb_fullwidth_slider', 'et_pb_fullwidth_post_slider'].includes(slug) && before('3.0.99'))
		|| (slug === 'et_pb_pricing_tables' && before('3.0.97') && !['', 'none'].includes(props.box_shadow_style ?? ''));
	if (legacy) throw new Error(`BINA's [${slug}] shadows of content saved by builder version "${version}" (its back compatibility styles) are not ported yet.`);
}

// ---- Global presets ----

type PresetTree = Record<string, { default?: string; presets?: Record<string, { settings?: Record<string, string> }> }>;
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::_normalize_global_presets 4.27.6
// (global colors in a preset replaced in get_module_presets_settings)
// ET_Builder_Global_Presets_Settings::$_settings: the et_divi_builder_global_presets_ng option (a product setting), as
// Divi stores it (objects: json_decode()'s stdClass). A module's entry or a preset that is a PHP array has no ->presets /
// ->settings to read (isset() on an array's property), so it is not a preset; settings keep their scalar values.
const presets_of = async (wp: WP): Promise<PresetTree> => {
	const v = await get_option(wp, 'et_divi_builder_global_presets_ng', {});
	const tree: PresetTree = {};
	if (!v || typeof v !== 'object') return tree;
	const is_object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !!php_class(x as PhpValue);
	for (const [module, structure] of Object.entries(v as Record<string, unknown>)) {
		if (!is_object(structure) || structure.presets === undefined || structure.presets === null) continue;
		const presets: NonNullable<PresetTree[string]['presets']> = {};
		const list = structure.presets && typeof structure.presets === 'object' ? Object.entries(structure.presets as Record<string, unknown>) : [];
		for (const [preset_id, preset] of list) {
			presets[preset_id] = {};
			if (!is_object(preset) || preset.settings === undefined || preset.settings === null) continue;
			const raw = preset.settings && typeof preset.settings === 'object' ? Object.entries(preset.settings as Record<string, unknown>) : [];
			const settings = raw.filter(([, x]) => !(x && typeof x === 'object'));
			if (settings.some(([k]) => k === '')) continue; // (an empty key: the preset is left without settings)
			presets[preset_id].settings = Object.fromEntries(settings.map(([k, x]) => [k, x as string]));
			// ET_Builder_Global_Presets_Settings::apply_attribute_migrations() (on et_builder_ready, every request): a preset saved
			// by an older builder migrated as module attributes.
			presets[preset_id].settings = await migrate_settings_as_module_attributes(wp, preset, presets[preset_id].settings!, module);
		}
		tree[module] = { presets, ...(typeof structure.default === 'string' ? { default: structure.default } : {}) };
	}
	return tree;
};

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_global_presets 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::get_global_presets 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::get_temp_presets 4.27.6
// The presets as the Visual Builder reads them (ETBuilderBackendDynamic.globalPresets): _normalize_global_presets()'s objects (each
// preset's name, dates, version, whether it is a temporary one, its settings with the colors of global colors back as their ids),
// then migrated (apply_attribute_migrations(): a migrated preset gets the migration's version). A preset without settings throws
// (PHP writes to a property named after the preset object there).
export async function get_global_presets(wp: WP): Promise<Record<string, unknown>> {
	const v = await get_option(wp, 'et_divi_builder_global_presets_ng', {});
	const temp = await et_get_option(wp, 'builder_global_presets_temp', [], true);
	const result: Record<string, unknown> = {};
	if (!v || typeof v !== 'object') return result;
	const is_object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !!php_class(x as PhpValue);
	const prop = (o: unknown, k: string): unknown => (is_object(o) ? o[k] : undefined); // ($object->property: an array has none)
	for (const [module, structure] of Object.entries(v as Record<string, unknown>)) {
		if (prop(structure, 'presets') === undefined || prop(structure, 'presets') === null) continue;
		const presets: Record<string, Record<string, unknown>> = {};
		const list = Object.entries((prop(structure, 'presets') ?? {}) as Record<string, unknown>);
		for (const [preset_id, preset] of list) {
			const temp_module = temp && typeof temp === 'object' ? (temp as Record<string, PhpValue>)[module] : undefined;
			const temp_presets = temp_module && typeof temp_module === 'object' ? (temp_module as Record<string, PhpValue>).presets : undefined;
			const out: Record<string, unknown> = {
				name: prop(preset, 'name') ?? null, created: prop(preset, 'created') ?? null, updated: prop(preset, 'updated') ?? null, version: prop(preset, 'version') ?? null,
				is_temp: !!temp_presets && typeof temp_presets === 'object' && preset_id in (temp_presets as Record<string, unknown>) && (temp_presets as Record<string, unknown>)[preset_id] !== null,
			};
			presets[preset_id] = out;
			const raw = prop(preset, 'settings');
			if (raw === undefined || raw === null) throw new Error(`BINA's global preset ${module}/${preset_id} without settings is not ported yet.`);
			const settings_filtered = Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter(([, x]) => !(x && typeof x === 'object')));
			// Since we still support PHP 5.2 we can't use `array_filter` with array keys, so use this to skip any empty key that's found.
			if ('' in settings_filtered) continue;
			const settings: Record<string, unknown> = { ...settings_filtered };
			out.settings = settings;
			// Look for settings in this module that use global colors.
			if (settings_filtered.global_colors_info === undefined || settings_filtered.global_colors_info === null) continue;
			let module_global_colors_info: unknown = null;
			try { module_global_colors_info = JSON.parse(String(settings_filtered.global_colors_info)); } catch { /* null */ }
			// Gather system-wide Global Colors info (including CSS color values and 'active' status).
			const all_global_colors_info = await et_builder_get_all_global_colors(wp, true) || {};
			const fixed_global_colors_info: Record<string, string[]> = {};
			const info = module_global_colors_info && typeof module_global_colors_info === 'object' ? module_global_colors_info as Record<string, unknown> : {};
			for (const [gcid, raw_uses] of Object.entries(info)) {
				if (php_empty_value(raw_uses)) continue;
				// Fix possible issue with duplicated gc in global_colors_info field.
				const uses = [...new Set(Object.values(raw_uses as Record<string, string>))];
				fixed_global_colors_info[gcid] = uses;
				// Get the CSS color value assiciated with this GCID.
				const details = all_global_colors_info[gcid];
				if (php_empty_value(details?.color) || details?.active !== 'yes') continue;
				const gcid_color_value = details.color!;
				// For matching settings, replace CSS color values with their GCIDs.
				for (const name of uses) {
					if (settings_filtered[name] === undefined || settings_filtered[name] === null) continue;
					const settings_match = String(settings_filtered[name]);
					settings[name] = !settings_match.includes('|') ? gcid : settings_match.replaceAll(gcid_color_value, gcid);
				}
			}
			// Insert fixed global_colors_info into preset settings.
			if (Object.keys(fixed_global_colors_info).length) settings.global_colors_info = wp_json_encode(fixed_global_colors_info);
		}
		result[module] = { presets, default: prop(structure, 'default') ?? null };
	}
	// apply_attribute_migrations() (on et_builder_ready): a preset saved by an older builder migrated as module attributes.
	for (const [module, structure] of Object.entries(result)) {
		for (const preset of Object.values((structure as { presets: Record<string, Record<string, unknown>> }).presets)) {
			if (!preset.settings) continue;
			const version = preset.version === null || preset.version === undefined ? '' : String(preset.version);
			const settings = { ...(preset.settings as Record<string, string>), _builder_version: version };
			const migrated = await maybe_override_shortcode_attributes(wp, settings, settings, module, '0.0.0.0', '', true);
			if (version !== migrated._builder_version) {
				preset.version = migrated._builder_version;
				delete migrated._builder_version;
				preset.settings = Object.fromEntries(Object.entries(migrated).filter(e => e[1] !== undefined));
			}
		}
	}
	return result;
}

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::migrate_settings_as_module_attributes 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::apply_attribute_migrations 4.27.6
// Configuring and running migration of global presets via "et_pb_module_shortcode_attributes": the preset's settings, as
// migrated (the option itself is not updated: PHP changes the presets it holds for the request).
async function migrate_settings_as_module_attributes(wp: WP, preset: Record<string, unknown>, settings: Record<string, string>, module_slug: string): Promise<Record<string, string>> {
	// Mimic preset settings as module attributes to re-use standard migration mechanism.
	const version = preset.version === undefined || preset.version === null ? null : String(preset.version);
	const attrs = { ...settings, _builder_version: version ?? '' };
	// (the global presets flag: ET_Builder_Module_Settings_Migration::_maybe_global_presets_migration)
	const migrated_settings = await maybe_override_shortcode_attributes(wp, attrs, attrs, module_slug, '0.0.0.0', '', true);
	if (version === migrated_settings._builder_version) return settings;
	delete migrated_settings._builder_version;
	return Object.fromEntries(Object.entries(migrated_settings).filter((e): e is [string, string] => e[1] !== undefined));
}

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::maybe_convert_module_type 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::_convert_section_type 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::_convert_column_type 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::_convert_slide_type 4.27.6
// (no fullwidth sliders yet: a slide is et_pb_slide; a column's specialty section from $et_pb_parent_section_type, here
// the section being rendered)
export function maybe_convert_module_type(wp: WP, type: string, attrs: ShortcodeAtts): string {
	if (type === 'et_pb_section') return attrs.get('fullwidth') === 'on' ? 'et_pb_section_fullwidth' : attrs.get('specialty') === 'on' ? 'et_pb_section_specialty' : 'et_pb_section';
	if (type === 'et_pb_column_inner') return 'et_pb_column';
	if (type === 'et_pb_column') {
		const specialty = (builder_state(wp).globals.specialty as { rendering_specialty_section?: boolean } | undefined)?.rendering_specialty_section;
		return specialty || (attrs.get('specialty_columns') ?? '') !== '' ? 'et_pb_column_specialty' : 'et_pb_column';
	}
	return type;
}

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::get_module_presets_settings 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::get_module_preset_id 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::get_module_default_preset_id 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::maybe_set_global_colors 4.27.6
export async function get_module_presets_settings(wp: WP, module_slug: string, attrs: ShortcodeAtts): Promise<Record<string, string>> {
	const tree = (await presets_of(wp))[module_slug];
	const asked = attrs.get('_module_preset');
	const preset_id = asked && tree?.presets?.[asked] ? asked : (tree?.default ?? '_initial');
	const settings = { ...(tree?.presets?.[preset_id]?.settings ?? {}) };
	// maybe_set_global_colors(): the preset's global color ids replaced by their colors, in the settings its info names.
	const gc = settings.global_colors_info;
	if (gc !== undefined && gc !== null && gc !== '' && gc !== '0') {
		let gc_info: unknown = null;
		try { gc_info = JSON.parse(String(gc)); } catch { /* json_decode(): null */ }
		await load_global_colors(wp);
		const all = global_colors(wp) || {};
		if (gc_info && typeof gc_info === 'object') {
			for (const [color_id, option_names] of Object.entries(gc_info as Record<string, unknown>)) {
				for (const option_name of Array.isArray(option_names) ? option_names as string[] : Object.values(option_names ?? {}) as string[]) {
					const color = all[color_id]?.color;
					if (!color || color === '0' || !(option_name in settings)) continue;
					settings[option_name] = String(settings[option_name] ?? '').replaceAll(color_id, color);
				}
			}
		}
	}
	return Object.fromEntries(Object.entries(settings).map(([k, v]) => [k, String(v ?? '')]));
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_maybe_add_global_presets_settings 4.27.6
// (the public site: the preset's settings under the element's own attributes, array_merge's order)
async function maybe_add_global_presets_settings(wp: WP, render_slug: string, attrs: ShortcodeAtts): Promise<ShortcodeAtts> {
	// (the builders' own: the Visual Builder's page, and the backend builder's, which is on in admin-ajax.php once activated)
	const { et_fb_is_enabled } = await import('./frontend-builder/init');
	const { et_builder_bfb_enabled } = await import('./core');
	if ((await et_fb_is_enabled(wp) || await et_builder_bfb_enabled(wp)) && !is_theme_builder_layout(wp)) return attrs;
	const type = maybe_convert_module_type(wp, render_slug, attrs);
	const preset = await get_module_presets_settings(wp, type, attrs);
	if (type === 'et_pb_social_media_follow_network' && attrs.get('social_network') && attrs.get('background_color') && preset.background_color && attrs.get('background_color') !== preset.background_color) {
		throw new Error("BINA's preset background color of a social network (its default color per network) is not ported yet.");
	}
	const merged: ShortcodeAtts = new Map();
	for (const [k, v] of Object.entries(preset)) merged.set(k, attrs.has(k) ? attrs.get(k)! : v);
	for (const [k, v] of attrs) if (!merged.has(k)) merged.set(k, v);
	return merged;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_maybe_remove_global_default_values_from_props 4.27.6
// A prop equal to its global setting (ET_Global_Settings: "<module>-<field>") is cleared, unless the module's preset sets it;
// text_orientation always prints.
async function maybe_remove_global_default_values_from_props(wp: WP, el: Element) {
	const definition = module_definition(el.slug);
	if (!definition) return;
	const props_map: ShortcodeAtts = new Map(Object.entries(el.props));
	const module_preset_settings = await get_module_presets_settings(wp, maybe_convert_module_type(wp, el.slug, props_map), props_map);
	for (const [field_key, field] of Object.entries(definition.fields)) {
		if (field.composite_of || field_key === 'text_orientation') continue;
		const global_setting_value = await et_global_settings_get_value(wp, get_global_setting_name(definition, field_key));
		if (php_empty_value(global_setting_value)) continue;
		const attr_value = !php_empty_value(el.props[field_key]) ? el.props[field_key] : '';
		if (attr_value && attr_value === global_setting_value && !(field_key in module_preset_settings)) el.props[field_key] = '';
	}
}

// A dumped default as the props hold it (a string: PHP's values print as strings; null is unset).
const prop_string = (v: unknown): string | undefined => (v === null || v === undefined ? undefined : v === true ? '1' : v === false ? '' : String(v));

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::resolve_conditional_defaults 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_default_props 4.27.6
// (get_default_props() from the dump; the multi view inheritance flags are not kept: nothing here reads them)
function resolve_conditional_defaults(this_slug: string, render_slug: string, values: ShortcodeAtts): Record<string, string> {
	const resolved: Record<string, unknown> = { ...(module_definition(this_slug)?.default_props ?? {}) };
	if (render_slug !== this_slug) Object.assign(resolved, module_definition(render_slug)?.default_props ?? {});
	const out: Record<string, string> = {};
	for (const [field_name, field_default] of Object.entries(resolved)) {
		let value = field_default;
		if (Array.isArray(field_default) && field_default.length === 2 && field_default[0]) {
			if (field_default[1] && typeof field_default[1] === 'object') {
				// A conditional default: its depend field's value, or the first default if undefined.
				const conditional = field_default[1] as Record<string, unknown>;
				const default_key = values.get(String(field_default[0])) ?? Object.keys(conditional)[0];
				value = conditional[default_key] ?? null;
			} else if (field_default[0] === 'filter') throw new Error(`BINA's filtered defaults ([${render_slug}] ${field_name}) are not ported yet.`);
		}
		const v = prop_string(value);
		if (v !== undefined) out[field_name] = v;
	}
	// Add hover, sticky and responsive attributes.
	for (const [attr, value] of values) if (/(__hover|__hover_enabled|__sticky|__sticky_enabled|_last_edited|_tablet|_phone)$/.test(attr)) out[attr] = value;
	return out;
}

// How a module renders: the attributes it accepts (null: any value) and its defaults ($this->props), and the parts of
// ET_Builder_Module it overrides.
export type ModuleOptions = {
	allowed: Record<string, string[] | null>;
	defaults: Record<string, string>;
	is_structure_element: boolean;
	slug?: string;              // $this->slug, when it differs from the shortcode's (another module's callback)
	child?: boolean;            // $this->type === 'child'
	use_raw_content?: boolean;  // $this->use_raw_content (the Code module)
	// The settings whose tablet and phone values (_tablet, _phone, _last_edited), hover values (__hover, __hover_enabled) and
	// sticky values (__sticky, __sticky_enabled) the module renders (through generate_styles): their attributes take any value.
	responsive?: string[];
	hover?: string[];
	sticky?: string[];
	maybe_inherit_values?: (wp: WP, el: Element) => void | Promise<void>; // the values a module item inherits from its module (before the migrations)
	before_render?: (wp: WP, el: Element) => void | Promise<void>;
};

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_decode_double_quotes 4.27.6
// (no entity decoding, which is for the backend builder without the visual editor; in the Visual Builder the dynamic content
// values are left as they are)
// Double quotes are saved as "%22" in shortcode attributes (and backslashes, brackets): decoded back. URLs are escaped instead.
function decode_double_quotes(el: Element, fb_enabled_dynamic_attributes: string[] = []) {
	const fields = module_definition(el.slug)?.fields ?? {};
	for (const [key, value] of Object.entries(el.props)) {
		if (typeof value !== 'string') continue;
		// Do not decode dynamic content values when preparing them for VB.
		if (fb_enabled_dynamic_attributes.includes(key)) continue;
		// The icon settings are fine (and their tablet, phone and hover values).
		if (fields[key]?.type === 'select_icon' || fields[field_base_name(key).base]?.type === 'select_icon') continue;
		if (key === 'url' || key === 'button_link' || key === 'button_url') {
			// URLs are weird since they can allow non-ascii characters so we escape those separately.
			let url = value;
			const query = /\?([^#]*)/.exec(url)?.[1]; // wp_parse_url()'s query
			if (query) url = url.replaceAll(query, query.replaceAll('%91', '&#91;').replaceAll('%93', '&#93;'));
			el.props[key] = sanitize_url(url);
		} else {
			el.props[key] = value.replaceAll('%22', '"').replaceAll('%92', '\\').replaceAll('%91', '&#91;').replaceAll('%93', '&#93;').replaceAll('%5c', '\\');
		}
	}
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-module-use-detection.php ET_Builder_Module_Use_Detection::log_slug_used 4.27.6
// (the et_builder_module_attrs_values_used list, unfiltered: $interested_attrs_and_values; every module that renders here is a
// valid slug; the attribute values in the order of the element's attributes, array_intersect()'s)
const MODULE_ATTRS_VALUES_USED = ['gutter_width', 'animation_style', 'sticky_position', 'specialty', 'use_custom_gutter', 'font_icon', 'button_icon', 'hover_icon',
	'scroll_down_icon', 'social_network', 'show_in_lightbox', 'fullwidth', 'scroll_vertical_motion_enable', 'scroll_horizontal_motion_enable', 'scroll_fade_enable',
	'scroll_scaling_enable', 'scroll_rotating_enable', 'scroll_blur_enable', 'show_content'];
function log_slug_used(wp: WP, tag: string, attrs: ShortcodeAtts, log_values = true) {
	const s = builder_state(wp);
	s.modules_used.add(tag);
	if (!log_values) return;
	for (const attr_name of [...attrs.keys()].filter(k => MODULE_ATTRS_VALUES_USED.includes(k))) {
		if (!s.module_attr_values_used.has(attr_name)) s.module_attr_values_used.set(attr_name, new Set());
		s.module_attr_values_used.get(attr_name)!.add(attrs.get(attr_name)!);
	}
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_render 4.27.6
// (front end, default settings: see the top of this file)
export async function _render(wp: WP, render_slug: string, attrs: ShortcodeAtts, content: string, render: Render, options: ModuleOptions): Promise<string> {
	// The Visual Builder's shortcode object (et_fb_process_shortcode): the element as builder data instead of HTML.
	const fb = fb_processing(wp);
	// ET_Builder_Module_Use_Detection::log_slug_used (pre_do_shortcode_tag): the late detection's modules and attribute values
	// (not the attribute values for the shortcode object: it calls the callbacks itself, no pre_do_shortcode_tag)
	log_slug_used(wp, render_slug, attrs, !fb);
	set_order_class(wp, render_slug);
	if (fb) {
		// Dynamic content stays serialized in the Visual Builder (process_dynamic_attrs, _resolve_value( …, true )).
		// (no presets merged in the Visual Builder: render_as_builder_data leaves out the values that are the preset's)
		const dynamic = await resolve_dynamic_attrs(wp, attrs, true);
		attrs = dynamic.attrs;
		// The settings check, as on the front end: once migrated for content an older builder saved (render_as_builder_data).
		const migrates = _should_handle_render(render_slug) && get_migrations(attrs.get('_builder_version') || '3.0.47').length > 0;
		const checked = new Map([...attrs].filter(([k]) => k !== '_i' && k !== '_address'));
		if (!migrates) await check_default_settings(wp, render_slug, checked, options.allowed, options);
		const _address = generate_element_address(wp, render_slug);
		const content_unprocessed = _encode_legacy_dynamic_content_value('content', content, dynamic.enabled_dynamic_attributes);
		content = await _resolve_value(wp, get_the_ID(wp), 'content', content_unprocessed, dynamic.enabled_dynamic_attributes, true);
		const vb: VbRender = { enabled_dynamic_attributes: dynamic.enabled_dynamic_attributes, _address, options, migrates: migrates ? checked : null };
		return render_as_builder_data(wp, render_slug, attrs, content, fb, options.slug ?? render_slug, vb) as unknown as string;
	}
	attrs = await maybe_add_global_presets_settings(wp, render_slug, attrs);
	// Dynamic content (feature/dynamic-content.ts): the values resolved; the element keeps them unresolved ($this->attrs_unprocessed).
	const dynamic = await resolve_dynamic_attrs(wp, attrs);
	attrs = dynamic.attrs;
	// The settings migrations this element's version needs (none for the current version: then the attributes are checked as
	// they are, here; else once migrated, below).
	const migrates = _should_handle_render(render_slug) && get_migrations(attrs.get('_builder_version') || '3.0.47').length > 0;
	if (!migrates) await check_default_settings(wp, render_slug, attrs, options.allowed, options);
	// et_is_ab_testing_active( $post_id ): the main post's A/B test.
	const post_id = wp.globals.post?.ID ?? 0;
	if (post_id && (await get_post_meta(wp, post_id, '_et_pb_use_ab_testing')) === 'on') throw new Error("BINA's A/B testing is not ported yet.");
	// $this->props = shortcode_atts( resolve_conditional_defaults(), $attrs ): the defaults the render reads (the module's own
	// `defaults` over the dumped ones: those that are computed per request, as the accent color).
	const el: Element = {
		slug: options.slug ?? render_slug, attrs: dynamic.attrs_unprocessed, props: { ...resolve_conditional_defaults(options.slug ?? render_slug, render_slug, attrs), ...options.defaults, ...Object.fromEntries(attrs) },
		classname: [], content: '', content_unprocessed: content,
		style_priority: DEFAULT_PRIORITY + (options.child ? 1 : 0), is_sticky_module: false, inside_sticky_module: false,
	};
	// shortcode_atts( $defaults, $attrs ): a module without sticky options has no sticky_position prop (the other attributes its
	// defaults lack are kept here: the modules read only their own).
	if (!has_sticky_options(el.slug)) delete el.props.sticky_position;
	// Sticky: whether this module sticks ($is_inside_sticky_module from $is_parent_sticky_module); a sticky module makes the modules
	// rendered in its content "inside" one ($is_parent_sticky_module is reset once it has rendered, below). Not for a global module's parent.
	const sticky_state = builder_state(wp).globals as { is_parent_sticky_module?: boolean; is_inside_sticky_module?: boolean };
	if (!['et_pb_section', 'et_pb_row', 'et_pb_row_inner'].includes(render_slug) || !el.props.global_module) {
		el.inside_sticky_module = sticky_state.is_inside_sticky_module = !!sticky_state.is_parent_sticky_module;
		el.is_sticky_module = sticky_options.is_sticky_module(el.props, el.inside_sticky_module);
		if (el.is_sticky_module) sticky_state.is_parent_sticky_module = true;
	}
	decode_double_quotes(el);
	await maybe_remove_global_default_values_from_props(wp, el);
	// Some module items need to inherit value from its module parent
	// This inheritance needs to be done before migration to make it compatible with migration process.
	await options.maybe_inherit_values?.(wp, el);
	const _address = generate_element_address(wp, render_slug);
	// apply_filters( 'et_pb_module_shortcode_attributes' ): the settings migrations (ET_Builder_Module_Settings_Migration).
	const consumed = new Set<string>();
	const before = el.props;
	const migrated = await maybe_override_shortcode_attributes(wp, el.props, Object.fromEntries(attrs), render_slug, _address, content, false, consumed);
	el.props = Object.fromEntries(Object.entries(migrated).filter((e): e is [string, string] => e[1] !== undefined));
	if (migrates) {
		await check_default_settings(wp, render_slug, migrated_attrs_to_check(render_slug, attrs, before, el.props, consumed), options.allowed, options);
		check_legacy_version(render_slug, el.props);
	}
	await options.before_render?.(wp, el);
	// _resolve_value( 'content' ): dynamic content.
	el.content_unprocessed = _encode_legacy_dynamic_content_value('content', content, dynamic.enabled_dynamic_attributes);
	content = await _resolve_value(wp, get_the_ID(wp), 'content', el.content_unprocessed, dynamic.enabled_dynamic_attributes, false);
	// Process sticky elements earlier to preserve the modules hierarchy during processing.
	if (!['et_pb_section', 'et_pb_row', 'et_pb_row_inner'].includes(render_slug) || !el.props.global_module) process_sticky(wp, el, render_slug);
	// Process scroll effects earlier to preserve the modules hierarchy during processing.
	process_scroll_effects(wp, el, render_slug);
	// apply_filters( 'et_pb_module_content' ): the content migrations.
	content = await maybe_override_content(wp, content, el.props, Object.fromEntries(attrs), render_slug, _address);
	// Set empty TinyMCE content '&lt;br /&gt;<br />' as empty string.
	if (content.replace(/[^a-z]/g, '') === 'ltbrgtbr') content = '';
	if (!options.is_structure_element) {
		// Line breaks should be converted before do_shortcode to avoid legit rendered shortcode line breaks being trimmed.
		if (options.use_raw_content) content = et_builder_convert_line_breaks(et_builder_replace_code_content_entities(content));
		content = et_pb_fix_shortcodes(content, !!options.use_raw_content);
		content = await et_maybe_enable_embed_shortcode(wp, content, true);
		el.content = await do_shortcode(wp, content);
	}
	el.props.content = el.content;
	await process_global_colors(wp, el);
	const other_classname = await process_additional_options(wp, el, render_slug);
	const definition = element_definition(el, render_slug);
	if (definition) process_custom_css_fields(wp, el, render_slug, definition);
	if (el.props.inline_fonts !== undefined && el.props.inline_fonts !== '') throw new Error("BINA's inline fonts (process_inline_fonts_option) are not ported yet.");
	// Automatically add slug as classname for module that uses other module's shortcode callback; and the classnames
	// process_additional_options() added to that module.
	if (el.slug !== render_slug) {
		add_classname(el, el.slug);
		add_classname(el, other_classname);
	}
	// Automatically add default classnames.
	add_classname(el, ['et_pb_module', render_slug, get_module_order_class(wp, render_slug)]);
	await render_classes_and_options(wp, el, render_slug);
	const output = await render(wp, el, attrs, content, render_slug);
	// Reset is_parent_sticky_module global once content of current module is done rendered.
	if (el.is_sticky_module) sticky_state.is_parent_sticky_module = false;
	return output;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_global_colors 4.27.6
// (not _prepare_global_colors_info(): it rewrites global_colors_info for replaced colors, which only the Visual Builder reads)
async function process_global_colors(wp: WP, el: Element) {
	if (php_empty_value(el.props.global_colors_info)) return;
	await load_global_colors(wp);
	for (const [attr_key, attr_value] of Object.entries(el.props)) {
		if (!attr_key || attr_key === '0' || !attr_key.includes('color') || attr_key === 'global_colors_info') continue;
		// if color value includes `gcid-`, check for associated Global Color value.
		if (php_empty_value(attr_value) || !attr_value.includes('gcid-')) continue;
		el.props[attr_key] = replace_global_colors(wp, el.props[attr_key]);
	}
}

// ---- Custom CSS, classes and options ----

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_custom_css_fields 4.27.6
// (the free form CSS throws: its field is refused by the settings check)
function process_custom_css_fields(wp: WP, el: Element, function_name: string, definition: ModuleDefinition) {
	const fields = definition.custom_css_fields;
	if (!fields || typeof fields !== 'object' || !Object.keys(fields).length) return;
	const props = el.props;
	for (const [slug, option] of Object.entries(fields as Record<string, { selector?: string; no_space_before_selector?: boolean }>)) {
		const name = `custom_css_${slug}`;
		const css = props[name] ?? '';
		const main = definition.main_css_element;
		const order_class = main && main.split(' ').length === 1 ? main : '%%order_class%%';
		let selector = option?.selector ?? '';
		if (!selector.includes('%%order_class%%')) {
			if (!option?.no_space_before_selector && selector !== '') selector = ` ${selector}`;
			selector = `${order_class}${selector}`;
		}
		if (is_responsive_enabled(props, name)) {
			const values = get_property_values(props, name);
			if (css !== '') set_style(wp, function_name, { selector, declaration: php_trim(css), ...(values.tablet ? { media_query: get_media_query('min_width_981') } : {}) });
			const tablet_css = responsive_get_value(name, props, 'tablet', null) ?? '';
			if (!php_empty_value(tablet_css)) set_style(wp, function_name, { selector, declaration: php_trim(tablet_css), media_query: get_media_query(values.phone ? '768_980' : 'max_width_980') });
			const phone_css = responsive_get_value(name, props, 'phone', null) ?? '';
			if (!php_empty_value(phone_css)) set_style(wp, function_name, { selector, declaration: php_trim(phone_css), media_query: get_media_query('max_width_767') });
		} else if (css !== '') {
			if (slug === 'free_form') throw new Error("BINA's free form CSS (custom_css_free_form) is not ported yet.");
			set_style(wp, function_name, { selector, declaration: php_trim(css) });
		}
		if (hover_options.is_enabled(name, props)) {
			const hover_css = hover_options.get_value(name, props) ?? '';
			if (!php_empty_value(hover_css)) set_style(wp, function_name, { selector: hover_options.add_hover_to_selectors(selector), declaration: php_trim(hover_css) });
		}
		if (sticky_options.is_enabled(name, props)) {
			const sticky_css = sticky_options.get_value(name, props) ?? '';
			if (!php_empty_value(sticky_css)) set_style(wp, function_name, { selector: sticky_options.add_sticky_to_order_class(selector, el.is_sticky_module), declaration: php_trim(sticky_css) });
		}
	}
}

// et_builder_handle_animation_data() / et_builder_handle_link_options_data(): the page's animated and clickable modules (by order
// class, once each), for et_builder_get_modules_js_data() in the footer.
export const modules_js_data = (wp: WP) => (builder_state(wp).globals.modules_js_data ??= { animation: [], link_options: [] }) as { animation: Record<string, string>[]; link_options: Record<string, string>[] };

// @ports wp-content/themes/Divi/includes/builder/functions.php et_has_hover_enabled 4.27.6
const et_has_hover_enabled = (props: Record<string, string>) => Object.entries(props).some(([k, v]) => k.endsWith('__hover_enabled') && v === 'on');

// The parts of ET_Builder_Element::_render after the default classnames: the user's classes, the animation, the hover, sticky and
// clickable classes, the link options, and hiding the module per device (disabled_on).
async function render_classes_and_options(wp: WP, el: Element, render_slug: string) {
	const props = el.props;
	// Automatically added user-defined classname if there's any.
	if ((props.module_class ?? '') !== '') add_classname(el, props.module_class.split(' '));
	// Animation Styles.
	const v = (k: string, d: string) => (props[k] !== undefined && props[k] !== '' ? props[k] : d);
	let animation_style: string | false = props.animation_style !== undefined && props.animation_style !== '' ? props.animation_style : false;
	const animation_repeat = v('animation_repeat', 'once'), animation_direction = v('animation_direction', 'center');
	const animation_duration = v('animation_duration', '500ms'), animation_delay = v('animation_delay', '0ms');
	const animation_intensity = v(`animation_intensity_${animation_style}`, '50%'), animation_starting_opacity = v('animation_starting_opacity', '0%');
	const animation_speed_curve = v('animation_speed_curve', 'ease-in-out');
	if ((animation_style && animation_style !== '0') || animation_direction !== '') {
		const animation_style_responsive = animation_style;
		const animation_style_tablet = animation_style, animation_style_phone = animation_style;
		let animation_direction_tablet = get_any_value(props, 'animation_direction_tablet');
		let animation_direction_phone = get_any_value(props, 'animation_direction_phone');
		if (animation_style && animation_style !== 'none' && !wp_doing_ajax(wp)) {
			const transformed = { desktop: false, tablet: false, phone: false };
			const directions_list = ['top', 'right', 'bottom', 'left'];
			if (animation_style === 'fade') {
				animation_direction_tablet = ''; animation_direction_phone = '';
			} else {
				if (directions_list.includes(animation_direction)) animation_style += animation_direction[0].toUpperCase() + animation_direction.slice(1);
				if (render_slug !== 'et_pb_button') {
					for (const key of Object.keys(props).filter(k => k.includes('transform_'))) {
						if (key.includes('link') || key.includes('hover') || key.includes('last_edited')) continue;
						if (php_empty_value(props[key])) continue;
						if (!transformed.desktop && !key.includes('tablet') && !key.includes('phone')) { transformed.desktop = transformed.tablet = transformed.phone = true; }
						else if (!transformed.tablet && key.includes('tablet')) { transformed.tablet = transformed.phone = true; }
						else if (!transformed.phone && key.includes('phone')) transformed.phone = true;
						if (transformed.desktop && transformed.tablet && transformed.phone) break;
					}
				}
			}
			const module_class = get_module_order_class(wp, render_slug);
			if (module_class) {
				const data: Record<string, string> = {
					class: esc_attr(module_class.trim()), style: esc_html(String(animation_style)), repeat: esc_html(animation_repeat), duration: esc_html(animation_duration),
					delay: esc_html(animation_delay), intensity: esc_html(animation_intensity), starting_opacity: esc_html(animation_starting_opacity), speed_curve: esc_html(animation_speed_curve),
				};
				const attributes: Record<string, string> = { repeat: 'animation_repeat', duration: 'animation_duration', delay: 'animation_delay', intensity: `animation_intensity_${animation_style_responsive}`,
					starting_opacity: 'animation_starting_opacity', speed_curve: 'animation_speed_curve' };
				for (const [key, attribute] of Object.entries(attributes)) {
					if (!is_responsive_enabled(props, attribute)) continue;
					const tablet = get_any_value(props, `${attribute}_tablet`, data[key]);
					if (!php_empty_value(tablet)) data[`${key}_tablet`] = tablet;
					const phone = get_any_value(props, `${attribute}_phone`, data[key]);
					if (!php_empty_value(phone)) data[`${key}_phone`] = phone;
				}
				if (is_responsive_enabled(props, 'animation_direction')) {
					const ucf = (d: string) => (directions_list.includes(d) ? d[0].toUpperCase() + d.slice(1) : '');
					if (!php_empty_value(animation_direction_tablet)) data.style_tablet = String(animation_style_tablet) + ucf(animation_direction_tablet);
					if (!php_empty_value(animation_direction_phone)) data.style_phone = String(animation_style_phone) + ucf(animation_direction_phone);
					else if (!php_empty_value(data.style_tablet)) data.style_phone = data.style_tablet;
				}
				if (transformed.desktop) data.style = 'transformAnim';
				if (transformed.tablet) data.style_tablet = 'transformAnim';
				if (transformed.phone) data.style_phone = 'transformAnim';
				const list = modules_js_data(wp).animation;
				if (!list.some(d => d.class === data.class)) list.push(data); // et_builder_handle_animation_data()
			}
			add_classname(el, 'et_animated');
		}
	}
	if (et_has_hover_enabled(props)) add_classname(el, 'et_hover_enabled');
	const order_class = get_module_order_class(wp, render_slug) || '';
	if (sticky_elements(wp)[order_class]) add_classname(el, 'et_pb_sticky_module');
	const link_option_url = props.link_option_url ?? '';
	if (link_option_url !== '') {
		if (order_class) {
			const list = modules_js_data(wp).link_options;
			const data = { class: order_class.trim(), url: sanitize_url(link_option_url), target: props.link_option_url_new_window === 'on' ? '_blank' : '_self' };
			if (!list.some(d => d.class === data.class)) list.push(data); // et_builder_handle_link_options_data()
		}
		add_classname(el, 'et_clickable');
	}
	if ((props.disabled_on ?? '') !== '') {
		let current_media_query = 'max_width_767';
		props.disabled_on.split('|').forEach((value, i) => {
			if (value === 'on') {
				set_style(wp, render_slug, {
					selector: render_slug === 'et_pb_video' ? '.et_pb_video%%order_class%%' : '%%order_class%%',
					declaration: render_slug === 'et_pb_video' ? 'min-height: 0; height: 0; margin: 0 !important; padding: 0; overflow: hidden;' : 'display: none !important;',
					media_query: get_media_query(current_media_query),
				});
			}
			current_media_query = i + 1 === 1 ? '768_980' : 'min_width_981';
		});
	}
}

// ET_Builder_Element::get_module_slugs_by_post_type(): every builder shortcode (main-modules.ts registers them).
export const module_slugs: string[] = [];

// ---- The Visual Builder's shortcode object ----

// global $et_fb_processing_shortcode_object, with what et_fb_process_shortcode() passes the shortcode's callback beyond the
// shortcode API's arguments ($parent_address and $parent_type; no global modules or Theme Builder areas here).
export type FbContext = { parent_address: string; parent_type: string; theme_builder_area?: string };
const fb_contexts = new WeakMap<WP, FbContext | null>();
export const fb_processing = (wp: WP): FbContext | null => fb_contexts.get(wp) ?? null;
export const set_fb_processing = (wp: WP, context: FbContext | null) => { fb_contexts.set(wp, context); };

// What render_as_builder_data() returns: the element as the Visual Builder's app reads it.
export type BuilderData = Record<string, unknown>;

// html_entity_decode() as PHP 8 does it (HTML 4.01 entities; ENT_QUOTES by default, ENT_COMPAT for builder content): numeric
// entities and the 252 named ones of HTML 4.01 (PHP's ent_html_401 table).
const HTML401: Record<string, string> = {
	quot: '"', amp: '&', lt: '<', gt: '>', nbsp: '\u00a0', iexcl: '\u00a1', cent: '\u00a2', pound: '\u00a3', curren: '\u00a4', yen: '\u00a5',
	brvbar: '\u00a6', sect: '\u00a7', uml: '\u00a8', copy: '\u00a9', ordf: '\u00aa', laquo: '\u00ab', not: '\u00ac', shy: '\u00ad', reg: '\u00ae',
	macr: '\u00af', deg: '\u00b0', plusmn: '\u00b1', sup2: '\u00b2', sup3: '\u00b3', acute: '\u00b4', micro: '\u00b5', para: '\u00b6', middot: '\u00b7',
	cedil: '\u00b8', sup1: '\u00b9', ordm: '\u00ba', raquo: '\u00bb', frac14: '\u00bc', frac12: '\u00bd', frac34: '\u00be', iquest: '\u00bf',
	Agrave: '\u00c0', Aacute: '\u00c1', Acirc: '\u00c2', Atilde: '\u00c3', Auml: '\u00c4', Aring: '\u00c5', AElig: '\u00c6', Ccedil: '\u00c7',
	Egrave: '\u00c8', Eacute: '\u00c9', Ecirc: '\u00ca', Euml: '\u00cb', Igrave: '\u00cc', Iacute: '\u00cd', Icirc: '\u00ce', Iuml: '\u00cf',
	ETH: '\u00d0', Ntilde: '\u00d1', Ograve: '\u00d2', Oacute: '\u00d3', Ocirc: '\u00d4', Otilde: '\u00d5', Ouml: '\u00d6', times: '\u00d7',
	Oslash: '\u00d8', Ugrave: '\u00d9', Uacute: '\u00da', Ucirc: '\u00db', Uuml: '\u00dc', Yacute: '\u00dd', THORN: '\u00de', szlig: '\u00df',
	agrave: '\u00e0', aacute: '\u00e1', acirc: '\u00e2', atilde: '\u00e3', auml: '\u00e4', aring: '\u00e5', aelig: '\u00e6', ccedil: '\u00e7',
	egrave: '\u00e8', eacute: '\u00e9', ecirc: '\u00ea', euml: '\u00eb', igrave: '\u00ec', iacute: '\u00ed', icirc: '\u00ee', iuml: '\u00ef',
	eth: '\u00f0', ntilde: '\u00f1', ograve: '\u00f2', oacute: '\u00f3', ocirc: '\u00f4', otilde: '\u00f5', ouml: '\u00f6', divide: '\u00f7',
	oslash: '\u00f8', ugrave: '\u00f9', uacute: '\u00fa', ucirc: '\u00fb', uuml: '\u00fc', yacute: '\u00fd', thorn: '\u00fe', yuml: '\u00ff',
	OElig: '\u0152', oelig: '\u0153', Scaron: '\u0160', scaron: '\u0161', Yuml: '\u0178', fnof: '\u0192', circ: '\u02c6', tilde: '\u02dc',
	Alpha: '\u0391', Beta: '\u0392', Gamma: '\u0393', Delta: '\u0394', Epsilon: '\u0395', Zeta: '\u0396', Eta: '\u0397', Theta: '\u0398',
	Iota: '\u0399', Kappa: '\u039a', Lambda: '\u039b', Mu: '\u039c', Nu: '\u039d', Xi: '\u039e', Omicron: '\u039f', Pi: '\u03a0', Rho: '\u03a1',
	Sigma: '\u03a3', Tau: '\u03a4', Upsilon: '\u03a5', Phi: '\u03a6', Chi: '\u03a7', Psi: '\u03a8', Omega: '\u03a9', alpha: '\u03b1', beta: '\u03b2',
	gamma: '\u03b3', delta: '\u03b4', epsilon: '\u03b5', zeta: '\u03b6', eta: '\u03b7', theta: '\u03b8', iota: '\u03b9', kappa: '\u03ba',
	lambda: '\u03bb', mu: '\u03bc', nu: '\u03bd', xi: '\u03be', omicron: '\u03bf', pi: '\u03c0', rho: '\u03c1', sigmaf: '\u03c2', sigma: '\u03c3',
	tau: '\u03c4', upsilon: '\u03c5', phi: '\u03c6', chi: '\u03c7', psi: '\u03c8', omega: '\u03c9', thetasym: '\u03d1', upsih: '\u03d2', piv: '\u03d6',
	ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009', zwnj: '\u200c', zwj: '\u200d', lrm: '\u200e', rlm: '\u200f', ndash: '\u2013', mdash: '\u2014',
	lsquo: '\u2018', rsquo: '\u2019', sbquo: '\u201a', ldquo: '\u201c', rdquo: '\u201d', bdquo: '\u201e', dagger: '\u2020', Dagger: '\u2021',
	bull: '\u2022', hellip: '\u2026', permil: '\u2030', prime: '\u2032', Prime: '\u2033', lsaquo: '\u2039', rsaquo: '\u203a', oline: '\u203e',
	frasl: '\u2044', euro: '\u20ac', image: '\u2111', weierp: '\u2118', real: '\u211c', trade: '\u2122', alefsym: '\u2135', larr: '\u2190',
	uarr: '\u2191', rarr: '\u2192', darr: '\u2193', harr: '\u2194', crarr: '\u21b5', lArr: '\u21d0', uArr: '\u21d1', rArr: '\u21d2', dArr: '\u21d3',
	hArr: '\u21d4', forall: '\u2200', part: '\u2202', exist: '\u2203', empty: '\u2205', nabla: '\u2207', isin: '\u2208', notin: '\u2209', ni: '\u220b',
	prod: '\u220f', sum: '\u2211', minus: '\u2212', lowast: '\u2217', radic: '\u221a', prop: '\u221d', infin: '\u221e', ang: '\u2220', and: '\u2227',
	or: '\u2228', cap: '\u2229', cup: '\u222a', int: '\u222b', there4: '\u2234', sim: '\u223c', cong: '\u2245', asymp: '\u2248', ne: '\u2260',
	equiv: '\u2261', le: '\u2264', ge: '\u2265', sub: '\u2282', sup: '\u2283', nsub: '\u2284', sube: '\u2286', supe: '\u2287', oplus: '\u2295',
	otimes: '\u2297', perp: '\u22a5', sdot: '\u22c5', lceil: '\u2308', rceil: '\u2309', lfloor: '\u230a', rfloor: '\u230b', lang: '\u2329',
	rang: '\u232a', loz: '\u25ca', spades: '\u2660', clubs: '\u2663', hearts: '\u2665', diams: '\u2666'
};
export function php_html_entity_decode(s: string, quotes: 'quotes' | 'compat' = 'quotes'): string {
	return s.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/g, (m, e: string) => {
		if (e[0] === '#') {
			const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
			if (code === 39 && quotes === 'compat') return m; // single quotes only with ENT_QUOTES
			if (!code || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) || (code >= 0x80 && code <= 0x9f)) return m;
			return String.fromCodePoint(code);
		}
		if (e === 'apos') return m; // not an HTML 4.01 entity
		// (an unknown name stays as it is)
		return Object.hasOwn(HTML401, e) ? HTML401[e] : m;
	});
}

// The modules whose before_render() render_as_builder_data() runs: those whose items' maybe_inherit_values() read what it keeps.
const VB_BEFORE_RENDER = ['et_pb_slider', 'et_pb_fullwidth_slider', 'et_pb_pricing_tables'];
const php_str_value = (v: unknown) => (v === null || v === undefined || v === false ? '' : v === true ? '1' : String(v));

// get_default_props()'s values every element has besides its fields (in its order).
const DEFAULT_PROPS_EXTRAS: Record<string, string> = {
	disabled: 'off', disabled_on: '', global_module: '', temp_global_module: '', global_parent: '', temp_global_parent: '', saved_tabs: '',
	ab_subject: '', ab_subject_id: '', ab_goal: '', locked: '', template_type: '', inline_fonts: '', collapsed: '', global_colors_info: '{}', display_conditions: '',
};

// et_fb_prepare_tag()'s aliases: the module whose component renders another's.
const FB_TAG_ALIASES: Record<string, string> = { et_pb_accordion_item: 'et_pb_toggle' };

// What _render() hands render_as_builder_data() in the Visual Builder besides the element's attributes: the dynamic settings, the
// element's address, the module's options and, for content an older builder saved, the attributes to check once migrated.
type VbRender = { enabled_dynamic_attributes: string[]; _address: string; options: ModuleOptions; migrates: ShortcodeAtts | null };

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::render_as_builder_data 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::has_line_breaks 4.27.6
// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_prepare_tag 4.27.6
// (the module class's properties and fields from the dump, frontend-builder/dump.ts; no global modules (their attributes are
// refused by _render's check). With the part of _render() that makes $this->props and $this->content in the Visual Builder: the
// double quotes decoded, global defaults removed, a module item's maybe_inherit_values(), the settings and content migrations, the
// before_render() of the modules whose items inherit (see below). In PHP _render
// also runs the module's option processing first, whose styles are not output in the Visual Builder: left out here.)
async function render_as_builder_data(wp: WP, render_slug: string, atts: ShortcodeAtts, content: string, fb: FbContext, this_slug: string, vb: VbRender): Promise<BuilderData> {
	const dump = vb_dump();
	const module = dump.modules[this_slug]; // $this
	if (!module) throw new Error(`BINA's [${this_slug}] in the Visual Builder is not ported yet (not in the dump).`);
	// A module rendered by another's callback: the rendering module's fields and properties where PHP reads them from it.
	// (self::get_module( $render_slug ): none for an additional shortcode slug, the inner column)
	const rendering = render_slug !== this_slug ? dump.modules[render_slug] : undefined;
	// $this->process_fields( $this->fields_unprocessed ) once _render has rebuilt the option templates (_maybe_rebuild_option_template):
	// the dump's fields with module-fields.json's (whose dump rebuilds them: the box and text shadows, …); not a composite field's
	// controls, which process_fields() leaves inside their field.
	const rebuilt = (slug: string): Record<string, VbField> => Object.fromEntries(Object.entries(module_definition(slug)?.fields ?? {})
		.filter(([, f]) => !f.composite_of).map(([k, f]) => [k, [f.type, f.default ?? null, f.default_on_front ?? null] as VbField]));
	const fields = { ...module.fields, ...rebuilt(this_slug), ...(rendering ? { ...rendering.fields, ...rebuilt(render_slug) } : {}) };
	let { parent_type } = fb;
	const { parent_address } = fb;
	let function_name_processed = FB_TAG_ALIASES[render_slug] ?? render_slug;
	let output_render_slug = render_slug;
	if (parent_type === 'et_pb_specialty_column' && render_slug === 'et_pb_row') output_render_slug = function_name_processed = 'et_pb_row_inner';
	if (parent_type === 'et_pb_row_inner' && render_slug === 'et_pb_column') output_render_slug = function_name_processed = 'et_pb_column_inner';
	const real_parent_type = parent_type;
	// generate_element_address(): a child module counts within its module; any other element starts the count again.
	const is_child_module = dump.modules[render_slug]?.type === 'child' && !render_slug.includes('_column');
	// The module's preset (global_presets_manager->get_module_presets_settings): a value that is the preset's is left out.
	const module_preset_settings = await get_module_presets_settings(wp, maybe_convert_module_type(wp, this_slug, atts), atts);
	// $this->props as _render makes them: get_default_props() (module-fields.json's: each field's default_on_front, else default, a
	// composite field's controls flattened, then the extras every element has), resolve_conditional_defaults() (a default that depends on another setting; the suffixed attributes added),
	// shortcode_atts() with the element's attributes, and every value a string (_decode_double_quotes runs str_replace on each).
	const props = new Map<string, unknown>(Object.entries(module_definition(this_slug)?.default_props ?? {}));
	if (render_slug !== this_slug) for (const [key, value] of Object.entries(module_definition(render_slug)?.default_props ?? {})) props.set(key, value);
	for (const [key, value] of Object.entries(DEFAULT_PROPS_EXTRAS)) if (!props.has(key)) props.set(key, value);
	for (const [key, value] of props) {
		if (Array.isArray(value) && value.length === 2 && value[0]) {
			if (value[1] && typeof value[1] === 'object') {
				const conditional = value[1] as Record<string, unknown>;
				const default_key = atts.has(String(value[0])) ? atts.get(String(value[0]))! : Object.keys(conditional)[0];
				props.set(key, conditional[default_key] ?? null);
			} else if (value[0] === 'filter') throw new Error(`BINA's filtered defaults ([${render_slug}] ${key}) in the Visual Builder are not ported yet.`);
		}
	}
	for (const [key, value] of atts) if (/(__hover|__hover_enabled|__sticky|__sticky_enabled|_last_edited|_tablet|_phone)$/.test(key)) props.set(key, value);
	for (const key of props.keys()) if (atts.has(key)) props.set(key, atts.get(key)!);
	const php_str = (v: unknown) => (v === null || v === undefined || v === false ? '' : v === true ? '1' : typeof v === 'object' ? v : String(v));
	const el = { slug: this_slug, props: {} as Record<string, string> } as Element;
	for (const [key, raw] of props) {
		const prop = php_str(raw);
		if (typeof prop !== 'string') throw new Error(`BINA's composite settings ([${render_slug}] ${key}) in the Visual Builder are not ported yet.`);
		el.props[key] = prop;
	}
	decode_double_quotes(el, vb.enabled_dynamic_attributes);
	await maybe_remove_global_default_values_from_props(wp, el);
	// _render() runs before this in the Visual Builder too: a module item's maybe_inherit_values() (what it takes from its module,
	// from what the module's before_render() kept: the Pricing Tables' sticky transition, the Slider's colors and sticky
	// transition; before the migrations), then every element's before_render(). Their props show in the builder data. Run here:
	// the items' maybe_inherit_values(), and the before_render() of the modules whose items inherit (VB_BEFORE_RENDER: theirs
	// only keep what their items read).
	await vb.options.maybe_inherit_values?.(wp, el);
	// apply_filters( 'et_pb_module_shortcode_attributes' ): the settings migrations (ET_Builder_Module_Settings_Migration).
	const consumed = new Set<string>();
	const before = el.props;
	const migrated = await maybe_override_shortcode_attributes(wp, el.props, Object.fromEntries(atts), render_slug, vb._address, content, false, consumed);
	el.props = Object.fromEntries(Object.entries(migrated).filter((e): e is [string, string] => e[1] !== undefined));
	if (vb.migrates) {
		await check_default_settings(wp, render_slug, migrated_attrs_to_check(render_slug, vb.migrates, before, el.props, consumed), vb.options.allowed, vb.options);
		check_legacy_version(render_slug, el.props);
	}
	if (VB_BEFORE_RENDER.includes(render_slug)) await vb.options.before_render?.(wp, el);
	// apply_filters( 'et_pb_module_content' ): the content migrations.
	content = await maybe_override_content(wp, content, el.props, Object.fromEntries(atts), render_slug, vb._address);
	// Set empty TinyMCE content '&lt;br /&gt;<br />' as empty string.
	if (content.replace(/[^a-z]/g, '') === 'ltbrgtbr') content = '';
	// A global module of the Divi Library opened in its own builder (the item's layout type a module, its scope global): each
	// element is the global module, its synced and unsynced settings shown (selective sync).
	const migration_added = Object.keys(el.props).filter(k => !(k in before));
	const global = await library_global_module_data(wp, render_slug, function_name_processed, this_slug, atts, migration_added, el.props, content);
	// Each value left out when it is its default (or the preset's).
	const attrs: Record<string, string> = {};
	for (const [key, prop] of Object.entries(el.props)) {
		const field = fields[key];
		const shortcode_attr_value = prop;
		let value = prop;
		if (value !== 'default') {
			if (key in module_preset_settings && atts.has(key)) value = atts.get(key) === module_preset_settings[key] ? '' : atts.get(key)!;
			else if (field && Array.isArray(field[1])) {
				// A 'preset' type default: the value the setting it follows gives it.
				const [preset_attribute_name, preset_values] = field[1] as [string, Record<string, string>];
				if (preset_attribute_name === 'filter') throw new Error(`BINA's filtered defaults ([${render_slug}] ${key}) in the Visual Builder are not ported yet.`);
				const preset_default = fields[preset_attribute_name]?.[1] ?? 'none';
				const preset_attribute_value = preset_attribute_name in el.props ? el.props[preset_attribute_name] : preset_default;
				if (preset_attribute_value && preset_attribute_value !== '0' && value === (preset_values?.[String(preset_attribute_value)] ?? '')) value = '';
			} else if (field && ((field[1] !== null && value === field[1]) || (field[2] !== null && value === field[2]))) value = '';
		} else if (key !== '_module_preset') value = '';
		if (key === 'disabled' && shortcode_attr_value === 'off') value = '';
		if ((render_slug === 'et_pb_column' || render_slug === 'et_pb_column_inner') && key === 'type') value = shortcode_attr_value;
		const string_props = Object.fromEntries([...atts]);
		let include = value !== '';
		if (value === '' && hover_options.get_field_base_name(key) !== key && hover_options.is_enabled(hover_options.get_field_base_name(key), string_props)) include = true;
		const responsive_base = key.replace(/(.*)(_tablet|_phone)$/, '$1');
		if (value === '' && responsive_base !== key && (atts.get(`${responsive_base}_last_edited`) ?? '').split('|')[0] === 'on') include = true;
		if (!include) continue;
		attrs[key] = field?.[0] === 'select_icon' && et_pb_maybe_extended_icon(value) ? await et_pb_check_and_convert_icon_raw_value(wp, value) : php_html_entity_decode(value);
	}
	if (attrs.global_colors_info) attrs.global_colors_info = attrs.global_colors_info.replaceAll('%91', '[').replaceAll('%93', ']').replaceAll('%22', '"');
	// add theme_builder_area parameter to attributes, so we know to strip this section when saving the post.
	if (fb.theme_builder_area) attrs.theme_builder_area = fb.theme_builder_area;
	const component_path = function_name_processed.replace('et_pb_', '').replaceAll('_', '-');
	const _i = Number(atts.get('_i') ?? 0);
	const address = atts.get('_address') ?? '0';
	const vb_support = module.is_structure_element ? 'on' : module.vb_support;
	// $this->content, as _render keeps it while the shortcode object is built.
	let processed_content = et_pb_fix_shortcodes(content, module.use_raw_content);
	// The parent type sent down the tree.
	if (render_slug === 'et_pb_section') parent_type = attrs.specialty === 'on' ? 'et_pb_specialty_section' : 'et_pb_section';
	else if (parent_type === 'et_pb_specialty_section' && render_slug === 'et_pb_column') parent_type = 'et_pb_specialty_column';
	else parent_type = render_slug;
	if (parent_type === 'et_pb_specialty_section') processed_content = et_pb_maybe_fix_specialty_columns(processed_content);
	const is_global_code = function_name_processed === 'et_pb_code' || function_name_processed === 'et_pb_fullwidth_code';
	const prepared_raw: BuilderData[] | string = module.has_content_field || is_global_code
		? processed_content
		: await et_fb_process_shortcode(wp, processed_content, address, parent_type);
	let prepared: unknown = prepared_raw;
	const has_line_breaks = typeof prepared_raw === 'string' && prepared_raw.trim().split(/\r\n*\n/).filter(Boolean).length > 1;
	if (typeof prepared_raw === 'string' && ((vb_support !== 'on' && !has_line_breaks) || is_global_code)) prepared = php_html_entity_decode(prepared_raw, 'compat');
	// (isset(): a property PHP holds as null counts as unset; this module's own titles fall back to '')
	const module_type = rendering?.type ?? module.type;
	const own = (v: string | null) => v ?? '';
	const object: BuilderData = {
		_i, _order: _i, address, child_slug: module.child_slug, parent_slug: real_parent_type, vb_support, parent_address,
		shortcode_index: is_child_module ? _get_index(wp, 'module_item') : builder_state(wp).module_order.get(function_name_processed) ?? -1,
		type: output_render_slug, theme_builder_suffix: '', wp_editor_suffix: '', component_path, main_css_element: module.main_css_element,
		attrs: Object.keys(attrs).length ? attrs : {}, content: prepared,
		is_module_child: module_type === 'child', is_structure_element: module.is_structure_element,
		is_specialty_placeholder: atts.get('template_type') === 'section' && atts.get('specialty') === 'on' && !content.trim(),
		is_official_module: module.is_official_module,
		child_title_var: rendering?.child_title_var ?? own(module.child_title_var),
		child_title_fallback_var: rendering?.child_title_fallback_var ?? own(module.child_title_fallback_var),
		advanced_setting_title_text: rendering?.advanced_setting_title_text ?? own(module.advanced_setting_title_text),
		wrapper_settings: module.wrapper_settings,
	};
	if (global?.unsynced !== undefined) object.unsyncedGlobalSettings = global.unsynced;
	if (global?.is_global_template) object.libraryModuleScope = 'global';
	if (module.module_items_config !== undefined) object.module_items_config = module.module_items_config;
	return object;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::render_as_builder_data 4.27.6 (its
// global module part, for a global module of the Divi Library being edited: $is_global_template; a global module used in a post
// is refused by the settings check, global_module)
// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_load_global_module 4.27.6 (no previous or next background colors)
// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_extract_shortcode_content 4.27.6
// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_remove_shortcode_content 4.27.6
// What it gives the element's data: the unsynced settings (unsyncedGlobalSettings: the structure elements around the module
// by the legacy method, every setting the item's content does not carry; the module by the saved list) and the scope.
async function library_global_module_data(wp: WP, render_slug: string, function_name_processed: string, this_slug: string, atts: ShortcodeAtts, migration_added: string[], props: Record<string, string>, content: string): Promise<{ unsynced?: string[]; is_global_template: boolean } | null> {
	const post = wp.globals.post;
	if (post?.post_type !== 'et_pb_layout') return null;
	const { get_the_terms } = await import('../../../../../wp-includes/taxonomy');
	const term = async (taxonomy: string) => (await get_the_terms(wp, [post.ID], taxonomy)).get(post.ID)?.[0]?.slug ?? '';
	if ((await term('layout_type')) !== 'module') return null;
	const is_global_template = (await term('scope')) === 'global';
	if (!is_global_template) return null;
	const global_module_id = post.ID;
	let unsynced_global_attributes: unknown[] = [];
	let use_updated_global_sync_method = false;
	if (!['et_pb_section', 'et_pb_row', 'et_pb_row_inner', 'et_pb_column', 'et_pb_column_inner'].includes(render_slug)) {
		// get_post_meta( …, '_et_pb_excluded_global_options' ): every value
		const { results } = await wp.db.prepare("SELECT meta_value FROM wp_postmeta WHERE post_id = ? AND meta_key = '_et_pb_excluded_global_options' ORDER BY meta_id").bind(global_module_id).all<{ meta_value: string }>();
		unsynced_global_attributes = results.map(r => r.meta_value);
		use_updated_global_sync_method = unsynced_global_attributes.length > 0;
	}
	// et_pb_load_global_module( $global_module_id, $function_name_processed ): the item's content (a row as an inner row)
	let global_module_data = post.post_content;
	if (function_name_processed === 'et_pb_row_inner') global_module_data = global_module_data.replaceAll('et_pb_row', 'et_pb_row_inner').replaceAll('et_pb_column', 'et_pb_column_inner');
	if (global_module_data === '') { props.global_module = ''; return { unsynced: unsynced_global_attributes.length ? unsynced_global_attributes[0] as string[] : undefined, is_global_template }; }
	const first = unsynced_global_attributes[0];
	const unsynced_options = (first !== undefined && first !== '' && first !== '0' ? JSON.parse(String(first)) : []) as string[];
	let content_synced = use_updated_global_sync_method && !unsynced_options.includes('et_pb_content_field');
	let is_module_fully_global = use_updated_global_sync_method && !unsynced_options.length;
	const unsynced_legacy_options: string[] = [];
	// support legacy selective sync system.
	if (!use_updated_global_sync_method) {
		const saved_tabs = atts.get('saved_tabs');
		content_synced = saved_tabs === undefined || saved_tabs.includes('general') || saved_tabs === 'all';
		is_module_fully_global = saved_tabs === undefined || saved_tabs === 'all';
	}
	// (the global template: its own content, not the global content)
	const remove_shortcode_content = (text: string, name: string) => {
		const start = text.indexOf(']') + 1, end = text.lastIndexOf(`[/${name}`);
		const inner = end !== -1 ? text.slice(start, end) : false;
		return inner ? text.replaceAll(`]${inner}[`, '][') : text;
	};
	let global_atts = Object.fromEntries(shortcode_parse_atts(is_module_fully_global ? remove_shortcode_content(global_module_data, this_slug) : global_module_data));
	// Run et_pb_module_shortcode_attributes filter to apply migration system on attributes of global module.
	global_atts = await maybe_override_shortcode_attributes(wp, global_atts, Object.fromEntries(atts), this_slug, atts.get('_address') ?? '', content) as Record<string, string>;
	if (Object.values(global_atts).some(v => typeof v === 'string' && v.includes('@ET-DC@'))) throw new Error("BINA's dynamic content in a global module's settings in the Visual Builder is not ported yet.");
	let unsynced: string[] | undefined = unsynced_global_attributes.length ? unsynced_global_attributes[0] as string[] : undefined;
	// $this->props in its order: get_default_props()'s keys (module-fields.json; a composite field's controls, not the field),
	// then what the migrations added (here: the element's attributes that are not default props, then the settings the migrations
	// added)
	const default_props = module_definition(this_slug)?.default_props;
	if (!default_props) throw new Error(`BINA's [${this_slug}] default props are not dumped (npm run upstream bina-fields).`);
	const keys = [...new Set([...Object.keys(default_props), ...[...atts.keys()].filter(k => !(k in default_props) && k !== '_i' && k !== '_address'), ...migration_added])];
	for (const single_attr of keys) {
		const value = props[single_attr] ?? default_props[single_attr];
		if (single_attr in global_atts && !unsynced_options.includes(single_attr)) {
			if (single_attr === 'global_colors_info') props[single_attr] = String(value).replaceAll('%91', '[').replaceAll('%93', ']');
		} else if (!use_updated_global_sync_method) unsynced_legacy_options.push(single_attr); // prepare array of unsynced options to migrate the legacy modules to new system.
		else unsynced = unsynced_options;
	}
	// migrate unsynced options to the new selective sync method.
	if (!use_updated_global_sync_method) {
		unsynced = unsynced_legacy_options;
		if (!content_synced) unsynced.push('et_pb_content_field');
	} else unsynced = unsynced_options;
	return { unsynced, is_global_template };
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::et_pb_fix_specialty_columns 4.27.6
// (as PHP: its second str_replace() starts again from the match, so only the columns are renamed)
const et_pb_fix_specialty_columns = (rows: string) => rows.replaceAll('et_pb_column ', 'et_pb_column_inner ').replaceAll('et_pb_column]', 'et_pb_column_inner]');
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::et_pb_maybe_fix_specialty_columns 4.27.6
function et_pb_maybe_fix_specialty_columns(content: string): string {
	return content.replace(/(\[et_pb_(row |row_inner) .*?\].*\[\/et_pb_(row |row_inner)\])/gis, m => et_pb_fix_specialty_columns(m));
}

// ---- The module styles ----

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_media_quries 4.27.6
// (no et_builder_media_queries filters)
const MEDIA_QUERIES: Record<string, string> = {
	min_width_1405: '@media only screen and ( min-width: 1405px )',
	'1100_1405': '@media only screen and ( min-width: 1100px ) and ( max-width: 1405px)',
	'981_1405': '@media only screen and ( min-width: 981px ) and ( max-width: 1405px)',
	'981_1100': '@media only screen and ( min-width: 981px ) and ( max-width: 1100px )',
	min_width_981: '@media only screen and ( min-width: 981px )',
	max_width_980: '@media only screen and ( max-width: 980px )',
	'768_980': '@media only screen and ( min-width: 768px ) and ( max-width: 980px )',
	min_width_768: '@media only screen and ( min-width: 768px )',
	max_width_767: '@media only screen and ( max-width: 767px )',
	max_width_479: '@media only screen and ( max-width: 479px )',
	mobile: '@media only screen and ( max-width: 767px )',
};

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_media_query 4.27.6
export const get_media_query = (name: string): string | false => MEDIA_QUERIES[name] ?? false;

export type StyleArgs = { selector: string | string[]; declaration: string; priority?: number | string; media_query?: string | false };

// @ports wp-content/themes/Divi/core/components/data/Utils.php ET_Core_Data_Utils::sanitize_css_placeholders 4.27.6
// A selector list with placeholder pseudo elements, split: one unknown pseudo element drops a whole rule.
function sanitize_css_placeholders(selector: string): string[] {
	const selectors = selector.split(',').map(php_trim).filter(s => s !== '' && s !== '0');
	const placeholders = ['::-webkit-input-placeholder', '::-moz-placeholder', ':-ms-input-placeholder'];
	// No need to sanitize if is a single selector or even no selectors at all; also if selectors do not contain placeholder meta-selector.
	if (selectors.length < 2 || !placeholders.some(p => selector.includes(p))) return [selector];
	const main_selector: string[] = [], exceptions: string[] = [];
	for (const s of selectors) (placeholders.some(p => s.includes(p)) ? exceptions : main_selector).push(s);
	return [main_selector.join(', '), ...exceptions].filter(s => s !== '' && s !== '0');
}

// The "{$function_name}_css_selector" filters, by module (Divi's theme hooks et_pb_row_css_selector); no all_module_css_selector.
const css_selector_filters = new Map<string, (wp: WP, selector: string) => string>();
export const add_css_selector_filter = (function_name: string, filter: (wp: WP, selector: string) => string) => { css_selector_filters.set(function_name, filter); };

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::set_style 4.27.6
export function set_style(wp: WP, function_name: string, style: StyleArgs) {
	const filter = css_selector_filters.get(function_name);
	for (const item of Array.isArray(style.selector) ? style.selector : [style.selector]) {
		for (const selector of sanitize_css_placeholders(item)) _set_style(wp, function_name, { ...style, selector: filter ? filter(wp, selector) : selector });
	}
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_set_style 4.27.6 (the
// builder's post types allowed, not the Visual Builder, not inside a Blog or Slider module's posts: no internal styles; no
// et_pb_set_style_selector filters; ET_Builder_Critical_CSS::set_style on et_builder_set_style while an above-the-fold
// section renders)
function _set_style(wp: WP, function_name: string, style: StyleArgs & { selector: string }) {
	let declaration = (style.declaration ?? '').replace(/[ \t\n\r\0\x0B]+$/, ''); // rtrim()
	if (!declaration || declaration === '0') return; // empty()
	const order_class_name = get_module_order_class(wp, function_name);
	let selector = style.selector.replaceAll('%%order_class%%', `.${order_class_name}`).replaceAll('%order_class%', `.${order_class_name}`);
	// %%parent_class%% only works if child module's slug is `parent_slug` + _item suffix.
	if (selector.includes('%%parent_class%%')) selector = selector.replaceAll('%%parent_class%%', `.${function_name.replace('_item', '')}`);
	// et_builder_maybe_wrap_css_selectors(): wrapped in a Theme Builder layout when it was decided so (wrap_selectors: a layout
	// with no main post, e.g. on the 404); outside one not a custom post type's builder content (unified-cpt throws).
	if (builder_state(wp).wrap_selectors.get(get_theme_builder_layout_id(wp))) selector = selector.split(',').map(css_selector => et_builder_wrap_css_selector(css_selector, '', false, `.${order_class_name}`)).join(',');
	selector = selector.replace(/<[^>]*>/g, '').trim(); // wp_strip_all_tags()
	// New lines are saved as || in CSS Custom settings, remove them.
	declaration = declaration.replace(/\|\|/g, '');
	const media_query = style.media_query || 'general';
	const s = builder_state(wp);
	const style_key = get_style_key(wp);
	let keyed = s.styles.get(style_key);
	if (!keyed) s.styles.set(style_key, keyed = new Map());
	let styles = keyed.get(media_query);
	if (!styles) keyed.set(media_query, styles = new Map());
	const current: Style = styles.get(selector) ?? { declaration: '' };
	const merged: Style = { ...current, declaration: styles.has(selector) ? `${current.declaration} ${declaration}` : declaration };
	if (style.priority !== undefined) merged.priority = Math.trunc(Number(style.priority)) || 0;
	if (s.critical_styles) merged.critical = true; // apply_filters( 'et_builder_set_style' )
	styles.set(selector, merged);
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_style_key 4.27.6 (no WP Editor
// templates)
// A Theme Builder layout's styles are kept under its id, for its own styles manager; a generic key in all other cases.
const get_style_key = (wp: WP): string => (is_theme_builder_layout(wp) ? String(get_theme_builder_layout_id(wp)) : 'post');

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_style 4.27.6 (no
// internal styles, no free form styles, no user fonts)
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_style_array 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::compare_by_priority 4.27.6
// The styles of the page (the current key, 0) or of a layout (its id): the ones set above the fold (critical) or the others.
export function get_style(wp: WP, critical = false, key: number | string = 0): string {
	const styles_array = builder_state(wp).styles.get(key === 0 ? get_style_key(wp) : String(key)) ?? new Map<string, Map<string, Style>>();
	if (!styles_array.size) return '';
	// make sure styles in the array ordered by media query correctly from bigger to smaller screensize.
	const order = [...new Set(['general', ...Object.values(MEDIA_QUERIES)])];
	const media_queries = [...order.filter(mq => styles_array.has(mq)), ...[...styles_array.keys()].filter(mq => !order.includes(mq))];
	let output = '';
	for (const media_query of media_queries) {
		const wrap_into_media_query = media_query !== 'general';
		// sort styles by priority (et_()->uasort(): equally weighted styles keep their order, an order _user_sort_callback() finds
		// with array_search(), the first style of the same value: styles alike are kept together where the first one stands).
		const entries = [...styles_array.get(media_query)!];
		const same = (a: Style, b: Style) => a.declaration === b.declaration && a.priority === b.priority && a.critical === b.critical;
		const order_of = new Map(entries.map(([selector, settings]) => [selector, entries.findIndex(([, other]) => same(other, settings))]));
		const styles = entries.sort((a, b) => ((a[1].priority || DEFAULT_PRIORITY) - (b[1].priority || DEFAULT_PRIORITY)) || order_of.get(a[0])! - order_of.get(b[0])!);
		// merge styles with identical declarations.
		const merged = new Map<string, { selector: string; declaration: string }>();
		let unique = 0;
		for (const [selector, settings] of styles) {
			if (!critical && settings.critical !== undefined) continue;
			if (critical && !settings.critical) continue;
			// we want to skip combining anything with psuedo selectors or keyframes.
			if (selector.includes(':-') || selector.includes('@keyframes')) {
				merged.set(`${settings.declaration}\0${unique++}`, { selector, declaration: settings.declaration });
				continue;
			}
			const previous = merged.get(settings.declaration);
			merged.set(settings.declaration, { declaration: settings.declaration, selector: previous?.selector ? `${previous.selector}, ${selector}` : selector });
		}
		let media_query_output = '';
		for (const settings of merged.values()) media_query_output += `\n${wrap_into_media_query ? '\t' : ''}${settings.selector} { ${settings.declaration} }`;
		// Wrap all non-general settings into media query.
		if (wrap_into_media_query && media_query_output !== '') media_query_output = `\n\n${media_query} {${media_query_output}\n}`;
		output += media_query_output;
	}
	return output;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::generate_declaration 4.27.6
export function generate_declaration(css_property: string | string[], value = '', important = false, additional_css = ''): string {
	const important_tag = important ? ' !important' : '';
	return (Array.isArray(css_property) ? css_property : [css_property])
		.map(property => `${esc_attr(property)}: ${esc_attr(value)}${esc_attr(important_tag)};${esc_attr(additional_css)}`).join('');
}

export type GenerateStylesArgs = {
	render_slug: string; base_attr_name: string; css_property?: string | string[]; selector?: string; important?: boolean | ('responsive' | 'hover' | 'sticky')[]; additional_css?: string;
	type?: string; priority?: number | string; responsive?: boolean; hover?: boolean; sticky?: boolean; utility_arg?: string;
	processor?: StyleProcessorName; processor_declaration_format?: string; selector_wrapper?: string;
	hover_selector?: string; hover_pseudo_selector_location?: string; sticky_pseudo_selector_location?: string; is_sticky_module?: boolean | null;
};

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::generate_styles 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_is_style_processor_allowed 4.27.6
// (one processor for the three option types: no responsive_processor / hover_processor / sticky_processor of their own, which
// no ported module passes; the processors are ET_Builder_Module_Helper_Style_Processor's, allowed)
export async function generate_styles(wp: WP, el: Element, args: GenerateStylesArgs): Promise<void> {
	const a = { selector: '%%order_class%%', important: false, additional_css: '', type: '', priority: '', responsive: true, hover: true, css_property: '',
		hover_selector: '', hover_pseudo_selector_location: 'order_class', sticky: true, sticky_pseudo_selector_location: 'order_class', is_sticky_module: el.is_sticky_module as boolean | null,
		processor_declaration_format: '', utility_arg: '', ...args };
	const processor = a.processor ? STYLE_PROCESSORS[a.processor] : undefined;
	// (important: for every option type, or the option types listed)
	const important_for = (option_type: 'responsive' | 'hover' | 'sticky') => (Array.isArray(a.important) ? a.important.includes(option_type) : a.important);
	const processor_args: ProcessorArgs = { ...a, important: Array.isArray(a.important) ? a.important.length > 0 : a.important, attrs: el.props };
	// Responsive Options.
	if (a.responsive) {
		const values = get_property_values(el.props, a.base_attr_name);
		if (processor) {
			await processor(wp, a.selector, values, processor_args, 'responsive');
		} else {
			// Append important tag to responsive's additional css.
			const additional_css = important_for('responsive') ? ` !important;${a.additional_css}` : `; ${a.additional_css}`;
			generate_responsive_css(wp, values, a.selector, a.css_property, a.render_slug, additional_css, a.type, a.priority);
		}
	}
	// Hover Option.
	if (a.hover) {
		const hover_value = hover_options.get_value(a.base_attr_name, el.props);
		const hover_selector = a.hover_selector !== '' ? a.hover_selector
			: a.hover_pseudo_selector_location === 'order_class' ? hover_options.add_hover_to_order_class(a.selector) : hover_options.add_hover_to_selectors(a.selector);
		if (processor) await processor(wp, hover_selector, hover_value, processor_args, 'hover');
		else if (!php_empty_value(hover_value)) set_style(wp, a.render_slug, { selector: hover_selector, declaration: generate_declaration(a.css_property, hover_value!, important_for('hover'), a.additional_css) });
	}
	// Sticky Option.
	if (a.sticky) {
		const sticky_value = sticky_options.get_value(a.base_attr_name, el.props);
		// If generate_styles() is called multiple times, check for it once then pass it down as param to skip sticky module check on
		// this method level.
		const is_sticky_module = a.is_sticky_module === null || a.is_sticky_module === undefined ? sticky_options.is_sticky_module(el.props, is_inside_sticky_module(wp)) : a.is_sticky_module;
		// Generate sticky selector.
		const sticky_selector = a.sticky_pseudo_selector_location === 'order_class' ? sticky_options.add_sticky_to_order_class(a.selector, is_sticky_module) : sticky_options.add_sticky_to_selectors(a.selector, is_sticky_module);
		if (processor) await processor(wp, sticky_selector as string, sticky_value, processor_args, 'sticky');
		else if (!php_empty_value(sticky_value)) set_style(wp, a.render_slug, { selector: sticky_selector as string, declaration: generate_declaration(a.css_property, sticky_value!, important_for('sticky'), a.additional_css) });
	}
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::generate_responsive_hover_style 4.27.6
export function generate_responsive_hover_style(wp: WP, el: Element, option: string, selector: string, css_prop: string) {
	const values = get_property_values(el.props, option);
	const hover_value = hover_options.get_value(option, el.props);
	generate_responsive_css(wp, values, selector, css_prop, el.slug, '', 'color');
	if (hover_value) set_style(wp, el.slug, { selector: hover_options.add_hover_to_selectors(selector), declaration: `${css_prop}: ${hover_value};` });
}

// ---- The design settings (process_additional_options) ----

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_additional_options 4.27.6
// (each advanced field group in Divi's order; the classnames the other module ended with, for _render)
async function process_additional_options(wp: WP, el: Element, function_name: string): Promise<string[]> {
	// Another module's callback (et_pb_toggle rendering et_pb_accordion_item): that module ($module) processes most groups, with
	// its props and classnames copied and its own style priority (a child module's is 11); the rest stay $this's.
	let module = el;
	const other = function_name && function_name !== el.slug ? module_definition(function_name) : undefined;
	if (other) module = { ...el, props: { ...el.props }, classname: [...el.classname], style_priority: DEFAULT_PRIORITY + (other.type === 'child' ? 1 : 0) };
	const definition = element_definition(el, function_name);
	if (!definition || definition.advanced_fields === (false as unknown)) return other ? module.classname : [];
	await process_advanced_fonts_options(wp, module, function_name);
	process_text_shadow(wp, el, function_name, definition);
	await process_advanced_background_options(wp, module, function_name, definition);
	process_advanced_text_options(wp, module, function_name, definition);
	process_advanced_borders_options(wp, module, function_name, definition);
	process_advanced_filter_options(wp, module, function_name, definition);
	process_height_options(wp, module, function_name, definition);
	process_overflow_options(wp, module, function_name, definition);
	process_advanced_custom_margin_options(wp, module, function_name, definition);
	process_max_width_options(wp, module, function_name, definition);
	await process_advanced_button_options(wp, module, function_name, definition);
	process_advanced_form_field_options(wp, module, function_name, definition);
	process_box_shadow(wp, el, function_name, definition);
	process_position(wp, el, function_name, definition);
	process_transform(wp, el, function_name, definition);
	process_margin_padding_advanced_css(wp, el, function_name, definition);
	process_hover_transitions(wp, el, function_name);
	return other ? module.classname : [];
}

// The settings the generic processors above print (any value, any variant): text shadows, borders, filters (not a module's own
// image filters, child_*), sizing, overflow, spacing, widths and alignment, box shadows, position, transforms, transitions.
port_setting(name => /_?text_shadow_(style|horizontal_length|vertical_length|blur_strength|color)$/.test(name)
	|| /^border_(radii|width|style|color)(_all|_top|_right|_bottom|_left)?(_[a-z_]+)?$/.test(name) && !name.startsWith('border_radii_')
	|| /^border_radii(_[a-z_]+)?$/.test(name)
	|| /^(filter_(hue_rotate|saturate|brightness|contrast|invert|sepia|opacity|blur)|mix_blend_mode)$/.test(name)
	|| /^(inner_)?(height|min_height|max_height|width|max_width|module_alignment)$/.test(name)
	|| name === 'overflow-x' || name === 'overflow-y' || name === 'custom_margin' || name === 'custom_padding'
	|| /^box_shadow_(style|horizontal|vertical|blur|spread|color|position)(_[a-z_]+)?$/.test(name)
	|| /^(z_index|positioning|position_origin_[afr]|vertical_offset|horizontal_offset)$/.test(name)
	|| /^transform_(scale|translate|rotate|skew|origin|styles)$/.test(name)
	|| /^hover_transition_(duration|delay|speed_curve)$/.test(name));

// The text orientation get_text_orientation_classname() (et_pb_text_align_center-tablet) and process_advanced_text_options()
// print, per device; and the background layout get_background_layout_class() and get_background_layout_attrs() print, per
// device, on hover and sticky (module/helpers/BackgroundLayout.ts).
port_setting(name => name === 'text_orientation' || name === 'background_layout');

// The icons the modules' render() prints (any value, any variant: generate_styles() and its icon processor, an overlay's
// data-icon attributes): the toggles' open and closed icons, the quote and play icons, the overlays' hover icons; and the
// overlay's icon color and background color of the modules that print it themselves.
port_setting((name, _field, slug) => (slug === 'et_pb_accordion' && name === 'toggle_icon')
	|| ((slug === 'et_pb_toggle' || slug === 'et_pb_accordion_item') && ['toggle_icon', 'open_toggle_icon'].includes(name))
	|| (['et_pb_testimonial', 'et_pb_video', 'et_pb_video_slider', 'et_pb_video_slider_item'].includes(slug) && name === 'font_icon')
	|| (['et_pb_gallery', 'et_pb_portfolio', 'et_pb_filterable_portfolio', 'et_pb_fullwidth_portfolio'].includes(slug) && name === 'hover_icon')
	|| (['et_pb_image', 'et_pb_fullwidth_image', 'et_pb_blog'].includes(slug) && ['overlay_icon_color', 'hover_overlay_color', 'hover_icon'].includes(name)));

// The menu modules' icon sizes (apply_icon_styles: one CSS property).
port_setting((name, _field, slug) => (slug === 'et_pb_menu' || slug === 'et_pb_fullwidth_menu') && /^(menu|search|cart)_icon_font_size$/.test(name));

// The icon sizes the modules' render() passes generate_styles() with an icon size processor (StyleProcessor.ts): the toggles'
// (process_toggle_title_icon_font_size), the quote and play icons' (process_overlay_icon_font_size), the social media icons'
// (process_social_media_icon_font_size); the Person's social icons print theirs as one CSS property.
const ICON_FONT_SIZE_MODULES = ['et_pb_accordion', 'et_pb_toggle', 'et_pb_accordion_item', 'et_pb_testimonial', 'et_pb_video', 'et_pb_video_slider', 'et_pb_video_slider_item',
	'et_pb_social_media_follow', 'et_pb_social_media_follow_network', 'et_pb_team_member'];
port_setting((name, _field, slug) => ICON_FONT_SIZE_MODULES.includes(slug) && /^(open_)?(use_icon_font_size|icon_font_size)$/.test(name) && (slug === 'et_pb_toggle' || !name.startsWith('open_')));

// The background settings get_background_style() prints: color, gradient, image, pattern, mask, their tabs' toggles and the
// background's own responsive / hover / sticky toggles; and the parallax image and video elements get_parallax_image_background()
// and video_background() print (their tabs' toggles, the video's size, pause and player settings).
port_setting(name => name === 'background' || name === 'use_background_color' || name === 'use_background_color_gradient'
	|| /^background_(color|image|size|image_width|image_height|position|horizontal_offset|vertical_offset|repeat|blend)$/.test(name)
	|| /^background_enable_(color|image|pattern_style|mask_style)$/.test(name)
	|| /^background_color_gradient_(repeat|type|direction|direction_radial|stops|unit|overlays_image|start|end|start_position|end_position)$/.test(name)
	|| /^background_pattern_(style|color|transform|size|width|height|repeat_origin|horizontal_offset|vertical_offset|repeat|blend_mode)$/.test(name)
	|| /^background_mask_(style|color|transform|aspect_ratio|size|width|height|position|horizontal_offset|vertical_offset|blend_mode)$/.test(name)
	|| name === 'parallax' || name === 'parallax_method' || name === 'allow_player_pause'
	|| /^background_(enable_video_mp4|enable_video_webm|video_mp4|video_webm|video_width|video_height|video_pause_outside_viewport)$/.test(name));

// The button settings process_advanced_button_options() and render_button() print: per button of the module (its advanced
// fields' button groups), the custom styles toggle, text, border, font, icon and alignment settings, the background (no
// video, pattern or mask), the rel values and the button's own margin and padding (process_margin_padding_advanced_css).
const BUTTON_SETTING = /^(text_size|text_color|border_width|border_color|border_radius|letter_spacing|font|use_icon|icon|icon_color|icon_placement|on_hover|alignment|rel|custom_margin|custom_padding|bg_.+)$/;
port_setting((name, _field, slug) => {
	const buttons = module_definition(slug)?.advanced_fields.button;
	if (!buttons || typeof buttons !== 'object') return false;
	return Object.keys(buttons).some(option_name => name === `custom_${option_name}` || (name.startsWith(`${option_name}_`) && BUTTON_SETTING.test(name.slice(option_name.length + 1))));
});

// The form field settings process_advanced_form_field_options() and the margin / padding processor print: per form field group
// of the module, the (focus) background and text colors and the field's margin and padding.
const FORM_FIELD_SETTING = /^((focus_|alternating_)?background_color|(focus_)?text_color|custom_margin|custom_padding)$/;
port_setting((name, _field, slug) => {
	const form_fields = module_definition(slug)?.advanced_fields.form_field;
	if (!form_fields || typeof form_fields !== 'object') return false;
	return Object.keys(form_fields).some(option_name => name.startsWith(`${option_name}_`) && FORM_FIELD_SETTING.test(name.slice(option_name.length + 1)));
});

// The image / icon margin and padding the margin / padding processor prints (process_advanced_css: per image_icon group of the
// module, as the Blurb's image_icon_custom_margin).
port_setting((name, _field, slug) => {
	const image_icons = module_definition(slug)?.advanced_fields.image_icon;
	if (!image_icons || typeof image_icons !== 'object') return false;
	return Object.keys(image_icons).some(option_name => name === `${option_name}_custom_margin` || name === `${option_name}_custom_padding`);
});

// The settings _render() prints after the module's design: the user's id and classes, the animation (et_animation_data), the
// link options (et_link_options_data), hiding per device and the custom CSS fields (not the free form CSS).
port_setting(name => /^(module_id|module_class|disabled_on|link_option_url|link_option_url_new_window)$/.test(name)
	|| /^animation_(style|repeat|direction|duration|delay|intensity_[a-z]+|starting_opacity|speed_curve)$/.test(name)
	|| (name.startsWith('custom_css_') && name !== 'custom_css_free_form'));

// The sticky settings process_sticky() passes Divi's sticky script; with them, every setting's sticky value prints (__sticky).
port_setting(name => /^sticky_(position|offset_top|offset_bottom|limit_top|limit_bottom|offset_surrounding|transition)$/.test(name));

// The scroll effects process_scroll_effects() passes Divi's motion script (et_pb_motion_elements): each effect, its trigger and
// grid motion.
port_setting(name => /^scroll_(vertical_motion|horizontal_motion|fade|scaling|rotating|blur)(_enable)?$/.test(name)
	|| ['motion_trigger_start', 'motion_trigger_end', 'enable_grid_motion'].includes(name));

// The widths of a module's extra sizing groups (advanced_fields['max_width']['extra']: the Slider's content width and max width),
// process_max_width_options() prints them as the module's own.
port_setting((name, _field, slug) => {
	const extra = (module_definition(slug)?.advanced_fields.max_width as { extra?: Record<string, unknown> } | undefined)?.extra;
	if (!extra || typeof extra !== 'object') return false;
	return Object.keys(extra).some(prefix => name === `${prefix}_width` || name === `${prefix}_max_width`);
});

// The slider modules' overlay, text overlay radius and navigation colors (the Sliders pass their own to their slides, which
// print them; the Post Sliders print their own).
const SLIDER_OVERLAY_SETTINGS = ['bg_overlay_color', 'text_overlay_color', 'text_border_radius', 'arrows_custom_color', 'dot_nav_custom_color'];
port_setting((name, _field, slug) => ['et_pb_slider', 'et_pb_fullwidth_slider', 'et_pb_slide', 'et_pb_post_slider', 'et_pb_fullwidth_post_slider'].includes(slug) && SLIDER_OVERLAY_SETTINGS.includes(name));

// The module whose settings an element's processing reads: the render slug's (another module's callback renders with that
// module's advanced fields, as process_additional_options() swaps $module), else the element's own.
export const element_definition = (el: Element, function_name: string): ModuleDefinition | undefined => module_definition(function_name) ?? module_definition(el.slug);
// PHP's empty() and intval() for setting values.
const php_empty_value = (v: unknown) => v === undefined || v === null || v === '' || v === '0' || v === false || (Array.isArray(v) && !v.length);
export const php_intval = (v: unknown) => { const m = /^\s*([+-]?\d+)/.exec(String(v ?? '')); return m ? Number(m[1]) : 0; };
const rtrim = (s: string) => s.replace(/[ \t\n\r\0\x0B]+$/, '');
const php_trim = (s: string) => s.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
// et_()->array_get( $array, 'a.b', $default ) on an advanced field's settings.
const array_get = (o: unknown, path: string, default_value: unknown = undefined): unknown => {
	let v: unknown = o;
	for (const key of path.split('.')) { if (!v || typeof v !== 'object' || !(key in (v as object))) return default_value; v = (v as Record<string, unknown>)[key]; }
	return v ?? default_value;
};
const field_default = (definition: ModuleDefinition, name: string): string | undefined => {
	const d = definition.fields[name]?.default;
	return d === undefined || d === null ? undefined : String(d);
};

// The font option slugs (desktop, tablet and phone values, and the responsive toggles).
const FONT_BASE_SLUGS = ['font', 'font_size', 'text_color', 'letter_spacing', 'line_height', 'text_align'];
const FONT_MOBILE_SLUGS = ['font_tablet', 'font_phone', 'font_size_tablet', 'font_size_phone', 'text_color_tablet', 'text_color_phone', 'line_height_tablet', 'line_height_phone',
	'letter_spacing_tablet', 'letter_spacing_phone', 'text_align_tablet', 'text_align_phone'];
const FONT_SLUGS = [...FONT_BASE_SLUGS, ...FONT_MOBILE_SLUGS, 'font_last_edited', 'text_color_last_edited', 'font_size_last_edited', 'line_height_last_edited', 'letter_spacing_last_edited', 'text_align_last_edited'];

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::font_options_are_used 4.27.6
const font_options_are_used = (props: Record<string, string>, slugs: string[]) => Object.entries(props).some(([attr, value]) => !!value && value !== '0'
	&& slugs.some(slug => attr.includes(`_${slug}`) || attr.includes(`${slug}_`)));

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::remove_suffix 4.27.6
const remove_suffix = (s: string, separator = '_') => s.split(separator).slice(0, -1).join(separator);

// $this->letter_spacing_fix_selectors: kept on the module class (a singleton for the page), so per module and request.
const letter_spacing_fix_lists = new WeakMap<WP, Map<string, Map<string, string>>>();
function letter_spacing_fix_selectors(wp: WP, module: string): Map<string, string> {
	let lists = letter_spacing_fix_lists.get(wp);
	if (!lists) letter_spacing_fix_lists.set(wp, lists = new Map());
	if (!lists.has(module)) lists.set(module, new Map());
	return lists.get(module)!;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::maybe_push_element_to_letter_spacing_fix_list 4.27.6
// (the list keyed by the prefixed selector itself: PHP keys it by its crc32)
function maybe_push_element_to_letter_spacing_fix_list(list: Map<string, string>, selector: string | string[], css_prefixes: string | string[], declaration: string, default_letter_spacing: string) {
	if (!php_trim(declaration).includes('letter-spacing') || php_empty_value(css_prefixes) || php_empty_value(selector)) return;
	for (const one of Array.isArray(selector) ? selector : [selector]) {
		if (php_empty_value(one)) continue;
		const css_value = declaration.replaceAll('letter-spacing', '').replace(/[^a-zA-Z0-9]/g, '');
		for (const css_prefix of Array.isArray(css_prefixes) ? css_prefixes : [css_prefixes]) {
			const selector_with_prefix = one.split(',').map(e => css_prefix + e).join(',');
			if (php_empty_value(selector_with_prefix)) continue;
			// The default value can be set in another unit than the current one ('0px' and '0em').
			const has_default = (php_intval(default_letter_spacing) === 0 && php_intval(css_value) === 0) || css_value === default_letter_spacing;
			if (!has_default) list.set(selector_with_prefix, selector_with_prefix);
			else list.delete(selector_with_prefix);
		}
	}
}

// The font settings process_advanced_fonts_options() prints: each font group's font, size, color, letter spacing, line height,
// alignment and all caps, and a list or quote group's extras (the Text module prints those itself).
port_setting((name, _field, slug) => {
	const fonts = module_definition(slug)?.advanced_fields.fonts;
	if (!fonts || typeof fonts !== 'object') return false;
	return Object.entries(fonts as Record<string, FontSettings>).some(([group, settings]) => {
		if ([...FONT_BASE_SLUGS, 'all_caps'].some(s => name === `${group}_${s}`)) return true;
		if (slug === 'et_pb_text') return false;
		const extras = settings?.sub_toggle === 'ul' || settings?.sub_toggle === 'ol' ? ['type', 'position', 'item_indent'] : settings?.sub_toggle === 'quote' ? ['border_weight', 'border_color'] : [];
		return extras.some(s => name === `${group}_${s}`);
	});
});

type FontSettings = { css?: Record<string, unknown>; hide_text_color?: boolean; hide_text_align?: boolean; use_all_caps?: boolean; sub_toggle?: string; text_color?: { old_option_ref?: string; default?: string } };

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_advanced_fonts_options 4.27.6
// (not the builder plugin: no limited_main or forced important values; the module's advanced_fields['fonts'] from the dump)
export async function process_advanced_fonts_options(wp: WP, el: Element, function_name: string) {
	const definition = element_definition(el, function_name);
	const fonts = definition?.advanced_fields.fonts;
	if (!definition || !fonts || typeof fonts !== 'object') return;
	const props = el.props;
	if (!font_options_are_used(props, FONT_SLUGS)) return;
	const main_css_element = definition.main_css_element;
	const priority = el.style_priority;
	const set = (selector: string, declaration: string, media_query?: string | false) => set_style(wp, function_name, { selector, declaration, priority, ...(media_query ? { media_query } : {}) });
	const add_sticky = (selector: string | string[]) => sticky_options.add_sticky_to_selectors(selector, el.is_sticky_module);
	const fix_list = letter_spacing_fix_selectors(wp, definition.slug);
	const font_options: Record<string, string> = {};
	let important = '';
	for (const [option_name, settings] of Object.entries(fonts as Record<string, FontSettings>)) {
		if (!settings || typeof settings !== 'object') continue;
		let style = '', hover_style = '', sticky_style = '';
		const css = (settings.css ?? {}) as Record<string, unknown>;
		const css_str = (key: string) => (typeof css[key] === 'string' ? css[key] as string : '');
		const is_important_set = css.important !== undefined && css.important !== null;
		const is_placeholder = css.placeholder !== undefined && css.placeholder !== null;
		const use_global_important = is_important_set && css.important === 'all';
		const important_options = is_important_set && Array.isArray(css.important) ? css.important as string[] : [];
		const imp = (name: string) => (important_options.includes(name) || use_global_important ? ' !important' : '');
		for (const slug of FONT_SLUGS) if (props[`${option_name}_${slug}`] !== undefined) font_options[`${option_name}_${slug}`] = props[`${option_name}_${slug}`];

		// Font.
		const field_key = `${option_name}_${FONT_BASE_SLUGS[0]}`;
		const global_setting_value = await et_global_settings_get_value(wp, get_global_setting_name(definition, field_key));
		// Add default parameter to override global setting value, just in case we need to use another default.
		const field_option_default = field_default(definition, field_key) ?? global_setting_value;
		const field_option_value = font_options[field_key] ?? '';
		if (field_option_value !== '' || php_empty_value(global_setting_value)) {
			important = imp('font');
			const font_styles = await et_builder_set_element_font(wp, field_option_value, important !== '', field_option_default === false ? false : String(field_option_default));
			// Get font custom breakpoint if needed on desktop.
			const breakpoint = get_breakpoint_by_font_value(font_options, field_key);
			if (css.font !== undefined || breakpoint !== '') set(get_font_selector(settings, main_css_element), rtrim(font_styles), breakpoint ? get_media_query(breakpoint) : undefined);
			else style += font_styles;
		}

		// Font size.
		const size_option_name = `${option_name}_${FONT_BASE_SLUGS[1]}`;
		const default_size = field_default(definition, size_option_name) ?? '';
		let size_option_value = '';
		if (font_options[size_option_name] !== undefined && !['', 'px', default_size].includes(php_trim(font_options[size_option_name]))) {
			important = imp('size');
			size_option_value = et_builder_process_range_value(font_options[size_option_name]);
			style += `font-size: ${esc_html(size_option_value)}${esc_html(important)}; `;
		}
		const size_hover = php_trim(hover_options.get_value(size_option_name, props, '') ?? '');
		if (!['', 'px', size_option_value].includes(size_hover)) {
			important = imp('size');
			hover_style += `font-size: ${esc_html(et_builder_process_range_value(size_hover))}${esc_html(important)}; `;
		}
		const size_sticky = php_trim(sticky_options.get_value(size_option_name, props, '') ?? '');
		if (!['', 'px', size_option_value].includes(size_sticky)) {
			important = imp('size');
			sticky_style += `font-size: ${esc_html(et_builder_process_range_value(size_sticky))}${esc_html(important)}; `;
		}

		// Text color.
		const text_color_option_name = `${option_name}_${FONT_BASE_SLUGS[2]}`;
		const color_selector = css_str('color');
		const hide_text_color = settings.hide_text_color === true;
		// handle the value from old option.
		const old_option_ref = settings.text_color?.old_option_ref ?? '';
		const old_option_val = old_option_ref !== '' ? props[old_option_ref] ?? '' : '';
		const default_value = old_option_val !== '' && settings.text_color?.default !== undefined ? settings.text_color.default : '';
		if (font_options[text_color_option_name] !== undefined && font_options[text_color_option_name] !== '' && !hide_text_color) {
			important = ' !important';
			if (default_value !== font_options[text_color_option_name]) {
				const declaration = `color: ${esc_html(font_options[text_color_option_name])}${esc_html(important)};`;
				if (color_selector !== '') set(color_selector, declaration);
				else style += `${declaration} `;
			}
		}
		const text_color_hover = hover_options.get_value(text_color_option_name, props);
		const hover_has_text_color = default_value !== text_color_hover && !php_empty_value(text_color_hover) && !hide_text_color;
		const hover_text_color_selector = array_get(settings, 'css.color_hover', hover_options.add_hover_to_selectors(color_selector)) as string;
		if (hover_has_text_color) {
			important = ' !important';
			const declaration = `color: ${esc_html(text_color_hover!)}${esc_html(important)};`;
			if (color_selector !== '') set(hover_text_color_selector, declaration);
			else hover_style += `${declaration} `;
		}
		const text_color_sticky = sticky_options.get_value(text_color_option_name, props);
		if (default_value !== text_color_sticky && !php_empty_value(text_color_sticky) && !hide_text_color) {
			important = ' !important';
			const declaration = `color: ${esc_html(text_color_sticky!)}${esc_html(important)};`;
			if (color_selector !== '') {
				set(array_get(settings, 'css.color_sticky', add_sticky(color_selector)) as string, declaration);
				// Add hover style in sticky state.
				if (hover_has_text_color) set(add_sticky(hover_text_color_selector), `color: ${esc_html(text_color_hover!)}${esc_html(important)};`);
			} else sticky_style += `${declaration} `;
		}

		// Letter spacing.
		const letter_spacing_option_name = `${option_name}_${FONT_BASE_SLUGS[3]}`;
		const default_letter_spacing = field_default(definition, letter_spacing_option_name) ?? '';
		const letter_spacing_selector = css_str('letter_spacing');
		let letter_spacing_value = '';
		if (font_options[letter_spacing_option_name] !== undefined && !['', 'px', default_letter_spacing].includes(php_trim(font_options[letter_spacing_option_name]))) {
			important = imp('letter-spacing');
			letter_spacing_value = et_builder_process_range_value(font_options[letter_spacing_option_name], 'letter_spacing');
			style += `letter-spacing: ${esc_html(letter_spacing_value)}${esc_html(important)}; `;
			if (letter_spacing_selector !== '') set(letter_spacing_selector, `letter-spacing: ${esc_html(letter_spacing_value)}${esc_html(important)};`);
		}
		const letter_spacing_hover = php_trim(hover_options.get_value(letter_spacing_option_name, props, '') ?? '');
		const hover_has_letter_spacing = !['', 'px', letter_spacing_value].includes(letter_spacing_hover);
		const hover_letter_spacing_selector = css_str('letter_spacing_hover');
		if (hover_has_letter_spacing) {
			important = imp('letter-spacing');
			if (hover_options.is_enabled(letter_spacing_option_name, props)) {
				const declaration = `letter-spacing: ${esc_html(et_builder_process_range_value(letter_spacing_hover))}${esc_html(important)};`;
				if (hover_letter_spacing_selector !== '') set(hover_letter_spacing_selector, declaration);
				else hover_style += `${declaration} `;
			}
			if (css.letter_spacing !== undefined && hover_options.is_enabled(letter_spacing_option_name, props) && default_letter_spacing !== letter_spacing_hover && css.color !== undefined) {
				// (Divi prints the hover letter spacing as a color here)
				set(array_get(settings, 'css.letter_spacing_hover', hover_options.add_hover_to_selectors(letter_spacing_selector)) as string, `color: ${esc_html(letter_spacing_hover)}${esc_html(important)};`);
			}
		}
		const letter_spacing_sticky = php_trim(sticky_options.get_value(letter_spacing_option_name, props, '') ?? '');
		if (!['', 'px', letter_spacing_value].includes(letter_spacing_sticky)) {
			important = imp('letter-spacing');
			if (sticky_options.is_enabled(letter_spacing_option_name, props)) {
				const declaration = `letter-spacing: ${esc_html(et_builder_process_range_value(letter_spacing_sticky))}${esc_html(important)};`;
				if (css.letter_spacing_sticky !== undefined) {
					set(css.letter_spacing_sticky as string, declaration);
					// Add hover style in sticky state.
					if (hover_has_letter_spacing && hover_letter_spacing_selector !== '') set(add_sticky(hover_letter_spacing_selector), `letter-spacing: ${esc_html(et_builder_process_range_value(letter_spacing_hover))}${esc_html(important)};`);
				} else sticky_style += `${declaration} `;
			}
			if (css.letter_spacing !== undefined && sticky_options.is_enabled(letter_spacing_option_name, props) && default_letter_spacing !== letter_spacing_sticky && css.color !== undefined) {
				set(array_get(settings, 'css.letter_spacing_sticky', add_sticky(letter_spacing_selector)) as string, `color: ${esc_html(letter_spacing_sticky)}${esc_html(important)};`);
			}
		}

		// Line height.
		const line_height_option_name = `${option_name}_${FONT_BASE_SLUGS[4]}`;
		const line_height_selector = css_str('line_height');
		let line_height_value = '';
		if (font_options[line_height_option_name] !== undefined) {
			const default_line_height = field_default(definition, line_height_option_name) ?? '';
			if (!['', 'px', default_line_height].includes(php_trim(font_options[line_height_option_name]))) {
				important = imp('line-height');
				line_height_value = et_builder_process_range_value(font_options[line_height_option_name], 'line_height');
				style += `line-height: ${esc_html(line_height_value)}${esc_html(important)}; `;
				if (css.line_height !== undefined) set(css.line_height as string, `line-height: ${esc_html(line_height_value)}${esc_html(important)};`);
			}
		}
		const line_height_hover = php_trim(hover_options.get_value(line_height_option_name, props, '') ?? '');
		const hover_has_line_height = !['', 'px', line_height_value].includes(line_height_hover);
		const hover_line_height_selector = array_get(settings, 'css.line_height_hover', hover_options.add_hover_to_selectors(line_height_selector)) as string;
		if (hover_has_line_height) {
			important = imp('line-height');
			if (hover_options.is_enabled(line_height_option_name, props)) hover_style += `line-height: ${esc_html(et_builder_process_range_value(line_height_hover, 'line_height'))}${esc_html(important)}; `;
			if (line_height_selector !== '' && hover_options.is_enabled(line_height_option_name, props) && css.color !== undefined) {
				set(hover_line_height_selector, `line-height: ${esc_html(line_height_hover)}${esc_html(important)};`);
			}
		}
		const line_height_sticky = php_trim(sticky_options.get_value(line_height_option_name, props, '') ?? '');
		if (!['', 'px', line_height_value].includes(line_height_sticky)) {
			important = imp('line-height');
			if (sticky_options.is_enabled(line_height_option_name, props)) sticky_style += `line-height: ${esc_html(et_builder_process_range_value(line_height_sticky, 'line_height'))}${esc_html(important)}; `;
			if (line_height_selector !== '' && sticky_options.is_enabled(line_height_option_name, props) && css.color !== undefined) {
				set(array_get(settings, 'css.line_height_sticky', add_sticky(line_height_selector)) as string, `line-height: ${esc_html(line_height_sticky)}${esc_html(important)};`);
				// Add hover style in sticky state.
				if (hover_has_line_height) set(add_sticky(hover_line_height_selector), `line-height: ${esc_html(line_height_hover)}${esc_html(important)};`);
			}
		}

		// Text align.
		const text_align_option_name = `${option_name}_${FONT_BASE_SLUGS[5]}`;
		const hide_text_align = !!array_get(settings, 'hide_text_align', false);
		if (font_options[text_align_option_name] !== undefined && font_options[text_align_option_name] !== '' && !hide_text_align) {
			important = imp('text-align');
			const text_align = et_pb_get_alignment(font_options[text_align_option_name]);
			const declaration = `text-align: ${esc_html(text_align)}${esc_html(important)};`;
			if (css.text_align !== undefined) set(css.text_align as string, declaration);
			else style += `${declaration} `;
		}

		if (settings.use_all_caps && props[`${option_name}_all_caps`] === 'on') {
			important = imp('all_caps');
			style += `text-transform: uppercase${esc_html(important)}; `;
		}

		// apply both default and hover styles.
		for (const state of ['default', 'hover', 'sticky'] as const) {
			const is_hover = state === 'hover', is_sticky = state === 'sticky';
			const current = is_hover ? hover_style : is_sticky ? sticky_style : style;
			if (current === '') continue;
			const css_element = !php_empty_value(css.main) ? css.main as string | string[] : main_css_element;
			// $css_element might be an array, for example to apply the css for placeholders.
			for (let selector of Array.isArray(css_element) ? css_element : [css_element]) {
				const hover_selector = array_get(settings, 'css.hover', hover_options.add_hover_to_selectors(selector)) as string;
				if (is_hover) selector = hover_selector;
				if (is_sticky) {
					selector = array_get(settings, 'css.sticky', add_sticky(selector)) as string;
					// Add hover style in sticky state.
					if (hover_style !== '' && hover_selector !== '') set(add_sticky(hover_selector), rtrim(hover_style));
				}
				set(selector, rtrim(current));
				maybe_push_element_to_letter_spacing_fix_list(fix_list, selector, ['body.safari ', 'body.iphone ', 'body.uiwebview '], rtrim(current), default_letter_spacing);
				if (is_placeholder && !Array.isArray(css_element)) {
					for (const pseudo of ['::-webkit-input-placeholder', '::-moz-placeholder', '::-ms-input-placeholder']) {
						set(is_hover ? hover_options.add_hover_to_order_class(selector + pseudo) : selector + pseudo, rtrim(current));
					}
				}
			}
		}

		// process mobile options.
		for (const mobile_option of FONT_MOBILE_SLUGS) {
			const current_option_name = `${option_name}_${mobile_option}`;
			if (font_options[current_option_name] === undefined || font_options[current_option_name] === '') continue;
			const current_desktop_option = remove_suffix(mobile_option);
			const current_last_edited = font_options[`${option_name}_${current_desktop_option}_last_edited`] ?? '';
			// Don't print mobile styles if responsive UI isn't toggled on.
			if (!get_responsive_status(current_last_edited)) continue;
			const current_media_query = mobile_option.includes('phone') ? 'max_width_767' : 'max_width_980';
			const main_option_name = mobile_option.replace('_tablet', '').replace('_phone', '');
			// 1. Generate CSS property.
			const css_property = main_option_name === 'text_color' ? 'color' : main_option_name.replaceAll('_', '-');
			// 2. Custom important (text color is important on tablet and phone).
			important = main_option_name === 'text_color' ? ' !important' : imp(css_property === 'font-size' ? 'size' : css_property);
			// Allow specific selector tablet and mobile, simply add _tablet or _phone suffix.
			let selector: string | string[];
			if (css[mobile_option] !== undefined && css[mobile_option] !== '') selector = css[mobile_option] as string;
			else if (main_option_name === 'text_color' && !php_empty_value(css.color)) selector = css.color as string;
			else if (css[main_option_name] !== undefined || css.main !== undefined) selector = (css[main_option_name] ?? css.main) as string | string[];
			else selector = main_css_element;
			// 3. Process value based on property name.
			let processed_value = font_options[current_option_name];
			if (['font_size', 'line_height', 'letter_spacing'].includes(main_option_name)) processed_value = et_builder_process_range_value(font_options[current_option_name]);
			// 4. Declare CSS property, value, and important status.
			let declaration: string;
			if (main_option_name === 'font') {
				const global_font_value = await et_global_settings_get_value(wp, get_global_setting_name(definition, current_option_name));
				declaration = await et_builder_set_element_font(wp, processed_value, important !== '', global_font_value);
				// Reset font style: a font option group can inherit its style from another one.
				declaration += et_builder_set_reset_font_style(processed_value, get_default_value(props, current_option_name), important !== '');
			} else {
				declaration = `${esc_html(css_property)}: ${esc_html(processed_value)}${esc_html(important)};`;
			}
			const media_query = get_media_query(current_media_query);
			if (Array.isArray(selector)) {
				for (const item of selector) set(item, declaration, media_query);
				continue;
			}
			set(selector, declaration, media_query);
			if (!php_empty_value(selector) && (mobile_option === 'letter_spacing_phone' || mobile_option === 'letter_spacing_tablet')) {
				maybe_push_element_to_letter_spacing_fix_list(fix_list, selector, mobile_option === 'letter_spacing_phone' ? 'body.iphone ' : 'body.uiwebview ', declaration, default_letter_spacing);
			}
			if (is_placeholder) for (const pseudo of ['::-webkit-input-placeholder', '::-moz-placeholder', '::-ms-input-placeholder']) set(selector + pseudo, declaration, media_query);
		}

		// The Text module prints its lists and quotes itself.
		if (function_name === 'et_pb_text') continue;
		const sub_toggle = settings.sub_toggle ?? '';
		const sub_toggle_selector = css.main !== undefined ? css.main as string : '';
		const responsive_values = (name: string, tablet_name: string, phone_name: string) => {
			const responsive = is_responsive_enabled(props, name);
			return { desktop: esc_html(get_any_value(props, name)), tablet: responsive ? esc_html(get_any_value(props, tablet_name)) : '', phone: responsive ? esc_html(get_any_value(props, phone_name)) : '' };
		};
		if (sub_toggle === 'ul' || sub_toggle === 'ol') {
			const list_selector = sub_toggle_selector !== '' ? sub_toggle_selector : `${main_css_element} ${sub_toggle}`;
			// Option ul / ol type (Divi reads the tablet value for the phone too).
			const list_type_name = `${option_name}_type`;
			generate_responsive_css(wp, responsive_values(list_type_name, `${list_type_name}_tablet`, `${list_type_name}_tablet`), list_selector, 'list-style-type', function_name, ' !important;', 'select');
			const list_position_name = `${option_name}_position`;
			generate_responsive_css(wp, responsive_values(list_position_name, `${list_position_name}_tablet`, `${list_position_name}_phone`), list_selector, 'list-style-position', function_name, '', 'select');
			const list_indent_name = `${option_name}_item_indent`;
			generate_responsive_css(wp, responsive_values(list_indent_name, `${list_indent_name}_tablet`, `${list_indent_name}_phone`), array_get(settings, 'css.item_indent', list_selector) as string, 'padding-left', function_name, ' !important;');
		}
		if (sub_toggle === 'quote') {
			const quote_selector = sub_toggle_selector !== '' ? sub_toggle_selector : `${main_css_element} blockquote`;
			const border_weight_name = `${option_name}_border_weight`;
			generate_responsive_css(wp, responsive_values(border_weight_name, `${border_weight_name}_tablet`, `${border_weight_name}_phone`), quote_selector, 'border-width', function_name);
			const border_weight_hover_value = hover_options.get_value(border_weight_name, props);
			if (border_weight_hover_value && hover_options.is_enabled(border_weight_name, props)) {
				set_style(wp, function_name, { selector: `${quote_selector}:hover`, declaration: `border-width: ${esc_html(et_builder_process_range_value(border_weight_hover_value))}${esc_html(important)};` });
			}
			const border_color_name = `${option_name}_border_color`;
			generate_responsive_css(wp, responsive_values(border_color_name, `${border_color_name}_tablet`, `${border_color_name}_phone`), quote_selector, 'border-color', function_name, '', 'color');
			const border_color_hover_value = hover_options.get_value(border_color_name, props);
			if (border_color_hover_value && hover_options.is_enabled(border_color_name, props)) {
				set_style(wp, function_name, { selector: `${quote_selector}:hover`, declaration: `border-color: ${esc_html(border_color_hover_value)}${esc_html(important)};` });
			}
		}
	}
	// sets ligatures disabling for all selectors from the list $this->letter_spacing_fix_selectors.
	for (const selector_with_prefix of fix_list.values()) set(selector_with_prefix, 'font-variant-ligatures: no-common-ligatures;');
}

// ---- The other advanced field groups ----

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_text_shadow 4.27.6
function process_text_shadow(wp: WP, el: Element, function_name: string, definition: ModuleDefinition) {
	if (!text_shadow.is_used(el.props)) return;
	text_shadow.process_advanced_css(wp, el, definition, !!definition.wrapper_settings?.order_class_wrapper, function_name);
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_text_orientation 4.27.6
export function get_text_orientation(el: Element, device = 'desktop', desktop_default = ''): string {
	const text_orientation = device === 'desktop' ? el.props.text_orientation ?? '' : get_any_value(el.props, `text_orientation_${device}`, desktop_default);
	return et_pb_get_alignment(text_orientation);
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_advanced_text_options 4.27.6
function process_advanced_text_options(wp: WP, el: Element, function_name: string, definition: ModuleDefinition) {
	const text_options = definition.advanced_fields.text as { css?: Record<string, unknown> } | false | undefined;
	if (!text_options || typeof text_options !== 'object' || !text_options.css || typeof text_options.css !== 'object' || Array.isArray(text_options.css)) return;
	const text_orientation_default = field_default(definition, 'text_orientation') ?? '';
	const desktop = get_text_orientation(el);
	if (text_options.css.text_orientation === undefined || text_options.css.text_orientation === null) return;
	// Only prints styling if selector is given (the classname is the module's own business).
	generate_responsive_css(wp, {
		desktop: esc_attr(desktop !== text_orientation_default ? desktop : ''),
		tablet: esc_attr(get_text_orientation(el, 'tablet', text_orientation_default)),
		phone: esc_attr(get_text_orientation(el, 'phone', text_orientation_default)),
	}, text_options.css.text_orientation as string, 'text-align', function_name, '', 'alignment', el.style_priority);
}

type BorderSettings = { css?: Record<string, unknown>; depends_on?: string[]; depends_show_if?: string };

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_is_field_applicable 4.27.6
function is_field_applicable(el: Element, field: BorderSettings | null | undefined): boolean {
	if (!field) return true;
	const { depends_on, depends_show_if } = field;
	if (depends_on && depends_on.length && depends_show_if) return depends_on.every(attr_name => el.props[attr_name] === depends_show_if);
	return true;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_advanced_borders_options 4.27.6
// (no et_builder_process_advanced_borders_options_radii_overflow_enabled filters; official modules only: the et_pb_with_border class)
function process_advanced_borders_options(wp: WP, el: Element, function_name: string, definition: ModuleDefinition) {
	// ($this->props as shortcode_atts() made them: the rendering module's own settings and the variant attributes, not another
	// module's: an Email Optin field rendered by the contact field has no focus borders)
	const own = module_definition(el.slug)?.fields;
	const props = own ? Object.fromEntries(Object.entries(el.props).filter(([k]) => k in own || /(__hover|__hover_enabled|__sticky|__sticky_enabled|_last_edited|_tablet|_phone)$/.test(k))) : el.props;
	if (!border_field.has_any_border_attrs(wp, props)) return;
	const borders = (definition.advanced_fields.borders ?? { default: [] }) as Record<string, BorderSettings | false>;
	const main = definition.main_css_element;
	const priority = el.style_priority;
	const set = (selector: string, declaration: string, media_query?: string | false) => set_style(wp, function_name, { selector, declaration, priority, ...(media_query ? { media_query } : {}) });
	const css_main = (border: BorderSettings, key: string, fallback: string) => {
		const m = border.css?.main;
		return m && typeof m === 'object' && (m as Record<string, unknown>)[key] !== undefined ? (m as Record<string, unknown>)[key] as string : fallback;
	};
	if (borders && typeof borders === 'object') {
		for (const [border_name, raw] of Object.entries(borders)) {
			if (raw === false) continue;
			const border = (raw && typeof raw === 'object' ? raw : {}) as BorderSettings;
			if (border_name === 'fullwidth' && definition.slug === 'et_pb_blog' && el.props.fullwidth !== 'on') continue;
			if (border_name === 'fields_focus' && ['et_pb_login', 'et_pb_signup'].includes(definition.slug) && el.props.use_focus_border_color !== 'on') continue;
			// Check field visibility against its dependency.
			if (!is_field_applicable(el, border)) continue;
			const suffix = border_name === 'default' ? '' : `_${border_name}`;
			// Do not add overflow:hidden for some modules.
			let overflow: boolean | string = !['et_pb_social_media_follow', 'et_pb_social_media_follow_network', 'et_pb_menu', 'et_pb_fullwidth_menu'].includes(function_name);
			const overflow_x = !['', 'hidden'].includes(el.props['overflow-x'] ?? '');
			const overflow_y = !['', 'hidden'].includes(el.props['overflow-y'] ?? '');
			// Remove "overflow: hidden" if both overflow-x and overflow-y are set; keep the other axis hidden if one is.
			if (overflow_x && overflow_y) overflow = false;
			else if (overflow_x) overflow = 'overflow-y';
			else if (overflow_y) overflow = 'overflow-x';
			// Render border radii for all devices.
			for (const device of ['desktop', 'tablet', 'phone']) {
				set(css_main(border, 'border_radii', main), border_field.get_radii_style(definition, el.props, suffix, overflow, false, device),
					device !== 'desktop' ? get_media_query(device === 'tablet' ? 'max_width_980' : 'max_width_767') : undefined);
			}
			if (hover_options.is_enabled(`border_radii${suffix}`, el.props)) {
				let m = css_main(border, 'border_radii', (border.css?.hover as string | undefined) ?? main);
				m = border_name !== 'default' ? hover_options.add_hover_to_selectors(m) : hover_options.add_hover_to_order_class(m);
				set(css_main(border, 'border_radii_hover', m), border_field.get_radii_style(definition, el.props, suffix, overflow, true));
			}
			if (sticky_options.is_enabled(`border_radii${suffix}`, el.props)) {
				let m = css_main(border, 'border_radii', (border.css?.sticky as string | undefined) ?? main);
				m = border_name !== 'default' ? sticky_options.add_sticky_to_selectors(m, el.is_sticky_module) : sticky_options.add_sticky_to_order_class(m, el.is_sticky_module);
				set(css_main(border, 'border_radii_sticky', m), border_field.get_radii_style(definition, el.props, suffix, overflow, false, 'desktop', true));
			}
			// Render border styles for all devices.
			for (const device of ['desktop', 'tablet', 'phone']) {
				set(css_main(border, 'border_styles', main), border_field.get_borders_style(wp, definition, el.props, suffix, false, device),
					device !== 'desktop' ? get_media_query(device === 'tablet' ? 'max_width_980' : 'max_width_767') : undefined);
			}
			let m = css_main(border, 'border_styles', (border.css?.hover as string | undefined) ?? main);
			m = border_name !== 'default' ? hover_options.add_hover_to_selectors(m) : hover_options.add_hover_to_order_class(m);
			set(css_main(border, 'border_styles_hover', m), border_field.get_borders_style(wp, definition, el.props, suffix, true));
			m = css_main(border, 'border_styles', (border.css?.sticky as string | undefined) ?? main);
			m = border_name !== 'default' ? sticky_options.add_sticky_to_selectors(m, el.is_sticky_module) : sticky_options.add_sticky_to_order_class(m, el.is_sticky_module);
			set(css_main(border, 'border_styles_sticky', m), border_field.get_borders_style(wp, definition, el.props, suffix, false, 'desktop', true));
		}
	}
	if (border_field.needs_border_reset_class(wp, function_name, props)) add_classname(el, 'et_pb_with_border');
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::are_filters_used 4.27.6
const FILTER_KEYS: Record<string, string> = { filter_hue_rotate: '0deg', filter_saturate: '100%', filter_brightness: '100%', filter_contrast: '100%', filter_invert: '0%',
	filter_sepia: '0%', filter_opacity: '100%', filter_blur: '0px', mix_blend_mode: 'normal' };
const are_filters_used = (props: Record<string, string>) => Object.entries(props).some(([attr, value]) => !!value && value !== '0'
	&& Object.entries(FILTER_KEYS).some(([key, default_value]) => attr.includes(key) && value !== default_value));

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_advanced_filter_options 4.27.6
function process_advanced_filter_options(wp: WP, el: Element, function_name: string, definition: ModuleDefinition) {
	// Module has to explicitly set false to disable filters options.
	const filters = definition.advanced_fields.filters as { css?: { main?: string } } | false | undefined;
	if (filters === false || filters === undefined) return;
	// Needed to use custom css selectors for Filter in Icon Module.
	if (definition.slug === function_name && function_name === 'et_pb_icon' && filters && typeof filters === 'object' && filters.css?.main) {
		generate_css_filters(wp, el, function_name, '', filters.css.main);
		return;
	}
	if (!are_filters_used(el.props)) return;
	generate_css_filters(wp, el, function_name);
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_height_options 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/Sizing.php ET_Builder_Module_Helper_Sizing::get_value 4.27.6
function process_height_options(wp: WP, el: Element, function_name: string, definition: ModuleDefinition) {
	const height = definition.advanced_fields.height as Record<string, unknown> | undefined;
	if (!height || typeof height !== 'object' || Array.isArray(height) && !height) return;
	const groups: [string, Record<string, unknown>][] = [['', height], ...Object.entries((height.extra ?? {}) as Record<string, Record<string, unknown>>)];
	for (const [raw_prefix, settings] of groups) {
		const prefix = raw_prefix ? `${raw_prefix}_` : ''; // et_builder_add_prefix( $prefix, '' )
		const default_selector = array_get(settings, 'css.main', definition.main_css_element) as string;
		for (const key of ['height', 'min_height', 'max_height']) {
			if (array_get(settings, `use_${key}`, true) === false) continue;
			const slug = `${prefix}${key}`;
			const field = definition.fields[slug] as Record<string, unknown> | undefined;
			const css_props = key.replaceAll('_', '-');
			let selector = array_get(settings, `css.${key}`, default_selector) as string;
			const field_get = (k: string) => (field?.[k] === undefined || field?.[k] === null ? undefined : String(field[k]));
			const value_of = (default_value: string | undefined) => String(el.props[slug] ?? default_value ?? '');
			if (responsive_is_enabled(slug, el.props)) {
				const values: DeviceValues = {};
				for (const mode of ['desktop', 'tablet', 'phone'] as const) values[mode] = responsive_get_value(slug, el.props, mode, field_get(mode === 'desktop' ? 'default' : `default_${mode}`) ?? null) ?? '';
				generate_responsive_css(wp, values, selector, css_props, function_name);
			} else {
				const default_value = field_get('default');
				const value = value_of(default_value);
				if (value !== '' && value !== default_value) set_style(wp, function_name, { selector, declaration: `${css_props}: ${esc_attr(value)};` });
			}
			if (hover_options.is_enabled(slug, el.props)) {
				const value = value_of(field_get('default'));
				const hover_value = hover_options.get_value(slug, el.props, value) ?? '';
				selector = hover_options.add_hover_to_selectors(selector);
				if (hover_value !== '' && hover_value !== value) set_style(wp, function_name, { selector, declaration: `${css_props}: ${esc_attr(hover_value)};` });
			}
			if (sticky_options.is_enabled(slug, el.props)) {
				const value = value_of(field_get('default'));
				const sticky_value = sticky_options.get_value(slug, el.props, value) ?? '';
				selector = sticky_options.add_sticky_to_selectors(selector, el.is_sticky_module);
				if (sticky_value !== '' && value !== sticky_value) set_style(wp, function_name, { selector, declaration: `${css_props}: ${esc_attr(sticky_value)};` });
			}
		}
	}
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_overflow_options 4.27.6
export function process_overflow_options(wp: WP, el: Element, function_name: string, definition: ModuleDefinition) {
	const overflow = definition.advanced_fields.overflow;
	if (overflow !== undefined && (typeof overflow !== 'object' || overflow === null)) return; // (array_get( …, array() ): a missing group still prints)
	const selector = array_get(definition.advanced_fields, 'overflow.css.main', definition.main_css_element) as string;
	for (const field of ['overflow-x', 'overflow-y']) {
		// (the default of the generic Overflow field's controls, ET_Builder_Module_Helper_Overflow::OVERFLOW_DEFAULT, not the module's)
		generate_responsive_css(wp, get_property_values(el.props, field, ''), selector, field, function_name, '', 'overflow');
		if (hover_options.is_enabled(field, el.props)) {
			const value = hover_options.get_value(field, el.props, '') ?? '';
			if (value !== '') set_style(wp, function_name, { selector: hover_options.add_hover_to_selectors(selector), declaration: `${field}: ${esc_attr(value)};` });
		}
		if (sticky_options.is_enabled(field, el.props)) {
			const value = sticky_options.get_value(field, el.props, '') ?? '';
			if (value !== '') set_style(wp, function_name, { selector: sticky_options.add_sticky_to_selectors(selector, el.is_sticky_module), declaration: `${field}: ${esc_attr(value)};` });
		}
	}
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::generate_css_filters 4.27.6
// The filter and blend mode settings as styles (per device, hover and sticky; the Visual Builder's hover rules too), and the
// classes they add (et_pb_css_mix_blend_mode, et_pb_css_filters; a column passes the blend mode through).
// The module's image filters (a module's "Images: Add CSS Filters and Mix Blend Mode rules (if set)"): its child_ filter settings
// on its image selector, when its advanced fields have one ('' otherwise).
export function generate_image_css_filters(wp: WP, el: Element, render_slug: string): string {
	const image = element_definition(el, render_slug)?.advanced_fields.image as { css?: Record<string, unknown> } | undefined;
	if (!image || typeof image !== 'object' || !('css' in image)) return '';
	return generate_css_filters(wp, el, render_slug, 'child_', array_get(image.css, 'main', '%%order_class%%') as string);
}

export function generate_css_filters(wp: WP, el: Element, function_name: string, prefix = '', selectors: string | string[] = ['%%order_class%%']): string {
	const props = el.props;
	let selectors_prepared = Array.isArray(selectors) ? selectors : selectors.split(',');
	let additional_classes = '';
	if (!selectors_prepared.length) return additional_classes;
	const filter_keys = ['hue_rotate', 'saturate', 'brightness', 'contrast', 'invert', 'sepia', 'opacity', 'blur'];
	let filters_default: Record<string, string> = {}, filters_default_fb: Record<string, string> = {}, filters_hover: Record<string, string> = {};
	const hover_selectors: string[] = [];
	const set = (selector: string, declaration: string, media_query?: string | false) => set_style(wp, function_name, { selector, declaration, ...(media_query ? { media_query } : {}) });
	for (let suffix of ['', 'tablet', 'phone', '__hover', '__sticky']) {
		const sticky_mode = suffix === '__sticky';
		if (suffix === '__hover') selectors_prepared = selectors_prepared.map(s => hover_options.add_hover_to_selectors(s));
		if (sticky_mode) selectors_prepared = (Array.isArray(selectors) ? selectors : selectors.split(',')).map(s => sticky_options.add_sticky_to_selectors(s, el.is_sticky_module));
		// Mobile: the suffix is reset (desktop values are the defaults merged with the device's), with a media query.
		let device_suffix = '';
		let media_query: string | false = false;
		const is_mobile = suffix === 'tablet' || suffix === 'phone';
		if (is_mobile) {
			media_query = get_media_query(suffix === 'tablet' ? 'max_width_980' : 'max_width_767');
			device_suffix = `_${suffix}`;
			suffix = '';
		}
		// Some web browser glitches with filters and blend modes can be improved this way.
		const backface_visibility = 'backface-visibility:hidden;';
		const backface_visibility_added: string[] = [];
		additional_classes = '';
		let mix_blend_mode = props[`${prefix}mix_blend_mode`] ?? '';
		let filter: Record<string, string> = {};
		const filter_names: string[] = [];
		for (const key of filter_keys) {
			filter_names.push(`${prefix}filter_${key}`);
			filter[key] = props[`${prefix}filter_${key}${suffix}`] ?? '';
		}
		const is_any_filter_responsive = is_any_responsive_enabled(props, filter_names);
		const is_any_filter_hover_enabled = hover_options.is_any_hover_enabled(props, filter_names);
		// For mobile, it should return any value exist if current device value is empty.
		if (is_mobile) {
			mix_blend_mode = is_responsive_enabled(props, `${prefix}mix_blend_mode`) ? get_any_value(props, `${prefix}mix_blend_mode${suffix}`, '', true) : '';
			let filters_mobile: Record<string, string> = {};
			for (const key of Object.keys(filter)) {
				if (!is_responsive_enabled(props, `${prefix}filter_${key}`)) continue;
				filters_mobile[key] = get_any_value(props, `${prefix}filter_${key}${device_suffix}`, '', true);
			}
			// If any responsive settings active on filter settings, set desktop value as default.
			if (is_any_filter_responsive) filters_mobile = { ...filter, ...filters_mobile };
			filter = filters_mobile;
		}
		// Remove any filters with null or default values (array_filter( …, 'strlen' )).
		filter = Object.fromEntries(Object.entries(filter).filter(([, v]) => v !== ''));
		const mix_blend_mode_default = global_setting_default('all_mix_blend_mode');
		if (mix_blend_mode && mix_blend_mode !== '0' && mix_blend_mode !== mix_blend_mode_default) {
			if (!sticky_mode) {
				for (const selector of selectors_prepared) {
					set(selector, `mix-blend-mode: ${esc_html(mix_blend_mode)};${backface_visibility}`, media_query);
					backface_visibility_added.push(selector);
				}
			}
			additional_classes += ' et_pb_css_mix_blend_mode';
		} else if (function_name === 'et_pb_column') additional_classes += ' et_pb_css_mix_blend_mode_passthrough'; // Columns need to pass through.
		if (!Object.keys(filter).length) continue;
		let css_value: Record<string, string> = {};
		let css_value_fb_hover: Record<string, string> = {};
		for (const [label, raw] of Object.entries(filter)) {
			// Only for the default state a value at its default prints nothing.
			if (global_setting_default(`all_filter_${label}`) === raw && suffix !== '__hover' && !sticky_mode && !is_mobile && !(is_any_filter_responsive && is_any_filter_hover_enabled)) continue;
			if (suffix === '__hover' && !hover_options.is_enabled(`${prefix}filter_${label}${suffix}`, props)) continue;
			if (sticky_mode && !sticky_options.is_enabled(`${prefix}filter_${label}${suffix}`, props)) continue;
			const value = et_sanitize_input_unit(raw, false, 'deg');
			const label_css_format = label.replaceAll('_', '-');
			css_value[label] = esc_html(`${label_css_format}(${value})`);
			// Visual Builder hover rules (opacity and blur mess with its controls).
			if (label !== 'opacity' && label !== 'blur') css_value_fb_hover[label] = esc_html(`${label_css_format}(${value})`);
		}
		if (Object.keys(css_value).length) {
			if (suffix === '') filters_default = css_value;
			// Merge the hover filters onto the default ones so that filters with no hover value stay.
			if (suffix === '__hover') { css_value = { ...filters_default, ...css_value }; filters_hover = css_value; }
			let backface_visibility_declaration = backface_visibility;
			for (let selector of selectors_prepared) {
				backface_visibility_declaration = backface_visibility_added.includes(selector) ? '' : backface_visibility;
				// Allow custom child filter target hover selector.
				if (suffix === '__hover') {
					if (prefix === 'child_') {
						const filters = element_definition(el, function_name)?.advanced_fields.filters;
						selector = array_get(filters, 'child_filters_target.css.hover', selector) as string;
					}
					hover_selectors.push(selector);
				}
				set(selector, `filter: ${Object.values(css_value).join(' ')};${backface_visibility_declaration}`, media_query);
			}
			// Add css for hover styles in sticky state.
			if (sticky_mode && Object.keys(filters_hover).length && hover_selectors.length) {
				for (const hover_selector of hover_selectors) {
					set(sticky_options.add_sticky_to_order_class(hover_selector, el.is_sticky_module), `filter: ${Object.values(filters_hover).join(' ')};${backface_visibility_declaration}`, media_query);
				}
			}
			additional_classes += ' et_pb_css_filters';
		}
		// The Visual Builder's hover-friendly rules.
		if (Object.keys(css_value_fb_hover).length) {
			if (suffix === '') filters_default_fb = css_value_fb_hover;
			if (suffix === '__hover') css_value_fb_hover = { ...filters_default_fb, ...css_value_fb_hover };
			if (!sticky_mode) {
				for (const selector of selectors_prepared) {
					set(selector.replaceAll('%%order_class%%', 'html:not(.et_fb_edit_enabled) #et-fb-app %%order_class%%:hover'), esc_html(`filter: ${Object.values(css_value_fb_hover).join(' ')};`));
				}
			}
			additional_classes += ' et_pb_css_filters_hover';
		}
	}
	return additional_classes;
}

type MarginPaddingSettings = { use_margin?: boolean; use_padding?: boolean; css?: Record<string, unknown> };

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::custom_margin_is_used 4.27.6
const custom_margin_is_used = (props: Record<string, string>) => Object.entries(props).some(([attr, value]) => !!value && value !== '0' && (attr.includes('custom_margin') || attr.includes('custom_padding')));

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_advanced_mobile_margin_options 4.27.6
function process_advanced_mobile_margin_options(wp: WP, el: Element, function_name: string, style_mobile: Record<string, string[]>, css_element: string) {
	for (const [device, style] of Object.entries(style_mobile)) {
		if (!style.length) continue;
		const current_media_css = style.join('');
		if (current_media_css === '') continue;
		set_style(wp, function_name, { selector: css_element, declaration: rtrim(current_media_css), priority: el.style_priority, media_query: get_media_query(device === 'tablet' ? 'max_width_980' : 'max_width_767') });
	}
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_advanced_custom_margin_options 4.27.6
function process_advanced_custom_margin_options(wp: WP, el: Element, function_name: string, definition: ModuleDefinition) {
	const mp = definition.advanced_fields.margin_padding as MarginPaddingSettings | false | undefined;
	if (!mp || typeof mp !== 'object') return;
	if (!custom_margin_is_used(el.props)) return;
	const props = el.props;
	const main = definition.main_css_element;
	let style = '', style_padding = '', style_margin = '';
	const style_mobile: Record<string, string[]> = {}, style_mobile_padding: Record<string, string[]> = {}, style_mobile_margin: Record<string, string[]> = {};
	const css = (mp.css ?? {}) as Record<string, unknown>;
	const is_important_set = css.important !== undefined && css.important !== null;
	const use_global_important = is_important_set && css.important === 'all';
	const important_options = is_important_set && Array.isArray(css.important) ? css.important as string[] : [];
	const item_mappings: Record<string, number> = { top: 0, right: 1, bottom: 2, left: 3 };
	const custom_margin = mp.use_margin ? props.custom_margin ?? '' : '';
	const custom_padding = mp.use_padding ? props.custom_padding ?? '' : '';
	const mobile_of = (name: string, use: boolean | undefined) => (props[`${name}_last_edited`] !== undefined && get_responsive_status(props[`${name}_last_edited`]) && use && (props[`${name}_tablet`] !== undefined || props[`${name}_phone`] !== undefined)
		? { tablet: props[`${name}_tablet`] ?? '', phone: props[`${name}_phone`] ?? '' } : null);
	const custom_margin_mobile = mobile_of('custom_margin', mp.use_margin);
	const custom_padding_responsive_active = props.custom_padding_last_edited !== undefined && get_responsive_status(props.custom_padding_last_edited);
	const custom_padding_mobile = mobile_of('custom_padding', mp.use_padding);
	const push = (list: Record<string, string[]>, device: string, v: string) => { (list[device] ??= []).push(v); };
	if (custom_padding !== '' || custom_padding_mobile) {
		const important = important_options.includes('custom_padding') || use_global_important;
		const has_padding_selector = css.padding !== undefined && css.padding !== null;
		const padding_styling = custom_padding !== '' ? et_builder_get_element_style_css(custom_padding, 'padding', important) : '';
		if (has_padding_selector) style_padding += padding_styling;
		else style += padding_styling;
		if (custom_padding_mobile) {
			for (const [device, settings] of Object.entries(custom_padding_mobile)) {
				const padding_mobile_styling = settings !== '' ? et_builder_get_element_style_css(settings, 'padding', important) : '';
				push(has_padding_selector ? style_mobile_padding : style_mobile, device, padding_mobile_styling);
			}
		}
		// Selective Paddings: a filtered custom_padding value (10px||| for padding-top) for the side's own selector.
		const selective_paddings = Object.entries({ top: css['padding-top'], right: css['padding-right'], bottom: css['padding-bottom'], left: css['padding-left'] })
			.filter(([, v]) => v !== undefined && v !== null && v !== false && v !== '' && v !== '0') as [string, string][];
		for (const [corner, selectors] of selective_paddings) {
			const selective_padding = ['', '', '', ''];
			const key = item_mappings[corner];
			selective_padding[key] = custom_padding.split('|')[key] ?? '';
			if (selective_padding.some(v => v !== '' && v !== '0')) {
				set_style(wp, function_name, { selector: selectors, declaration: rtrim(et_builder_get_element_style_css(selective_padding.join('|'), 'padding')), priority: el.style_priority });
			}
			if (custom_padding_responsive_active && custom_padding_mobile) {
				let has_mobile = false;
				const selective_padding_mobile: Record<string, string[]> = {};
				for (const [breakpoint, value] of Object.entries(custom_padding_mobile)) {
					const sides = ['', '', '', ''];
					sides[key] = value.split('|')[key] ?? '';
					// (array_filter() keeps the side's index: et_builder_get_element_style_css() reads the values in order)
					const kept = sides.filter(v => v !== '' && v !== '0');
					if (kept.length) {
						selective_padding_mobile[breakpoint] = [et_builder_get_element_style_css(kept.join('|'), 'padding')];
						has_mobile = true;
					} else selective_padding_mobile[breakpoint] = [];
				}
				if (has_mobile) process_advanced_mobile_margin_options(wp, el, function_name, selective_padding_mobile, selectors);
			}
		}
	}
	if (custom_margin !== '' || custom_margin_mobile) {
		const important = important_options.includes('custom_margin') || use_global_important;
		const has_margin_selector = css.margin !== undefined && css.margin !== null;
		const margin_styling = custom_margin !== '' ? et_builder_get_element_style_css(custom_margin, 'margin', important) : '';
		if (has_margin_selector || el.is_sticky_module) style_margin += margin_styling;
		else style += margin_styling;
		if (custom_margin_mobile) {
			for (const [device, settings] of Object.entries(custom_margin_mobile)) {
				push(has_margin_selector || el.is_sticky_module ? style_mobile_margin : style_mobile, device, settings !== '' ? et_builder_get_element_style_css(settings, 'margin', important) : '');
			}
		}
	}
	const main_selector = !php_empty_value(css.main) ? css.main as string : main;
	if (style_padding !== '') set_style(wp, function_name, { selector: css.padding as string, declaration: rtrim(style_padding), priority: el.style_priority });
	if (style_margin !== '') set_style(wp, function_name, { selector: (css.margin ?? main) as string, declaration: rtrim(style_margin), priority: el.style_priority });
	if (style !== '') set_style(wp, function_name, { selector: main_selector, declaration: rtrim(style), priority: el.style_priority });
	if (Object.keys(style_mobile_padding).length) process_advanced_mobile_margin_options(wp, el, function_name, style_mobile_padding, css.padding as string);
	if (Object.keys(style_mobile_margin).length) process_advanced_mobile_margin_options(wp, el, function_name, style_mobile_margin, (css.margin ?? css.main ?? main) as string);
	if (Object.keys(style_mobile).length) process_advanced_mobile_margin_options(wp, el, function_name, style_mobile, main_selector);
	// Hover styles: the field's own `hover` selector, else :hover on the order class.
	const margin_padding_hover_selector = css.hover as string | undefined;
	const custom_margin_hover = hover_options.get_value('custom_margin', props, '') ?? '';
	if (custom_margin_hover !== '' && hover_options.is_enabled('custom_margin', props)) {
		set_style(wp, function_name, { selector: margin_padding_hover_selector || hover_options.add_hover_to_order_class((css.margin ?? main) as string),
			declaration: rtrim(et_builder_get_element_style_css(custom_margin_hover, 'margin', true)), priority: 20 });
	}
	const custom_padding_hover = hover_options.get_value('custom_padding', props, '') ?? '';
	if (custom_padding_hover !== '' && hover_options.is_enabled('custom_padding', props)) {
		set_style(wp, function_name, { selector: margin_padding_hover_selector || hover_options.add_hover_to_order_class((css.padding ?? main) as string),
			declaration: rtrim(et_builder_get_element_style_css(custom_padding_hover, 'padding', true)), priority: 20 });
	}
	// Sticky styles.
	const custom_margin_sticky = sticky_options.get_value('custom_margin', props, '') ?? '';
	if (custom_margin_sticky !== '' && sticky_options.is_enabled('custom_margin', props)) {
		set_style(wp, function_name, { selector: sticky_options.add_sticky_to_order_class((css.margin ?? main) as string, el.is_sticky_module),
			declaration: rtrim(et_builder_get_element_style_css(custom_margin_sticky, 'margin', true)), priority: 20 });
	}
	const custom_padding_sticky = sticky_options.get_value('custom_padding', props, '') ?? '';
	if (custom_padding_sticky !== '' && sticky_options.is_enabled('custom_padding', props)) {
		set_style(wp, function_name, { selector: sticky_options.add_sticky_to_order_class((css.padding ?? main) as string, el.is_sticky_module),
			declaration: rtrim(et_builder_get_element_style_css(custom_padding_sticky, 'padding', true)), priority: 20 });
	}
}

// self::$sticky_elements: what a sticky module passes to Divi's sticky script (its styles and sticky styles), by order class.
export const sticky_elements = (wp: WP) => (builder_state(wp).globals.sticky_elements ??= {}) as Record<string, Record<string, Record<string, unknown>>>;
// ---- Scroll effects ----

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_scroll_effects_options 4.27.6
// (each effect's resolver and default; the labels are the Visual Builder's)
const SCROLL_EFFECTS: Record<string, { resolver: string; default: string }> = {
	scroll_vertical_motion: { resolver: 'translateY', default: '0|50|50|100|4|0|-4' },
	scroll_horizontal_motion: { resolver: 'translateX', default: '0|50|50|100|4|0|-4' },
	scroll_fade: { resolver: 'opacity', default: '0|50|50|100|0|100|100' },
	scroll_scaling: { resolver: 'scale', default: '0|50|50|100|70|100|100' },
	scroll_rotating: { resolver: 'rotate', default: '0|50|50|100|90|0|0' },
	scroll_blur: { resolver: 'blur', default: '0|40|60|100|10|0|0' },
};
// $this->child_slug of the modules that have one.
const CHILD_SLUGS: Record<string, string> = {
	et_pb_accordion: 'et_pb_accordion_item', et_pb_counters: 'et_pb_counter', et_pb_contact_form: 'et_pb_contact_field', et_pb_fullwidth_map: 'et_pb_map_pin',
	et_pb_fullwidth_slider: 'et_pb_slide', et_pb_map: 'et_pb_map_pin', et_pb_pricing_tables: 'et_pb_pricing_table', et_pb_signup: 'et_pb_signup_custom_field',
	et_pb_slider: 'et_pb_slide', et_pb_social_media_follow: 'et_pb_social_media_follow_network', et_pb_tabs: 'et_pb_tab', et_pb_video_slider: 'et_pb_video_slider_item',
	et_pb_row: 'et_pb_column', et_pb_row_inner: 'et_pb_column_inner',
};
type ScrollEffectItem = Record<string, unknown>;
// self::$_scroll_effects_fields (Divi's motion script reads it: et_pb_motion_elements) and self::$parent_motion_effects.
export const scroll_effects_fields = (wp: WP) => (builder_state(wp).globals.scroll_effects_fields ??= { desktop: [], tablet: [], phone: [] }) as Record<'desktop' | 'tablet' | 'phone', ScrollEffectItem[]>;
const parent_motion_state = (wp: WP) => builder_state(wp).globals as { parent_motion_effects?: Record<string, ScrollEffectItem> };
// et_builder_module_prop(): a value, or the default when it is unset or empty.
const module_prop = (props: Record<string, string>, name: string, d: string) => (props[name] === undefined || props[name] === '' ? d : props[name]);
// (float) of a string (json_encode() prints a whole float without a fraction here, as the reference does)
const php_float = (v: string) => { const m = /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(v); return m ? Number(m[0]) : 0; };

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_scroll_effects 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::is_scroll_effects_enabled 4.27.6
function process_scroll_effects(wp: WP, el: Element, function_name: string) {
	const definition = element_definition(el, function_name);
	const advanced = definition?.advanced_fields.scroll_effects;
	if (advanced === false || advanced === null || (definition && definition.advanced_fields === (false as unknown))) return;
	// Accordion Module reuses the Toggle Module and its child are not marked as child on FE, so check this specific case.
	const is_child_element = definition?.type === 'child' || function_name === 'et_pb_accordion_item';
	const state = parent_motion_state(wp);
	// Reset saved parent effects to not apply them on subsequent modules.
	if (!is_child_element) state.parent_motion_effects = {};
	const props = el.props;
	if (!Object.keys(SCROLL_EFFECTS).some(id => props[`${id}_enable`] === 'on')) return;
	// Disable WordPress lazy load if it's not already disabled.
	wp.globals.lazy_loading_enabled = false;
	const fields = scroll_effects_fields(wp);
	const child_slug = CHILD_SLUGS[definition?.slug ?? el.slug];
	const order_class = `.${get_module_order_class(wp, function_name)}`;
	for (const [id, option] of Object.entries(SCROLL_EFFECTS)) {
		const is_effect_enabled = props[`${id}_enable`] === 'on';
		const parents = state.parent_motion_effects ?? {};
		const is_inherit_parent = is_child_element && Object.keys(parents).length > 0 && id in parents;
		if (!is_effect_enabled && !is_inherit_parent) continue;
		for (const device of ['desktop', 'tablet', 'phone'] as const) {
			let item: ScrollEffectItem;
			if (!is_effect_enabled) {
				item = { ...parents[id], id: order_class, module_type: esc_html(function_name) };
			} else {
				const field = device === 'desktop' ? id : `${id}_${device}`;
				const default_value = get_default_value(props, field, option.default);
				const value = motion.getValue(module_prop(props, field, default_value), default_value);
				const grid_motion = module_prop(props, 'enable_grid_motion', 'off');
				item = {
					id: order_class, start: motion.getStartLimit(value), midStart: motion.getStartMiddle(value), midEnd: motion.getEndMiddle(value), end: motion.getEndLimit(value),
					startValue: php_float(motion.getStartValue(value)), midValue: php_float(motion.getMiddleValue(value)), endValue: php_float(motion.getEndValue(value)),
					resolver: option.resolver, module_type: esc_html(function_name),
					trigger_start: module_prop(props, 'motion_trigger_start', 'middle'), trigger_end: module_prop(props, 'motion_trigger_end', 'middle'),
				};
				// Process transforms if defined.
				const elements = transform_field.get_elements(props, device); // (transforms_important changes only the declarations)
				if (Object.keys(elements.transform).length) item.transforms = elements.transform;
				if (grid_motion === 'on') {
					const grid_modules = ['et_pb_gallery', 'et_pb_portfolio', 'et_pb_fullwidth_portfolio', 'et_pb_filterable_portfolio', 'et_pb_shop', 'et_pb_blog'];
					item.grid_motion = grid_motion;
					// ($this->prop( 'posts_number', 10 ): the int 10 when the setting is empty, as the Fullwidth Portfolio's default is)
					item.children_count = grid_modules.includes(function_name) ? (props.posts_number === undefined || props.posts_number === '' ? 10 : props.posts_number) : 0;
					item.module_index = builder_state(wp).module_order.get(function_name) ?? -1;
				}
				if (child_slug && grid_motion === 'on') {
					const { id: _id, grid_motion: _g, children_count: _c, module_index: _m, ...inherited } = item;
					parents[id] = inherited;
					state.parent_motion_effects = parents;
					item.child_slug = child_slug;
				}
				if (is_child_element) {
					if (parents[id] && Object.keys(parents[id]).length) fields[device].push({ ...parents[id], id: item.id });
				} else if (grid_motion !== 'on') state.parent_motion_effects = {};
			}
			fields[device].push(item);
		}
	}
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_sticky_id 4.27.6
export const get_sticky_id = (wp: WP, render_slug = '') => get_module_order_class(wp, render_slug);

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_sticky 4.27.6
// What a sticky module passes Divi's sticky script (et_pb_sticky_elements): its selector, position, offsets, limits and transition.
function process_sticky(wp: WP, el: Element, render_slug: string) {
	const definition = element_definition(el, render_slug);
	// Check if sticky is intentionally disabled or not.
	const sticky = definition?.advanced_fields.sticky;
	if (sticky !== undefined && (sticky === null || typeof sticky !== 'object')) return;
	const prefix = 'sticky'; // ET_Builder_Module_Field_Sticky's default prefix
	// Bail if sticky option is not used OR there are incompatible attrs being used.
	if (!sticky_options.is_sticky_module(el.props, is_inside_sticky_module(wp))) return;
	const checked = (name: string) => get_checked_property_value(el.props, `${prefix}_${name}`, '', true);
	const order_class = get_module_order_class(wp, render_slug) || '';
	// Some modules (eg. button module) have their order class wrapper wrapped by additional wrapper for alignment purpose.
	const selector = `.${order_class}${definition?.wrapper_settings?.order_class_wrapper ? '_wrapper' : ''}`;
	sticky_elements(wp)[order_class] = {
		id: order_class, selector, position: checked('position'), topOffset: checked('offset_top'), bottomOffset: checked('offset_bottom'),
		topLimit: checked('limit_top'), bottomLimit: checked('limit_bottom'), offsetSurrounding: checked('offset_surrounding'), transition: checked('transition'),
	} as unknown as Record<string, Record<string, unknown>>;
}

const sticky_element_set = (wp: WP, order_class: string, group: string, key: string, value: unknown) => {
	const all = sticky_elements(wp);
	((all[order_class] ??= {})[group] ??= {})[key] = value;
};

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::max_width_is_used 4.27.6
const max_width_is_used = (props: Record<string, string>, slug: string) => Object.entries(props).some(([attr, value]) => {
	if (!value || value === '0') return false;
	if (slug === 'et_pb_section' && attr === 'inner_max_width' && value === '1080px') return false; // (the section's and row's defaults)
	if (slug === 'et_pb_row' && attr === 'max_width' && value === '1080px') return false;
	return (attr.includes('max_width') || attr.includes('width')) && value !== 'none';
});

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_max_width_additional_css 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/Cta.php ET_Builder_Module_CTA::get_max_width_additional_css 4.27.6
const get_max_width_additional_css = (el: Element, definition: ModuleDefinition) => (definition.slug === 'et_pb_cta' && get_text_orientation(el) === 'center' ? '; margin: 0 auto;' : '');

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_max_width_options 4.27.6
function process_max_width_options(wp: WP, el: Element, function_name: string, definition: ModuleDefinition) {
	const max_width = definition.advanced_fields.max_width as Record<string, unknown> | undefined;
	if (!max_width || typeof max_width !== 'object' || Array.isArray(max_width) && false) return;
	if (!max_width_is_used(el.props, function_name)) return;
	const props = el.props;
	const order_class = get_module_order_class(wp, definition.slug) || '';
	const groups: [string, Record<string, unknown>][] = [['', max_width], ...Object.entries((max_width.extra ?? {}) as Record<string, Record<string, unknown>>)];
	const field_get = (slug: string, key: string) => { const v = (definition.fields[slug] as Record<string, unknown> | undefined)?.[key]; return v === undefined || v === null ? undefined : String(v); };
	for (const [prefix, field] of groups) {
		let is_customized = array_get(field, 'use_max_width', true) === false && array_get(field, 'use_width', true) === false;
		// (a hot fix in Divi: the section's inner sizing depends on its specialty setting)
		if (definition.slug === 'et_pb_section' && prefix === 'inner' && props.specialty !== 'on') continue;
		for (const key of ['width', 'max_width']) {
			if (array_get(field, `use_${key}`, true) === false) continue;
			const slug = prefix === '' ? key : `${prefix}_${key}`;
			const css_prop = key.replaceAll('_', '-');
			const width_options_css = (array_get(field, 'css', {}) ?? {}) as Record<string, unknown>;
			const default_selector = (width_options_css.main ?? '%%order_class%%') as string;
			let selector = (width_options_css[key] ?? default_selector) as string;
			const desktop_default = field_get(slug, 'default');
			const default_value = desktop_default;
			// $this->prop( $slug, $default ): the value, or the default when it is empty.
			const prop = (name: string, d: string | undefined) => (props[name] !== undefined && props[name] !== '' ? props[name] : d ?? '');
			let width = prop(slug, default_value);
			const default_tablet = field_get(slug, 'default_tablet') ?? width;
			let width_tablet = prop(`${slug}_tablet`, default_tablet);
			const default_phone = field_get(slug, 'default_phone') ?? width_tablet;
			let width_phone = prop(`${slug}_phone`, default_phone);
			const width_hover = hover_options.get_value(slug, props, '') ?? '';
			const width_sticky = sticky_options.get_value(slug, props, '') ?? '';
			const width_responsive_active = get_responsive_status(prop(`${slug}_last_edited`, ''));
			width = width === default_value ? '' : width;
			width_tablet = width_tablet === default_tablet ? '' : width_tablet;
			width_phone = width_phone === default_phone ? '' : width_phone;
			if (width_tablet !== '' || width_phone !== '' || width !== '') {
				let additional_css = get_max_width_additional_css(el, definition);
				let width_attrs = [slug];
				if (width_options_css.important !== undefined && width_options_css.important !== null) additional_css = ' !important;';
				let width_values: DeviceValues, selector_values: Record<string, string>;
				if (width_responsive_active) {
					width_values = { desktop_only: width, tablet: width_tablet, phone: width_phone };
					selector_values = { desktop_only: selector, tablet: selector, phone: selector };
					width_attrs = [...width_attrs, `${slug}_tablet`, `${slug}_phone`];
				} else {
					width_values = { desktop: width };
					selector_values = { desktop: selector };
				}
				// Customized if one of the width values is not its default.
				for (const width_attr of width_attrs) {
					if (is_customized) break;
					if (!['', default_value].includes(props[width_attr])) is_customized = true;
				}
				generate_responsive_css(wp, width_values, selector_values, css_prop, function_name, additional_css);
				// A sticky module's widths go to its sticky script (the inline style it constructs).
				if (el.is_sticky_module) sticky_element_set(wp, get_module_order_class(wp, definition.slug) || '', 'styles', css_prop, width_values);
			} else if (default_value !== undefined && default_value !== '' && default_value !== '100%' && !['auto', 'none'].includes(default_value)) is_customized = true;
			// Hover and/or Sticky styles.
			if (width_hover !== '' || width_sticky !== '') {
				// Apply 100% max-width if there is only hover max-width set so that transition works.
				selector = (width_options_css.main ?? '%%order_class%%') as string;
				is_customized = true;
				if (width === '') set_style(wp, function_name, { selector, declaration: esc_html(`${css_prop}: ${desktop_default || '100%'};`) });
				const additional_css = get_max_width_additional_css(el, definition);
				if (width_hover !== '') set_style(wp, function_name, { selector: hover_options.add_hover_to_order_class(selector), declaration: esc_html(`${css_prop}: ${width_hover}${additional_css};`) });
				// Sticky style is printed for a module inside a sticky module; a sticky module passes it to its script.
				if (is_inside_sticky_module(wp) && width_sticky !== '') set_style(wp, function_name, { selector: sticky_options.add_sticky_to_selectors(selector, false), declaration: esc_html(`${css_prop}: ${width_sticky}${additional_css};`) });
				if (el.is_sticky_module && width_sticky !== '') {
					sticky_element_set(wp, order_class, 'stickyStyles', css_prop, width_sticky);
					if (css_prop === 'max-width') {
						const entry = sticky_elements(wp)[order_class] ?? {};
						const sticky_style_width = entry.stickyStyles?.width ?? entry.styles?.width ?? '';
						if (!sticky_style_width) sticky_element_set(wp, order_class, 'styles', 'width', definition.default_props.width ?? '');
					}
				}
			}
		}
		// Module Alignment.
		if (array_get(field, 'use_module_alignment', true) !== false) {
			const module_alignment_styles: Record<string, string> = {
				left: 'margin-left: 0px !important; margin-right: auto !important;', center: 'margin-left: auto !important; margin-right: auto !important;',
				right: 'margin-left: auto !important; margin-right: 0px !important;',
			};
			const slug = prefix === '' ? 'module_alignment' : `${prefix}_module_alignment`;
			const module_alignment = props[slug] || '';
			const alignment_selector = (main_default: string) => (array_get(field, 'css.module_alignment', array_get(field, 'css.main', main_default)) as string);
			if (is_customized && module_alignment_styles[module_alignment]) {
				set_style(wp, function_name, { selector: alignment_selector(function_name === 'et_pb_contact_field' ? 'p%%order_class%%' : '%%order_class%%.et_pb_module'), declaration: module_alignment_styles[module_alignment], priority: 20 });
			}
			const is_module_alignment_responsive = is_responsive_enabled(props, slug);
			const module_alignment_tablet = props[`${slug}_tablet`] || '';
			if (is_customized && module_alignment_styles[module_alignment_tablet] && is_module_alignment_responsive) {
				set_style(wp, function_name, { selector: alignment_selector('%%order_class%%.et_pb_module'), declaration: module_alignment_styles[module_alignment_tablet], priority: 20, media_query: get_media_query('max_width_980') });
			}
			const module_alignment_phone = props[`${slug}_phone`] || '';
			if (is_customized && module_alignment_styles[module_alignment_phone] && is_module_alignment_responsive) {
				set_style(wp, function_name, { selector: alignment_selector('%%order_class%%.et_pb_module'), declaration: module_alignment_styles[module_alignment_phone], priority: 20, media_query: get_media_query('max_width_767') });
			}
			// A sticky module's alignment goes to its sticky script.
			if (el.is_sticky_module) {
				const default_alignment = field_get('module_alignment', 'default_sticky') ?? field_get('module_alignment', 'default') ?? '';
				sticky_element_set(wp, get_module_order_class(wp, definition.slug) || '', 'styles', 'module_alignment', { desktop: module_alignment !== '' ? module_alignment : default_alignment, tablet: module_alignment_tablet, phone: module_alignment_phone });
			}
		}
	}
}

// ---- Buttons ----
// @ports wp-content/themes/Divi/core/components/data/Utils.php ET_Core_Data_Utils::append_prepend_comma_separated_selectors 4.27.6
export function append_prepend_comma_separated_selectors(css_selector: string, value: string, prefix_suffix: 'prefix' | 'suffix', is_space_required = true): string {
	return css_selector.split(',').map(s => {
		const selector = s.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
		const sp = is_space_required ? ' ' : '';
		return prefix_suffix === 'prefix' ? `${value}${sp}${selector}` : `${selector}${sp}${value}`;
	}).join(',');
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_hover_value 4.27.6
export function get_hover_value(el: Element, option: string): string | null {
	const original = el.props[option];
	const enabled = hover_options.is_enabled(option === 'background_color' ? 'background' : option, el.props);
	const value = hover_options.get_value(option, el.props);
	return !enabled || original === value ? null : value;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_is_field_default 4.27.6
function is_field_default(el: Element, definition: ModuleDefinition, name: string, value: unknown): boolean {
	const field = definition.fields[name];
	if (!field) return false;
	if (field.default_on_front !== undefined && field.default_on_front !== null) return field.default_on_front === value;
	let d: unknown = field.default ?? '';
	if (Array.isArray(d) && d[0] && d[1] && typeof d[1] === 'object') {
		const conditional = d[1] as Record<string, unknown>;
		d = conditional[el.props[d[0] as string] ?? Object.keys(conditional)[0]] ?? null;
	}
	return d === value;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_process_font_icon 4.27.6
export async function et_pb_process_font_icon(wp: WP, font_icon: string, symbols_function: 'default' | (() => string[]) = 'default'): Promise<string> {
	// Do it if $font_icon is an extended icon.
	if (et_pb_maybe_extended_icon(font_icon)) return et_pb_get_extended_font_icon_value(wp, font_icon);
	// the exact font icon value is saved.
	if (!/^%%/.test(font_icon.trim())) return font_icon;
	// the font icon value is saved in the following format: %%index_number%%.
	const icon_index = php_intval(font_icon.replaceAll('%', ''));
	const icon_symbols = symbols_function === 'default' ? et_pb_get_font_icon_symbols() : symbols_function();
	return icon_symbols[icon_index] ?? '';
}

// The icon's code as the button CSS reads it: str_replace( ';', '', str_replace( '&#x', '', html_entity_decode( … ) ) ).
const icon_code = async (wp: WP, icon: string) => (icon !== '' ? php_html_entity_decode(await et_pb_process_font_icon(wp, icon)).replaceAll('&#x', '').replaceAll(';', '') : '');

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_advanced_button_options 4.27.6
// (not the builder plugin: no limited main or forced !important)
async function process_advanced_button_options(wp: WP, el: Element, function_name: string, definition: ModuleDefinition) {
	const buttons = definition.advanced_fields.button as Record<string, Record<string, unknown>> | false | undefined;
	if (!buttons || typeof buttons !== 'object') return;
	const props = el.props;
	const has_wrapper = !!definition.wrapper_settings?.order_class_wrapper;
	const enabled = Object.keys(buttons).some(option_name => props[`custom_${option_name}`] === 'on') || !php_empty_value(props.button_url) || !php_empty_value(props.button_text) || !php_empty_value(props.button_alignment);
	if (!enabled) return;
	const set = (selector: string, declaration: string, media_query?: string | false) => set_style(wp, function_name, { selector, declaration, ...(media_query ? { media_query } : {}) });
	const apcs = append_prepend_comma_separated_selectors;
	const global_use_icon_value = String(await et_get_option(wp, 'all_buttons_icon', 'yes')); // et_builder_option( 'all_buttons_icon' ), Divi's filter
	for (const [option_name, option_settings] of Object.entries(buttons)) {
		const settings = (option_settings ?? {}) as Record<string, unknown>;
		const css = (settings.css ?? {}) as Record<string, unknown>;
		const button_custom = props[`custom_${option_name}`];
		let button_use_icon = props[`${option_name}_use_icon`] ?? 'on';
		const pv = (name: string) => get_property_values(props, `${option_name}_${name}`);
		const icon_v = pv('icon'), placement_v = pv('icon_placement'), on_hover_v = pv('on_hover'), text_size_v = pv('text_size'), text_color_v = pv('text_color');
		const border_width_v = pv('border_width'), border_color_v = pv('border_color'), border_radius_v = pv('border_radius'), font_v = pv('font'), letter_spacing_v = pv('letter_spacing'), icon_color_v = pv('icon_color');
		const button_icon = icon_v.desktop;
		const button_icon_placement = placement_v.desktop ?? 'right';
		const button_on_hover = on_hover_v.desktop;
		const button_text_size_hover = get_hover_value(el, `${option_name}_text_size`);
		const button_text_size = text_size_v.desktop, button_text_color = text_color_v.desktop, button_border_width = border_width_v.desktop;
		const button_border_color = border_color_v.desktop;
		const button_border_radius_hover = get_hover_value(el, `${option_name}_border_radius`);
		const button_border_radius = border_radius_v.desktop, button_font = font_v.desktop;
		const button_letter_spacing = letter_spacing_v.desktop;
		const button_icon_color_hover = hover_options.get_value(`${option_name}_icon_color`, props);
		const button_icon_color_sticky = sticky_options.get_value(`${option_name}_icon_color`, props);
		const button_icon_color = icon_color_v.desktop;
		let button_icon_pseudo_selector = button_icon_placement === 'left' ? ':before' : ':after';
		const hide_icon_setting = !!settings.hide_icon;
		const hide_custom_padding_setting = !!settings.hide_custom_padding;
		if (hide_icon_setting) button_use_icon = 'off';
		// Alignment.
		if (settings.use_alignment && css.alignment !== undefined && css.alignment !== '') {
			const responsive_active = props[`${option_name}_alignment_last_edited`] !== undefined && get_responsive_status(props[`${option_name}_alignment_last_edited`]);
			for (const device of ['desktop', 'tablet', 'phone']) {
				const is_desktop = device === 'desktop';
				let alignment = props[is_desktop ? `${option_name}_alignment` : `${option_name}_alignment_${device}`] ?? '';
				if (alignment === 'force_left') alignment = 'left';
				if (php_empty_value(alignment)) continue;
				if (!is_desktop && !responsive_active) continue;
				set(css.alignment as string, esc_html(`text-align: ${alignment};`), is_desktop ? undefined : get_media_query(device === 'tablet' ? 'max_width_980' : 'max_width_767'));
			}
		}
		if (button_custom !== 'on') continue;
		const is_default_button_text_size = is_field_default(el, definition, 'button_text_size', button_text_size);
		const is_default_button_icon_placement = is_field_default(el, definition, 'button_icon_placement', button_icon_placement);
		const is_default_button_on_hover = is_field_default(el, definition, 'button_on_hover', button_on_hover);
		const is_default_button_icon = is_field_default(el, definition, 'button_icon', button_icon);
		let is_default_hover_placement = is_default_button_on_hover && is_default_button_icon_placement;
		const button_text_size_processed = is_default_button_text_size ? '20px' : et_builder_process_range_value(button_text_size);
		const button_text_size_hover_processed = button_text_size_hover !== null && button_text_size !== button_text_size_hover ? et_builder_process_range_value(button_text_size_hover) : '';
		const button_border_radius_processed = button_border_radius !== '' && button_border_radius !== 'px' ? et_builder_process_range_value(button_border_radius) : '';
		button_use_icon = button_use_icon === '' ? 'on' : button_use_icon;
		const is_sticky_module_without_wrapper = has_wrapper ? false : el.is_sticky_module;
		const css_element = !php_empty_value(css.main) ? css.main as string : `${definition.main_css_element} .et_pb_button`;
		const css_element_processed = apcs(css_element, 'body #page-container .et_pb_section', 'prefix');
		const padding_important = global_use_icon_value === 'no' && button_use_icon !== 'off';
		const button_padding_name = function_name !== 'et_pb_button' ? `${option_name}_custom_padding` : 'custom_padding';
		const padding_value = get_any_value(props, button_padding_name);
		const padding = !php_empty_value(padding_value) ? padding_value.split('|') : [];
		const imp = (b: boolean) => (b ? ' !important' : '');
		const main_element_styles = [
			button_text_color !== '' ? `color:${button_text_color} !important;` : '',
			button_border_width !== '' && button_border_width !== 'px' ? `border-width:${et_builder_process_range_value(button_border_width)} !important;` : '',
			button_border_color !== '' ? `border-color:${button_border_color};` : '',
			button_border_radius_processed !== '' ? `border-radius:${button_border_radius_processed};` : '',
			button_letter_spacing !== '' && button_letter_spacing !== 'px' ? `letter-spacing:${et_builder_process_range_value(button_letter_spacing)};` : '',
			!is_default_button_text_size ? `font-size:${button_text_size_processed};` : '',
			button_font !== '' ? await et_builder_set_element_font(wp, button_font, true) : '',
			button_on_hover === 'off' && php_empty_value(padding[1]) ? `padding-right: ${button_icon_placement === 'left' ? '0.7em' : '2em'}${imp(padding_important)};` : '',
			button_on_hover === 'off' && php_empty_value(padding[3]) ? `padding-left:${button_icon_placement === 'left' ? '2em' : '0.7em'}${imp(padding_important)};` : '',
		].join('\n\t\t\t\t\t');
		set(css_element_processed, rtrim(main_element_styles));
		const padding_hover_value = hover_options.get_value(button_padding_name, props, '') ?? '';
		const padding_hover = !php_empty_value(padding_hover_value) ? padding_hover_value.split('|') : [];
		const on_hover_padding_right = !php_empty_value(padding_hover[1]) ? '' : `padding-right: ${button_icon_placement === 'left' ? '0.7em' : '2em'}${imp(padding_important)};`;
		const on_hover_padding_left = !php_empty_value(padding_hover[3]) ? '' : `padding-left: ${button_icon_placement === 'left' ? '2em' : '0.7em'}${imp(padding_important)};`;
		const on_hover_padding = is_default_button_icon_placement || (button_use_icon === 'default' && global_use_icon_value === 'no') ? '' : `${on_hover_padding_right}${on_hover_padding_left}`;
		// Hover and sticky states.
		const modes_properties: Record<string, string> = { color: 'text_color', 'border-color': 'border_color', 'border-radius': 'border_radius', 'letter-spacing': 'letter_spacing', 'on-hover': 'on_hover', 'font-size': 'text_size', 'border-width': 'border_width' };
		for (const mode of ['hover', 'sticky'] as const) {
			let declaration = '';
			for (const [mode_attr, mode_property] of Object.entries(modes_properties)) {
				let value = (mode === 'hover' ? hover_options.get_value(`${option_name}_${mode_property}`, props, '') : sticky_options.get_value(`${option_name}_${mode_property}`, props, '')) ?? '';
				if (mode_property === 'letter_spacing') value = value === 'px' ? '' : value !== '' ? et_builder_process_range_value(value) : value;
				else if (mode_property === 'on_hover') value = mode === 'hover' ? (button_on_hover === 'off' || hide_custom_padding_setting ? '' : on_hover_padding) : '';
				if (value === '') continue;
				declaration += mode_property === 'on_hover' ? value : `${esc_attr(mode_attr)}:${esc_attr(value)} !important;`;
			}
			declaration = rtrim(declaration);
			if (declaration === '') continue;
			set(mode === 'sticky' ? sticky_options.add_sticky_to_order_class(css_element_processed, is_sticky_module_without_wrapper) : hover_options.add_hover_to_selectors(css_element_processed), declaration);
		}
		let main_element_styles_after = '', after_hover = '', after_sticky = '';
		let selector: string;
		if (button_use_icon === 'off') {
			main_element_styles_after = 'display:none !important;';
			selector = `${apcs(css_element_processed, ':before', 'suffix', false)}, ${apcs(css_element_processed, ':after', 'suffix', false)}`;
			let no_icon_styles = '';
			const custom_padding = function_name !== 'et_pb_button' ? props[`${option_name}_custom_padding`] ?? '' : props.custom_padding ?? '';
			if (php_empty_value(custom_padding)) no_icon_styles += 'padding: 0.3em 1em !important;';
			else {
				const padding_array = custom_padding.split('|');
				if (php_empty_value(padding_array[1])) no_icon_styles += 'padding-right: 1em !important;';
				if (php_empty_value(padding_array[3])) no_icon_styles += 'padding-left: 1em !important;';
			}
			if (no_icon_styles && !hide_custom_padding_setting) set(`${css_element_processed}, ${apcs(css_element_processed, ':hover', 'suffix', false)}`, rtrim(no_icon_styles));
		} else {
			const button_icon_code = await icon_code(wp, button_icon);
			main_element_styles_after = [
				button_icon_color !== '' ? `color:${button_icon_color};` : '',
				button_icon_code !== '' ? 'line-height: inherit;' : '',
				button_icon_code !== '' ? 'font-size: inherit !important;' : '',
				is_default_hover_placement ? '' : `opacity:${button_on_hover !== 'off' ? '0' : '1'};`,
				button_on_hover !== 'off' && button_icon_code !== '' ? `margin-left: ${button_icon_placement === 'left' ? '-1.3em' : '-1em'}; ${button_icon_placement === 'left' ? 'right' : 'left'}: auto;` : '',
				button_on_hover === 'off' ? `margin-left: ${button_icon_placement === 'left' ? '-1.3em' : '.3em'}; ${button_icon_placement === 'left' ? 'right' : 'left'}:auto;` : '',
				!is_default_button_icon_placement && ['default', 'on'].includes(button_use_icon) ? 'display: inline-block;' : '',
			].join('\n\t\t\t\t\t\t');
			if (!php_empty_value(button_icon_color_hover) && button_icon_color_hover !== button_icon_color) after_hover = `color: ${esc_html(button_icon_color_hover!)}`;
			if (!php_empty_value(button_icon_color_sticky) && button_icon_color_sticky !== button_icon_color) after_sticky = `color: ${esc_html(button_icon_color_sticky!)}`;
			if (button_icon_placement === 'left') {
				let left_content = button_icon_code !== '' ? 'content: attr(data-icon);' : '';
				set(apcs(css_element_processed, ':after', 'suffix', false), 'display: none;');
				left_content += ` font-family: ${et_pb_get_icon_font_family(button_icon)} !important;`;
				left_content += ` font-weight: ${et_pb_get_icon_font_weight(button_icon)} !important;`;
				set(apcs(css_element_processed, ':before', 'suffix', false), left_content);
			}
			const hover_btn_icon = (pseudo: string) => apcs(apcs(css_element_processed, ':hover', 'suffix', false), pseudo, 'suffix', false);
			if (!(is_default_button_icon && is_default_hover_placement) && (button_use_icon !== 'default' || global_use_icon_value !== 'no')) {
				const hover_after_styles = [
					button_icon_code !== '' ? `margin-left:${button_icon_code !== '35' ? '.3em' : '0'};` : '',
					button_icon_code !== '' ? `${button_icon_placement === 'left' ? 'right' : 'left'}: auto; margin-left: ${button_icon_placement === 'left' ? '-1.3em' : '.3em'};` : '',
					button_on_hover !== 'off' ? 'opacity: 1;' : '',
				].join('\n\t\t\t\t\t\t\t');
				set(hover_btn_icon(button_icon_pseudo_selector), rtrim(hover_after_styles));
			}
			if (button_icon === '' && !is_default_button_text_size) {
				set(apcs(css_element_processed, button_icon_pseudo_selector, 'suffix', false), 'font-size:1.6em;');
				set(`body.et_button_custom_icon #page-container ${css_element}${button_icon_pseudo_selector}`, `font-size:${button_text_size_processed};`);
			}
			if (button_icon === '' && button_text_size_hover_processed !== '') {
				set(hover_btn_icon(button_icon_pseudo_selector), 'font-size:1.6em;');
				set(`body.et_button_custom_icon #page-container ${css_element}:hover${button_icon_pseudo_selector}`, `font-size:${button_text_size_hover_processed};`);
			}
			selector = apcs(css_element_processed, button_icon_pseudo_selector, 'suffix', false);
		}
		if (button_icon && button_icon !== '0') {
			main_element_styles_after += ` font-family: ${et_pb_get_icon_font_family(button_icon)} !important;`;
			main_element_styles_after += ` font-weight: ${et_pb_get_icon_font_weight(button_icon)} !important;`;
		}
		set(selector, rtrim(main_element_styles_after));
		set(hover_options.add_hover_to_selectors(selector), rtrim(after_hover));
		set(sticky_options.add_sticky_to_order_class(selector, is_sticky_module_without_wrapper), rtrim(after_sticky));
		// Tablet and phone.
		let prev_icon = button_icon;
		let prev_device = '';
		for (const device of ['tablet', 'phone'] as const) {
			const media_query = get_media_query(device === 'tablet' ? 'max_width_980' : 'max_width_767');
			const range = (v: string) => (v !== '' ? et_builder_process_range_value(v) : '');
			const current_text_size = range(text_size_v[device]);
			const current_text_color = text_color_v[device];
			const current_border_width = range(border_width_v[device]);
			const current_border_color = border_color_v[device];
			const current_border_radius = range(border_radius_v[device]);
			const current_letter_spacing = range(letter_spacing_v[device]);
			const current_font = font_v[device];
			const current_icon_color = icon_color_v[device];
			const current_icon = get_property_value(props, `${option_name}_icon`, button_icon, device, true);
			const current_icon_placement = get_property_value(props, `${option_name}_icon_placement`, button_icon_placement, device, true);
			const current_on_hover = get_property_value(props, `${option_name}_on_hover`, button_on_hover, device, true);
			is_default_hover_placement = current_on_hover === '' && current_icon_placement === '';
			button_icon_pseudo_selector = current_icon_placement === 'left' ? ':before' : ':after';
			const current_padding_name = get_field_name(button_padding_name, device);
			const cpv = get_any_value(props, current_padding_name, '', true);
			const current_padding = !php_empty_value(cpv) ? cpv.split('|') : [];
			const cpd = get_default_value(props, current_padding_name);
			const current_padding_default = !php_empty_value(cpd) ? cpd.split('|') : [];
			let responsive_padding_right = '', responsive_hover_padding_right = '';
			if (php_empty_value(current_padding[1]) && !php_empty_value(current_padding_default[1])) {
				responsive_padding_right = '1em';
				if (php_empty_value(padding_hover[1])) responsive_hover_padding_right = current_icon_placement === 'left' ? '2em' : '0.7em';
				if (current_on_hover === 'off') { responsive_padding_right = current_icon_placement === 'left' ? '2em' : '0.7em'; responsive_hover_padding_right = ''; }
			}
			let responsive_padding_left = '', responsive_hover_padding_left = '';
			if (php_empty_value(current_padding[3]) && !php_empty_value(current_padding_default[3])) {
				responsive_padding_left = '1em';
				if (php_empty_value(padding_hover[3])) responsive_hover_padding_left = current_icon_placement === 'left' ? '2em' : '0.7em';
				if (current_on_hover === 'off') { responsive_padding_left = current_icon_placement === 'left' ? '0.7em' : '2em'; responsive_hover_padding_left = ''; }
			}
			if (current_icon_placement === '' || (button_use_icon === 'default' && global_use_icon_value === 'no') || hide_custom_padding_setting) {
				responsive_hover_padding_left = ''; responsive_hover_padding_right = '';
			}
			const responsive_declaration = php_trim([
				current_text_size !== '' ? `font-size:${current_text_size} !important;` : '',
				current_letter_spacing !== '' ? `letter-spacing:${current_letter_spacing};` : '',
				current_text_color !== '' ? `color:${current_text_color} !important;` : '',
				current_border_width !== '' ? `border-width:${current_border_width} !important;` : '',
				current_border_color !== '' ? `border-color:${current_border_color};` : '',
				current_border_radius !== '' ? `border-radius:${current_border_radius};` : '',
				current_font !== '' ? await et_builder_set_element_font(wp, current_font, true) : '',
				responsive_padding_right !== '' ? `padding-right: ${responsive_padding_right}${imp(padding_important)};` : '',
				responsive_padding_left !== '' ? `padding-left: ${responsive_padding_left}${imp(padding_important)};` : '',
			].join('\n\t\t\t\t\t\t'));
			if (responsive_declaration) set(css_element_processed, responsive_declaration, media_query);
			const responsive_hover_declaration = php_trim([
				responsive_hover_padding_right !== '' ? `padding-right: ${responsive_hover_padding_right}${imp(padding_important)};` : '',
				responsive_hover_padding_left !== '' ? `padding-left: ${responsive_hover_padding_left}${imp(padding_important)};` : '',
			].join('\n\t\t\t\t\t\t'));
			if (responsive_hover_declaration) set(apcs(css_element_processed, ':hover', 'suffix', false), responsive_hover_declaration, media_query);
			if (button_use_icon !== 'off') {
				const current_icon_code = await icon_code(wp, current_icon);
				const after_declaration = php_trim([
					current_icon_color !== '' ? `color:${current_icon_color};` : '',
					current_icon_code !== '' ? 'line-height: inherit;' : '',
					current_icon_code !== '' ? 'font-size: inherit !important;' : '',
					current_on_hover !== 'off' && current_icon_code !== '' ? `margin-left: ${current_icon_placement === 'left' ? '-1.3em' : '-1em'}; ${current_icon_placement === 'left' ? 'right' : 'left'}: auto;` : '',
					current_on_hover === 'off' ? `margin-left: ${current_icon_placement === 'left' ? '-1.3em' : '.3em'}; ${current_icon_placement === 'left' ? 'right' : 'left'}: auto;` : '',
					current_icon_placement !== '' && ['default', 'on'].includes(button_use_icon) ? 'display: inline-block;' : '',
					current_on_hover !== 'off' ? 'opacity: 0;' : 'opacity: 1;',
				].join('\n\t\t\t\t\t\t\t'));
				if (after_declaration) set(apcs(css_element_processed, button_icon_pseudo_selector, 'suffix', false), after_declaration, media_query);
				if (current_icon_code !== '') {
					let button_icon_suffix = '';
					if (device === 'tablet') button_icon_suffix = prev_icon !== current_icon ? `-${device}` : '';
					else if (prev_device) button_icon_suffix = prev_icon === button_icon && prev_icon === current_icon ? '' : prev_icon !== current_icon ? `-${device}` : `-${prev_device}`;
					let content = `content: attr(data-icon${button_icon_suffix});`;
					const [hide, display] = current_icon_placement === 'left' ? [':after', ':before'] : [':before', ':after'];
					set(apcs(css_element_processed, hide, 'suffix', false), 'display: none;', media_query);
					content += ` font-family: ${et_pb_get_icon_font_family(current_icon)} !important;`;
					content += ` font-weight: ${et_pb_get_icon_font_weight(current_icon)} !important;`;
					set(apcs(css_element_processed, display, 'suffix', false), content, media_query);
				}
				const hover_btn_icon = (pseudo: string) => apcs(apcs(css_element_processed, ':hover', 'suffix', false), pseudo, 'suffix', false);
				if (!(current_icon === '' && is_default_hover_placement) && (button_use_icon !== 'default' || global_use_icon_value !== 'no')) {
					const hover_after_styles = [
						current_icon_code !== '' ? `margin-left:${current_icon_code !== '35' ? '.3em' : '0'};` : '',
						current_icon_code !== '' ? `${current_icon_placement === 'left' ? 'right' : 'left'}: auto; margin-left: ${current_icon_placement === 'left' ? '-1.3em' : '.3em'};` : '',
						current_on_hover !== 'off' ? 'opacity: 1;' : '',
					].join('\n\t\t\t\t\t\t\t\t');
					set(hover_btn_icon(button_icon_pseudo_selector), rtrim(hover_after_styles), media_query);
				}
				if (current_icon === '' && current_text_size !== '') {
					set(apcs(css_element_processed, button_icon_pseudo_selector, 'suffix', false), 'font-size:1.6em;', media_query);
					set(`body.et_button_custom_icon #page-container ${css_element}${button_icon_pseudo_selector}`, `font-size:${current_text_size};`, media_query);
				}
				if (current_icon === '' && button_icon !== '' && button_text_size_hover_processed !== '') {
					set(hover_btn_icon(button_icon_pseudo_selector), 'font-size:1.6em;', media_query);
					set(`body.et_button_custom_icon #page-container ${css_element}:hover${button_icon_pseudo_selector}`, `font-size:${button_text_size_hover_processed};`, media_query);
				}
			}
			prev_icon = current_icon;
			prev_device = device;
		}
		// The button's background.
		const bg = `${option_name}_bg`;
		get_background_style(wp, {
			base_prop_name: bg, props, selector: css_element_processed, selector_sticky: sticky_options.add_sticky_to_order_class(css_element_processed, is_sticky_module_without_wrapper),
			function_name, important: css.important ? ' !important' : '', fields_definition: definition.fields, module: { style_priority: el.style_priority },
			use_background_pattern: false, use_background_mask: false,
			prop_name_aliases: { [`use_${bg}_color_gradient`]: `${bg}_use_color_gradient`, [bg]: `${bg}_color` },
		});
		void button_border_radius_hover;
	}
}

// ---- Form fields ----

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_advanced_form_field_options 4.27.6
// (not the builder plugin: no limited main or forced !important)
function process_advanced_form_field_options(wp: WP, el: Element, function_name: string, definition: ModuleDefinition) {
	const form_fields = definition.advanced_fields.form_field as Record<string, Record<string, unknown>> | false | undefined;
	if (!form_fields || typeof form_fields !== 'object') return;
	const props = el.props;
	const set = (selector: string, declaration: string) => set_style(wp, function_name, { selector, declaration });
	const main = definition.main_css_element;
	for (const [option_name, option_settings] of Object.entries(form_fields)) {
		const css = ((option_settings ?? {}) as Record<string, unknown>).css as Record<string, unknown> ?? {};
		const css_or = (key: string, fallback: string) => (!php_empty_value(css[key]) ? css[key] as string : fallback);
		// 1.a. Build main element selector.
		const element_selector = css_or('main', `${main} .input`);
		// 1.b. Build pseudo element selector.
		const element_hover_selector = css_or('hover', `${element_selector}:hover`);
		const element_focus_selector = css_or('focus', `${element_selector}:focus`);
		const element_focus_hover_selector = css_or('focus_hover', `${element_selector}:focus:hover`);
		const element_sticky_selector = sticky_options.add_sticky_to_order_class(element_selector, el.is_sticky_module);
		const element_focus_sticky_selector = sticky_options.add_sticky_to_order_class(element_focus_selector, el.is_sticky_module);
		// 1.c. Build custom form field selector.
		const bg_color_selector = css_or('background_color', element_selector);
		const alternating_bg_color_selector = css_or('alternating_background_color', element_selector);
		const bg_color_hover_selector = css_or('background_color_hover', element_hover_selector);
		const alternating_bg_color_hover_selector = css_or('alternating_background_color_hover', element_hover_selector);
		const bg_color_focus_selector = css_or('focus_background_color', element_focus_selector);
		const bg_color_focus_hover_selector = css_or('focus_background_color_hover', element_focus_hover_selector);
		let text_color_selector = css_or('form_text_color', element_selector);
		let text_color_hover_selector = css_or('form_text_color_hover', element_hover_selector);
		let text_color_focus_selector = css_or('focus_text_color', element_focus_selector);
		let text_color_focus_hover_selector = css_or('focus_text_color_hover', element_focus_hover_selector);
		const placeholder_option = array_get(option_settings, 'placeholder', true);
		const base_selector = element_selector.includes(',') ? `${main} .input` : element_selector;
		const placeholders = (pseudo: string) => `${base_selector}${pseudo}::placeholder, ${base_selector}${pseudo}::-webkit-input-placeholder, ${base_selector}${pseudo}::-moz-placeholder, ${base_selector}${pseudo}::-ms-input-placeholder`;
		const placeholder_selector = css_or('placeholder', placeholders(''));
		const placeholder_hover_selector = css_or('placeholder_hover', placeholders(':hover'));
		const placeholder_focus_selector = css_or('placeholder_focus', placeholders(':focus'));
		const placeholder_focus_hover_selector = css_or('placeholder_focus_hover', placeholders(':focus:hover'));
		const placeholder_sticky_selector = sticky_options.add_sticky_to_order_class(placeholder_selector, el.is_sticky_module);
		const placeholder_focus_sticky_selector = sticky_options.add_sticky_to_order_class(placeholder_focus_selector, el.is_sticky_module);
		// 2. Default important status.
		const important_list = Array.isArray(css.important) ? css.important as string[] : [];
		const important = (key: string) => (important_list.includes(key) ? ' !important;' : '');
		const responsive_values = (name: string) => {
			const is_responsive = is_responsive_enabled(props, name);
			return {
				desktop: esc_attr(get_any_value(props, name)),
				tablet: is_responsive ? esc_attr(get_any_value(props, `${name}_tablet`)) : '',
				phone: is_responsive ? esc_attr(get_any_value(props, `${name}_phone`)) : '',
			};
		};
		// 3.a. Field Background Color, Alternating Background Color: responsive, hover and sticky.
		const field_bg_color_important = important('background_color');
		generate_responsive_css(wp, responsive_values(`${option_name}_background_color`), bg_color_selector, 'background-color', function_name, field_bg_color_important, 'color');
		const field_alternating_bg_color_important = important('alternating_background_color');
		generate_responsive_css(wp, responsive_values(`${option_name}_alternating_background_color`), alternating_bg_color_selector, 'background-color', function_name, field_alternating_bg_color_important, 'color');
		const field_bg_color_hover = get_hover_value(el, `${option_name}_background_color`);
		if (!php_empty_value(field_bg_color_hover)) set(bg_color_hover_selector, `background-color:${field_bg_color_hover}${field_bg_color_important};`);
		const field_alternating_bg_color_hover = get_hover_value(el, `${option_name}_alternating_background_color`);
		if (!php_empty_value(field_alternating_bg_color_hover)) set(alternating_bg_color_hover_selector, `background-color:${field_alternating_bg_color_hover}${field_alternating_bg_color_important};`);
		const field_bg_color_sticky = sticky_options.get_value(`${option_name}_background_color`, props);
		if (!php_empty_value(field_bg_color_sticky)) set(element_sticky_selector, `background-color:${field_bg_color_sticky}${field_bg_color_important};`);
		// 3.b. Field Focus Background Color.
		const field_focus_bg_color_important = important('focus_background_color');
		generate_responsive_css(wp, responsive_values(`${option_name}_focus_background_color`), bg_color_focus_selector, 'background-color', function_name, field_focus_bg_color_important, 'color');
		const field_focus_bg_color_hover = get_hover_value(el, `${option_name}_focus_background_color`);
		if (!php_empty_value(field_focus_bg_color_hover)) set(bg_color_focus_hover_selector, `background-color:${field_focus_bg_color_hover}${field_focus_bg_color_important};`);
		const field_focus_bg_color_sticky = sticky_options.get_value(`${option_name}_focus_background_color`, props);
		if (!php_empty_value(field_focus_bg_color_sticky)) set(element_focus_sticky_selector, `background-color:${field_focus_bg_color_sticky}${field_focus_bg_color_important};`);
		// 3.c. Field Text Color.
		const field_text_color_important = important('form_text_color');
		text_color_selector = placeholder_option ? `${text_color_selector}, ${placeholder_selector}` : text_color_selector;
		generate_responsive_css(wp, responsive_values(`${option_name}_text_color`), text_color_selector, 'color', function_name, field_text_color_important, 'color');
		const field_text_color_hover = get_hover_value(el, `${option_name}_text_color`);
		if (!php_empty_value(field_text_color_hover)) {
			text_color_hover_selector = placeholder_option ? `${text_color_hover_selector}, ${placeholder_hover_selector}` : text_color_hover_selector;
			set(text_color_hover_selector, `color:${field_text_color_hover}${field_text_color_important};`);
		}
		const field_text_color_sticky = sticky_options.get_value(`${option_name}_text_color`, props);
		if (!php_empty_value(field_text_color_sticky)) {
			set(placeholder_option ? `${element_sticky_selector}, ${placeholder_sticky_selector}` : element_sticky_selector, `color:${field_text_color_sticky}${field_text_color_important};`);
		}
		// 3.d. Field Focus Text Color (the form text color's important).
		text_color_focus_selector = placeholder_option ? `${text_color_focus_selector}, ${placeholder_focus_selector}` : text_color_focus_selector;
		const field_focus_text_color_important = important('form_text_color');
		generate_responsive_css(wp, responsive_values(`${option_name}_focus_text_color`), text_color_focus_selector, 'color', function_name, field_focus_text_color_important, 'color');
		const field_focus_text_color_hover = get_hover_value(el, `${option_name}_focus_text_color`);
		if (!php_empty_value(field_focus_text_color_hover)) {
			text_color_focus_hover_selector = placeholder_option ? `${text_color_focus_hover_selector}, ${placeholder_focus_hover_selector}` : text_color_focus_hover_selector;
			set(text_color_focus_hover_selector, `color:${field_focus_text_color_hover}${field_focus_text_color_important};`);
		}
		const field_focus_text_color_sticky = sticky_options.get_value(`${option_name}_focus_text_color`, props);
		if (!php_empty_value(field_focus_text_color_sticky)) {
			set(placeholder_option ? `${element_focus_sticky_selector}, ${placeholder_focus_sticky_selector}` : element_focus_sticky_selector, `color:${field_focus_text_color_sticky}${field_focus_text_color_important};`);
		}
	}
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_margin_padding_advanced_css 4.27.6
function process_margin_padding_advanced_css(wp: WP, el: Element, function_name: string, definition: ModuleDefinition) {
	if (!margin_padding.is_used(el.props)) return;
	margin_padding.process_advanced_css(wp, el, definition, function_name);
}

// @ports wp-content/themes/Divi/includes/builder/module/Tabs.php ET_Builder_Module_Tabs::process_box_shadow 4.27.6
// An inset box shadow of the Tabs module goes on its active tab: its advanced field's settings replaced on the module class (the
// page's one instance, so for the Tabs modules after it too).
function tabs_box_shadow(wp: WP, el: Element): Record<string, unknown> | undefined {
	const g = builder_state(wp).globals as { et_pb_tabs_box_shadow?: Record<string, unknown> };
	if (box_shadow.is_inset(box_shadow.get_value(el.props))) g.et_pb_tabs_box_shadow = { default: { css: { main: '%%order_class%% .et-pb-active-slide' } } };
	return g.et_pb_tabs_box_shadow;
}

// An element class's own process_box_shadow(), run before ET_Builder_Element's (parent::process_box_shadow()), by its slug.
export const box_shadow_overrides = new Map<string, (wp: WP, el: Element, function_name: string) => void>();

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_box_shadow 4.27.6
// (no video background: $atts is undefined there)
function process_box_shadow(wp: WP, el: Element, function_name: string, definition: ModuleDefinition) {
	box_shadow_overrides.get(el.slug)?.(wp, el, function_name);
	const advanced_fields = ((el.slug === 'et_pb_tabs' ? tabs_box_shadow(wp, el) : undefined) ?? definition.advanced_fields.box_shadow ?? { default: [] }) as Record<string, unknown> | false;
	const is_sticky_module_without_wrapper = definition.wrapper_settings?.order_class_wrapper ? false : el.is_sticky_module;
	if (!advanced_fields || (typeof advanced_fields === 'object' && !Object.keys(advanced_fields).length)) return;
	if (!box_shadow.is_used(el.props) && !box_shadow.has_inset(el.props, advanced_fields)) return;
	const props = el.props;
	for (const [option_name, option_settings] of Object.entries(advanced_fields)) {
		// Enable module to explicitly disable box shadow fields.
		if (option_settings === false) continue;
		const css = ((option_settings ?? {}) as { css?: Record<string, unknown> }).css ?? {};
		const declaration_args = { suffix: option_name === 'default' ? '' : `_${option_name}`, important: css.important ?? false };
		// Print only if each show_if attribute has its value, and no show_if_not attribute has its.
		const show_if = (css.show_if ?? {}) as Record<string, string>;
		if (Object.entries(show_if).some(([name, value]) => (props[name] ?? '') !== value)) continue;
		const show_if_not = (css.show_if_not ?? {}) as Record<string, string>;
		if (Object.entries(show_if_not).some(([name, value]) => (props[name] ?? '') === value)) continue;
		const overlay = css.overlay ?? false;
		const inset = box_shadow.is_inset(box_shadow.get_value(props, declaration_args));
		const inset_hover = box_shadow.is_inset(box_shadow.get_value(props, { ...declaration_args, hover: true }));
		const selector = (css.main ?? '%%order_class%%') as string;
		// Default box shadow affects module while other affects group element it belongs to (ie image, button, etc).
		let hover_selector = option_name === 'default' ? hover_options.add_hover_to_order_class(selector) : hover_options.add_hover_to_selectors(selector);
		if (css.hover !== undefined && css.hover !== '') hover_selector = css.hover as string;
		// Responsive styles: a device's declaration is printed only when it differs from the previous device's.
		let prev_declaration = '';
		for (const device of ['desktop', 'tablet', 'phone']) {
			const args = { ...declaration_args, device };
			const style = (inset && overlay === 'inset') || overlay === 'always' ? box_shadow.get_overlay_style(wp, function_name, selector, props, args) : box_shadow.get_style(selector, props, args);
			const declaration = style.declaration ?? '';
			if (prev_declaration === declaration || !declaration) continue;
			prev_declaration = declaration;
			set_style(wp, function_name, { ...style, ...(device !== 'desktop' ? { media_query: get_media_query(device === 'tablet' ? 'max_width_980' : 'max_width_767') } : {}) });
		}
		const hover_args = { ...declaration_args, hover: true };
		set_style(wp, function_name, (inset_hover && overlay === 'inset') || overlay === 'always'
			? box_shadow.get_overlay_style(wp, function_name, hover_selector, props, hover_args) : box_shadow.get_style(hover_selector, props, hover_args));
		// Sticky style.
		if (el.is_sticky_module || is_inside_sticky_module(wp)) {
			const sticky_args = { ...declaration_args, sticky: true };
			const inset_sticky = box_shadow.is_inset(box_shadow.get_value(props, sticky_args));
			let sticky_selector = option_name === 'default' ? sticky_options.add_sticky_to_order_class(selector, is_sticky_module_without_wrapper) : sticky_options.add_sticky_to_selectors(selector, is_sticky_module_without_wrapper);
			if (css.sticky !== undefined && css.sticky !== '') sticky_selector = css.sticky as string;
			set_style(wp, function_name, (inset_sticky && overlay === 'inset') || overlay === 'always'
				? box_shadow.get_overlay_style(wp, function_name, sticky_selector, props, sticky_args) : box_shadow.get_style(sticky_selector, props, sticky_args));
		}
	}
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_position 4.27.6
// (no layout block preview; the position locations kept on the element for the transforms)
function process_position(wp: WP, el: Element, function_name: string, definition: ModuleDefinition) {
	el.position_locations = position_field.is_used(el.props) ? position_field.process(wp, el, definition, function_name) : {};
	// A sticky module's relative offsets go to its sticky script (rendered as inline style there).
	const positioning = get_checked_property_value(el.props, 'positioning', '', true);
	const is_relative = typeof positioning === 'string' ? positioning === 'relative' : Object.values(positioning).includes('relative');
	if (el.is_sticky_module && is_relative) {
		const order_class = get_module_order_class(wp, definition.slug) || '';
		sticky_element_set(wp, order_class, 'styles', 'positioning', positioning);
		for (const attr_name of ['position_origin_r', 'horizontal_offset', 'vertical_offset']) {
			// Position origin should fallback to non-sticky value to avoid broken calculation.
			const fallback = attr_name === 'position_origin_r' ? el.props[attr_name] ?? '' : '';
			sticky_element_set(wp, order_class, 'stickyStyles', attr_name, sticky_options.get_value(attr_name, el.props, fallback));
		}
	}
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_transform 4.27.6
function process_transform(wp: WP, el: Element, function_name: string, definition: ModuleDefinition) {
	const transform = (definition.advanced_fields.transform ?? []) as Record<string, unknown> | false;
	if (transform === false || typeof transform !== 'object') return;
	let selector = array_get(transform, 'css.main', '%%order_class%%') as string;
	if (function_name === 'et_pb_button') selector += ' a';
	const important = array_get(transform, 'css.important', false);
	const props = el.props;
	const is_hover_enabled = hover_options.is_enabled('transform_styles', props);
	const is_sticky_enabled = sticky_options.is_enabled('transform_styles', props);
	const is_responsive_enabled = props.transform_styles_last_edited !== undefined && get_responsive_status(props.transform_styles_last_edited);
	const responsive_direction = props.animation_direction_last_edited !== undefined && get_responsive_status(props.animation_direction_last_edited);
	const animation_type = props.animation_style ?? 'none';
	const transform_props = { ...props, transforms_important: important } as transform_field.TransformProps;
	const position_locations = el.position_locations ?? {};
	if (!transform_field.is_used(props, position_locations)) return;
	const views = ['desktop'];
	if (is_hover_enabled || position_locations.hover !== undefined) views.push('hover');
	if (is_sticky_enabled || position_locations.sticky !== undefined) views.push('sticky');
	if (is_responsive_enabled || (animation_type !== 'none' && responsive_direction) || position_locations.hover !== undefined || position_locations.phone !== undefined) views.push('tablet', 'phone');
	for (const view of views) {
		let view_selector = selector;
		let device = view;
		if ((!is_responsive_enabled && (view === 'phone' || view === 'tablet')) || (view === 'hover' && !is_hover_enabled) || (view === 'sticky' && !is_sticky_enabled)) device = 'desktop';
		const elements = transform_field.get_elements(transform_props, device);
		let media_query: string | false = false;
		if (view === 'hover') view_selector = `${selector}:hover`;
		else if (view === 'sticky') view_selector = sticky_options.add_sticky_to_selectors(selector, el.is_sticky_module);
		else if (view === 'tablet') media_query = get_media_query('max_width_980');
		else if (view === 'phone') media_query = get_media_query('max_width_767');
		const mq = media_query ? { media_query } : {};
		if (position_locations[view] !== undefined) {
			const location = position_locations[view].replace(/_is_default.*$/, '');
			if (elements.transform.translateX === undefined) {
				if (['top_center', 'bottom_center', 'center_center'].includes(location)) elements.transform.translateX = '-50%';
				else if (view !== 'desktop') elements.transform.translateX = '0px';
			}
			if (elements.transform.translateY === undefined) {
				if (['center_left', 'center_right', 'center_center'].includes(location)) elements.transform.translateY = '-50%';
				else if (view !== 'desktop') elements.transform.translateY = '0px';
			}
		}
		if (!Object.keys(elements.transform).length && !elements.origin.length) continue;
		if (view !== 'hover' && view !== 'sticky' && animation_type !== '' && animation_type !== 'none' && animation_type !== 'fade') {
			const animated = transform_field.transformedAnimation(transform_props, animation_type, elements, get_module_order_class(wp, function_name) || '', device);
			if (animated) {
				set_style(wp, function_name, { ...animated.keyframe, ...mq });
				set_style(wp, function_name, { ...animated.animationRules, ...mq });
				set_style(wp, function_name, { selector: view_selector, declaration: animated.declaration, priority: el.style_priority, ...mq });
			}
		} else {
			let declaration = '';
			if (Object.keys(elements.transform).length) declaration += transform_field.getTransformDeclaration(transform_props, elements.transform, view);
			if (elements.origin.length) declaration += `transform-origin:${[...elements.origin, ...(important ? ['!important'] : [])].join(' ')};`;
			set_style(wp, function_name, { selector: view_selector, declaration, priority: el.style_priority, ...mq });
			// A sticky module that uses transform says so (jQuery offsets() gets the edge of the transformed module).
			if (view !== 'sticky' && el.is_sticky_module) add_classname(el, 'et_pb_sticky--has-transform');
		}
	}
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::setup_hover_transitions 4.27.6
// (the module's transition fields from the Visual Builder dump: get_transition_fields_css_props())
function setup_hover_transitions(el: Element): [string[], string[]] {
	const module = vb_dump().modules[el.slug];
	const transitions: string[] = [], selectors: string[] = [];
	const props = el.props;
	for (const [prop_name, css_props] of Object.entries(module?.transitions ?? {})) {
		// background is a special case because it also contains the "background_color" property.
		if (prop_name === 'background') {
			if (!hover_options.get_value('background_color', props) && !hover_options.get_value('background_image', props)
				&& !sticky_options.get_value('background_color', props) && !sticky_options.get_value('background_image', props)) continue;
		} else if (php_empty_value(props[`${prop_name}__hover`]) && php_empty_value(props[`${prop_name}__sticky`])) continue;
		// continue if sticky / hover option is not enabled.
		if (!hover_options.is_enabled(prop_name, props) && !(props.sticky_transition === 'on' && sticky_options.is_enabled(prop_name, props))) continue;
		transitions.push(...Object.keys(css_props));
		for (const selector of Object.values(css_props)) selectors.push(...(Array.isArray(selector) ? selector : [selector]));
	}
	return [transitions, selectors];
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_transition_style 4.27.6
export function get_transition_style(el: Element, props: string[], device = 'desktop'): string {
	const duration = transition_options.get_duration(el.props, device), easing = transition_options.get_easing(el.props, device), delay = transition_options.get_delay(el.props, device);
	const transition_css = props.map(prop => `${esc_attr(prop)} ${esc_attr(duration)} ${esc_attr(easing)} ${esc_attr(delay)}`);
	// A sticky module with a sticky width animates its left too (fixed positioning in the sticky state).
	if (el.is_sticky_module && props.includes('width')) transition_css.push(`left ${esc_attr(duration)} ${esc_attr(easing)} ${esc_attr(delay)}`);
	return `transition: ${transition_css.join(', ')};`;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_hover_transitions 4.27.6
function process_hover_transitions(wp: WP, el: Element, function_name: string) {
	const [raw, raw_selectors] = setup_hover_transitions(el);
	if (!raw.length) return;
	const transitions = [...new Set(raw)];
	const selector = [...new Set(raw_selectors)].join(', ');
	const style = get_transition_style(el, transitions);
	set_style(wp, function_name, { selector, declaration: esc_html(style) });
	const tablet = get_transition_style(el, transitions, 'tablet');
	if (tablet !== style) set_style(wp, function_name, { selector, declaration: esc_html(tablet), media_query: get_media_query('max_width_980') });
	const phone = get_transition_style(el, transitions, 'phone');
	if (phone !== style || phone !== tablet) set_style(wp, function_name, { selector, declaration: esc_html(phone), media_query: get_media_query('max_width_767') });
}

// ---- Shared parts of the modules' renders ----

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_esc_attr 4.27.6 (a dynamic
// value with limited HTML, wp_kses() keeping strong, em and i, throws)
export function _esc_attr(el: Element, attribute: string, html: 'none' | 'limited' | 'full' = 'none', predefined_value?: string): string {
	let raw = el.attrs.get(attribute) ?? '';
	let formatted = el.props[attribute] ?? '';
	const dynamic_attributes = _get_enabled_dynamic_attributes(el.props);
	// More often than not content is not an attribute so we need to handle that special case.
	if (attribute === 'content' && !el.attrs.has('content')) { raw = el.content_unprocessed; formatted = el.content; }
	if (predefined_value !== undefined) formatted = predefined_value;
	if (!_is_dynamic_value(attribute, raw, dynamic_attributes)) return html === 'full' ? formatted : esc_html(formatted);
	if (html === 'limited') throw new Error(`BINA's dynamic content in [${el.slug}] ${attribute} (limited HTML: wp_kses() with strong, em and i) is not ported yet.`);
	// Dynamic content values are escaped when they are resolved so we do not want to double-escape them.
	return formatted;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::convert_smart_quotes_and_amp 4.27.6
// (not the fr_FR locale)
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::disable_wptexturize 4.27.6
// (added once, when the first element is made: "Disable wptexturize for code modules because it break things.")
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-module-use-detection.php ET_Builder_Module_Use_Detection::log_slug_used 4.27.6
// (WordPress's [gallery], its et_builder_valid_module_slugs addition: the modules log themselves as they render, _render)
// Log the shortcode tags used.
add_filter('pre_do_shortcode_tag', 'ET_Builder_Module_Use_Detection::log_slug_used', (wp: WP, override: unknown, tag: string, attrs: ShortcodeAtts | string) => {
	if (tag === 'gallery') log_slug_used(wp, tag, attrs instanceof Map ? attrs : new Map());
	return override;
}, 99, BUILDER_FRAMEWORK);
add_filter('no_texturize_shortcodes', 'ET_Builder_Element::disable_wptexturize', (_wp: WP, shortcodes: string[]) => [...shortcodes, 'et_pb_code', 'et_pb_fullwidth_code'], 10, BUILDER_FRAMEWORK);

export const convert_smart_quotes_and_amp = (text: string) => text.replaceAll('&#8220;', '&quot;').replaceAll('&#8221;', '&quot;').replaceAll('&#8243;', '&quot;')
	.replaceAll('&#8216;', '&#39;').replaceAll('&#8217;', '&#39;').replaceAll('&#x27;', '&#39;').replaceAll('&amp;', '&');

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_rel_values 4.27.6
const REL_VALUES = ['bookmark', 'external', 'nofollow', 'noreferrer', 'noopener'];

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_rel_attributes 4.27.6
export function get_rel_attributes(saved_value: string, add_tag = true): string {
	const rel_attributes: (string | undefined)[] = [];
	if (saved_value) {
		saved_value.split('|').forEach((selected_rel, index) => {
			if (!selected_rel || selected_rel === 'off') return;
			rel_attributes.push(REL_VALUES[index]);
		});
	}
	const attr = rel_attributes.length ? rel_attributes.map(v => v ?? '').join(' ') : '';
	return add_tag && attr !== '' ? ` rel="${esc_attr(attr)}"` : attr;
}

// A module's button icon views as render_button() takes them (et_pb_responsive_options()->get_property_values( $this->props, '<button>_icon' )).
export const custom_icons = (props: Record<string, string>, name: string) => {
	const v = get_property_values(props, name);
	return { custom_icon: v.desktop, custom_icon_tablet: v.tablet, custom_icon_phone: v.phone };
};

export type ButtonArgs = {
	button_id?: string; button_classname?: string[]; button_custom?: string; button_rel?: string; button_text?: string; button_text_escaped?: boolean;
	button_url?: string; custom_icon?: string; custom_icon_tablet?: string; custom_icon_phone?: string; display_button?: boolean; has_wrapper?: boolean;
	url_new_window?: string; multi_view_data?: string;
};

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::render_button 4.27.6
export async function render_button(wp: WP, args: ButtonArgs): Promise<string> {
	const a = {
		button_id: '', button_classname: [] as string[], button_custom: '', button_rel: '', button_text: '', button_text_escaped: false, button_url: '',
		custom_icon: '', custom_icon_tablet: '', custom_icon_phone: '', display_button: true, has_wrapper: true, url_new_window: '', multi_view_data: '', ...args,
	};
	// Do not proceed if display_button argument is false.
	if (!a.display_button) return '';
	const button_text = a.button_text_escaped ? a.button_text : esc_html(a.button_text);
	// Do not proceed if button_text argument is empty and not having multi view value.
	if (button_text === '' && !a.multi_view_data) return '';
	let button_classname = ['et_pb_button'];
	// Add multi view CSS hidden helper class when button text is empty on desktop mode.
	if (button_text === '' && a.multi_view_data) button_classname.push('et_multi_view_hidden');
	if (a.button_classname.length) button_classname = [...button_classname, ...a.button_classname];
	// Custom icon data attributes.
	const data_icon = async (icon: string, attribute: string) => {
		if (icon === '' || a.button_custom !== 'on') return '';
		if (et_pb_maybe_extended_icon(icon)) icon = esc_attr(await et_pb_get_extended_font_icon_value(wp, icon));
		return ` ${attribute}="${esc_attr(php_html_entity_decode(await et_pb_process_font_icon(wp, icon)))}"`;
	};
	return `${a.has_wrapper ? '<div class="et_pb_button_wrapper">' : ''}<a${a.button_id !== '' ? ` id="${esc_attr(a.button_id)}"` : ''} class="${esc_attr([...new Set(button_classname)].join(' '))}" href="${esc_url(a.button_url)}"`
		+ `${a.url_new_window === 'on' ? ' target="_blank"' : ''}${await data_icon(a.custom_icon, 'data-icon')}${get_rel_attributes(a.button_rel)}`
		+ `${await data_icon(a.custom_icon_tablet, 'data-icon-tablet')}${await data_icon(a.custom_icon_phone, 'data-icon-phone')}${a.multi_view_data}>${button_text}</a>${a.has_wrapper ? '</div>' : ''}`;
}
