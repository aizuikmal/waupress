// ← wp-includes/class-wp-block-type-registry.php, class-wp-block-type.php
// Every block type WordPress registers: attributes, supports and context from the editor dump
// (block-editor.json), assets from the front-end dump (front-end.json). A block is dynamic when we
// have its render callback (src/wp-includes/blocks/), as in WordPress.
import editor from './block-editor.json' with { type: 'json' };
import front from './front-end.json' with { type: 'json' };
import type { WP } from '../wp-settings';
import type { BlockAttrs } from './class-wp-block-parser';
import type { WP_Block } from './class-wp-block';
import { _wp_array_get } from './functions';

type Schema = { type?: string | string[]; enum?: unknown[]; default?: unknown; source?: string; selector?: string; attribute?: string };
export type RenderCallback = (wp: WP, attributes: BlockAttrs, content: string, block: WP_Block) => string | Promise<string>;
export type WP_Block_Type = {
	name: string;
	attributes: Record<string, Schema>;
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	supports: Record<string, any>;
	uses_context: string[];
	provides_context: Record<string, string>;
	selectors: Record<string, unknown>;
	styles: { name: string; label?: string; isDefault?: boolean }[];
	style_handles: string[];
	view_style_handles: string[];
	script_handles: string[];
	view_script_handles: string[];
	view_script_module_ids: string[];
	render_callback?: RenderCallback;
	skip_inner_blocks?: boolean;
};
type EditorBlock = { attributes?: Record<string, Schema>; supports?: Record<string, unknown>; usesContext?: string[]; providesContext?: Record<string, string>; selectors?: Record<string, unknown>; styles?: WP_Block_Type['styles'] };
type FrontBlock = { style_handles: string[]; view_style_handles: string[]; script_handles: string[]; view_script_handles: string[]; view_script_module_ids: string[] };

const TYPES = new Map<string, WP_Block_Type>();
for (const [name, b] of Object.entries((editor as unknown as { blocks: Record<string, EditorBlock> }).blocks)) {
	const f = (front as unknown as { block_types: Record<string, FrontBlock> }).block_types[name];
	TYPES.set(name, {
		name, attributes: b.attributes ?? {}, supports: b.supports ?? {}, uses_context: b.usesContext ?? [], provides_context: b.providesContext ?? {},
		selectors: b.selectors ?? {}, styles: b.styles ?? [], style_handles: f?.style_handles ?? [], view_style_handles: f?.view_style_handles ?? [],
		script_handles: f?.script_handles ?? [], view_script_handles: f?.view_script_handles ?? [], view_script_module_ids: f?.view_script_module_ids ?? [],
	});
}

// @ports wp-includes/blocks.php register_block_type 7.2 (the server side of a core block: its render callback)
export function register_block_type(name: string, args: { render_callback: RenderCallback; skip_inner_blocks?: boolean }) {
	const t = TYPES.get(name);
	if (t) Object.assign(t, args);
}

// @ports wp-includes/class-wp-block-type-registry.php WP_Block_Type_Registry::get_registered 7.2
export const get_registered = (name: string | null): WP_Block_Type | null => (name ? TYPES.get(name) ?? null : null);

// @ports wp-includes/class-wp-block-type-registry.php WP_Block_Type_Registry::get_all_registered 7.2
export const get_all_registered = (): WP_Block_Type[] => [...TYPES.values()];

// @ports wp-includes/class-wp-block-type.php WP_Block_Type::is_dynamic 7.2
export const is_dynamic = (t: WP_Block_Type | null) => !!t?.render_callback;

// @ports wp-includes/blocks.php block_has_support 7.2
export function block_has_support(t: WP_Block_Type | null, feature: string | string[], default_value = false): boolean {
	if (!t) return default_value;
	const path = Array.isArray(feature) ? feature : [feature];
	const v = _wp_array_get(t.supports, path, default_value);
	return v === true || (v !== false && v !== null && v !== undefined && v !== '' && v !== 0 && !(Array.isArray(v) && !v.length));
}

// @ports wp-includes/rest-api.php rest_validate_value_from_schema 7.2 (type and enum checks)
function valid(value: unknown, schema: Schema): boolean {
	const types = schema.type === undefined ? [] : Array.isArray(schema.type) ? schema.type : [schema.type];
	if (types.length && !types.some(t => is_type(value, t))) return false;
	if (schema.enum && !schema.enum.some(e => e === value || (typeof e === 'number' && Number(value) === e))) return false;
	return true;
}
function is_type(v: unknown, t: string): boolean {
	switch (t) {
		case 'string': return typeof v === 'string';
		case 'number': return typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)));
		case 'integer': return (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isInteger(Number(v));
		case 'boolean': return typeof v === 'boolean' || ['true', 'false', '1', '0', 1, 0, ''].includes(v as string);
		case 'object': return (typeof v === 'object' && v !== null) || v === '';
		case 'array': return Array.isArray(v) || (typeof v === 'object' && v !== null && Object.keys(v).every((k, i) => k === String(i)));
		case 'null': return v === null;
		default: return true;
	}
}

// @ports wp-includes/class-wp-block-type.php WP_Block_Type::prepare_attributes_for_render 7.2
export function prepare_attributes_for_render(t: WP_Block_Type, attributes: BlockAttrs): BlockAttrs {
	const out: BlockAttrs = {};
	for (const [name, value] of Object.entries(attributes ?? {})) {
		const schema = t.attributes[name];
		if (schema && !valid(value, schema)) continue;
		out[name] = value;
	}
	for (const [name, schema] of Object.entries(t.attributes)) if (!(name in out) && schema.default != null) out[name] = structuredClone(schema.default);
	return out;
}
