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
import { esc_attr, esc_html } from '../../../../../html';
import { get_option } from '../../../../../wp-includes/option';
import { get_post_meta } from '../../../../../wp-includes/post';
import { do_shortcode, has_shortcode, type ShortcodeAtts } from '../../../../../wp-includes/shortcodes';
import { esc_url } from '../../../../../wp-includes/formatting';
import { et_builder_convert_line_breaks, et_builder_get_element_style_css, et_builder_replace_code_content_entities, et_pb_fix_shortcodes } from './functions';
import { generate_responsive_css, get_property_values } from './module/helpers/ResponsiveOptions';
import { process_extended_icon } from './module/helpers/StyleProcessor';

// A module instance while it renders ($this): its slug (the module class's: et_pb_toggle renders et_pb_accordion_item),
// its unprocessed attributes, props, classes, processed content, and its styles' priority (a child module's is 11).
export type Element = {
	slug: string; attrs: ShortcodeAtts; props: Record<string, string>; classname: string[]; content: string; content_unprocessed: string;
	style_priority: number;
};
export type Render = (wp: WP, el: Element, attrs: ShortcodeAtts, content: string, render_slug: string) => Promise<string>;
// const DEFAULT_PRIORITY
export const DEFAULT_PRIORITY = 10;

// What a row tells its columns ($et_pb_all_column_settings[ regular_row | internal_row ]).
type ColumnSettings = { keep_column_padding_mobile: string; et_pb_columns_counter: number };
// A style as self::$styles keeps it (per media query, per selector).
type Style = { declaration: string; priority?: number; critical?: boolean };
type State = {
	module_order: Map<string, number>;                        // self::$_indices['default'][ INDEX_MODULE_ORDER ]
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
		states.set(wp, s = {
			module_order: new Map(), all_column_settings: {}, column_completion: 0, styles: new Map(), atf_sections: new Map(), critical_styles: false, globals: {},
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

// How a module renders: the attributes it accepts (null: any value) and its defaults ($this->props), and the parts of
// ET_Builder_Module it overrides.
export type ModuleOptions = {
	allowed: Record<string, string[] | null>;
	defaults: Record<string, string>;
	is_structure_element: boolean;
	slug?: string;              // $this->slug, when it differs from the shortcode's (another module's callback)
	child?: boolean;            // $this->type === 'child'
	use_raw_content?: boolean;  // $this->use_raw_content (the Code module)
	global_defaults?: Record<string, string>; // the props' ET_Global_Settings values (not text_orientation)
	before_render?: (wp: WP, el: Element) => void | Promise<void>;
	// The styles the module's advanced fields set with its default settings (process_additional_options).
	process_additional_options?: (wp: WP, el: Element, render_slug: string) => void | Promise<void>;
};

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_render 4.27.6
// (front end, default settings: see the top of this file)
export async function _render(wp: WP, render_slug: string, attrs: ShortcodeAtts, content: string, render: Render, options: ModuleOptions): Promise<string> {
	set_order_class(wp, render_slug);
	await check_default_settings(wp, render_slug, attrs, options.allowed);
	// et_is_ab_testing_active( $post_id ): the main post's A/B test.
	const post_id = wp.globals.post?.ID ?? 0;
	if (post_id && (await get_post_meta(wp, post_id, '_et_pb_use_ab_testing')) === 'on') throw new Error("BINA's A/B testing is not ported yet.");
	// $this->props = shortcode_atts( resolve_conditional_defaults(), $attrs ): the defaults the render reads.
	const el: Element = {
		slug: options.slug ?? render_slug, attrs, props: { ...options.defaults, ...Object.fromEntries(attrs) }, classname: [], content: '', content_unprocessed: content,
		style_priority: DEFAULT_PRIORITY + (options.child ? 1 : 0),
	};
	// _maybe_remove_global_default_values_from_props(): a prop equal to its global setting is cleared (no presets).
	for (const [key, value] of Object.entries(options.global_defaults ?? {})) if (el.props[key] && el.props[key] !== '0' && el.props[key] === value) el.props[key] = '';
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
	await options.process_additional_options?.(wp, el, render_slug);
	// Automatically add slug as classname for module that uses other module's shortcode callback.
	if (el.slug !== render_slug) add_classname(el, el.slug);
	// Automatically add default classnames.
	add_classname(el, ['et_pb_module', render_slug, get_module_order_class(wp, render_slug)]);
	return render(wp, el, attrs, content, render_slug);
}

// ET_Builder_Element::get_module_slugs_by_post_type(): every builder shortcode (main-modules.ts registers them).
export const module_slugs: string[] = [];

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
	const a = { selector: '%%order_class%%', important: false, additional_css: '', type: '', priority: '', responsive: true, css_property: '', ...args };
	if (!a.responsive) return;
	const values = get_property_values(el.props, a.base_attr_name);
	if (a.processor === 'process_extended_icon') {
		return process_extended_icon(wp, a.selector, values, { render_slug: a.render_slug, important: a.important, utility_arg: a.utility_arg ?? '' });
	}
	// Append important tag to responsive's additional css.
	const additional_css = a.important ? ` !important;${a.additional_css}` : `; ${a.additional_css}`;
	generate_responsive_css(wp, values, a.selector, a.css_property, a.render_slug, additional_css, a.type, a.priority);
}

// ---- Advanced fields that print with default settings (process_additional_options) ----

// A font option group of a module's advanced_fields['fonts'] (its css main and color selectors, its old color option
// and that option's default).
export type FontGroup = {
	name: string; main: string | string[]; color?: string; hide_text_color?: boolean; hide_text_align?: boolean; old_option_ref?: string; text_color_default?: string;
};

// The font option slugs (desktop, tablet and phone values, and the responsive toggles).
const FONT_SLUGS = ['font', 'font_size', 'text_color', 'letter_spacing', 'line_height', 'text_align'].flatMap(s => [s, `${s}_tablet`, `${s}_phone`])
	.concat(['font_last_edited', 'text_color_last_edited', 'font_size_last_edited', 'line_height_last_edited', 'letter_spacing_last_edited', 'text_align_last_edited']);

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::font_options_are_used 4.27.6
const font_options_are_used = (props: Record<string, string>) => Object.entries(props).some(([attr, value]) => !!value && value !== '0'
	&& FONT_SLUGS.some(slug => attr.includes(`_${slug}`) || attr.includes(`${slug}_`)));

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_advanced_fonts_options 4.27.6
// (default settings: the font, size, letter spacing and line height props are their defaults and print nothing, and the
// list and quote options are empty on the front end; a text color that has a default prints; no hover, sticky or
// responsive values, no all caps)
export function process_advanced_fonts_options(wp: WP, el: Element, function_name: string, fonts: FontGroup[]) {
	if (!font_options_are_used(el.props)) return;
	for (const font of fonts) {
		let style = '';
		const text_color = el.props[`${font.name}_text_color`];
		// handle the value from old option.
		const old_option_val = font.old_option_ref ? el.props[font.old_option_ref] ?? '' : '';
		const default_value = old_option_val !== '' && font.text_color_default !== undefined ? font.text_color_default : '';
		if (text_color !== undefined && text_color !== '' && !font.hide_text_color && default_value !== text_color) {
			const declaration = `color: ${esc_html(text_color)}${esc_html(' !important')};`;
			if (font.color) set_style(wp, function_name, { selector: font.color, declaration, priority: el.style_priority });
			else style += `${declaration} `;
		}
		const text_align = el.props[`${font.name}_text_align`];
		if (text_align !== undefined && text_align !== '' && !font.hide_text_align) throw new Error(`BINA's font text alignment ([${function_name}] ${font.name}_text_align) is not ported yet.`);
		if (style === '') continue;
		for (const selector of Array.isArray(font.main) ? font.main : [font.main]) {
			set_style(wp, function_name, { selector, declaration: style.replace(/[ \t\n\r\0\x0B]+$/, ''), priority: el.style_priority });
		}
	}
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
