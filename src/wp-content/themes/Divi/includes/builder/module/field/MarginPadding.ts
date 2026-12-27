// ← wp-content/themes/Divi/includes/builder/module/field/MarginPadding.php: ET_Builder_Module_Field_MarginPadding, the margin and
// padding of a module's buttons, form fields and image/icon (each device, hover and sticky). (get_fields() makes the fields:
// those come from the dump, module-fields.json.) Not the builder plugin: no limited main selectors.
import type { WP } from '../../../../../../../wp-settings';
import { is_inside_sticky_module, set_style, type Element } from '../../class-et-builder-element';
import type { ModuleDefinition } from '../../module-fields';
import { et_builder_get_element_style_css } from '../../functions';
import * as hover_options from '../helpers/HoverOptions';
import * as sticky_options from '../helpers/StickyOptions';
import { declare_responsive_css, get_any_value, is_responsive_enabled } from '../helpers/ResponsiveOptions';

type Options = { use_padding?: boolean; use_margin?: boolean; css?: Record<string, unknown> };
const rtrim = (s: string) => s.replace(/[ \t\n\r\0\x0B]+$/, '');
const php_empty = (v: unknown) => v === undefined || v === null || v === '' || v === '0' || v === false;

// @ports wp-content/themes/Divi/includes/builder/module/field/MarginPadding.php ET_Builder_Module_Field_MarginPadding::get_prefixed_selector 4.27.6
const get_prefixed_selector = (css_element: string, type = '') => (type === 'button' ? `body #page-container .et_pb_section ${css_element}` : css_element);

// @ports wp-content/themes/Divi/includes/builder/module/field/MarginPadding.php ET_Builder_Module_Field_MarginPadding::update_styles 4.27.6
function update_styles(wp: WP, el: Element, definition: ModuleDefinition, prefix: string, options: Options, function_name: string, type: string) {
	const all_values = el.props;
	const css = options.css ?? {};
	const is_important_set = css.important !== undefined && css.important !== null;
	const is_global_important = is_important_set && css.important === 'all';
	const is_sticky_module = sticky_options.is_sticky_module(all_values, is_inside_sticky_module(wp));
	// Selectors.
	const main_selector = !php_empty(css.main) ? css.main as string : definition.main_css_element;
	const default_selector = main_selector;
	// Get important CSS list.
	const important_options = is_important_set && Array.isArray(css.important) ? css.important as string[] : [];
	for (const kind of ['padding', 'margin'] as const) {
		if ((kind === 'padding' ? options.use_padding : options.use_margin) === false) continue;
		const field = `${prefix}_custom_${kind}`;
		const selector = !php_empty(css[kind]) ? css[kind] as string : default_selector;
		const selector_processed = get_prefixed_selector(selector, type);
		// Responsive.
		const is_responsive = is_responsive_enabled(all_values, field);
		const desktop = get_any_value(all_values, field);
		const tablet = is_responsive ? get_any_value(all_values, `${field}_tablet`) : '';
		const phone = is_responsive ? get_any_value(all_values, `${field}_phone`) : '';
		const important = important_options.includes(`custom_${kind}`) || is_global_important;
		const style = (v: string, imp: boolean) => (v !== '' ? rtrim(et_builder_get_element_style_css(v, kind, imp)) : '');
		declare_responsive_css(wp, { desktop: style(desktop, important), tablet: style(tablet, important), phone: style(phone, important) }, selector_processed, function_name, el.style_priority);
		// Hover.
		const hover_value = hover_options.get_value(field, all_values, '') ?? '';
		if (hover_value !== '' && hover_options.is_enabled(field, all_values)) {
			const hover_selector = (css.hover as string | undefined) ?? hover_options.add_hover_to_selectors(selector);
			set_style(wp, function_name, { selector: get_prefixed_selector(hover_selector, type), declaration: style(hover_value, true), priority: 20 });
		}
		// Sticky.
		const sticky_value = sticky_options.get_value(field, all_values, '') ?? '';
		if (sticky_value !== '' && sticky_options.is_enabled(field, all_values)) {
			const sticky_selector = sticky_options.add_sticky_to_order_class(selector, is_sticky_module);
			set_style(wp, function_name, { selector: get_prefixed_selector(sticky_selector, type), declaration: style(sticky_value, true), priority: 20 });
		}
	}
}

// @ports wp-content/themes/Divi/includes/builder/module/field/MarginPadding.php ET_Builder_Module_Field_MarginPadding::is_used 4.27.6
export const is_used = (attrs: Record<string, string>) => Object.entries(attrs).some(([attr, value]) => !!value && value !== '0' && (attr.includes('custom_margin') || attr.includes('custom_padding')));

// @ports wp-content/themes/Divi/includes/builder/module/field/MarginPadding.php ET_Builder_Module_Field_MarginPadding::process_advanced_css 4.27.6
export function process_advanced_css(wp: WP, el: Element, definition: ModuleDefinition, function_name: string) {
	const all_values = el.props;
	const advanced_fields = definition.advanced_fields as Record<string, unknown>;
	for (const advanced_field of ['form_field', 'button', 'image_icon']) {
		const groups = advanced_fields[advanced_field];
		if (!groups || typeof groups !== 'object' || !Object.keys(groups).length) continue;
		for (const [label, form_field] of Object.entries(groups as Record<string, Record<string, unknown>>)) {
			const margin_key = `${label}_custom_margin`, padding_key = `${label}_custom_padding`;
			const has_margin = (all_values[margin_key] ?? '') !== '';
			const has_padding = (all_values[padding_key] ?? '') !== '';
			const has_margin_hover = hover_options.is_enabled(margin_key, all_values);
			const has_padding_hover = hover_options.is_enabled(padding_key, all_values);
			const has_padding_sticky = !php_empty(sticky_options.get_value(padding_key, all_values, '')) && sticky_options.is_enabled(padding_key, all_values);
			const has_margin_sticky = !php_empty(sticky_options.get_value(margin_key, all_values, '')) && sticky_options.is_enabled(margin_key, all_values);
			if (!(has_margin || has_padding || has_margin_hover || has_padding_hover || has_padding_sticky || has_margin_sticky)) continue;
			const raw = form_field?.margin_padding;
			const settings: Options = raw && typeof raw === 'object' && !Array.isArray(raw) ? structuredClone(raw as Options) : {}; // (an empty PHP array dumps as [])
			// Ensure main selector exists.
			if (php_empty(settings.css?.main)) settings.css = { ...(settings.css ?? {}), main: ((form_field?.css ?? {}) as Record<string, unknown>).main ?? '' };
			update_styles(wp, el, definition, label, settings, function_name, advanced_field);
		}
	}
}
