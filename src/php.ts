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
