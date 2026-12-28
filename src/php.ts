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
				for (let k = 0; k < n; k++) out[String(read())] = read();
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
		for (const v of Array.isArray(raw) ? (name.endsWith('[]') ? raw : [raw[0]]) : [raw]) entries.push([name, typeof v === 'string' ? v : '']);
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
// now. Ported: the formats that name a whole date, alone or with a time of day, in the UTC time zone WordPress sets. A string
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
	if (!date) throw new Error(`PHP's strtotime() of "${time}" (no date: today's) is not ported yet.`);
	const t = new Date(0);
	t.setUTCFullYear(date.y, date.m - 1, date.d);
	if (clock) t.setUTCHours(clock.h, clock.i, clock.s);
	return Math.floor(t.getTime() / 1000);
}
