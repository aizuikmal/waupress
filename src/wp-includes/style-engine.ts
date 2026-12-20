// ← wp-includes/style-engine.php and style-engine/class-wp-style-engine*.php
// Block style objects ({spacing: {padding: …}}) -> CSS declarations and preset class names, and the
// per-page stores of CSS rules (the "block-supports" store becomes core-block-supports-inline-css).
import type { WP } from '../wp-settings';
import { wp_strip_all_tags } from './formatting';
import { _wp_array_get, _wp_to_kebab_case } from './functions';
import { safecss_filter_attr } from './kses';

export type Declarations = Record<string, string>;
export type CSSRule = { selector: string; declarations: Declarations; rules_group: string };
export type CSSRuleInput = { selector: string; declarations: Declarations; rules_group?: string | null };
type Definition = {
	property_keys?: { default: string; individual?: string };
	path: string[];
	css_vars?: Record<string, string>;
	classnames?: Record<string, true | string>;
	value_func?: (value: unknown, def: Definition, options: Options) => Declarations;
};
type Options = { selector?: string | null; context?: string | null; convert_vars_to_classnames?: boolean };

const def = (path: string[], property?: string, extra: Partial<Definition> = {}): Definition =>
	({ path, ...(property ? { property_keys: { default: property } } : {}), ...extra });
const sides = (prop: string) => ({ default: prop, individual: `${prop}-%s` });

// @ports wp-includes/style-engine/class-wp-style-engine.php WP_Style_Engine::BLOCK_STYLE_DEFINITIONS_METADATA 7.2
const DEFINITIONS: Record<string, Record<string, Definition>> = {
	background: {
		backgroundImage: def(['background', 'backgroundImage'], 'background-image', { value_func: get_url_or_value_css_declaration }),
		backgroundPosition: def(['background', 'backgroundPosition'], 'background-position'),
		backgroundRepeat: def(['background', 'backgroundRepeat'], 'background-repeat'),
		backgroundSize: def(['background', 'backgroundSize'], 'background-size'),
		backgroundAttachment: def(['background', 'backgroundAttachment'], 'background-attachment'),
		gradient: def(['background', 'gradient'], 'background-image', { css_vars: { gradient: '--wp--preset--gradient--$slug' }, classnames: { 'has-background': true } }),
		backgroundClip: def(['background', 'backgroundClip'], undefined, { value_func: get_background_clip_css_declarations }),
	},
	color: {
		text: def(['color', 'text'], 'color', { css_vars: { color: '--wp--preset--color--$slug' }, classnames: { 'has-text-color': true, 'has-$slug-color': 'color' } }),
		background: def(['color', 'background'], 'background-color', { css_vars: { color: '--wp--preset--color--$slug' }, classnames: { 'has-background': true, 'has-$slug-background-color': 'color' } }),
		gradient: def(['color', 'gradient'], 'background', { css_vars: { gradient: '--wp--preset--gradient--$slug' }, classnames: { 'has-background': true, 'has-$slug-gradient-background': 'gradient' } }),
	},
	border: {
		color: { path: ['border', 'color'], property_keys: { default: 'border-color', individual: 'border-%s-color' }, classnames: { 'has-border-color': true, 'has-$slug-border-color': 'color' } },
		radius: { path: ['border', 'radius'], property_keys: { default: 'border-radius', individual: 'border-%s-radius' }, css_vars: { 'border-radius': '--wp--preset--border-radius--$slug' } },
		style: { path: ['border', 'style'], property_keys: { default: 'border-style', individual: 'border-%s-style' } },
		width: { path: ['border', 'width'], property_keys: { default: 'border-width', individual: 'border-%s-width' } },
		top: { path: ['border', 'top'], value_func: get_individual_property_css_declarations, css_vars: { color: '--wp--preset--color--$slug' } },
		right: { path: ['border', 'right'], value_func: get_individual_property_css_declarations, css_vars: { color: '--wp--preset--color--$slug' } },
		bottom: { path: ['border', 'bottom'], value_func: get_individual_property_css_declarations, css_vars: { color: '--wp--preset--color--$slug' } },
		left: { path: ['border', 'left'], value_func: get_individual_property_css_declarations, css_vars: { color: '--wp--preset--color--$slug' } },
	},
	shadow: { shadow: def(['shadow'], 'box-shadow', { css_vars: { shadow: '--wp--preset--shadow--$slug' } }) },
	dimensions: {
		aspectRatio: def(['dimensions', 'aspectRatio'], 'aspect-ratio', { classnames: { 'has-aspect-ratio': true } }),
		height: def(['dimensions', 'height'], 'height', { css_vars: { dimension: '--wp--preset--dimension--$slug' } }),
		minHeight: def(['dimensions', 'minHeight'], 'min-height', { css_vars: { dimension: '--wp--preset--dimension--$slug' } }),
		minWidth: def(['dimensions', 'minWidth'], 'min-width', { css_vars: { dimension: '--wp--preset--dimension--$slug' } }),
		objectFit: def(['dimensions', 'objectFit'], 'object-fit'),
		width: def(['dimensions', 'width'], 'width', { css_vars: { dimension: '--wp--preset--dimension--$slug' } }),
	},
	spacing: {
		padding: { path: ['spacing', 'padding'], property_keys: sides('padding'), css_vars: { spacing: '--wp--preset--spacing--$slug' } },
		margin: { path: ['spacing', 'margin'], property_keys: sides('margin'), css_vars: { spacing: '--wp--preset--spacing--$slug' } },
	},
	typography: {
		fontSize: def(['typography', 'fontSize'], 'font-size', { css_vars: { 'font-size': '--wp--preset--font-size--$slug' }, classnames: { 'has-$slug-font-size': 'font-size' } }),
		fontFamily: def(['typography', 'fontFamily'], 'font-family', { css_vars: { 'font-family': '--wp--preset--font-family--$slug' }, classnames: { 'has-$slug-font-family': 'font-family' } }),
		fontStyle: def(['typography', 'fontStyle'], 'font-style'),
		fontWeight: def(['typography', 'fontWeight'], 'font-weight'),
		lineHeight: def(['typography', 'lineHeight'], 'line-height'),
		textColumns: def(['typography', 'textColumns'], 'column-count'),
		textDecoration: def(['typography', 'textDecoration'], 'text-decoration'),
		textIndent: def(['typography', 'textIndent'], 'text-indent'),
		textShadow: def(['typography', 'textShadow'], 'text-shadow', { css_vars: { 'text-shadow': '--wp--preset--text-shadow--$slug' }, classnames: { 'has-$slug-text-shadow': 'text-shadow' } }),
		textTransform: def(['typography', 'textTransform'], 'text-transform'),
		letterSpacing: def(['typography', 'letterSpacing'], 'letter-spacing'),
		writingMode: def(['typography', 'writingMode'], 'writing-mode'),
	},
};

// @ports wp-includes/style-engine/class-wp-style-engine.php WP_Style_Engine::get_slug_from_preset_value 7.2
function get_slug_from_preset_value(value: unknown, property_key: string): string {
	if (typeof value === 'string' && value.includes(`var:preset|${property_key}|`)) return _wp_to_kebab_case(value.slice(value.lastIndexOf('|') + 1));
	return '';
}
// @ports wp-includes/style-engine/class-wp-style-engine.php WP_Style_Engine::get_css_var_value 7.2
function get_css_var_value(value: string, css_vars: Record<string, string>): string {
	for (const [key, pattern] of Object.entries(css_vars)) {
		const slug = get_slug_from_preset_value(value, key);
		if (is_valid_style_value(slug)) return `var(${pattern.replace('$slug', slug)})`;
	}
	return '';
}
// @ports wp-includes/style-engine/class-wp-style-engine.php WP_Style_Engine::is_valid_style_value 7.2
const is_valid_style_value = (v: unknown) => v === '0' || !php_empty(v);
// PHP's empty(): '', '0', 0, null, false, [] and {} are empty.
export const php_empty = (v: unknown) => v === undefined || v === null || v === false || v === '' || v === '0' || v === 0
	|| (Array.isArray(v) && !v.length) || (typeof v === 'object' && v !== null && !Array.isArray(v) && !Object.keys(v).length);

// @ports wp-includes/style-engine/class-wp-style-engine.php WP_Style_Engine::get_classnames 7.2
function get_classnames(value: unknown, d: Definition): string[] {
	if (php_empty(value) || !d.classnames) return [];
	const out: string[] = [];
	for (const [name, key] of Object.entries(d.classnames)) {
		if (key === true) { out.push(name); continue; }
		const slug = get_slug_from_preset_value(value, key);
		if (slug) out.push(name.replace('$slug', slug));
	}
	return out;
}

// @ports wp-includes/style-engine/class-wp-style-engine.php WP_Style_Engine::get_css_declarations 7.2
function get_css_declarations(value: unknown, d: Definition, options: Options): Declarations {
	if (d.value_func) return d.value_func(value, d, options);
	if (!d.property_keys) return {};
	const out: Declarations = {};
	const skip_vars = options.convert_vars_to_classnames === true;
	if (typeof value === 'string' && value.includes('var:')) {
		if (!skip_vars && d.css_vars) {
			const v = get_css_var_value(value, d.css_vars);
			if (is_valid_style_value(v)) out[d.property_keys.default] = v;
		}
		return out;
	}
	if (value && typeof value === 'object') {
		if (!d.property_keys.individual) return out;
		for (const [key, raw] of Object.entries(value)) {
			let v = raw;
			if (typeof v === 'string' && v.includes('var:') && !skip_vars && d.css_vars) v = get_css_var_value(v, d.css_vars);
			const prop = d.property_keys.individual.replace('%s', _wp_to_kebab_case(key));
			if (prop && typeof v === 'string' && is_valid_style_value(v)) out[prop] = v;
		}
		return out;
	}
	if (typeof value === 'string') out[d.property_keys.default] = value;
	return out;
}

// @ports wp-includes/style-engine/class-wp-style-engine.php WP_Style_Engine::get_individual_property_css_declarations 7.2
function get_individual_property_css_declarations(value: unknown, d: Definition, options: Options): Declarations {
	if (!value || typeof value !== 'object' || php_empty(value)) return {};
	const [group, side] = d.path;
	const out: Declarations = {};
	for (const [prop, raw] of Object.entries(value as Record<string, unknown>)) {
		if (php_empty(raw) || typeof raw !== 'string') continue;
		const sd = DEFINITIONS[group][prop];
		if (!sd?.property_keys?.individual) continue;
		let v = raw;
		if (v.includes('var:') && options.convert_vars_to_classnames !== true && d.css_vars) v = get_css_var_value(v, d.css_vars);
		out[sd.property_keys.individual.replace('%s', side)] = v;
	}
	return out;
}

// @ports wp-includes/style-engine/class-wp-style-engine.php WP_Style_Engine::get_url_or_value_css_declaration 7.2
function get_url_or_value_css_declaration(value: unknown, d: Definition): Declarations {
	if (php_empty(value) || !d.property_keys) return {};
	const v = value as { url?: unknown };
	if (typeof v === 'object' && typeof v.url === 'string' && v.url) return { [d.property_keys.default]: `url('${v.url}')` };
	if (typeof value === 'string') return { [d.property_keys.default]: value };
	return {};
}

// @ports wp-includes/style-engine/class-wp-style-engine.php WP_Style_Engine::get_background_clip_css_declarations 7.2
function get_background_clip_css_declarations(value: unknown): Declarations {
	if (typeof value !== 'string' || !['border-box', 'padding-box', 'content-box', 'text'].includes(value)) return {};
	return value === 'text'
		? { 'background-clip': value, '-webkit-background-clip': 'text', '-webkit-text-fill-color': 'transparent' }
		: { 'background-clip': value, '-webkit-text-fill-color': 'currentColor' };
}

// @ports wp-includes/style-engine/class-wp-style-engine.php WP_Style_Engine::parse_block_styles 7.2
function parse_block_styles(styles: unknown, options: Options) {
	const parsed = { classnames: [] as string[], declarations: {} as Declarations };
	if (php_empty(styles) || typeof styles !== 'object') return parsed;
	for (const [group, defs] of Object.entries(DEFINITIONS)) {
		if (php_empty((styles as Record<string, unknown>)[group])) continue;
		for (const d of Object.values(defs)) {
			const value = _wp_array_get(styles, d.path, null);
			if (!is_valid_style_value(value)) continue;
			parsed.classnames.push(...get_classnames(value, d));
			const decl = get_css_declarations(value, d, options);
			if (decl['background-image'] && parsed.declarations['background-image']) decl['background-image'] += ', ' + parsed.declarations['background-image'];
			Object.assign(parsed.declarations, decl);
		}
	}
	return parsed;
}

// @ports wp-includes/style-engine/class-wp-style-engine-css-declarations.php WP_Style_Engine_CSS_Declarations::add_declaration 7.2
function add_declarations(target: Declarations, declarations: Declarations) {
	for (const [property, value] of Object.entries(declarations)) {
		const p = property.toLowerCase().replace(/[^a-z0-9_-]/g, '');
		if (!p || typeof value !== 'string' || value.trim() === '') continue;
		target[p] = value.trim(); // an existing property keeps its place, as in a PHP array
	}
}

// @ports wp-includes/style-engine/class-wp-style-engine-css-declarations.php WP_Style_Engine_CSS_Declarations::get_declarations_string 7.2
export function get_declarations_string(declarations: Declarations): string {
	let out = '';
	for (const [property, value] of Object.entries(declarations)) {
		const filtered = wp_strip_all_tags(value);
		if (filtered === '') continue;
		const decl = safecss_filter_attr(`${property}:${filtered}`);
		if (decl) out += `${decl};`;
	}
	return out.trimEnd();
}

// @ports wp-includes/style-engine/class-wp-style-engine-css-rule.php WP_Style_Engine_CSS_Rule::get_css 7.2 (not prettified)
function rule_css(rule: CSSRule): string {
	const decl = get_declarations_string(rule.declarations);
	if (!decl) return '';
	return rule.rules_group ? `${rule.rules_group}{${rule.selector}{${decl}}}` : `${rule.selector}{${decl}}`;
}

// @ports wp-includes/style-engine/class-wp-style-engine-css-rules-store.php WP_Style_Engine_CSS_Rules_Store::add_rule 7.2
function store_css_rule(wp: WP, store_name: string, selector: string, declarations: Declarations, rules_group = '') {
	selector = selector.trim();
	rules_group = (rules_group ?? '').trim();
	if (!store_name || !selector || !Object.keys(declarations).length) return;
	let store = wp.globals.style_stores.get(store_name);
	if (!store) wp.globals.style_stores.set(store_name, (store = new Map()));
	const key = rules_group ? `${rules_group} ${selector}` : selector;
	let rule = store.get(key);
	if (!rule) store.set(key, (rule = { selector, declarations: {}, rules_group }));
	add_declarations(rule.declarations, declarations);
}

// @ports wp-includes/style-engine/class-wp-style-engine-processor.php WP_Style_Engine_Processor::get_css 7.2 (add_rules merges same selectors)
function compile_stylesheet_from_css_rules(rules: CSSRule[]): string {
	const merged = new Map<string, CSSRule>();
	for (const r of rules) {
		const key = r.rules_group ? `${r.rules_group} ${r.selector}` : r.selector;
		const existing = merged.get(key);
		if (existing) add_declarations(existing.declarations, r.declarations);
		else merged.set(key, { ...r, declarations: { ...r.declarations } });
	}
	return [...merged.values()].map(rule_css).join('');
}

// @ports wp-includes/style-engine.php wp_style_engine_get_styles 7.2
export function wp_style_engine_get_styles(wp: WP, block_styles: unknown, options: Options = {}): { css?: string; declarations?: Declarations; classnames?: string } {
	const parsed = parse_block_styles(block_styles, options);
	const out: { css?: string; declarations?: Declarations; classnames?: string } = {};
	if (Object.keys(parsed.declarations).length) {
		const decl: Declarations = {};
		add_declarations(decl, parsed.declarations);
		const css = options.selector ? rule_css({ selector: options.selector, declarations: decl, rules_group: '' }) : get_declarations_string(decl);
		if (css) out.css = css;
		out.declarations = parsed.declarations;
		if (options.context && options.selector) store_css_rule(wp, options.context, options.selector, parsed.declarations);
	}
	if (parsed.classnames.length) out.classnames = [...new Set(parsed.classnames)].join(' ');
	return out;
}

// @ports wp-includes/style-engine.php wp_style_engine_get_stylesheet_from_css_rules 7.2
export function wp_style_engine_get_stylesheet_from_css_rules(wp: WP, css_rules: CSSRuleInput[], options: { context?: string } = {}): string {
	const rules: CSSRule[] = [];
	for (const r of css_rules) {
		if (!r.selector || !r.declarations || !Object.keys(r.declarations).length) continue;
		if (options.context) store_css_rule(wp, options.context, r.selector, r.declarations, r.rules_group ?? '');
		const declarations: Declarations = {};
		add_declarations(declarations, r.declarations);
		rules.push({ selector: r.selector, declarations, rules_group: r.rules_group ?? '' });
	}
	return rules.length ? compile_stylesheet_from_css_rules(rules) : '';
}

// @ports wp-includes/style-engine.php wp_style_engine_get_stylesheet_from_context 7.2
export const wp_style_engine_get_stylesheet_from_context = (wp: WP, context: string) =>
	compile_stylesheet_from_css_rules([...(wp.globals.style_stores.get(context)?.values() ?? [])]);
