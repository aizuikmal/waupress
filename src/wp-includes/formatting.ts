// ← wp-includes/formatting.php (esc_html / esc_attr live in src/html.ts)

// @ports wp-includes/formatting.php wp_strip_all_tags 7.2
export const wp_strip_all_tags = (s: string) =>
	s.replace(/<(script|style)[^>]*?>.*?<\/\1>/gis, '').replace(/<[^>]*>/g, '').trim();

// @ports wp-includes/formatting.php sanitize_text_field 7.2 (_sanitize_text_fields: tags, line breaks, extra spaces, octets)
export function sanitize_text_field(str: string): string {
	let filtered = str;
	if (filtered.includes('<')) filtered = wp_strip_all_tags(filtered.replace(/<([^a-z/!?]|$)/gi, '&lt;$1'));
	filtered = filtered.replace(/[\r\n\t ]+/g, ' ').trim();
	let found = false;
	while (/%[a-f0-9]{2}/i.test(filtered)) { filtered = filtered.replace(/%[a-f0-9]{2}/i, ''); found = true; }
	return found ? filtered.replace(/ +/g, ' ').trim() : filtered;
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

// @ports wp-includes/formatting.php esc_url 7.2 (for URLs we built: a bare & and &amp; become &#038;, ' becomes &#039;)
export const esc_url = (url: string) => url.replace(/ /g, '%20')
	.replace(/&(?!(?:[a-zA-Z][a-zA-Z0-9]*|#[0-9]+|#[xX][0-9a-fA-F]+);)/g, '&amp;').replaceAll('&amp;', '&#038;').replaceAll("'", '&#039;');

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

// @ports wp-includes/formatting.php _wptexturize_pushpop_element 7.2
function pushpop(text: string, stack: string[]) {
	let opening: boolean, offset: number;
	if (text[1] !== undefined && text[1] !== '/') { opening = true; offset = 1; }
	else if (!stack.length) return;
	else { opening = false; offset = 2; }
	const space = text.indexOf(' ');
	const tag = space < 0 ? text.slice(offset, -1) : text.slice(offset, space);
	if (!NO_TEXTURIZE.includes(tag)) return;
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

// @ports wp-includes/formatting.php wptexturize 7.2 (no shortcodes)
export function wptexturize(text: string): string {
	if (!text) return text;
	const stack: string[] = [];
	return texturize_split(text).map(curl => {
		if (curl[0] === '<') {
			if (curl.startsWith('<!--')) return curl;
			curl = curl.replace(AMP, '&#038;');
			pushpop(curl, stack);
			return curl;
		}
		if (curl.trim() === '' || stack.length) return curl;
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
function wp_replace_in_html_tags(haystack: string, needle: string, replace: string): string {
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
