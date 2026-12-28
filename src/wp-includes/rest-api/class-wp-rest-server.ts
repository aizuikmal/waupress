// ← wp-includes/rest-api/class-wp-rest-server.php, and from wp-includes/rest-api.php the functions
// that dispatch: rest_do_request, rest_preload_api_request, rest_cookie_check_errors, rest_api_loaded.
// Routes come from the endpoint files; what only reads registries and theme files is answered from
// rest-api/registered.json (see registered_response).
import { parse_str, type PhpValue } from '../../php';
import { nocache_headers, type WP } from '../../wp-settings';
import { current_user_can } from '../capabilities';
import { wp_create_nonce, wp_verify_nonce } from '../pluggable';
import { CREATABLE, READABLE, registered_response, rest_ensure_response, rest_error, route, rest_filter_response_fields, rest_url, wp_parse_list, type Link, type Route, type WP_REST_Request, type WP_REST_Response } from '../rest-api';
import { get_user_global_styles_post_id } from '../class-wp-theme-json-resolver';
import { theme_image_subsizes } from '../media';
import { routes as attachments } from './endpoints/class-wp-rest-attachments-controller';
import { routes as autosaves } from './endpoints/class-wp-rest-autosaves-controller';
import { routes as comments } from './endpoints/class-wp-rest-comments-controller';
import { routes as global_styles } from './endpoints/class-wp-rest-global-styles-controller';
import { routes as menus } from './endpoints/class-wp-rest-menus-controller';
import { routes as menu_items } from './endpoints/class-wp-rest-menu-items-controller';
import { routes as menu_locations } from './endpoints/class-wp-rest-menu-locations-controller';
import { routes as icons } from './endpoints/class-wp-rest-icons-controller';
import { routes as block_renderer } from './endpoints/class-wp-rest-block-renderer-controller';
import { routes as navigation_fallback } from './endpoints/class-wp-rest-navigation-fallback-controller';
import { routes as posts } from './endpoints/class-wp-rest-posts-controller';
import { routes as revisions } from './endpoints/class-wp-rest-revisions-controller';
import { routes as search } from './endpoints/class-wp-rest-search-controller';
import { routes as settings } from './endpoints/class-wp-rest-settings-controller';
import { routes as templates } from './endpoints/class-wp-rest-templates-controller';
import { routes as terms } from './endpoints/class-wp-rest-terms-controller';
import { routes as users } from './endpoints/class-wp-rest-users-controller';
import { routes as sidebars } from './endpoints/class-wp-rest-sidebars-controller';
import { routes as widgets } from './endpoints/class-wp-rest-widgets-controller';
import { routes as widget_types } from './endpoints/class-wp-rest-widget-types-controller';

// @ports wp-includes/rest-api/class-wp-rest-server.php WP_REST_Server::get_index 7.2 (the site fields; namespaces and routes are not listed)
// @ports wp-includes/media.php _wp_get_client_side_media_image_settings 7.2 (in the index for users who can upload)
async function get_index(wp: WP) {
	const o = (k: string) => wp.options.get(k) ?? '';
	const images = (await current_user_can(wp, 'upload_files')) ? {
		image_sizes: wp_get_registered_image_subsizes(wp), image_size_threshold: 2560, image_strip_meta: true, image_max_bit_depth: 16, generate_animated_image_subsizes: true,
	} : {};
	return rest_ensure_response({
		name: o('blogname'), description: o('blogdescription'), url: o('siteurl'), home: o('home'),
		gmt_offset: o('gmt_offset') || '0', timezone_string: o('timezone_string'),
		page_for_posts: Number(o('page_for_posts')) || 0, page_on_front: Number(o('page_on_front')) || 0, show_on_front: o('show_on_front'),
		...images,
		site_logo: Number(o('site_logo')) || 0, site_icon: Number(o('site_icon')) || 0, site_icon_url: '',
	});
}

// @ports wp-includes/media.php wp_get_registered_image_subsizes 7.2 (the default sizes, then the active theme's)
function wp_get_registered_image_subsizes(wp: WP) {
	const n = (k: string) => Number(wp.options.get(k)) || 0;
	const out: Record<string, { width: number; height: number; crop: boolean | [string, string] }> = {};
	for (const s of ['thumbnail', 'medium', 'medium_large', 'large']) out[s] = { width: n(`${s}_size_w`), height: n(`${s}_size_h`), crop: s === 'thumbnail' && wp.options.get('thumbnail_crop') === '1' };
	out['1536x1536'] = { width: 1536, height: 1536, crop: false };
	out['2048x2048'] = { width: 2048, height: 2048, crop: false };
	for (const [name, s] of theme_image_subsizes(wp)) out[name] = s;
	return out;
}

// Most specific first: the first route whose pattern matches answers.
const ROUTES: Route[] = [route('/', { methods: READABLE, callback: get_index }), route('/batch/v1', { methods: CREATABLE, callback: serve_batch_request_v1 }),
	...autosaves, ...revisions, ...attachments, ...posts, ...users, ...terms, ...settings, ...comments, ...search, ...global_styles, ...templates, ...menus, ...menu_items, ...menu_locations, ...navigation_fallback, ...icons, ...block_renderer, ...sidebars, ...widgets, ...widget_types];
// The routes whose controllers allow batch requests (allow_batch v1).
const BATCH = new Set<Route>([...posts, ...users, ...terms, ...widgets, ...menus, ...menu_items]);

// @ports wp-includes/rest-api/class-wp-rest-server.php WP_REST_Server::serve_batch_request_v1 7.2 (no argument validation:
// each request goes to its handler, which answers for itself)
async function serve_batch_request_v1(wp: WP, batch: WP_REST_Request): Promise<WP_REST_Response> {
	const items = (Object.values((batch.params.requests ?? {}) as Record<string, Record<string, PhpValue>>));
	if (items.length > 25) return rest_error('rest_invalid_param', 'Invalid parameter(s): requests', 400, { params: { requests: 'requests must contain at most 25 items.' } });
	const requests = items.map(args => {
		const req = request(String(args.method ?? 'POST'), String(args.path ?? ''), (args.body && typeof args.body === 'object' ? args.body : {}) as Record<string, PhpValue>);
		return req;
	});
	const errors = requests.map(req => {
		const found = match(wp, req.route);
		if (!found) return rest_error('rest_no_route', 'No route was found matching the URL and request method.', 404);
		if (!BATCH.has(found.r)) return rest_error('rest_batch_not_allowed', 'The requested route does not support batch requests.', 400);
		return null;
	});
	// @ports wp-includes/rest-api/class-wp-rest-server.php WP_REST_Server::envelope_response 7.2
	const envelope = async (res: WP_REST_Response) => ({ body: await response_to_data(wp, res), status: res.status, headers: Object.keys(res.headers).length ? res.headers : [] });
	if (errors.some(Boolean) && batch.params.validation === 'require-all-validate') {
		return { status: 207, headers: {}, data: { failed: 'validation', responses: await Promise.all(errors.map(e => (e ? envelope(e) : null))) } };
	}
	const responses: unknown[] = [];
	for (const [i, req] of requests.entries()) responses.push(await envelope(errors[i] ?? await dispatch(wp, req)));
	return { status: 207, headers: {}, data: { responses } };
}

// @ports wp-includes/rest-api/class-wp-rest-request.php WP_REST_Request::from_url 7.2
function request(method: string, path: string, body: Record<string, PhpValue> = {}): WP_REST_Request {
	const u = new URL(path, 'http://x');
	const params = { ...parse_str(u.searchParams), ...body };
	const route = decodeURIComponent(u.pathname).replace(/(.)\/$/, '$1'); // untrailingslashit, as rest_api_loaded does
	return { method, route, params, query: u.search.slice(1), has: name => name in params };
}

// The routes registered on this request: a per-type route only while its post type or taxonomy is (create_initial_rest_routes).
const match = (wp: WP, route: string) => {
	for (const r of ROUTES) {
		const m = route.match(r.pattern);
		if (m && (!r.registered || r.registered(wp, m.groups ?? {}))) return { r, groups: m.groups ?? {} };
	}
	return null;
};

// @ports wp-includes/rest-api.php rest_send_allow_header 7.2
async function allow_header(wp: WP, r: Route, req: WP_REST_Request): Promise<string> {
	const allowed: string[] = [];
	for (const e of r.endpoints) {
		const ok = !e.permission || (await e.permission(wp, req)) === true;
		for (const m of e.methods) if (ok && !allowed.includes(m)) allowed.push(m);
	}
	return allowed.join(', ');
}

// @ports wp-includes/rest-api/class-wp-rest-server.php WP_REST_Server::dispatch 7.2
export async function dispatch(wp: WP, req: WP_REST_Request): Promise<WP_REST_Response> {
	const found = match(wp, req.route);
	if (found) {
		for (const [k, v] of Object.entries(found.groups)) req.params[k] = v;
		if (req.method === 'OPTIONS') {
			const res = registered_response(wp, 'OPTIONS', req.route, new URLSearchParams());
			if (res) { res.headers.Allow = await allow_header(wp, found.r, req); return res; }
		}
		const e = found.r.endpoints.find(x => x.methods.includes(req.method === 'HEAD' ? 'GET' : req.method));
		if (!e) return rest_error('rest_no_route', 'No route was found matching the URL and request method.', 404);
		const permission = e.permission ? await e.permission(wp, req) : true;
		const res = permission !== true ? permission : await e.callback(wp, req);
		// rest_send_allow_header: every response of a matched route, when some method is allowed.
		const allow = await allow_header(wp, found.r, req);
		if (allow) res.headers.Allow ??= allow;
		return res;
	}
	const res = registered_response(wp, req.method, req.route, new URL(`http://x${req.route}?${new URLSearchParams(Object.entries(req.params).filter(([, v]) => typeof v === 'string') as [string, string][])}`).searchParams);
	if (!res) return rest_error('rest_no_route', 'No route was found matching the URL and request method.', 404);
	// The site's own global styles post (the active theme's user-global-styles link).
	const json = JSON.stringify(res.data);
	if (json.includes('{{global_styles_id}}')) res.data = JSON.parse(json.replaceAll('{{global_styles_id}}', String(await get_user_global_styles_post_id(wp))));
	return res;
}

// @ports wp-includes/rest-api/class-wp-rest-server.php WP_REST_Server::get_target_hints_for_link 7.2
async function target_hints(wp: WP, href: string): Promise<{ allow: string[] } | null> {
	const prefix = rest_url(wp);
	if (!href.startsWith(prefix)) return null;
	const req = request('GET', '/' + href.slice(prefix.length));
	const found = match(wp, req.route);
	if (!found) return null;
	for (const [k, v] of Object.entries(found.groups)) req.params[k] = v;
	return { allow: (await allow_header(wp, found.r, req)).split(', ') };
}

// @ports wp-includes/rest-api/class-wp-rest-server.php WP_REST_Server::get_compact_response_links 7.2
// https://api.w.org/foo -> wp:foo, plus the "curies" entry; the self link gets its targetHints.
async function compact_links(wp: WP, links: Record<string, Link[]>): Promise<Record<string, Link[]>> {
	const out: Record<string, Link[]> = {};
	let curie = false;
	for (const [rel, list] of Object.entries(links)) {
		const name = rel.startsWith('https://api.w.org/') ? (curie = true, 'wp:' + rel.slice(18)) : rel;
		out[name] = [];
		for (const l of list) {
			// WP_REST_Server::get_response_links: the attributes, then the href (then the self link's targetHints).
			const { href, ...attributes } = l;
			const link: Link = { ...attributes, href };
			if (rel === 'self') { const h = await target_hints(wp, l.href); if (h) link.targetHints = h; }
			out[name].push(link);
		}
	}
	if (curie) out.curies = [{ name: 'wp', href: 'https://api.w.org/{rel}', templated: true }];
	return out;
}

// @ports wp-includes/rest-api/class-wp-rest-server.php WP_REST_Server::response_to_data 7.2 (no _embed)
// A response's data with its links; a collection holds the item responses (prepare_response_for_collection).
export async function response_to_data(wp: WP, res: WP_REST_Response): Promise<unknown> {
	const item = async (r: WP_REST_Response) => {
		const data = r.data as Record<string, unknown>;
		return r.links && data && typeof data === 'object' ? { ...data, _links: await compact_links(wp, r.links) } : data;
	};
	const is_response = (d: unknown): d is WP_REST_Response => !!d && typeof d === 'object' && 'status' in d && 'data' in d;
	if (Array.isArray(res.data)) return Promise.all(res.data.map(d => (is_response(d) ? item(d) : d)));
	// A collection keyed by name (menu-locations): each value an item response.
	const values = res.data && typeof res.data === 'object' && !res.links ? Object.values(res.data) : [];
	if (values.length && values.every(is_response)) {
		return Object.fromEntries(await Promise.all(Object.entries(res.data as Record<string, WP_REST_Response>).map(async ([k, r]) => [k, await item(r)])));
	}
	return item(res);
}

// @ports wp-includes/rest-api.php rest_do_request 7.2
export async function rest_do_request(wp: WP, method: string, path: string, body: Record<string, PhpValue> = {}, extra: Pick<WP_REST_Request, 'files' | 'body' | 'headers'> = {}) {
	const req = { ...request(method, path, body), ...extra };
	const res = await dispatch(wp, req);
	let data = await response_to_data(wp, res);
	if (req.params._embed !== undefined) {
		// @ports wp-includes/rest-api.php rest_parse_embed_param 7.2
		const e = req.params._embed;
		const embed = e === '' || e === 'true' || e === '1' || e === true ? true : wp_parse_list(e);
		const cache = new Map<string, unknown>();
		data = Array.isArray(data) ? await Promise.all(data.map(item => embed_links(wp, item, embed, cache))) : await embed_links(wp, data, embed, cache);
	}
	// @ports wp-includes/rest-api.php rest_filter_response_fields 7.2 (_fields; links only if asked for)
	const fields = wp_parse_list(req.params._fields);
	if (fields.length) data = rest_filter_response_fields(data, fields);
	return { res, data };
}

// @ports wp-includes/rest-api/class-wp-rest-server.php WP_REST_Server::embed_links 7.2
// Each embeddable link fetched (context=embed unless the link says otherwise) and put under _embedded.
async function embed_links(wp: WP, data: unknown, embed: true | string[], cache: Map<string, unknown>): Promise<unknown> {
	const d = data as Record<string, unknown> & { _links?: Record<string, Link[]> };
	if (!d || typeof d !== 'object' || !d._links) return data;
	const embedded: Record<string, unknown[]> = {};
	for (const [rel, links] of Object.entries(d._links)) {
		if (Array.isArray(embed) && !embed.includes(rel)) continue;
		const embeds: unknown[] = [];
		for (const item of links) {
			if (!item.embeddable) { embeds.push([]); continue; }
			if (!cache.has(item.href)) {
				const prefix = rest_url(wp);
				if (!item.href.startsWith(prefix)) { embeds.push([]); continue; }
				const u = new URL(item.href);
				const route = u.pathname.slice(new URL(prefix).pathname.length - 1).replace(/^\/+/, '/');
				const query = new URLSearchParams(u.search);
				if (!query.get('context')) query.set('context', 'embed');
				// A collection gets its largest page (the per_page maximum of its arguments).
				const found = match(wp, route);
				if (!query.get('per_page') && found && !found.r.pattern.source.includes('(?<id>')) query.set('per_page', '100');
				const req = request('GET', `${route}?${query}`, {});
				cache.set(item.href, await response_to_data(wp, await dispatch(wp, req)));
			}
			embeds.push(cache.get(item.href));
		}
		if (embeds.some(e => !(Array.isArray(e) && !e.length))) embedded[rel] = embeds;
	}
	return Object.keys(embedded).length ? { ...d, _embedded: embedded } : data;
}

// @ports wp-includes/rest-api.php rest_preload_api_request 7.2
export async function rest_preload_api_request(wp: WP, memo: Record<string, unknown>, path: string | [string, string]) {
	const [p, method] = typeof path === 'string' ? [path, 'GET'] : path;
	const { res, data } = await rest_do_request(wp, method, p);
	if (res.status >= 400) return memo;
	const entry = { body: data, headers: res.headers };
	if (method === 'OPTIONS') ((memo.OPTIONS ??= {}) as Record<string, unknown>)[p] = entry;
	else memo[p] = entry;
	return memo;
}

// @ports wp-includes/rest-api.php rest_api_loaded 7.2 (/wp-json/<route> and ?rest_route=<route>)
// @ports wp-includes/rest-api/class-wp-rest-server.php WP_REST_Server::serve_request 7.2
// @ports wp-includes/rest-api.php rest_cookie_check_errors 7.2
export async function serve_request(wp: WP, route: string): Promise<Response> {
	const headers = new Headers({
		'Content-Type': 'application/json; charset=UTF-8', 'X-Robots-Tag': 'noindex',
		'Link': `<${rest_url(wp)}>; rel="https://api.w.org/"`, 'X-Content-Type-Options': 'nosniff',
		'Access-Control-Expose-Headers': 'X-WP-Total, X-WP-TotalPages, Link',
		'Access-Control-Allow-Headers': 'Authorization, X-WP-Nonce, Content-Disposition, Content-MD5, Content-Type',
	});
	const u = wp.url;
	let method = wp.req.method;
	const override = u.searchParams.get('_method') ?? wp.req.headers.get('X-HTTP-Method-Override');
	if (override) method = override.toUpperCase();
	let body: Record<string, PhpValue> = {};
	let files: Record<string, File> | undefined, raw: ArrayBuffer | undefined;
	const type = wp.req.headers.get('Content-Type') ?? '';
	if (wp.req.method !== 'GET' && wp.req.method !== 'HEAD') {
		if (type.includes('application/json')) {
			const text = await wp.req.text();
			try { body = text ? JSON.parse(text) : {}; } catch { return send(rest_error('rest_invalid_json', 'Invalid JSON body passed.', 400), headers); }
		} else if (type.includes('form')) {
			const form = await wp.req.formData();
			body = parse_str([...form].filter(([, v]) => typeof v === 'string') as [string, string][]);
			for (const [k, v] of form) if (typeof v !== 'string') (files ??= {})[k] = v as File;
		} else raw = await wp.req.arrayBuffer();
	}
	const query = new URLSearchParams(u.search);
	query.delete('rest_route');
	const path = `${route || '/'}${query.size ? '?' + query : ''}`;

	// Cookie auth needs a wp_rest nonce; without one the request is anonymous.
	if (wp.user) {
		const nonce = u.searchParams.get('_wpnonce') ?? (typeof body._wpnonce === 'string' ? body._wpnonce : null) ?? wp.req.headers.get('X-WP-Nonce');
		if (nonce === null) wp.user = null;
		else if (!wp_verify_nonce(wp, nonce, 'wp_rest')) return send(rest_error('rest_cookie_invalid_nonce', 'Cookie check failed', 403), headers, true);
		else headers.set('X-WP-Nonce', wp_create_nonce(wp, 'wp_rest'));
	}
	const { res, data } = await rest_do_request(wp, method, path, body, { files, body: raw, headers: wp.req.headers });
	for (const [k, v] of Object.entries(res.headers)) headers.set(k, String(v));
	return send({ ...res, data }, headers, !!wp.user);
}

function send(res: WP_REST_Response, headers: Headers, nocache = false): Response {
	if (nocache) for (const [k, v] of Object.entries(nocache_headers)) headers.set(k, v);
	return new Response(JSON.stringify(res.data), { status: res.status, headers });
}
