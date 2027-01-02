// ← wp-includes/formatting.php (esc_html / esc_attr live in src/html.ts)
import { wp_allowed_protocols, wp_kses_bad_protocol, wp_kses_normalize_entities } from './kses';
import { WP_HTML_Tag_Processor } from './html-api/class-wp-html-tag-processor';

// @ports wp-includes/formatting.php wp_strip_all_tags 7.2
export const wp_strip_all_tags = (s: string) =>
	s.replace(/<(script|style)[^>]*?>.*?<\/\1>/gis, '').replace(/<[^>]*>/g, '').trim();

// @ports wp-includes/formatting.php wp_unslash 7.2 (stripslashes_deep: a backslash before a character goes, "\0" is NUL, as
// PHP's stripslashes(); arrays walked)
export function wp_unslash<T>(value: T): T {
	if (typeof value === 'string') return value.replace(/\\([\s\S]?)/g, (_m, c: string) => (c === '0' ? '\0' : c)) as T;
	if (Array.isArray(value)) return value.map(wp_unslash) as T;
	if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, wp_unslash(v)])) as T;
	return value;
}

// @ports wp-includes/formatting.php sanitize_text_field 7.2 (_sanitize_text_fields: tags, line breaks, extra spaces, octets)
export function sanitize_text_field(str: string): string {
	let filtered = str;
	if (filtered.includes('<')) filtered = wp_strip_all_tags(filtered.replace(/<([^a-z/!?]|$)/gi, '&lt;$1'));
	filtered = filtered.replace(/[\r\n\t ]+/g, ' ').trim();
	let found = false;
	while (/%[a-f0-9]{2}/i.test(filtered)) { filtered = filtered.replace(/%[a-f0-9]{2}/i, ''); found = true; }
	return found ? filtered.replace(/ +/g, ' ').trim() : filtered;
}

// @ports wp-includes/formatting.php sanitize_textarea_field 7.2 (_sanitize_text_fields with its line breaks kept)
export function sanitize_textarea_field(str: string): string {
	let filtered = str;
	if (filtered.includes('<')) filtered = wp_strip_all_tags(filtered.replace(/<([^a-z/!?]|$)/gi, '&lt;$1')).replaceAll('<\n', '&lt;\n');
	filtered = filtered.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
	let found = false;
	while (/%[a-f0-9]{2}/i.test(filtered)) { filtered = filtered.replace(/%[a-f0-9]{2}/i, ''); found = true; }
	return found ? filtered.replace(/ +/g, ' ').replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '') : filtered;
}

// @ports wp-includes/formatting.php esc_textarea 7.2
export const esc_textarea = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');

// @ports wp-includes/formatting.php remove_accents 7.2 (Unicode decomposition, not WP's table)
export const remove_accents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

// @ports wp-includes/formatting.php sanitize_user 7.2
export function sanitize_user(username: string, strict = false): string {
	username = remove_accents(wp_strip_all_tags(username))
		.replace(/%[a-fA-F0-9]{2}/g, '')
		.replace(/&.+?;/g, '');
	if (strict) username = username.replace(/[^a-z0-9 _.\-@]/gi, '');
	return username.trim().replace(/\s+/g, ' ');
}

// @ports wp-includes/formatting.php sanitize_title_with_dashes 7.2 (the "save" context, ASCII)
export function sanitize_title(title: string): string {
	return remove_accents(wp_strip_all_tags(title)).toLowerCase()
		.replace(/%[a-f0-9]{2}/g, '')
		.replace(/&.+?;/g, '')
		.replace(/\./g, '-')
		.replace(/\//g, '-')
		.replace(/[^%a-z0-9 _-]/g, '')
		.replace(/\s+/g, '-')
		.replace(/-+/g, '-')
		.replace(/^-|-$/g, '');
}

// @ports wp-includes/formatting.php is_email 7.2
export function is_email(email: string): boolean {
	if (email.length < 6) return false;
	const at = email.indexOf('@', 1);
	if (at < 1) return false;
	const [local, domain] = [email.slice(0, at), email.slice(at + 1)];
	if (!/^[a-zA-Z0-9!#$%&'*+/=?^_`{|}~.-]+$/.test(local)) return false;
	if (/\.{2,}/.test(domain)) return false;
	if (domain.replace(/^[ \t\n\r\0\x0B.]+|[ \t\n\r\0\x0B.]+$/g, '') !== domain) return false;
	const subs = domain.split('.');
	if (subs.length < 2) return false;
	return subs.every(sub => sub.replace(/^[ \t\n\r\0\x0B-]+|[ \t\n\r\0\x0B-]+$/g, '') === sub && /^[a-z0-9-]+$/i.test(sub));
}

// wp_parse_url( $url )'s parts esc_url() puts back in front of a URL with brackets: scheme://user:pass@host:port (PHP's
// parse_url(): an authority after "//"; a scheme alone, as in mailto:).
function url_front(url: string): string {
	const scheme_m = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(url);
	let front = '', authority: string | null = null;
	if (scheme_m && url.startsWith('//', scheme_m[0].length)) {
		front += `${scheme_m[1]}://`;
		authority = /^[^/?#]*/.exec(url.slice(scheme_m[0].length + 2))![0];
	} else if (url.startsWith('//')) {
		front += '//';
		authority = /^[^/?#]*/.exec(url.slice(2))![0];
	} else if (scheme_m && !/^\d+$/.test(url.slice(scheme_m[0].length).split(/[/?#]/)[0])) {
		front += `${scheme_m[1]}://`;
	} else if (url[0] === '/') {
		front += '//';
	}
	if (authority !== null) {
		const at = authority.lastIndexOf('@');
		if (at >= 0) {
			const userinfo = authority.slice(0, at), colon = userinfo.indexOf(':');
			front += colon >= 0 ? `${userinfo.slice(0, colon)}:${userinfo.slice(colon + 1)}@` : `${userinfo}@`;
		}
		const hostport = authority.slice(at + 1);
		const port = /^(\[[^\]]*\]|[^:]*)(?::(\d+))?$/.exec(hostport);
		if (!port) throw new Error(`esc_url of a URL with brackets (${url}): its authority is not ported yet.`);
		front += port[1] + (port[2] !== undefined && port[2] !== '' ? `:${Number(port[2])}` : '');
	}
	return front;
}

// @ports wp-includes/formatting.php esc_url 7.2 (no clean_url filters)
// @ports wp-includes/formatting.php _deep_replace 7.2
// A URL made safe: characters a URL cannot have dropped, line breaks' octets removed, http:// added to a URL with no scheme,
// brackets after the host encoded, a protocol that is not allowed answering ''; for display, entities normalized and & and '
// escaped.
export function esc_url(url: string, protocols: string[] | null = null, _context: 'display' | 'db' = 'display'): string {
	if (url === '') return url;
	url = url.replace(/^[ \t\n\r\0\x0B]+/, '').replaceAll(' ', '%20');
	// (PHP's \x80-\xff are the bytes of every non-ASCII character)
	url = url.replace(/[^a-z0-9\-~+_.?#=!&;,/:%@$|*'()[\]\u0080-\uffff]/gi, '');
	if (url === '') return url;
	if (url.slice(0, 7).toLowerCase() !== 'mailto:') {
		for (let prev = ''; prev !== url;) { prev = url; url = url.replace(/%0d|%0a|%0D|%0A/g, ''); }
	}
	url = url.replaceAll(';//', '://');
	// If the URL doesn't appear to contain a scheme, we presume it needs http:// prepended (unless it's a relative link
	// starting with /, # or ?, or a PHP file).
	if (!url.includes(':') && !['/', '#', '?'].includes(url[0]) && !/^[a-z0-9-]+?\.php/i.test(url)) {
		url = `${protocols && protocols[0] === 'https' ? 'https://' : 'http://'}${url}`;
	}
	// Replace ampersands and single quotes only when displaying.
	if (_context === 'display') url = wp_kses_normalize_entities(url).replaceAll('&amp;', '&#038;').replaceAll("'", '&#039;');
	if (url.includes('[') || url.includes(']')) {
		const front = url_front(url);
		const end_dirty = url.replace(front, '');
		const end_clean = end_dirty.replaceAll('[', '%5B').replaceAll(']', '%5D');
		url = url.replace(end_dirty, end_clean);
	}
	if (url[0] === '/') return url;
	const good_protocol_url = wp_kses_bad_protocol(url, protocols ?? wp_allowed_protocols());
	return good_protocol_url.toLowerCase() !== url.toLowerCase() ? '' : good_protocol_url;
}

// @ports wp-includes/formatting.php wp_spaces_regexp 7.2
const SPACES = '[\\r\\n\\t ]|\\u00a0|&nbsp;';
const APOS = '&#8217;', PRIME = '&#8242;', DOUBLE_PRIME = '&#8243;', OQ = '&#8220;', CQ = '&#8221;', OSQ = '&#8216;', CSQ = '&#8217;';
const OPEN_Q_FLAG = '<!--oq-->', OPEN_SQ_FLAG = '<!--osq-->', APOS_FLAG = '<!--apos-->';
const COCKNEY = "'tain't,'twere,'twas,'tis,'twill,'til,'bout,'nuff,'round,'cause,'em".split(',');
const STATIC: [string, string][] = [['...', '&#8230;'], ['``', OQ], ["''", CQ], [' (tm)', ' &#8482;'], ...COCKNEY.map(c => [c, c.replace(/'/g, APOS)] as [string, string])];
const DYN_APOS: [RegExp, string][] = [
	[new RegExp(`'(\\d\\d)'(?=$|[.,:;!?)}\\-\\]]|&gt;|${SPACES})`, 'g'), `${APOS_FLAG}$1${CSQ}`],
	[new RegExp(`'(\\d\\d)"(?=$|[.,:;!?)}\\-\\]]|&gt;|${SPACES})`, 'g'), `${APOS_FLAG}$1${CQ}`],
	[/'(?=\d\d(?:$|(?![%\d]|[.,]\d)))/g, APOS_FLAG],
	[new RegExp(`(?<=^|${SPACES})'(\\d[.,\\d]*)'`, 'g'), `${OPEN_SQ_FLAG}$1${CSQ}`],
	[new RegExp(`(?<=^|[([{"\\-]|&lt;|${SPACES})'`, 'g'), OPEN_SQ_FLAG],
	[new RegExp(`(?<!${SPACES})'(?!$|[.,:;!?"'(){}[\\]\\-]|&[lg]t;|${SPACES})`, 'g'), APOS_FLAG],
];
const DYN_QUOTE: [RegExp, string][] = [
	[new RegExp(`(?<=^|${SPACES})"(\\d[.,\\d]*)"`, 'g'), `${OPEN_Q_FLAG}$1${CQ}`],
	[new RegExp(`(?<=^|[([{\\-]|&lt;|${SPACES})"(?!${SPACES})`, 'g'), OPEN_Q_FLAG],
];
const DYN_DASH: [RegExp, string][] = [
	[/---/g, '&#8212;'], [new RegExp(`(?<=^|${SPACES})--(?=$|${SPACES})`, 'g'), '&#8212;'], [/(?<!xn)--/g, '&#8211;'], [new RegExp(`(?<=^|${SPACES})-(?=$|${SPACES})`, 'g'), '&#8211;'],
];
const NO_TEXTURIZE = ['pre', 'code', 'kbd', 'style', 'script', 'tt'];
const AMP = /&(?!#(?:\d+|x[a-f0-9]+);|[a-z1-4]{1,8};)/gi;

// Splits HTML into tags/comments and text, like _get_wptexturize_split_regex.
function texturize_split(text: string): string[] {
	const out: string[] = [];
	let at = 0;
	while (at < text.length) {
		const lt = text.indexOf('<', at);
		if (lt < 0) { out.push(text.slice(at)); break; }
		if (lt > at) out.push(text.slice(at, lt));
		let end: number;
		if (text.startsWith('<!--', lt)) { const e = text.indexOf('-->', lt + 4); end = e < 0 ? text.length : e + 3; }
		else { const e = text.indexOf('>', lt); end = e < 0 ? text.length : e + 1; }
		out.push(text.slice(lt, end));
		at = end;
	}
	return out;
}

// @ports wp-includes/formatting.php _get_wptexturize_shortcode_regex 7.2 (PCRE's \s spelled out, its possessive loop as a
// plain one: only a ] can end it, so it never gives back)
const wptexturize_shortcode_regex = (tagnames: string[]) =>
	`\\[[\\/\\[]?(?:${tagnames.map(t => t.replace(/[.\\+*?[^\]$(){}=!<>|:\-#/]/g, '\\$&')).join('|')})(?=[ \\t\\n\\x0B\\f\\r\\]\\/])(?:[^\\[\\]<>]+|<[^\\[\\]>]*>)*\\]\\]?`;
// @ports wp-includes/formatting.php _get_wptexturize_split_regex 7.2 (with shortcodes; the conditional as lookaheads)
const wptexturize_split_regex = (shortcode_regex: string) =>
	new RegExp(`(<(?:(?=!--)!(?:-(?!->)[^-]*)*(?:-->)?|(?!!--)[^>]*>?)|${shortcode_regex})`);

// @ports wp-includes/formatting.php _wptexturize_pushpop_element 7.2
function pushpop(text: string, stack: string[], disabled_elements = NO_TEXTURIZE) {
	let opening: boolean, offset: number;
	if (text[1] !== undefined && text[1] !== '/') { opening = true; offset = 1; }
	else if (!stack.length) return;
	else { opening = false; offset = 2; }
	const space = text.indexOf(' ');
	const tag = space < 0 ? text.slice(offset, -1) : text.slice(offset, space);
	if (!disabled_elements.includes(tag)) return;
	if (opening) stack.push(tag); else if (stack[stack.length - 1] === tag) stack.pop();
}

// @ports wp-includes/formatting.php wptexturize_primes 7.2
function wptexturize_primes(haystack: string, needle: string, prime: string, open_quote: string, close_quote: string): string {
	const flag = '<!--wp-prime-or-quote-->';
	const quote_pattern = new RegExp(`${needle}(?=$|[.,:;!?)}\\-\\]]|&gt;|${SPACES})`, 'g');
	const prime_pattern = new RegExp(`(?<=\\d)${needle}`, 'g');
	return haystack.split(open_quote).map((sentence, key) => {
		if (!sentence.includes(needle)) return sentence;
		if (key !== 0 && !sentence.includes(close_quote)) {
			const count = (sentence.match(quote_pattern) ?? []).length;
			sentence = sentence.replace(quote_pattern, flag);
			if (count > 1) {
				const no_digit = new RegExp(`(?<!\\d)${flag}`, 'g');
				const count2 = (sentence.match(no_digit) ?? []).length;
				sentence = sentence.replace(no_digit, close_quote);
				if (count2 === 0) {
					const pos = sentence.includes(`${flag}.`) ? sentence.lastIndexOf(`${flag}.`) : sentence.lastIndexOf(flag);
					sentence = sentence.slice(0, pos) + close_quote + sentence.slice(pos + flag.length);
				}
				sentence = sentence.replace(prime_pattern, prime).replace(new RegExp(`(?<=\\d)${flag}`, 'g'), prime).split(flag).join(close_quote);
			} else if (count === 1) sentence = sentence.split(flag).join(close_quote).replace(prime_pattern, prime);
			else sentence = sentence.replace(prime_pattern, prime);
		} else sentence = sentence.replace(prime_pattern, prime).replace(quote_pattern, close_quote);
		if (needle === '"' && sentence.includes('"')) sentence = sentence.split('"').join(close_quote);
		return sentence;
	}).join(open_quote);
}

// @ports wp-includes/formatting.php wptexturize 7.2 (`shortcode_tags`: the registered shortcodes, whose tags are left as they
// are; `no_texturize_shortcodes`: the no_texturize_shortcodes filter's list)
export function wptexturize(text: string, shortcode_tags: string[] = [], no_texturize_shortcodes = ['code']): string {
	if (!text) return text;
	const stack: string[] = [], shortcode_stack: string[] = [];
	const used = new Set([...text.matchAll(/\[\/?([^<>&/[\]\x00-\x20=]+)/g)].map(m => m[1]));
	const tagnames = shortcode_tags.filter(t => used.has(t));
	const shortcode_regex = tagnames.length ? wptexturize_shortcode_regex(tagnames) : '';
	const textarr = shortcode_regex ? text.split(wptexturize_split_regex(shortcode_regex)).filter(p => p !== '' && p !== undefined) : texturize_split(text);
	return textarr.map(curl => {
		if (curl[0] === '<') {
			if (curl.startsWith('<!--')) return curl;
			curl = curl.replace(AMP, '&#038;');
			pushpop(curl, stack);
			return curl;
		}
		if (curl.trim() === '') return curl;
		if (curl[0] === '[' && shortcode_regex && new RegExp(`^${shortcode_regex}$`).test(curl)) {
			// A shortcode delimiter (an escaped one, [[…]], is left alone).
			if (!curl.startsWith('[[') && !curl.endsWith(']]')) pushpop(curl, shortcode_stack, no_texturize_shortcodes);
			return curl;
		}
		if (shortcode_stack.length || stack.length) return curl;
		for (const [from, to] of STATIC) curl = curl.split(from).join(to);
		if (curl.includes("'")) {
			for (const [re, to] of DYN_APOS) curl = curl.replace(re, to);
			curl = wptexturize_primes(curl, "'", PRIME, OPEN_SQ_FLAG, CSQ).split(APOS_FLAG).join(APOS).split(OPEN_SQ_FLAG).join(OSQ);
		}
		if (curl.includes('"')) {
			for (const [re, to] of DYN_QUOTE) curl = curl.replace(re, to);
			curl = wptexturize_primes(curl, '"', DOUBLE_PRIME, OPEN_Q_FLAG, CQ).split(OPEN_Q_FLAG).join(OQ);
		}
		if (curl.includes('-')) for (const [re, to] of DYN_DASH) curl = curl.replace(re, to);
		if (/(?<=\d)x\d/.test(curl)) curl = curl.replace(/\b(\d[\d.,]*)x(\d[\d.,]*)\b/g, '$1&#215;$2');
		return curl.replace(AMP, '&#038;');
	}).join('');
}

// @ports wp-includes/formatting.php wpautop 7.2
export function wpautop(text: string, br = true): string {
	const pre_tags = new Map<string, string>();
	if (text.trim() === '') return '';
	text += '\n';
	if (text.includes('<pre')) {
		const parts = text.split('</pre>');
		const last = parts.pop()!;
		text = '';
		parts.forEach((part, i) => {
			const start = part.indexOf('<pre');
			if (start < 0) { text += part; return; }
			const name = `<pre wp-pre-tag-${i}></pre>`;
			pre_tags.set(name, part.slice(start) + '</pre>');
			text += part.slice(0, start) + name;
		});
		text += last;
	}
	text = text.replace(/<br\s*\/?>\s*<br\s*\/?>/g, '\n\n');
	const all = '(?:table|thead|tfoot|caption|col|colgroup|tbody|tr|td|th|div|dl|dd|dt|ul|ol|li|pre|form|map|area|blockquote|address|style|p|h[1-6]|hr|fieldset|legend|section|article|aside|hgroup|header|footer|nav|figure|figcaption|details|menu|summary)';
	text = text.replace(new RegExp(`(<${all}[\\s/>])`, 'g'), '\n\n$1');
	text = text.replace(new RegExp(`(</${all}>)`, 'g'), '$1\n\n');
	text = text.replace(/(<hr\s*?\/?>)/g, '$1\n\n');
	text = text.replace(/\r\n|\r/g, '\n');
	text = wp_replace_in_html_tags(text, '\n', ' <!-- wpnl --> ');
	if (text.includes('<option')) text = text.replace(/\s*<option/g, '<option').replace(/<\/option>\s*/g, '</option>');
	if (text.includes('</object>')) text = text.replace(/(<object[^>]*>)\s*/g, '$1').replace(/\s*<\/object>/g, '</object>').replace(/\s*(<\/?(?:param|embed)[^>]*>)\s*/g, '$1');
	if (text.includes('<source') || text.includes('<track')) {
		text = text.replace(/([<[](?:audio|video)[^>\]]*[>\]])\s*/g, '$1').replace(/\s*([<[]\/(?:audio|video)[>\]])/g, '$1').replace(/\s*(<(?:source|track)[^>]*>)\s*/g, '$1');
	}
	if (text.includes('<figcaption')) text = text.replace(/\s*(<figcaption[^>]*>)/g, '$1').replace(/<\/figcaption>\s*/g, '</figcaption>');
	text = text.replace(/\n\n+/g, '\n\n');
	text = text.split(/\n\s*\n/).filter(p => p !== '').map(p => '<p>' + p.replace(/^\n+|\n+$/g, '') + '</p>\n').join('');
	text = text.replace(/<p>\s*<\/p>/g, '');
	text = text.replace(/<p>([^<]+)<\/(div|address|form)>/g, '<p>$1</p></$2>');
	text = text.replace(new RegExp(`<p>\\s*(</?${all}[^>]*>)\\s*</p>`, 'g'), '$1');
	text = text.replace(/<p>(<li.+?)<\/p>/g, '$1');
	text = text.replace(/<p><blockquote((?:[^>"']|"[^"]*"|'[^']*')*)>/gi, '<blockquote$1><p>');
	text = text.replaceAll('</blockquote></p>', '</p></blockquote>');
	text = text.replace(new RegExp(`<p>\\s*(</?${all}[^>]*>)`, 'g'), '$1');
	text = text.replace(new RegExp(`(</?${all}[^>]*>)\\s*</p>`, 'g'), '$1');
	if (br) {
		text = text.replace(/<(script|style|svg|math)[\s\S]*?<\/\1>/g, m => m.replaceAll('\n', '<WPPreserveNewline />'));
		text = text.replaceAll('<br>', '<br />').replaceAll('<br/>', '<br />');
		text = text.replace(/(?<!<br \/>)\s*\n/g, '<br />\n');
		text = text.replaceAll('<WPPreserveNewline />', '\n');
	}
	text = text.replace(new RegExp(`(</?${all}[^>]*>)\\s*<br />`, 'g'), '$1');
	text = text.replace(/<br \/>(\s*<\/?(?:p|li|div|dl|dd|dt|th|pre|td|ul|ol)[^>]*>)/g, '$1');
	text = text.replace(/\n<\/p>(?=\n?$)/, '</p>');
	for (const [name, pre] of pre_tags) text = text.replaceAll(name, pre);
	if (text.includes('<!-- wpnl -->')) text = text.replaceAll(' <!-- wpnl --> ', '\n').replaceAll('<!-- wpnl -->', '\n');
	return text;
}

// @ports wp-includes/formatting.php wp_replace_in_html_tags 7.2 (one needle)
// @ports wp-includes/formatting.php wp_html_split 7.2
export function wp_replace_in_html_tags(haystack: string, needle: string, replace: string): string {
	let out = '', at = 0;
	while (at < haystack.length) {
		const lt = haystack.indexOf('<', at);
		if (lt < 0) { out += haystack.slice(at); break; }
		out += haystack.slice(at, lt);
		let end: number;
		if (haystack.startsWith('<!--', lt)) { const e = haystack.indexOf('-->', lt + 4); end = e < 0 ? haystack.length : e + 3; }
		else if (haystack.startsWith('<![CDATA[', lt)) { const e = haystack.indexOf(']]>', lt); end = e < 0 ? haystack.length : e + 3; }
		else { const e = haystack.indexOf('>', lt); end = e < 0 ? haystack.length : e + 1; }
		out += haystack.slice(lt, end).replaceAll(needle, replace);
		at = end;
	}
	return out;
}

// @ports wp-includes/formatting.php tag_escape 7.2 (no tag_escape filters)
// Escapes an HTML tag name.
export const tag_escape = (tag_name: string) => tag_name.replace(/[^a-zA-Z0-9-_:]/g, '').toLowerCase();

// @ports wp-includes/formatting.php sanitize_file_name 7.2
// Async: the file types come from functions.ts, which this file must not load up front (the unit specs import it).
export async function sanitize_file_name(filename: string): Promise<string> {
	const { get_allowed_mime_types, wp_check_filetype, wp_get_mime_types } = await import('./functions');
	const special = ['?', '[', ']', '/', '\\', '=', '<', '>', ':', ';', ',', "'", '"', '&', '$', '#', '*', '(', ')', '|', '~', '`', '!', '{', '}', '%', '+', '’', '«', '»', '”', '“', '\0'];
	filename = remove_accents(filename).replace(/\p{Zs}/gu, ' ');
	for (const c of special) filename = filename.split(c).join('');
	filename = filename.replaceAll('%20', '-').replaceAll('+', '-').replace(/\.{2,}/g, '.').replace(/[\r\n\t -]+/g, '-').replace(/^[.\-_]+|[.\-_]+$/g, '');
	if (!filename.includes('.')) {
		const type = wp_check_filetype(`test.${filename}`, wp_get_mime_types());
		if (type.ext === filename) filename = `unnamed-file.${type.ext}`;
	}
	const parts = filename.split('.');
	if (parts.length <= 2) return filename;
	// More than one extension: an inner part that looks like an extension WordPress does not allow gets a "_".
	let out = parts.shift()!;
	const extension = parts.pop()!;
	const allowed = Object.keys(get_allowed_mime_types());
	for (const part of parts) {
		out += `.${part}`;
		if (/^[a-zA-Z]{2,5}\d?$/.test(part) && !allowed.some(p => new RegExp(`^(${p})$`, 'i').test(part))) out += '_';
	}
	return `${out}.${extension}`;
}

// @ports wp-includes/formatting.php sanitize_email 7.2
export function sanitize_email(email: string): string {
	email = email.trim();
	if (email.length < 6) return '';
	const at = email.indexOf('@', 1);
	if (at < 1) return '';
	const local = email.slice(0, at).replace(/[^a-zA-Z0-9!#$%&'*+/=?^_`{|}~.-]/g, '');
	if (!local) return '';
	let domain = email.slice(at + 1).replace(/\.{2,}/g, '').replace(/^[ \t\n\r\0\x0B.]+|[ \t\n\r\0\x0B.]+$/g, '');
	const subs = domain.split('.').map(sub => sub.replace(/^[ \t\n\r\0\x0B-]+|[ \t\n\r\0\x0B-]+$/g, '').replace(/[^a-z0-9-]+/gi, '')).filter(Boolean);
	if (subs.length < 2) return '';
	domain = subs.join('.');
	return `${local}@${domain}`;
}

// @ports wp-includes/formatting.php sanitize_url 7.2
// @ports wp-includes/formatting.php esc_url_raw 7.2
export const sanitize_url = (url: string, protocols: string[] | null = null) => esc_url(url, protocols, 'db');

// @ports wp-includes/formatting.php sanitize_option 7.2 (the options the Settings screens save)
// An invalid value keeps the old one and reports `error` (add_settings_error).
export function sanitize_option(option: string, value: string | null, current: () => string, add_error: (code: string, message: string) => void): string {
	const absint = (v: string | null) => String(Math.abs(parseInt(v ?? '', 10) || 0));
	let error: string | null = null;
	let out: string = value ?? '';
	switch (option) {
		case 'admin_email': case 'new_admin_email':
			out = sanitize_email(out);
			if (!is_email(out)) error = 'The email address entered did not appear to be a valid email address. Please enter a valid email address.';
			break;
		case 'thumbnail_size_w': case 'thumbnail_size_h': case 'medium_size_w': case 'medium_size_h': case 'medium_large_size_w': case 'medium_large_size_h':
		case 'large_size_w': case 'large_size_h': case 'mailserver_port': case 'comment_max_links': case 'page_on_front': case 'page_for_posts':
		case 'rss_excerpt_length': case 'default_category': case 'default_email_category': case 'default_link_category': case 'close_comments_days_old':
		case 'comments_per_page': case 'thread_comments_depth': case 'users_can_register': case 'start_of_week': case 'site_icon': case 'fileupload_maxk':
			out = absint(value);
			break;
		case 'posts_per_page': case 'posts_per_rss': {
			let n = parseInt(out, 10) || 0;
			if (!n) n = 1;
			if (n < -1) n = Math.abs(n);
			out = String(n);
			break;
		}
		case 'default_ping_status': case 'default_comment_status':
			if (out === '0' || out === '') out = 'closed';
			break;
		case 'blogdescription': case 'blogname':
			out = out.replace(/&(?!(?:[a-zA-Z][a-zA-Z0-9]*|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
			break;
		case 'blog_public':
			out = value === null ? '1' : String(parseInt(value, 10) || 0);
			break;
		case 'date_format': case 'time_format': case 'mailserver_url': case 'mailserver_login': case 'mailserver_pass': case 'upload_path':
			out = out.replace(/<[^>]*>/g, '');
			break;
		case 'ping_sites':
			out = out.split('\n').map(s => s.trim()).filter(Boolean).map(u => sanitize_url(u)).filter(Boolean).join('\n');
			break;
		case 'gmt_offset':
			out = out !== '' && !Number.isNaN(Number(out)) ? out.replace(/[^0-9:.-]/g, '') : '';
			break;
		case 'siteurl': case 'home':
			if (/http(s?):\/\/(.+)/i.test(out)) out = sanitize_url(out);
			else error = option === 'siteurl' ? 'The WordPress address you entered did not appear to be a valid URL. Please enter a valid URL.' : 'The Site address you entered did not appear to be a valid URL. Please enter a valid URL.';
			break;
		case 'WPLANG':
			if (out) out = current(); // only English is installed
			break;
		case 'permalink_structure': case 'category_base': case 'tag_base': case 'wp_random_base':
			out = sanitize_url(out).replace('http://', '');
			if (option === 'permalink_structure' && out !== '' && !/%[^/%]+%/.test(out)) error = 'A structure tag is required when using custom permalinks. <a href="https://wordpress.org/documentation/article/customize-permalinks/#choosing-your-permalink-structure">Learn more</a>';
			break;
		case 'show_on_front':
			if (out !== 'page') out = 'posts';
			break;
		case 'default_role':
			if (!['administrator', 'editor', 'author', 'contributor', 'subscriber'].includes(out)) out = 'subscriber';
			break;
		case 'moderation_keys': case 'disallowed_keys':
			out = [...new Set(out.split('\n').map(s => s.trim()).filter(Boolean))].join('\n');
			break;
	}
	if (error !== null) {
		add_error(`invalid_${option}`, error);
		return current();
	}
	return out;
}

// @ports wp-includes/formatting.php wp_html_excerpt 7.2 (wp_strip_all_tags( $str, true ): tags out, breaks as one space)
export function wp_html_excerpt(str: string, count: number, more = ''): string {
	str = str.replace(/<(script|style)[^>]*?>.*?<\/\1>/gis, '').replace(/<[^>]*>/g, '').replace(/[\r\n\t ]+/g, ' ').trim();
	let excerpt = [...str].slice(0, count).join(''); // mb_substr
	excerpt = excerpt.replace(/&[^;\s]{0,6}$/, ''); // part of an HTML entity at the end
	if (str !== excerpt) excerpt = excerpt.trim() + more;
	return excerpt;
}

// @ports wp-includes/formatting.php convert_invalid_entities 7.2
// Windows CP1252 code points written as entities (&#128; to &#159;) turned into their Unicode ones.
const WP_HTMLTRANSWINUNI: Record<string, string> = {
	'&#128;': '&#8364;', '&#129;': '', '&#130;': '&#8218;', '&#131;': '&#402;', '&#132;': '&#8222;', '&#133;': '&#8230;',
	'&#134;': '&#8224;', '&#135;': '&#8225;', '&#136;': '&#710;', '&#137;': '&#8240;', '&#138;': '&#352;', '&#139;': '&#8249;',
	'&#140;': '&#338;', '&#141;': '', '&#142;': '&#381;', '&#143;': '', '&#144;': '', '&#145;': '&#8216;', '&#146;': '&#8217;',
	'&#147;': '&#8220;', '&#148;': '&#8221;', '&#149;': '&#8226;', '&#150;': '&#8211;', '&#151;': '&#8212;', '&#152;': '&#732;',
	'&#153;': '&#8482;', '&#154;': '&#353;', '&#155;': '&#8250;', '&#156;': '&#339;', '&#157;': '', '&#158;': '&#382;', '&#159;': '&#376;',
};
export function convert_invalid_entities(content: string): string {
	if (content.includes('&#1')) content = content.replace(/&#1[2-5]\d;/g, m => WP_HTMLTRANSWINUNI[m] ?? m); // strtr()
	return content;
}

// @ports wp-includes/formatting.php balanceTags 7.2 (force_balance_tags when forced or the use_balanceTags option is on)
export const balanceTags = (use_balance_tags: string | undefined, text: string, force = false) =>
	force || use_balance_tags === '1' ? force_balance_tags(text) : text;

// WordPress's default filters on content_save_pre and excerpt_save_pre (default-filters.php 7.2): convert_invalid_entities, then
// balanceTags at 50. (wp_targeted_link_rel is deprecated since 6.7 and hooked nowhere; kses is added only for a user without
// unfiltered_html, which the callers check.)
export const content_save_pre = (use_balance_tags: string | undefined, content: string) => balanceTags(use_balance_tags, convert_invalid_entities(content));

// @ports wp-includes/formatting.php force_balance_tags 7.2
// Balances tags of string using a modified stack.
export function force_balance_tags(text: string): string {
	const tagstack: string[] = [];
	let stacksize = 0;
	let tagqueue = '';
	let newtext = '';
	// Known single-entity/self-closing tags.
	const single_tags = ['area', 'base', 'basefont', 'br', 'col', 'command', 'embed', 'frame', 'hr', 'img', 'input', 'isindex', 'link', 'meta', 'param', 'source', 'track', 'wbr'];
	// Tags that can be immediately nested within themselves.
	const nestable_tags = ['article', 'aside', 'blockquote', 'details', 'div', 'figure', 'object', 'q', 'section', 'span'];
	// WP bug fix for comments - in case you REALLY meant to type '< !--'.
	text = text.replaceAll('< !--', '<    !--');
	// WP bug fix for LOVE <3 (and other situations with '<' before a number).
	text = text.replace(/<([0-9]{1})/g, '&lt;$1');
	// Matches supported tags: a closing slash (1), the tag name (2: a custom element's or a traditional one), then either the
	// empty tag's "attributes" (3) or the pre-attribute whitespace (4) and the attributes (5). (PCRE's \s, without /u.)
	const tag_pattern = /<(\/?)((?:[a-z](?:[a-z0-9._]*)-(?:[a-z0-9._-]+)+)|(?:[\w:]+))(?:[ \t\n\x0B\f\r]*(\/?)|([ \t\n\x0B\f\r]+)([^>]*))>/;
	const trim = (s: string) => s.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
	let regex: RegExpExecArray | null;
	while ((regex = tag_pattern.exec(text))) {
		const full_match = regex[0];
		const has_leading_slash = regex[1] !== '';
		const tag_name = regex[2];
		let tag = tag_name.toLowerCase();
		const is_single_tag = single_tags.includes(tag);
		let pre_attribute_ws = regex[4] ?? '';
		let attributes = trim(regex[5] ?? regex[3] ?? '');
		const has_self_closer = attributes.endsWith('/');
		newtext += tagqueue;
		const i = text.indexOf(full_match);
		const l = full_match.length;
		// Clear the shifter.
		tagqueue = '';
		if (has_leading_slash) { // End tag.
			// If too many closing tags.
			if (stacksize <= 0) {
				tag = '';
				// Or close to be safe $tag = '/' . $tag.
				// If stacktop value = tag close value, then pop.
			} else if (tagstack[stacksize - 1] === tag) { // Found closing tag.
				tag = `</${tag}>`; // Close tag.
				tagstack.pop();
				--stacksize;
			} else { // Closing tag not at top, search for it.
				for (let j = stacksize - 1; j >= 0; j--) {
					if (tagstack[j] === tag) {
						// Add tag to tagqueue.
						for (let k = stacksize - 1; k >= j; k--) {
							tagqueue += `</${tagstack.pop()}>`;
							--stacksize;
						}
						break;
					}
				}
				tag = '';
			}
		} else { // Begin tag.
			if (has_self_closer) {
				// If it presents itself as a self-closing tag, but it isn't a known single-entity self-closing tag,
				// then don't let it be treated as such and immediately close it with a closing tag.
				// The tag will encapsulate no text as a result.
				if (!is_single_tag) attributes = `${trim(attributes.slice(0, -1))}></${tag}`;
			} else if (is_single_tag) {
				// Else if it's a known single-entity tag but it doesn't close itself, do so.
				pre_attribute_ws = ' ';
				attributes += '/';
			} else {
				// It's not a single-entity tag.
				// If the top of the stack is the same as the tag we want to push, close previous tag.
				if (stacksize > 0 && !nestable_tags.includes(tag) && tagstack[stacksize - 1] === tag) {
					tagqueue = `</${tagstack.pop()}>`;
					--stacksize;
				}
				stacksize = tagstack.push(tag);
			}
			// Attributes.
			if (has_self_closer && is_single_tag) {
				// We need some space - avoid <br/> and prefer <br />.
				pre_attribute_ws = ' ';
			}
			tag = `<${tag}${pre_attribute_ws}${attributes}>`;
			// If already queuing a close tag, then put this tag on too.
			if (tagqueue !== '') {
				tagqueue += tag;
				tag = '';
			}
		}
		newtext += text.slice(0, i) + tag;
		text = text.slice(i + l);
	}
	// Clear tag queue.
	newtext += tagqueue;
	// Add remaining text.
	newtext += text;
	let x: string | undefined;
	while ((x = tagstack.pop())) newtext += `</${x}>`; // Add remaining tags to close.
	// WP fix for the bug with HTML comments.
	newtext = newtext.replaceAll('< !--', '<!--');
	newtext = newtext.replaceAll('<    !--', '< !--');
	return newtext;
}

// @ports wp-includes/formatting.php get_url_in_content 7.2
// Extracts and returns the first URL from passed content: the first link's href, or false.
export function get_url_in_content(content: string): string | false {
	if (!content) return false;
	const processor = new WP_HTML_Tag_Processor(content);
	while (processor.next_tag('A')) {
		const href = processor.get_attribute('href');
		if (typeof href === 'string' && href !== '') return sanitize_url(href);
	}
	return false;
}
