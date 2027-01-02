// PHP built-ins that WordPress data depends on. serialize() is how WP stores arrays in
// wp_options and wp_usermeta, so we read and write the exact same format.
// PHP strings are bytes: s:<n> counts UTF-8 bytes, not characters.

export type PhpValue = null | boolean | number | string | PhpValue[] | { [key: string]: PhpValue };

const enc = new TextEncoder(), dec = new TextDecoder();

// A PHP object (O:…, e.g. a stdClass Divi keeps in et_divi) is a plain object here, its public properties as its keys,
// carrying its class name under this hidden key, so it serializes back as the same object.
export const PHP_CLASS = Symbol.for('waupress.php_class');
export const php_class = (v: PhpValue): string | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<symbol, string>)[PHP_CLASS] : undefined);

export function serialize(v: PhpValue): string {
	if (v === null) return 'N;';
	if (typeof v === 'boolean') return `b:${v ? 1 : 0};`;
	if (typeof v === 'number') return Number.isInteger(v) ? `i:${v};` : `d:${v};`;
	if (typeof v === 'string') return `s:${enc.encode(v).length}:"${v}";`;
	const cls = php_class(v);
	if (cls !== undefined) {
		const props = Object.entries(v as Record<string, PhpValue>);
		return `O:${enc.encode(cls).length}:"${cls}":${props.length}:{${props.map(([k, x]) => serialize(k) + serialize(x)).join('')}}`;
	}
	const entries = Array.isArray(v) ? v.map((x, i) => [i, x] as const) : Object.entries(v);
	const body = entries.map(([k, x]) => (typeof k === 'number' || /^(0|-?[1-9]\d*)$/.test(k) ? `i:${k};` : serialize(k)) + serialize(x)).join('');
	return `a:${entries.length}:{${body}}`;
}

// Arrays come back as plain objects (keys as strings), like PHP's associative arrays; lists as arrays.
export function unserialize(s: string): PhpValue {
	const bytes = enc.encode(s);
	let i = 0;
	const until = (ch: string) => { const j = bytes.indexOf(ch.charCodeAt(0), i); const t = dec.decode(bytes.subarray(i, j)); i = j + 1; return t; };
	const read = (): PhpValue => {
		const type = String.fromCharCode(bytes[i]); i += 2;
		switch (type) {
			case 'N': return null;
			case 'b': return until(';') === '1';
			case 'i': case 'd': return Number(until(';'));
			case 's': {
				const n = Number(until(':')); i++; // skip "
				const t = dec.decode(bytes.subarray(i, i + n)); i += n + 2; // skip ";
				return t;
			}
			case 'a': {
				const n = Number(until(':')); i++; // skip {
				const out: Record<string, PhpValue> = {};
				for (let k = 0; k < n; k++) {
					// An integer key as its digits (a key beyond 2^53, a timestamp in nanoseconds, would not survive a Number).
					if (bytes[i] === 0x69) { i += 2; const key = until(';'); out[key] = read(); } else out[String(read())] = read();
				}
				i++; // skip }
				// A list (keys 0..n-1) comes back as an array, as json_encode() would print it.
				const keys = Object.keys(out);
				return keys.every((key, k) => key === String(k)) ? Object.values(out) : out;
			}
			case 'O': {
				// O:<length>:"<class>":<count>:{<name><value>…}; only public properties (private and protected names carry \0).
				until(':'); i++; // the class name's length, then "
				const cls = until('"'); i++; // skip :
				const n = Number(until(':')); i++; // skip {
				const out: Record<string, PhpValue> = {};
				for (let k = 0; k < n; k++) {
					const name = String(read());
					if (name.includes('\0')) throw new Error(`unserialize: ${cls}'s private or protected properties are not supported`);
					out[name] = read();
				}
				i++; // skip }
				Object.defineProperty(out, PHP_CLASS, { value: cls, enumerable: false });
				return out;
			}
			default: throw new Error(`unserialize: unsupported type ${type}`);
		}
	};
	return read();
}

// @ports wp-includes/functions.php maybe_unserialize 7.2
export function maybe_unserialize(s: string | null): PhpValue {
	if (s === null) return null;
	return /^(?:N;|[bid]:[^;]*;|s:\d+:".*";|a:\d+:\{.*\}|O:\d+:"[^"]*":\d+:\{.*\})$/s.test(s.trim()) ? unserialize(s.trim()) : s;
}

// @ports wp-includes/functions.php maybe_serialize 7.2 (plus how MySQL stores the scalar: true '1', false/null '')
export function maybe_serialize(v: PhpValue): string {
	if (v === true) return '1';
	if (v === false || v === null) return '';
	return typeof v === 'string' || typeof v === 'number' ? String(v) : serialize(v);
}

// PHP's $_POST shape for bracketed names: "data[wp-auth-check]=1&order[normal]=a,b" -> nested objects.
// A repeated "name[]" collects every value, in order.
export function parse_request(form: Record<string, string | File | (string | File)[]>): Record<string, PhpValue> {
	const entries: [string, string][] = [];
	for (const [name, raw] of Object.entries(form)) {
		// A repeated name that is not name[]: the last value, as PHP keeps it.
		for (const v of Array.isArray(raw) ? (name.endsWith('[]') ? raw : [raw[raw.length - 1]]) : [raw]) entries.push([name, typeof v === 'string' ? v : '']);
	}
	return parse_str(entries);
}

// @ports PHP parse_str (a query string's name=value pairs, bracketed names nested)
export function parse_str(entries: Iterable<[string, string]>): Record<string, PhpValue> {
	const out: Record<string, PhpValue> = {};
	for (const [name, value] of entries) {
		const keys = name.replace(/\]/g, '').split('[');
		let node = out as Record<string, PhpValue>;
		keys.forEach((k, i) => {
			if (i === keys.length - 1) node[k === '' ? String(Object.keys(node).length) : k] = value;
			else node = (node[k] && typeof node[k] === 'object' ? node[k] : (node[k] = {})) as Record<string, PhpValue>;
		});
	}
	return out;
}

// PHP 8's numeric strings: an integer or a float (a fraction, an exponent), with whitespace before and after it.
const NUMERIC_PREFIX = /^[ \t\n\r\v\f]*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/;
// @ports PHP is_numeric (of a string)
export const is_numeric = (s: string) => new RegExp(`${NUMERIC_PREFIX.source}[ \\t\\n\\r\\v\\f]*$`).test(s);
// @ports PHP intval (of a string; (int) casts it the same way): its leading number, a float's integer part, else 0
export function intval(s: string): number {
	const m = NUMERIC_PREFIX.exec(s);
	return m ? Math.trunc(Number(m[0].trim())) || 0 : 0;
}

// ---- strtotime() ----
// PHP's strtotime() reads a string with timelib's scanner (parse_date.re): at each position the longest of its formats (the
// first one written on a tie), separators ( .,\t and new lines) skipped, then the date and time it set, the rest filled from
// now. Ported: the formats that name a whole date, alone or with a time of day, or a time of day alone (today's), in the UTC time zone WordPress sets. A string
// that sets the date or the time twice is an error (false). Anything else (a time without a date, relative dates, words, time
// zones, other formats) throws: timelib may read it in ways not ported here.
const T_MONTHS: Record<string, number> = {
	january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
	jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};
const T_MONTHTEXT = '(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)';
const T_MONTH = '(?:0?[0-9]|1[0-2])', T_DAY = '(?:[0-2]?[0-9]|3[01])', T_YEAR = '[0-9]{1,4}', T_YEAR4 = '[0-9]{4}';
const T_HOUR24 = '(?:[01]?[0-9]|2[0-4])', T_HOUR12 = '(?:0?[1-9]|1[0-2])', T_MINUTE = '[0-5]?[0-9]', T_SECOND = `(?:${T_MINUTE}|60)`;
const T_MINUTELZ = '[0-5][0-9]', T_MERIDIAN = '[ap]\\.?m\\.?'; // (and a space, a tab or the end after it)
type TFormat = { name: string; date: boolean; re: RegExp };
const T_FORMATS: TFormat[] = [
	{ name: 'time12', date: false, re: new RegExp(`^${T_HOUR12}(?:[:.]${T_MINUTELZ}(?:[:.]${T_MINUTELZ})?)?[ \\t]?${T_MERIDIAN}$`, 'i') }, // timetiny12|timeshort12|timelong12
	{ name: 'time24', date: false, re: new RegExp(`^t?${T_HOUR24}[:.]${T_MINUTE}(?:[:.]${T_SECOND}(?:\\.[0-9]+)?)?$`, 'i') }, // timeshort24|timelong24|iso8601long
	{ name: 'american', date: true, re: new RegExp(`^${T_MONTH}/${T_DAY}/${T_YEAR}$`) },
	{ name: 'iso8601date4', date: true, re: new RegExp(`^${T_YEAR4}-${T_MONTH}-${T_DAY}$`) },
	{ name: 'dateslash', date: true, re: new RegExp(`^${T_YEAR4}/${T_MONTH}/${T_DAY}$`) },
	{ name: 'iso8601dateslash', date: true, re: new RegExp(`^${T_YEAR4}/(?:0[0-9]|1[0-2])/(?:0[0-9]|[12][0-9]|3[01])/$`) },
	{ name: 'gnudateshort', date: true, re: new RegExp(`^${T_YEAR}-${T_MONTH}-${T_DAY}$`) }, // (and iso8601date2: the same reading)
	{ name: 'gnudateshorter', date: true, re: new RegExp(`^${T_YEAR4}-${T_MONTH}$`) },
	{ name: 'datefull', date: true, re: new RegExp(`^${T_DAY}[ \\t.-]*${T_MONTHTEXT}[ \\t.-]*${T_YEAR}$`, 'i') },
	{ name: 'pointeddate4', date: true, re: new RegExp(`^${T_DAY}[.\\t-]${T_MONTH}[.-]${T_YEAR4}$`) },
	{ name: 'datenoday', date: true, re: new RegExp(`^${T_MONTHTEXT}[ .\\t-]*${T_YEAR4}$`, 'i') },
	{ name: 'datetextual', date: true, re: new RegExp(`^${T_MONTHTEXT}[ .\\t-]*${T_DAY}[,.stndrh\\t ]*${T_YEAR}$`, 'i') },
];
// Formats not ported that can start where a ported one does and run longer (a date without its year, at the end (where the
// scanner's closing NUL counts) or with a time; a text month between dashes): where one matches as far, the string throws.
const T_UNPORTED = [
	new RegExp(`^${T_MONTHTEXT}[ .\\t-]*${T_DAY}(?:[,.stndrh\\t ]*$|[,.stndrh\\t ]+${T_HOUR24}[:.])`, 'i'), // datenoyear, dateshortwithtime…
	new RegExp(`^(?:${T_MONTHTEXT}-(?:0[0-9]|[12][0-9]|3[01])-${T_YEAR}|${T_YEAR}-${T_MONTHTEXT}-(?:0[0-9]|[12][0-9]|3[01]))`, 'i'), // pgtextshort|pgtextreverse
];
// timelib_get_nr: past what is not a digit, up to `max` digits (and how many).
function t_nr(s: { str: string; i: number }, max: number): [number, number] {
	while (s.i < s.str.length && !/[0-9]/.test(s.str[s.i])) s.i++;
	let digits = '';
	while (s.i < s.str.length && digits.length < max && /[0-9]/.test(s.str[s.i])) digits += s.str[s.i++];
	return [Number(digits), digits.length];
}
// timelib_get_month: past spaces, tabs, dashes, dots and slashes, the month's name.
function t_month(s: { str: string; i: number }): number {
	while (s.i < s.str.length && /[ \t\-./]/.test(s.str[s.i])) s.i++;
	const word = /^[a-z]+/i.exec(s.str.slice(s.i))![0].toLowerCase();
	s.i += word.length;
	return T_MONTHS[word];
}
// TIMELIB_PROCESS_YEAR: a year written with fewer than four digits and under 100 is 1970-2069.
const t_year = ([y, length]: [number, number]) => (length < 4 && y < 100 ? y + (y < 70 ? 2000 : 1900) : y);

// @ports PHP strtotime (8.3, timelib's parse_date.re: the formats named above; no $baseTimestamp)
export function strtotime(time: string): number | false {
	let date: { y: number; m: number; d: number } | null = null, clock: { h: number; i: number; s: number } | null = null;
	if (time === '') return false;
	let pos = 0, error = false;
	while (pos < time.length) {
		if (/[ .,\t\n]/.test(time[pos])) { pos++; continue; }
		// The longest format that matches here (the first one listed on a tie).
		let best: { format: TFormat; token: string } | null = null;
		for (let end = time.length; end > pos && !best; end--) {
			const token = time.slice(pos, end);
			const format = T_FORMATS.find(f => f.re.test(token) && (f.name !== 'time12' || /^[\t ]?$/.test(time[end] ?? '')));
			if (format) best = { format, token };
		}
		if (!best || T_UNPORTED.some(re => (re.exec(time.slice(pos))?.[0].length ?? 0) >= best!.token.length)) {
			throw new Error(`PHP's strtotime() of "${time}" is not ported yet.`);
		}
		const s = { str: best.token, i: 0 };
		pos += best.token.length;
		if (best.format.date) {
			if (date) { error = true; continue; } // Double date specification
			switch (best.format.name) {
				case 'american': { const m = t_nr(s, 2)[0], d = t_nr(s, 2)[0]; date = { y: t_year(t_nr(s, 4)), m, d }; break; }
				case 'iso8601date4': case 'dateslash': case 'iso8601dateslash': { const y = t_nr(s, 4)[0], m = t_nr(s, 2)[0]; date = { y, m, d: t_nr(s, 2)[0] }; break; }
				case 'gnudateshort': { const y = t_year(t_nr(s, 4)), m = t_nr(s, 2)[0]; date = { y, m, d: t_nr(s, 2)[0] }; break; }
				case 'gnudateshorter': { const y = t_year(t_nr(s, 4)); date = { y, m: t_nr(s, 2)[0], d: 1 }; break; }
				case 'datefull': { const d = t_nr(s, 2)[0]; const m = t_month(s); date = { y: t_year(t_nr(s, 4)), m, d }; break; }
				case 'pointeddate4': { const d = t_nr(s, 2)[0], m = t_nr(s, 2)[0]; date = { y: t_nr(s, 4)[0], m, d }; break; }
				case 'datenoday': { const m = t_month(s); date = { y: t_year(t_nr(s, 4)), m, d: 1 }; break; }
				case 'datetextual': { const m = t_month(s), d = t_nr(s, 2)[0]; date = { y: t_year(t_nr(s, 4)), m, d }; break; }
			}
		} else {
			if (clock) { error = true; continue; } // Double time specification
			const h = t_nr(s, 2)[0];
			let i = 0, sec = 0;
			if (/^[:.]/.test(s.str.slice(s.i))) { i = t_nr(s, 2)[0]; if (/^[:.][0-9]/.test(s.str.slice(s.i))) sec = t_nr(s, 2)[0]; }
			// timelib_meridian(): 12am is 0, 1-11pm add 12
			const meridian = best.format.name === 'time12' ? /[ap]/i.exec(s.str.slice(s.i))![0].toLowerCase() : '';
			clock = { h: meridian === 'a' && h === 12 ? 0 : meridian === 'p' && h !== 12 ? h + 12 : h, i, s: sec };
		}
	}
	if (error) return false;
	// timelib_fill_holes(): no date is today's (UTC, WordPress's default time zone); no date and no time is now.
	if (!date) {
		const now = new Date();
		date = { y: now.getUTCFullYear(), m: now.getUTCMonth() + 1, d: now.getUTCDate() };
		clock ??= { h: now.getUTCHours(), i: now.getUTCMinutes(), s: now.getUTCSeconds() };
	}
	const t = new Date(0);
	t.setUTCFullYear(date.y, date.m - 1, date.d);
	if (clock) t.setUTCHours(clock.h, clock.i, clock.s);
	return Math.floor(t.getTime() / 1000);
}

// ---- PHP values that keep PHP's key order ----
// A PHP array is a Map here (its keys in PHP's order: a JavaScript object puts integer keys first), a PHP object (stdClass) a
// PhpObject (a Map that json_encode() prints as an object even when it is empty or its keys are 0..n-1). Lists may also be
// JavaScript arrays. Where a value goes to WordPress (update_option(), meta), php_value() makes it a PhpValue.
export class PhpObject extends Map<string, Php> {}
export type Php = null | boolean | number | string | Php[] | Map<string, Php>;

// A float as PHP holds it where its kind shows (json_encode() prints 1.0 as 1, 1e-5 as 1.0e-5): what json_decode() makes of a
// number written with a fraction or an exponent, or of an integer beyond PHP_INT_MAX, when asked for PHP's numbers.
export class PhpFloat { constructor(readonly value: number) {} }
// @ports PHP php_gcvt 8.3 (main/snprintf.c, serialize_precision -1: the shortest digits that give the float back, zend_dtoa mode 0;
// what json_encode() and var_export() print for a float)
export function php_float_repr(d: number): string {
	if (d === 0) return Object.is(d, -0) ? '-0' : '0';
	const neg = d < 0;
	const [mantissa, exp] = Math.abs(d).toExponential().split('e');
	const digits = mantissa.replace('.', '');
	let decpt = Number(exp) + 1;
	let out: string;
	if (decpt < 0 ? decpt < -3 : decpt > 17) {
		// exponential format (e.g. 1.0e+00)
		--decpt;
		out = `${digits[0]}.${digits.slice(1) || '0'}e${decpt < 0 ? '-' : '+'}${Math.abs(decpt)}`;
	} else if (decpt < 0) out = `0.${'0'.repeat(-decpt)}${digits}`;
	else if (decpt === 0) out = `0.${digits}`;
	else out = digits.length > decpt ? `${digits.slice(0, decpt)}.${digits.slice(decpt)}` : digits + '0'.repeat(decpt - digits.length);
	return (neg ? '-' : '') + out;
}

// @ports PHP json_decode ($assoc: objects as arrays, else as objects; null when the text is not JSON or nests deeper than
// $depth; `php_numbers`: floats as PhpFloat and integers beyond 2^53 as bigint, as PHP tells them apart)
export function json_decode(s: string, assoc = false, depth = 512, php_numbers = false): Php {
	let i = 0, level = 0;
	const ws = () => { while (i < s.length && ' \t\n\r'.includes(s[i])) i++; };
	const fail = () => { throw new SyntaxError('json'); };
	const str = (): string => {
		const start = i;
		const m = /^"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/.exec(s.slice(start));
		if (!m) fail();
		i += m![0].length;
		// (a lone UTF-16 surrogate: JSON_ERROR_UTF16)
		if (/\\u[dD][89abAB][0-9a-fA-F]{2}(?!\\u[dD][c-fC-F][0-9a-fA-F]{2})|(?<!\\u[dD][89abAB][0-9a-fA-F]{2})\\u[dD][c-fC-F][0-9a-fA-F]{2}/.test(m![0].replace(/\\\\/g, '  '))) fail();
		return JSON.parse(m![0]) as string;
	};
	const value = (): Php => {
		ws();
		const c = s[i];
		if ((c === '{' || c === '[') && ++level > depth) fail();
		if (c === '{') {
			i++;
			const out: Map<string, Php> = assoc ? new Map() : new PhpObject();
			ws();
			if (s[i] === '}') { i++; level--; return out; }
			for (;;) {
				ws();
				if (s[i] !== '"') fail();
				const k = str();
				ws();
				if (s[i++] !== ':') fail();
				out.set(k, value());
				ws();
				if (s[i] === ',') { i++; continue; }
				if (s[i++] !== '}') fail();
				level--;
				return out;
			}
		}
		if (c === '[') {
			i++;
			const out: Php[] = [];
			ws();
			if (s[i] === ']') { i++; level--; return out; }
			for (;;) {
				out.push(value());
				ws();
				if (s[i] === ',') { i++; continue; }
				if (s[i++] !== ']') fail();
				level--;
				return out;
			}
		}
		if (c === '"') return str();
		const m = /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(s.slice(i));
		if (!m) fail();
		i += m![0].length;
		const t = m![0];
		if (t === 'true' || t === 'false' || t === 'null') return t === 'true' ? true : t === 'false' ? false : null;
		if (!php_numbers) return Number(t);
		if (/[.eE]/.test(t)) return new PhpFloat(Number(t)) as unknown as Php;
		const n = BigInt(t);
		if (n > 9223372036854775807n || n < -9223372036854775808n) return new PhpFloat(Number(t)) as unknown as Php;
		return (Number.isSafeInteger(Number(n)) ? Number(n) : n) as unknown as Php;
	};
	try {
		const v = value();
		ws();
		return i === s.length ? v : null;
	} catch {
		return null;
	}
}

// A Php value as WordPress code here takes it (get_option()'s shapes: an array a plain object, or a JavaScript array when it is
// a list; an object a plain object carrying its class, stdClass).
export function php_value(v: Php | undefined): PhpValue {
	if (v === undefined) return null;
	if (Array.isArray(v)) return v.map(php_value);
	if (v instanceof PhpObject) {
		const out: Record<string, PhpValue> = {};
		for (const [k, x] of v) out[k] = php_value(x);
		Object.defineProperty(out, PHP_CLASS, { value: 'stdClass', enumerable: false });
		return out;
	}
	if (v instanceof Map) {
		const entries = [...v.entries()];
		if (entries.every(([k], n) => k === String(n))) return entries.map(([, x]) => php_value(x));
		return Object.fromEntries(entries.map(([k, x]) => [k, php_value(x)]));
	}
	return v;
}
// A PhpValue (get_option()'s) as a Php value: a plain object is an array (a Map), one carrying a class an object.
export function php_of(v: PhpValue | undefined): Php {
	if (v === undefined) return null;
	if (Array.isArray(v)) return v.map(php_of);
	if (v && typeof v === 'object') {
		const out = php_class(v) !== undefined ? new PhpObject() : new Map<string, Php>();
		for (const [k, x] of Object.entries(v)) out.set(k, php_of(x));
		return out;
	}
	return v;
}
