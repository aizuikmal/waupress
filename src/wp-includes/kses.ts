// ← wp-includes/kses.php: the CSS filter WordPress runs on every style="" it builds, and wp_kses() as 7.2 runs it: the HTML API
// sanitizer (wp_sanitize_html_kses) for the 'strip' and 'post' contexts; protocols and entities for esc_url().
import { decode, read_character_reference } from './html-api/class-wp-html-decoder';
import POST_TAGS_JSON from './kses-allowed-post-tags.json' with { type: 'json' };
import { WP_HTML_Tag_Processor } from './html-api/class-wp-html-tag-processor';
import { json_decode, php_float_repr, PhpFloat } from '../php';

const ALLOWED = new Set(('background background-color background-image background-position background-repeat background-size background-attachment ' +
	'background-blend-mode background-clip -webkit-background-clip -webkit-text-fill-color border border-radius border-width border-color border-style ' +
	'border-right border-right-color border-right-style border-right-width border-bottom border-bottom-color border-bottom-left-radius ' +
	'border-bottom-right-radius border-bottom-style border-bottom-width border-left border-left-color border-left-style border-left-width border-top ' +
	'border-top-color border-top-left-radius border-top-right-radius border-top-style border-top-width border-spacing border-collapse caption-side ' +
	'columns column-count column-fill column-gap column-rule column-span column-width display color filter font font-family font-size font-style ' +
	'font-variant font-weight letter-spacing line-height text-align text-decoration text-indent text-shadow text-transform white-space height ' +
	'min-height max-height width min-width max-width margin margin-right margin-bottom margin-left margin-top margin-block-start margin-block-end ' +
	'margin-inline-start margin-inline-end padding padding-right padding-bottom padding-left padding-top padding-block-start padding-block-end ' +
	'padding-inline-start padding-inline-end flex flex-basis flex-direction flex-flow flex-grow flex-shrink flex-wrap gap row-gap ' +
	'grid-template-columns grid-auto-columns grid-column-start grid-column-end grid-column grid-column-gap grid-template-rows grid-auto-rows ' +
	'grid-row-start grid-row-end grid-row grid-row-gap grid-gap justify-content justify-items justify-self align-content align-items align-self clear ' +
	'cursor direction float list-style-type object-fit object-position opacity overflow vertical-align writing-mode position top right bottom left ' +
	'z-index box-shadow aspect-ratio container-type fill fill-opacity fill-rule stroke stroke-dasharray stroke-dashoffset stroke-linecap ' +
	'stroke-linejoin stroke-miterlimit stroke-opacity stroke-width color-interpolation color-interpolation-filters paint-order stop-color ' +
	'stop-opacity flood-color flood-opacity lighting-color marker marker-end marker-mid marker-start clip-path clip-rule mask mask-type cx cy r rx ry ' +
	'x y d alignment-baseline baseline-shift dominant-baseline glyph-orientation-horizontal glyph-orientation-vertical text-anchor unicode-bidi ' +
	'word-spacing font-size-adjust font-stretch color-rendering image-rendering shape-rendering text-rendering vector-effect transform ' +
	'transform-origin pointer-events visibility anchor-name anchor-scope position-anchor position-area position-try position-try-fallbacks ' +
	'position-try-order position-visibility').split(' '));
const URL_TYPES = new Set('background background-image cursor filter list-style list-style-image clip-path fill marker marker-end marker-mid marker-start mask stroke'.split(' '));
const GRADIENT_TYPES = new Set(['background', 'background-image']);
const FUNCTIONS = /\b(?:var|calc|min|max|minmax|clamp|repeat|matrix|matrix3d|perspective|rotate|rotate3d|rotateX|rotateY|rotateZ|scale|scale3d|scaleX|scaleY|scaleZ|skew|skewX|skewY|translate|translate3d|translateX|translateY|translateZ|circle|ellipse|inset|path|polygon|rect|shape|xywh)\(/g;

// Removes name(...) calls with balanced parentheses (PHP uses a recursive pattern).
function strip_functions(s: string): string {
	for (let m = FUNCTIONS.exec(s); m; m = FUNCTIONS.exec(s)) {
		let depth = 0, i = m.index + m[0].length - 1;
		for (; i < s.length; i++) { if (s[i] === '(') depth++; else if (s[i] === ')' && --depth === 0) break; }
		if (depth) { FUNCTIONS.lastIndex = 0; return s; }
		s = s.slice(0, m.index) + s.slice(i + 1);
		FUNCTIONS.lastIndex = m.index;
	}
	FUNCTIONS.lastIndex = 0;
	return s;
}

// @ports wp-includes/kses.php safecss_filter_attr 7.2 (url() protocols: http, https, relative)
export function safecss_filter_attr(css: string): string {
	const items = css.replace(/\0/g, '').replace(/[\n\r\t]/g, '').trim().split(';');
	const out: string[] = [];
	for (let item of items) {
		if (item === '') continue;
		item = item.trim();
		let test = item, found = false, url_attr = false, gradient_attr = false, value = '';
		if (!item.includes(':')) found = true;
		else {
			const at = item.indexOf(':');
			const prop = item.slice(0, at).trim();
			value = item.slice(at + 1);
			const custom = /^--[a-zA-Z0-9-_]+$/.test(prop);
			if (custom || ALLOWED.has(prop)) { found = true; url_attr = URL_TYPES.has(prop); gradient_attr = GRADIENT_TYPES.has(prop); }
			if (custom) { const v = value.trim(); url_attr = v.startsWith('url('); gradient_attr = v.includes('-gradient('); }
		}
		if (found && url_attr) {
			for (const u of value.match(/url\([^)]+\)/g) ?? []) {
				const url = u.match(/^url\(\s*(['"]?)(.*)(\1)\s*\)$/)?.[2]?.trim();
				if (!url || /^(javascript|data|vbscript):/i.test(url)) { found = false; break; }
				test = test.replace(u, '');
			}
		}
		if (found && gradient_attr) for (const g of test.match(/(?:repeating-)?(?:linear|radial|conic)-gradient\((?:[^()]|\([^()]*\))*\)/g) ?? []) test = test.replace(g, '');
		if (found) test = strip_functions(test);
		if (found && !/[\\(&=}]|\/\*/.test(test)) out.push(item);
	}
	return out.join(';');
}

// The post context's tags and their attributes: wp_kses_allowed_html( 'post' ) of 7.2 ($allowedposttags with MathML, each with
// _wp_add_global_attributes'; kses-allowed-post-tags.json, dumped from the reference). A spec is true, or constraints
// (wp_kses_check_attr_val).
type AttrSpec = true | Record<string, unknown>;
const POST_TAG_ATTRS = POST_TAGS_JSON as Record<string, Record<string, AttrSpec>>;
const POST_TAGS = new Set(Object.keys(POST_TAG_ATTRS));
// An attribute's spec on an element of the post context (data-* for the data- attributes).
const element_attribute_spec = (tag: string, name: string): AttrSpec | null => {
	const own = POST_TAG_ATTRS[tag]?.[name];
	if (own !== undefined) return own;
	return /^data-[a-z0-9_-]+$/.test(name) ? POST_TAG_ATTRS[tag]?.['data-*'] ?? null : null;
};

// @ports wp-includes/kses.php wp_kses_allowed_html 7.2 (the 'post' context's tag names, no wp_kses_allowed_html filters)
export const wp_kses_allowed_post_tags = (): ReadonlySet<string> => POST_TAGS;

// wp_kses_uri_attributes(): attributes whose values are URIs.
const URI_ATTRS = new Set(['action', 'archive', 'background', 'cite', 'classid', 'codebase', 'data', 'formaction', 'href', 'icon', 'longdesc', 'manifest', 'poster', 'profile', 'src', 'usemap', 'xmlns']);
// @ports wp-includes/functions.php wp_allowed_protocols 7.2 (no kses_allowed_protocols filters)
export const wp_allowed_protocols = () => ['http', 'https', 'ftp', 'ftps', 'mailto', 'news', 'irc', 'irc6', 'ircs', 'gopher', 'nntp', 'feed', 'telnet', 'mms', 'rtsp', 'sms', 'svn', 'tel', 'fax', 'xmpp', 'webcal', 'urn'];

// @ports wp-includes/kses.php wp_kses_no_null 7.2
export function wp_kses_no_null(content: string, slash_zero: 'remove' | 'keep' = 'remove'): string {
	content = content.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
	return slash_zero === 'remove' ? content.replace(/\\+0+/g, '') : content;
}

// @ports wp-includes/kses.php wp_kses_decode_entities 7.2
// @ports wp-includes/kses.php _wp_kses_decode_entities_chr 7.2 (chr(): one byte, as a character here)
// @ports wp-includes/kses.php _wp_kses_decode_entities_chr_hexdec 7.2
const wp_kses_decode_entities = (content: string) => content.replace(/&#([0-9]+);/g, (_m, d: string) => String.fromCharCode(Number(BigInt(d) % 256n)))
	.replace(/&#[Xx]([0-9A-Fa-f]+);/g, (_m, h: string) => String.fromCharCode(Number(BigInt(`0x${h}`) % 256n)));

// @ports wp-includes/kses.php wp_kses_bad_protocol_once2 7.2
function wp_kses_bad_protocol_once2(scheme: string, allowed_protocols: string[]): string {
	scheme = wp_kses_no_null(wp_kses_decode_entities(scheme).replace(/\s/g, '')).toLowerCase();
	return allowed_protocols.some(protocol => protocol.toLowerCase() === scheme) ? `${scheme}:` : '';
}

// @ports wp-includes/kses.php wp_kses_bad_protocol_once 7.2
function wp_kses_bad_protocol_once(content: string, allowed_protocols: string[], count = 1): string {
	content = content.replace(/(&#0*58(?![;0-9])|&#x0*3a(?![;a-f0-9]))/gi, '$1;');
	const m = /:|&#0*58;|&#x0*3a;|&colon;/i.exec(content); // preg_split( …, 2 )
	if (m && !/\/\?/.test(content.slice(0, m.index))) {
		const before = content.slice(0, m.index);
		content = content.slice(m.index + m[0].length).replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, ''); // trim()
		const protocol = wp_kses_bad_protocol_once2(before, allowed_protocols);
		if (protocol === 'feed:') {
			if (count > 2) return '';
			content = wp_kses_bad_protocol_once(content, allowed_protocols, ++count);
			if (content === '' || content === '0') return content; // empty()
		}
		content = protocol + content;
	}
	return content;
}

// @ports wp-includes/kses.php wp_kses_bad_protocol 7.2
export function wp_kses_bad_protocol(content: string, allowed_protocols: string[] = wp_allowed_protocols()): string {
	content = wp_kses_no_null(content);
	// Short-circuit if the string starts with `https://` or `http://`. Most common cases.
	if ((content.startsWith('https://') && allowed_protocols.includes('https')) || (content.startsWith('http://') && allowed_protocols.includes('http'))) return content;
	let iterations = 0, original_content: string;
	do {
		original_content = content;
		content = wp_kses_bad_protocol_once(content, allowed_protocols);
	} while (original_content !== content && ++iterations < 6);
	return original_content !== content ? '' : content;
}

// $allowedentitynames (kses.php 7.2)
const ALLOWED_ENTITY_NAMES = new Set('nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn acute micro para middot cedil ordm raquo iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml quot amp lt gt apos OElig oelig Scaron scaron Yuml circ tilde ensp emsp thinsp zwnj zwj lrm rlm ndash mdash lsquo rsquo sbquo ldquo rdquo bdquo dagger Dagger permil lsaquo rsaquo euro fnof Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho Sigma Tau Upsilon Phi Chi Psi Omega alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigmaf sigma tau upsilon phi chi psi omega thetasym upsih piv bull hellip prime Prime oline frasl weierp image real trade alefsym larr uarr rarr darr harr crarr lArr uArr rArr dArr hArr forall part exist empty nabla isin notin ni prod sum minus lowast radic prop infin ang and or cap cup int sim cong asymp ne equiv le ge sub sup nsub sube supe oplus otimes perp sdot lceil rceil lfloor rfloor lang rang loz spades clubs hearts diams sup1 sup2 sup3 frac14 frac12 frac34 there4'.split(' '));
// @ports wp-includes/kses.php valid_unicode 7.2
const valid_unicode = (i: number) => i === 0x9 || i === 0xA || i === 0xD || (i >= 0x20 && i <= 0xD7FF) || (i >= 0xE000 && i <= 0xFFFD) || (i >= 0x10000 && i <= 0x10FFFF);
// @ports wp-includes/kses.php wp_kses_normalize_entities 7.2 (the 'html' context)
// @ports wp-includes/kses.php wp_kses_named_entities 7.2
// @ports wp-includes/kses.php wp_kses_normalize_entities2 7.2
// @ports wp-includes/kses.php wp_kses_normalize_entities3 7.2
export function wp_kses_normalize_entities(content: string): string {
	// Disarm all entities by converting & to &amp;
	content = content.replaceAll('&', '&amp;');
	content = content.replace(/&amp;#(0*[1-9][0-9]{0,6});/g, (_m, i: string) =>
		(valid_unicode(Number.parseInt(i, 10)) ? `&#${i.replace(/^0+/, '').padStart(3, '0')};` : `&amp;#${i};`));
	content = content.replace(/&amp;#[Xx](0*[1-9A-Fa-f][0-9A-Fa-f]{0,5});/g, (_m, h: string) =>
		(valid_unicode(Number.parseInt(h, 16)) ? `&#x${h.replace(/^0+/, '')};` : `&amp;#x${h};`));
	return content.replace(/&amp;([A-Za-z]{2,8}[0-9]{0,2});/g, (_m, i: string) => (ALLOWED_ENTITY_NAMES.has(i) ? `&${i};` : `&amp;${i};`));
}

// ---- The HTML API sanitizer (wp_sanitize_html_kses), 7.2's wp_kses() ----

// @ports wp-includes/kses.php wp_sanitize_html_kses 7.2 (its processor's normalize_text: a span of text or of an attribute's
// value, character references normalized: invalid ones' & escaped, numeric ones rebuilt, a named one's missing semicolon added)
function normalize_text(context: 'data' | 'attribute', html: string, start: number, length: number): string {
	let output = '', at = start, was_at = start;
	const end = start + length;
	while (at < end) {
		const amp = html.indexOf('&', at);
		const next_at = amp < 0 || amp >= end ? end : amp;
		if (next_at >= end) break;
		const ref = read_character_reference(context, html, next_at);
		const remaining_length = start + length - next_at;
		// A reference that runs past the span (an attribute's closing quote): read again within the span.
		if (end < html.length && ((ref !== null && ref.length > remaining_length) || (ref === null && context === 'attribute' && remaining_length <= 7))) {
			output += html.slice(was_at, next_at) + normalize_text(context, html.slice(next_at, next_at + remaining_length), 0, remaining_length);
			was_at = end;
			break;
		}
		// A literal "&" (no reference): escaped.
		if (ref === null) {
			output += `${html.slice(was_at, next_at)}&amp;`;
			at = next_at + 1;
			was_at = at;
			continue;
		}
		const has_semicolon = html[next_at + ref.length - 1] === ';';
		if (html[next_at + 1] === '#') {
			const digits_end = next_at + ref.length - (has_semicolon ? 1 : 0);
			const hex_sigil = html[next_at + 2];
			const is_hex = hex_sigil === 'x' || hex_sigil === 'X';
			const digits_at = next_at + (is_hex ? 3 : 2);
			let zero_count = 0;
			while (digits_at + zero_count < digits_end && html[digits_at + zero_count] === '0') zero_count++;
			const digit_count = digits_end - (digits_at + zero_count);
			const digits = html.slice(digits_at + zero_count, digits_end);
			const has_no_lowers = !/[abcdef]/.test(digits);
			// An invalid reference (it stands for U+FFFD but does not spell it): the replacement character itself.
			if (ref.decoded === '�' && (digit_count === 0 || digits.toUpperCase() !== (is_hex ? 'FFFD' : '65533'))) {
				output += `${html.slice(was_at, next_at)}�`;
				at = next_at + ref.length;
				was_at = at;
				continue;
			}
			// Fully-normalized numeric character references may be passed through.
			if (zero_count === 0 && has_semicolon && (!is_hex || (hex_sigil === 'x' && has_no_lowers))) {
				at = next_at + ref.length;
				continue;
			}
			// Otherwise rebuild them.
			output += `${html.slice(was_at, next_at)}&#${is_hex ? 'x' : ''}${digits.toUpperCase()};`;
			at = next_at + ref.length;
			was_at = at;
			continue;
		}
		// Semicolon-terminated named character references may pass through.
		if (has_semicolon) {
			at = next_at + ref.length;
			continue;
		}
		// Otherwise add the missing semicolon.
		output += `${html.slice(was_at, next_at + ref.length)};`;
		at = next_at + ref.length;
		was_at = at;
	}
	if (start === was_at) output = html.slice(start, start + length);
	else if (was_at < end) output += html.slice(was_at, end);
	return context === 'attribute'
		? output.replace(/[<>"']/g, c => ({ '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!)
		: output.replace(/[<>]/g, c => (c === '<' ? '&lt;' : '&gt;'));
}

// ---- The tokenizer the sanitizer walks: WP_HTML_Tag_Processor::next_token ----

type TokenType = '#tag' | '#text' | '#comment' | '#doctype' | '#cdata-section' | '#presumptuous-tag' | '#funky-comment' | '#processing-instruction';
type CommentType = 'COMMENT_AS_HTML_COMMENT' | 'COMMENT_AS_ABRUPTLY_CLOSED_COMMENT' | 'COMMENT_AS_INVALID_HTML' | 'COMMENT_AS_CDATA_LOOKALIKE' | 'COMMENT_AS_PI_NODE_LOOKALIKE';
// A token: its span, the span of its text (a comment's, a special atomic element's contents…), and for a tag its name, whether
// it closes, its self-closing flag and its attributes (by lower-cased name, the first of duplicates; quoted value spans).
type HtmlAttr = { name: string; start: number; length: number; value_starts_at: number; value_length: number; is_true: boolean };
type HtmlToken = {
	type: TokenType; start: number; length: number; text_starts_at: number; text_length: number; comment_type?: CommentType;
	tag?: string; closer?: boolean; self_closing?: boolean; attrs?: Map<string, HtmlAttr>;
};

const WS = ' \t\f\r\n';
const strspn = (s: string, chars: string, at: number, max = Infinity) => { let n = 0; while (at + n < s.length && n < max && chars.includes(s[at + n])) n++; return n; };
const strcspn = (s: string, chars: string, at: number, max = Infinity) => { let n = 0; while (at + n < s.length && n < max && !chars.includes(s[at + n])) n++; return n; };
const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

// @ports wp-includes/html-api/class-wp-html-tag-processor.php WP_HTML_Tag_Processor 7.2 (next_token: parse_next_tag,
// parse_next_attribute, skip_rcdata, skip_rawtext, skip_script_data; the parsing namespace; the special atomic elements'
// contents unless inserts_special_atomic_elements says otherwise)
class KsesTokenizer {
	at = 0;
	done = false;
	namespace: 'html' | 'svg' | 'math' = 'html';
	inserts_special_atomic_elements = true;
	skip_newline_at = -1;
	constructor(readonly html: string) {}

	// parse_next_attribute(): false at the tag's end ('>' reached: closing), null on incomplete input.
	private parse_next_attribute(t: HtmlToken): boolean | null {
		const html = this.html, doc_length = html.length;
		const skipped = strspn(html, `${WS}/`, this.at);
		this.at += skipped;
		if (this.at >= doc_length) return null;
		if (html[this.at] === '>') {
			if (skipped > 0 && html[this.at - 1] === '/') t.self_closing = true;
			return false;
		}
		const name_length = html[this.at] === '=' ? 1 + strcspn(html, `=/>${WS}`, this.at + 1) : strcspn(html, `=/>${WS}`, this.at);
		if (name_length === 0 || this.at + name_length >= doc_length) return false;
		const attribute_start = this.at;
		const attribute_name = html.slice(attribute_start, attribute_start + name_length);
		this.at += name_length;
		this.at += strspn(html, WS, this.at);
		if (this.at >= doc_length) return null;
		const has_value = html[this.at] === '=';
		let value_start: number, value_length: number, attribute_end: number;
		if (has_value) {
			++this.at;
			this.at += strspn(html, WS, this.at);
			if (this.at >= doc_length) return null;
			const q = html[this.at];
			if (q === "'" || q === '"') {
				value_start = this.at + 1;
				let end_quote_at = html.indexOf(q, value_start);
				if (end_quote_at < 0) end_quote_at = doc_length;
				value_length = end_quote_at - value_start;
				attribute_end = end_quote_at + 1;
			} else {
				value_start = this.at;
				value_length = strcspn(html, `>${WS}`, value_start);
				attribute_end = value_start + value_length;
			}
			this.at = attribute_end;
		} else { value_start = this.at; value_length = 0; attribute_end = attribute_start + name_length; }
		if (attribute_end >= doc_length) return null;
		if (t.closer) return true;
		const name = attribute_name.toLowerCase();
		if (!t.attrs!.has(name)) t.attrs!.set(name, { name, start: attribute_start, length: attribute_end - attribute_start, value_starts_at: value_start, value_length, is_true: !has_value });
		return true;
	}

	// skip_rcdata() / skip_rawtext(): to the matching closer; false when there is none.
	private skip_rcdata(tag_name: string, t: HtmlToken): boolean {
		const html = this.html, doc_length = html.length, tag_length = tag_name.length;
		let at = this.at;
		while (at >= 0 && at < doc_length) {
			at = html.indexOf('</', at);
			if (at < 0 || at + 2 + tag_length >= doc_length) return false;
			const closer_at = at;
			at += 2;
			let i = 0;
			for (; i < tag_length; i++) if (html[at + i].toUpperCase() !== tag_name[i]) break;
			if (i < tag_length) { at += i; continue; }
			at += tag_length;
			this.at = at;
			if (at >= doc_length) return false;
			if (!`${WS}/>`.includes(html[at])) continue;
			const probe: HtmlToken = { ...t, closer: true, attrs: new Map() };
			while (this.parse_next_attribute(probe)) { /* the closer's attributes */ }
			at = this.at;
			if (at >= doc_length) return false;
			if (html[at] === '>') { this.at = at + 1; t.text_length = closer_at - t.text_starts_at; return true; }
			if (at + 1 >= doc_length) return false;
			if (html[at] === '/' && html[at + 1] === '>') { this.at = at + 2; t.text_length = closer_at - t.text_starts_at; return true; }
		}
		return false;
	}

	// skip_script_data()
	private skip_script_data(t: HtmlToken): boolean {
		const html = this.html, doc_length = html.length;
		let state: 'unescaped' | 'escaped' | 'double-escaped' = 'unescaped';
		let at = this.at;
		while (at < doc_length) {
			at += strcspn(html, '-<', at);
			if (at + 8 >= doc_length) return false;
			if (html[at] === '-' && html[at + 1] === '-' && html[at + 2] === '>') { at += 3; state = 'unescaped'; continue; }
			if (html[at++] !== '<') continue;
			if (state === 'unescaped' && html[at] === '!' && html[at + 1] === '-' && html[at + 2] === '-') {
				at += 3;
				at += strspn(html, '-', at);
				if (at < doc_length && html[at] === '>') { ++at; continue; }
				state = 'escaped';
				continue;
			}
			let closer_potentially_starts_at = -1, is_closing = false;
			if (html[at] === '/') { closer_potentially_starts_at = at - 1; is_closing = true; ++at; }
			if (html.slice(at, at + 6).toLowerCase() !== 'script') continue;
			at += 6;
			if (!`>${WS}/`.includes(html[at])) continue;
			if (state === 'escaped' && !is_closing) { state = 'double-escaped'; continue; }
			if (state === 'double-escaped' && is_closing) { state = 'escaped'; continue; }
			if (is_closing) {
				this.at = at;
				if (this.at >= doc_length) return false;
				const probe: HtmlToken = { ...t, closer: true, attrs: new Map() };
				while (this.parse_next_attribute(probe)) { /* the closer's attributes */ }
				if (this.at >= doc_length) return false;
				if (html[this.at] === '>') { ++this.at; t.text_length = closer_potentially_starts_at - t.text_starts_at; return true; }
			}
			++at;
		}
		return false;
	}

	// next_token(): the next token, or null when the document is done (or what is left is incomplete).
	next_token(): HtmlToken | null {
		if (this.done) return null;
		const html = this.html, doc_length = html.length;
		const was_at = this.at;
		if (was_at >= doc_length) { this.done = true; return null; }
		const incomplete = () => { this.done = true; this.at = was_at; return null; };
		let at = was_at;
		while (at < doc_length) {
			const lt = html.indexOf('<', at);
			if (lt < 0) break;
			at = lt;
			if (at > was_at) {
				if (!`!/?${LETTERS}`.includes(html[at + 1] ?? ' ')) { ++at; continue; }
				this.at = at;
				return { type: '#text', start: was_at, length: at - was_at, text_starts_at: was_at, text_length: at - was_at };
			}
			const token_starts_at = at;
			const closer = html[at + 1] === '/';
			if (closer) ++at;
			const prefix = strspn(html, LETTERS, at + 1);
			if (prefix > 0) {
				++at;
				const name_length = prefix + strcspn(html, `${WS}/>`, at + prefix);
				const t: HtmlToken = { type: '#tag', start: token_starts_at, length: 0, text_starts_at: -1, text_length: 0, tag: html.slice(at, at + name_length).replaceAll('\0', '�').toUpperCase(), closer, self_closing: false, attrs: new Map() };
				this.at = at + name_length;
				let r: boolean | null;
				while ((r = this.parse_next_attribute(t)) === true) { /* the attributes */ }
				if (r === null || this.at >= doc_length) return incomplete();
				const tag_ends_at = html.indexOf('>', this.at);
				if (tag_ends_at < 0) return incomplete();
				this.at = tag_ends_at + 1;
				t.length = this.at - t.start;
				if (closer || this.namespace !== 'html') return t;
				const name = t.tag!;
				if (name === 'LISTING' || name === 'PRE') { this.skip_newline_at = this.at; return t; }
				if (!['SCRIPT', 'TEXTAREA', 'TITLE', 'IFRAME', 'NOEMBED', 'NOFRAMES', 'STYLE', 'XMP'].includes(name)) return t;
				// Leave the contents of an ignored special atomic element to be parsed as markup.
				if (!this.inserts_special_atomic_elements) return t;
				t.text_starts_at = this.at;
				const found = name === 'SCRIPT' ? this.skip_script_data(t) : this.skip_rcdata(name, t);
				if (!found) return incomplete();
				t.length = this.at - t.start;
				return t;
			}
			if (at + 1 >= doc_length) return incomplete();
			if (!closer && html[at + 1] === '!') {
				if (html.startsWith('--', at + 2)) {
					let closer_at = at + 4;
					if (doc_length <= closer_at) return incomplete();
					const dashes = strspn(html, '-', closer_at);
					if (doc_length <= dashes + closer_at) return incomplete();
					if (html[closer_at + dashes] === '>') {
						this.at = closer_at + dashes + 1;
						const t: HtmlToken = { type: '#comment', start: token_starts_at, length: this.at - token_starts_at, text_starts_at: -1, text_length: 0, comment_type: 'COMMENT_AS_ABRUPTLY_CLOSED_COMMENT' };
						// Only provide modifiable text if the token is long enough to contain it.
						if (dashes >= 2) { t.comment_type = 'COMMENT_AS_HTML_COMMENT'; t.text_starts_at = token_starts_at + 4; t.text_length = dashes - 2; }
						return t;
					}
					--closer_at;
					while (++closer_at < doc_length) {
						closer_at = html.indexOf('--', closer_at);
						if (closer_at < 0) return incomplete();
						if (closer_at + 2 < doc_length && html[closer_at + 2] === '>') {
							this.at = closer_at + 3;
							return { type: '#comment', start: token_starts_at, length: this.at - token_starts_at, text_starts_at: token_starts_at + 4, text_length: closer_at - token_starts_at - 4, comment_type: 'COMMENT_AS_HTML_COMMENT' };
						}
						if (closer_at + 3 < doc_length && html[closer_at + 2] === '!' && html[closer_at + 3] === '>') {
							this.at = closer_at + 4;
							return { type: '#comment', start: token_starts_at, length: this.at - token_starts_at, text_starts_at: token_starts_at + 4, text_length: closer_at - token_starts_at - 4, comment_type: 'COMMENT_AS_HTML_COMMENT' };
						}
					}
				}
				if (doc_length > at + 8 && html.slice(at + 2, at + 9).toUpperCase() === 'DOCTYPE') {
					const closer_at = html.indexOf('>', at + 9);
					if (closer_at < 0) return incomplete();
					this.at = closer_at + 1;
					return { type: '#doctype', start: token_starts_at, length: this.at - token_starts_at, text_starts_at: token_starts_at + 9, text_length: closer_at - token_starts_at - 9 };
				}
				if (this.namespace !== 'html' && html.length > at + 8 && html.slice(at + 2, at + 9) === '[CDATA[') {
					const closer_at = html.indexOf(']]>', at + 9);
					if (closer_at < 0) return incomplete();
					this.at = closer_at + 3;
					return { type: '#cdata-section', start: token_starts_at, length: this.at - token_starts_at, text_starts_at: at + 9, text_length: closer_at - at - 9 };
				}
				const closer_at = html.indexOf('>', at + 1);
				if (closer_at < 0) return incomplete();
				this.at = closer_at + 1;
				const t: HtmlToken = { type: '#comment', start: token_starts_at, length: this.at - token_starts_at, text_starts_at: token_starts_at + 2, text_length: closer_at - token_starts_at - 2, comment_type: 'COMMENT_AS_INVALID_HTML' };
				if (t.length >= 10 && html.slice(token_starts_at + 2, token_starts_at + 9) === '[CDATA[' && html[closer_at - 1] === ']' && html[closer_at - 2] === ']') {
					t.comment_type = 'COMMENT_AS_CDATA_LOOKALIKE'; t.text_starts_at += 7; t.text_length -= 9;
				}
				return t;
			}
			if (html[at + 1] === '>') {
				// `<>` is interpreted as plaintext.
				if (!closer) { ++at; continue; }
				this.at = at + 2;
				return { type: '#presumptuous-tag', start: token_starts_at, length: this.at - token_starts_at, text_starts_at: -1, text_length: 0 };
			}
			if (!closer && html[at + 1] === '?') {
				const closer_at = html.indexOf('>', at + 2);
				if (closer_at < 0) return incomplete();
				const target_at = at + 2;
				let target_length = 0;
				if (/[A-Za-z_]/.test(html[target_at])) target_length = 1 + strspn(html, `${LETTERS}0123456789_-`, target_at + 1);
				const target = html.slice(target_at, target_at + target_length).toLowerCase();
				const is_valid_pi = target_length !== 0 && `${WS}?>`.includes(html[target_at + target_length]) && target !== 'xml' && target !== 'xml-stylesheet';
				this.at = closer_at + 1;
				if (is_valid_pi) return { type: '#processing-instruction', start: token_starts_at, length: this.at - token_starts_at, text_starts_at: -1, text_length: 0 };
				// (a PI node look-alike is a comment the sanitizer leaves out as any other invalid one)
				return { type: '#comment', start: token_starts_at, length: this.at - token_starts_at, text_starts_at: token_starts_at + 2, text_length: closer_at - token_starts_at - 2, comment_type: 'COMMENT_AS_INVALID_HTML' };
			}
			if (closer) {
				if (at + 3 > doc_length) return incomplete();
				const closer_at = html.indexOf('>', at + 2);
				if (closer_at < 0) return incomplete();
				this.at = closer_at + 1;
				return { type: '#funky-comment', start: token_starts_at, length: this.at - token_starts_at, text_starts_at: token_starts_at + 2, text_length: closer_at - token_starts_at - 2 };
			}
			++at;
		}
		this.at = doc_length;
		return { type: '#text', start: was_at, length: doc_length - was_at, text_starts_at: was_at, text_length: doc_length - was_at };
	}

	// get_modifiable_text(): a token's text, newlines normalized; comments' and raw text not decoded, the rest decoded.
	modifiable_text(t: HtmlToken): string {
		if (t.text_starts_at < 0 || t.text_length === 0) return '';
		const text = this.html.slice(t.text_starts_at, t.text_starts_at + t.text_length).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
		if (t.type !== '#tag' || ['SCRIPT', 'IFRAME', 'NOEMBED', 'NOFRAMES', 'STYLE', 'XMP'].includes(t.tag!)) return text.replaceAll('\0', '�');
		let decoded = decode('data', text);
		if (decoded[0] === '\n' && t.tag === 'TEXTAREA') decoded = decoded.slice(1);
		return decoded.replaceAll('\0', '�');
	}
}

// ---- Block delimiters in comments: WP_Block_Processor's reading of one ----

type BlockDelimiter = { type: 'opener' | 'closer' | 'void'; block_type: string; json: string | null };
// @ports wp-includes/class-wp-block-processor.php WP_Block_Processor::next_token 7.2 (a comment that is a block delimiter, from its
// start: its kind, its block type (core/ implicit) and its JSON attributes' text; anything else is HTML)
function read_block_delimiter(text: string): BlockDelimiter | null {
	const end = text.length;
	if (!text.startsWith('<!--')) return null;
	const ws_at = 4;
	const ws_length = strspn(text, WS, ws_at);
	if (ws_length === 0) return null;
	let wp_at = ws_at + ws_length;
	let has_closer = false;
	if (text[wp_at] === '/') { has_closer = true; ++wp_at; }
	if (!text.startsWith('wp:', wp_at)) return null;
	const namespace_at = wp_at + 3;
	if (!(text[namespace_at] >= 'a' && text[namespace_at] <= 'z')) return null;
	const NAME = 'abcdefghijklmnopqrstuvwxyz0123456789-_';
	const namespace_length = 1 + strspn(text, NAME, namespace_at + 1);
	const separator_at = namespace_at + namespace_length;
	if (separator_at >= end) return null;
	let name_at = namespace_at, name_length = namespace_length;
	if (text[separator_at] === '/') {
		name_at = separator_at + 1;
		if (!(text[name_at] >= 'a' && text[name_at] <= 'z')) return null;
		name_length = 1 + strspn(text, NAME, name_at + 1);
	}
	if (name_at + name_length >= end) return null;
	const after_name_ws = strspn(text, WS, name_at + name_length);
	const json_at = name_at + name_length + after_name_ws;
	if (json_at >= end || after_name_ws === 0) return null;
	const has_json = text[json_at] === '{';
	// find_html_comment_end(): the token is the whole comment
	if (!text.endsWith('-->') || text.endsWith('--!>')) return null;
	const comment_closing_at = end - 3;
	const has_void_flag = text[comment_closing_at - 1] === '/';
	const void_flag_length = has_void_flag ? 1 : 0;
	let json: string | null = null;
	if (!has_json) {
		if (name_at + name_length + after_name_ws !== comment_closing_at - void_flag_length) return null;
	} else {
		let json_length = 0, after_json_ws = 0;
		for (let char_at = comment_closing_at - void_flag_length - 1; char_at > json_at; char_at--) {
			const c = text[char_at];
			if (WS.includes(c)) { ++after_json_ws; continue; }
			if (c === '}') { json_length = char_at - json_at + 1; break; }
			return null;
		}
		if (json_length === 0 || after_json_ws === 0) return null;
		json = text.slice(json_at, json_at + json_length);
	}
	const block_type = text.slice(namespace_at, name_at + name_length);
	return { type: has_void_flag ? 'void' : has_closer ? 'closer' : 'opener', block_type: block_type.includes('/') ? block_type : `core/${block_type}`, json };
}

// A PHP value as json_decode( …, JSON_OBJECT_AS_ARRAY ) makes it (php.ts json_decode, PHP's numbers): objects are ordered arrays
// (Maps, integer-like keys kept in place), floats PhpFloat, integers past 2^53 bigint.
type PhpJson = string | number | bigint | PhpFloat | boolean | null | PhpJson[] | Map<string, PhpJson>;
// (json_encode() fails on INF and NAN: wp_json_encode() returns false)
class JsonEncodeFailure extends Error {}
// wp_json_encode( …, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ): an array with the keys 0…n-1 in order is a list, an empty
// one is [] (also from {}); a float as PHP prints it (serialize_precision -1).
function php_json_encode(v: PhpJson): string {
	if (v instanceof Map) {
		const keys = [...v.keys()];
		if (keys.every((k, i) => k === String(i))) return `[${[...v.values()].map(php_json_encode).join(',')}]`;
		return `{${keys.map(k => `${JSON.stringify(k).replace(/[\u2028\u2029]/g, c => `\\u${c.charCodeAt(0).toString(16)}`)}:${php_json_encode(v.get(k)!)}`).join(',')}}`;
	}
	if (Array.isArray(v)) return `[${v.map(php_json_encode).join(',')}]`;
	if (v instanceof PhpFloat) {
		if (!Number.isFinite(v.value)) throw new JsonEncodeFailure();
		return php_float_repr(v.value);
	}
	if (typeof v === 'bigint') return String(v);
	return JSON.stringify(v).replace(/[\u2028\u2029]/g, c => `\\u${c.charCodeAt(0).toString(16)}`);
}
// @ports wp-includes/blocks.php serialize_block_attributes 7.2 (wp_json_encode()'s false: strtr() of it is '')
const serialize_block_attributes = (attributes: PhpJson) => {
	let json: string;
	try { json = php_json_encode(attributes); } catch (e) { if (e instanceof JsonEncodeFailure) return ''; throw e; }
	return json.replace(/\\\\|--|<|>|&|\\"/g, m => ({ '\\\\': '\\u005c', '--': '\\u002d\\u002d', '<': '\\u003c', '>': '\\u003e', '&': '\\u0026', '\\"': '\\u0022' })[m]!);
};

// @ports wp-includes/blocks.php filter_block_kses_value 7.2 (keys and string values through wp_kses; a template part's tagName
// kept only when it is an allowed element)
function filter_block_kses_value(value: PhpJson, allowed_html: AllowedHtmlArg, block_name: string): PhpJson {
	if (value instanceof Map) {
		const out = new Map<string, PhpJson>();
		for (const [key, inner] of value) {
			const filtered_key = String(filter_block_kses_value(key, allowed_html, block_name));
			let filtered_value = filter_block_kses_value(inner, allowed_html, block_name);
			// @ports wp-includes/blocks.php filter_block_core_template_part_attributes 7.2
			if (block_name === 'core/template-part' && filtered_key === 'tagName' && filtered_value) {
				filtered_value = resolve_allowed_html(allowed_html).has(String(filtered_value)) ? filtered_value : '';
			}
			out.delete(key);
			out.set(filtered_key, filtered_value);
		}
		return out;
	}
	if (Array.isArray(value)) return value.map(v => filter_block_kses_value(v, allowed_html, block_name));
	if (typeof value === 'string') return wp_sanitize_html_kses(value, allowed_html);
	return value;
}

// ---- The sanitizer ----

// What wp_kses is given: a context name, or the allowed elements with their attributes' specifications.
export type AllowedHtml = Record<string, Record<string, AttrSpec>>;
type AllowedHtmlArg = 'strip' | 'post' | AllowedHtml;
// wp_kses_allowed_html(): the allowed elements, each with its attributes.
const POST_RESOLVED = new Map(Object.entries(POST_TAG_ATTRS));
const resolve_allowed_html = (a: AllowedHtmlArg): Map<string, Record<string, AttrSpec>> => (a === 'post' ? POST_RESOLVED : a === 'strip' ? new Map() : new Map(Object.entries(a)));

// @ports wp-includes/kses.php _wp_kses_restricts_attribute_values 7.2
function _wp_kses_restricts_attribute_values(allowed_attributes: Record<string, AttrSpec>): boolean {
	for (const rules of Object.values(allowed_attributes)) {
		if (rules === true || typeof rules !== 'object') continue;
		if (Object.keys(rules).some(rule => !['required', 'valueless'].includes(rule.toLowerCase()))) return true;
	}
	return false;
}
// @ports wp-includes/kses.php _wp_kses_directive_binds_value_restricted_attribute 7.2
function _wp_kses_directive_binds_value_restricted_attribute(directive_name: string, allowed_attributes: Record<string, AttrSpec>): boolean {
	if (!directive_name.startsWith('data-wp-bind--') || !_wp_kses_restricts_attribute_values(allowed_attributes)) return false;
	const bound_attribute = directive_name.slice('data-wp-bind--'.length);
	const bound_attributes = [bound_attribute];
	const unique_id_index = bound_attribute.indexOf('---');
	if (unique_id_index >= 0) bound_attributes.push(bound_attribute.slice(0, unique_id_index));
	for (const attribute_name of bound_attributes) {
		let rules: AttrSpec | undefined;
		if (attribute_name in allowed_attributes) rules = allowed_attributes[attribute_name];
		else if (/^data-[a-z0-9_-]+$/.test(attribute_name) && 'data-*' in allowed_attributes) rules = allowed_attributes['data-*'];
		else return true;
		if (!rules || typeof rules === 'object') return true;
	}
	return false;
}

// @ports wp-includes/kses.php _wp_kses_allow_pdf_objects 7.2 (the site's uploads host)
const _wp_kses_allow_pdf_objects = (url: string) => {
	if (url.includes('?') || url.includes('#') || !url.endsWith('.pdf')) return false;
	const host = kses_site.host;
	return url.startsWith(`http://${host}/`) || url.startsWith(`https://${host}/`);
};
// The site whose uploads _wp_kses_allow_pdf_objects trusts (set by the request: wp_kses_set_site).
const kses_site = { host: '' };
export const wp_kses_set_site = (siteurl: string) => { try { kses_site.host = new URL(siteurl).host; } catch { kses_site.host = ''; } };

// @ports wp-includes/kses.php wp_kses_check_attr_val 7.2
function wp_kses_check_attr_val(value: string, vless: 'y' | 'n', checkname: string, checkvalue: unknown): boolean {
	switch (checkname.toLowerCase()) {
		case 'maxlen': return !(new TextEncoder().encode(value).length > Number(checkvalue));
		case 'minlen': return !(new TextEncoder().encode(value).length < Number(checkvalue));
		case 'maxval': return /^\s{0,6}[0-9]{1,6}\s{0,6}$/.test(value) && !(Number(value) > Number(checkvalue));
		case 'minval': return /^\s{0,6}[0-9]{1,6}\s{0,6}$/.test(value) && !(Number(value) < Number(checkvalue));
		case 'valueless': return String(checkvalue).toLowerCase() === vless;
		case 'values': return Array.isArray(checkvalue) && checkvalue.includes(value.toLowerCase());
		case 'value_callback':
			if (checkvalue === '_wp_kses_allow_pdf_objects') return _wp_kses_allow_pdf_objects(value);
			throw new Error(`wp_kses's value callback ${String(checkvalue)} is not ported yet.`);
	}
	return true;
}

const SPECIAL_ATOMIC = ['IFRAME', 'NOEMBED', 'NOFRAMES', 'SCRIPT', 'STYLE', 'TEXTAREA', 'TITLE', 'XMP'];
const VOID = ['AREA', 'BASE', 'BASEFONT', 'BGSOUND', 'BR', 'COL', 'EMBED', 'FRAME', 'HR', 'IMG', 'INPUT', 'KEYGEN', 'LINK', 'META', 'PARAM', 'SOURCE', 'TRACK', 'WBR'];

// @ports wp-includes/kses.php wp_sanitize_html_kses 7.2 (its processor's sanitize() and could_escape_foreign_content; the
// special atomic elements a context allows: IFRAME, NOEMBED, NOFRAMES, TEXTAREA, TITLE and XMP (an allowed SCRIPT or STYLE is not
// ported yet); no pre_kses filters but WordPress's own, which return the content unchanged in the HTML API's operating mode)
function wp_sanitize_html_kses(content: string, specified_allowed_html: AllowedHtmlArg): string {
	const allowed_protocols = wp_allowed_protocols();
	const allowed_html = resolve_allowed_html(specified_allowed_html);
	// Preserve legacy behavior of stripping unwanted C0 control characters.
	const html = content.replace(/[\x01-\x08\x0B\x0C\x0E-\x1F]/g, '');
	const p = new KsesTokenizer(html);
	let template_depth = 0;
	let output = '';
	let input_special_newline_at = -Infinity, special_newline_at = -Infinity, foreign_content_starts_at = Infinity;
	const open_blocks: string[] = [], open_blocks_at: number[] = [];
	let foreign_closed_blocks: string[] = [];
	let in_mathml_text = false, in_svg_html = false;
	const foreign_content_stack: string[] = [];
	let math_annotation_xml_depth = 0;
	const template_column_groups: (boolean | null)[] = [];
	const note_written_start_tag = (token_name: string, ns: string) => {
		const innermost = template_column_groups.length - 1;
		if (innermost < 0 || template_column_groups[innermost] !== null) return;
		if (ns === 'html' && ['BASE', 'BASEFONT', 'BGSOUND', 'LINK', 'META', 'NOFRAMES', 'SCRIPT', 'STYLE', 'TEMPLATE', 'TITLE'].includes(token_name)) return;
		template_column_groups[innermost] = ns === 'html' && token_name === 'COL';
	};
	const could_escape_foreign_content = (t: HtmlToken, ns: string): boolean => {
		const name = t.tag!, is_closer = !!t.closer, self_closing = !is_closer && !!t.self_closing;
		if (!is_closer && in_svg_html) return true;
		if (!is_closer && in_mathml_text) return !(self_closing && (name === 'MGLYPH' || name === 'MALIGNMARK'));
		if (!is_closer && name === 'FONT' && (t.attrs!.has('color') || t.attrs!.has('face') || t.attrs!.has('size'))) return true;
		if ((!is_closer && ['B', 'BIG', 'BLOCKQUOTE', 'BODY', 'BR', 'CENTER', 'CODE', 'DD', 'DIV', 'DL', 'DT', 'EM', 'EMBED', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEAD',
			'HR', 'I', 'IMG', 'LI', 'LISTING', 'MENU', 'META', 'NOBR', 'OL', 'P', 'PRE', 'RUBY', 'S', 'SMALL', 'SPAN', 'STRONG', 'STRIKE', 'SUB', 'SUP', 'TABLE', 'TT', 'U', 'UL', 'VAR'].includes(name))
			|| (is_closer && ['BR', 'P'].includes(name))) return true;
		if (ns === 'math' && !is_closer && !self_closing) {
			const encoding = attribute_value(html, t, 'encoding');
			if (name === 'ANNOTATION-XML' && typeof encoding === 'string' && ['text/html', 'application/xhtml+xml'].includes(encoding.toLowerCase())) return true;
			if (name === 'SVG' && math_annotation_xml_depth > 0) return true;
		}
		return false;
	};
	for (;;) {
		p.inserts_special_atomic_elements = template_column_groups.length ? template_column_groups[template_column_groups.length - 1] !== true : true;
		const t = p.next_token();
		if (!t) break;
		const token_type = t.type;
		const token_name = t.type === '#tag' ? t.tag! : t.type;
		let ns = p.namespace;
		const is_closer = !!t.closer;
		if (!is_closer && ns === 'html' && (token_name === 'PRE' || token_name === 'LISTING')) input_special_newline_at = t.start + t.length;
		// NOSCRIPT's parsing depends on the scripting flag: what follows it is left out.
		if (token_name === 'NOSCRIPT' && !is_closer) break;
		if (token_name === 'FRAMESET' && ns === 'html') continue;
		if (token_name === 'PLAINTEXT' && ns === 'html' && !is_closer) {
			if (template_depth > 0 && !allowed_html.has('template')) break;
			const text = html.slice(t.start + t.length);
			if (output.length === special_newline_at && /^[\n\r]/.test(text)) output += '\n';
			output += text.replace(/\r\n|[\0\r<&>]/g, c => ({ '\0': '�', '\r\n': '\n', '\r': '\n', '<': '&lt;', '&': '&amp;', '>': '&gt;' })[c]!);
			break;
		}
		const in_text_integration_point = in_mathml_text || (!is_closer && in_svg_html);
		const text = token_type !== '#text' ? p.modifiable_text(t) : '';
		// Enter the foreign content and change the parsing namespace so that the parser recognizes real self-closing elements.
		const is_svg_or_math = token_name === 'MATH' || token_name === 'SVG';
		const has_self_closing_flag = !is_closer && !!t.self_closing;
		if (is_svg_or_math && !is_closer && ns === 'html') { p.namespace = token_name.toLowerCase() as 'svg' | 'math'; ns = p.namespace; }
		let stop = false;
		if (ns !== 'html' && token_type === '#tag') {
			if (is_closer) {
				const open_element = foreign_content_stack.pop();
				if (open_element === undefined || token_name !== open_element) break;
				if (ns === 'math' && open_element === 'ANNOTATION-XML') --math_annotation_xml_depth;
				if (!foreign_content_stack.length) foreign_content_starts_at = Infinity;
			} else {
				if (!foreign_content_stack.length) foreign_content_starts_at = output.length;
				foreign_content_stack.push(token_name);
				if (ns === 'math' && token_name === 'ANNOTATION-XML') ++math_annotation_xml_depth;
			}
		}
		if (token_name === 'TEMPLATE' && ns === 'html' && !is_closer) { ++template_depth; template_column_groups.push(null); }
		const skip_token = (template_depth > 0 && !allowed_html.has('template'))
			|| (foreign_content_stack.length > 0 && !allowed_html.has(foreign_content_stack[0].toLowerCase()));
		switch (token_type) {
			case '#text': {
				if (skip_token) break;
				let txt = normalize_text('data', html, t.start, t.length).replace(/\r\n|\r/g, '\n');
				// A PRE or LISTING element consumes a leading newline even if stripped from the output.
				let special_newline = '\n';
				if (t.start === input_special_newline_at) {
					let starting = txt[0] ?? '', newline_length = 1;
					if (starting === '&') { const ref = read_character_reference('data', txt, 0); starting = ref?.decoded ?? ''; newline_length = ref?.length ?? 1; }
					if (starting === '\n') { special_newline = txt.slice(0, newline_length); txt = txt.slice(newline_length); }
				}
				txt = ns === 'html' || in_text_integration_point ? txt.replaceAll('\0', '') : txt.replaceAll('\0', '�');
				if (output.length === special_newline_at && txt.length > 0) {
					let starting = txt[0];
					if (starting === '&') starting = read_character_reference('data', txt, 0)?.decoded ?? starting;
					if (starting[0] === '\r' || starting[0] === '\n') output += special_newline;
				}
				output += txt;
				break;
			}
			// Untrusted sources should not be creating these kinds of tokens.
			case '#doctype': case '#presumptuous-tag': case '#processing-instruction':
				break;
			case '#funky-comment':
				if (!skip_token && !text.includes('<')) output += html.slice(t.start, t.start + t.length);
				break;
			case '#comment': {
				if (skip_token || t.comment_type !== 'COMMENT_AS_HTML_COMMENT') break;
				const comment = html.slice(t.start, t.start + t.length);
				// An incorrectly-closed comment (--!>) is left out.
				if (comment[comment.length - 2] === '!') break;
				let comment_text = text;
				const delimiter = read_block_delimiter(comment);
				if (delimiter) {
					const implicit_block_type = delimiter.block_type.startsWith('core/') ? delimiter.block_type.slice(5) : delimiter.block_type;
					if (delimiter.type === 'opener') { open_blocks.push(implicit_block_type); open_blocks_at.push(output.length); }
					else if (delimiter.type === 'closer') {
						// A closer with no open block is left out.
						if (!open_blocks.length) break;
						// The default parser closes any open block, even when the names don't match.
						const closed_block = open_blocks.pop()!, closed_block_at = open_blocks_at.pop()!;
						if (ns !== 'html' && closed_block_at < foreign_content_starts_at) foreign_closed_blocks.push(closed_block);
					}
					// Filter block attributes for opening delimiters.
					let attributes: PhpJson | null = null;
					if (delimiter.type !== 'closer' && delimiter.json !== null) {
						// WP_Block_Processor::allocate_and_return_parsed_attributes(): json_decode( …, 512, JSON_OBJECT_AS_ARRAY )
						const parsed = json_decode(delimiter.json, true, 512, true) as PhpJson;
						attributes = parsed instanceof Map || Array.isArray(parsed) ? parsed : null;
					}
					const voider = delimiter.type === 'void' ? '/' : '';
					if (delimiter.type !== 'closer' && attributes !== null) attributes = filter_block_kses_value(attributes, specified_allowed_html, delimiter.block_type);
					// Fully normalize all block delimiters: name, whitespace, attributes, flags.
					const empty = attributes === null || (attributes instanceof Map ? attributes.size === 0 : Array.isArray(attributes) && attributes.length === 0);
					if (delimiter.type === 'closer') comment_text = ` /wp:${implicit_block_type} `;
					else if (!empty) comment_text = ` wp:${implicit_block_type} ${serialize_block_attributes(attributes!)} ${voider}`;
					else comment_text = ` wp:${implicit_block_type} ${voider}`;
				}
				// Legacy wp_kses() runs again on a comment's contents: its "<" stay escaped.
				output += `<!--${comment_text.replaceAll('<', '&lt;')}-->`;
				break;
			}
			// CDATA sections (foreign content only) are rewritten as escaped text.
			case '#cdata-section':
				if (!skip_token) output += text.replace(/[\0<&>]/g, c => ({ '\0': '�', '<': '&lt;', '&': '&amp;', '>': '&gt;' })[c]!);
				break;
			case '#tag': {
				// A tag that could leave the foreign content: everything from its start is left out.
				if (ns !== 'html' && could_escape_foreign_content(t, ns)) { stop = true; break; }
				if (skip_token) break;
				const tag_name = token_name.toLowerCase();
				// Skip unallowed elements by tag name.
				if (!allowed_html.has(tag_name)) break;
				if (is_closer) { output += `</${tag_name}>`; break; }
				const is_special_atomic_element = ns === 'html' && SPECIAL_ATOMIC.includes(token_name);
				// A browser ignores this start tag, so leave it out; its contents were parsed as markup.
				if (is_special_atomic_element && !p.inserts_special_atomic_elements) break;
				if (is_special_atomic_element && ['SCRIPT', 'STYLE'].includes(token_name)) throw new Error(`wp_kses (the HTML API sanitizer) with ${tag_name} elements allowed is not ported yet.`);
				const expects_closer = !(ns === 'html' ? VOID.includes(token_name) || is_special_atomic_element : has_self_closing_flag);
				const self_closer = ns !== 'html' && has_self_closing_flag ? ' /' : '';
				const closing_tag = is_special_atomic_element ? `</${tag_name}>` : '';
				const element_attributes: Record<string, AttrSpec> = { ...allowed_html.get(tag_name) };
				// Check for required attributes.
				const required = new Set(Object.entries(element_attributes).filter(([, spec]) => typeof spec === 'object' && spec !== null && (spec as Record<string, unknown>).required === true).map(([name]) => name));
				// Allow data-* attributes.
				if (element_attributes['data-*']) {
					for (const name of t.attrs!.keys()) {
						if (/^data-[a-z0-9_-]+$/.test(name) && (!(name in element_attributes) || (element_attributes[name] as unknown) === '')) element_attributes[name] = element_attributes['data-*'];
					}
					delete element_attributes['data-*'];
				}
				const attrs: string[] = [];
				for (const [name, attr] of t.attrs!) {
					const spec = element_attributes[name];
					// This attribute is not specified, thus not allowed. Skip it.
					if (spec === undefined || spec === null || (spec as unknown) === '') continue;
					if (name.startsWith('data-wp-bind--') && _wp_kses_directive_binds_value_restricted_attribute(name, allowed_html.get(tag_name)!)) continue;
					const raw_value: string | true = attr.is_true ? true : decode('attribute', html.slice(attr.value_starts_at, attr.value_starts_at + attr.value_length));
					let value = typeof raw_value === 'string' ? raw_value : '';
					const given_value = value;
					// Process the style attribute through CSS sanitization.
					if (name === 'style') {
						if (typeof raw_value !== 'string') continue;
						value = safecss_filter_attr(value);
						if (value.trim() === '') continue;
					}
					if (URI_ATTRS.has(name)) value = wp_kses_bad_protocol(value, allowed_protocols);
					// Process the remaining attributes according to their policies.
					if (typeof spec === 'object' && spec !== null && !Object.entries(spec).every(([property, constraint]) => wp_kses_check_attr_val(value, raw_value === true ? 'y' : 'n', property, constraint))) continue;
					required.delete(name);
					if (raw_value === true && value === '') { attrs.push(` ${name}`); continue; }
					let escaped: string | null = null;
					// If the value did not change through sanitization, then preserve as much of the original escaping as possible.
					if (typeof raw_value === 'string' && given_value === value) {
						const original_end = attr.start + attr.length;
						const equals_at = attr.start + 1 + strcspn(html, '=', attr.start + 1, attr.length - 1);
						if (equals_at < original_end && `"'`.includes(html[original_end - 1])) {
							const quoting_at = equals_at + 1 + strspn(html, WS, equals_at + 1, original_end - equals_at - 1);
							if (html[original_end - 1] === html[quoting_at]) {
								escaped = normalize_text('attribute', html, quoting_at + 1, original_end - quoting_at - 2).replace(/\r\n/g, '\n').replace(/\r/g, '\n').replaceAll('\0', '�');
							}
						}
					}
					escaped ??= value.replace(/[\r"'<&>[\]]/g, ch => ({ '\r': '&#xD;', '"': '&quot;', "'": '&apos;', '<': '&lt;', '&': '&amp;', '>': '&gt;', '[': '&#x5B;', ']': '&#x5D;' })[ch]!);
					attrs.push(` ${name}="${escaped}"`);
				}
				const needs_special_newline = ns === 'html' && (token_name === 'PRE' || token_name === 'LISTING');
				if (required.size) {
					if (!expects_closer) break;
					// Leave opening tags when required attributes are missing, but strip them of their attributes.
					output += `<${tag_name}>`;
					note_written_start_tag(token_name, ns);
					if (needs_special_newline) special_newline_at = output.length;
					break;
				}
				attrs.sort();
				let contents = '';
				if (is_special_atomic_element) {
					switch (token_name) {
						// IFRAME contents are ignored, so there is no reason to allow them from untrusted inputs.
						case 'IFRAME': contents = ''; break;
						// TEXTAREA, TITLE: the raw text span, normalized.
						case 'TEXTAREA': case 'TITLE':
							contents = normalize_text('data', html, t.text_starts_at, t.text_length).replace(/[\0\r]/g, c => (c === '\0' ? '�' : '&#xD;'));
							break;
						// NOEMBED, NOFRAMES, XMP: obsolete, their contents not unescaped: angle brackets made U+27E8 and U+27E9 so no
						// downstream parser reads markup in them (get_modifiable_text(): the raw text, NUL as U+FFFD).
						default:
							contents = html.slice(t.text_starts_at, t.text_starts_at + t.text_length).replaceAll('\0', '\uFFFD').replaceAll('<', '⟨').replaceAll('>', '⟩');
					}
				}
				output += `<${tag_name}${attrs.join('')}${self_closer}>${contents}${closing_tag}`;
				note_written_start_tag(token_name, ns);
				if (needs_special_newline) special_newline_at = output.length;
				break;
			}
		}
		if (stop) break;
		// Re-enter the HTML namespace.
		if (ns !== 'html') {
			if (has_self_closing_flag) {
				foreign_content_stack.pop();
				if (ns === 'math' && token_name === 'ANNOTATION-XML') --math_annotation_xml_depth;
			}
			if (!foreign_content_stack.length) {
				in_mathml_text = false; in_svg_html = false;
				p.namespace = 'html';
				foreign_content_starts_at = Infinity;
				foreign_closed_blocks = [];
			} else if (token_type === '#tag' && !has_self_closing_flag) {
				if (['MI', 'MN', 'MO', 'MS', 'MTEXT'].includes(token_name)) in_mathml_text = !is_closer && ns === 'math';
				if (['DESC', 'FOREIGNOBJECT', 'TITLE'].includes(token_name)) in_svg_html = !is_closer && ns === 'svg';
			}
		}
		if (token_name === 'TEMPLATE' && template_depth > 0 && is_closer && ns === 'html') { --template_depth; template_column_groups.pop(); }
	}
	// An incomplete token at the end is left out.
	let sanitized = output.slice(0, foreign_content_starts_at === Infinity ? undefined : foreign_content_starts_at);
	// Templates should be contained within blocks, so close them first.
	if (template_depth > 0 && allowed_html.has('template')) sanitized += '</template>'.repeat(template_depth);
	// Close any remaining-open blocks to ensure isolation of block content.
	for (const block_name of foreign_closed_blocks) sanitized += `<!-- /wp:${block_name} -->`;
	for (let i = open_blocks.length - 1; i >= 0; i--) {
		// Skip blocks that were opened when inside truncated foreign content.
		if (open_blocks_at[i] >= foreign_content_starts_at) continue;
		sanitized += `<!-- /wp:${open_blocks[i]} -->`;
	}
	return sanitized;
}

// An attribute's value as get_attribute() reads it: decoded, true for a boolean one, null when missing.
function attribute_value(html: string, t: HtmlToken, name: string): string | true | null {
	const a = t.attrs?.get(name);
	if (!a) return null;
	return a.is_true ? true : decode('attribute', html.slice(a.value_starts_at, a.value_starts_at + a.value_length));
}

// @ports wp-includes/kses.php wp_kses 7.2 (wp_kses_force_legacy_parser is __return_false in default-filters.php: the HTML API
// sanitizer; a context name or the allowed elements; no kses_allowed_protocols filters)
export const wp_kses = (content: string, allowed_html: AllowedHtmlArg) => wp_sanitize_html_kses(content, allowed_html);

// @ports wp-includes/kses.php wp_kses_post 7.2 (wp_kses( …, 'post' ): the HTML API sanitizer with $allowedposttags)
export const wp_kses_post = (html: string) => wp_sanitize_html_kses(html, 'post');

// @ports wp-includes/kses.php wp_kses_allowed_html 7.2 ($allowedtags: what a context other than post, user_description,
// pre_user_description, strip, entities and data gets; no wp_kses_allowed_html filters)
const ALLOWEDTAGS: AllowedHtml = {
	a: { href: true, title: true }, abbr: { title: true }, acronym: { title: true }, b: {}, blockquote: { cite: true }, cite: {}, code: {},
	del: { datetime: true }, em: {}, i: {}, q: { cite: true }, s: {}, strike: {}, strong: {},
};
// @ports wp-includes/kses.php wp_filter_kses 7.2 (on title_save_pre and the like: wp_kses( …, current_filter() ) with
// $allowedtags; the value given and returned unslashed here)
export const wp_filter_kses = (data: string) => wp_sanitize_html_kses(data, ALLOWEDTAGS);
// @ports wp-includes/kses.php wp_filter_post_kses 7.2 (the value given and returned unslashed here)
export const wp_filter_post_kses = (data: string) => wp_kses_post(data);


// @ports wp-includes/kses.php wp_kses_one_attr 7.2 (the post context's allowed attributes)
export function wp_kses_one_attr(attr: string, element: string): string {
	attr = attr.replace(/\x00+/g, '');
	const lead = /^\s*/.exec(attr)![0], trail = /\s*$/.exec(attr)![0];
	attr = attr.slice(lead.length, trail ? attr.length - trail.length : undefined);
	const eq = /\s*=\s*/.exec(attr);
	const name = eq ? attr.slice(0, eq.index) : attr;
	let value = '';
	if (eq) {
		value = attr.slice(eq.index + eq[0].length);
		let quote = value === '' ? '' : value[0];
		if (quote === '"' || quote === "'") {
			if (!value.endsWith(quote)) return '';
			value = value.slice(1, -1);
		} else quote = '"';
		value = value.replace(/&(?!(?:[a-zA-Z][a-zA-Z0-9]*|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
		if (URI_ATTRS.has(name.toLowerCase())) value = wp_kses_bad_protocol(value, wp_allowed_protocols());
		attr = `${name}=${quote}${value}${quote}`;
	}
	// @ports wp-includes/kses.php wp_kses_attr_check 7.2 (allowed by name; a style is filtered)
	const el = element.toLowerCase(), low = name.toLowerCase();
	if (!POST_TAGS.has(el)) return lead + trail;
	const spec = element_attribute_spec(el, low);
	if (spec === null || (spec !== true && !Object.entries(spec).every(([check, constraint]) => wp_kses_check_attr_val(value, eq ? 'n' : 'y', check, constraint)))) return lead + trail;
	if (low === 'style') {
		const filtered = safecss_filter_attr(value);
		if (!filtered) return lead + trail;
		if (filtered !== value) attr = attr.replace(value, filtered);
	}
	return lead + attr + trail;
}


// @ports wp-includes/kses.php wp_kses_hair 7.2
// An attribute string's attributes by name: each with its name, its value (decoded, then its syntax characters encoded),
// the whole attribute rebuilt (name="value", or the name alone for a boolean one) and vless ('y' for a boolean one).
export type KsesHairAttr = { name: string; value: string; whole: string; vless: 'y' | 'n' };
export function wp_kses_hair(attr: string, allowed_protocols: string[]): Record<string, KsesHairAttr> {
	const attributes: Record<string, KsesHairAttr> = {};
	const processor = new WP_HTML_Tag_Processor(`<wp ${attr}>`);
	processor.next_tag();
	const attribute_names = processor.get_attribute_names_with_prefix('');
	if (attribute_names === null || attribute_names.length === 0) return attributes;
	const syntax_characters: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&apos;', '"': '&quot;' };
	for (const name of attribute_names) {
		let value = processor.get_attribute(name);
		const is_bool = value === true;
		if (typeof value === 'string' && URI_ATTRS.has(name)) value = wp_kses_bad_protocol(value, allowed_protocols);
		// Reconstruct and normalize the attribute value.
		const recoded = is_bool ? '' : String(value ?? '').replace(/[&<>'"]/g, c => syntax_characters[c]);
		const whole = is_bool ? name : `${name}="${recoded}"`;
		attributes[name] = { name, value: recoded, whole, vless: is_bool ? 'y' : 'n' };
	}
	return attributes;
}
