// ← wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php: ET_Builder_Module_Helper_MultiViewOptions,
// which renders a module's element from its props for each view mode (desktop, tablet, phone, hover). Ported for props
// without responsive or hover values (those attributes are not ported yet): every mode has the desktop value, so the
// element prints the desktop value and no data-et-multi-view attributes (render_attrs is empty).
import type { WP } from '../../../../../../../wp-settings';
import { esc_attr } from '../../../../../../../html';
import { esc_url } from '../../../../../../../wp-includes/formatting';
import { safecss_filter_attr } from '../../../../../../../wp-includes/kses';
import { et_get_image_srcset_sizes, et_is_responsive_images_enabled } from '../../../../core/functions';
import type { Element } from '../../class-et-builder-element';

// What a module's multi_view_filter_value() is given.
export type FilterArgs = { context: 'content' | 'attrs' | 'styles' | 'classes' | 'visibility'; name?: string; mode: 'desktop'; attr_key?: string; style_key?: string };
export type MultiView = {
	el: Element;
	filter_value?: (raw_value: string, args: FilterArgs, mv: MultiView) => string | Promise<string>; // $module->multi_view_filter_value()
	default_values: Record<string, string>;
	custom_props: Record<string, string>;
};

// @ports wp-content/themes/Divi/includes/builder/autoload.php et_pb_multi_view_options 4.27.6
export const et_pb_multi_view_options = (el: Element, filter_value?: MultiView['filter_value']): MultiView => ({ el, filter_value, default_values: {}, custom_props: {} });

// $this->pattern: greedy, as Divi's.
const PATTERN = /\{\{(.+)\}\}/g;

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::get_prepped_props 4.27.6
function get_prop(mv: MultiView, name: string): string {
	const props: Record<string, string> = { ...mv.el.props };
	if (!props.content) props.content = mv.el.content;
	if (['et_pb_code', 'et_pb_fullwidth_code'].includes(mv.el.slug) && props.content !== undefined) props.raw_content = props.content;
	return props[name] ?? '';
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::get_value 4.27.6
// (desktop; the other modes have the same value)
export function get_value(mv: MultiView, name: string): string {
	let value = name in mv.custom_props ? mv.custom_props[name] : get_prop(mv, name);
	if (value === '' && mv.default_values[name] !== undefined) value = mv.default_values[name];
	return value;
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::set_default_value 4.27.6
export const set_default_value = (mv: MultiView, name: string, value: string) => { mv.default_values[name] = value; };

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::compare_value 4.27.6
function compare_value(value: string, value_compare: string | string[] | null = null): boolean {
	if (value_compare === null) return value.length > 0;
	if (Array.isArray(value_compare)) return value_compare.includes(value);
	if (value_compare === '__empty') return value === '' || value === '0';
	if (value_compare === '__not_empty') return !(value === '' || value === '0');
	return value_compare.toLowerCase() === value.toLowerCase();
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::has_value 4.27.6
// (every mode has the desktop value; a mode given as the second argument is compared as a value, as Divi's callers do)
export const has_value = (mv: MultiView, name: string, value_compare: string | string[] | null = null) => compare_value(get_value(mv, name), value_compare);

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::filter_value 4.27.6
// (desktop: the content fields' clean-up is for the other modes)
const filter_value = (mv: MultiView, raw_value: string, args: FilterArgs) => (mv.filter_value ? mv.filter_value(raw_value, args, mv) : raw_value);

// @ports wp-content/themes/Divi/core/components/data/init.php et_core_esc_attr 4.27.6 (no et_core_esc_attr filters)
// The attribute's value escaped, or null for an attribute that is not allowed.
function et_core_esc_attr(attr_key: string, attr_value: string): string | null {
	attr_key = attr_key.toLowerCase();
	if (attr_key === 'style') return safecss_filter_attr(attr_value);
	const urls = ['action', 'formaction', 'href', 'usemap'], images = ['background', 'icon', 'poster', 'src'];
	if (urls.includes(attr_key) || images.includes(attr_key)) return esc_url(attr_value); // et_core_esc_image_url(): http, https, data
	const attrs = ['align', 'alt', 'autofocus', 'autoplay', 'class', 'cols', 'controls', 'disabled', 'height', 'id', 'max', 'min', 'multiple', 'name', 'placeholder',
		'required', 'rows', 'size', 'sizes', 'srcset', 'step', 'tabindex', 'target', 'title', 'type', 'value', 'width'];
	return attrs.includes(attr_key) || attr_key.startsWith('data-') ? esc_attr(attr_value) : null;
}

type Contexts = {
	tag?: string; content?: string; attrs?: Record<string, string>; styles?: Record<string, string>; classes?: Record<string, Record<string, string>>;
	visibility?: Record<string, string>; required?: string | string[] | Record<string, string> | false; required_some?: string[]; custom_props?: Record<string, string>;
};

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::set_custom_prop 4.27.6
// (the desktop value)
export const set_custom_prop = (mv: MultiView, name: string, value: string) => { mv.custom_props[name] = value; };

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::is_required_props_fulfilled 4.27.6
// (required keys, or keys with the values they must have; required_some keys, any one of them)
function is_required_props_fulfilled(mv: MultiView, contexts: Contexts): boolean {
	// The required_some param is prioritized over required param.
	if (contexts.required_some?.length) return contexts.required_some.some(key => has_value(mv, key));
	if (contexts.required === false) return true;
	const required = contexts.required ?? [];
	let required_keys: [string, string | null][] = typeof required === 'string' ? (required ? required.split(',').map(k => [k, null]) : [])
		: Array.isArray(required) ? required.map(k => [k, null]) : Object.entries(required);
	// Populate the required keys from the content if it is empty.
	if (!required_keys.length && contexts.content) required_keys = [...contexts.content.matchAll(PATTERN)].map(m => [m[1], null]);
	return required_keys.every(([key, value_compare]) => !!key && has_value(mv, key, value_compare));
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::populate_data 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::populate_data__content 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::populate_data__attrs 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::populate_data__styles 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::populate_data__classes 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::populate_data__visibility 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::filter_data 4.27.6
// The desktop data: content, attributes, styles and classes to add or remove.
async function populate_data(wp: WP, mv: MultiView, contexts: Contexts) {
	const data: { content?: string; attrs?: Record<string, string>; styles?: Record<string, string>; classes?: { add: string[]; remove: string[] }; visibility?: boolean } = {};
	const replace = async (text: string, context: FilterArgs['context'], extra: Partial<FilterArgs>, escape?: (v: string) => string | null): Promise<string | null> => {
		const matches = [...text.matchAll(PATTERN)];
		if (!matches.length) {
			const value = await filter_value(mv, text, { context, mode: 'desktop', ...extra });
			return escape ? escape(value) : value;
		}
		let out: string | null = null;
		for (const match of matches) {
			let value: string | null = await filter_value(mv, get_value(mv, match[1]), { context, mode: 'desktop', name: match[1], ...extra });
			if (escape) value = escape(value);
			if (value === null) continue;
			out = (out ?? text).replaceAll(match[0], value);
		}
		return out;
	};
	if (contexts.content) {
		const content = await replace(contexts.content, 'content', {});
		if (content !== null) data.content = content;
	}
	for (const [attr_key, attr_value] of Object.entries(contexts.attrs ?? {})) {
		const value = await replace(attr_value, 'attrs', { attr_key }, v => et_core_esc_attr(attr_key, v));
		if (value !== null) (data.attrs ??= {})[attr_key] = value;
	}
	for (const [style_key, style_value] of Object.entries(contexts.styles ?? {})) {
		const value = await replace(style_value, 'styles', { style_key });
		if (value !== null) (data.styles ??= {})[style_key] = value;
	}
	for (const [class_name, conditionals] of Object.entries(contexts.classes ?? {})) {
		const name = esc_attr(class_name);
		let match = true;
		for (const [prop, compare] of Object.entries(conditionals)) {
			if (!compare_value(await filter_value(mv, get_value(mv, prop), { context: 'classes', mode: 'desktop', name: prop }), compare)) { match = false; break; }
		}
		data.classes ??= { add: [], remove: [] };
		data.classes[match ? 'add' : 'remove'].push(name);
	}
	// populate_data__visibility(): whether every prop has its value.
	if (contexts.visibility && Object.keys(contexts.visibility).length) {
		data.visibility = true;
		for (const [name, value_compare] of Object.entries(contexts.visibility)) {
			if (!compare_value(await filter_value(mv, get_value(mv, name), { context: 'visibility', mode: 'desktop', name }), value_compare)) data.visibility = false;
		}
	}
	// Inject the image srcset and sizes attributes data.
	if (data.attrs && 'src' in data.attrs && await et_is_responsive_images_enabled(wp)) {
		const srcset_sizes = await et_get_image_srcset_sizes(wp, data.attrs.src);
		if (srcset_sizes.srcset && srcset_sizes.sizes) Object.assign(data.attrs, srcset_sizes);
	}
	return data;
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::render_element 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiViewOptions.php ET_Builder_Module_Helper_MultiViewOptions::is_self_closing_tag 4.27.6
export async function render_element(wp: WP, mv: MultiView, contexts: Contexts): Promise<string> {
	const c = { tag: 'span', content: '', attrs: {}, styles: {}, classes: {}, required: [] as string[] | string | false, ...contexts };
	if (contexts.custom_props) Object.assign(mv.custom_props, contexts.custom_props);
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
	for (const [attr_key, attr_value] of Object.entries(data.attrs ?? {})) {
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
	Object.assign(desktop_styles, data.styles ?? {});
	if (Object.keys(desktop_styles).length) desktop_attrs += ` style="${Object.entries(desktop_styles).map(([k, v]) => `${esc_attr(k)}:${v}`).join(';')}"`;
	for (const class_name of data.classes?.remove ?? []) desktop_classes = desktop_classes.filter(x => x !== class_name);
	for (const class_name of data.classes?.add ?? []) if (!desktop_classes.includes(class_name)) desktop_classes.push(class_name);
	// Inject desktop visibility class attribute.
	if (data.visibility === false) desktop_classes.push('et_multi_view_hidden');
	if (desktop_classes.length) desktop_attrs += ` class="${[...new Set(desktop_classes)].join(' ')}"`;
	const self_closing = ['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'].includes(tag);
	// render_attrs(): every mode has the desktop data, so no multi view attributes.
	return self_closing ? `<${tag}${desktop_attrs} />` : `<${tag}${desktop_attrs}>${data.content ?? ''}</${tag}>`;
}
