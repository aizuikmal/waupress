// ← wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php: ET_Builder_Module_Helper_MultiViewOptions,
// which renders a module's element from its props for each view mode (desktop, tablet, phone, hover): the desktop output, and
// the other modes' content, attributes, styles, classes and visibility as a data-et-multi-view attribute that Divi's script
// swaps in. (No conditional values: no module of BINA sets them.)
import type { WP } from '../../../../../../../wp-settings';
import { esc_attr } from '../../../../../../../html';
import { esc_url, force_balance_tags } from '../../../../../../../wp-includes/formatting';
import { wp_json_encode } from '../../../../../../../wp-includes/functions';
import { safecss_filter_attr } from '../../../../../../../wp-includes/kses';
import { do_shortcode } from '../../../../../../../wp-includes/shortcodes';
import { et_get_image_srcset_sizes, et_is_responsive_images_enabled } from '../../../../core/functions';
import { get_module_order_class, type Element } from '../../class-et-builder-element';
import { et_pb_fix_shortcodes } from '../../functions';
import { is_enabled as responsive_is_enabled } from './ResponsiveOptions';
import { is_enabled as hover_is_enabled } from './HoverOptions';

export type Mode = 'desktop' | 'tablet' | 'phone' | 'hover';
export type Values = Partial<Record<Mode, string>>;
// What a module's multi_view_filter_value() is given.
export type FilterArgs = { context: 'content' | 'attrs' | 'styles' | 'classes' | 'visibility'; name?: string; mode: Mode; attr_key?: string; style_key?: string };
// The populated data: per context, per mode.
type Data = {
	content?: Values; attrs?: Partial<Record<Mode, Record<string, string>>>; styles?: Partial<Record<Mode, Record<string, string>>>;
	classes?: Partial<Record<Mode, { add?: string[]; remove?: string[] }>>; visibility?: Partial<Record<Mode, boolean>>;
};
export type MultiView = {
	el: Element;
	filter_value?: (raw_value: string, args: FilterArgs, mv: MultiView) => string | null | Promise<string | null>; // $module->multi_view_filter_value() (null: a WP_Error)
	filter_data?: (data: Data, mv: MultiView) => Data | Promise<Data>; // $module->multi_view_filter_data()
	inherited_props?: Record<string, unknown>; // $module->mv_inherited_props
	default_values: Record<string, Values>;
	custom_props: Record<string, Values>;
	cached_values: Record<string, Values>;
};

// @ports wp-content/themes/Divi/includes/builder/autoload.php et_pb_multi_view_options 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::__construct 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::set_module 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::set_inherited_props 4.27.6
export const et_pb_multi_view_options = (el: Element, filter_value?: MultiView['filter_value'], extra: Pick<MultiView, 'filter_data' | 'inherited_props'> = {}): MultiView =>
	({ el, filter_value, ...extra, default_values: {}, custom_props: {}, cached_values: {} });

// $this->pattern: greedy, as Divi's.
const PATTERN = /\{\{(.+)\}\}/g;
const MODES: Mode[] = ['desktop', 'tablet', 'phone', 'hover'];
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::get_modes 4.27.6
export const get_modes = (): Mode[] => [...MODES];
const DATA_ATTR_KEY = 'data-et-multi-view';
const php_empty = (v: unknown) => v === undefined || v === null || v === '' || v === '0' || v === false;

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::get_name_by_mode 4.27.6
export const get_name_by_mode = (name: string, mode: Mode) => (mode === 'tablet' || mode === 'phone' ? `${name}_${mode}` : mode === 'hover' ? `${name}__hover` : name);

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::get_prepped_props 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::get_module_props 4.27.6
function get_prepped_props(mv: MultiView): Record<string, string> {
	const props: Record<string, string> = { ...mv.el.props };
	if (php_empty(props.content)) props.content = mv.el.content;
	if (['et_pb_code', 'et_pb_fullwidth_code'].includes(mv.el.slug)) {
		if (props.content !== undefined) props.raw_content = props.content;
		if (props.content__hover_enabled !== undefined) props.raw_content__hover_enabled = props.content__hover_enabled;
		if (props.content_last_edited !== undefined) props.raw_content_last_edited = props.content_last_edited;
	}
	return props;
}
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::get_prop 4.27.6
const get_prop = (mv: MultiView, name: string) => get_prepped_props(mv)[name] ?? '';

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::mode_is_enabled 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::responsive_is_enabled 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::hover_is_enabled 4.27.6
export const responsive_enabled = (mv: MultiView, name: string) => responsive_is_enabled(name, get_prepped_props(mv));
export const hover_enabled = (mv: MultiView, name: string) => hover_is_enabled(name, get_prepped_props(mv));
const mode_is_enabled = (mv: MultiView, name: string, mode: Mode) => (mode === 'hover' ? hover_enabled(mv, name) : mode === 'desktop' ? true : responsive_enabled(mv, name));

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::normalize_values 4.27.6
function normalize_values(values: Values | string): Values {
	if (typeof values === 'string') return Object.fromEntries(MODES.map(mode => [mode, values]));
	const v: Values = { ...values };
	v.desktop ??= '';
	v.tablet ??= v.desktop;
	v.phone ??= v.tablet ?? v.desktop;
	v.hover ??= v.desktop;
	return Object.fromEntries(MODES.filter(mode => v[mode] !== undefined).map(mode => [mode, v[mode]]));
}

// htmlspecialchars_decode() (ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML401: PHP 8's default)
const htmlspecialchars_decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#0*39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::distinct_values 4.27.6
export function distinct_values<T>(values: Partial<Record<Mode, T>>): Partial<Record<Mode, T>> {
	const temp: Partial<Record<Mode, string>> = {};
	for (const [mode, value] of Object.entries(values) as [Mode, T][]) temp[mode] = wp_json_encode(typeof value === 'string' ? htmlspecialchars_decode(value) : value);
	// Unset hover mode if same with desktop mode.
	if (temp.desktop !== undefined && temp.hover !== undefined && temp.desktop === temp.hover) delete temp.hover;
	// Unset tablet mode if same with desktop mode.
	if (temp.desktop !== undefined && temp.tablet !== undefined && temp.desktop === temp.tablet) delete temp.tablet;
	// Unset phone mode if same with tablet mode.
	if (temp.tablet !== undefined && temp.phone !== undefined && temp.tablet === temp.phone) delete temp.phone;
	// Unset phone mode if same with desktop mode but no tablet mode defined.
	if (temp.desktop !== undefined && temp.phone !== undefined && temp.tablet === undefined && temp.desktop === temp.phone) delete temp.phone;
	return Object.fromEntries(MODES.filter(mode => temp[mode] !== undefined && values[mode] !== undefined).map(mode => [mode, values[mode]])) as Partial<Record<Mode, T>>;
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::is_props_inherited 4.27.6
const is_props_inherited = (mv: MultiView, name_by_mode: string, value: string) => !!mv.inherited_props && name_by_mode in mv.inherited_props && value === '';

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::get_values 4.27.6
export function get_values(mv: MultiView, name: string, distinct = true): Values {
	if (!(name in mv.cached_values)) {
		const values: Values = {};
		for (const mode of MODES) {
			const custom = name in mv.custom_props;
			if (!custom && !mode_is_enabled(mv, name, mode)) continue;
			let value = custom ? mv.custom_props[name][mode] ?? '' : get_prop(mv, get_name_by_mode(name, mode));
			if (value === '' && mv.default_values[name]?.[mode] !== undefined) value = mv.default_values[name][mode]!;
			if (!is_props_inherited(mv, get_name_by_mode(name, mode), value)) values[mode] = value;
		}
		// Normalize the values to make to all the view modes has own data.
		mv.cached_values[name] = normalize_values(values);
	}
	// Distinct the values to omit duplicate values across modes.
	return distinct ? distinct_values(mv.cached_values[name]) : mv.cached_values[name];
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::get_value 4.27.6
// (a mode whose value is the desktop's has none: distinct values; '' for none)
export const get_value = (mv: MultiView, name: string, mode: Mode = 'desktop'): string => get_values(mv, name)[mode] ?? '';

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::set_default_value 4.27.6
export const set_default_value = (mv: MultiView, name: string, value: Values | string) => { mv.default_values[name] = normalize_values(value); };

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::set_custom_prop 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::clear_cached_values 4.27.6
export const set_custom_prop = (mv: MultiView, name: string, value: Values | string) => {
	delete mv.cached_values[name];
	mv.custom_props[name] = normalize_values(value);
};

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::compare_value 4.27.6
function compare_value(value: string, value_compare: string | string[] | boolean | null = null): boolean {
	if (value_compare === null) return value.length > 0;
	if (typeof value_compare === 'boolean') return false; // ($value_compare === $value: a string is never a boolean)
	if (Array.isArray(value_compare)) return value_compare.includes(value);
	if (value_compare === '__empty') return php_empty(value);
	if (value_compare === '__not_empty') return !php_empty(value);
	return value_compare.toLowerCase() === value.toLowerCase();
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::has_value 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::get_inherit_value 4.27.6
export function has_value(mv: MultiView, name: string, value_compare: string | string[] | null = null, selected_mode: Mode | Mode[] | string | false = false, inherit = false): boolean {
	const modes = typeof selected_mode === 'string' ? selected_mode.split(',') : selected_mode;
	const values = get_values(mv, name, false);
	for (const [mode, value] of Object.entries(values) as [Mode, string][]) {
		if (modes && !modes.includes(mode)) continue;
		let match = compare_value(value, value_compare);
		if (!match && mode !== 'desktop' && inherit) match = compare_value(values[mode] ?? '', value_compare);
		if (match) return true;
	}
	return false;
}
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::get_inherit_value 4.27.6
export const get_inherit_value = (mv: MultiView, name: string, mode: Mode) => get_values(mv, name, false)[mode] ?? '';

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::filter_value 4.27.6
// (null: the module's filter refused the value, a WP_Error)
async function filter_value(wp: WP, mv: MultiView, raw_value: string, args: FilterArgs): Promise<string | null> {
	if (mv.filter_value) {
		const filtered = await mv.filter_value(raw_value, args, mv);
		if (filtered === null) return null;
		raw_value = filtered;
	}
	const { context, name = '', mode } = args;
	if (raw_value && context === 'content' && mode !== 'desktop' && ['content', 'raw_content', 'description', 'footer_content'].includes(name)) {
		raw_value = raw_value.replaceAll('%22', '"').replaceAll('%92', '\\').replaceAll('%91', '&#91;').replaceAll('%93', '&#93;');
		// Cleaning up invalid starting <\p> tag, then invalid ending <p> tag.
		const cleaned_value = raw_value.replace(/^<\/p>([\s\S]*)$/iu, '$1').replace(/^([\s\S]*)<p>$/iu, '$1');
		if (raw_value !== cleaned_value) {
			raw_value = cleaned_value.replace(/^\n+|\n+$/g, '');
			if (name !== 'raw_content') raw_value = force_balance_tags(raw_value);
		}
		// Try to process shortcode.
		if (raw_value.includes('&#91;') && raw_value.includes('&#93;')) {
			raw_value = await do_shortcode(wp, et_pb_fix_shortcodes(raw_value.replaceAll('&#91;', '[').replaceAll('&#93;', ']'), true));
		}
	}
	return raw_value;
}

// @ports wp-content/themes/Divi/core/components/data/init.php et_core_esc_attr 4.27.6 (no et_core_esc_attr filters)
// The attribute's value escaped, or null for an attribute that is not allowed (a WP_Error).
function et_core_esc_attr(attr_key: string, attr_value: string): string | null {
	attr_key = attr_key.toLowerCase();
	if (attr_key === 'style') return safecss_filter_attr(attr_value);
	const urls = ['action', 'formaction', 'href', 'usemap'], images = ['background', 'icon', 'poster', 'src'];
	if (urls.includes(attr_key) || images.includes(attr_key)) return esc_url(attr_value); // et_core_esc_image_url(): http, https, data
	const attrs = ['align', 'alt', 'autofocus', 'autoplay', 'class', 'cols', 'controls', 'disabled', 'height', 'id', 'max', 'min', 'multiple', 'name', 'placeholder',
		'required', 'rows', 'size', 'sizes', 'srcset', 'step', 'tabindex', 'target', 'title', 'type', 'value', 'width'];
	return attrs.includes(attr_key) || attr_key.startsWith('data-') ? esc_attr(attr_value) : null;
}

export type Contexts = {
	tag?: string; content?: string; attrs?: Record<string, string>; styles?: Record<string, string>; classes?: Record<string, Record<string, string | string[]>>;
	visibility?: Record<string, string | string[]>; required?: string | string[] | Record<string, string> | false; required_some?: string | string[] | Record<string, string>;
	custom_props?: Record<string, Values | string>; target?: string; hover_selector?: string; render_slug?: string;
};

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::is_required_props_fulfilled 4.27.6
function is_required_props_fulfilled(mv: MultiView, contexts: Contexts): boolean {
	const entries = (v: string | string[] | Record<string, string>): [string | number, string][] =>
		typeof v === 'string' ? v.split(',').map((k, i) => [i, k]) : Array.isArray(v) ? v.map((k, i) => [i, k]) : Object.entries(v);
	const check = ([key, compare]: [string | number, string]) => (typeof key === 'number' ? has_value(mv, compare) : has_value(mv, key, compare));
	// The required_some param is prioritized over required param.
	if (contexts.required_some && !(Array.isArray(contexts.required_some) && !contexts.required_some.length)) return entries(contexts.required_some).some(check);
	if (contexts.required === false) return true;
	let required = entries(contexts.required ?? []);
	if (typeof contexts.required === 'string' && contexts.required === '') required = [];
	// Populate the required keys from the content if it is empty.
	if (!required.length && contexts.content) required = [...contexts.content.matchAll(PATTERN)].map((m, i) => [i, m[1]]);
	for (const [key, compare] of required) {
		if ((typeof key === 'number' && php_empty(compare)) || (typeof key !== 'number' && php_empty(key))) return false;
		if (!check([key, compare])) return false;
	}
	return true;
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::populate_data 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::populate_data__content 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::populate_data__attrs 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::populate_data__styles 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::populate_data__classes 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::populate_data__visibility 4.27.6
async function populate_data(wp: WP, mv: MultiView, contexts: Contexts): Promise<Data> {
	const data: Data = {};
	// Content.
	if (contexts.content) {
		const content = contexts.content;
		const out: Values = {};
		const matches = [...content.matchAll(PATTERN)];
		if (matches.length) {
			const replacements = new Map<string, { name: string; values: Values }>();
			for (const match of matches) {
				const values = get_values(mv, match[1]);
				if (Object.keys(values).length) replacements.set(match[0], { name: match[1], values });
			}
			for (const [find, { name, values }] of replacements) {
				for (const [mode, value] of Object.entries(values) as [Mode, string][]) {
					const filtered = await filter_value(wp, mv, value, { context: 'content', name, mode });
					if (filtered === null) continue;
					out[mode] = (out[mode] ?? content).replaceAll(find, filtered);
				}
			}
		} else {
			const filtered = await filter_value(wp, mv, content, { context: 'content', mode: 'desktop' });
			if (filtered !== null) out.desktop = filtered;
		}
		if (Object.keys(out).length) data.content = out;
	}
	// Attributes and styles.
	for (const context of ['attrs', 'styles'] as const) {
		const out: Partial<Record<Mode, Record<string, string>>> = {};
		for (const [key, template] of Object.entries(contexts[context] ?? {})) {
			const extra = context === 'attrs' ? { attr_key: key } : { style_key: key };
			// (a style is kept whatever et_core_esc_attr( 'style' ) makes of it: it is never an error)
			const accept = (mode: Mode, current: string) => { (out[mode] ??= {})[key] = current; };
			const matches = [...template.matchAll(PATTERN)];
			if (matches.length) {
				for (const match of matches) {
					for (const [mode, raw] of Object.entries(get_values(mv, match[1])) as [Mode, string][]) {
						let value = await filter_value(wp, mv, raw, { context, mode, name: match[1], ...extra });
						if (value !== null && context === 'attrs') value = et_core_esc_attr(key, value);
						if (value === null) continue;
						accept(mode, (out[mode]?.[key] ?? template).replaceAll(match[0], value));
					}
				}
			} else {
				let value = await filter_value(wp, mv, template, { context, mode: 'desktop', ...extra });
				if (value !== null && context === 'attrs') value = et_core_esc_attr(key, value);
				if (value !== null) accept('desktop', value);
			}
		}
		if (Object.keys(out).length) data[context] = out;
	}
	// Classes: per mode, each class added when every conditional matches, else removed.
	if (contexts.classes && Object.keys(contexts.classes).length) {
		const out: NonNullable<Data['classes']> = {};
		for (const mode of MODES) {
			for (const [class_name, conditionals] of Object.entries(contexts.classes)) {
				const name = esc_attr(class_name);
				let matched = 0;
				for (const [prop, compare] of Object.entries(conditionals)) {
					const value = await filter_value(wp, mv, get_inherit_value(mv, prop, mode), { context: 'classes', mode, name: prop });
					if (value !== null && compare_value(value, compare)) matched++;
				}
				const action = Object.keys(conditionals).length === matched ? 'add' : 'remove';
				((out[mode] ??= {})[action] ??= []).push(name);
			}
		}
		data.classes = out;
	}
	// Visibility: per mode, whether every prop has its value.
	if (contexts.visibility && Object.keys(contexts.visibility).length) {
		const out: NonNullable<Data['visibility']> = {};
		for (const mode of MODES) {
			let all = true;
			for (const [name, compare] of Object.entries(contexts.visibility)) {
				const value = await filter_value(wp, mv, get_inherit_value(mv, name, mode), { context: 'visibility', mode, name });
				if (value !== null && !compare_value(value, compare)) all = false;
			}
			out[mode] = all;
		}
		data.visibility = out;
	}
	return filter_data(wp, mv, data);
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::filter_data 4.27.6
async function filter_data(wp: WP, mv: MultiView, data: Data): Promise<Data> {
	// Inject the image srcset and sizes attributes data.
	if (data.attrs && Object.keys(data.attrs).length && await et_is_responsive_images_enabled(wp)) {
		for (const [, attrs] of Object.entries(data.attrs) as [Mode, Record<string, string>][]) {
			if (!('src' in attrs)) continue;
			const srcset_sizes = await et_get_image_srcset_sizes(wp, attrs.src);
			if (srcset_sizes.srcset && srcset_sizes.sizes) Object.assign(attrs, { srcset: srcset_sizes.srcset, sizes: srcset_sizes.sizes });
			else { delete attrs.srcset; delete attrs.sizes; }
		}
	}
	return mv.filter_data ? mv.filter_data(data, mv) : data;
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::render_attrs 4.27.6
// The data-et-multi-view attribute (and its load-hidden flags): the modes whose data differs from the desktop's.
export async function render_attrs(wp: WP, mv: MultiView, contexts: Contexts = {}, populated_data: Data | null = null): Promise<string> {
	if (contexts.custom_props) for (const [name, values] of Object.entries(contexts.custom_props)) set_custom_prop(mv, name, values);
	const populated = populated_data ?? await populate_data(wp, mv, contexts);
	const schema: Record<string, Partial<Record<Mode, unknown>>> = {};
	for (const [context, modes] of Object.entries(populated)) {
		// Distinct the values; remove a context that only has desktop data.
		const distinct = distinct_values(modes as Partial<Record<Mode, unknown>>);
		if (Object.keys(distinct).length === 1 && 'desktop' in distinct) continue;
		schema[context] = distinct;
	}
	if (!Object.keys(schema).length) return '';
	if (schema.content) {
		for (const [mode, content] of Object.entries(schema.content) as [Mode, string][]) {
			if (!content || content === '0') continue;
			schema.content[mode] = content.replaceAll('&lt;', '&amp;lt;').replaceAll('&gt;', '&amp;gt;'); // htmlentities( '&lt;' )
		}
	}
	const get = (context: string, mode: Mode) => schema[context]?.[mode];
	const hidden_on_load = (mode: 'tablet' | 'phone') => (get('content', mode) !== undefined && get('content', 'desktop') !== get('content', mode))
		|| (get('visibility', mode) !== undefined && get('visibility', 'desktop') !== get('visibility', mode));
	const out: Record<string, unknown> = { schema, slug: mv.el.slug };
	const order_selector = (selector: string) => {
		if (!selector.includes('%%order_class%%')) return selector;
		const order_class = get_module_order_class(wp, contexts.render_slug || mv.el.slug);
		return order_class ? selector.replaceAll('%%order_class%%', `.${order_class}`) : undefined;
	};
	if (contexts.target) { const t = order_selector(contexts.target); if (t !== undefined) out.target = t; }
	if (contexts.hover_selector) { const h = order_selector(contexts.hover_selector); if (h !== undefined) out.hover_selector = h; }
	let output = ` ${DATA_ATTR_KEY}="${esc_attr(wp_json_encode(out))}"`;
	if (hidden_on_load('tablet')) output += ` ${DATA_ATTR_KEY}-load-tablet-hidden="true"`;
	if (hidden_on_load('phone')) output += ` ${DATA_ATTR_KEY}-load-phone-hidden="true"`;
	return output;
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::render_element 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::is_self_closing_tag 4.27.6
export async function render_element(wp: WP, mv: MultiView, contexts: Contexts): Promise<string> {
	const c = { tag: 'span', content: '', attrs: {}, styles: {}, classes: {}, visibility: {}, target: '', hover_selector: '', render_slug: '', required: [] as Contexts['required'], ...contexts };
	if (contexts.custom_props) for (const [name, values] of Object.entries(contexts.custom_props)) set_custom_prop(mv, name, values);
	// et_core_sanitize_element_tag()
	const tag = c.tag.replace(/[^a-z0-9_-]/gi, '');
	if (!tag) return '';
	// Bail early when required props is not fulfilled.
	if (!is_required_props_fulfilled(mv, c)) return '';
	const data = await populate_data(wp, mv, c);
	if (!Object.keys(data).length) return '';
	let desktop_attrs = '';
	const desktop_styles: Record<string, string> = {};
	let desktop_classes: string[] = [];
	for (const [attr_key, attr_value] of Object.entries(data.attrs?.desktop ?? {})) {
		if (attr_key === 'style') {
			for (const inline_style of attr_value.split(';')) {
				const inline_styles = inline_style.split(':');
				if (inline_styles.length === 2) desktop_styles[inline_styles[0]] = inline_styles[1];
			}
			continue;
		} else if (attr_key === 'class') {
			desktop_classes = [...desktop_classes, ...attr_value.split(' ')];
		} else {
			// Hide image tag instead showing broken image tag output.
			if (attr_key === 'src' && !attr_value) desktop_classes.push('et_multi_view_hidden_image');
			desktop_attrs += ` ${esc_attr(attr_key)}="${attr_value}"`;
		}
	}
	Object.assign(desktop_styles, data.styles?.desktop ?? {});
	if (Object.keys(desktop_styles).length) desktop_attrs += ` style="${Object.entries(desktop_styles).map(([k, v]) => `${esc_attr(k)}:${v}`).join(';')}"`;
	for (const [action, class_names] of Object.entries(data.classes?.desktop ?? {})) {
		for (const class_name of class_names) {
			if (action === 'remove' && desktop_classes.includes(class_name)) desktop_classes = desktop_classes.filter(x => x !== class_name);
			if (action === 'add' && !desktop_classes.includes(class_name)) desktop_classes.push(class_name);
		}
	}
	// Inject desktop visibility class attribute.
	if (data.visibility?.desktop === false) desktop_classes.push('et_multi_view_hidden');
	if (desktop_classes.length) desktop_attrs += ` class="${[...new Set(desktop_classes)].join(' ')}"`;
	const multi_view_attrs = await render_attrs(wp, mv, { target: c.target, hover_selector: c.hover_selector, render_slug: c.render_slug }, data);
	const self_closing = ['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'].includes(tag);
	return self_closing ? `<${tag}${desktop_attrs}${multi_view_attrs} />` : `<${tag}${desktop_attrs}${multi_view_attrs}>${data.content?.desktop ?? ''}</${tag}>`;
}
