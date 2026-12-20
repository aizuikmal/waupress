// html`...` escapes every interpolated value unless it is already html`` (or raw()).
// Arrays are joined; null, undefined and false print nothing.
export class Html {
	constructor(readonly value: string) {}
	toString() { return this.value; }
}
export const raw = (s: string) => new Html(s);

export function html(strings: TemplateStringsArray, ...values: unknown[]): Html {
	let out = strings[0];
	values.forEach((v, i) => { out += show(v) + strings[i + 1]; });
	return new Html(out);
}

function show(v: unknown): string {
	if (v instanceof Html) return v.value;
	if (Array.isArray(v)) return v.map(show).join('');
	if (v === null || v === undefined || v === false) return '';
	return esc_html(String(v));
}

// @ports wp-includes/formatting.php esc_html 7.2
export const esc_html = (s: string) =>
	s.replace(/&(?!(?:[a-zA-Z][a-zA-Z0-9]*|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;')
		.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');

// @ports wp-includes/formatting.php esc_attr 7.2
export const esc_attr = esc_html;
