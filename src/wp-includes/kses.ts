// ← wp-includes/kses.php: the CSS filter WordPress runs on every style="" it builds.
import { esc_html } from '../html';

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

// The post context's tags ($allowedposttags) and the attributes every one of them takes (_wp_add_global_attributes).
const POST_TAGS = new Set(('address a abbr acronym area article aside audio b bdo big blockquote br button caption cite code col colgroup data del dd dfn details div ' +
	'dialog dl dt em fieldset figure figcaption font footer h1 h2 h3 h4 h5 h6 header hgroup hr i img ins kbd label legend li main map mark menu meter nav object p pre ' +
	'progress q rb rp rt rtc ruby s samp search span section small strike strong sub summary sup table tbody td textarea tfoot th thead time title tr track tt u ul ol var video wbr').split(' '));
const GLOBAL_ATTRS = new Set(['aria-controls', 'aria-current', 'aria-describedby', 'aria-details', 'aria-expanded', 'aria-hidden', 'aria-label', 'aria-labelledby', 'aria-live', 'class', 'dir', 'hidden', 'id', 'lang', 'style', 'tabindex', 'title', 'role', 'xml:lang']);
const TAG_ATTRS: Record<string, string[]> = {
	a: ['href', 'rel', 'rev', 'name', 'target', 'download'], img: ['alt', 'align', 'border', 'height', 'hspace', 'loading', 'longdesc', 'vspace', 'src', 'usemap', 'width', 'srcset', 'sizes', 'decoding', 'fetchpriority'],
	time: ['datetime'], button: ['disabled', 'name', 'type', 'value'], label: ['for'], ol: ['start', 'type', 'reversed'], li: ['align', 'value'], td: ['abbr', 'align', 'axis', 'bgcolor', 'char', 'charoff', 'colspan', 'headers', 'height', 'nowrap', 'rowspan', 'scope', 'valign', 'width'],
	th: ['abbr', 'align', 'axis', 'bgcolor', 'char', 'charoff', 'colspan', 'headers', 'height', 'nowrap', 'rowspan', 'scope', 'valign', 'width'], p: ['align'], div: ['align'], blockquote: ['cite'], q: ['cite'], del: ['datetime'], ins: ['datetime', 'cite'],
};
// Text: a bare & becomes &amp; (character references stay).
const kses_text = (t: string) => t.replace(/&(?!(?:[a-zA-Z][a-zA-Z0-9]*|#[0-9]+|#[xX][0-9a-fA-F]+);)/g, '&amp;');

// @ports wp-includes/kses.php wp_sanitize_html_kses 7.2 (the post context, via wp_kses_post: allowed tags are rebuilt with their
// allowed attributes in sorted order, other tags dropped, text kept)
export function wp_kses_post(html: string): string {
	let out = '', at = 0;
	while (at < html.length) {
		const lt = html.indexOf('<', at);
		if (lt < 0) { out += kses_text(html.slice(at)); break; }
		out += kses_text(html.slice(at, lt));
		if (html.startsWith('<!--', lt)) { const e = html.indexOf('-->', lt + 4); const end = e < 0 ? html.length : e + 3; out += html.slice(lt, end); at = end; continue; }
		const m = /^<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/.exec(html.slice(lt));
		if (!m) { out += '&lt;'; at = lt + 1; continue; }
		at = lt + m[0].length;
		const name = m[2].toLowerCase();
		if (!POST_TAGS.has(name)) {
			// A script or style that is not allowed goes with its contents.
			if (!m[1] && ['script', 'style', 'iframe', 'noscript', 'noembed', 'noframes', 'xmp'].includes(name)) { const close = html.toLowerCase().indexOf(`</${name}`, at); at = close < 0 ? html.length : html.indexOf('>', close) + 1 || html.length; }
			continue;
		}
		if (m[1]) { out += `</${name}>`; continue; }
		const allowed = new Set([...GLOBAL_ATTRS, ...(TAG_ATTRS[name] ?? [])]);
		const attrs: string[] = [];
		for (const a of m[3].matchAll(/([^\s=/"'>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
			const attr = a[1].toLowerCase();
			if (!allowed.has(attr) && !/^data-[a-z0-9_-]+$/.test(attr)) continue;
			let value = a[2] ?? a[3] ?? a[4];
			if (value === undefined) { attrs.push(` ${attr}`); continue; }
			if (attr === 'style') { value = safecss_filter_attr(value); if (value.trim() === '') continue; }
			attrs.push(` ${attr}="${value.replace(/"/g, '&quot;')}"`);
		}
		attrs.sort();
		out += `<${name}${attrs.join('')}>`;
	}
	return out;
}

// wp_kses_uri_attributes(): attributes whose values are URIs.
const URI_ATTRS = new Set(['action', 'archive', 'background', 'cite', 'classid', 'codebase', 'data', 'formaction', 'href', 'icon', 'longdesc', 'manifest', 'poster', 'profile', 'src', 'usemap', 'xmlns']);
// wp_allowed_protocols()
const PROTOCOLS = ['http', 'https', 'ftp', 'ftps', 'mailto', 'news', 'irc', 'irc6', 'ircs', 'gopher', 'nntp', 'feed', 'telnet', 'mms', 'rtsp', 'sms', 'svn', 'tel', 'fax', 'xmpp', 'webcal', 'urn'];
// @ports wp-includes/kses.php wp_kses_bad_protocol 7.2 (a scheme that is not allowed is removed, as often as it repeats)
function wp_kses_bad_protocol(value: string): string {
	for (let i = 0; i < 6; i++) {
		const m = /^((&[^;]*;|[\sA-Za-z0-9])*?)(:|&#0*58;|&#x0*3a;)/i.exec(value);
		if (!m) break;
		const scheme = m[1].replace(/&[^;]*;|\s/g, '').toLowerCase();
		if (PROTOCOLS.includes(scheme)) break;
		value = value.slice(m[0].length);
	}
	return value;
}
// @ports wp-includes/kses.php wp_kses_one_attr 7.2 (the post context's allowed attributes: POST_TAGS, GLOBAL_ATTRS, TAG_ATTRS)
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
		if (URI_ATTRS.has(name.toLowerCase())) value = wp_kses_bad_protocol(value);
		attr = `${name}=${quote}${value}${quote}`;
	}
	// @ports wp-includes/kses.php wp_kses_attr_check 7.2 (allowed by name; a style is filtered)
	const el = element.toLowerCase(), low = name.toLowerCase();
	if (!POST_TAGS.has(el)) return lead + trail;
	const allowed = GLOBAL_ATTRS.has(low) || (TAG_ATTRS[el] ?? []).includes(low) || /^data-[a-z0-9_-]+$/.test(low);
	if (!allowed) return lead + trail;
	if (low === 'style') {
		const filtered = safecss_filter_attr(value);
		if (!filtered) return lead + trail;
		if (filtered !== value) attr = attr.replace(value, filtered);
	}
	return lead + attr + trail;
}

// @ports wp-includes/kses.php valid_unicode 7.2
const valid_unicode = (i: number) => i === 0x9 || i === 0xA || i === 0xD || (i >= 0x20 && i <= 0xD7FF) || (i >= 0xE000 && i <= 0xFFFD) || (i >= 0x10000 && i <= 0x10FFFF);
// @ports wp-includes/kses.php wp_kses_normalize_entities 7.2 (every named reference is kept, not only $allowedentitynames)
// @ports wp-includes/kses.php wp_kses_normalize_entities2 7.2
// @ports wp-includes/kses.php wp_kses_normalize_entities3 7.2
function wp_kses_normalize_entities(content: string): string {
	content = content.replaceAll('&', '&amp;');
	content = content.replace(/&amp;#(0*[1-9][0-9]{0,6});/g, (_m, i: string) =>
		(valid_unicode(Number.parseInt(i, 10)) ? `&#${i.replace(/^0+/, '').padStart(3, '0')};` : `&amp;#${i};`));
	content = content.replace(/&amp;#[Xx](0*[1-9A-Fa-f][0-9A-Fa-f]{0,5});/g, (_m, h: string) =>
		(valid_unicode(Number.parseInt(h, 16)) ? `&#x${h.replace(/^0+/, '')};` : `&amp;#x${h};`));
	return content.replace(/&amp;([A-Za-z]{2,8}[0-9]{0,2});/g, '&$1;');
}
// wp_kses_split's tokens: comments (normative, closing tags with invalid names, invalid declarations), then tag-like spans.
const KSES_TOKEN = /(<!--.*?(?:-->|$)|<\/[^a-zA-Z][^>]*>|<![^>]*>)|(<[^>]*(?:>|$)|>)/g;
// @ports wp-includes/kses.php wp_kses 7.2 (the 'strip' context, which allows no element: wp_filter_nohtml_kses; the legacy parser)
// @ports wp-includes/kses.php wp_kses_no_null 7.2 (slash_zero kept)
// @ports wp-includes/kses.php wp_pre_kses_less_than 7.2 (the pre_kses filter; wp_pre_kses_block_attributes, which only
// rewrites block delimiters in comments, is not ported)
// @ports wp-includes/kses.php wp_kses_split 7.2
// @ports wp-includes/kses.php wp_kses_split2 7.2 (no element allowed: every tag goes)
export function wp_kses(content: string, allowed_html: 'strip'): string {
	content = content.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
	content = wp_kses_normalize_entities(content);
	content = content.replace(/<[^>]*?(?:(?=<)|>|$)/g, m => (m.includes('>') ? m : esc_html(m)));
	return content.replace(KSES_TOKEN, (token: string) => {
		token = token.replace(/\\"/g, '"'); // wp_kses_stripslashes
		if (!token.startsWith('<')) return '&gt;';
		if (/^(?:<\/[^a-zA-Z][^>]*>|<![a-z][^>]*>)$/.test(token)) {
			let inner = token.slice(2, -1), prev: string;
			do { prev = inner; inner = wp_kses(inner, allowed_html); } while (prev !== inner);
			return `<${token[1]}${inner}>`;
		}
		if (token.startsWith('<!--')) {
			let inner = token.replaceAll('<!--', '').replaceAll('-->', ''), next: string;
			while ((next = wp_kses(inner, allowed_html)) !== inner) inner = next;
			if (inner === '') return '';
			return `<!--${inner.replace(/--+/g, '-').replace(/-$/, '')}-->`;
		}
		return ''; // a tag (or something seriously malformed): no element is allowed
	});
}
