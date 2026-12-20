// ← wp-includes/html-api/class-wp-html-tag-processor.php
// Walks the tags of an HTML string and edits their attributes in place, the way WordPress does:
// block supports add classes and styles to a block's first tag, the Interactivity API sets the
// attributes its directives compute. Edits keep the rest of the markup byte for byte.
import { esc_url } from '../formatting';

type Attr = { name: string; value_starts_at: number; value_length: number; start: number; length: number; is_true: boolean };
type Replacement = { start: number; length: number; text: string };
export type TagQuery = string | { tag_name?: string; class_name?: string; match_offset?: number; tag_closers?: 'visit' | 'skip' };

// Raw text elements: their content is not markup.
const RAWTEXT = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'TITLE', 'XMP', 'IFRAME', 'NOEMBED', 'NOFRAMES']);
// @ports wp-includes/kses.php wp_kses_uri_attributes 7.2
const URI_ATTRIBUTES = new Set(['action', 'archive', 'background', 'cite', 'classid', 'codebase', 'data', 'formaction', 'href', 'icon', 'longdesc', 'manifest', 'poster', 'profile', 'src', 'usemap', 'xmlns']);
const WS = ' \t\f\r\n';

const NAMED: Record<string, string> = {
	amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', laquo: '«', raquo: '»',
	lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', copy: '©', reg: '®', trade: '™', times: '×', middot: '·', bull: '•',
};
// @ports wp-includes/html-api/class-wp-html-decoder.php WP_HTML_Decoder::decode_attribute 7.2 (common named references)
export function decode_attribute(s: string): string {
	return s.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]*);?/g, (m, ref: string) => {
		if (ref[0] === '#') {
			const code = ref[1] === 'x' || ref[1] === 'X' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
			return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '�';
		}
		return ref in NAMED && m.endsWith(';') ? NAMED[ref] : m;
	});
}

const span = (s: string, chars: string, at: number) => { let i = at; while (i < s.length && chars.includes(s[i])) i++; return i - at; };
const cspan = (s: string, chars: string, at: number) => { let i = at; while (i < s.length && !chars.includes(s[i])) i++; return i - at; };

export class WP_HTML_Tag_Processor {
	html: string;
	private at = 0;                       // bytes_already_parsed
	private token_starts_at: number | null = null;
	private tag_name_starts_at = 0;
	private tag_name_length = 0;
	private is_closing = false;
	private matched = false;
	private self_closing_flag = false;
	private attributes = new Map<string, Attr>();
	private duplicates = new Map<string, Replacement[]>();
	private lexical_updates = new Map<string | number, Replacement>();
	private classname_updates = new Map<string, boolean>(); // true = add, false = remove
	private next_index = 0;

	constructor(html: string) { this.html = html; }

	// @ports wp-includes/html-api/class-wp-html-tag-processor.php WP_HTML_Tag_Processor::next_tag 7.2
	next_tag(query?: TagQuery): boolean {
		const q = typeof query === 'string' ? { tag_name: query } : query ?? {};
		const want = q.match_offset ?? 1;
		let found = 0;
		do {
			if (!this.next_token()) return false;
			if (!this.matched) continue;
			if (this.is_closing && q.tag_closers !== 'visit') continue;
			if (q.tag_name && this.get_tag() !== q.tag_name.toUpperCase()) continue;
			if (q.class_name && !this.has_class(q.class_name)) continue;
			found++;
		} while (found < want);
		return true;
	}

	// Moves to the next tag, skipping text, comments and raw text contents.
	private next_token(): boolean {
		this.after_tag();
		const h = this.html;
		for (;;) {
			const lt = h.indexOf('<', this.at);
			if (lt < 0 || lt + 1 >= h.length) { this.at = h.length; return false; }
			const c = h[lt + 1];
			if (h.startsWith('<!--', lt)) {
				const end = h.indexOf('-->', lt + 4);
				this.at = end < 0 ? h.length : end + 3;
				continue;
			}
			if (c === '!' || c === '?') { const end = h.indexOf('>', lt); this.at = end < 0 ? h.length : end + 1; continue; }
			const closing = c === '/';
			const name_at = lt + (closing ? 2 : 1);
			if (!/[a-zA-Z]/.test(h[name_at] ?? '')) { this.at = lt + 1; continue; }
			this.token_starts_at = lt;
			this.is_closing = closing;
			this.tag_name_starts_at = name_at;
			this.tag_name_length = cspan(h, WS + '/>', name_at);
			this.at = name_at + this.tag_name_length;
			while (this.parse_next_attribute());
			if (this.at >= h.length || h[this.at] !== '>') { this.at = h.length; return false; }
			this.at++;
			this.matched = true;
			const tag = this.get_tag();
			this.raw_end = !closing && RAWTEXT.has(tag!) ? this.raw_text_end(tag!) : -1;
			return true;
		}
	}
	// A raw text element (SCRIPT, STYLE…) is one token: its contents and closing tag are skipped.
	private raw_end = -1;
	private raw_text_end(tag: string): number {
		const close = this.html.toLowerCase().indexOf(`</${tag.toLowerCase()}`, this.at);
		if (close < 0) return this.html.length;
		const gt = this.html.indexOf('>', close);
		return gt < 0 ? this.html.length : gt + 1;
	}

	// @ports wp-includes/html-api/class-wp-html-tag-processor.php WP_HTML_Tag_Processor::parse_next_attribute 7.2
	private parse_next_attribute(): boolean {
		const h = this.html;
		const skipped = span(h, WS + '/', this.at);
		this.at += skipped;
		if (this.at >= h.length) return false;
		if (h[this.at] === '>') { if (skipped > 0 && h[this.at - 1] === '/') this.self_closing_flag = true; return false; }
		const name_length = h[this.at] === '=' ? 1 + cspan(h, '=/>' + WS, this.at + 1) : cspan(h, '=/>' + WS, this.at);
		if (!name_length || this.at + name_length >= h.length) return false;
		const start = this.at, name = h.substr(start, name_length);
		this.at += name_length + span(h, WS, this.at + name_length);
		let value_starts_at = this.at, value_length = 0, end = start + name_length;
		const has_value = h[this.at] === '=';
		if (has_value) {
			this.at++;
			this.at += span(h, WS, this.at);
			const quote = h[this.at];
			if (quote === '"' || quote === "'") {
				value_starts_at = this.at + 1;
				let close = h.indexOf(quote, value_starts_at);
				if (close < 0) close = h.length;
				value_length = close - value_starts_at;
				end = close + 1;
			} else {
				value_starts_at = this.at;
				value_length = cspan(h, '>' + WS, this.at);
				end = value_starts_at + value_length;
			}
			this.at = end;
		}
		if (end >= h.length) return false;
		if (this.is_closing) return true;
		const key = name.toLowerCase();
		const token = { name, value_starts_at, value_length, start, length: end - start, is_true: !has_value };
		if (!this.attributes.has(key)) this.attributes.set(key, token);
		else this.duplicates.set(key, [...(this.duplicates.get(key) ?? []), { start, length: end - start, text: '' }]);
		return true;
	}

	// @ports wp-includes/html-api/class-wp-html-tag-processor.php WP_HTML_Tag_Processor::after_tag 7.2
	private after_tag() {
		if (this.raw_end >= 0) { this.at = this.raw_end; this.raw_end = -1; }
		this.class_name_updates_to_attributes_updates();
		for (const [name, update] of [...this.lexical_updates]) {
			if (update.start >= this.at) { this.get_updated_html(); break; }
			if (typeof name === 'number') continue;
			this.lexical_updates.delete(name);
			this.lexical_updates.set(this.next_index++, update);
		}
		this.token_starts_at = null;
		this.matched = false;
		this.is_closing = false;
		this.self_closing_flag = false;
		this.attributes = new Map();
		this.duplicates = new Map();
	}

	get_tag(): string | null { return this.matched ? this.html.substr(this.tag_name_starts_at, this.tag_name_length).toUpperCase() : null; }
	is_tag_closer(): boolean { return this.matched && this.is_closing; }
	has_self_closing_flag(): boolean { return this.self_closing_flag; }

	private enqueued_value(name: string): string | boolean | null | undefined {
		const u = this.lexical_updates.get(name);
		if (!u) return undefined;
		if (u.text === '') return null;
		const eq = u.text.indexOf('=');
		if (eq < 0) return true;
		return decode_attribute(u.text.slice(eq + 2, -1));
	}

	// @ports wp-includes/html-api/class-wp-html-tag-processor.php WP_HTML_Tag_Processor::get_attribute 7.2
	get_attribute(name: string): string | true | null {
		if (!this.matched) return null;
		const key = name.toLowerCase();
		if (key === 'class') this.class_name_updates_to_attributes_updates();
		const enq = this.enqueued_value(key);
		if (enq !== undefined) return enq === false ? null : enq;
		const a = this.attributes.get(key);
		if (!a) return null;
		if (a.is_true) return true;
		return decode_attribute(this.html.substr(a.value_starts_at, a.value_length).replace(/\r\n?/g, '\n').replace(/\0/g, '�'));
	}

	// @ports wp-includes/html-api/class-wp-html-tag-processor.php WP_HTML_Tag_Processor::get_attribute_names_with_prefix 7.2
	get_attribute_names_with_prefix(prefix: string): string[] | null {
		if (!this.matched || this.is_closing) return null;
		return [...this.attributes.keys()].filter(k => k.startsWith(prefix.toLowerCase()));
	}

	// @ports wp-includes/html-api/class-wp-html-tag-processor.php WP_HTML_Tag_Processor::set_attribute 7.2
	set_attribute(name: string, value: string | boolean): boolean {
		if (!this.matched || this.is_closing) return false;
		if (!name || /["'>&</ =\x00-\x1f]/.test(name)) return false;
		if (value === false) return this.remove_attribute(name);
		const key = name.toLowerCase();
		let text: string;
		if (value === true) text = name;
		else {
			const escaped = URI_ATTRIBUTES.has(key) ? esc_url(value)
				: value.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);
			if (escaped === '' && value !== '') return false;
			text = `${name}="${escaped}"`;
		}
		const a = this.attributes.get(key);
		this.lexical_updates.set(key, a ? { start: a.start, length: a.length, text }
			: { start: this.tag_name_starts_at + this.tag_name_length, length: 0, text: ' ' + text });
		if (key === 'class') this.classname_updates.clear();
		return true;
	}

	// @ports wp-includes/html-api/class-wp-html-tag-processor.php WP_HTML_Tag_Processor::remove_attribute 7.2
	remove_attribute(name: string): boolean {
		if (!this.matched || this.is_closing) return false;
		const key = name.toLowerCase();
		if (key === 'class') this.classname_updates.clear();
		const a = this.attributes.get(key);
		if (!a) { this.lexical_updates.delete(key); return false; }
		this.lexical_updates.set(key, { start: a.start, length: a.length, text: '' });
		for (const d of this.duplicates.get(key) ?? []) this.lexical_updates.set(this.next_index++, d);
		return true;
	}

	// @ports wp-includes/html-api/class-wp-html-tag-processor.php WP_HTML_Tag_Processor::add_class 7.2
	add_class(name: string): boolean {
		if (!this.matched || this.is_closing) return false;
		this.classname_updates.delete(name);
		this.classname_updates.set(name, true);
		return true;
	}
	// @ports wp-includes/html-api/class-wp-html-tag-processor.php WP_HTML_Tag_Processor::remove_class 7.2
	remove_class(name: string): boolean {
		if (!this.matched || this.is_closing) return false;
		this.classname_updates.delete(name);
		this.classname_updates.set(name, false);
		return true;
	}

	// @ports wp-includes/html-api/class-wp-html-tag-processor.php WP_HTML_Tag_Processor::class_list 7.2
	class_list(): string[] {
		const c = this.get_attribute('class');
		if (typeof c !== 'string') return [];
		return [...new Set(c.split(/[ \t\f\r\n]+/).filter(Boolean))];
	}
	// @ports wp-includes/html-api/class-wp-html-tag-processor.php WP_HTML_Tag_Processor::has_class 7.2
	has_class(name: string): boolean { return this.matched && this.class_list().includes(name); }

	// @ports wp-includes/html-api/class-wp-html-tag-processor.php WP_HTML_Tag_Processor::class_name_updates_to_attributes_updates 7.2
	private class_name_updates_to_attributes_updates() {
		if (!this.classname_updates.size) return;
		let existing: string | boolean | null | undefined = this.enqueued_value('class');
		if (existing === null || existing === true) existing = '';
		if (existing === undefined) {
			const a = this.attributes.get('class');
			existing = a ? decode_attribute(this.html.substr(a.value_starts_at, a.value_length)) : '';
		}
		const remove = [...this.classname_updates].filter(([, add]) => !add).map(([n]) => n);
		let cls = '', at = 0, modified = false;
		const seen: string[] = [];
		const ex = existing as string;
		while (at < ex.length) {
			const ws_at = at, ws_len = span(ex, WS, at);
			at += ws_len;
			const len = cspan(ex, WS, at);
			if (!len) break;
			const name = ex.substr(at, len);
			at += len;
			if (remove.includes(name)) { modified = true; continue; }
			if (seen.includes(name)) continue;
			seen.push(name);
			if (cls) cls += ex.substr(ws_at, ws_len);
			cls += name;
		}
		for (const [name, add] of this.classname_updates) {
			if (add && !seen.includes(name)) { modified = true; cls += (cls ? ' ' : '') + name; }
		}
		this.classname_updates.clear();
		if (!modified) return;
		if (cls) this.set_attribute('class', cls); else this.remove_attribute('class');
	}

	// @ports wp-includes/html-api/class-wp-html-tag-processor.php WP_HTML_Tag_Processor::apply_attributes_updates 7.2
	private apply_attributes_updates(shift_point: number): number {
		if (!this.lexical_updates.size) return 0;
		let shift_for_point = 0, copied = 0, out = '';
		const updates = [...this.lexical_updates.values()].sort((a, b) => a.start - b.start || (a.text < b.text ? -1 : a.text > b.text ? 1 : 0) || a.length - b.length);
		for (const d of updates) {
			const shift = d.text.length - d.length;
			if (d.start < this.at) this.at += shift;
			if (d.start < shift_point) shift_for_point += shift;
			out += this.html.slice(copied, d.start) + d.text;
			copied = d.start + d.length;
		}
		this.html = out + this.html.slice(copied);
		this.lexical_updates.clear();
		return shift_for_point;
	}

	// @ports wp-includes/html-api/class-wp-html-tag-processor.php WP_HTML_Tag_Processor::get_updated_html 7.2
	get_updated_html(): string {
		if (!this.classname_updates.size && !this.lexical_updates.size) return this.html;
		let before = this.token_starts_at ?? 0;
		this.class_name_updates_to_attributes_updates();
		before += this.apply_attributes_updates(before);
		// Re-parse the current tag so its attribute positions match the new HTML.
		if (this.token_starts_at !== null) {
			const was_raw = this.raw_end >= 0;
			this.at = before;
			this.attributes = new Map(); this.duplicates = new Map(); this.matched = false; this.token_starts_at = null; this.raw_end = -1;
			const h = this.html;
			this.token_starts_at = before;
			this.is_closing = h[before + 1] === '/';
			this.tag_name_starts_at = before + (this.is_closing ? 2 : 1);
			this.tag_name_length = cspan(h, WS + '/>', this.tag_name_starts_at);
			this.at = this.tag_name_starts_at + this.tag_name_length;
			while (this.parse_next_attribute());
			this.at++;
			this.matched = true;
			if (was_raw) this.raw_end = this.raw_text_end(this.get_tag()!);
		}
		return this.html;
	}

	toString() { return this.get_updated_html(); }
}
