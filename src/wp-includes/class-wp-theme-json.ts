// ← wp-includes/class-wp-theme-json.php, class-wp-theme-json-schema.php: theme.json data and the CSS it makes
// (global styles: presets, custom properties, element and block styles, layout rules).
// The class constants come from WordPress itself (src/wp-includes/theme-json.json, npm run upstream theme-json).
// PHP keeps static state for the block metadata; here it travels with each object (ThemeJsonEnv), since one
// Worker serves several sites' requests at once.
/* eslint-disable @typescript-eslint/no-explicit-any */
import data from './theme-json.json' with { type: 'json' };
import { _wp_array_get, _wp_array_set, _wp_to_kebab_case } from './functions';
import { sanitize_title } from './formatting';
import { safecss_filter_attr } from './kses';
import { esc_html } from '../html';
import { wp_style_engine_get_styles } from './style-engine';
import { wp_get_typography_font_size_value } from './block-supports/typography';
import type { WP_Block_Type } from './class-wp-block-type-registry';

const C = data.constants as any;
export const LAYOUT_DEFINITIONS = data.layout_definitions as Record<string, any>;
// @ports wp-includes/block-supports/layout.php wp_get_layout_definitions 7.2
export const wp_get_layout_definitions = () => LAYOUT_DEFINITIONS;

type Tree = any;
type Declaration = { name: string; value: any };
// A registered block style (WP_Block_Styles_Registry): name, label, and maybe style_data from a theme.json partial.
export type BlockStyle = { name: string; label?: string; style_data?: Tree; [k: string]: unknown };
export type ThemeJsonEnv = {
	blocks: WP_Block_Type[];                                    // WP_Block_Type_Registry::get_all_registered()
	block_styles: Record<string, Record<string, BlockStyle>>;  // WP_Block_Styles_Registry::get_all_registered()
	blocks_metadata?: Record<string, any>;                     // static::$blocks_metadata
};

// ---- PHP array semantics ----
export const is_array = (v: unknown): boolean => v !== null && typeof v === 'object';
export const isset = (v: unknown): boolean => v !== undefined && v !== null;
export const empty = (v: unknown): boolean => v === undefined || v === null || v === false || v === 0 || v === '' || v === '0'
	|| (Array.isArray(v) ? v.length === 0 : is_array(v) && Object.keys(v).length === 0);
export const is_numeric = (v: unknown): boolean => (typeof v === 'number' && Number.isFinite(v))
	|| (typeof v === 'string' && /^\s*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?\s*$/.test(v));
const is_list = (v: unknown): v is any[] => Array.isArray(v);
const clone = <T>(v: T): T => (v === undefined ? v : structuredClone(v));
const keys = (v: any): string[] => (is_array(v) ? Object.keys(v) : []);
// isset( $a[0] ): a list with a first item.
const has0 = (v: any): boolean => is_array(v) && isset(v[0]);

// @ports php array_replace_recursive (lists merge index by index, as in PHP)
export function array_replace_recursive(base: any, ...replacements: any[]): any {
	// Copy-on-write, as PHP: only the levels that change are copied; replacements are deep copies.
	let out: any = Array.isArray(base) ? [...base] : is_array(base) ? { ...base } : {};
	for (const r of replacements) {
		if (!is_array(r)) continue;
		for (const k of Object.keys(r)) {
			const v = r[k];
			if (is_array(v) && is_array(out[k])) out[k] = array_replace_recursive(out[k], v);
			else {
				if (Array.isArray(out) && !/^\d+$/.test(k)) out = { ...out };
				out[k] = clone(v);
			}
		}
	}
	return out;
}
// @ports wp-includes/functions.php wp_recursive_ksort 7.2 (PHP's ksort: numeric keys before strings)
export function wp_recursive_ksort(v: any): any {
	if (!is_array(v)) return v;
	if (Array.isArray(v)) return v.map(wp_recursive_ksort);
	const sorted = Object.keys(v).sort((a, b) => {
		const na = /^-?\d+$/.test(a), nb = /^-?\d+$/.test(b);
		if (na && nb) return Number(a) - Number(b);
		if (na !== nb) return na ? -1 : 1;
		return a < b ? -1 : a > b ? 1 : 0;
	});
	return Object.fromEntries(sorted.map(k => [k, wp_recursive_ksort(v[k])]));
}
const unique = <T>(a: T[]) => [...new Set(a)];
const trim_ws = (s: string) => s.replace(/^[ \t\n]+|[ \t\n]+$/g, '');
// PHP's strcspn( $s, $chars, $offset ).
const strcspn = (s: string, chars: string, offset = 0) => { let i = offset; while (i < s.length && !chars.includes(s[i])) i++; return i - offset; };
// PHP float to string for round(): 2 -> "2", 1.25 -> "1.25".
const php_round = (x: number, p = 0) => { const m = 10 ** p; return Math.round((Math.abs(x) * m) + Number.EPSILON) / m * Math.sign(x); };

// @ports wp-includes/class-wp-theme-json-schema.php WP_Theme_JSON_Schema 7.2
export const WP_Theme_JSON_Schema = {
	migrate(theme_json: Tree, origin = 'theme'): Tree {
		if (!isset(theme_json?.version)) theme_json = { version: C.LATEST_SCHEMA };
		switch (theme_json.version) {
			case 1: theme_json = this.migrate_v1_to_v2(theme_json); // falls through
			case 2: theme_json = this.migrate_v2_to_v3(theme_json, origin);
		}
		return theme_json;
	},
	migrate_v1_to_v2(old: Tree): Tree {
		const neu = clone(old);
		if (isset(old.settings)) neu.settings = this.rename_paths(old.settings, data.schema.V1_TO_V2_RENAMED_PATHS as Record<string, string>);
		neu.version = 2;
		return neu;
	},
	migrate_v2_to_v3(old: Tree, origin: string): Tree {
		const neu = clone(old);
		neu.version = 3;
		if (origin === 'custom') return neu;
		if (isset(old.settings?.typography?.fontSizes)) _wp_array_set(neu, ['settings', 'typography', 'defaultFontSizes'], false);
		if (isset(old.settings?.spacing?.spacingSizes) || isset(old.settings?.spacing?.spacingScale)) _wp_array_set(neu, ['settings', 'spacing', 'defaultSpacingSizes'], false);
		if (isset(old.settings?.spacing?.spacingSizes)) delete neu.settings.spacing.spacingScale;
		return neu;
	},
	rename_paths(settings: Tree, paths: Record<string, string>): Tree {
		const neu = clone(settings);
		this.rename_settings(neu, paths);
		if (is_array(neu.blocks)) for (const k of Object.keys(neu.blocks)) this.rename_settings(neu.blocks[k], paths);
		return neu;
	},
	rename_settings(settings: Tree, paths: Record<string, string>) {
		for (const [original, renamed] of Object.entries(paths)) {
			const from = original.split('.'), to = renamed.split('.');
			const v = _wp_array_get(settings, from, null);
			if (v !== null) {
				_wp_array_set(settings, to, v);
				const parent = _wp_array_get(settings, from.slice(0, -1), null);
				if (is_array(parent)) delete parent[from[from.length - 1]];
			}
		}
	},
};

export class WP_Theme_JSON {
	static readonly ROOT_CSS_PROPERTIES_SELECTOR = ':root';
	static readonly ROOT_BLOCK_SELECTOR = 'body';
	static readonly LATEST_SCHEMA = 3;
	theme_json: Tree;
	env: ThemeJsonEnv;
	// wp_get_global_settings() for the fluid font sizes: the request's merged settings (this object's own by default).
	global_settings_source: (() => Tree) | null = null;
	private global_settings(): Tree { return this.global_settings_source ? this.global_settings_source() : this.get_settings(); }

	// PHP's clone: the same theme.json, apart.
	clone(): WP_Theme_JSON {
		const c = Object.create(WP_Theme_JSON.prototype) as WP_Theme_JSON;
		c.theme_json = structuredClone(this.theme_json);
		c.env = this.env;
		c.global_settings_source = this.global_settings_source;
		return c;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_viewport_media_queries 7.2
	static get_viewport_media_queries(viewport_settings: any = null, options: { include_desktop?: boolean } = {}): Record<string, string> {
		const b = WP_Theme_JSON.sanitize_viewport_settings(viewport_settings);
		const out: Record<string, string> = {};
		if (isset(b.mobile)) out['@mobile'] = `@media (width <= ${b.mobile})`;
		if (isset(b.tablet)) out['@tablet'] = isset(b.mobile) ? `@media (${b.mobile} < width <= ${b.tablet})` : `@media (width <= ${b.tablet})`;
		if (options.include_desktop) out['@desktop'] = `@media (width > ${isset(b.tablet) ? b.tablet : b.mobile})`;
		return out;
	}
	private static is_valid_viewport_breakpoint_size(v: unknown) {
		return typeof v === 'string' && v.trim() !== '' && /^(?:\d+|\d*\.\d+)(?:px|em|rem)$/.test(v.trim());
	}
	private static get_viewport_breakpoint_value_in_pixels(value: unknown): number | null {
		if (!WP_Theme_JSON.is_valid_viewport_breakpoint_size(value)) return null;
		const v = (value as string).trim();
		let unit = v.slice(-3), n: number;
		if (unit === 'rem') n = parseFloat(v.slice(0, -3));
		else { unit = v.slice(-2); n = parseFloat(v.slice(0, -2)); }
		return unit === 'px' ? n : n * 16;
	}
	private static sanitize_viewport_settings(viewport: any): Record<string, string> {
		if (!is_array(viewport)) return C.DEFAULT_VIEWPORT_BREAKPOINTS;
		const b: Record<string, { value: string; px: number }> = {};
		for (const k of Object.keys(C.DEFAULT_VIEWPORT_BREAKPOINTS)) {
			const px = WP_Theme_JSON.get_viewport_breakpoint_value_in_pixels(viewport[k] ?? null);
			if (px !== null) b[k] = { value: (viewport[k] as string).trim(), px };
		}
		const ks = Object.keys(b);
		if (!ks.length) return C.DEFAULT_VIEWPORT_BREAKPOINTS;
		if (ks.length === 1) return { [ks[0]]: b[ks[0]].value };
		const out: Record<string, string> = { mobile: b.mobile.value };
		if (b.tablet && b.mobile.px < b.tablet.px) out.tablet = b.tablet.value;
		return out;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::schema_in_root_and_per_origin 7.2
	static schema_in_root_and_per_origin(schema: Tree) {
		const out = { ...schema };
		for (const o of C.VALID_ORIGINS) out[o] = schema;
		return out;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::process_pseudo_selectors 7.2
	private process_pseudo_selectors(node: Tree, base_selector: string, settings: Tree, block_name: string | null, block_metadata: any = null, style_variation: any = null) {
		const out: Record<string, Declaration[]> = {};
		const add = (selector: string, declarations: Declaration[]) => {
			if (empty(declarations)) return;
			out[selector] = isset(out[selector]) ? [...out[selector], ...declarations] : declarations;
		};
		if (!block_name || !isset(C.VALID_BLOCK_PSEUDO_SELECTORS[block_name])) return out;
		const base_styles: Tree[] = [node];
		for (const path of [style_variation?.path ?? null, block_metadata?.path ?? null]) {
			const layer = path ? _wp_array_get(this.theme_json, path) : null;
			if (is_array(layer)) base_styles.push(layer);
		}
		for (const pseudo of C.VALID_BLOCK_PSEUDO_SELECTORS[block_name] as string[]) {
			if (!isset(node[pseudo])) continue;
			const pseudo_node = clone(node[pseudo]);
			if (is_array(block_metadata)) {
				let fd = this.get_feature_declarations_for_node(block_metadata, pseudo_node);
				fd = WP_Theme_JSON.update_paragraph_text_indent_selector(fd, settings, block_name);
				fd = this.update_button_width_declarations(fd, settings);
				for (const [feature_selector, declarations] of Object.entries(fd)) {
					const target = is_array(style_variation) ? WP_Theme_JSON.get_block_style_variation_feature_selector(style_variation, feature_selector) : feature_selector;
					add(WP_Theme_JSON.append_to_selector(target, pseudo), declarations);
				}
			}
			let declarations = this.compute_style_properties(pseudo_node, settings, null, null);
			declarations = WP_Theme_JSON.get_state_declarations_with_text_clip_escapes(declarations, pseudo_node, base_styles);
			add(WP_Theme_JSON.append_to_selector(base_selector, pseudo), declarations);
		}
		return out;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_element_class_name 7.2
	static get_element_class_name(element: string): string { return C.__EXPERIMENTAL_ELEMENT_CLASS_NAMES[element] ?? ''; }

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::__construct 7.2
	constructor(theme_json: Tree = { version: 3 }, origin = 'theme', env: ThemeJsonEnv) {
		this.env = env;
		if (!C.VALID_ORIGINS.includes(origin)) origin = 'theme';
		this.theme_json = WP_Theme_JSON_Schema.migrate(clone(theme_json), origin);
		const blocks_metadata = this.get_blocks_metadata();
		const valid_block_names = Object.keys(blocks_metadata);
		const valid_element_names = Object.keys(C.ELEMENTS);
		const valid_variations = WP_Theme_JSON.get_valid_block_style_variations(blocks_metadata);
		this.theme_json = WP_Theme_JSON.unwrap_shared_block_style_variations(this.theme_json, valid_variations);
		this.theme_json = WP_Theme_JSON.sanitize(this.theme_json, valid_block_names, valid_element_names, valid_variations);
		this.theme_json = WP_Theme_JSON.maybe_opt_in_into_settings(this.theme_json);
		// Internally, presets are keyed by origin.
		for (const node of WP_Theme_JSON.get_setting_nodes(this.theme_json)) {
			for (const meta of C.PRESETS_METADATA) {
				const path = [...node.path, ...meta.path];
				const preset = _wp_array_get(this.theme_json, path, null);
				if (preset !== null && (has0(preset) || empty(preset))) _wp_array_set(this.theme_json, path, { [origin]: preset });
			}
		}
		// The spacing scale, keyed by origin too.
		const scale_path = ['settings', 'spacing', 'spacingScale'];
		const scale = _wp_array_get(this.theme_json, scale_path, null);
		if (is_array(scale) && !Object.keys(scale).some(k => C.VALID_ORIGINS.includes(k))) _wp_array_set(this.theme_json, scale_path, { [origin]: scale });
		const origin_scale = _wp_array_get(this.theme_json, [...scale_path, origin], null);
		if (isset(origin_scale)) {
			const sizes_path = ['settings', 'spacing', 'spacingSizes', origin];
			const sizes = _wp_array_get(this.theme_json, sizes_path, []);
			_wp_array_set(this.theme_json, sizes_path, WP_Theme_JSON.merge_spacing_sizes(WP_Theme_JSON.compute_spacing_sizes(origin_scale), sizes));
		}
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::unwrap_shared_block_style_variations 7.2
	private static unwrap_shared_block_style_variations(theme_json: Tree, valid_variations: Record<string, string[]>) {
		if (empty(theme_json?.styles?.variations) || empty(valid_variations)) return theme_json;
		const neu = clone(theme_json);
		const variations = neu.styles.variations;
		for (const [block_type, names] of Object.entries(valid_variations)) {
			for (const name of names) {
				const block_level = neu.styles?.blocks?.[block_type]?.variations?.[name] ?? [];
				const top_level = variations[name] ?? [];
				if (!is_array(block_level) || !is_array(top_level)) continue;
				const merged = array_replace_recursive(top_level, block_level);
				if (!empty(merged)) _wp_array_set(neu, ['styles', 'blocks', block_type, 'variations', name], merged);
			}
		}
		delete neu.styles.variations;
		return neu;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::maybe_opt_in_into_settings 7.2
	static maybe_opt_in_into_settings(theme_json: Tree) {
		const neu = theme_json;
		if (neu?.settings?.appearanceTools === true) WP_Theme_JSON.do_opt_in_into_settings(neu.settings);
		if (is_array(neu?.settings?.blocks)) {
			for (const k of Object.keys(neu.settings.blocks)) if (neu.settings.blocks[k]?.appearanceTools === true) WP_Theme_JSON.do_opt_in_into_settings(neu.settings.blocks[k]);
		}
		return neu;
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::do_opt_in_into_settings 7.2
	static do_opt_in_into_settings(context: Tree) {
		for (const path of C.APPEARANCE_TOOLS_OPT_INS) if (_wp_array_get(context, path, 'unset prop') === 'unset prop') _wp_array_set(context, path, true);
		delete context.appearanceTools;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::sanitize 7.2
	static sanitize(input: Tree, valid_block_names: string[], valid_element_names: string[], valid_variations: Record<string, string[]>) {
		if (!is_array(input)) return {};
		const output: Tree = {};
		for (const k of Object.keys(input)) if (C.VALID_TOP_LEVEL_KEYS.includes(k)) output[k] = input[k];
		// The schema is read-only: its parts are shared, and only the levels that differ are copied.
		// Styles that only exist at the top level are not valid in nested nodes.
		const non_top: Tree = {};
		for (const [section, v] of Object.entries(C.VALID_STYLES) as [string, any][]) {
			non_top[section] = is_array(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== 'top')) : v;
		}
		const responsive = WP_Theme_JSON.get_viewport_media_queries(input.settings?.viewport ?? null);
		const states = Object.keys(responsive);
		const elements: Tree = {};
		for (const element of valid_element_names) {
			const e: Tree = { ...non_top };
			for (const pseudo of (C.VALID_ELEMENT_PSEUDO_SELECTORS[element] ?? []) as string[]) e[pseudo] = non_top;
			for (const st of states) e[st] = non_top;
			elements[element] = e;
		}
		const styles_blocks: Tree = {}, settings_blocks: Tree = {};
		const common_settings = { ...C.VALID_SETTINGS };
		delete common_settings.viewport; delete common_settings.blockVisibility;
		const responsive_block = { ...non_top, elements };
		const common_block: Tree = { ...non_top, elements };
		for (const st of states) common_block[st] = responsive_block;
		for (const block of valid_block_names) {
			settings_blocks[block] = common_settings;
			const b: Tree = { ...common_block };
			const pseudos = C.VALID_BLOCK_PSEUDO_SELECTORS[block] as string[] | undefined;
			if (pseudos) for (const st of states) { b[st] = { ...b[st] }; for (const p of pseudos) b[st][p] = non_top; }
			if (pseudos) for (const p of pseudos) b[p] = non_top;
			for (const custom of (C.VALID_BLOCK_CUSTOM_STATES[block] ?? []) as string[]) {
				const schema: Tree = { ...non_top };
				if (pseudos) for (const p of pseudos) schema[p] = non_top;
				b[custom] = schema;
			}
			styles_blocks[block] = b;
		}
		const variation_styles = { ...C.VALID_STYLES, blocks: styles_blocks, elements };
		for (const block of valid_block_names) {
			let names: string[] = [];
			const given = input.styles?.blocks?.[block]?.variations;
			if (!empty(given) && is_array(given) && isset(valid_variations[block])) names = Object.keys(given).filter(n => valid_variations[block].includes(n));
			const schemas: Tree = {};
			for (const name of names) {
				const schema: Tree = { ...variation_styles };
				const pseudos = C.VALID_BLOCK_PSEUDO_SELECTORS[block] as string[] | undefined;
				for (const st of states) {
					schema[st] = { ...non_top, elements };
					if (pseudos) for (const p of pseudos) schema[st][p] = non_top;
				}
				if (pseudos) for (const p of pseudos) schema[p] = non_top;
				schemas[name] = schema;
			}
			styles_blocks[block].variations = schemas;
		}
		const schema: Tree = {
			styles: { ...C.VALID_STYLES, blocks: styles_blocks, elements },
			settings: { ...C.VALID_SETTINGS, blocks: settings_blocks },
		};
		schema.settings.typography = { ...schema.settings.typography, fontFamilies: WP_Theme_JSON.schema_in_root_and_per_origin(C.FONT_FAMILY_SCHEMA) };
		// Variations from a partial (blockTypes) may use the pseudo selectors of their block types at the top level.
		if (!empty(input.blockTypes) && is_array(input.blockTypes)) {
			let pseudos: string[] = [];
			for (const t of Object.values(input.blockTypes)) if (typeof t === 'string' && C.VALID_BLOCK_PSEUDO_SELECTORS[t]) pseudos = [...pseudos, ...C.VALID_BLOCK_PSEUDO_SELECTORS[t]];
			pseudos = unique(pseudos);
			for (const st of states) {
				schema.styles[st] = { ...non_top, elements };
				for (const p of pseudos) schema.styles[st][p] = non_top;
			}
			for (const p of pseudos) schema.styles[p] = non_top;
		}
		for (const subtree of ['styles', 'settings']) {
			if (!isset(input[subtree])) continue;
			if (!is_array(input[subtree])) { delete output[subtree]; continue; }
			let result = WP_Theme_JSON.remove_keys_not_in_schema(clone(input[subtree]), schema[subtree]);
			if (subtree === 'settings' && 'viewport' in input[subtree]) result.viewport = WP_Theme_JSON.sanitize_viewport_settings(input[subtree].viewport);
			if (subtree === 'settings') {
				const valid = (p: any) => is_array(p) && (!isset(p.slug) || ['string', 'number', 'boolean'].includes(typeof p.slug));
				for (const node of WP_Theme_JSON.get_setting_nodes({ settings: result })) {
					for (const meta of C.PRESETS_METADATA) {
						const path = [...node.path.slice(1), ...meta.path];
						let presets = _wp_array_get(result, path, null);
						if (!is_array(presets)) continue;
						if (has0(presets)) presets = Object.values(presets).filter(valid);
						else for (const o of C.VALID_ORIGINS) if (is_array(presets[o])) presets[o] = Object.values(presets[o]).filter(valid);
						_wp_array_set(result, path, presets);
					}
				}
			}
			if (empty(result)) delete output[subtree];
			else { result = WP_Theme_JSON.resolve_custom_css_format(result); output[subtree] = result; }
		}
		return output;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::is_pseudo_element 7.2
	static is_pseudo_element = (p: unknown) => typeof p === 'string' && p.startsWith('::');
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_pseudo_rule_selector 7.2
	static get_pseudo_rule_selector(base: string, pseudo: string) {
		return WP_Theme_JSON.is_pseudo_element(pseudo) ? `:root :where(${base})${pseudo}` : `:root :where(${WP_Theme_JSON.append_to_selector(base, pseudo)})`;
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::append_to_selector 7.2
	static append_to_selector(selector: string, to_append: string): string {
		if (!selector.includes(',')) return trim_ws(selector) + to_append;
		if (selector.length === strcspn(selector, '/\'"(<\\')) return trim_ws(selector).replace(/[ \t\n]*,[ \t\n]*/g, `${to_append}, `) + to_append;
		return WP_Theme_JSON.split_selector_list(selector).map(s => s + to_append).join(', ');
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::prepend_to_selector 7.2
	static prepend_to_selector(selector: string, to_prepend: string): string {
		if (!selector.includes(',')) return to_prepend + trim_ws(selector);
		if (selector.length === strcspn(selector, '/\'"(<\\')) return to_prepend + trim_ws(selector).replace(/[ \t\n]*,[ \t\n]*/g, `, ${to_prepend}`);
		return WP_Theme_JSON.split_selector_list(selector).map(s => to_prepend + s).join(', ');
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::split_selector_list 7.2
	static split_selector_list(selector: string): string[] {
		if (!selector.includes(',')) return [trim_ws(selector)];
		const out: string[] = [];
		const len = selector.length;
		let depth = 0, at = 0, was_at = 0;
		while (at < len) {
			const next_at = at + strcspn(selector, '/,\'"()<-\\', at);
			if (next_at >= len) break;
			const cp = selector[next_at];
			if (cp === '\\') { at = Math.min(next_at + 2, len); continue; }
			if (cp === '(' || cp === ')') { depth += cp === '(' ? 1 : -1; at = next_at + 1; continue; }
			if (cp === "'" || cp === '"') {
				let end = next_at + 1;
				while (end < len) {
					end += strcspn(selector, `${cp}\\`, end);
					if (end >= len) break;
					const e = selector[end];
					if (e === '\\') { end += 2; continue; }
					if (e === cp) { end++; break; }
					end++;
				}
				at = end;
				continue;
			}
			if (cp === '/' && next_at + 1 < len && selector[next_at + 1] === '*') {
				const close = selector.indexOf('*/', next_at + 1);
				at = close >= 0 ? close + 2 : len;
				continue;
			}
			if ((cp === '<' && selector.startsWith('<!--', next_at)) || (cp === '-' && selector.startsWith('-->', next_at))) { at = next_at + (cp === '<' ? 4 : 3); continue; }
			if (cp === ',' && depth === 0) {
				out.push(trim_ws(selector.slice(was_at, next_at)));
				at = next_at + 1;
				was_at = at;
				continue;
			}
			at = next_at + 1;
		}
		if (was_at < len) out.push(trim_ws(selector.slice(was_at)));
		return out;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_blocks_metadata 7.2
	get_blocks_metadata(): Record<string, any> {
		const env = this.env;
		if (env.blocks_metadata) return env.blocks_metadata;
		const meta: Record<string, any> = {};
		for (const t of env.blocks) {
			const root = wp_get_block_css_selector(t)!;
			meta[t.name] = { selector: root, selectors: WP_Theme_JSON.get_block_selectors(t, root) };
			const elements = WP_Theme_JSON.get_block_element_selectors(root);
			if (!empty(elements)) meta[t.name].elements = elements;
			let duotone = wp_get_block_css_selector(t, 'filter.duotone');
			if (duotone === null) {
				const support = t.supports?.color?.__experimentalDuotone ?? null;
				if (support) duotone = WP_Theme_JSON.scope_selector(wp_get_block_css_selector(t)!, support);
			}
			if (duotone !== null) meta[t.name].duotone = duotone;
			const variations: Record<string, string> = {};
			for (const s of ((t as any).styles ?? []) as { name: string }[]) variations[s.name] = WP_Theme_JSON.get_block_style_variation_selector(s.name, meta[t.name].selector);
			for (const s of Object.values(env.block_styles[t.name] ?? {})) variations[s.name] = WP_Theme_JSON.get_block_style_variation_selector(s.name, meta[t.name].selector);
			if (!empty(variations)) meta[t.name].styleVariations = variations;
			const states = (t.selectors as any)?.states;
			if (!empty(states) && is_array(states)) meta[t.name].states = states;
		}
		env.blocks_metadata = meta;
		return meta;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::remove_keys_not_in_schema 7.2
	static remove_keys_not_in_schema(tree: any, schema: any): any {
		if (!is_array(tree)) return tree;
		for (const key of Object.keys(tree)) {
			const value = tree[key];
			if (!is_array(schema) || !Object.hasOwn(schema, key)) { if (Array.isArray(tree)) (tree as any)[key] = undefined; delete tree[key]; continue; }
			const s = schema[key];
			if (typeof s === 'boolean') { if (typeof value !== 'boolean') delete tree[key]; continue; }
			if (is_array(s)) {
				if (!is_array(value)) delete tree[key];
				else if (is_list(value)) {
					tree[key] = value.map(item => (has0(s) && is_array(s[0]) ? WP_Theme_JSON.remove_keys_not_in_schema(item, s[0]) : item));
				} else {
					tree[key] = WP_Theme_JSON.remove_keys_not_in_schema(value, s);
					if (empty(tree[key])) delete tree[key];
				}
			}
		}
		return Array.isArray(tree) ? tree.filter(v => v !== undefined) : tree;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_settings 7.2
	get_settings() { return this.theme_json.settings ?? {}; }

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_stylesheet 7.2
	get_stylesheet(types: string[] = ['variables', 'styles', 'presets'], origins: string[] | null = null, options: any = {}): string {
		origins ??= C.VALID_ORIGINS;
		const blocks_metadata = this.get_blocks_metadata();
		let style_nodes = this.get_style_nodes(this.theme_json, blocks_metadata, options);
		const setting_nodes = WP_Theme_JSON.get_setting_nodes(this.theme_json, blocks_metadata);
		const root_style_key = style_nodes.findIndex(n => n.selector === WP_Theme_JSON.ROOT_BLOCK_SELECTOR);
		const root_settings_key = setting_nodes.findIndex(n => n.selector === WP_Theme_JSON.ROOT_BLOCK_SELECTOR);
		if (!empty(options.scope)) {
			for (const node of setting_nodes) node.selector = WP_Theme_JSON.scope_selector(options.scope, node.selector);
			style_nodes = style_nodes.map(node => WP_Theme_JSON.scope_style_node_selectors(options.scope, node));
		}
		if (!empty(options.root_selector)) {
			if (root_settings_key >= 0) setting_nodes[root_settings_key].selector = options.root_selector;
			if (root_style_key >= 0) style_nodes[root_style_key].selector = options.root_selector;
		}
		let css = '';
		if (types.includes('variables')) css += this.get_css_variables(setting_nodes, origins!);
		if (types.includes('styles')) {
			if (root_style_key >= 0 && empty(options.skip_root_layout_styles)) css += this.get_root_layout_rules(style_nodes[root_style_key].selector, style_nodes[root_style_key], options);
			css += this.get_block_classes(style_nodes);
		}
		if (types.includes('presets')) css += this.get_preset_classes(setting_nodes, origins!);
		if (types.includes('custom-css')) {
			const root_css = this.theme_json.styles?.css ?? '';
			if (typeof root_css === 'string') css += root_css;
		}
		return css;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::process_blocks_custom_css 7.2
	static process_blocks_custom_css(css: unknown, selector: string): string {
		let out = '';
		if (empty(css) || typeof css !== 'string') return out;
		for (const raw of css.split('&')) {
			if (empty(raw)) continue;
			if (!raw.includes('{')) { out += `:root :where(${selector.trim()}){${raw.trim()}}`; continue; }
			const part = raw.replaceAll('}', '').split('{');
			if (part.length !== 2) continue;
			let nested = part[0];
			const value = part[1];
			const m = nested.match(/([>+~\s]*::[a-zA-Z-]+)/);
			const pseudo = m ? m[1] : '';
			nested = m ? nested.replaceAll(pseudo, '') : nested;
			const part_selector = nested.startsWith(' ') ? WP_Theme_JSON.scope_selector(selector, nested) : WP_Theme_JSON.append_to_selector(selector, nested);
			out += `:root :where(${part_selector})${pseudo}{${value.trim()}}`;
		}
		return out;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_custom_templates 7.2
	get_custom_templates(): Record<string, { title: string; postTypes: string[] }> {
		const out: Record<string, { title: string; postTypes: string[] }> = {};
		if (!is_array(this.theme_json.customTemplates)) return out;
		for (const item of Object.values(this.theme_json.customTemplates) as any[]) if (isset(item?.name)) out[item.name] = { title: item.title ?? '', postTypes: item.postTypes ?? ['page'] };
		return out;
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_template_parts 7.2
	get_template_parts(): Record<string, { title: string; area: string }> {
		const out: Record<string, { title: string; area: string }> = {};
		if (!is_array(this.theme_json.templateParts)) return out;
		for (const item of Object.values(this.theme_json.templateParts) as any[]) if (isset(item?.name)) out[item.name] = { title: item.title ?? '', area: item.area ?? '' };
		return out;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_block_classes 7.2
	protected get_block_classes(style_nodes: any[]) {
		let rules = '';
		for (const m of style_nodes) if (m.selector !== null && m.selector !== undefined) rules += this.get_styles_for_block(m);
		return rules;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_layout_styles 7.2 (no theme opts out of layout styles: disable-layout-styles is not supported by these themes)
	protected get_layout_styles(block_metadata: any, options: any = {}): string {
		let rules = '';
		let block_type: WP_Block_Type | null = null;
		if (isset(block_metadata.name)) {
			block_type = this.env.blocks.find(b => b.name === block_metadata.name) ?? null;
			if (!has_support(block_type, ['layout']) && !has_support(block_type, ['__experimentalLayout'])) return rules;
		}
		const selector = block_metadata.selector ?? '';
		const has_gap_support = isset(this.theme_json.settings?.spacing?.blockGap);
		const has_fallback_gap = !has_gap_support;
		const node = options.node ?? _wp_array_get(this.theme_json, block_metadata.path, {});
		const pattern = /^[a-zA-Z0-9\-.,\ *+>:()]*$/;
		if (has_gap_support || has_fallback_gap) {
			let gap: any = null, row: any = null;
			if (!has_gap_support) {
				gap = selector === WP_Theme_JSON.ROOT_BLOCK_SELECTOR ? '0.5em' : null;
				if (!empty(block_type)) gap = block_type!.supports?.spacing?.blockGap?.__experimentalDefault ?? null;
			} else gap = WP_Theme_JSON.get_property_value(node, ['spacing', 'blockGap']);
			row = gap;
			if (is_array(gap)) {
				const has_row = isset(gap.top), has_col = isset(gap.left);
				if (has_row || has_col) {
					row = has_row ? WP_Theme_JSON.get_property_value(node, ['spacing', 'blockGap', 'top']) : '0';
					const col = has_col ? WP_Theme_JSON.get_property_value(node, ['spacing', 'blockGap', 'left']) : '0';
					gap = row === col ? row : `${row} ${col}`;
				} else { gap = null; row = null; }
			}
			if (gap !== null && gap !== false && gap !== '') {
				for (const [key, def] of Object.entries(LAYOUT_DEFINITIONS)) {
					if (!has_gap_support && key !== 'flex' && key !== 'grid') continue;
					const class_name = def.className ?? false;
					const spacing_rules = def.spacingStyles ?? [];
					const layout_gap = ['default', 'constrained'].includes(key) ? row : gap;
					if (empty(class_name) || empty(spacing_rules)) continue;
					for (const rule of spacing_rules) {
						const declarations: Declaration[] = [];
						if (!isset(rule.selector) || !pattern.test(rule.selector) || empty(rule.rules)) continue;
						for (const [prop, v] of Object.entries(rule.rules)) {
							const value = typeof v === 'string' ? v : layout_gap;
							if (WP_Theme_JSON.is_safe_css_declaration(prop, value)) declarations.push({ name: prop, value });
						}
						const layout_selector = !has_gap_support
							? (selector === WP_Theme_JSON.ROOT_BLOCK_SELECTOR ? `:where(.${class_name}${rule.selector})` : `:where(${selector}.${class_name}${rule.selector})`)
							: (selector === WP_Theme_JSON.ROOT_BLOCK_SELECTOR ? `:root :where(.${class_name})${rule.selector}` : `:root :where(${selector}-${class_name})${rule.selector}`);
						rules += WP_Theme_JSON.to_ruleset(layout_selector, declarations);
					}
				}
			}
		}
		if (selector === WP_Theme_JSON.ROOT_BLOCK_SELECTOR) {
			for (const def of Object.values(LAYOUT_DEFINITIONS)) {
				const class_name = def.className ?? false;
				const base = def.baseStyles ?? [];
				if (empty(class_name) || !is_array(base)) continue;
				if (!empty(def.displayMode) && typeof def.displayMode === 'string' && ['block', 'flex', 'grid'].includes(def.displayMode)) {
					rules += WP_Theme_JSON.to_ruleset(`${selector} .${class_name}`, [{ name: 'display', value: def.displayMode }]);
				}
				for (const rule of base as any[]) {
					const declarations: Declaration[] = [];
					if (!empty(options.base_layout_styles) && (def.name === 'default' || def.name === 'constrained')) continue;
					if (!isset(rule.selector) || !pattern.test(rule.selector) || empty(rule.rules)) continue;
					for (const [prop, value] of Object.entries(rule.rules) as [string, any][]) {
						if (typeof value === 'string' && (value.includes('--global--content-size') || value.includes('--global--wide-size'))
							&& !isset(this.theme_json.settings?.layout?.contentSize) && !isset(this.theme_json.settings?.layout?.wideSize)) continue;
						if (WP_Theme_JSON.is_safe_css_declaration(prop, value)) declarations.push({ name: prop, value });
					}
					rules += WP_Theme_JSON.to_ruleset(`.${class_name}${rule.selector}`, declarations);
				}
			}
		}
		if (!empty(options.media_query) && !empty(rules)) rules = `${options.media_query}{${rules}}`;
		return rules;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_preset_classes 7.2
	protected get_preset_classes(setting_nodes: any[], origins: string[]) {
		let rules = '';
		for (const m of setting_nodes) {
			if (m.selector === null || m.selector === undefined) continue;
			rules += this.compute_preset_classes(_wp_array_get(this.theme_json, m.path, {}), m.selector, origins);
		}
		return rules;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_css_variables 7.2
	protected get_css_variables(nodes: any[], origins: string[]) {
		let css = '';
		for (const m of nodes) {
			if (m.selector === null || m.selector === undefined) continue;
			const selector = m.selector;
			const feature_selectors = m.selectors ?? {};
			const node = _wp_array_get(this.theme_json, m.path, {});
			const by_selector = new Map<string, Declaration[]>([[selector, []]]);
			for (const meta of C.PRESETS_METADATA) {
				if (empty(meta.css_vars)) continue;
				const values = this.get_settings_values_by_slug(node, meta, origins);
				if (!values.size) continue;
				const target = WP_Theme_JSON.get_feature_selector(feature_selectors, meta.path[0], selector);
				if (!by_selector.has(target)) by_selector.set(target, []);
				for (const [slug, value] of values) by_selector.get(target)!.push({ name: WP_Theme_JSON.replace_slug_in_string(meta.css_vars, slug), value });
			}
			for (const v of WP_Theme_JSON.compute_theme_vars(node)) by_selector.get(selector)!.push(v);
			for (const [s, d] of by_selector) css += WP_Theme_JSON.to_ruleset(s, d);
		}
		return css;
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_feature_selector 7.2
	private static get_feature_selector(feature_selectors: any, key: string, fallback: string): string {
		if (!is_array(feature_selectors) || !isset(feature_selectors[key])) return fallback;
		const f = feature_selectors[key];
		if (typeof f === 'string') return f;
		if (typeof f?.root === 'string') return f.root;
		return fallback;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::to_ruleset 7.2
	static to_ruleset(selector: string, declarations: Declaration[]) {
		if (empty(declarations)) return '';
		let block = '';
		for (const d of declarations) {
			let v = d.value;
			if (is_numeric(v)) v = String(v);
			if (typeof v !== 'string') continue;
			block += `${d.name}: ${v};`;
		}
		return `${selector}{${block}}`;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::compute_preset_classes 7.2
	protected compute_preset_classes(settings: Tree, selector: string, origins: string[]) {
		if (selector === WP_Theme_JSON.ROOT_BLOCK_SELECTOR || selector === WP_Theme_JSON.ROOT_CSS_PROPERTIES_SELECTOR) selector = '';
		let css = '';
		for (const meta of C.PRESETS_METADATA) {
			if (empty(meta.classes)) continue;
			const slugs = WP_Theme_JSON.get_settings_slugs(settings, meta, origins);
			for (const [cls, prop] of Object.entries(meta.classes) as [string, string][]) {
				for (const slug of slugs) {
					const css_var = WP_Theme_JSON.replace_slug_in_string(meta.css_vars, slug);
					const class_name = WP_Theme_JSON.replace_slug_in_string(cls, slug);
					css += WP_Theme_JSON.to_ruleset(selector === '' ? class_name : `:where(${selector})${class_name}`, [{ name: prop, value: `var(${css_var}) !important` }]);
				}
			}
		}
		return css;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::scope_selector 7.2
	static scope_selector(scope: string, selector: string): string {
		if (!scope || !selector) return selector;
		const out: string[] = [];
		for (const outer of WP_Theme_JSON.split_selector_list(scope)) {
			for (const inner of WP_Theme_JSON.split_selector_list(selector)) {
				if (!empty(outer) && !empty(inner)) out.push(`${outer} ${inner}`);
				else if (empty(outer)) out.push(inner);
				else if (empty(inner)) out.push(outer);
			}
		}
		return out.join(', ');
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::scope_style_node_selectors 7.2
	static scope_style_node_selectors(scope: string, node: any) {
		node = { ...node, selector: WP_Theme_JSON.scope_selector(scope, node.selector) };
		if (empty(node.selectors)) return node;
		node.selectors = clone(node.selectors);
		for (const [feature, selector] of Object.entries(node.selectors) as [string, any][]) {
			if (typeof selector === 'string') node.selectors[feature] = WP_Theme_JSON.scope_selector(scope, selector);
			if (is_array(selector)) for (const [sub, s] of Object.entries(selector)) node.selectors[feature][sub] = WP_Theme_JSON.scope_selector(scope, s as string);
		}
		return node;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_settings_values_by_slug 7.2 (keyed in insertion order, as PHP arrays)
	protected get_settings_values_by_slug(settings: Tree, meta: any, origins: string[]): Map<string, any> {
		const per_origin = _wp_array_get(settings, meta.path, {});
		const out = new Map<string, any>();
		for (const origin of origins) {
			if (!is_array(per_origin) || !isset(per_origin[origin])) continue;
			for (const preset of Object.values(per_origin[origin]) as any[]) {
				const slug = _wp_to_kebab_case(String(preset.slug));
				let value: any = '';
				if (isset(meta.value_key) && isset(preset[meta.value_key])) value = preset[meta.value_key];
				else if (meta.value_func === 'wp_get_typography_font_size_value') value = wp_get_typography_font_size_value(preset, { ...this.global_settings(), ...settings });
				else continue;
				out.set(slug, value);
			}
		}
		return out;
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_settings_slugs 7.2
	protected static get_settings_slugs(settings: Tree, meta: any, origins: string[] | null = null): string[] {
		origins ??= C.VALID_ORIGINS;
		const per_origin = _wp_array_get(settings, meta.path, {});
		const out = new Set<string>();
		for (const origin of origins!) {
			if (!is_array(per_origin) || !isset(per_origin[origin])) continue;
			for (const preset of Object.values(per_origin[origin]) as any[]) out.add(_wp_to_kebab_case(String(preset.slug)));
		}
		return [...out];
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::replace_slug_in_string 7.2
	static replace_slug_in_string = (input: string, slug: string) => input.replaceAll('$slug', slug);

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::compute_preset_vars 7.2
	protected compute_preset_vars(settings: Tree, origins: string[]): Declaration[] {
		const out: Declaration[] = [];
		for (const meta of C.PRESETS_METADATA) {
			if (empty(meta.css_vars)) continue;
			for (const [slug, value] of this.get_settings_values_by_slug(settings, meta, origins)) out.push({ name: WP_Theme_JSON.replace_slug_in_string(meta.css_vars, slug), value });
		}
		return out;
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::compute_theme_vars 7.2
	static compute_theme_vars(settings: Tree): Declaration[] {
		return [...WP_Theme_JSON.flatten_tree(settings?.custom ?? {})].map(([k, value]) => ({ name: `--wp--custom--${k}`, value }));
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::flatten_tree 7.2
	static flatten_tree(tree: Tree, prefix = '', token = '--'): Map<string, any> {
		const out = new Map<string, any>();
		if (!is_array(tree)) return out;
		for (const [prop, value] of Object.entries(tree)) {
			const key = prefix + _wp_to_kebab_case(prop).toLowerCase().replaceAll('/', '-');
			if (is_array(value)) for (const [k, v] of WP_Theme_JSON.flatten_tree(value, key + token, token)) out.set(k, v);
			else out.set(key, value);
		}
		return out;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::compute_style_properties 7.2
	protected compute_style_properties(styles: Tree, settings: Tree = {}, properties: Record<string, any> | null = null, theme_json: Tree = null, selector: string | null = null, use_root_padding: boolean | null = null): Declaration[] {
		if (empty(styles)) return [];
		properties ??= C.PROPERTIES_METADATA;
		let declarations: Declaration[] = [];
		const root_duplicates: string[] = [];
		for (const [prop, path] of Object.entries(properties!)) {
			if (!is_array(path)) continue;
			const is_root_style = prop.startsWith('--wp--style--root--');
			if (is_root_style && (selector !== WP_Theme_JSON.ROOT_BLOCK_SELECTOR || !use_root_padding)) continue;
			let value: any = WP_Theme_JSON.get_property_value(styles, path, theme_json);
			if (prop === '--wp--style--root--padding' && typeof value === 'string') continue;
			if (is_root_style && use_root_padding) root_duplicates.push(prop.slice('--wp--style--root--'.length));
			if (prop === 'background-image') {
				const input: Tree = {};
				if (!empty(value)) input.backgroundImage = value;
				const gradient = styles?.background?.gradient ?? null;
				if (!empty(gradient)) input.gradient = gradient;
				if (!empty(input)) value = (wp_style_engine_get_styles(null as any, { background: input }).declarations as any)?.[prop] ?? null;
			}
			if (empty(value) && selector !== WP_Theme_JSON.ROOT_BLOCK_SELECTOR && !empty(styles?.background?.backgroundImage?.id)) {
				if (prop === 'background-size') value = 'cover';
				if (prop === 'background-position') value = (styles.background.backgroundSize ?? null) === 'contain' ? '50% 50%' : null;
			}
			if ((empty(value) && !is_numeric(value)) || is_array(value)) continue;
			if (prop === 'font-size') value = wp_get_typography_font_size_value({ size: value }, { ...this.global_settings(), ...settings });
			if (prop === 'aspect-ratio') declarations.push({ name: 'min-height', value: 'unset' });
			declarations.push({ name: prop, value });
			if (prop === 'background-clip') {
				if (value === 'text') declarations.push({ name: '-webkit-background-clip', value: 'text' }, { name: '-webkit-text-fill-color', value: 'transparent' });
				else if (['border-box', 'padding-box', 'content-box'].includes(value)) declarations.push({ name: '-webkit-text-fill-color', value: 'currentColor' });
			}
		}
		// Root-level padding styles go to the custom properties only.
		for (const dup of root_duplicates) {
			const i = declarations.findIndex(d => d.name === dup);
			if (i >= 0) declarations = [...declarations.slice(0, i), ...declarations.slice(i + 1)];
		}
		return declarations;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_property_value 7.2
	static get_property_value(styles: Tree, path: string[], theme_json: Tree = null): any {
		let value = _wp_array_get(styles, path, '');
		if (value === '' || value === null) return '';
		if (is_array(value) && typeof value.ref === 'string') {
			const ref = _wp_array_get(theme_json, value.ref.split('.'));
			const ref_url = ref?.url ?? null;
			if (!empty(ref) && (typeof ref === 'string' || typeof ref_url === 'string')) value = ref;
		}
		return value;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_setting_nodes 7.2
	static get_setting_nodes(theme_json: Tree, selectors: Record<string, any> = {}): any[] {
		const nodes: any[] = [];
		if (!isset(theme_json?.settings)) return nodes;
		nodes.push({ path: ['settings'], selector: WP_Theme_JSON.ROOT_CSS_PROPERTIES_SELECTOR });
		if (!isset(theme_json.settings.blocks)) return nodes;
		for (const name of keys(theme_json.settings.blocks)) {
			nodes.push({ path: ['settings', 'blocks', name], selector: selectors[name]?.selector ?? null, selectors: selectors[name]?.selectors ?? {} });
		}
		return nodes;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_style_nodes 7.2 (the wp_theme_json_get_style_nodes filter: options.skip_block_nodes)
	protected get_style_nodes(theme_json: Tree, selectors: Record<string, any> = {}, options: any = {}): any[] {
		const nodes: any[] = [];
		if (!isset(theme_json?.styles)) return nodes;
		nodes.push({ path: ['styles'], selector: WP_Theme_JSON.ROOT_BLOCK_SELECTOR });
		if (isset(theme_json.styles.elements)) {
			for (const [element, selector] of Object.entries(C.ELEMENTS) as [string, string][]) {
				if (!isset(theme_json.styles.elements[element])) continue;
				nodes.push({ path: ['styles', 'elements', element], selector });
				for (const pseudo of C.VALID_ELEMENT_PSEUDO_SELECTORS[element] ?? []) {
					if (isset(theme_json.styles.elements[element][pseudo])) nodes.push({ path: ['styles', 'elements', element], selector: WP_Theme_JSON.append_to_selector(selector, pseudo) });
				}
			}
		}
		if (!isset(theme_json.styles.blocks)) return nodes;
		const block_nodes = this.get_block_nodes(theme_json, selectors, options);
		// wp_filter_out_block_nodes: the block nodes are printed per block (wp_add_global_styles_for_blocks).
		return options.skip_block_nodes ? nodes.filter(n => !n.path.includes('blocks')) : [...nodes, ...block_nodes];
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_styles_block_nodes 7.2
	get_styles_block_nodes() { return this.get_block_nodes(this.theme_json); }

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::update_separator_declarations 7.2
	private static update_separator_declarations(declarations: Declaration[]) {
		let bg = '';
		let border = false, text = false;
		for (const d of declarations) {
			if (d.name === 'background-color' && !bg && isset(d.value)) bg = d.value;
			else if (d.name === 'border-color') border = true;
			else if (d.name === 'color') text = true;
			if (bg && border && text) break;
		}
		if (bg && !border && !text) declarations.push({ name: 'color', value: bg });
		return declarations;
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::update_paragraph_text_indent_selector 7.2
	private static update_paragraph_text_indent_selector(fd: Record<string, Declaration[]>, settings: Tree, block_name: string | null) {
		if (block_name !== 'core/paragraph') return fd;
		const setting = settings?.blocks?.['core/paragraph']?.typography?.textIndent ?? settings?.typography?.textIndent ?? 'subsequent';
		if (setting !== 'all') return fd;
		const old = '.wp-block-paragraph + .wp-block-paragraph';
		if (isset(fd[old])) { const d = fd[old]; delete fd[old]; fd['.wp-block-paragraph'] = d; }
		return fd;
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::update_button_width_declarations 7.2
	private update_button_width_declarations(fd: Record<string, Declaration[]>, settings: Tree) {
		if (!isset(fd['.wp-block-button'])) return fd;
		for (const d of fd['.wp-block-button']) {
			if (d.name !== 'width' || !isset(d.value)) continue;
			const value = d.value;
			let pct: number | null = null;
			if (typeof value === 'string' && value.endsWith('%')) pct = parseFloat(value);
			if (pct === null && typeof value === 'string' && value.startsWith('var(--wp--preset--dimension--')) {
				const slug = value.slice('var(--wp--preset--dimension--'.length, -1);
				const sizes = { ...(settings?.dimensions?.dimensionSizes ?? {}), ...(settings?.blocks?.['core/button']?.dimensions?.dimensionSizes ?? {}) };
				outer: for (const origin_sizes of Object.values(sizes) as any[]) {
					if (!is_array(origin_sizes)) continue;
					for (const p of Object.values(origin_sizes) as any[]) {
						if (isset(p?.slug) && p.slug === slug && isset(p.size)) {
							if (typeof p.size === 'string' && p.size.endsWith('%')) pct = parseFloat(p.size);
							break outer;
						}
					}
				}
			}
			if (pct === null) continue;
			d.value = `calc(${pct} * 1% - (var(--wp--style--block-gap, 0.5em) * (1 - ${pct} / 100)))`;
		}
		return fd;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_block_nodes 7.2
	protected get_block_nodes(theme_json: Tree, selectors: Record<string, any> = {}, options: any = {}): any[] {
		const nodes: any[] = [];
		if (!isset(theme_json?.styles?.blocks)) return nodes;
		const include_variations = options.include_block_style_variations ?? false;
		const paths_only = options.include_node_paths_only ?? false;
		const responsive = WP_Theme_JSON.get_viewport_media_queries(theme_json.settings?.viewport ?? null);
		const states = Object.keys(responsive);
		if (!paths_only) selectors = empty(selectors) ? this.get_blocks_metadata() : selectors;
		const blocks = theme_json.styles.blocks;
		for (const name of keys(blocks)) {
			const block = blocks[name];
			const node_path = ['styles', 'blocks', name];
			if (paths_only) {
				const variation_paths: any[] = [];
				if (include_variations && isset(block?.variations)) for (const v of keys(block.variations)) variation_paths.push({ path: [...node_path, 'variations', v] });
				nodes.push(variation_paths.length ? { path: node_path, variations: variation_paths } : { path: node_path });
			} else {
				const selector = selectors[name]?.selector ?? null;
				const duotone = selectors[name]?.duotone ?? null;
				const feature_selectors = selectors[name]?.selectors ?? null;
				const elements = selectors[name]?.elements ?? {};
				const variation_selectors: any[] = [];
				if (include_variations && isset(block?.variations)) {
					for (const v of keys(block.variations)) variation_selectors.push({ name: v, path: [...node_path, 'variations', v], selector: selectors[name]?.styleVariations?.[v] });
				}
				nodes.push({ name, path: node_path, selector, selectors: feature_selectors, elements, duotone, variations: variation_selectors, css: selector });
				for (const bp of states) {
					if (isset(block?.[bp])) nodes.push({ name, path: [...node_path, bp], media_query: responsive[bp], selector, selectors: feature_selectors, elements, variations: variation_selectors, css: selector });
				}
				for (const pseudo of (C.VALID_BLOCK_PSEUDO_SELECTORS[name] ?? []) as string[]) {
					const has_pseudo = isset(block?.[pseudo]);
					const has_responsive = states.some(bp => isset(block?.[bp]?.[pseudo]));
					if (!has_pseudo && !has_responsive) continue;
					const pseudo_features: Tree = {};
					for (const [feature, fs] of Object.entries(feature_selectors ?? {}) as [string, any][]) {
						if (is_array(fs)) {
							pseudo_features[feature] = {};
							for (const [sub, s] of Object.entries(fs)) pseudo_features[feature][sub] = WP_Theme_JSON.append_to_selector(s as string, pseudo);
						} else pseudo_features[feature] = WP_Theme_JSON.append_to_selector(fs, pseudo);
					}
					const pseudo_selector = WP_Theme_JSON.append_to_selector(selector, pseudo);
					if (has_pseudo) nodes.push({ name, path: [...node_path, pseudo], selector: pseudo_selector, selectors: pseudo_features, elements, duotone, variations: variation_selectors, css: pseudo_selector });
					for (const bp of states) {
						if (isset(block?.[bp]?.[pseudo])) nodes.push({ name, path: [...node_path, bp, pseudo], media_query: responsive[bp], selector: pseudo_selector, selectors: pseudo_features, elements, variations: variation_selectors, css: pseudo_selector });
					}
				}
				for (const custom of (C.VALID_BLOCK_CUSTOM_STATES[name] ?? []) as string[]) {
					if (!isset(block?.[custom]) || !isset(selectors[name]?.states?.[custom])) continue;
					const custom_selector = selectors[name].states[custom];
					nodes.push({ name, path: [...node_path, custom], selector: custom_selector, selectors: feature_selectors, elements, duotone, variations: variation_selectors, css: custom_selector });
					for (const pseudo of (C.VALID_BLOCK_PSEUDO_SELECTORS[name] ?? []) as string[]) {
						if (!isset(block?.[custom]?.[pseudo])) continue;
						const compound = WP_Theme_JSON.append_to_selector(custom_selector, pseudo);
						nodes.push({ name, path: [...node_path, custom, pseudo], selector: compound, selectors: feature_selectors, elements, duotone, variations: variation_selectors, css: compound });
					}
				}
			}
			// The block's elements.
			const block_node = block ?? {};
			let element_names = keys(block_node.elements);
			for (const bp of states) element_names = [...element_names, ...keys(block_node[bp]?.elements)];
			element_names = unique(element_names);
			for (const element of element_names) {
				const element_path = [...node_path, 'elements', element];
				if (paths_only) {
					if (isset(block_node.elements?.[element])) nodes.push({ path: element_path });
					continue;
				}
				if (!isset(selectors[name]?.elements?.[element])) continue;
				const element_selector = selectors[name].elements[element];
				if (isset(block_node.elements?.[element])) nodes.push({ path: element_path, selector: element_selector });
				for (const bp of states) {
					if (isset(block_node[bp]?.elements?.[element])) nodes.push({ path: [...node_path, bp, 'elements', element], selector: element_selector, media_query: responsive[bp] });
				}
				for (const pseudo of (C.VALID_ELEMENT_PSEUDO_SELECTORS[element] ?? []) as string[]) {
					if (isset(block_node.elements?.[element]?.[pseudo])) nodes.push({ path: element_path, selector: WP_Theme_JSON.append_to_selector(element_selector, pseudo) });
					for (const bp of states) {
						if (isset(block_node[bp]?.elements?.[element]?.[pseudo])) nodes.push({ path: [...node_path, bp, 'elements', element], selector: WP_Theme_JSON.append_to_selector(element_selector, pseudo), media_query: responsive[bp] });
					}
				}
			}
		}
		return nodes;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_style_state_keys 7.2
	private static get_style_state_keys(settings: Tree): string[] {
		let k = Object.keys(WP_Theme_JSON.get_viewport_media_queries(settings?.viewport ?? null));
		for (const p of Object.values(C.VALID_BLOCK_PSEUDO_SELECTORS) as string[][]) k = [...k, ...p];
		for (const p of Object.values(C.VALID_ELEMENT_PSEUDO_SELECTORS) as string[][]) k = [...k, ...p];
		for (const p of Object.values(C.VALID_BLOCK_CUSTOM_STATES) as string[][]) k = [...k, ...p];
		return unique(k);
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_state_base_styles 7.2
	private static get_state_base_styles(path: string[], tree: Tree, settings: Tree): Tree[] {
		const state_keys = WP_Theme_JSON.get_style_state_keys(settings);
		const base_path: (string | undefined)[] = [...path];
		const out: Tree[] = [];
		for (let i = path.length - 1; i >= 0; i--) {
			if (!state_keys.includes(path[i])) continue;
			base_path[i] = undefined;
			const layer = _wp_array_get(tree, base_path.filter(p => p !== undefined) as string[]);
			if (is_array(layer)) out.push(layer);
		}
		return out;
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_state_declarations_with_text_clip_escapes 7.2
	private static get_state_declarations_with_text_clip_escapes(declarations: Declaration[], state_style: Tree, base_styles: Tree[]) {
		let base_clip = '';
		for (const b of base_styles) {
			if (!empty(b?.background?.backgroundClip)) { base_clip = typeof b.background.backgroundClip === 'string' ? b.background.backgroundClip : ''; break; }
		}
		if (base_clip !== 'text') return declarations;
		for (const [name, value] of Object.entries({ ...wp_get_state_text_clip_escape(state_style, base_clip), ...wp_get_state_text_fill_reset(state_style) })) declarations.push({ name, value });
		return declarations;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_styles_for_block 7.2
	get_styles_for_block(block_metadata: any): string {
		const node = clone(_wp_array_get(this.theme_json, block_metadata.path, {}));
		const use_root_padding = this.theme_json.settings?.useRootPaddingAwareAlignments === true;
		const selector: string = block_metadata.selector;
		const settings = this.theme_json.settings ?? {};
		let fd = this.get_feature_declarations_for_node(block_metadata, node);
		const is_root = selector === WP_Theme_JSON.ROOT_BLOCK_SELECTOR;
		const media_query = block_metadata.media_query ?? null;
		const responsive = WP_Theme_JSON.get_viewport_media_queries(settings.viewport ?? null);
		let css_feature_selector: any = block_metadata.selectors?.css ?? null;
		if (is_array(css_feature_selector)) css_feature_selector = css_feature_selector.root ?? null;
		if (typeof css_feature_selector !== 'string') css_feature_selector = null;
		let block_name: string | null = block_metadata.name ?? null;
		fd = WP_Theme_JSON.update_paragraph_text_indent_selector(fd, settings, block_name);
		const block_elements = block_metadata.elements ?? {};
		fd = this.update_button_width_declarations(fd, settings);

		const variation_declarations: Record<string, Declaration[]> = {};
		const variation_custom_css: Record<string, string> = {};
		const variation_responsive_css: Record<string, string> = {};
		const variation_responsive_pseudo_css: Record<string, string> = {};
		const variation_layout: Record<string, { metadata: any; node: Tree }> = {};
		if (!media_query && !empty(block_metadata.variations)) {
			for (const variation of block_metadata.variations) {
				const vnode = clone(_wp_array_get(this.theme_json, variation.path, {}));
				let vd = this.get_feature_declarations_for_node(block_metadata, vnode);
				vd = WP_Theme_JSON.update_paragraph_text_indent_selector(vd, settings, block_name);
				vd = this.update_button_width_declarations(vd, settings);
				for (const [current, decl] of Object.entries(vd)) variation_declarations[WP_Theme_JSON.get_block_style_variation_feature_selector(variation, current)] = decl;
				variation_declarations[variation.selector] = this.compute_style_properties(vnode, settings, null, this.theme_json);
				if (isset(block_metadata.name)) block_name = block_metadata.name;
				else if (block_metadata.path.includes('blocks') && block_metadata.path.length >= 3) block_name = block_metadata.path[2] ?? null;
				else block_name = null;
				Object.assign(variation_declarations, this.process_pseudo_selectors(vnode, variation.selector, settings, block_name, block_metadata, variation));
				const variation_css_selector = css_feature_selector !== null ? WP_Theme_JSON.get_block_style_variation_feature_selector(variation, css_feature_selector) : variation.selector;
				if (isset(vnode.css)) variation_custom_css[variation.selector] = WP_Theme_JSON.process_blocks_custom_css(vnode.css, variation_css_selector);
				if (isset(vnode.spacing?.blockGap)) {
					variation_layout[variation.selector] = { metadata: { ...variation, selector: variation.selector + block_metadata.css, name: block_name }, node: vnode };
				}
				let rcss = '', rpcss = '';
				for (const bp of Object.keys(responsive)) {
					if (!isset(vnode[bp])) continue;
					const bnode = vnode[bp];
					const media = responsive[bp];
					let bfd = this.get_feature_declarations_for_node(block_metadata, bnode);
					bfd = WP_Theme_JSON.update_paragraph_text_indent_selector(bfd, settings, block_name);
					bfd = this.update_button_width_declarations(bfd, settings);
					for (const [fs, decl] of Object.entries(bfd)) {
						rcss += `${media}{${WP_Theme_JSON.to_ruleset(`:root :where(${WP_Theme_JSON.get_block_style_variation_feature_selector(variation, fs)})`, decl)}}`;
					}
					let bd = this.compute_style_properties(bnode, settings, null, this.theme_json);
					bd = WP_Theme_JSON.get_state_declarations_with_text_clip_escapes(bd, bnode, [vnode, node]);
					if (!empty(bd)) rcss += `${media}{${WP_Theme_JSON.to_ruleset(`:root :where(${variation.selector})`, bd)}}`;
					for (const [ps, pd] of Object.entries(this.process_pseudo_selectors(bnode, variation.selector, settings, block_name, block_metadata, variation))) {
						if (empty(pd)) continue;
						rpcss += `${media}{${WP_Theme_JSON.to_ruleset(`:root :where(${ps})`, pd)}}`;
					}
					if (isset(bnode.css)) rcss += `${media}{${WP_Theme_JSON.process_blocks_custom_css(bnode.css, variation_css_selector)}}`;
					if (isset(bnode.spacing?.blockGap)) rcss += this.get_layout_styles({ ...variation, selector: variation.selector + block_metadata.css, name: block_name }, { node: bnode, media_query: media });
					if (isset(bnode.elements) && !empty(block_elements)) {
						for (const [element, enode] of Object.entries(bnode.elements) as [string, any][]) {
							if (!isset(block_elements[element])) continue;
							const vsel = WP_Theme_JSON.get_block_style_variation_feature_selector(variation, block_elements[element]);
							const ed = this.compute_style_properties(enode, settings, null, this.theme_json);
							if (!empty(ed)) rcss += `${media}{${WP_Theme_JSON.to_ruleset(`:root :where(${vsel})`, ed)}}`;
							if (isset(enode.css)) rcss += `${media}{${WP_Theme_JSON.process_blocks_custom_css(enode.css, vsel)}}`;
							for (const pseudo of (C.VALID_ELEMENT_PSEUDO_SELECTORS[element] ?? []) as string[]) {
								if (!isset(enode[pseudo])) continue;
								const pd = this.compute_style_properties(enode[pseudo], settings, null, this.theme_json);
								if (empty(pd)) continue;
								rpcss += `${media}{${WP_Theme_JSON.to_ruleset(WP_Theme_JSON.get_pseudo_rule_selector(vsel, pseudo), pd)}}`;
							}
						}
					}
				}
				if (!empty(rcss)) variation_responsive_css[variation.selector] = rcss;
				if (!empty(rpcss)) variation_responsive_pseudo_css[variation.selector] = rpcss;
			}
		}

		// Elements, and their pseudo selectors (link:hover).
		const is_element = block_metadata.path.includes('elements');
		const current_element: string | null = is_element ? block_metadata.path[block_metadata.path.length - 1] : null;
		const allowed: string[] = current_element !== null ? C.VALID_ELEMENT_PSEUDO_SELECTORS[current_element] ?? [] : [];
		const escape = (s: string) => s.replace(/[.\\+*?[^\]$(){}=!<>|:\-#/]/g, '\\$&');
		const pseudo_selector: string | null = allowed.filter(p => new RegExp(`${escape(p)}(?!-)`).test(selector))[0] ?? null;
		const base_styles = WP_Theme_JSON.get_state_base_styles(block_metadata.path ?? [], this.theme_json, settings);
		let declarations: Declaration[];
		if (pseudo_selector && isset(node[pseudo_selector]) && current_element && allowed.includes(pseudo_selector)) {
			declarations = this.compute_style_properties(node[pseudo_selector], settings, null, this.theme_json, selector, use_root_padding);
			declarations = WP_Theme_JSON.get_state_declarations_with_text_clip_escapes(declarations, node[pseudo_selector], [node, ...base_styles]);
		} else {
			declarations = this.compute_style_properties(node, settings, null, this.theme_json, selector, use_root_padding);
			declarations = WP_Theme_JSON.get_state_declarations_with_text_clip_escapes(declarations, node, base_styles);
		}
		let rules = '';
		const duotone: Declaration[] = [];
		let root_min_height = false;
		declarations = declarations.filter(d => {
			if (is_root && (d.name === 'background-image' || d.name === 'background')) root_min_height = true;
			if (d.name === 'filter') { if (d.value !== 'unset') duotone.push(d); return false; }
			return true;
		});
		if (root_min_height) rules += WP_Theme_JSON.to_ruleset('html', [{ name: 'min-height', value: 'calc(100% - var(--wp-admin--admin-bar--height, 0px))' }]);
		if (selector === '.wp-block-separator') declarations = WP_Theme_JSON.update_separator_declarations(declarations);
		const element_only = is_root || (!!current_element && isset(C.ELEMENTS[current_element]) && !isset(C.__EXPERIMENTAL_ELEMENT_CLASS_NAMES[current_element]) && C.ELEMENTS[current_element] === selector);
		const general = WP_Theme_JSON.is_pseudo_element(pseudo_selector)
			? WP_Theme_JSON.get_pseudo_rule_selector(selector.replaceAll(pseudo_selector!, ''), pseudo_selector!)
			: element_only ? selector : `:root :where(${selector})`;
		rules += WP_Theme_JSON.to_ruleset(general, declarations);
		if (isset(block_metadata.duotone) && !empty(duotone)) rules += WP_Theme_JSON.to_ruleset(block_metadata.duotone, duotone);
		if (!is_root && !empty(block_metadata.name)) rules += this.get_layout_styles(block_metadata);
		for (const [fs, d] of Object.entries(fd)) rules += WP_Theme_JSON.to_ruleset(`:root :where(${fs})`, d);
		for (const [vs, d] of Object.entries(variation_declarations)) {
			rules += WP_Theme_JSON.to_ruleset(`:root :where(${vs})`, d);
			if (isset(variation_layout[vs])) rules += this.get_layout_styles(variation_layout[vs].metadata, { node: variation_layout[vs].node });
			if (isset(variation_custom_css[vs])) rules += variation_custom_css[vs];
			if (isset(variation_responsive_css[vs])) rules += variation_responsive_css[vs];
		}
		for (const c of Object.values(variation_responsive_pseudo_css)) rules += c;
		if (isset(node.css) && !is_root) rules += WP_Theme_JSON.process_blocks_custom_css(node.css, css_feature_selector ?? selector);
		if (media_query && !empty(rules)) rules = `${media_query}{${rules}}`;
		return rules;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_root_layout_rules 7.2
	get_root_layout_rules(selector: string, block_metadata: any, options: any = {}): string {
		let css = '';
		const settings = this.theme_json.settings ?? {};
		const use_root_padding = settings.useRootPaddingAwareAlignments === true;
		if (isset(settings.layout?.contentSize) || isset(settings.layout?.wideSize)) {
			let content = settings.layout.contentSize ?? settings.layout.wideSize;
			content = WP_Theme_JSON.is_safe_css_declaration('max-width', content) ? content : 'initial';
			let wide = settings.layout.wideSize ?? settings.layout.contentSize;
			wide = WP_Theme_JSON.is_safe_css_declaration('max-width', wide) ? wide : 'initial';
			css += `:root { --wp--style--global--content-size: ${content};--wp--style--global--wide-size: ${wide}; }`;
		}
		css += ':where(body) { margin: 0; }';
		if (use_root_padding) {
			css += '.wp-site-blocks { padding-top: var(--wp--style--root--padding-top); padding-bottom: var(--wp--style--root--padding-bottom); }';
			css += '.has-global-padding { padding-right: var(--wp--style--root--padding-right); padding-left: var(--wp--style--root--padding-left); }';
			css += '.has-global-padding > .alignfull { margin-right: calc(var(--wp--style--root--padding-right) * -1); margin-left: calc(var(--wp--style--root--padding-left) * -1); }';
			css += '.has-global-padding :where(:not(.alignfull.is-layout-flow) > .has-global-padding:not(.wp-block-block, .alignfull)) { padding-right: 0; padding-left: 0; }';
			css += '.has-global-padding :where(:not(.alignfull.is-layout-flow) > .has-global-padding:not(.wp-block-block, .alignfull)) > .alignfull { margin-left: 0; margin-right: 0; }';
		}
		if (empty(options.base_layout_styles)) {
			css += '.wp-site-blocks > .alignleft { float: left; margin-right: 2em; }';
			css += '.wp-site-blocks > .alignright { float: right; margin-left: 2em; }';
			css += '.wp-site-blocks > .aligncenter { justify-content: center; margin-left: auto; margin-right: auto; }';
		}
		if (isset(settings.spacing?.blockGap)) {
			const gap = WP_Theme_JSON.get_property_value(this.theme_json, ['styles', 'spacing', 'blockGap']);
			css += `:where(.wp-site-blocks) > * { margin-block-start: ${gap}; margin-block-end: 0; }`;
			css += ':where(.wp-site-blocks) > :first-child { margin-block-start: 0; }';
			css += ':where(.wp-site-blocks) > :last-child { margin-block-end: 0; }';
			css += `:root { --wp--style--block-gap: ${gap}; }`;
		}
		css += this.get_layout_styles(block_metadata, options);
		return css;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::merge 7.2
	merge(incoming: WP_Theme_JSON) {
		const incoming_data = clone(incoming.get_raw_data());
		this.theme_json = array_replace_recursive(this.theme_json, incoming_data);
		// The spacing sizes of a scale merge per origin.
		let flattened_scale: Tree = {};
		for (const origin of C.VALID_ORIGINS) {
			const scale_path = ['settings', 'spacing', 'spacingScale', origin];
			const base_scale = _wp_array_get(this.theme_json, scale_path, {});
			if (is_array(base_scale)) flattened_scale = { ...flattened_scale, ...base_scale };
			const scale = _wp_array_get(incoming_data, scale_path, null);
			if (!is_array(scale)) continue;
			flattened_scale = { ...flattened_scale, ...scale };
			const sizes_path = ['settings', 'spacing', 'spacingSizes', origin];
			const sizes = _wp_array_get(incoming_data, sizes_path, []);
			_wp_array_set(incoming_data, sizes_path, WP_Theme_JSON.merge_spacing_sizes(WP_Theme_JSON.compute_spacing_sizes(flattened_scale), sizes));
		}
		// Some leaves are replaced, not merged: the presets (which the theme may also filter) and the units.
		const slugs_global = WP_Theme_JSON.get_default_slugs(this.theme_json, ['settings']);
		for (const node of WP_Theme_JSON.get_setting_nodes(incoming_data)) {
			const units_path = [...node.path, 'spacing', 'units'];
			const units = _wp_array_get(incoming_data, units_path, null);
			if (isset(units)) _wp_array_set(this.theme_json, units_path, units);
			for (const meta of C.PRESETS_METADATA) {
				let prevent = meta.prevent_override;
				if (is_array(prevent)) {
					const global = _wp_array_get(this.theme_json, ['settings', ...prevent], null);
					prevent = _wp_array_get(this.theme_json, [...node.path, ...prevent], global);
				}
				for (const origin of C.VALID_ORIGINS) {
					const base_path = [...node.path, ...meta.path];
					const path = [...base_path, origin];
					let content = _wp_array_get(incoming_data, path, null);
					if (!isset(content)) continue;
					if (origin === 'theme' && meta.use_default_names) {
						content = Object.values(content).map((item: any) => {
							if (isset(item?.name)) return item;
							const name = this.get_name_from_defaults(item.slug, base_path);
							return name !== null ? { ...item, name } : item;
						});
					}
					if (origin === 'theme' && prevent && !empty(prevent)) {
						const slugs_node = WP_Theme_JSON.get_default_slugs(this.theme_json, node.path);
						const preset_global = _wp_array_get(slugs_global, meta.path, []);
						const preset_node = _wp_array_get(slugs_node, meta.path, []);
						content = WP_Theme_JSON.filter_slugs(content, [...preset_global, ...preset_node]);
					}
					_wp_array_set(this.theme_json, path, content);
				}
			}
		}
		// Background images are replaced, not merged.
		const style_nodes = [...this.get_block_nodes(this.theme_json, {}, { include_node_paths_only: true }), { path: ['styles'] }];
		for (const node of style_nodes) {
			const path = [...node.path, ...C.PROPERTIES_METADATA['background-image']];
			const content = _wp_array_get(incoming_data, path, null);
			if (isset(content)) _wp_array_set(this.theme_json, path, content);
		}
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_default_slugs 7.2
	static get_default_slugs(data: Tree, node_path: string[]) {
		const slugs: Tree = {};
		for (const meta of C.PRESETS_METADATA) {
			const preset = _wp_array_get(data, [...node_path, ...meta.path, 'default'], null);
			if (!isset(preset)) continue;
			_wp_array_set(slugs, meta.path, (Object.values(preset) as any[]).filter(i => isset(i?.slug)).map(i => i.slug));
		}
		return slugs;
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_name_from_defaults 7.2
	protected get_name_from_defaults(slug: string, base_path: string[]) {
		const defaults = _wp_array_get(this.theme_json, [...base_path, 'default'], null);
		if (empty(defaults)) return null;
		for (const item of Object.values(defaults) as any[]) if (slug === item.slug) return item.name;
		return null;
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::filter_slugs 7.2
	static filter_slugs(node: any, slugs: string[]) {
		if (empty(slugs)) return node;
		return (Object.values(node) as any[]).filter(v => isset(v?.slug) && !slugs.includes(v.slug));
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::is_safe_css_declaration 7.2
	static is_safe_css_declaration(name: string, value: unknown) {
		return esc_html(safecss_filter_attr(`${name}: ${value}`)).trim() !== '';
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_raw_data 7.2
	get_raw_data() { return this.theme_json; }

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_from_editor_settings 7.2
	static get_from_editor_settings(settings: Tree): Tree {
		const t: Tree = { version: C.LATEST_SCHEMA, settings: {} };
		const set = (path: string[], v: unknown) => _wp_array_set(t.settings, path, v);
		if (isset(settings.disableCustomColors)) set(['color', 'custom'], !settings.disableCustomColors);
		if (isset(settings.disableCustomGradients)) set(['color', 'customGradient'], !settings.disableCustomGradients);
		if (isset(settings.disableCustomFontSizes)) set(['typography', 'customFontSize'], !settings.disableCustomFontSizes);
		if (isset(settings.enableCustomLineHeight)) set(['typography', 'lineHeight'], settings.enableCustomLineHeight);
		if (isset(settings.enableCustomUnits)) set(['spacing', 'units'], settings.enableCustomUnits === true ? ['px', 'em', 'rem', 'vh', 'vw', '%'] : settings.enableCustomUnits);
		if (isset(settings.colors)) set(['color', 'palette'], settings.colors);
		if (isset(settings.gradients)) set(['color', 'gradients'], settings.gradients);
		if (isset(settings.fontSizes)) set(['typography', 'fontSizes'], (Object.values(settings.fontSizes) as any[]).map(f => (is_numeric(f.size) ? { ...f, size: `${f.size}px` } : f)));
		if (isset(settings.enableCustomSpacing)) set(['spacing', 'padding'], settings.enableCustomSpacing);
		if (isset(settings.spacingSizes)) set(['spacing', 'spacingSizes'], settings.spacingSizes);
		return t;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_patterns 7.2
	get_patterns(): string[] { return is_array(this.theme_json.patterns) ? Object.values(this.theme_json.patterns) as string[] : []; }

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_data 7.2
	get_data(): Tree {
		let output = clone(this.theme_json);
		const nodes = WP_Theme_JSON.get_setting_nodes(output);
		// Presets flatten to one list, the user's (custom) last.
		for (const node of nodes) {
			for (const meta of C.PRESETS_METADATA) {
				const path = [...node.path, ...meta.path];
				const preset = _wp_array_get(output, path, null);
				if (preset === null) continue;
				const items = new Map<string, any>();
				for (const origin of ['theme', 'custom']) {
					if (!isset(preset[origin])) continue;
					for (const item of Object.values(preset[origin]) as any[]) {
						const { slug, ...rest } = item;
						items.set(String(slug), rest);
					}
				}
				_wp_array_set(output, path, [...items].map(([slug, v]) => ({ slug, ...v })));
			}
		}
		// All the appearance tools set: appearanceTools: true.
		for (const node of nodes) {
			const all_set = C.APPEARANCE_TOOLS_OPT_INS.every((p: string[]) => _wp_array_get(output, [...node.path, ...p], 'unset prop') !== 'unset prop');
			if (!all_set) continue;
			_wp_array_set(output, [...node.path, 'appearanceTools'], true);
			for (const p of C.APPEARANCE_TOOLS_OPT_INS as string[][]) {
				if (_wp_array_get(output, [...node.path, ...p], 'unset prop') !== true) continue;
				if (node.path.length === 1 && node.path[0] === 'settings') {
					delete output.settings[p[0]][p[1]];
					if (empty(output.settings[p[0]])) delete output.settings[p[0]];
				} else if (node.path.length === 3 && node.path[0] === 'settings' && node.path[1] === 'blocks') {
					const b = output.settings.blocks[node.path[2]];
					delete b[p[0]][p[1]];
					if (empty(b[p[0]])) delete b[p[0]];
				}
			}
		}
		output = wp_recursive_ksort(output);
		return output;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::merge_spacing_sizes 7.2
	private static merge_spacing_sizes(base: any, incoming: any): any[] {
		if (empty(base)) return incoming;
		const merged = new Map<string, any>();
		for (const item of [...Object.values(base), ...Object.values(incoming ?? {})] as any[]) merged.set(String(item.slug), item);
		// ksort( SORT_NUMERIC )
		return [...merged].sort(([a], [b]) => (parseFloat(a) || 0) - (parseFloat(b) || 0)).map(([, v]) => v);
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::compute_spacing_sizes 7.2
	private static compute_spacing_sizes(scale: any): any[] {
		if (!isset(scale?.steps) || !is_numeric(scale.steps) || scale.steps === 0 || !isset(scale.mediumStep) || !is_numeric(scale.mediumStep)
			|| !isset(scale.unit) || typeof scale.unit !== 'string' || !isset(scale.operator) || (scale.operator !== '+' && scale.operator !== '*')
			|| !isset(scale.increment) || !is_numeric(scale.increment)) return [];
		const unit = scale.unit === '%' ? '%' : sanitize_title(scale.unit);
		const steps = Number(scale.steps), medium = Number(scale.mediumStep), inc = Number(scale.increment);
		let step = medium;
		const mid = php_round(steps / 2, 0);
		let x_small: number | null = null;
		let below: any[] = [];
		let slug = 40, remainder = 0;
		for (let count = mid - 1; steps > 1 && slug > 0 && count > 0; count--) {
			if (scale.operator === '+') step -= inc;
			else if (inc > 1) step /= inc;
			else step *= inc;
			if (step <= 0) { remainder = count; break; }
			below.push({ name: count === mid - 1 ? 'Small' : `${x_small ?? ''}X-Small`, slug: String(slug), size: `${php_round(step, 2)}${unit}` });
			if (count === mid - 2) x_small = 2;
			if (count < mid - 2) x_small = (x_small ?? 0) + 1;
			slug -= 10;
		}
		below = below.reverse();
		below.push({ name: 'Medium', slug: '50', size: `${scale.mediumStep}${unit}` });
		step = medium;
		let x_large: number | null = null;
		const above: any[] = [];
		slug = 60;
		const steps_above = (steps - mid) + remainder;
		for (let count = 0; count < steps_above; count++) {
			step = scale.operator === '+' ? step + inc : (inc >= 1 ? step * inc : step / inc);
			above.push({ name: count === 0 ? 'Large' : `${x_large ?? ''}X-Large`, slug: String(slug), size: `${php_round(step, 2)}${unit}` });
			if (count === 1) x_large = 2;
			if (count > 1) x_large = (x_large ?? 0) + 1;
			slug += 10;
		}
		return [...below, ...above];
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::convert_custom_properties 7.2
	private static convert_custom_properties(value: string) {
		if (!value.startsWith('var:')) return value;
		const parts = value.slice(4).split('|');
		if (parts.length === 3 && parts[0] === 'preset') parts[2] = _wp_to_kebab_case(parts[2]);
		return `var(--wp--${parts.join('--')})`;
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::resolve_custom_css_format 7.2
	private static resolve_custom_css_format(tree: Tree): Tree {
		for (const k of Object.keys(tree)) {
			const v = tree[k];
			if (typeof v === 'string' && v.startsWith('var:')) tree[k] = WP_Theme_JSON.convert_custom_properties(v);
			else if (is_array(v)) tree[k] = WP_Theme_JSON.resolve_custom_css_format(v);
		}
		return tree;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_block_selectors 7.2
	static get_block_selectors(t: WP_Block_Type, root: string): Tree {
		if (!empty(t.selectors)) return t.selectors;
		const out: Tree = { root };
		for (const [key, feature] of Object.entries(C.BLOCK_SUPPORT_FEATURE_LEVEL_SELECTORS) as [string, string][]) {
			const s = wp_get_block_css_selector(t, key);
			if (s !== null) out[feature] = { root: s };
		}
		return out;
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_block_element_selectors 7.2
	static get_block_element_selectors(root: string): Record<string, string> {
		const block_selectors = root.split(',');
		const out: Record<string, string> = {};
		for (const [name, el] of Object.entries(C.ELEMENTS) as [string, string][]) {
			let sel: string[] = [];
			for (const s of block_selectors) {
				if (s === el) { sel = [el]; break; }
				sel.push(WP_Theme_JSON.prepend_to_selector(el, `${s} `));
			}
			out[name] = sel.join(',');
		}
		return out;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_feature_declarations_for_node 7.2 (node is changed in place, as PHP's &$node)
	protected get_feature_declarations_for_node(metadata: any, node: Tree): Record<string, Declaration[]> {
		const out: Record<string, Declaration[]> = {};
		if (!isset(metadata.selectors)) return out;
		const settings = this.theme_json.settings ?? {};
		const add = (s: string, d: Declaration[]) => { out[s] = isset(out[s]) ? [...out[s], ...d] : d; };
		for (const [feature, fs] of Object.entries(metadata.selectors) as [string, any][]) {
			if (feature === 'root' || feature === 'css' || empty(node?.[feature])) continue;
			if (is_array(fs) && is_array(node[feature])) {
				const styles = { ...node[feature] };
				for (const [sub, sub_selector] of Object.entries(fs) as [string, string][]) {
					if (sub === 'root' || empty(styles[sub])) continue;
					add(sub_selector, this.compute_style_properties({ [feature]: { [sub]: styles[sub] } }, settings, null, this.theme_json));
					delete styles[sub];
				}
				node[feature] = styles;
			}
			if (typeof fs === 'string' || (isset(fs?.root) && fs.root)) {
				const s = typeof fs === 'string' ? fs : fs.root;
				add(s, this.compute_style_properties({ [feature]: node[feature] }, settings, null, this.theme_json));
				delete node[feature];
			}
		}
		return out;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::convert_variables_to_value 7.2
	private static convert_variables_to_value(styles: Tree, values: Record<string, string>): Tree {
		if (!is_array(styles)) return styles;
		for (const k of Object.keys(styles)) {
			const style = styles[k];
			if (empty(style)) continue;
			if (is_array(style)) { styles[k] = WP_Theme_JSON.convert_variables_to_value(style, values); continue; }
			if (typeof style === 'string' && style.includes('var(')) {
				let resolved = style;
				for (const m of style.matchAll(/var\(([^),]+)?,?\s?(\S+)?\)/g)) {
					const key = `var(${m[1] ?? ''})`, rule = m[0], fallback = m[2] ?? '';
					resolved = resolved.replaceAll(rule, values[key] ?? rule);
					if (fallback) resolved = resolved.replaceAll(fallback, values[fallback] ?? fallback);
				}
				styles[k] = resolved;
			}
		}
		return styles;
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::resolve_variables 7.2
	static resolve_variables(theme_json: WP_Theme_JSON): WP_Theme_JSON {
		const settings = theme_json.get_settings();
		const styles = clone(theme_json.get_raw_data().styles);
		const vars: Record<string, string> = {};
		for (const d of [...theme_json.compute_preset_vars(settings, C.VALID_ORIGINS), ...WP_Theme_JSON.compute_theme_vars(settings)]) vars[`var(${d.name})`] = d.value;
		theme_json.theme_json.styles = WP_Theme_JSON.convert_variables_to_value(styles, vars);
		return theme_json;
	}

	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_block_style_variation_selector 7.2
	static get_block_style_variation_selector(name: string, block_selector: string) {
		const cls = `.is-style-${name}`;
		if (!block_selector) return cls;
		return WP_Theme_JSON.split_selector_list(block_selector).map(part => part.replace(/[^\s:]+/, m => m + cls)).join(', ');
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_block_style_variation_feature_selector 7.2
	static get_block_style_variation_feature_selector(style_variation: any, feature_selector: string) {
		const path = style_variation.path ?? [];
		const name = style_variation.name ?? (Array.isArray(path) ? path[path.length - 1] : null);
		if (!name) return style_variation.selector ?? feature_selector;
		const prefix = `.is-style-${name} `;
		const parts = WP_Theme_JSON.split_selector_list(feature_selector).map(s => (s.startsWith(prefix) ? s.slice(prefix.length) : s));
		return WP_Theme_JSON.get_block_style_variation_selector(name, parts.join(', '));
	}
	// @ports wp-includes/class-wp-theme-json.php WP_Theme_JSON::get_valid_block_style_variations 7.2
	static get_valid_block_style_variations(blocks_metadata: Record<string, any>): Record<string, string[]> {
		const out: Record<string, string[]> = {};
		for (const [name, meta] of Object.entries(blocks_metadata)) if (isset(meta.styleVariations)) out[name] = Object.keys(meta.styleVariations);
		return out;
	}
}

// @ports wp-includes/blocks.php block_has_support 7.2
function has_support(t: WP_Block_Type | null, path: string[]) {
	if (!t) return false;
	const v = _wp_array_get(t.supports, path, false);
	return v === true || (is_array(v) ? !empty(v) : !empty(v));
}

// @ports wp-includes/global-styles-and-settings.php wp_get_block_css_selector 7.2
export function wp_get_block_css_selector(block_type: WP_Block_Type, target: string | string[] = 'root', fallback = false): string | null {
	const t = block_type as any;
	if (empty(target)) return null;
	const has_selectors = !empty(t.selectors);
	let root: string;
	if (has_selectors && isset((t.selectors as any).root)) root = (t.selectors as any).root;
	else if (typeof t.supports?.__experimentalSelector === 'string') root = t.supports.__experimentalSelector;
	else root = `.wp-block-${t.name.replace('core/', '').replaceAll('/', '-')}`;
	if (target === 'root') return root;
	const path = typeof target === 'string' ? target.split('.') : target;
	if (path.length === 1) {
		const fallback_selector = fallback ? root : null;
		if (has_selectors) {
			const f = _wp_array_get(t.selectors, [path[0], 'root'], null);
			if (f) return f;
			const g = _wp_array_get(t.selectors, path, null);
			return typeof g === 'string' ? g : fallback_selector;
		}
		const f = _wp_array_get(t.supports, [path[0], '__experimentalSelector'], null);
		if (f === null) return fallback_selector;
		return WP_Theme_JSON.scope_selector(root, f);
	}
	const sub = has_selectors ? _wp_array_get(t.selectors, path, null) : null;
	if (sub) return sub;
	if (fallback) return wp_get_block_css_selector(t, path[0], fallback);
	return null;
}

// @ports wp-includes/block-supports/states.php wp_state_paints_own_background 7.2
const wp_state_paints_own_background = (s: Tree) => !empty(s?.background?.gradient) || !empty(s?.background?.backgroundImage) || !empty(s?.color?.gradient);
const CLIP = ['border-box', 'padding-box', 'content-box', 'text'];
// @ports wp-includes/block-supports/states.php wp_get_state_text_clip_escape 7.2
export function wp_get_state_text_clip_escape(state: Tree, base_clip: string): Record<string, string> {
	let clip = state?.background?.backgroundClip ?? '';
	if (!CLIP.includes(clip)) clip = '';
	if (empty(clip) || clip === 'text' || base_clip !== 'text' || wp_state_paints_own_background(state)) return {};
	return { 'background-image': 'unset' };
}
// @ports wp-includes/block-supports/states.php wp_get_state_text_fill_reset 7.2
export function wp_get_state_text_fill_reset(state: Tree): Record<string, string> {
	let clip = state?.background?.backgroundClip ?? '';
	if (!CLIP.includes(clip)) clip = '';
	if (!empty(clip) || empty(state?.color?.text) || wp_state_paints_own_background(state)) return {};
	return { '-webkit-text-fill-color': 'currentColor' };
}
