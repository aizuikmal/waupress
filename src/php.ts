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

// ---- PHP values that keep PHP's key order ----
// A PHP array is a Map here (its keys in PHP's order: a JavaScript object puts integer keys first), a PHP object (stdClass) a
// PhpObject (a Map that json_encode() prints as an object even when it is empty or its keys are 0..n-1). Lists may also be
// JavaScript arrays. Where a value goes to WordPress (update_option(), meta), php_value() makes it a PhpValue.
export class PhpObject extends Map<string, Php> {}
// A float json_encode() prints as PHP does: a whole one with ".0" (ceil()'s, a page count).
export class PhpFloat { constructor(readonly value: number) {} }
export type Php = null | boolean | number | string | Php[] | Map<string, Php> | PhpFloat;

// @ports PHP json_decode ($assoc: objects as arrays, else as objects; null when the text is not JSON)
export function json_decode(s: string, assoc = false): Php {
	let i = 0;
	const ws = () => { while (i < s.length && ' \t\n\r'.includes(s[i])) i++; };
	const fail = () => { throw new SyntaxError('json'); };
	const str = (): string => {
		const start = i;
		const m = /^"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/.exec(s.slice(start));
		if (!m) fail();
		i += m![0].length;
		return JSON.parse(m![0]) as string;
	};
	const value = (): Php => {
		ws();
		const c = s[i];
		if (c === '{') {
			i++;
			const out: Map<string, Php> = assoc ? new Map() : new PhpObject();
			ws();
			if (s[i] === '}') { i++; return out; }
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
				return out;
			}
		}
		if (c === '[') {
			i++;
			const out: Php[] = [];
			ws();
			if (s[i] === ']') { i++; return out; }
			for (;;) {
				out.push(value());
				ws();
				if (s[i] === ',') { i++; continue; }
				if (s[i++] !== ']') fail();
				return out;
			}
		}
		if (c === '"') return str();
		const m = /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(s.slice(i));
		if (!m) fail();
		i += m![0].length;
		return m![0] === 'true' ? true : m![0] === 'false' ? false : m![0] === 'null' ? null : Number(m![0]);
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
	if (v instanceof PhpFloat) return v.value;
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
