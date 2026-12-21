// ← wp-includes/blocks/search.php
import type { WP } from '../../wp-settings';
import { esc_attr } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { wp_enqueue_script_module } from '../class-wp-scripts';
import { esc_url, wp_strip_all_tags } from '../formatting';
import { _wp_array_get, _wp_to_kebab_case, wp_json_encode, wp_unique_id } from '../functions';
import { WP_HTML_Tag_Processor } from '../html-api/class-wp-html-tag-processor';
import { safecss_filter_attr } from '../kses';
import { wp_get_global_settings } from '../global-styles-and-settings';
import { wp_style_engine_get_styles } from '../style-engine';
import { wp_get_typography_font_size_value } from '../block-supports/typography';

const empty = (v: unknown) => v === undefined || v === null || v === false || v === '' || v === '0' || v === 0;

// @ports wp-includes/blocks/search.php classnames_for_block_core_search 7.2
function classnames_for_block_core_search(a: BlockAttrs): string {
	const c: string[] = [];
	const pos = a.buttonPosition;
	if (!empty(pos)) {
		if (pos === 'button-inside') c.push('wp-block-search__button-inside');
		if (pos === 'button-outside') c.push('wp-block-search__button-outside');
		if (pos === 'no-button') c.push('wp-block-search__no-button');
		if (pos === 'button-only') c.push('wp-block-search__button-only wp-block-search__searchfield-hidden');
	}
	if (a.buttonUseIcon !== undefined && a.buttonUseIcon !== null && !empty(pos) && pos !== 'no-button') c.push(a.buttonUseIcon ? 'wp-block-search__icon-button' : 'wp-block-search__text-button');
	return c.join(' ');
}

// @ports wp-includes/blocks/search.php apply_block_core_search_border_style 7.2
function border_style(a: BlockAttrs, property: string, side: string | null, wrapper: string[], button: string[], input: string[]) {
	const inside = a.buttonPosition === 'button-inside';
	const path = ['style', 'border', ...(side ? [side] : []), property];
	let value = _wp_array_get(a, path, false);
	if (empty(value)) return;
	if (property === 'color' && side && String(value).includes('var:preset|color|')) value = `var(--wp--preset--color--${String(value).slice(String(value).lastIndexOf('|') + 1)})`;
	const suffix = side ? `${side}-${property}` : property;
	const rule = `border-${suffix}: ${esc_attr(String(value))};`;
	if (inside) wrapper.push(rule); else { button.push(rule); input.push(rule); }
}

// @ports wp-includes/blocks/search.php get_typography_styles_for_block_core_search 7.2
function typography_styles(wp: WP, a: BlockAttrs): string {
	const t = a.style?.typography ?? {};
	const out: string[] = [];
	if (!empty(t.fontSize)) out.push(`font-size: ${wp_get_typography_font_size_value({ size: t.fontSize }, wp_get_global_settings(wp))};`);
	if (!empty(t.fontFamily)) out.push(`font-family: ${t.fontFamily};`);
	if (!empty(t.letterSpacing)) out.push(`letter-spacing: ${t.letterSpacing};`);
	if (!empty(t.fontWeight)) out.push(`font-weight: ${t.fontWeight};`);
	if (!empty(t.fontStyle)) out.push(`font-style: ${t.fontStyle};`);
	if (!empty(t.lineHeight)) out.push(`line-height: ${t.lineHeight};`);
	if (!empty(t.textTransform)) out.push(`text-transform: ${t.textTransform};`);
	return out.join('');
}

// @ports wp-includes/blocks/search.php styles_for_block_core_search 7.2
function styles_for_block_core_search(wp: WP, a: BlockAttrs) {
	const wrapper: string[] = [], button: string[] = [], input: string[] = [], label: string[] = [];
	const inside = a.buttonPosition === 'button-inside';
	const show_label = a.showLabel !== undefined && a.showLabel !== null && a.showLabel !== false;
	if (!empty(a.width) && !empty(a.widthUnit)) wrapper.push(`width: ${parseInt(a.width, 10)}${esc_attr(a.widthUnit)};`);
	const dims = wp_style_engine_get_styles(wp, { dimensions: { minWidth: a.style?.dimensions?.minWidth ?? null, minHeight: a.style?.dimensions?.minHeight ?? null } });
	if (dims.css) wrapper.push(dims.css);
	for (const property of ['width', 'color', 'style']) for (const side of [null, 'top', 'right', 'bottom', 'left']) border_style(a, property, side, wrapper, button, input);
	const radius = a.style?.border?.radius;
	if (!empty(radius)) {
		const preset = (v: string) => (typeof v === 'string' && v.includes('var:preset|border-radius|') ? `var(--wp--preset--border-radius--${_wp_to_kebab_case(v.slice(v.lastIndexOf('|') + 1))})` : v);
		if (typeof radius === 'object') {
			for (const [key, raw] of Object.entries(radius as Record<string, string>)) {
				const value = preset(raw);
				if (value === null) continue;
				const name = key.replace(/(?<!^)[A-Z]/g, m => '-' + m).toLowerCase();
				const rule = `border-${esc_attr(name)}-radius: ${esc_attr(value)};`;
				input.push(rule); button.push(rule);
				if (inside && (parseInt(value, 10) !== 0 || value.includes('var(--wp--preset--border-radius--'))) wrapper.push(`border-${esc_attr(name)}-radius: calc(${esc_attr(value)} + 4px);`);
			}
		} else {
			let r = typeof radius === 'number' || /^\d+(\.\d+)?$/.test(String(radius)) ? `${radius}px` : String(radius);
			r = preset(r);
			const rule = `border-radius: ${esc_attr(r)};`;
			input.push(rule); button.push(rule);
			if (inside && parseInt(r, 10) !== 0) wrapper.push(`border-radius: calc(${esc_attr(r)} + 4px);`);
		}
	}
	if (typeof a.style?.shadow === 'string' && a.style.shadow) {
		const s = wp_style_engine_get_styles(wp, { shadow: a.style.shadow });
		if (s.css) { if (inside) wrapper.push(s.css); else { button.push(s.css); input.push(s.css); } }
	}
	const to = a.buttonPosition === 'no-button' ? input : button;
	if (!empty(a.style?.color?.text)) to.push(`color: ${a.style.color.text};`);
	if (!empty(a.style?.color?.background)) to.push(`background-color: ${a.style.color.background};`);
	if (!empty(a.style?.color?.gradient)) to.push(`background: ${a.style.color.gradient};`);
	if (!empty(a.style?.background?.gradient)) { const bg = wp_style_engine_get_styles(wp, { background: { gradient: a.style.background.gradient } }); if (bg.css) to.push(bg.css); }
	const typo = esc_attr(typography_styles(wp, a));
	if (typo) { label.push(typo); button.push(typo); input.push(typo); }
	if (!empty(a.style?.typography?.textDecoration)) {
		const deco = `text-decoration: ${esc_attr(a.style.typography.textDecoration)};`;
		button.push(deco);
		if (show_label) label.push(deco);
	}
	const style = (list: string[]) => (list.length ? ` style="${esc_attr(safecss_filter_attr(list.join(' ')))}"` : '');
	return { input: style(input), button: style(button), wrapper: style(wrapper), label: style(label) };
}

// @ports wp-includes/blocks/search.php get_typography_classes_for_block_core_search 7.2
const typography_classes = (a: BlockAttrs) => [...(!empty(a.fontSize) ? [`has-${esc_attr(a.fontSize)}-font-size`] : []), ...(!empty(a.fontFamily) ? [`has-${esc_attr(a.fontFamily)}-font-family`] : [])].join(' ');

// @ports wp-includes/blocks/search.php get_border_color_classes_for_block_core_search 7.2
const border_color_classes = (a: BlockAttrs) => [...(!empty(a.style?.border?.color) || !empty(a.borderColor) ? ['has-border-color'] : []), ...(!empty(a.borderColor) ? [`has-${esc_attr(a.borderColor)}-border-color`] : [])].join(' ');

// @ports wp-includes/blocks/search.php get_color_classes_for_block_core_search 7.2
function color_classes(a: BlockAttrs): string {
	const c: string[] = [];
	if (!empty(a.textColor)) c.push(`has-text-color has-${a.textColor}-color`);
	else if (!empty(a.style?.color?.text)) c.push('has-text-color');
	if (!empty(a.backgroundColor) || !empty(a.style?.color?.background) || !empty(a.gradient) || !empty(a.style?.color?.gradient) || !empty(a.style?.background?.gradient)) c.push('has-background');
	if (!empty(a.backgroundColor)) c.push(`has-${a.backgroundColor}-background-color`);
	if (!empty(a.gradient)) c.push(`has-${a.gradient}-gradient-background`);
	return c.join(' ');
}

// @ports wp-includes/blocks/search.php render_block_core_search 7.2
export function render_block_core_search(wp: WP, attributes: BlockAttrs): string {
	const a: BlockAttrs = { label: 'Search', buttonText: 'Search', ...attributes };
	const input_id = wp_unique_id(wp, 'wp-block-search__input-');
	const classnames = classnames_for_block_core_search(a);
	const show_label = !empty(a.showLabel), use_icon = !empty(a.buttonUseIcon);
	const show_button = !(!empty(a.buttonPosition) && a.buttonPosition === 'no-button');
	const button_position = show_button ? a.buttonPosition : null;
	const query_params = !empty(a.query) ? a.query as Record<string, string> : {};
	const inline = styles_for_block_core_search(wp, a);
	const colors = color_classes(a), typo = typography_classes(a), borders = border_color_classes(a);
	const inside = a.buttonPosition === 'button-inside';
	const label = new WP_HTML_Tag_Processor(`<label ${inline.label}>${empty(a.label) ? 'Search' : a.label}</label>`);
	if (label.next_tag()) {
		label.set_attribute('for', input_id);
		label.add_class('wp-block-search__label');
		if (show_label && !empty(a.label)) { if (typo) label.add_class(typo); }
		else label.add_class('screen-reader-text');
	}
	const input = new WP_HTML_Tag_Processor(`<input type="search" name="s" required ${inline.input}/>`);
	const input_classes = ['wp-block-search__input', ...(!inside && borders ? [borders] : []), ...(typo ? [typo] : []), ...(!show_button && colors ? [colors] : [])];
	const expandable = button_position === 'button-only';
	if (input.next_tag()) {
		input.add_class(input_classes.join(' '));
		input.set_attribute('id', input_id);
		input.set_attribute('value', String(wp.globals.wp_query?.query_vars.s ?? ''));
		input.set_attribute('placeholder', a.placeholder ?? '');
		if (expandable) {
			wp_enqueue_script_module(wp, '@wordpress/block-library/search/view');
			input.set_attribute('data-wp-bind--aria-hidden', '!context.isSearchInputVisible');
			input.set_attribute('data-wp-bind--tabindex', 'state.tabindex');
			input.set_attribute('aria-hidden', 'true');
			input.set_attribute('tabindex', '-1');
		}
	}
	let params = '';
	for (const [param, value] of Object.entries(query_params)) params += `<input type="hidden" name="${esc_attr(param)}" value="${esc_attr(String(value))}" />`;
	let button = '';
	if (show_button) {
		const classes = ['wp-block-search__button', ...(colors ? [colors] : []), ...(typo ? [typo] : []), ...(!inside && borders ? [borders] : [])];
		let inner = '';
		if (!use_icon) { if (!empty(a.buttonText)) inner = a.buttonText; }
		else {
			classes.push('has-icon');
			inner = '<svg class="search-icon" viewBox="0 0 24 24" width="24" height="24">\n\t\t\t\t\t<path d="M13 5c-3.3 0-6 2.7-6 6 0 1.4.5 2.7 1.3 3.7l-3.8 3.8 1.1 1.1 3.8-3.8c1 .8 2.3 1.3 3.7 1.3 3.3 0 6-2.7 6-6S16.3 5 13 5zm0 10.5c-2.5 0-4.5-2-4.5-4.5s2-4.5 4.5-4.5 4.5 2 4.5 4.5-2 4.5-4.5 4.5z"></path>\n\t\t\t\t</svg>';
		}
		classes.push('wp-element-button');
		const b = new WP_HTML_Tag_Processor(`<button type="submit" ${inline.button}>${inner}</button>`);
		if (b.next_tag()) {
			b.add_class(classes.join(' '));
			if (a.buttonPosition === 'button-only') {
				b.set_attribute('data-wp-bind--aria-label', 'state.ariaLabel');
				b.set_attribute('data-wp-bind--aria-controls', 'state.ariaControls');
				b.set_attribute('data-wp-bind--aria-expanded', 'context.isSearchInputVisible');
				b.set_attribute('data-wp-bind--type', 'state.type');
				b.set_attribute('data-wp-on--click', 'actions.openSearchInput');
				b.set_attribute('aria-label', 'Expand search field');
				b.set_attribute('aria-controls', 'wp-block-search__input-' + input_id);
				b.set_attribute('aria-expanded', 'false');
				b.set_attribute('type', 'button');
			} else b.set_attribute('aria-label', wp_strip_all_tags(a.buttonText ?? ''));
		}
		button = b.get_updated_html();
	}
	const field_classes = ['wp-block-search__inside-wrapper', ...(inside && borders ? [borders] : [])];
	const field = `<div class="${esc_attr(field_classes.join(' '))}" ${inline.wrapper}>${input.get_updated_html()}${params}${button}</div>`;
	const wrapper = get_block_wrapper_attributes(wp, { class: classnames });
	let directives = '';
	if (expandable) {
		const context = wp_json_encode({ isSearchInputVisible: false, inputId: input_id, ariaLabelExpanded: 'Submit Search', ariaLabelCollapsed: 'Expand search field' }, { hex_tag: true, hex_apos: true, hex_quot: true, hex_amp: true });
		directives = `\n\t\t data-wp-interactive="core/search"\n\t\t data-wp-context='${context}'\n\t\t data-wp-class--wp-block-search__searchfield-hidden="!context.isSearchInputVisible"\n\t\t data-wp-on--keydown="actions.handleSearchKeydown"\n\t\t data-wp-on--focusout="actions.handleSearchFocusout"\n\t\t`;
	}
	const tag = a.tagName ?? '';
	const action = esc_url((wp.options.get('home') ?? wp.siteurl).replace(/\/$/, '') + '/');
	return tag === 'search'
		? `<search ${wrapper} ${directives}><form method="get" action="${action}">${label.get_updated_html()}${field}</form></search>`
		: `<form role="search" method="get" action="${action}" ${wrapper} ${directives}>${label.get_updated_html()}${field}</form>`;
}
register_block_type('core/search', { render_callback: render_block_core_search });
