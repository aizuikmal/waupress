// ← wp-includes/html-api/class-wp-html-decoder.php: WP_HTML_Decoder, how the HTML API reads character references (the
// named ones from html5-named-character-references.php, as JSON: the WHATWG list, which never changes).
import NAMED from './html5-named-character-references.json' with { type: 'json' };

const named = NAMED as Record<string, string>;
const LONGEST_NAME = Math.max(...Object.keys(named).map(name => name.length));

// C1 controls in a numeric reference, read as Windows-1252.
const WINDOWS_1252 = [0x20AC, 0x81, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0160, 0x2039, 0x0152, 0x8D, 0x017D, 0x8F,
	0x90, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x9D, 0x017E, 0x0178];

// @ports wp-includes/html-api/class-wp-html-decoder.php WP_HTML_Decoder::code_point_to_utf8_bytes 7.2 (mb_chr: no surrogates)
export const code_point_to_utf8_bytes = (code_point: number) => (code_point > 0x10FFFF || (code_point >= 0xD800 && code_point <= 0xDFFF) ? '�' : String.fromCodePoint(code_point));

// @ports wp-includes/class-wp-token-map.php WP_Token_Map::read_token 7.2 (case-sensitive: the longest name that matches, which
// is the first in its group's longest-first order)
function read_token(text: string, offset: number): [string, number] | null {
	for (let length = Math.min(LONGEST_NAME, text.length - offset); length >= 2; length--) {
		const name = text.slice(offset, offset + length);
		if (Object.hasOwn(named, name)) return [named[name], length];
	}
	return null;
}

// @ports wp-includes/html-api/class-wp-html-decoder.php WP_HTML_Decoder::read_character_reference 7.2
// The character a reference at `at` stands for, and the reference's length; null when there is none.
export function read_character_reference(context: 'data' | 'attribute', text: string, at = 0): { decoded: string; length: number } | null {
	const length = text.length;
	if (at + 1 >= length || text[at] !== '&') return null;
	if (text[at + 1] === '#') {
		if (at + 2 >= length) return null;
		let digits_at = at + 2;
		const is_hex = text[digits_at] === 'x' || text[digits_at] === 'X';
		const digits = is_hex ? '0123456789abcdefABCDEF' : '0123456789';
		const max_digits = is_hex ? 6 : 7;
		if (is_hex) ++digits_at;
		let zero_count = 0;
		while (text[digits_at + zero_count] === '0') zero_count++;
		let digit_count = 0;
		while (digits_at + zero_count + digit_count < length && digits.includes(text[digits_at + zero_count + digit_count])) digit_count++;
		const after_digits = digits_at + zero_count + digit_count;
		const has_semicolon = after_digits < length && text[after_digits] === ';';
		const end_of_span = has_semicolon ? after_digits + 1 : after_digits;
		// `&#` or `&#x` without digits returns into plaintext; only zeros, or too many digits, is invalid.
		if (digit_count === 0 && zero_count === 0) return null;
		if (digit_count === 0 || digit_count > max_digits) return { decoded: '�', length: end_of_span - at };
		let code_point = Number.parseInt(text.slice(digits_at + zero_count, after_digits), is_hex ? 16 : 10);
		if (code_point >= 0x80 && code_point <= 0x9F) code_point = WINDOWS_1252[code_point - 0x80];
		return { decoded: code_point_to_utf8_bytes(code_point), length: end_of_span - at };
	}
	const name_at = at + 1;
	// Minimum named character reference is two characters. E.g. `GT`.
	if (name_at + 2 > length) return null;
	const token = read_token(text, name_at);
	if (!token) return null;
	const [replacement, name_length] = token;
	const after_name = name_at + name_length;
	if (context !== 'attribute' || text[after_name - 1] === ';' || after_name >= length) return { decoded: replacement, length: after_name - at };
	// An ambiguous ampersand in an attribute: a name followed by "=" or an alphanumeric is not a reference.
	if (/[=0-9A-Za-z]/.test(text[after_name])) return null;
	return { decoded: replacement, length: after_name - at };
}

// @ports wp-includes/html-api/class-wp-html-decoder.php WP_HTML_Decoder::decode 7.2
export function decode(context: 'data' | 'attribute', text: string): string {
	let decoded = '', at = 0, was_at = 0;
	while (at < text.length) {
		const next = text.indexOf('&', at);
		if (next < 0) break;
		const ref = read_character_reference(context, text, next);
		if (ref) {
			decoded += text.slice(was_at, next) + ref.decoded;
			at = next + ref.length;
			was_at = at;
			continue;
		}
		at = next + 1;
	}
	if (was_at === 0) return text;
	return decoded + text.slice(was_at);
}

// @ports wp-includes/html-api/class-wp-html-decoder.php WP_HTML_Decoder::decode_attribute 7.2
export const decode_attribute = (text: string) => decode('attribute', text);
