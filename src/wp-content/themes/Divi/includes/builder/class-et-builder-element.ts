// ← wp-content/themes/Divi/includes/builder/class-et-builder-element.php: ET_Builder_Element, what every builder shortcode
// runs (_render) around its module's own render(). Ported for sections, rows, columns and the Text module with their
// default settings (what a fresh element saved by the Visual Builder carries): any other attribute, a global preset, an
// older _builder_version (settings migrations), dynamic content or A/B testing throws "not ported yet".
//
// With default settings Divi's option processing (process_additional_options, process_custom_css_fields, sticky,
// scroll effects, animations, hover, link options, disabled_on) sets no styles and adds no classes, so it is left out;
// the per-request state that does show (the order classes, the column settings and completion) is kept per request.
import type { WP } from '../../../../../wp-settings';
import { esc_attr } from '../../../../../html';
import { get_option } from '../../../../../wp-includes/option';
import { get_post_meta } from '../../../../../wp-includes/post';
import { do_shortcode, has_shortcode, type ShortcodeAtts } from '../../../../../wp-includes/shortcodes';
import { et_pb_fix_shortcodes } from './functions';

// A module instance while it renders ($this): its slug, props, classes and processed content.
export type Element = { slug: string; props: Record<string, string>; classname: string[]; content: string };
export type Render = (wp: WP, el: Element, attrs: ShortcodeAtts, content: string, render_slug: string) => Promise<string>;

// What a row tells its columns ($et_pb_all_column_settings[ regular_row | internal_row ]).
type ColumnSettings = { keep_column_padding_mobile: string; et_pb_columns_counter: number };
type State = {
	module_order: Map<string, number>;                        // self::$_indices['default'][ INDEX_MODULE_ORDER ]
	all_column_settings: Record<string, ColumnSettings>;      // global $et_pb_all_column_settings
	column_completion: number;                                // global $et_pb_column_completion
};
const states = new WeakMap<WP, State>();
export function builder_state(wp: WP): State {
	let s = states.get(wp);
	if (!s) states.set(wp, s = { module_order: new Map(), all_column_settings: {}, column_completion: 0 });
	return s;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::set_order_class 4.27.6
// (outside a specialty section's column content: $et_pb_rendering_column_content is false)
function set_order_class(wp: WP, function_name: string) {
	const order = builder_state(wp).module_order;
	order.set(function_name, (order.get(function_name) ?? -1) + 1);
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_module_order_class 4.27.6
// (no Theme Builder or WP editor template suffix)
export function get_module_order_class(wp: WP, function_name: string): string | false {
	const index = builder_state(wp).module_order.get(function_name) ?? -1;
	return index === -1 ? false : `${function_name}_${index}`;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::add_classname 4.27.6
export function add_classname(el: Element, to_add: string | (string | false)[] | false, position?: number) {
	if (!to_add || (Array.isArray(to_add) && !to_add.length)) return; // empty()
	const classname = (Array.isArray(to_add) ? to_add : [to_add]) as string[];
	if (position !== undefined) el.classname.splice(position, 0, ...classname);
	else el.classname.push(...classname);
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::remove_classname 4.27.6
export function remove_classname(el: Element, to_remove: string) {
	el.classname = el.classname.filter(c => !!c && c !== to_remove); // array_filter(), array_diff()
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
	_module_preset: ['default'],
	global_colors_info: ['{}'],
	hover_enabled: ['0'],
	sticky_enabled: ['0'],
};

// What BINA renders: the element's attributes are its defaults. Anything else is a feature not ported yet.
async function check_default_settings(wp: WP, slug: string, attrs: ShortcodeAtts, allowed: Record<string, string[] | null>) {
	for (const [name, value] of attrs) {
		const values = name in allowed ? allowed[name] : name in COMMON_DEFAULTS ? COMMON_DEFAULTS[name] : undefined;
		if (values === undefined || (values !== null && !values.includes(value))) throw new Error(`BINA's [${slug}] attribute ${name}="${value}" is not ported yet.`);
	}
	const version = attrs.get('_builder_version') ?? '';
	if (!/^\d+(\.\d+)*$/.test(version) || version_compare(version, LAST_MIGRATION) < 0) {
		throw new Error(`BINA's settings migrations ([${slug}] saved by builder version "${version}") are not ported yet.`);
	}
	// _maybe_add_global_presets_settings(): a module type with presets gets their settings.
	const type = slug;
	const presets = await get_option(wp, 'et_divi_builder_global_presets_ng', {});
	const has_presets = typeof presets === 'string' ? presets.includes(`s:${type.length}:"${type}";`) : !!presets && typeof presets === 'object' && type in presets;
	if (has_presets) throw new Error(`BINA's global presets ([${slug}]) are not ported yet.`);
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_render 4.27.6
// (front end, default settings: see the top of this file)
export async function _render(wp: WP, render_slug: string, attrs: ShortcodeAtts, content: string, render: Render,
	options: { allowed: Record<string, string[] | null>; defaults: Record<string, string>; is_structure_element: boolean }): Promise<string> {
	set_order_class(wp, render_slug);
	await check_default_settings(wp, render_slug, attrs, options.allowed);
	// et_is_ab_testing_active( $post_id ): the main post's A/B test.
	const post_id = wp.globals.post?.ID ?? 0;
	if (post_id && (await get_post_meta(wp, post_id, '_et_pb_use_ab_testing')) === 'on') throw new Error("BINA's A/B testing is not ported yet.");
	// $this->props = shortcode_atts( resolve_conditional_defaults(), $attrs ): the defaults the render reads.
	const el: Element = { slug: render_slug, props: { ...options.defaults, ...Object.fromEntries(attrs) }, classname: [], content: '' };
	// _resolve_value( 'content' ): dynamic content.
	if (content.includes('@ET-DC@')) throw new Error("BINA's dynamic content is not ported yet.");
	// Set empty TinyMCE content '&lt;br /&gt;<br />' as empty string.
	if (content.replace(/[^a-z]/g, '') === 'ltbrgtbr') content = '';
	if (!options.is_structure_element) {
		content = et_pb_fix_shortcodes(content);
		// et_maybe_enable_embed_shortcode( $content, true )
		if (has_shortcode(wp, content, 'embed')) throw new Error("BINA's [embed] in a module (et_maybe_enable_embed_shortcode) is not ported yet.");
		el.content = await do_shortcode(wp, content);
	}
	el.props.content = el.content;
	// Automatically add default classnames.
	add_classname(el, ['et_pb_module', render_slug, get_module_order_class(wp, render_slug)]);
	return render(wp, el, attrs, content, render_slug);
}

// ET_Builder_Element::get_module_slugs_by_post_type(): every builder shortcode (main-modules.ts registers them).
export const module_slugs: string[] = [];
