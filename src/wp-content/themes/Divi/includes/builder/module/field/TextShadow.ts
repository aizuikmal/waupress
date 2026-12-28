// ← wp-content/themes/Divi/includes/builder/module/field/TextShadow.php: ET_Builder_Module_Field_TextShadow, the text shadow of a
// module's font groups, its Text toggle, its fields, buttons and form fields (style preset, lengths, blur, color; per device,
// hover and sticky). (get_fields() / get_presets() make the fields: those come from the dump, module-fields.json.)
import type { WP } from '../../../../../../../wp-settings';
import { get_media_query, is_inside_sticky_module, set_style, type Element } from '../../class-et-builder-element';
import type { ModuleDefinition } from '../../module-fields';
import * as hover_options from '../helpers/HoverOptions';
import * as sticky_options from '../helpers/StickyOptions';
import { get_any_value, is_any_responsive_enabled, is_responsive_enabled } from '../helpers/ResponsiveOptions';

type Props = Record<string, string>;
type Group = { css?: Record<string, unknown> };
const PROPERTIES = ['horizontal_length', 'vertical_length', 'blur_strength', 'color'];

// et_()->array_get( $group, 'css.<key>', $default )
const css_get = (group: Group, key: string, default_value: unknown) => (group.css && group.css[key] !== undefined && group.css[key] !== null ? group.css[key] : default_value);

// @ports wp-content/themes/Divi/includes/builder/module/field/TextShadow.php ET_Builder_Module_Field_TextShadow::get_important 4.27.6
// (not the builder plugin)
function get_important(options: Group, key: string | false = false): boolean {
	const important = options.css?.important;
	if (important === undefined || important === null) return false;
	if (important === 'all') return true;
	return Array.isArray(important) && key !== false && important.includes(key);
}

// @ports wp-content/themes/Divi/includes/builder/module/field/TextShadow.php ET_Builder_Module_Field_TextShadow::get_declaration 4.27.6
function get_declaration(label: string, important: boolean, all_values: Props, is_hover = false, device = 'desktop'): string {
	const prefix = label ? `${label}_` : '';
	const is_desktop = device === 'desktop';
	const is_sticky = device === '__sticky';
	let suffix = '';
	// Responsive styles: only when at least one of the fields has its responsive settings on.
	let is_any_shadow_responsive = false;
	if (!is_desktop && !is_hover && !is_sticky) {
		is_any_shadow_responsive = is_any_responsive_enabled(all_values, PROPERTIES.map(p => `${prefix}text_shadow_${p}`));
		if (!is_any_shadow_responsive) return '';
		suffix = `_${device}`;
	}
	const text_shadow: string[] = [];
	for (const property of PROPERTIES) {
		// As default, we will return desktop value.
		const prop = `${prefix}text_shadow_${property}`;
		let value: string | null = all_values[prop] ?? '';
		if (is_any_shadow_responsive) value = is_responsive_enabled(all_values, prop) ? get_any_value(all_values, `${prop}${suffix}`, '', true) : value;
		else if (is_hover) value = hover_options.get_value(prop, all_values, value);
		else if (is_sticky) value = sticky_options.get_value(prop, all_values, value);
		text_shadow.push(value ?? '');
	}
	// (array_filter(): empty values left out)
	return `text-shadow: ${text_shadow.filter(v => v !== '' && v !== '0').join(' ')}${important ? '!important' : ''};`;
}

// @ports wp-content/themes/Divi/includes/builder/module/field/TextShadow.php ET_Builder_Module_Field_TextShadow::update_styles 4.27.6
function update_styles(wp: WP, el: Element, definition: ModuleDefinition, order_class_wrapper: boolean, label: string, font: Group, function_name: string, is_hover = false, device = '') {
	const all_values = el.props;
	device ||= 'desktop';
	const is_sticky = device === '__sticky';
	// Use 'text_shadow' selector if defined, fallback to css.main or the module's selector.
	let selector = css_get(font, 'text_shadow', css_get(font, 'main', definition.main_css_element)) as string | string[];
	if (is_hover) {
		selector = Array.isArray(selector) ? selector.map(hover_options.add_hover_to_selectors) : hover_options.add_hover_to_selectors(selector);
		selector = css_get(font, 'text_shadow_hover', css_get(font, 'hover', selector)) as string | string[];
	}
	if (is_sticky) {
		const is_sticky_module_without_wrapper = order_class_wrapper ? false : sticky_options.is_sticky_module(all_values, is_inside_sticky_module(wp));
		// (add_sticky_to_selectors() returns an array for an array selector)
		selector = Array.isArray(selector) ? selector.map(s => sticky_options.add_sticky_to_selectors(s, is_sticky_module_without_wrapper)) : sticky_options.add_sticky_to_selectors(selector, is_sticky_module_without_wrapper);
		selector = css_get(font, 'text_shadow_sticky', css_get(font, 'sticky', selector)) as string | string[];
	}
	// Get the text-shadow declaration (horizontal vertical blur color).
	const declaration = get_declaration(label, get_important(font, 'text-shadow'), all_values, is_hover, device);
	// Do not provide hover or sticky style if it is the same as normal style.
	if ((is_hover || is_sticky) && declaration === get_declaration(label, get_important(font, 'text-shadow'), all_values, false)) return;
	const media_query = device !== 'desktop' && !is_hover && !is_sticky ? get_media_query(device === 'tablet' ? 'max_width_980' : 'max_width_767') : false;
	for (const one of Array.isArray(selector) ? selector : [selector]) {
		set_style(wp, function_name, { selector: one, declaration, priority: el.style_priority, ...(media_query ? { media_query } : {}) });
	}
}

// @ports wp-content/themes/Divi/includes/builder/module/field/TextShadow.php ET_Builder_Module_Field_TextShadow::is_used 4.27.6
export const is_used = (attrs: Props) => Object.entries(attrs).some(([attr, value]) => !!value && value !== '0' && attr.includes('text_shadow_'));

// @ports wp-content/themes/Divi/includes/builder/module/field/TextShadow.php ET_Builder_Module_Field_TextShadow::process_advanced_css 4.27.6
export function process_advanced_css(wp: WP, el: Element, definition: ModuleDefinition, order_class_wrapper: boolean, function_name: string) {
	const all_values = el.props;
	const advanced_fields = definition.advanced_fields as Record<string, unknown>;
	const style_of = (key: string) => all_values[key] ?? 'none';
	for (const suffix of ['', 'tablet', 'phone', '__hover', '__sticky']) {
		const is_hover = suffix === '__hover';
		// Text shadow in the font groups.
		const fonts = advanced_fields.fonts;
		if (fonts && typeof fonts === 'object') {
			for (const [label, font] of Object.entries(fonts as Record<string, Group>)) {
				if (style_of(`${label}_text_shadow_style`) !== 'none') update_styles(wp, el, definition, order_class_wrapper, label, font ?? {}, function_name, is_hover, suffix);
			}
		}
		// Text shadow in the Advanced/Text toggle.
		if (advanced_fields.text !== undefined && advanced_fields.text !== null && style_of('text_shadow_style') !== 'none') {
			update_styles(wp, el, definition, order_class_wrapper, '', (advanced_fields.text ?? {}) as Group, function_name, is_hover, suffix);
		}
		// Text shadow in the Advanced/Fields toggle.
		if (advanced_fields.fields !== undefined && advanced_fields.fields !== null && style_of('fields_text_shadow_style') !== 'none') {
			update_styles(wp, el, definition, order_class_wrapper, 'fields', (advanced_fields.fields ?? {}) as Group, function_name, is_hover, suffix);
		}
		// Text shadow in the Advanced/Button toggle: a selector that targets the button only.
		const buttons = advanced_fields.button;
		if (buttons && typeof buttons === 'object') {
			for (const [label, raw] of Object.entries(buttons as Record<string, Group>)) {
				if (style_of(`${label}_text_shadow_style`) === 'none') continue;
				const button: Group = { ...(raw ?? {}), css: { ...(raw?.css ?? {}) } };
				const css_element = css_get(button, 'main', `${definition.main_css_element} .et_pb_button`) as string;
				button.css!.text_shadow = css_element;
				// (isset( $button['css.hover'] ) reads a key that is never set: the hover selector is always replaced)
				button.css!.hover = hover_options.add_hover_to_selectors(css_element);
				update_styles(wp, el, definition, order_class_wrapper, label, button, function_name, is_hover, suffix);
			}
		}
		// Text shadow in the Advanced/Fields Input toggles.
		const form_fields = advanced_fields.form_field;
		if (form_fields && typeof form_fields === 'object') {
			for (const [label, raw] of Object.entries(form_fields as Record<string, Group>)) {
				if (style_of(`${label}_text_shadow_style`) === 'none') continue;
				const form_field: Group = { ...(raw ?? {}), css: { ...(raw?.css ?? {}) } };
				const css = form_field.css!;
				const main_selector = css.main !== undefined && css.main !== null ? css.main as string : `${definition.main_css_element} .input`;
				const text_shadow_selector = css.text_shadow !== undefined && css.text_shadow !== null ? css.text_shadow as string : main_selector;
				css.text_shadow_hover = css.text_shadow_hover !== undefined && css.text_shadow_hover !== null ? css.text_shadow_hover : hover_options.add_hover_to_selectors(text_shadow_selector);
				css.text_shadow = text_shadow_selector;
				// Check and override important status.
				const important = css.important as Record<string, unknown> | undefined;
				if (important && typeof important === 'object' && Object.keys(important).length) {
					if (important.font) css.important = important.font;
					if (important.text_shadow) css.important = important.text_shadow;
				}
				update_styles(wp, el, definition, order_class_wrapper, label, form_field, function_name, is_hover, suffix);
			}
		}
	}
}
