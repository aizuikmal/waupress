// ← wp-includes/kses.php: the CSS filter WordPress runs on every style="" it builds, and wp_kses() as 7.2 runs it: the HTML API
// sanitizer (wp_sanitize_html_kses) for the 'strip' and 'post' contexts; protocols and entities for esc_url().
import { decode_attribute, read_character_reference } from './html-api/class-wp-html-decoder';
import POST_TAGS_JSON from './kses-allowed-post-tags.json' with { type: 'json' };
import { WP_HTML_Tag_Processor } from './html-api/class-wp-html-tag-processor';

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

// The post context's tags and their attributes ($allowedposttags, kses-allowed-post-tags.json from kses.php 7.2), each with the
// attributes every element takes (_wp_add_global_attributes). A spec is true, or constraints (wp_kses_check_attr_val).
type AttrSpec = true | Record<string, unknown>;
const POST_TAG_ATTRS = POST_TAGS_JSON as Record<string, Record<string, AttrSpec>>;
const POST_TAGS = new Set(Object.keys(POST_TAG_ATTRS));
const GLOBAL_ATTRS = new Set(['aria-controls', 'aria-current', 'aria-describedby', 'aria-details', 'aria-expanded', 'aria-hidden', 'aria-label', 'aria-labelledby', 'aria-live', 'class', 'dir', 'hidden', 'id', 'lang', 'style', 'tabindex', 'title', 'role', 'xml:lang']);
// @ports wp-includes/kses.php _wp_add_global_attributes 7.2 (the element's own attributes, then the global ones; data-* apart)
const element_attribute_spec = (tag: string, name: string): AttrSpec | null => {
	const own = POST_TAG_ATTRS[tag]?.[name];
	if (own !== undefined) return own;
	if (GLOBAL_ATTRS.has(name)) return true;
	return /^data-[a-z0-9_-]+$/.test(name) ? true : null; // 'data-*' => true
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

// A token of the HTML, as WP_HTML_Tag_Processor reads it (the subset the sanitizer here handles; see kses_tokens).
type KsesAttr = { name: string; raw: string | true; quoted_at: number; quoted_length: number };
type KsesToken =
	| { type: 'text'; start: number; end: number }
	| { type: 'comment'; text: string; html_comment: boolean }
	| { type: 'tag'; name: string; closer: boolean; attrs: KsesAttr[]; end: number };

const WS = ' \t\n\f\r';
// Elements whose handling needs the full HTML API (their contents' parsing, foreign content, template contents, the leading
// newline of pre and listing, noscript's truncation): not ported yet.
const NOT_PORTED_TAGS = new Set(['svg', 'math', 'template', 'noscript', 'plaintext', 'frameset']);
// Special atomic elements: their contents belong to the start tag's token (raw text, or escapable raw text).
const SPECIAL_ATOMIC = new Set(['iframe', 'noembed', 'noframes', 'script', 'style', 'textarea', 'title', 'xmp']);

// @ports wp-includes/html-api/class-wp-html-tag-processor.php WP_HTML_Tag_Processor::next_token 7.2 (text, tags with their
// attributes, special atomic elements' contents, HTML comments; DOCTYPEs, CDATA and processing-instruction look-alikes, bogus
// and funky comments, incomplete input and the elements above throw "not ported yet")
function kses_tokens(html: string): KsesToken[] {
	const not_ported = (what: string) => new Error(`wp_kses (the HTML API sanitizer) on ${what} is not ported yet.`);
	const tokens: KsesToken[] = [];
	let at = 0, text_at = 0;
	const flush = (to: number) => { if (to > text_at) tokens.push({ type: 'text', start: text_at, end: to }); };
	while (at < html.length) {
		const lt = html.indexOf('<', at);
		if (lt < 0) break;
		const c = html[lt + 1] ?? '';
		if (/[A-Za-z]/.test(c) || (c === '/' && /[A-Za-z]/.test(html[lt + 2] ?? ''))) {
			const closer = c === '/';
			let i = lt + (closer ? 2 : 1);
			const name_at = i;
			while (i < html.length && !(WS + '/>').includes(html[i])) i++;
			const name = html.slice(name_at, i).toLowerCase();
			const attrs: KsesAttr[] = [];
			const seen = new Set<string>();
			for (;;) {
				while (i < html.length && (WS + '/').includes(html[i])) i++;
				if (i >= html.length) throw not_ported(`an unclosed tag (<${name})`);
				if (html[i] === '>') break;
				const attr_at = i;
				i++; // a first "=" belongs to the name
				while (i < html.length && !(WS + '/>=').includes(html[i])) i++;
				const attr_name = html.slice(attr_at, i).toLowerCase();
				let j = i;
				while (j < html.length && WS.includes(html[j])) j++;
				let raw: string | true = true, quoted_at = -1, quoted_length = 0;
				if (html[j] === '=') {
					j++;
					while (j < html.length && WS.includes(html[j])) j++;
					const q = html[j];
					if (q === '"' || q === "'") {
						const close = html.indexOf(q, j + 1);
						if (close < 0) throw not_ported(`an unclosed attribute value (<${name} ${attr_name}=…)`);
						raw = html.slice(j + 1, close);
						quoted_at = j + 1; quoted_length = close - j - 1;
						i = close + 1;
					} else {
						let k = j;
						while (k < html.length && !(WS + '>').includes(html[k])) k++;
						raw = html.slice(j, k);
						i = k;
					}
				}
				if (!closer && !seen.has(attr_name)) { seen.add(attr_name); attrs.push({ name: attr_name, raw, quoted_at, quoted_length }); } // the first of duplicates
			}
			const end = i + 1;
			if (NOT_PORTED_TAGS.has(name) || (!closer && (name === 'pre' || name === 'listing') && /^(?:[\r\n]|&#0*(?:10|13);?|&#[xX]0*[aAdD];?|&NewLine;)/.test(html.slice(end)))) {
				throw not_ported(`the ${name} element`);
			}
			flush(lt);
			let token_end = end;
			if (!closer && SPECIAL_ATOMIC.has(name)) {
				// Its contents run to the matching closer.
				const closer_at = html.slice(end).search(new RegExp(`</${name}[${WS}/>]`, 'i'));
				if (closer_at < 0) throw not_ported(`an unclosed ${name} element`);
				if (name === 'script' && html.slice(end, end + closer_at).includes('<!--')) throw not_ported('a script with an HTML comment');
				const close_end = html.indexOf('>', end + closer_at);
				if (close_end < 0) throw not_ported(`an unclosed ${name} element`);
				token_end = close_end + 1;
			}
			tokens.push({ type: 'tag', name, closer, attrs, end: token_end });
			at = text_at = token_end;
			continue;
		}
		if (html.startsWith('<!--', lt)) {
			flush(lt);
			// <!--> and <!---> are abruptly closed comments.
			if (html.startsWith('<!-->', lt) || html.startsWith('<!--->', lt)) {
				const end = lt + (html.startsWith('<!-->', lt) ? 5 : 6);
				tokens.push({ type: 'comment', text: '', html_comment: false });
				at = text_at = end;
				continue;
			}
			const close = html.indexOf('--', lt + 4) < 0 ? -1 : (() => {
				for (let k = html.indexOf('--', lt + 4); k >= 0; k = html.indexOf('--', k + 1)) {
					if (html[k + 2] === '>') return k;
					if (html[k + 2] === '!' && html[k + 3] === '>') return -2 - k; // incorrectly closed
				}
				return -1;
			})();
			if (close === -1) throw not_ported('an unclosed HTML comment');
			if (close < -1) { // --!>: incorrectly closed, left out
				const k = -2 - close;
				tokens.push({ type: 'comment', text: html.slice(lt + 4, k), html_comment: false });
				at = text_at = k + 4;
				continue;
			}
			tokens.push({ type: 'comment', text: html.slice(lt + 4, close), html_comment: true });
			at = text_at = close + 3;
			continue;
		}
		if (c === '!' || c === '?' || c === '/') throw not_ported(`"${html.slice(lt, lt + 10)}" (a DOCTYPE, CDATA, processing instruction or bogus comment)`);
		at = lt + 1; // a "<" that starts no tag is text
	}
	flush(html.length);
	return tokens;
}

// @ports wp-includes/kses.php wp_kses_check_attr_val 7.2 (the post context's constraints: valueless)
function wp_kses_check_attr_val(spec: AttrSpec, vless: 'y' | 'n'): boolean {
	if (spec === true) return true;
	for (const [check, value] of Object.entries(spec)) {
		if (check === 'valueless') { if (String(value).toLowerCase() !== vless) return false; }
		else throw new Error(`wp_kses's attribute constraint ${check} is not ported yet.`);
	}
	return true;
}

// @ports wp-includes/kses.php wp_sanitize_html_kses 7.2 (the 'strip' and 'post' contexts: no element allowed, or $allowedposttags;
// the tokens kses_tokens reads; allowed tags rebuilt with their allowed attributes, which the tag processor writes in sorted order)
// @ports wp-includes/kses.php wp_kses_hook 7.2 (pre_kses: wp_pre_kses_less_than and wp_pre_kses_block_attributes return the
// content unchanged in the HTML API's operating mode)
function wp_sanitize_html_kses(content: string, context: 'strip' | 'post'): string {
	const allowed_protocols = wp_allowed_protocols();
	// Preserve legacy behavior of stripping unwanted C0 control characters.
	const html = content.replace(/[\x01-\x08\x0B\x0C\x0E-\x1F]/g, '');
	let output = '';
	for (const token of kses_tokens(html)) {
		if (token.type === 'text') {
			output += normalize_text('data', html, token.start, token.end - token.start).replace(/\r\n|\r/g, '\n').replaceAll('\0', '');
			continue;
		}
		if (token.type === 'comment') {
			if (!token.html_comment) continue;
			// Block delimiters (their attributes filtered, their names normalized): not ported yet.
			if (/^\s*\/?wp:/.test(token.text)) throw new Error('wp_kses (the HTML API sanitizer) on a block delimiter comment is not ported yet.');
			output += `<!--${token.text.replaceAll('<', '&lt;')}-->`;
			continue;
		}
		const tag_name = token.name;
		// Skip unallowed elements by tag name (a special atomic element goes with its contents).
		if (context === 'strip' || !POST_TAGS.has(tag_name)) continue;
		if (token.closer) { output += `</${tag_name}>`; continue; }
		if (SPECIAL_ATOMIC.has(tag_name)) throw new Error(`wp_kses (the HTML API sanitizer) on an allowed ${tag_name} element is not ported yet.`);
		if (tag_name === 'object') throw new Error('wp_kses (the HTML API sanitizer) on an object element (its required attributes) is not ported yet.');
		const attrs: string[] = [];
		for (const attr of token.attrs) {
			const spec = element_attribute_spec(tag_name, attr.name);
			// This attribute is not specified, thus not allowed. Skip it.
			if (spec === null) continue;
			if (attr.name.startsWith('data-wp-bind--')) throw new Error('wp_kses (the HTML API sanitizer) on data-wp-bind directives is not ported yet.');
			const raw_value = attr.raw;
			let value = typeof raw_value === 'string' ? decode_attribute(raw_value) : '';
			const given_value = value;
			// Process the style attribute through CSS sanitization.
			if (attr.name === 'style') {
				if (typeof raw_value !== 'string') continue;
				value = safecss_filter_attr(value);
				if (value.trim() === '') continue;
			}
			if (URI_ATTRS.has(attr.name)) value = wp_kses_bad_protocol(value, allowed_protocols);
			if (!wp_kses_check_attr_val(spec, raw_value === true ? 'y' : 'n')) continue;
			if (raw_value === true && value === '') { attrs.push(` ${attr.name}`); continue; }
			let escaped: string;
			if (typeof raw_value === 'string' && given_value === value && attr.quoted_at >= 0) {
				escaped = normalize_text('attribute', html, attr.quoted_at, attr.quoted_length).replace(/\r\n/g, '\n').replace(/\r/g, '\n').replaceAll('\0', '�');
			} else {
				escaped = value.replace(/[\r"'<&>[\]]/g, ch => ({ '\r': '&#xD;', '"': '&quot;', "'": '&apos;', '<': '&lt;', '&': '&amp;', '>': '&gt;', '[': '&#x5B;', ']': '&#x5D;' })[ch]!);
			}
			attrs.push(` ${attr.name}="${escaped}"`);
		}
		attrs.sort();
		output += `<${tag_name}${attrs.join('')}>`;
	}
	return output;
}

// @ports wp-includes/kses.php wp_kses 7.2 (wp_kses_force_legacy_parser is __return_false in default-filters.php: the HTML API
// sanitizer; the 'strip' context, which allows no element: wp_filter_nohtml_kses)
export const wp_kses = (content: string, allowed_html: 'strip') => wp_sanitize_html_kses(content, allowed_html);

// @ports wp-includes/kses.php wp_kses_post 7.2 (wp_kses( …, 'post' ): the HTML API sanitizer with $allowedposttags)
export const wp_kses_post = (html: string) => wp_sanitize_html_kses(html, 'post');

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
	if (spec === null || !wp_kses_check_attr_val(spec, eq ? 'n' : 'y')) return lead + trail;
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
