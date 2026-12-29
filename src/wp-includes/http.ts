// ← wp-includes/http.php and class-wp-http.php: HTTP requests the server makes (WP_Http through the Requests library).
// Ported: GET requests with fetch, for what asks a remote service while a page renders (an oEmbed provider). The
// response keeps what the callers read (the status and the body); no cookies or streaming to a file (a size limit cuts the body's
// characters).
import type { WP } from '../wp-settings';
import { home_url } from '../wp-settings';
import { WP_VERSION } from '../wp-admin/admin-header';
import { apply_filters } from './plugin';
import { wp_kses_bad_protocol } from './kses';

export type WP_Error = { error: string; message: string };
// `bytes`: the body as it came (binary, an image's).
export type HttpResponse = { headers: Record<string, string>; body: string; bytes: Uint8Array; response: { code: number; message: string } };
type HttpArgs = { timeout?: number; redirection?: number; 'user-agent'?: string; headers?: Record<string, string>; reject_unsafe_urls?: boolean; limit_response_size?: number };

// @ports wp-includes/http.php wp_http_validate_url 7.2 (a host name is not resolved: there is no gethostbyname() in a Worker,
// so only a literal IPv4 host is checked against the local ranges)
export async function wp_http_validate_url(wp: WP, url: string): Promise<string | false> {
	if (typeof url !== 'string' || url === '' || /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(url)) return false;
	const original_url = url;
	url = wp_kses_bad_protocol(url, ['http', 'https']);
	if (!url || url.toLowerCase() !== original_url.toLowerCase()) return false;
	let parsed_url: URL;
	try { parsed_url = new URL(url); } catch { return false; }
	if (parsed_url.hostname === '') return false;
	if (parsed_url.username !== '' || parsed_url.password !== '') return false;
	if (/[:#?[\]]/.test(parsed_url.hostname)) return false;
	let parsed_home: URL | null = null;
	try { parsed_home = new URL(wp.options.get('home') ?? wp.siteurl); } catch { /* parse_url( get_option( 'home' ) ) is false */ }
	const same_host = !!parsed_home && parsed_home.hostname.toLowerCase() === parsed_url.hostname.toLowerCase();
	const host = parsed_url.hostname.replace(/^\.+|\.+$/g, '');
	if (!same_host && /^(([1-9]?\d|1\d\d|25[0-5]|2[0-4]\d)\.){3}([1-9]?\d|1\d\d|25[0-5]|2[0-4]\d)$/.test(host)) {
		const parts = host.split('.').map(p => parseInt(p, 10));
		if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0                // 127.0.0.0/8 (loopback), 10.0.0.0/8 (private), 0.0.0.0/8 (this network).
			|| (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)            // 172.16.0.0/12 (private).
			|| (parts[0] === 192 && parts[1] === 168)                            // 192.168.0.0/16 (private).
			|| (parts[0] === 192 && parts[1] === 0 && parts[2] === 0)            // 192.0.0.0/24 (IETF protocol assignments).
			|| (parts[0] === 192 && parts[1] === 0 && parts[2] === 2)            // 192.0.2.0/24 (TEST-NET-1).
			|| (parts[0] === 192 && parts[1] === 88 && parts[2] === 99)          // 192.88.99.0/24 (6to4 relay anycast).
			|| (parts[0] === 198 && parts[1] === 51 && parts[2] === 100)         // 198.51.100.0/24 (TEST-NET-2).
			|| (parts[0] === 203 && parts[1] === 0 && parts[2] === 113)          // 203.0.113.0/24 (TEST-NET-3).
			|| (parts[0] === 169 && parts[1] === 254)                            // 169.254.0.0/16 (link-local and cloud metadata).
			|| (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127)           // 100.64.0.0/10 (CGNAT).
			|| (parts[0] === 198 && parts[1] >= 18 && parts[1] <= 19)            // 198.18.0.0/15 (benchmarking).
			|| (parts[0] >= 224 && parts[0] <= 239)                              // 224.0.0.0/4 (multicast).
			|| parts[0] >= 240                                                   // 240.0.0.0/4 (reserved, includes 255.255.255.255 broadcast).
		) {
			// If host appears local, reject unless specifically allowed.
			if (!(await apply_filters(wp, 'http_request_host_is_external', false, host, url))) return false;
		}
	}
	if (parsed_url.port === '') return url;
	const port = parseInt(parsed_url.port, 10);
	const allowed_ports = await apply_filters(wp, 'http_allowed_safe_ports', [80, 443, 8080], host, url);
	if (Array.isArray(allowed_ports) && allowed_ports.includes(port)) return url;
	if (parsed_home && same_host && parsed_home.port !== '' && parseInt(parsed_home.port, 10) === port) return url;
	return false;
}

// @ports wp-includes/class-wp-http.php WP_Http::request 7.2 (GET with fetch: its defaults and filters for the timeout, the
// redirects and the user agent, reject_unsafe_urls; fetch follows the redirects itself)
async function request(wp: WP, url: string, args: HttpArgs): Promise<HttpResponse | WP_Error> {
	const defaults = {
		timeout: await apply_filters(wp, 'http_request_timeout', 5, url),
		redirection: await apply_filters(wp, 'http_request_redirection_count', 5, url),
		'user-agent': await apply_filters(wp, 'http_headers_useragent', `WordPress/${WP_VERSION}; ${home_url(wp).replace(/\/$/, '')}`, url),
		reject_unsafe_urls: await apply_filters(wp, 'http_request_reject_unsafe_urls', false, url),
	};
	const parsed_args = { ...defaults, ...args };
	if (parsed_args.reject_unsafe_urls && !(await wp_http_validate_url(wp, url))) return { error: 'http_request_not_executed', message: 'A valid URL was not provided.' };
	try {
		const res = await fetch(url, {
			headers: { 'User-Agent': parsed_args['user-agent'], ...parsed_args.headers },
			redirect: parsed_args.redirection > 0 ? 'follow' : 'manual',
			signal: AbortSignal.timeout(parsed_args.timeout * 1000),
		});
		let bytes = new Uint8Array(await res.arrayBuffer());
		// limit_response_size: the body cut at that many bytes (WP_Http_Curl's stream_body stops reading there).
		if (parsed_args.limit_response_size) bytes = bytes.slice(0, parsed_args.limit_response_size);
		return { headers: Object.fromEntries(res.headers), body: new TextDecoder().decode(bytes), bytes, response: { code: res.status, message: res.statusText } };
	} catch (e) {
		return { error: 'http_request_failed', message: e instanceof Error ? e.message : String(e) };
	}
}

// @ports wp-includes/http.php wp_safe_remote_get 7.2
export const wp_safe_remote_get = (wp: WP, url: string, args: HttpArgs = {}) => request(wp, url, { ...args, reject_unsafe_urls: true });
// @ports wp-includes/http.php wp_remote_get 7.2
export const wp_remote_get = (wp: WP, url: string, args: HttpArgs = {}) => request(wp, url, args);

export const is_error = (response: HttpResponse | WP_Error): response is WP_Error => 'error' in response; // is_wp_error( $response )
// @ports wp-includes/http.php wp_remote_retrieve_response_code 7.2
export const wp_remote_retrieve_response_code = (response: HttpResponse | WP_Error): number | '' => (is_error(response) ? '' : response.response.code);
// @ports wp-includes/http.php wp_remote_retrieve_body 7.2
export const wp_remote_retrieve_body = (response: HttpResponse | WP_Error): string => (is_error(response) ? '' : response.body);