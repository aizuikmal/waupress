// ← wp-includes/shortcodes.php: the Shortcode API. A theme's shortcodes (Divi's builder modules) are registered for
// that theme and count only while it is the active one, as if its functions.php had added them on this request.
import type { WP } from '../wp-settings';
import { wp_kses_one_attr } from './kses';
import { apply_filters } from './plugin';

// In the order written, as PHP's array keeps them: names, and positional values under '0', '1', ….
export type ShortcodeAtts = Map<string, string>;
export type ShortcodeCallback = (wp: WP, atts: ShortcodeAtts, content: string | null, tag: string) => string | Promise<string>;

const registry = new Map<string, { callback: ShortcodeCallback; theme: string }>();
// A theme's shortcodes that its PHP registers on some requests only (Divi's builder modules: when its framework loads).
const conditions = new Map<string, (wp: WP, tag: string) => boolean>();
export const add_shortcode_condition = (theme: string, when: (wp: WP, tag: string) => boolean) => { conditions.set(theme, when); };
const registered = (wp: WP, tag: string, theme: string) => conditions.get(theme)?.(wp, tag) ?? true;

// $shortcode_tags swapped for a while on this request (WP_Embed::run_shortcode: only [embed], then the original put back).
const swapped = new WeakMap<WP, Map<string, ShortcodeCallback>>();
// $orig = $shortcode_tags; $shortcode_tags = $tags; …; $shortcode_tags = $orig.
export async function with_shortcode_tags<T>(wp: WP, tags: Map<string, ShortcodeCallback>, fn: () => Promise<T>): Promise<T> {
	const orig = swapped.get(wp);
	swapped.set(wp, tags);
	try {
		return await fn();
	} finally {
		if (orig) swapped.set(wp, orig);
		else swapped.delete(wp);
	}
}

// The shortcodes registered on this request: WordPress's own, and the active theme's.
function shortcode_tags(wp: WP): Map<string, ShortcodeCallback> {
	const swap = swapped.get(wp);
	if (swap) return swap;
	const theme = wp.options.get('stylesheet') ?? '';
	const out = new Map<string, ShortcodeCallback>();
	for (const [tag, r] of registry) if (!r.theme || (r.theme === theme && registered(wp, tag, r.theme))) out.set(tag, r.callback);
	return out;
}

// @ports wp-includes/shortcodes.php add_shortcode 7.2 (`theme`: the theme whose functions.php adds it)
export function add_shortcode(tag: string, callback: ShortcodeCallback, theme = '') {
	if (tag.trim() === '' || /[<>&/[\]\x00-\x20=]/.test(tag)) return; // _doing_it_wrong: an invalid name
	registry.set(tag, { callback, theme });
}
// The names of the shortcodes registered by the active theme ($shortcode_tags beyond WordPress's own).
export const theme_shortcode_tags = (wp: WP) => [...registry].filter(([tag, r]) => r.theme && r.theme === (wp.options.get('stylesheet') ?? '') && registered(wp, tag, r.theme)).map(([tag]) => tag);
// array_keys( $shortcode_tags ): every shortcode registered on this request.
export const shortcode_tag_names = (wp: WP) => [...shortcode_tags(wp).keys()];
// The registration order a theme's code has in PHP when its port registers in another order (Divi's modules are registered by
// et_builder_add_main_elements in one list; here each module's file registers its own): the tags moved to the end, in order.
export function reorder_shortcodes(tags: string[]) {
	for (const tag of tags) {
		const r = registry.get(tag);
		if (r) { registry.delete(tag); registry.set(tag, r); }
	}
}
// $shortcode_tags[ $tag ]: a registered shortcode's callback on this request (Divi's et_fb_process_shortcode calls it directly).
export const shortcode_callback = (wp: WP, tag: string): ShortcodeCallback | undefined => shortcode_tags(wp).get(tag);
// @ports wp-includes/shortcodes.php shortcode_exists 7.2
export const shortcode_exists = (wp: WP, tag: string) => shortcode_tags(wp).has(tag);

const preg_quote = (s: string) => s.replace(/[.\\+*?[^\]$(){}=!<>|:\-#/]/g, '\\$&');

// @ports wp-includes/shortcodes.php get_shortcode_regex 7.2 (PCRE's possessive *+ as plain *: the same matches here)
export function get_shortcode_regex(wp: WP, tagnames?: string[]): string {
	const tagregexp = (tagnames?.length ? tagnames : [...shortcode_tags(wp).keys()]).map(preg_quote).join('|');
	return '\\[' // Opening bracket.
		+ '(\\[?)' // 1: Optional second opening bracket for escaping shortcodes: [[tag]].
		+ `(${tagregexp})` // 2: Shortcode name.
		+ '(?![\\w-])' // Not followed by word character or hyphen.
		+ '(' // 3: Unroll the loop: Inside the opening shortcode tag.
		+ '[^\\]\\/]*' // Not a closing bracket or forward slash.
		+ '(?:\\/(?!\\])[^\\]\\/]*)*?' // A forward slash not followed by a closing bracket, then more.
		+ ')'
		+ '(?:'
		+ '(\\/)' // 4: Self closing tag...
		+ '\\]' // ...and closing bracket.
		+ '|'
		+ '\\]' // Closing bracket.
		+ '(?:'
		+ '(' // 5: Unroll the loop: Optionally, anything between the opening and closing shortcode tags.
		+ '[^\\[]*' // Not an opening bracket.
		+ '(?:\\[(?!\\/\\2\\])[^\\[]*)*' // An opening bracket not followed by the closing shortcode tag, then more.
		+ ')'
		+ '\\[\\/\\2\\]' // Closing shortcode tag.
		+ ')?'
		+ ')'
		+ '(\\]?)'; // 6: Optional second closing bracket for escaping shortcodes: [[tag]].
}

// preg_replace_callback with an async callback: the matches in order, each replaced by what it returns.
async function replace_async(text: string, re: RegExp, fn: (m: RegExpExecArray) => Promise<string>): Promise<[string, number]> {
	let out = '', last = 0, count = 0;
	for (const m of text.matchAll(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))) {
		out += text.slice(last, m.index) + await fn(m as RegExpExecArray);
		last = m.index! + m[0].length;
		count++;
	}
	return [out + text.slice(last), count];
}

// @ports wp-includes/shortcodes.php do_shortcode_tag 7.2
export async function do_shortcode_tag(wp: WP, m: RegExpExecArray | string[]): Promise<string> {
	const [all, open = '', tag, attr_text = '', , content, close = ''] = m;
	if (open === '[' && close === ']') return all.slice(1, -1); // [[tag]]: escaped, printed as [tag]
	const callback = shortcode_tags(wp).get(tag);
	if (!callback) return all;
	const atts = shortcode_parse_atts(attr_text);
	// Short-circuit: a filter may print the shortcode itself (or, as Divi's Critical CSS does, watch it start).
	const pre = await apply_filters<string | false>(wp, 'pre_do_shortcode_tag', false, tag, atts, m);
	if (pre !== false) return pre;
	// $m[5] ?? null: an unmatched group before group 6 (always set) comes back as '' in PHP.
	const output = open + await callback(wp, atts, content ?? '', tag) + close;
	return apply_filters(wp, 'do_shortcode_tag', output, tag, atts, m);
}

// @ports wp-includes/shortcodes.php do_shortcode 7.2
export async function do_shortcode(wp: WP, content: string, ignore_html = false): Promise<string> {
	if (!content.includes('[')) return content;
	const tags = shortcode_tags(wp);
	if (!tags.size) return content;
	const present = new Set([...content.matchAll(/\[([^<>&/[\]\x00-\x20=]+)/g)].map(m => m[1]));
	const tagnames = [...tags.keys()].filter(t => present.has(t));
	if (!tagnames.length) return content;
	content = await do_shortcodes_in_html_tags(wp, content, ignore_html, tagnames);
	[content] = await replace_async(content, new RegExp(get_shortcode_regex(wp, tagnames)), m => do_shortcode_tag(wp, m));
	return unescape_invalid_shortcodes(content);
}
// @ports wp-includes/shortcodes.php apply_shortcodes 7.2
export const apply_shortcodes = do_shortcode;

// strtr() with single-character-pair tables, longest keys first, as PHP does.
const strtr = (s: string, pairs: Record<string, string>) => {
	const keys = Object.keys(pairs).sort((a, b) => b.length - a.length).map(preg_quote);
	return s.replace(new RegExp(keys.join('|'), 'g'), k => pairs[k]);
};

// @ports wp-includes/formatting.php get_html_split_regex 7.2 (PCRE's conditional as lookahead alternatives)
const HTML_SPLIT = /(<(?:(?=!--)!(?:-(?!->)[^-]*)*(?:-->)?|(?=!\[CDATA\[)!\[CDATA\[[^\]]*(?:\](?!\]>)[^\]]*)*(?:\]\]>)?|(?!!--|!\[CDATA\[)[^>]*>?))/;
// @ports wp-includes/formatting.php wp_html_split 7.2
export const wp_html_split = (input: string) => input.split(HTML_SPLIT);

// @ports wp-includes/kses.php wp_kses_hair_parse 7.2
function wp_kses_hair_parse(attr: string): string[] | false {
	if (attr === '') return [];
	const one = '(?:[_a-zA-Z][-_a-zA-Z0-9:.]*|\\[\\[?[^\\[\\]]+\\]\\]?)(?:\\s*=\\s*(?:"[^"]*"|\'[^\']*\'|[^\\s"\']+(?:\\s|$))|(?:\\s|$))\\s*';
	if (!new RegExp(`^(?:${one})+$`).test(attr)) return false;
	return [...attr.matchAll(new RegExp(one, 'g'))].map(m => m[0]);
}
// @ports wp-includes/kses.php wp_kses_attr_parse 7.2
export function wp_kses_attr_parse(element: string): string[] | false {
	const m = /^(<\s*)(\/\s*)?([a-zA-Z0-9]+\s*)([^>]*)(>?)$/.exec(element);
	if (!m) return false;
	const [, begin, slash = '', elname, attr_all, end] = m;
	if (slash !== '') return false; // closing elements do not get parsed
	const x = /\s*\/\s*$/.exec(attr_all);
	const xhtml_slash = x ? x[0] : '';
	const attrarr = wp_kses_hair_parse(x ? attr_all.slice(0, -xhtml_slash.length) : attr_all);
	if (attrarr === false) return false;
	return [begin + slash + elname, ...attrarr, xhtml_slash + end];
}

// @ports wp-includes/shortcodes.php do_shortcodes_in_html_tags 7.2
async function do_shortcodes_in_html_tags(wp: WP, content: string, ignore_html: boolean, tagnames: string[]): Promise<string> {
	content = strtr(content, { '&#91;': '&#091;', '&#93;': '&#093;' });
	const trans = { '[': '&#91;', ']': '&#93;' };
	const pattern = new RegExp(get_shortcode_regex(wp, tagnames));
	const textarr = wp_html_split(content);
	for (let i = 0; i < textarr.length; i++) {
		let element = textarr[i];
		if (element === '' || element[0] !== '<') continue;
		const noopen = !element.includes('['), noclose = !element.includes(']');
		if (noopen || noclose) {
			if (noopen !== noclose) textarr[i] = strtr(element, trans);
			continue;
		}
		if (ignore_html || element.startsWith('<!--') || element.startsWith('<![CDATA[')) { textarr[i] = strtr(element, trans); continue; }
		const attributes = wp_kses_attr_parse(element);
		if (attributes === false) {
			if (/^<\s*\[\[?[^[\]]+\]/.test(element)) [element] = await replace_async(element, pattern, m => do_shortcode_tag(wp, m));
			textarr[i] = strtr(element, trans);
			continue;
		}
		const front = attributes.shift()!, back = attributes.pop()!;
		for (let j = 0; j < attributes.length; j++) {
			const attr = attributes[j];
			const open = attr.indexOf('['), close = attr.indexOf(']');
			if (open < 0 || close < 0) continue;
			const dq = attr.indexOf('"'), sq = attr.indexOf("'");
			// A shortcode in the name position, or before any quote: unfiltered_html, so it runs as it is.
			if ((sq < 0 || open < sq) && (dq < 0 || open < dq)) [attributes[j]] = await replace_async(attr, pattern, m => do_shortcode_tag(wp, m));
			else {
				// In a quoted value: the result is filtered as the post context allows that attribute.
				const [new_attr, count] = await replace_async(attr, pattern, m => do_shortcode_tag(wp, m));
				if (count > 0) {
					const filtered = wp_kses_one_attr(new_attr, /[a-zA-Z0-9]+/.exec(front)![0]);
					if (filtered.trim() !== '') attributes[j] = filtered;
				}
			}
		}
		textarr[i] = strtr(front + attributes.join('') + back, trans);
	}
	return textarr.join('');
}

// @ports wp-includes/shortcodes.php unescape_invalid_shortcodes 7.2
export const unescape_invalid_shortcodes = (content: string) => strtr(content, { '&#91;': '[', '&#93;': ']' });

// @ports wp-includes/shortcodes.php get_shortcode_atts_regex 7.2
const ATTS = /([\w-]+)\s*=\s*"([^"]*)"(?:\s|$)|([\w-]+)\s*=\s*'([^']*)'(?:\s|$)|([\w-]+)\s*=\s*([^\s'"]+)(?:\s|$)|"([^"]*)"(?:\s|$)|'([^']*)'(?:\s|$)|(\S+)(?:\s|$)/g;

// stripcslashes() of one escape sequence.
function stripcslashes_one(seq: string): string {
	const c = seq.slice(1);
	const simple: Record<string, string> = { n: '\n', t: '\t', r: '\r', a: '\x07', v: '\v', b: '\b', f: '\f' };
	if (/^x[0-9A-Fa-f]{1,2}$/.test(c)) return String.fromCharCode(parseInt(c.slice(1), 16));
	if (/^[0-7]{1,3}$/.test(c)) return String.fromCharCode(parseInt(c, 8) & 0xff);
	return simple[c] ?? c;
}

// @ports wp-includes/shortcodes.php shortcode_parse_atts 7.2
export function shortcode_parse_atts(text: string): ShortcodeAtts {
	const decode = (value: string) => (!value.includes('\\') ? value : value.replace(/\\(?:x[0-9A-Fa-f]{1,2}|[0-7]{1,3}|.)/gs, seq => {
		const decoded = stripcslashes_one(seq);
		if (seq.length === 2) return decoded;
		return ({ '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' } as Record<string, string>)[decoded] ?? decoded;
	}));
	const atts: ShortcodeAtts = new Map();
	let n = 0;
	text = text.replace(/[\u00a0\u200b]+/g, ' ');
	for (const m of text.matchAll(ATTS)) {
		if (m[1]) atts.set(m[1].toLowerCase(), decode(m[2]));
		else if (m[3]) atts.set(m[3].toLowerCase(), decode(m[4]));
		else if (m[5]) atts.set(m[5].toLowerCase(), decode(m[6]));
		else if (m[7] !== undefined && m[7].length) atts.set(String(n++), decode(m[7]));
		else if (m[8] !== undefined && m[8].length) atts.set(String(n++), decode(m[8]));
		else if (m[9] !== undefined) atts.set(String(n++), decode(m[9]));
	}
	// Values with a < that is not part of whole tags are dropped.
	for (const [k, v] of atts) if (v.includes('<') && !/^[^<]*(?:<[^>]*>[^<]*)*$/.test(v)) atts.set(k, '');
	return atts;
}

// @ports wp-includes/shortcodes.php shortcode_atts 7.2 (no shortcode_atts_{$shortcode} filters)
export function shortcode_atts<T extends Record<string, string>>(pairs: T, atts: ShortcodeAtts): T {
	const out = {} as Record<string, string>;
	for (const [name, fallback] of Object.entries(pairs)) out[name] = atts.has(name) ? atts.get(name)! : fallback;
	return out as T;
}

// @ports wp-includes/shortcodes.php has_shortcode 7.2
export function has_shortcode(wp: WP, content: string, tag: string): boolean {
	if (!content.includes('[') || !shortcode_exists(wp, tag)) return false;
	for (const m of content.matchAll(new RegExp(get_shortcode_regex(wp), 'g'))) {
		if (m[2] === tag) return true;
		if (m[5] && has_shortcode(wp, m[5], tag)) return true;
	}
	return false;
}

// @ports wp-includes/shortcodes.php strip_shortcodes 7.2 (strip_shortcodes_tagnames: a caller's filter, as the one it adds around
// the call)
export async function strip_shortcodes(wp: WP, content: string, strip_shortcodes_tagnames?: (tags_to_remove: string[]) => string[]): Promise<string> {
	if (!content.includes('[')) return content;
	const tags = shortcode_tags(wp);
	if (!tags.size) return content;
	const present = new Set([...content.matchAll(/\[([^<>&/[\]\x00-\x20=]+)/g)].map(m => m[1]));
	let tags_to_remove = [...tags.keys()];
	if (strip_shortcodes_tagnames) tags_to_remove = strip_shortcodes_tagnames(tags_to_remove);
	const tagnames = tags_to_remove.filter(t => present.has(t));
	if (!tagnames.length) return content;
	content = await do_shortcodes_in_html_tags(wp, content, true, tagnames);
	// @ports wp-includes/shortcodes.php strip_shortcode_tag 7.2
	content = content.replace(new RegExp(get_shortcode_regex(wp, tagnames), 'g'), (all, open: string, _t, _a, _s, _c, close: string) =>
		(open === '[' && close === ']' ? all.slice(1, -1) : open + close));
	return unescape_invalid_shortcodes(content);
}

// @ports wp-includes/formatting.php shortcode_unautop 7.2 (wp_spaces_regexp's default)
export function shortcode_unautop(wp: WP, text: string): string {
	const tags = [...shortcode_tags(wp).keys()];
	if (!tags.length) return text;
	const spaces = '[\\r\\n\\t ]|\\u00a0|&nbsp;';
	const pattern = new RegExp('<p>(?:' + spaces + ')*'
		+ '(\\[(' + tags.map(preg_quote).join('|') + ')(?![\\w-])[^\\]\\/]*(?:\\/(?!\\])[^\\]\\/]*)*?'
		+ '(?:\\/\\]|\\](?:[^\\[]*(?:\\[(?!\\/\\2\\])[^\\[]*)*\\[\\/\\2\\])?))'
		+ '(?:' + spaces + ')*<\\/p>', 'g');
	return text.replace(pattern, '$1');
}
