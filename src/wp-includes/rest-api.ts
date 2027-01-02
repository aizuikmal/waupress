// ← wp-includes/rest-api.php, rest-api/class-wp-rest-request.php, class-wp-rest-response.php
// The REST API's helpers. Routes and dispatch live in rest-api/class-wp-rest-server.ts, the
// endpoints in rest-api/endpoints/, one file per WordPress controller.
import { intval, is_numeric, type PhpValue } from '../php';
import { home_url, type WP } from '../wp-settings';
import registered from './rest-api/registered.json' with { type: 'json' };
import themes from './themes.json' with { type: 'json' };
import { get_post_type_object } from './post';
import { get_taxonomy } from './taxonomy';
import { sanitize_url } from './formatting';

// A request as the endpoints see it: params = URL query, then the JSON or form body, then the route's
// named groups (WP_REST_Request::get_params order: URL, body, defaults; route params win).
export type WP_REST_Request = {
	method: string;                     // GET, POST, PUT, PATCH, DELETE, OPTIONS
	route: string;                      // "/wp/v2/posts/1"
	params: Record<string, PhpValue>;
	query: string;                      // the URL query as sent (for collection links)
	has: (name: string) => boolean;     // WP_REST_Request::has_param (a JSON null counts)
	files?: Record<string, File>;       // get_file_params(): multipart files
	body?: ArrayBuffer;                 // get_body(): a raw upload (not JSON or a form)
	headers?: Headers;                  // get_headers()
};

export type Link = { href: string; [attr: string]: unknown };
export type WP_REST_Response = {
	status: number;
	data: unknown;
	headers: Record<string, string | number>;
	links?: Record<string, Link[]>;     // rel -> links (full https://api.w.org/ rels, compacted when sent)
};

// A route and what it answers (register_rest_route).
export type Endpoint = {
	methods: string[];
	callback: (wp: WP, req: WP_REST_Request) => Promise<WP_REST_Response>;
	permission?: (wp: WP, req: WP_REST_Request) => Promise<true | WP_REST_Response>;
};
// `registered`: for a route a controller registers per post type or taxonomy (create_initial_rest_routes), whether it is
// registered on this request (the type is, and is shown in REST), from the route's named groups.
export type Route = { pattern: RegExp; endpoints: Endpoint[]; registered?: (wp: WP, groups: Record<string, string>) => boolean };
// "/wp/v2/posts/(?P<id>[\d]+)" as WordPress writes routes.
export const route = (path: string, ...endpoints: Endpoint[]): Route =>
	({ pattern: new RegExp(`^${path.replace(/\(\?P</g, '(?<')}$`), endpoints });
export const READABLE = ['GET'], CREATABLE = ['POST'], EDITABLE = ['POST', 'PUT', 'PATCH'], DELETABLE = ['DELETE'];

// @ports wp-includes/rest-api.php rest_ensure_response 7.2
export const rest_ensure_response = (data: unknown, headers: Record<string, string | number> = {}): WP_REST_Response =>
	({ status: 200, data, headers });

// A WP_Error as the REST API returns it.
// @ports wp-includes/rest-api.php rest_convert_error_to_response 7.2
export const rest_error = (code: string, message: string, status: number, extra: Record<string, unknown> = {}): WP_REST_Response =>
	({ status, data: { code, message, data: { status, ...extra } }, headers: {} });
export const is_rest_error = (r: unknown): r is WP_REST_Response =>
	!!r && typeof r === 'object' && 'status' in r && (r as WP_REST_Response).status >= 400;

// An endpoint WordPress has and we do not answer yet (it is still listed, for the Allow header).
export const not_yet = async (): Promise<WP_REST_Response> => rest_error('waupress_not_implemented', 'Not implemented yet.', 501);

// The prev/next Link header of a collection page (WP_REST_Response::link_header in each get_items).
// `query` is the request's URL query, in its own order; `arrays` names the params the route's args make arrays (sanitized in
// place, so they come back as name[0]=…).
export function collection_links(wp: WP, route: string, query: string, page: number, pages: number, arrays: string[] = []): string | undefined {
	const at = (n: number) => {
		const q = new URLSearchParams([...new URLSearchParams(query)].flatMap(([k, v]): [string, string][] => (arrays.includes(k) ? wp_parse_list(v).map((x, i) => [`${k}[${i}]`, x]) : [[k, v]])));
		q.set('page', String(n));
		return `<${rest_url(wp, route)}?${q.toString().replace(/%2C/gi, ',')}>`;
	};
	const links = [...(page > 1 ? [`${at(page - 1)}; rel="prev"`] : []), ...(page < pages ? [`${at(page + 1)}; rel="next"`] : [])];
	return links.length ? links.join(', ') : undefined;
}

// @ports wp-includes/rest-api.php rest_authorization_required_code 7.2
export const rest_authorization_required_code = (wp: WP) => (wp.user ? 403 : 401);

// @ports wp-includes/rest-api.php rest_get_url_prefix 7.2
export const rest_get_url_prefix = () => 'wp-json';
// @ports wp-includes/rest-api.php rest_url 7.2 (pretty permalinks: /wp-json/<route>)
export const rest_url = (wp: WP, path = '') => home_url(wp, `${rest_get_url_prefix()}/${path.replace(/^\//, '')}`);

// WordPress's own post types shown in REST that get_post_type_object does not hold yet (create_initial_post_types): their
// rest_base, all in wp/v2.
const CORE_REST_BASES: Record<string, string> = {
	attachment: 'media', wp_block: 'blocks', wp_template: 'templates', wp_template_part: 'template-parts', wp_global_styles: 'global-styles', wp_navigation: 'navigation',
};

// @ports wp-includes/rest-api.php rest_get_route_for_post_type_items 7.2 (no rest_route_for_post_type_items filter)
export function rest_get_route_for_post_type_items(wp: WP, post_type: string): string {
	if (CORE_REST_BASES[post_type]) return `/wp/v2/${CORE_REST_BASES[post_type]}`;
	const type = get_post_type_object(wp, post_type);
	if (!type) return '';
	if (!type.show_in_rest) return '';
	const namespace = type.rest_namespace || 'wp/v2';
	const rest_base = type.rest_base || type.name;
	return `/${namespace}/${rest_base}`;
}

// WordPress's own taxonomies shown in REST that get_taxonomy does not hold yet (create_initial_taxonomies): their rest_base
// and object types. nav_menu has its own controller (class-wp-rest-menus-controller.ts).
export const CORE_REST_TAXONOMIES: Record<string, { rest_base: string; object_type: string[]; hierarchical: boolean }> = {
	wp_pattern_category: { rest_base: 'wp_pattern_category', object_type: ['wp_block'], hierarchical: false },
	nav_menu: { rest_base: 'menus', object_type: ['nav_menu_item'], hierarchical: false },
};

// @ports wp-includes/rest-api.php rest_get_route_for_taxonomy_items 7.2 (no rest_route_for_taxonomy_items filter)
export function rest_get_route_for_taxonomy_items(wp: WP, name: string): string {
	if (CORE_REST_TAXONOMIES[name]) return `/wp/v2/${CORE_REST_TAXONOMIES[name].rest_base}`;
	const taxonomy = get_taxonomy(wp, name);
	if (!taxonomy) return '';
	if (!taxonomy.show_in_rest) return '';
	const namespace = taxonomy.rest_namespace || 'wp/v2';
	const rest_base = taxonomy.rest_base || taxonomy.name;
	return `/${namespace}/${rest_base}`;
}

// @ports wp-includes/functions.php mysql_to_rfc3339 7.2
export const mysql_to_rfc3339 = (date: string) => date.replace(' ', 'T');

// @ports wp-includes/rest-api.php rest_get_date_with_gmt 7.2 (the site runs on UTC: gmt_offset 0, no timezone)
// "2026-12-20T10:00:00" (optionally with a zone) -> [local, gmt] in MySQL format, or null when invalid.
export function rest_get_date_with_gmt(date: string, is_utc = false): [string, string] | null {
	const m = date.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/i);
	if (!m) return null;
	let ms = Date.parse(`${m[1]}T${m[2]}Z`);
	if (Number.isNaN(ms)) return null;
	if (m[4] && m[4].toUpperCase() !== 'Z') {
		const [, sign, hh, mm] = m[4].match(/([+-])(\d{2}):?(\d{2})/)!;
		ms -= (sign === '-' ? -1 : 1) * (Number(hh) * 60 + Number(mm)) * 60_000;
	}
	void is_utc;
	const mysql = new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
	return [mysql, mysql];
}

// A list param: "1,2", ["1","2"] or {"0":"1"} (include[0]=1) -> ["1","2"].
// @ports wp-includes/functions.php wp_parse_list 7.2
export function wp_parse_list(v: PhpValue | undefined): string[] {
	if (v === undefined || v === null || v === '') return [];
	if (typeof v === 'object') return Object.values(v).map(String);
	return String(v).split(/[\s,]+/).filter(Boolean);
}
// @ports wp-includes/functions.php wp_parse_id_list 7.2
export const wp_parse_id_list = (v: PhpValue | undefined) => [...new Set(wp_parse_list(v).map(x => Math.abs(parseInt(x, 10) || 0)))];

// The schema WordPress publishes for a route (from its OPTIONS response), used to filter by context.
export type Schema = { type?: string | string[]; context?: string[]; default?: unknown; properties?: Record<string, Schema>; [key: string]: unknown };
const REGISTERED = registered as unknown as Record<string, { body: { schema?: Schema }; headers: Record<string, string | number> }>;
export const get_item_schema = (collection: string): Schema | undefined => REGISTERED[`OPTIONS ${collection}`]?.body.schema;

// @ports wp-includes/rest-api/endpoints/class-wp-rest-controller.php WP_REST_Controller::filter_response_by_context 7.2
// Drops the fields (and nested fields) whose schema `context` does not list this context.
export function filter_response_by_context(data: Record<string, unknown>, context: string, schema?: Schema): Record<string, unknown> {
	const props = schema?.properties;
	if (!props) return data;
	for (const [key, value] of Object.entries(data)) {
		const prop = props[key];
		if (!prop) continue;
		if (prop.context && !prop.context.includes(context)) { delete data[key]; continue; }
		if (prop.properties && value && typeof value === 'object' && !Array.isArray(value)) {
			for (const [sub, def] of Object.entries(prop.properties)) {
				if (def.context && !def.context.includes(context)) delete (value as Record<string, unknown>)[sub];
			}
		}
	}
	return data;
}

// @ports wp-includes/rest-api.php rest_is_field_included 7.2
export function rest_is_field_included(field: string, fields: string[]): boolean {
	if (fields.includes(field)) return true;
	for (const f of fields) {
		if (f.startsWith(`${field}.`)) return true;   // a nested field of this one was asked for
		if (field.startsWith(`${f}.`)) return true;   // this field is nested in one asked for
	}
	return false;
}

// @ports wp-includes/rest-api.php rest_filter_response_fields 7.2 (the _fields param)
export function rest_filter_response_fields(data: unknown, fields: string[]): unknown {
	if (!fields.length) return data;
	// Keeps the data's own key order, like WordPress (array_intersect_key).
	const pick = (item: Record<string, unknown>, prefix = ''): Record<string, unknown> => {
		const out: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(item)) {
			const path = prefix + k;
			if (fields.includes(path) || fields.some(f => path.startsWith(f + '.'))) out[k] = v;
			else if (fields.some(f => f.startsWith(path + '.')) && v && typeof v === 'object' && !Array.isArray(v)) out[k] = pick(v as Record<string, unknown>, path + '.');
		}
		return out;
	};
	if (Array.isArray(data)) return data.map(d => (d && typeof d === 'object' ? pick(d as Record<string, unknown>) : d));
	return data && typeof data === 'object' ? pick(data as Record<string, unknown>) : data;
}

// The registered response WordPress gives for a route that only reads registries and theme files
// (types, taxonomies, schemas, patterns, templates…): see `npm run upstream editor`.
// Keys ignore _locale and param order.
const key = (route: string, query: URLSearchParams) => {
	const q = [...query].filter(([k]) => k !== '_locale').sort(([a], [b]) => a.localeCompare(b));
	return route.replace(/\/$/, '') + (q.length ? '?' + q.map(([k, v]) => `${k}=${v}`).join('&') : '');
};
const BY_KEY = new Map<string, { body: unknown; headers: Record<string, string | number> }>();
for (const [k, v] of Object.entries(REGISTERED)) {
	if (k === 'version' || k === 'theme') continue;
	if (k.startsWith('OPTIONS ')) { BY_KEY.set(k, v); continue; }
	const u = new URL(k, 'http://x');
	BY_KEY.set(key(u.pathname, u.searchParams), v);
}
const fill = (wp: WP, v: unknown) => JSON.parse(JSON.stringify(v).replaceAll('{{siteurl}}', wp.siteurl));
// The responses that follow the active theme (its supports, template types, patterns): themes.json, per theme.
const BY_THEME = new Map(Object.entries((themes as unknown as { themes: Record<string, { rest?: Record<string, { body: unknown; headers: Record<string, string | number> }> }> }).themes)
	.map(([slug, t]) => [slug, new Map(Object.entries(t.rest ?? {}).map(([k, v]) => {
		if (k.startsWith('OPTIONS ')) return [k, v];
		const u = new URL(k, 'http://x');
		return [key(u.pathname, u.searchParams), v];
	}))]));
export function registered_response(wp: WP, method: string, route: string, query: URLSearchParams): WP_REST_Response | null {
	const k = method === 'OPTIONS' ? `OPTIONS ${route.replace(/\/$/, '').replace(/\/\d+(?=\/|$)/g, '/{id}')}` : key(route, query);
	const theme = BY_THEME.get(wp.theme_json.src.slug);
	const lookup = (key_: string) => theme?.get(key_) ?? BY_KEY.get(key_);
	// _fields is applied to the response afterwards: the dump has the whole response.
	const q2 = new URLSearchParams([...query].filter(([name]) => name !== '_fields'));
	const k2 = method === 'OPTIONS' ? k : key(route, q2);
	const hit = lookup(k) ?? lookup(k2) ?? (method === 'GET' && !q2.has('context') ? lookup(key(route, new URLSearchParams([...q2, ['context', 'view']]))) : undefined);
	return hit ? { status: 200, data: fill(wp, hit.body), headers: { ...hit.headers } } : null;
}
export const ACTIVE_THEME = (registered as { theme: string }).theme;
// A route's schema with the active theme's additions when it has some (Divi registers post meta for every post type).
export const get_theme_item_schema = (wp: WP, collection: string): Schema | undefined =>
	(BY_THEME.get(wp.theme_json.src.slug)?.get(`OPTIONS ${collection}`)?.body as { schema?: Schema } | undefined)?.schema ?? get_item_schema(collection);

// ---- Values checked and cleaned by their JSON schema (rest_validate_value_from_schema, rest_sanitize_value_from_schema) ----
// Ported for the schemas of the widgets that keep their instance by one (WP_Widget_Media): the types null, boolean, integer,
// number, string and array (with items), enum, minimum / maximum (exclusive too), minLength / maxLength, minItems / maxItems
// and the uri format. A keyword outside these (anyOf, oneOf, objects, patterns, other formats) throws.
export type ValueSchema = { type?: string | string[]; enum?: unknown[]; items?: ValueSchema; minimum?: number; maximum?: number; exclusiveMinimum?: boolean;
	exclusiveMaximum?: boolean; minLength?: number; maxLength?: number; minItems?: number; maxItems?: number; format?: string; [key: string]: unknown };
export type SchemaError = { code: string; message: string; data?: { param: string } };
const schema_error = (code: string, message: string, param?: string): SchemaError => (param === undefined ? { code, message } : { code, message, data: { param } });
const is_scalar = (v: unknown) => ['string', 'number', 'boolean'].includes(typeof v);
const php_string = (v: unknown) => (v === true ? '1' : v === false || v === null || v === undefined ? '' : String(v));
const check_schema_keywords = (args: ValueSchema) => {
	for (const k of ['anyOf', 'oneOf', 'properties', 'additionalProperties', 'patternProperties', 'pattern', 'multipleOf', 'uniqueItems']) {
		if (k in args) throw new Error(`rest_validate_value_from_schema with ${k} is not ported yet.`);
	}
	if (Array.isArray(args.type) || args.type === 'object') throw new Error(`rest_validate_value_from_schema of the type ${JSON.stringify(args.type)} is not ported yet.`);
	if (args.format !== undefined && args.format !== 'uri') throw new Error(`rest_validate_value_from_schema with the format ${args.format} is not ported yet.`);
};

// @ports wp-includes/rest-api.php rest_is_boolean 7.2
export const rest_is_boolean = (v: unknown) => typeof v === 'boolean' || (typeof v === 'string' ? ['false', 'true', '0', '1'].includes(v.toLowerCase()) : typeof v === 'number' && (v === 0 || v === 1));
// @ports wp-includes/rest-api.php rest_sanitize_boolean 7.2
export const rest_sanitize_boolean = (v: unknown): boolean => {
	if (typeof v === 'string' && ['false', '0'].includes(v.toLowerCase())) return false;
	return v !== '' && v !== '0' && v !== 0 && v !== false && v !== null && v !== undefined && !(Array.isArray(v) && !v.length) && !(typeof v === 'object' && v !== null && !Object.keys(v).length);
};
const value_is_numeric = (v: unknown) => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && is_numeric(v));
// @ports wp-includes/rest-api.php rest_is_integer 7.2
export function rest_is_integer(v: unknown): boolean {
	if (typeof v === 'number' && Number.isInteger(v)) return true;
	if (typeof v === 'string' && /^\s*[+-]?[0-9]+\s*$/.test(v)) return true;
	if (!value_is_numeric(v)) return false;
	const f = Number(typeof v === 'string' ? v.trim() : v);
	return Math.floor(f) === f;
}
// @ports wp-includes/functions.php wp_is_numeric_array 7.2
const wp_is_numeric_array = (v: unknown) => Array.isArray(v) || (typeof v === 'object' && v !== null && Object.keys(v).every(k => /^-?\d+$/.test(k)));
// @ports wp-includes/rest-api.php rest_is_array 7.2
export const rest_is_array = (v: unknown) => wp_is_numeric_array(is_scalar(v) ? wp_parse_list(php_string(v)) : v);
// @ports wp-includes/rest-api.php rest_sanitize_array 7.2
export function rest_sanitize_array(v: unknown): unknown[] {
	if (is_scalar(v)) return wp_parse_list(php_string(v));
	if (!v || typeof v !== 'object') return [];
	return Object.values(v);
}
// @ports wp-includes/rest-api.php rest_are_values_equal 7.2 (scalars and lists)
const rest_are_values_equal = (a: unknown, b: unknown): boolean => {
	if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => rest_are_values_equal(x, b[i]));
	return a === b;
};
// @ports wp-includes/rest-api.php rest_validate_enum 7.2
function rest_validate_enum(value: unknown, args: ValueSchema, param: string): SchemaError | true {
	const sanitized = rest_sanitize_value_from_schema(value, args, param);
	if (args.enum!.some(e => rest_are_values_equal(sanitized, e))) return true;
	const values = args.enum!.map(e => (is_scalar(e) ? php_string(e) : JSON.stringify(e)));
	if (values.length === 1) return schema_error('rest_not_in_enum', `${param} is not ${values[0]}.`);
	// wp_sprintf( '%l' ): a list joined with commas, "and" before the last
	return schema_error('rest_not_in_enum', `${param} is not one of ${values.length === 2 ? values.join(' and ') : `${values.slice(0, -1).join(', ')}, and ${values[values.length - 1]}`}.`);
}
// @ports wp-includes/rest-api.php rest_validate_number_value_from_schema 7.2 (no multipleOf)
function rest_validate_number_value_from_schema(value: unknown, args: ValueSchema, param: string): SchemaError | true {
	if (!value_is_numeric(value)) return schema_error('rest_invalid_type', `${param} is not of type ${args.type}.`, param);
	const v = Number(typeof value === 'string' ? value.trim() : value);
	const { minimum: min, maximum: max } = args;
	const xmin = !!args.exclusiveMinimum, xmax = !!args.exclusiveMaximum;
	const d = (n: number) => Math.trunc(n); // sprintf( '%d' )
	if (min !== undefined && max === undefined) {
		if (xmin && v <= min) return schema_error('rest_out_of_bounds', `${param} must be greater than ${d(min)}`);
		if (!xmin && v < min) return schema_error('rest_out_of_bounds', `${param} must be greater than or equal to ${d(min)}`);
	}
	if (max !== undefined && min === undefined) {
		if (xmax && v >= max) return schema_error('rest_out_of_bounds', `${param} must be less than ${d(max)}`);
		if (!xmax && v > max) return schema_error('rest_out_of_bounds', `${param} must be less than or equal to ${d(max)}`);
	}
	if (min !== undefined && max !== undefined) {
		const out = (xmin ? v <= min : v < min) || (xmax ? v >= max : v > max);
		if (out) {
			const words = xmin && xmax ? ['(exclusive)', '(exclusive)'] : xmin ? ['(exclusive)', '(inclusive)'] : xmax ? ['(inclusive)', '(exclusive)'] : ['(inclusive)', '(inclusive)'];
			return schema_error('rest_out_of_bounds', `${param} must be between ${d(min)} ${words[0]} and ${d(max)} ${words[1]}`);
		}
	}
	return true;
}
// @ports wp-includes/rest-api.php rest_validate_value_from_schema 7.2 (see ValueSchema)
// @ports wp-includes/rest-api.php rest_validate_null_value_from_schema 7.2
// @ports wp-includes/rest-api.php rest_validate_boolean_value_from_schema 7.2
// @ports wp-includes/rest-api.php rest_validate_array_value_from_schema 7.2 (no uniqueItems)
// @ports wp-includes/rest-api.php rest_validate_string_value_from_schema 7.2 (no pattern)
// @ports wp-includes/rest-api.php rest_validate_integer_value_from_schema 7.2
export function rest_validate_value_from_schema(value: unknown, args: ValueSchema, param = ''): SchemaError | true {
	check_schema_keywords(args);
	let valid: SchemaError | true = true;
	switch (args.type) {
		case 'null': if (value !== null) valid = schema_error('rest_invalid_type', `${param} is not of type null.`, param); break;
		case 'boolean': if (!rest_is_boolean(value)) valid = schema_error('rest_invalid_type', `${param} is not of type boolean.`, param); break;
		case 'array': {
			if (!rest_is_array(value)) { valid = schema_error('rest_invalid_type', `${param} is not of type array.`, param); break; }
			const list = rest_sanitize_array(value);
			if (args.items) {
				for (const [index, v] of list.entries()) {
					const item = rest_validate_value_from_schema(v, args.items, `${param}[${index}]`);
					if (item !== true) return item;
				}
			}
			const items = (n: number) => `${n} item${n === 1 ? '' : 's'}`;
			if (args.minItems !== undefined && list.length < args.minItems) valid = schema_error('rest_too_few_items', `${param} must contain at least ${items(args.minItems)}.`);
			else if (args.maxItems !== undefined && list.length > args.maxItems) valid = schema_error('rest_too_many_items', `${param} must contain at most ${items(args.maxItems)}.`);
			break;
		}
		case 'number': valid = rest_validate_number_value_from_schema(value, args, param); break;
		case 'string': {
			if (typeof value !== 'string') { valid = schema_error('rest_invalid_type', `${param} is not of type string.`, param); break; }
			const chars = (n: number) => `${n} character${n === 1 ? '' : 's'}`;
			const length = [...value].length; // mb_strlen
			if (args.minLength !== undefined && length < args.minLength) valid = schema_error('rest_too_short', `${param} must be at least ${chars(args.minLength)} long.`);
			else if (args.maxLength !== undefined && length > args.maxLength) valid = schema_error('rest_too_long', `${param} must be at most ${chars(args.maxLength)} long.`);
			break;
		}
		case 'integer':
			valid = rest_validate_number_value_from_schema(value, args, param);
			if (valid === true && !rest_is_integer(value)) valid = schema_error('rest_invalid_type', `${param} is not of type integer.`, param);
			break;
	}
	if (valid !== true) return valid;
	if (args.enum?.length) return rest_validate_enum(value, args, param);
	return true;
}
// @ports wp-includes/rest-api.php rest_sanitize_value_from_schema 7.2 (see ValueSchema)
export function rest_sanitize_value_from_schema(value: unknown, args: ValueSchema, param = ''): unknown {
	check_schema_keywords(args);
	if (args.type === 'array') {
		const list = rest_sanitize_array(value);
		return args.items ? list.map((v, index) => rest_sanitize_value_from_schema(v, args.items!, `${param}[${index}]`)) : list;
	}
	if (args.type === 'null') return null;
	if (args.type === 'integer') return typeof value === 'string' ? intval(value) : typeof value === 'number' ? Math.trunc(value) : value === true ? 1 : 0;
	if (args.type === 'number') return typeof value === 'string' ? (is_numeric(value) ? Number(value.trim()) : Number(NUMERIC_FLOAT.exec(value)?.[0] ?? 0)) : Number(value ?? 0);
	if (args.type === 'boolean') return rest_sanitize_boolean(value);
	if (args.format === 'uri' && (args.type === undefined || args.type === 'string')) return sanitize_url(php_string(value));
	if (args.type === 'string') return php_string(value);
	return value;
}
// (float) of a string: its leading number
const NUMERIC_FLOAT = /^[ \t\n\r\v\f]*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/;
