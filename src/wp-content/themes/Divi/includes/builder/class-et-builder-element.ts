// ← wp-content/themes/Divi/includes/builder/class-et-builder-element.php: ET_Builder_Element, what every builder shortcode
// runs (_render) around its module's own render(), and the module styles (set_style / get_style). Ported for the
// structure elements and the batch-1 modules with their default settings and main content attributes (what a fresh
// element saved by the Visual Builder carries): any other attribute, a global preset, an older _builder_version
// (settings migrations), dynamic content or A/B testing throws "not ported yet".
//
// With default settings most of Divi's option processing (process_additional_options, process_custom_css_fields, sticky,
// scroll effects, animations, hover, link options, disabled_on) sets no styles and adds no classes, so it is left out; a
// module whose advanced fields do print with their defaults (a background color) passes that part as
// `process_additional_options`. The per-request state that shows (the order classes, the column settings and
// completion, the styles) is kept per request.
import type { WP } from '../../../../../wp-settings';
import { add_filter } from '../../../../../wp-includes/plugin';
import { THEME } from '../../theme';
import { php_class, type PhpValue } from '../../../../../php';
import { esc_attr, esc_html } from '../../../../../html';
import { get_option } from '../../../../../wp-includes/option';
import { get_post_meta } from '../../../../../wp-includes/post';
import { do_shortcode, has_shortcode, type ShortcodeAtts } from '../../../../../wp-includes/shortcodes';
import { esc_url } from '../../../../../wp-includes/formatting';
import { et_builder_convert_line_breaks, et_builder_get_element_style_css, et_builder_process_range_value, et_builder_replace_code_content_entities, et_builder_set_element_font, et_builder_set_reset_font_style, et_fb_process_shortcode, et_pb_fix_shortcodes, et_pb_get_alignment } from './functions';
import { generate_responsive_css, get_any_value, get_default_value, get_property_values, get_responsive_status, is_responsive_enabled } from './module/helpers/ResponsiveOptions';
import * as sticky_options from './module/helpers/StickyOptions';
import { get_breakpoint_by_font_value, get_font_selector } from './module/helpers/Font';
import { process_extended_icon } from './module/helpers/StyleProcessor';
import { et_pb_check_and_convert_icon_raw_value, et_pb_maybe_extended_icon } from './feature/icon-manager/ExtendedFontIcons';
import { vb_dump } from './frontend-builder/dump';
import * as hover_options from './module/helpers/HoverOptions';
import { et_global_settings_get_value, field_base_name, get_global_setting_name, module_definition, type ModuleDefinition, type ModuleField } from './module-fields';

// A module instance while it renders ($this): its slug (the module class's: et_pb_toggle renders et_pb_accordion_item),
// its unprocessed attributes, props, classes, processed content, and its styles' priority (a child module's is 11).
export type Element = {
	slug: string; attrs: ShortcodeAtts; props: Record<string, string>; classname: string[]; content: string; content_unprocessed: string;
	style_priority: number;
	is_sticky_module: boolean; // $this->is_sticky_module: a module that sticks (sticky_position), not inside another sticky one
};
export type Render = (wp: WP, el: Element, attrs: ShortcodeAtts, content: string, render_slug: string) => Promise<string>;
// const DEFAULT_PRIORITY
export const DEFAULT_PRIORITY = 10;

// What a row tells its columns ($et_pb_all_column_settings[ regular_row | internal_row ]).
type ColumnSettings = { keep_column_padding_mobile: string; et_pb_columns_counter: number };
// A style as self::$styles keeps it (per media query, per selector).
type Style = { declaration: string; priority?: number; critical?: boolean };
type State = {
	module_order: Map<string, number>;                        // self::$_indices[ <the current layout's group> ][ INDEX_MODULE_ORDER ]
	indices: Map<string, Map<string, number>>;                // the module orders by group: 'default', or a Theme Builder layout's post type
	theme_builder_layout: { id: number; type: string }[];     // self::$theme_builder_layout
	modules_used: Set<string>;                                // ET_Builder_Module_Use_Detection's _modules_used (logged as each renders)
	all_column_settings: Record<string, ColumnSettings>;      // global $et_pb_all_column_settings
	column_completion: number;                                // global $et_pb_column_completion
	styles: Map<string, Map<string, Style>>;                  // self::$styles['post']: media query -> selector -> style
	atf_sections: Map<string, number>;                        // ET_Builder_Critical_CSS::$_atf_sections (the sections' attributes)
	critical_styles: boolean;                                 // ET_Builder_Critical_CSS::set_style is on et_builder_set_style
	globals: Record<string, unknown>;                         // the modules' globals ($et_pb_accordion_item_number, $et_pb_tab_titles, …)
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
			indices, theme_builder_layout, modules_used: new Set(), all_column_settings: {}, column_completion: 0, styles: new Map(), atf_sections: new Map(), critical_styles: false, globals: {},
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

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::generate_css_filters 4.27.6
// (default settings: no blend mode and no filters, so no styles; a column passes the blend mode through)
export const generate_css_filters = (function_name: string) => (function_name === 'et_pb_column' ? ' et_pb_css_mix_blend_mode_passthrough' : '');

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::video_background 4.27.6 (no video)
export const video_background = (_el: Element) => '';
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_parallax_image_background 4.27.6 (no image)
export const get_parallax_image_background = (_el: Element) => '';
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::background_pattern 4.27.6 (no pattern)
export const background_pattern = (_el: Element) => '';
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::background_mask 4.27.6 (no mask)
export const background_mask = (_el: Element) => '';

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_text_orientation_classname 4.27.6
// (one orientation for every device)
export function get_text_orientation_classname(el: Element, print_default = false): string {
	let text_orientation = el.props.text_orientation ?? '';
	text_orientation = text_orientation === 'justify' ? 'justified' : text_orientation;
	const classname = text_orientation !== '' ? ` et_pb_text_align_${text_orientation}` : '';
	return classname !== '' ? classname : (print_default ? ' et_pb_text_align_left' : '');
}

// version_compare( $a, $b ) for dotted numbers.
function version_compare(a: string, b: string): number {
	const x = a.split('.').map(Number), y = b.split('.').map(Number);
	for (let i = 0; i < Math.max(x.length, y.length); i++) {
		if (x[i] === undefined || y[i] === undefined) return x[i] === undefined ? -1 : 1;
		if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
	}
	return 0;
}

// The last settings migration (ET_Builder_Module_Settings_Migration, SocialMediaFollowNetworkTwitterToX): content saved by
// an older builder is migrated on the 'et_pb_module_shortcode_attributes' filter, which is not ported.
const LAST_MIGRATION = '4.22.2';

// The attributes every element may carry with their default (no-op) values; each element adds its own.
const COMMON_DEFAULTS: Record<string, string[] | null> = {
	_builder_version: null,     // checked against the migrations
	_module_preset: null,       // a global preset's id (its settings are merged first), or "default"
	global_colors_info: ['{}'],
	hover_enabled: ['0', '1'],
	sticky_enabled: ['0'],
};

// The settings whose processing is ported, beyond each module's own `allowed` list: a predicate per processor (a field of
// that kind, by its name and definition), any value and any variant (tablet, phone, hover, sticky) rendered.
type PortedSetting = (name: string, field: ModuleField, slug: string) => boolean;
const ported_settings: PortedSetting[] = [];
export const port_setting = (predicate: PortedSetting) => { ported_settings.push(predicate); };

// What BINA renders: an attribute the module lists in `allowed` (or a common one), a setting of the module (its fields, from
// module-fields.json) left at its default (or a variant left empty / off), or a setting whose processing is ported. Anything
// else is a feature not ported yet, named.
async function check_default_settings(wp: WP, slug: string, attrs: ShortcodeAtts, allowed: Record<string, string[] | null>, options: Pick<ModuleOptions, 'responsive' | 'hover'> = {}) {
	const definition = module_definition(slug);
	for (const [name, value] of attrs) {
		const variant = /^(.+?)(_tablet|_phone|_last_edited|__hover_enabled|__hover)$/.exec(name);
		if (variant && (variant[2].startsWith('__') ? options.hover : options.responsive)?.includes(variant[1])) continue;
		const values = name in allowed ? allowed[name] : name in COMMON_DEFAULTS ? COMMON_DEFAULTS[name] : undefined;
		if (values === null || (values !== undefined && values.includes(value))) continue;
		const { base, variant: suffix } = field_base_name(name);
		const field = definition?.fields[base] ?? (definition && base in definition.default_props ? { type: 'prop', default: definition.default_props[base] } : undefined);
		if (field && !(base in allowed)) {
			if (suffix === '' && [field.default, field.default_on_front].some(d => typeof d === 'string' && d === value)) continue;
			if (suffix === '' && value === '' && [field.default, field.default_on_front].every(d => d === undefined || d === null || d === '')) continue;
			if (suffix !== '' && (value === '' || (/_enabled$|_last_edited$/.test(suffix) && value.startsWith('off')))) continue;
			if (ported_settings.some(p => p(base, field, slug))) continue;
		}
		if (wp.not_ported) { wp.not_ported.push(`[${slug}] ${name}="${value}"`); continue; }
		throw new Error(`BINA's [${slug}] attribute ${name}="${value}" is not ported yet.`);
	}
	const version = attrs.get('_builder_version') ?? '';
	if (!/^\d+(\.\d+)*$/.test(version) || version_compare(version, LAST_MIGRATION) < 0) {
		throw new Error(`BINA's settings migrations ([${slug}] saved by builder version "${version}") are not ported yet.`);
	}
}

// ---- Global presets ----

type PresetTree = Record<string, { default?: string; presets?: Record<string, { settings?: Record<string, string> }> }>;
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::_normalize_global_presets 4.27.6
// (global colors in a preset throw in get_module_presets_settings)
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
		}
		tree[module] = { presets, ...(typeof structure.default === 'string' ? { default: structure.default } : {}) };
	}
	return tree;
};

// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::maybe_convert_module_type 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::_convert_section_type 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::_convert_column_type 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/global-presets/Settings.php ET_Builder_Global_Presets_Settings::_convert_slide_type 4.27.6
// (no fullwidth sliders yet: a slide is et_pb_slide; a column's specialty section from $et_pb_parent_section_type, here
// the section being rendered)
function maybe_convert_module_type(wp: WP, type: string, attrs: ShortcodeAtts): string {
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
// (global colors in a preset throw)
export async function get_module_presets_settings(wp: WP, module_slug: string, attrs: ShortcodeAtts): Promise<Record<string, string>> {
	const tree = (await presets_of(wp))[module_slug];
	const asked = attrs.get('_module_preset');
	const preset_id = asked && tree?.presets?.[asked] ? asked : (tree?.default ?? '_initial');
	const settings = { ...(tree?.presets?.[preset_id]?.settings ?? {}) };
	const gc = settings.global_colors_info;
	if (gc && gc !== '{}' && gc !== '[]') throw new Error(`BINA's global colors in a preset ([${module_slug}]) are not ported yet.`);
	return Object.fromEntries(Object.entries(settings).map(([k, v]) => [k, String(v ?? '')]));
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_maybe_add_global_presets_settings 4.27.6
// (the public site: the preset's settings under the element's own attributes, array_merge's order)
async function maybe_add_global_presets_settings(wp: WP, render_slug: string, attrs: ShortcodeAtts): Promise<ShortcodeAtts> {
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
	// The settings whose tablet and phone values (_tablet, _phone, _last_edited) and hover values (__hover, __hover_enabled)
	// the module renders (through generate_styles): their attributes take any value.
	responsive?: string[];
	hover?: string[];
	before_render?: (wp: WP, el: Element) => void | Promise<void>;
	// The styles the module's advanced fields set with its default settings (process_additional_options).
	process_additional_options?: (wp: WP, el: Element, render_slug: string) => void | Promise<void>;
};

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_render 4.27.6
// (front end, default settings: see the top of this file)
export async function _render(wp: WP, render_slug: string, attrs: ShortcodeAtts, content: string, render: Render, options: ModuleOptions): Promise<string> {
	// ET_Builder_Module_Use_Detection::log_slug_used (pre_do_shortcode_tag): the late detection's modules
	builder_state(wp).modules_used.add(render_slug);
	set_order_class(wp, render_slug);
	// The Visual Builder's shortcode object (et_fb_process_shortcode): the element as builder data instead of HTML.
	const fb = fb_processing(wp);
	if (fb) {
		// (no presets merged in the Visual Builder: render_as_builder_data leaves out the values that are the preset's)
		await check_default_settings(wp, render_slug, new Map([...attrs].filter(([k]) => k !== '_i' && k !== '_address')), options.allowed, options);
		return render_as_builder_data(wp, render_slug, attrs, content, fb, options.slug ?? render_slug) as unknown as string;
	}
	attrs = await maybe_add_global_presets_settings(wp, render_slug, attrs);
	await check_default_settings(wp, render_slug, attrs, options.allowed, options);
	// et_is_ab_testing_active( $post_id ): the main post's A/B test.
	const post_id = wp.globals.post?.ID ?? 0;
	if (post_id && (await get_post_meta(wp, post_id, '_et_pb_use_ab_testing')) === 'on') throw new Error("BINA's A/B testing is not ported yet.");
	// $this->props = shortcode_atts( resolve_conditional_defaults(), $attrs ): the defaults the render reads (the module's own
	// `defaults` over the dumped ones: those that are computed per request, as the accent color).
	const el: Element = {
		slug: options.slug ?? render_slug, attrs, props: { ...resolve_conditional_defaults(options.slug ?? render_slug, render_slug, attrs), ...options.defaults, ...Object.fromEntries(attrs) },
		classname: [], content: '', content_unprocessed: content,
		style_priority: DEFAULT_PRIORITY + (options.child ? 1 : 0), is_sticky_module: false,
	};
	// Sticky: whether this module sticks ($is_inside_sticky_module from $is_parent_sticky_module); a sticky module makes the modules
	// rendered after it "inside" one (Divi's global is set, never reset, for the rest of the page). Not for a global module's parent.
	const sticky_state = builder_state(wp).globals as { is_parent_sticky_module?: boolean };
	if (!['et_pb_section', 'et_pb_row', 'et_pb_row_inner'].includes(render_slug) || !el.props.global_module) {
		el.is_sticky_module = sticky_options.is_sticky_module(el.props, !!sticky_state.is_parent_sticky_module);
		if (el.is_sticky_module) sticky_state.is_parent_sticky_module = true;
	}
	await maybe_remove_global_default_values_from_props(wp, el);
	await options.before_render?.(wp, el);
	// _resolve_value( 'content' ): dynamic content.
	if (content.includes('@ET-DC@')) throw new Error("BINA's dynamic content is not ported yet.");
	// Set empty TinyMCE content '&lt;br /&gt;<br />' as empty string.
	if (content.replace(/[^a-z]/g, '') === 'ltbrgtbr') content = '';
	if (!options.is_structure_element) {
		// Line breaks should be converted before do_shortcode to avoid legit rendered shortcode line breaks being trimmed.
		if (options.use_raw_content) content = et_builder_convert_line_breaks(et_builder_replace_code_content_entities(content));
		content = et_pb_fix_shortcodes(content, !!options.use_raw_content);
		// et_maybe_enable_embed_shortcode( $content, true )
		if (has_shortcode(wp, content, 'embed')) throw new Error("BINA's [embed] in a module (et_maybe_enable_embed_shortcode) is not ported yet.");
		el.content = await do_shortcode(wp, content);
	}
	el.props.content = el.content;
	await process_additional_options(wp, el, render_slug, options);
	// Automatically add slug as classname for module that uses other module's shortcode callback.
	if (el.slug !== render_slug) add_classname(el, el.slug);
	// Automatically add default classnames.
	add_classname(el, ['et_pb_module', render_slug, get_module_order_class(wp, render_slug)]);
	return render(wp, el, attrs, content, render_slug);
}

// ET_Builder_Element::get_module_slugs_by_post_type(): every builder shortcode (main-modules.ts registers them).
export const module_slugs: string[] = [];

// ---- The Visual Builder's shortcode object ----

// global $et_fb_processing_shortcode_object, with what et_fb_process_shortcode() passes the shortcode's callback beyond the
// shortcode API's arguments ($parent_address and $parent_type; no global modules or Theme Builder areas here).
export type FbContext = { parent_address: string; parent_type: string };
const fb_contexts = new WeakMap<WP, FbContext | null>();
export const fb_processing = (wp: WP): FbContext | null => fb_contexts.get(wp) ?? null;
export const set_fb_processing = (wp: WP, context: FbContext | null) => { fb_contexts.set(wp, context); };

// What render_as_builder_data() returns: the element as the Visual Builder's app reads it.
export type BuilderData = Record<string, unknown>;

// What generate_element_address() keeps that the builder data reads: the module item index (a child module's position in its
// module), per request.
const module_item_index = new WeakMap<WP, number>();

// html_entity_decode() as PHP 8 does it (HTML 4.01 entities; ENT_QUOTES by default, ENT_COMPAT for builder content): numeric
// entities, the named ones Divi's content and attributes carry; another named entity throws.
const HTML401: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00a0', hellip: '\u2026', lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201c', rdquo: '\u201d', ndash: '\u2013', mdash: '\u2014', copy: '\u00a9', reg: '\u00ae', trade: '\u2122', laquo: '\u00ab', raquo: '\u00bb', middot: '\u00b7', bull: '\u2022', larr: '\u2190', rarr: '\u2192' };
function php_html_entity_decode(s: string, quotes: 'quotes' | 'compat' = 'quotes'): string {
	return s.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/g, (m, e: string) => {
		if (e[0] === '#') {
			const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
			if (code === 39 && quotes === 'compat') return m; // single quotes only with ENT_QUOTES
			if (!code || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) || (code >= 0x80 && code <= 0x9f)) return m;
			return String.fromCodePoint(code);
		}
		if (e === 'apos') return m; // not an HTML 4.01 entity
		const c = HTML401[e];
		if (c === undefined) throw new Error(`BINA's entity &${e}; in builder data is not ported yet (html_entity_decode's full table).`);
		return c;
	});
}

// The parents' props their items read in the Visual Builder (see render_as_builder_data), per request.
const vb_parent_props = new WeakMap<WP, Map<string, string>>();
const php_str_value = (v: unknown) => (v === null || v === undefined || v === false ? '' : v === true ? '1' : String(v));

// get_default_props()'s values every element has besides its fields (in its order).
const DEFAULT_PROPS_EXTRAS: Record<string, string> = {
	disabled: 'off', disabled_on: '', global_module: '', temp_global_module: '', global_parent: '', temp_global_parent: '', saved_tabs: '',
	ab_subject: '', ab_subject_id: '', ab_goal: '', locked: '', template_type: '', inline_fonts: '', collapsed: '', global_colors_info: '{}', display_conditions: '',
};

// et_fb_prepare_tag()'s aliases: the module whose component renders another's.
const FB_TAG_ALIASES: Record<string, string> = { et_pb_accordion_item: 'et_pb_toggle' };

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::render_as_builder_data 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::has_line_breaks 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::generate_element_address 4.27.6
// (the module item index only: the address comes from et_fb_process_shortcode)
// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_prepare_tag 4.27.6
// (the module class's properties and fields from the dump, frontend-builder/dump.ts; no global modules (their attributes are
// refused by _render's check), presets or Theme Builder areas. In PHP _render also runs the module's option processing first,
// whose styles are not output in the Visual Builder: left out here.)
async function render_as_builder_data(wp: WP, render_slug: string, atts: ShortcodeAtts, content: string, fb: FbContext, this_slug: string): Promise<BuilderData> {
	const dump = vb_dump();
	const module = dump.modules[this_slug]; // $this
	if (!module) throw new Error(`BINA's [${this_slug}] in the Visual Builder is not ported yet (not in the dump).`);
	// A module rendered by another's callback: the rendering module's fields and properties where PHP reads them from it.
	// (self::get_module( $render_slug ): none for an additional shortcode slug, the inner column)
	const rendering = render_slug !== this_slug ? dump.modules[render_slug] : undefined;
	const fields = { ...module.fields, ...(rendering?.fields ?? {}) };
	let { parent_type } = fb;
	const { parent_address } = fb;
	let function_name_processed = FB_TAG_ALIASES[render_slug] ?? render_slug;
	let output_render_slug = render_slug;
	if (parent_type === 'et_pb_specialty_column' && render_slug === 'et_pb_row') output_render_slug = function_name_processed = 'et_pb_row_inner';
	if (parent_type === 'et_pb_row_inner' && render_slug === 'et_pb_column') output_render_slug = function_name_processed = 'et_pb_column_inner';
	const real_parent_type = parent_type;
	// generate_element_address(): a child module counts within its module; any other element starts the count again.
	const is_child_module = dump.modules[render_slug]?.type === 'child' && !render_slug.includes('_column');
	module_item_index.set(wp, is_child_module ? (module_item_index.get(wp) ?? -1) + 1 : -1);
	// The module's preset (global_presets_manager->get_module_presets_settings): a value that is the preset's is left out.
	const module_preset_settings = await get_module_presets_settings(wp, maybe_convert_module_type(wp, this_slug, atts), atts);
	// $this->props as _render makes them: get_default_props() (each field's default_on_front, else default, then the extras every
	// element has), resolve_conditional_defaults() (a default that depends on another setting; the suffixed attributes added),
	// shortcode_atts() with the element's attributes, and every value a string (_decode_double_quotes runs str_replace on each).
	const props = new Map<string, unknown>();
	for (const [key, [, def, default_on_front]] of Object.entries(fields)) props.set(key, default_on_front !== null ? default_on_front : def !== null ? def : '');
	for (const [key, value] of Object.entries(DEFAULT_PROPS_EXTRAS)) props.set(key, value);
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
	// What the modules' before_render() writes into the props that the builder data shows: the Pricing Tables' and the Slider's
	// sticky_transition handed to their items (PricingTables::before_render / PricingTablesItem::before_render, Slider's
	// $et_pb_slider / SliderItem::before_render).
	const parents = vb_parent_props.get(wp) ?? new Map<string, string>();
	vb_parent_props.set(wp, parents);
	if (render_slug === 'et_pb_pricing_tables' || render_slug === 'et_pb_slider') parents.set(render_slug, php_str_value(props.get('sticky_transition') ?? 'on'));
	if (render_slug === 'et_pb_pricing_table') props.set('sticky_transition', parents.get('et_pb_pricing_tables') ?? 'on');
	if (render_slug === 'et_pb_slide' && parents.get('et_pb_slider')) props.set('sticky_transition', parents.get('et_pb_slider'));
	const php_str = (v: unknown) => (v === null || v === undefined || v === false ? '' : v === true ? '1' : typeof v === 'object' ? v : String(v));
	// Each value left out when it is its default (or the preset's).
	const attrs: Record<string, string> = {};
	for (const [key, raw] of props) {
		const prop = php_str(raw);
		if (typeof prop !== 'string') throw new Error(`BINA's composite settings ([${render_slug}] ${key}) in the Visual Builder are not ported yet.`);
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
				const preset_attribute_value = props.has(preset_attribute_name) ? php_str(props.get(preset_attribute_name)) : preset_default;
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
		shortcode_index: is_child_module ? module_item_index.get(wp)! : builder_state(wp).module_order.get(function_name_processed) ?? -1,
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
	if (module.module_items_config !== undefined) object.module_items_config = module.module_items_config;
	return object;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::et_pb_maybe_fix_specialty_columns 4.27.6
// (content its pattern does not match passes unchanged; a match goes to et_pb_fix_specialty_columns, not ported: throws)
function et_pb_maybe_fix_specialty_columns(content: string): string {
	if (/(\[et_pb_(row |row_inner) .*?\].*\[\/et_pb_(row |row_inner)\])/is.test(content)) {
		throw new Error("BINA's specialty section rows (et_pb_fix_specialty_columns) in the Visual Builder are not ported yet.");
	}
	return content;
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

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::set_style 4.27.6
// @ports wp-content/themes/Divi/core/components/data/Utils.php ET_Core_Data_Utils::sanitize_css_placeholders 4.27.6
// (no {$function_name}_css_selector or all_module_css_selector filters; no input placeholder selectors)
export function set_style(wp: WP, function_name: string, style: StyleArgs) {
	for (const item of Array.isArray(style.selector) ? style.selector : [style.selector]) {
		if (/::-webkit-input-placeholder|::-moz-placeholder|:-ms-input-placeholder/.test(item) && item.split(',').map(x => x.trim()).filter(Boolean).length > 1) {
			throw new Error("BINA's placeholder selectors (sanitize_css_placeholders) are not ported yet.");
		}
		_set_style(wp, function_name, { ...style, selector: item });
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
	// et_builder_maybe_wrap_css_selectors(): not a custom post type's builder content (unified-cpt throws).
	selector = selector.replace(/<[^>]*>/g, '').trim(); // wp_strip_all_tags()
	// New lines are saved as || in CSS Custom settings, remove them.
	declaration = declaration.replace(/\|\|/g, '');
	// get_style_key(): a Theme Builder layout's styles are kept under its id, for its own styles manager.
	if (is_theme_builder_layout(wp)) throw new Error("BINA's styles of a Theme Builder layout's modules are not ported yet.");
	const media_query = style.media_query || 'general';
	const s = builder_state(wp);
	let styles = s.styles.get(media_query);
	if (!styles) s.styles.set(media_query, styles = new Map());
	const current: Style = styles.get(selector) ?? { declaration: '' };
	const merged: Style = { ...current, declaration: styles.has(selector) ? `${current.declaration} ${declaration}` : declaration };
	if (style.priority !== undefined) merged.priority = Math.trunc(Number(style.priority)) || 0;
	if (s.critical_styles) merged.critical = true; // apply_filters( 'et_builder_set_style' )
	styles.set(selector, merged);
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_style 4.27.6 (no
// internal styles, no free form styles, no user fonts)
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::compare_by_priority 4.27.6
// The page's styles: the ones set above the fold (critical) or the others.
export function get_style(wp: WP, critical = false): string {
	const styles_array = builder_state(wp).styles;
	if (!styles_array.size) return '';
	// make sure styles in the array ordered by media query correctly from bigger to smaller screensize.
	const order = [...new Set(['general', ...Object.values(MEDIA_QUERIES)])];
	const media_queries = [...order.filter(mq => styles_array.has(mq)), ...[...styles_array.keys()].filter(mq => !order.includes(mq))];
	let output = '';
	for (const media_query of media_queries) {
		const wrap_into_media_query = media_query !== 'general';
		// sort styles by priority (a stable sort, as PHP 8's).
		const styles = [...styles_array.get(media_query)!].sort((a, b) => (a[1].priority || DEFAULT_PRIORITY) - (b[1].priority || DEFAULT_PRIORITY));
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
	render_slug: string; base_attr_name: string; css_property?: string | string[]; selector?: string; important?: boolean; additional_css?: string;
	type?: string; priority?: number | string; responsive?: boolean; hover?: boolean; sticky?: boolean; utility_arg?: string;
	processor?: 'process_extended_icon';
	hover_selector?: string; hover_pseudo_selector_location?: string; sticky_pseudo_selector_location?: string;
};

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::generate_styles 4.27.6
// (the desktop value: hover and sticky values come from attributes not ported yet, so they set no styles; the one
// processor of the ported modules, process_extended_icon)
export async function generate_styles(wp: WP, el: Element, args: GenerateStylesArgs): Promise<void> {
	const a = { selector: '%%order_class%%', important: false, additional_css: '', type: '', priority: '', responsive: true, hover: true, css_property: '',
		hover_selector: '', hover_pseudo_selector_location: 'order_class', ...args };
	// Responsive Options.
	if (a.responsive) {
		const values = get_property_values(el.props, a.base_attr_name);
		if (a.processor === 'process_extended_icon') {
			await process_extended_icon(wp, a.selector, values, { render_slug: a.render_slug, important: a.important, utility_arg: a.utility_arg ?? '' });
		} else {
			// Append important tag to responsive's additional css.
			const additional_css = a.important ? ` !important;${a.additional_css}` : `; ${a.additional_css}`;
			generate_responsive_css(wp, values, a.selector, a.css_property, a.render_slug, additional_css, a.type, a.priority);
		}
	}
	// Hover Option.
	if (a.hover) {
		const hover_value = hover_options.get_value(a.base_attr_name, el.props);
		const hover_selector = a.hover_selector !== '' ? a.hover_selector
			: a.hover_pseudo_selector_location === 'order_class' ? hover_options.add_hover_to_order_class(a.selector) : hover_options.add_hover_to_selectors(a.selector);
		if (a.processor && hover_value) throw new Error(`BINA's hover values through a style processor ([${a.render_slug}] ${a.base_attr_name}) are not ported yet.`);
		if (hover_value) set_style(wp, a.render_slug, { selector: hover_selector, declaration: generate_declaration(a.css_property, hover_value, a.important, a.additional_css) });
	}
	// Sticky Option: sticky values are refused by _render's check.
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::setup_hover_transitions 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_hover_transitions 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_transition_style 4.27.6
// (the module's transition fields from the Visual Builder dump; the transition duration, easing and delay at their defaults
// (300ms ease 0ms: their attributes are refused by _render's check), so the same on every device; no sticky)
async function process_hover_transitions(wp: WP, el: Element, function_name: string) {
	if (!Object.entries(el.props).some(([k, v]) => k.endsWith('__hover_enabled') && v.startsWith('on'))) return; // (nothing to transition)
	const module = vb_dump().modules[el.slug];
	if (!module?.transitions) throw new Error(`BINA's hover transitions of [${el.slug}] are not ported yet (not in the dump).`);
	const transitions: string[] = [], selectors: string[] = [];
	for (const [prop_name, css_props] of Object.entries(module.transitions)) {
		if (prop_name === 'background') {
			if (!hover_options.get_value('background_color', el.props) && !hover_options.get_value('background_image', el.props)) continue;
		} else if (!el.props[`${prop_name}__hover`]) continue;
		if (!hover_options.is_enabled(prop_name, el.props)) continue;
		transitions.push(...Object.keys(css_props));
		for (const selector of Object.values(css_props)) selectors.push(...(Array.isArray(selector) ? selector : [selector]));
	}
	if (!transitions.length) return;
	const style = `transition: ${[...new Set(transitions)].map(p => `${esc_attr(p)} 300ms ease 0ms`).join(', ')};`;
	set_style(wp, function_name, { selector: [...new Set(selectors)].join(', '), declaration: esc_html(style) });
}

// ---- The design settings (process_additional_options) ----

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_additional_options 4.27.6
// (each advanced field group in Divi's order; the groups not ported generically yet are the module's own `process_additional_options`,
// which prints what their default settings print: the settings check refuses any other value)
async function process_additional_options(wp: WP, el: Element, function_name: string, options: ModuleOptions) {
	const definition = element_definition(el, function_name);
	if (!definition || definition.advanced_fields === (false as unknown)) return;
	await process_advanced_fonts_options(wp, el, function_name);
	await options.process_additional_options?.(wp, el, function_name);
	await process_hover_transitions(wp, el, function_name);
}

// The module whose settings an element's processing reads: the render slug's (another module's callback renders with that
// module's advanced fields, as process_additional_options() swaps $module), else the element's own.
export const element_definition = (el: Element, function_name: string): ModuleDefinition | undefined => module_definition(function_name) ?? module_definition(el.slug);
// PHP's empty() and intval() for setting values.
const php_empty_value = (v: unknown) => v === undefined || v === null || v === '' || v === '0' || v === false || (Array.isArray(v) && !v.length);
const php_intval = (v: unknown) => { const m = /^\s*([+-]?\d+)/.exec(String(v ?? '')); return m ? Number(m[1]) : 0; };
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

// What a module's advanced_fields['margin_padding'] says: its css selectors (and whether it has selective padding
// selectors) and which values are !important.
export type MarginPadding = { main_css_element: string; main?: string; margin?: string; padding?: string; important?: 'all' | string[]; selective_padding?: boolean };

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::custom_margin_is_used 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_advanced_custom_margin_options 4.27.6
// (desktop: the custom margin and padding a module has by default; no responsive, hover or sticky values, not a sticky
// module)
export function process_advanced_custom_margin_options(wp: WP, el: Element, function_name: string, css: MarginPadding) {
	const used = Object.entries(el.props).some(([attr, value]) => !!value && value !== '0' && (attr.includes('custom_margin') || attr.includes('custom_padding')));
	if (!used) return;
	const important_options = Array.isArray(css.important) ? css.important : [];
	const use_global_important = css.important === 'all';
	let style = '', style_padding = '', style_margin = '';
	const custom_margin = el.props.custom_margin ?? '', custom_padding = el.props.custom_padding ?? '';
	if (custom_padding !== '') {
		const padding_styling = et_builder_get_element_style_css(custom_padding, 'padding', important_options.includes('custom_padding') || use_global_important);
		if (css.padding) style_padding += padding_styling;
		else style += padding_styling;
		// Selective Paddings.
		if (css.selective_padding) throw new Error(`BINA's selective paddings ([${function_name}] custom_padding) are not ported yet.`);
	}
	if (custom_margin !== '') {
		const margin_styling = et_builder_get_element_style_css(custom_margin, 'margin', important_options.includes('custom_margin') || use_global_important);
		if (css.margin) style_margin += margin_styling;
		else style += margin_styling;
	}
	const rtrim = (s: string) => s.replace(/[ \t\n\r\0\x0B]+$/, '');
	if (style_padding !== '') set_style(wp, function_name, { selector: css.padding!, declaration: rtrim(style_padding), priority: el.style_priority });
	if (style_margin !== '') set_style(wp, function_name, { selector: css.margin ?? css.main_css_element, declaration: rtrim(style_margin), priority: el.style_priority });
	if (style !== '') set_style(wp, function_name, { selector: css.main || css.main_css_element, declaration: rtrim(style), priority: el.style_priority });
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_overflow_options 4.27.6
// (desktop: a module whose overflow default differs from the overflow fields' own, '', prints it; no hover or sticky
// values)
export function process_overflow_options(wp: WP, el: Element, function_name: string, selector: string) {
	for (const field of ['overflow-x', 'overflow-y']) {
		generate_responsive_css(wp, get_property_values(el.props, field, ''), selector, field, function_name, '', 'overflow');
	}
}

// ---- Shared parts of the modules' renders ----

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_esc_attr 4.27.6 (not
// dynamic content: that throws in _render)
export function _esc_attr(el: Element, attribute: string, html: 'none' | 'limited' | 'full' = 'none', predefined_value?: string): string {
	let formatted = el.props[attribute] ?? '';
	if (attribute === 'content' && !el.attrs.has('content')) formatted = el.content;
	if (predefined_value !== undefined) formatted = predefined_value;
	return html === 'full' ? formatted : esc_html(formatted);
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::convert_smart_quotes_and_amp 4.27.6
// (not the fr_FR locale)
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::disable_wptexturize 4.27.6
// (added once, when the first element is made: "Disable wptexturize for code modules because it break things.")
add_filter('no_texturize_shortcodes', 'ET_Builder_Element::disable_wptexturize', (_wp: WP, shortcodes: string[]) => [...shortcodes, 'et_pb_code', 'et_pb_fullwidth_code'], 10, THEME);

export const convert_smart_quotes_and_amp = (text: string) => text.replaceAll('&#8220;', '&quot;').replaceAll('&#8221;', '&quot;').replaceAll('&#8243;', '&quot;')
	.replaceAll('&#8216;', '&#39;').replaceAll('&#8217;', '&#39;').replaceAll('&#x27;', '&#39;').replaceAll('&amp;', '&');

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_rel_attributes 4.27.6
// (no rel values: the button_rel attribute is not ported yet)
export function get_rel_attributes(saved_value: string): string {
	if (saved_value) throw new Error(`BINA's rel attributes ("${saved_value}") are not ported yet.`);
	return '';
}

export type ButtonArgs = {
	button_id?: string; button_classname?: string[]; button_custom?: string; button_rel?: string; button_text?: string; button_text_escaped?: boolean;
	button_url?: string; custom_icon?: string; custom_icon_tablet?: string; custom_icon_phone?: string; display_button?: boolean; has_wrapper?: boolean;
	url_new_window?: string; multi_view_data?: string;
};

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::render_button 4.27.6 (no
// custom button icons: custom_button is not ported yet)
export function render_button(args: ButtonArgs): string {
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
	if (a.button_custom === 'on' && (a.custom_icon || a.custom_icon_tablet || a.custom_icon_phone)) throw new Error("BINA's custom button icons are not ported yet.");
	return `${a.has_wrapper ? '<div class="et_pb_button_wrapper">' : ''}<a${a.button_id !== '' ? ` id="${esc_attr(a.button_id)}"` : ''} class="${esc_attr([...new Set(button_classname)].join(' '))}" href="${esc_url(a.button_url)}"`
		+ `${a.url_new_window === 'on' ? ' target="_blank"' : ''}${get_rel_attributes(a.button_rel)}${a.multi_view_data}>${button_text}</a>${a.has_wrapper ? '</div>' : ''}`;
}
