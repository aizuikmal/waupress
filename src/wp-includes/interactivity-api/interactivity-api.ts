// ← wp-includes/interactivity-api/class-wp-interactivity-api.php, interactivity-api.php
// The server side of the Interactivity API: when the outermost interactive block has rendered, its
// data-wp-* directives are evaluated against the state and context so the page arrives in the state
// the browser script would set (attributes bound, classes toggled, styles set).
import type { WP } from '../../wp-settings';
import type { WP_Block } from '../class-wp-block';
import { WP_HTML_Tag_Processor } from '../html-api/class-wp-html-tag-processor';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
type Entry = { namespace: string | null; value: Json; suffix: string | null; unique_id: string | null; attribute_name: string };
type Mode = 'enter' | 'exit';
export type Interactivity = { state: Record<string, Json>; config: Record<string, Json>; root: WP_Block | null };

const VOID = new Set(['AREA', 'BASE', 'BASEFONT', 'BGSOUND', 'BR', 'COL', 'EMBED', 'FRAME', 'HR', 'IMG', 'INPUT', 'KEYGEN', 'LINK', 'META', 'PARAM', 'SOURCE', 'TRACK', 'WBR']);
const NO_CLOSER = new Set(['SCRIPT', 'IFRAME', 'NOEMBED', 'NOFRAMES', 'STYLE', 'TEXTAREA', 'TITLE', 'XMP']);
const PROCESSORS = ['data-wp-interactive', 'data-wp-router-region', 'data-wp-context', 'data-wp-bind', 'data-wp-class', 'data-wp-style', 'data-wp-text'];

const php_json = (s: string): Json => { try { return JSON.parse(s); } catch { return null; } };

// @ports wp-includes/interactivity-api/interactivity-api.php wp_interactivity_state 7.2
export function wp_interactivity_state(wp: WP, ns: string, state: Record<string, Json> = {}): Record<string, Json> {
	const s = wp.globals.interactivity.state;
	s[ns] = { ...(s[ns] ?? {}), ...state };
	return s[ns];
}
// @ports wp-includes/interactivity-api/interactivity-api.php wp_interactivity_config 7.2
export function wp_interactivity_config(wp: WP, ns: string, config: Record<string, Json> = {}): Record<string, Json> {
	const c = wp.globals.interactivity.config;
	c[ns] = { ...(c[ns] ?? {}), ...config };
	return c[ns];
}

// WP_Block::render keeps the outermost block that supports interactivity; its output is processed.
export function block_starts_interactivity(wp: WP, block: WP_Block): boolean {
	const i = wp.globals.interactivity;
	const sup = block.block_type?.supports.interactivity;
	if (i.root === null && (sup === true || (sup && typeof sup === 'object' && sup.interactive))) { i.root = block; return true; }
	return false;
}

// @ports wp-includes/interactivity-api/interactivity-api.php wp_interactivity_process_directives 7.2
export function wp_interactivity_process_directives(wp: WP, html: string): string {
	wp.globals.interactivity.root = null;
	if (!html.includes('data-wp-')) return html;
	return new Processor(wp).process(html) ?? html;
}

// @ports wp-includes/interactivity-api/class-wp-interactivity-api.php WP_Interactivity_API::parse_directive_name 7.2
function parse_directive_name(attr: string): { prefix: string; suffix: string | null; unique_id: string | null } | null {
	const name = attr.slice(8);
	if (!/^[a-zA-Z0-9\-_]+$/.test(name)) return null;
	const at = name.indexOf('--');
	if (at === 0 || name[0] === '-') return null;
	if (at < 0) return { prefix: name, suffix: null, unique_id: null };
	const prefix = name.slice(0, at), remaining = name.slice(at);
	if (/^---(?!-)/.test(remaining)) { const id = remaining.slice(3); return { prefix, suffix: null, unique_id: id || null }; }
	let suffix = remaining.slice(2);
	const uid = suffix.indexOf('---');
	if (uid >= 0 && suffix[uid + 3] !== '-') {
		const id = suffix.slice(uid + 3);
		suffix = suffix.slice(0, uid);
		return { prefix, suffix: suffix || null, unique_id: id || null };
	}
	return { prefix, suffix, unique_id: null };
}

class Processor {
	private namespaces: (string | false)[] = [];
	private contexts: Record<string, Json>[] = [];
	constructor(private wp: WP) {}

	// @ports wp-includes/interactivity-api/class-wp-interactivity-api.php WP_Interactivity_API::_process_directives 7.2 (no data-wp-each, data-wp-text)
	process(html: string): string | null {
		const p = new WP_HTML_Tag_Processor(html);
		const tag_stack: [string, string[]][] = [];
		let unbalanced = false;
		while (p.next_tag({ tag_closers: 'visit' })) {
			const tag = p.get_tag()!;
			if (tag === 'SVG' || tag === 'MATH') {
				let depth = 1;
				while (depth && p.next_tag({ tag_closers: 'visit' })) if (p.get_tag() === tag) depth += p.is_tag_closer() ? -1 : 1;
				continue;
			}
			let prefixes: string[] = [];
			if (p.is_tag_closer()) {
				const top = tag_stack[tag_stack.length - 1];
				if (!top || top[0] !== tag) { unbalanced = true; break; }
				prefixes = tag_stack.pop()![1];
			} else {
				for (const name of p.get_attribute_names_with_prefix('data-wp-') ?? []) {
					const d = parse_directive_name(name);
					if (d && PROCESSORS.includes('data-wp-' + d.prefix)) prefixes.push('data-wp-' + d.prefix);
				}
				if (!VOID.has(tag) && !NO_CLOSER.has(tag)) tag_stack.push([tag, prefixes]);
			}
			if (!prefixes.length) continue;
			const visits_closer = !VOID.has(tag) && !NO_CLOSER.has(tag);
			const modes: [Mode, boolean][] = [['enter', !p.is_tag_closer()], ['exit', p.is_tag_closer() || !visits_closer]];
			for (const [mode, run] of modes) {
				if (!run) continue;
				const order = mode === 'enter' ? PROCESSORS : [...PROCESSORS].reverse();
				for (const prefix of order) if (prefixes.includes(prefix)) this.run(prefix, p, mode);
			}
		}
		if (unbalanced || tag_stack.length) return null;
		return p.get_updated_html();
	}

	private run(prefix: string, p: WP_HTML_Tag_Processor, mode: Mode) {
		if (prefix === 'data-wp-interactive') this.interactive(p, mode);
		else if (prefix === 'data-wp-context') this.context(p, mode);
		else if (mode === 'enter' && prefix === 'data-wp-bind') this.bind(p);
		else if (mode === 'enter' && prefix === 'data-wp-class') this.class_(p);
		else if (mode === 'enter' && prefix === 'data-wp-style') this.style(p);
	}

	// @ports wp-includes/interactivity-api/class-wp-interactivity-api.php WP_Interactivity_API::extract_directive_value 7.2
	private extract(value: string | true | null, ns: string | null): [string | null, Json] {
		if (!value || value === true) return [ns, null];
		let v: Json = value;
		if (/^([\w\-_/]+)::./.test(value)) { const at = value.indexOf('::'); ns = value.slice(0, at); v = value.slice(at + 2); }
		const decoded = php_json(v);
		if (decoded !== null || v === 'null') v = decoded;
		return [ns, v];
	}

	// @ports wp-includes/interactivity-api/class-wp-interactivity-api.php WP_Interactivity_API::get_directive_entries 7.2
	private entries(p: WP_HTML_Tag_Processor, prefix: string): Entry[] {
		const out: Entry[] = [];
		for (const name of p.get_attribute_names_with_prefix('data-wp-' + prefix) ?? []) {
			const d = parse_directive_name(name);
			if (!d || d.prefix !== prefix) continue;
			const value = p.get_attribute(name);
			if (value === null) continue;
			const last = this.namespaces[this.namespaces.length - 1];
			const [namespace, v] = this.extract(value, typeof last === 'string' ? last : null);
			out.push({ namespace, value: v, suffix: d.suffix, unique_id: d.unique_id, attribute_name: name });
		}
		const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
		return out.sort((a, b) => cmp(a.suffix ?? '', b.suffix ?? '') || cmp(a.unique_id ?? '', b.unique_id ?? ''));
	}

	// @ports wp-includes/interactivity-api/class-wp-interactivity-api.php WP_Interactivity_API::evaluate 7.2
	private evaluate(e: Entry): Json {
		const ctx = this.contexts[this.contexts.length - 1] ?? {};
		if (!e.namespace || !e.value || typeof e.value !== 'string') return null;
		const store: Json = { state: this.wp.globals.interactivity.state[e.namespace] ?? {}, context: ctx[e.namespace] ?? {} };
		const negate = e.value[0] === '!';
		let current: Json = store;
		for (const seg of (negate ? e.value.slice(1) : e.value).split('.')) {
			if (seg === 'length' && (Array.isArray(current) || typeof current === 'string')) { current = current.length; break; }
			if (current !== null && typeof current === 'object' && current[seg] !== undefined && current[seg] !== null) current = current[seg];
			else { current = null; break; }
		}
		return negate ? !php_truthy(current) : current;
	}

	// @ports wp-includes/interactivity-api/class-wp-interactivity-api.php WP_Interactivity_API::data_wp_interactive_processor 7.2
	private interactive(p: WP_HTML_Tag_Processor, mode: Mode) {
		if (mode === 'exit') { this.namespaces.pop(); return; }
		const value = p.get_attribute('data-wp-interactive');
		let ns: string | null = null;
		if (typeof value === 'string' && value) {
			const decoded = php_json(value);
			ns = decoded && typeof decoded === 'object' ? decoded.namespace ?? null : value;
		}
		this.namespaces.push(ns && /^([\w\-_/]+)/.test(ns) ? ns : this.namespaces[this.namespaces.length - 1] ?? false);
	}

	// @ports wp-includes/interactivity-api/class-wp-interactivity-api.php WP_Interactivity_API::data_wp_context_processor 7.2
	private context(p: WP_HTML_Tag_Processor, mode: Mode) {
		if (mode === 'exit') { this.contexts.pop(); return; }
		let ctx: Record<string, Json> = this.contexts[this.contexts.length - 1] ?? {};
		for (const e of this.entries(p, 'context')) {
			if (e.suffix !== null || e.namespace === null) continue;
			ctx = replace_recursive(ctx, { [e.namespace]: e.value && typeof e.value === 'object' ? e.value : {} });
		}
		this.contexts.push(ctx);
	}

	// @ports wp-includes/interactivity-api/class-wp-interactivity-api.php WP_Interactivity_API::data_wp_bind_processor 7.2
	private bind(p: WP_HTML_Tag_Processor) {
		for (const e of this.entries(p, 'bind')) {
			if (e.attribute_name.startsWith('data-wp-bind--on')) { p.remove_attribute(e.attribute_name); continue; }
			if (!e.suffix || e.unique_id !== null) continue;
			let result = this.evaluate(e);
			if (result !== null && typeof result === 'object') result = null;
			else if (typeof result === 'number') result = Number.isFinite(result) ? JSON.stringify(result) : null;
			const aria_like = e.suffix.length > 5 && e.suffix[4] === '-';
			if (result !== null && (result !== false || aria_like)) {
				if (typeof result === 'boolean' && aria_like) result = result ? 'true' : 'false';
				p.set_attribute(e.suffix, result);
			} else p.remove_attribute(e.suffix);
		}
	}

	// @ports wp-includes/interactivity-api/class-wp-interactivity-api.php WP_Interactivity_API::data_wp_class_processor 7.2
	private class_(p: WP_HTML_Tag_Processor) {
		for (const e of this.entries(p, 'class')) {
			if (!e.suffix) continue;
			const name = e.unique_id ? `${e.suffix}---${e.unique_id}` : e.suffix;
			if (php_truthy(this.evaluate(e))) p.add_class(name); else p.remove_class(name);
		}
	}

	// @ports wp-includes/interactivity-api/class-wp-interactivity-api.php WP_Interactivity_API::data_wp_style_processor 7.2
	private style(p: WP_HTML_Tag_Processor) {
		for (const e of this.entries(p, 'style')) {
			if (!e.suffix || e.unique_id !== null) continue;
			const value = this.evaluate(e);
			const attr = p.get_attribute('style');
			const style = attr && attr !== true ? attr : '';
			if (!php_truthy(value) && !style) continue;
			const merged = merge_style_property(style, e.suffix, value);
			if (merged) p.set_attribute('style', merged); else p.remove_attribute('style');
		}
	}
}

const php_truthy = (v: Json) => !(v === null || v === undefined || v === false || v === 0 || v === '' || v === '0' || (Array.isArray(v) && !v.length));

function replace_recursive(a: Json, b: Json): Json {
	const out = { ...a };
	for (const [k, v] of Object.entries(b)) out[k] = v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' ? replace_recursive(out[k], v) : v;
	return out;
}

// @ports wp-includes/interactivity-api/class-wp-interactivity-api.php WP_Interactivity_API::merge_style_property 7.2
function merge_style_property(style: string, property: string, value: Json): string {
	const rules = style.split(';').map(r => r.trim()).filter(Boolean).filter(r => r.split(':')[0].trim() !== property);
	if (value !== null && value !== false && value !== '') rules.push(`${property}:${value}`);
	return rules.length ? rules.join(';') + ';' : '';
}
