// ← wp-includes/rest-api.php, rest-api/class-wp-rest-request.php, class-wp-rest-response.php
// The REST API's helpers. Routes and dispatch live in rest-api/class-wp-rest-server.ts, the
// endpoints in rest-api/endpoints/, one file per WordPress controller.
import type { PhpValue } from '../php';
import { home_url, type WP } from '../wp-settings';
import registered from './rest-api/registered.json' with { type: 'json' };
import themes from './themes.json' with { type: 'json' };
import { get_post_type_object } from './post';
import { get_taxonomy } from './taxonomy';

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
