// ← wp-includes/class-wp-oembed.php: WP_oEmbed, the sanctioned oEmbed providers, which one a URL belongs to, and the embed
// HTML a provider answers for a URL (get_html: fetched from its endpoint as JSON, turned into HTML, through the
// oembed_dataparse and oembed_result filters), and the discovery of a provider for any other URL (its page's oEmbed link tags).
// Ported without the XML format (asked only when a provider answers 501 to JSON, or found by discovery: throws).
import type { WP } from '../wp-settings';
import { esc_attr, esc_html } from '../html';
import { esc_url } from './formatting';
import { add_late_action, apply_filters } from './plugin';
import { add_query_arg } from './functions';
import { wp_remote_retrieve_body, wp_remote_retrieve_response_code, wp_safe_remote_get } from './http';
import { shortcode_parse_atts } from './shortcodes';
import { wp_embed_defaults } from './embed';

// The data object an oEmbed provider answers (json_decode()'s stdClass).
export type OEmbedData = Record<string, unknown>;

// WP_oEmbed::__construct's providers (all regular expressions; no oembed_providers filters, no early providers).
const providers = (host: string): [RegExp, string][] => [
	[/https?:\/\/((m|www)\.)?youtube\.com\/watch.*/i, 'https://www.youtube.com/oembed'],
	[/https?:\/\/((m|www)\.)?youtube\.com\/playlist.*/i, 'https://www.youtube.com/oembed'],
	[/https?:\/\/((m|www)\.)?youtube\.com\/shorts\/*/i, 'https://www.youtube.com/oembed'],
	[/https?:\/\/((m|www)\.)?youtube\.com\/live\/*/i, 'https://www.youtube.com/oembed'],
	[/https?:\/\/youtu\.be\/.*/i, 'https://www.youtube.com/oembed'],
	[/https?:\/\/(.+\.)?vimeo\.com\/.*/i, 'https://vimeo.com/api/oembed.{format}'],
	[/https?:\/\/(www\.)?dailymotion\.com\/.*/i, 'https://www.dailymotion.com/services/oembed'],
	[/https?:\/\/dai\.ly\/.*/i, 'https://www.dailymotion.com/services/oembed'],
	[/https?:\/\/(www\.)?flickr\.com\/.*/i, 'https://www.flickr.com/services/oembed/'],
	[/https?:\/\/flic\.kr\/.*/i, 'https://www.flickr.com/services/oembed/'],
	[/https?:\/\/(.+\.)?smugmug\.com\/.*/i, 'https://api.smugmug.com/services/oembed/'],
	[/https?:\/\/(www\.)?scribd\.com\/(doc|document)\/.*/i, 'https://www.scribd.com/services/oembed'],
	[/https?:\/\/wordpress\.tv\/.*/i, 'https://wordpress.tv/oembed/'],
	[/https?:\/\/(.+\.)?crowdsignal\.net\/.*/i, 'https://api.crowdsignal.com/oembed'],
	[/https?:\/\/(.+\.)?polldaddy\.com\/.*/i, 'https://api.crowdsignal.com/oembed'],
	[/https?:\/\/poll\.fm\/.*/i, 'https://api.crowdsignal.com/oembed'],
	[/https?:\/\/(.+\.)?survey\.fm\/.*/i, 'https://api.crowdsignal.com/oembed'],
	[/https?:\/\/(www\.)?twitter\.com\/\w{1,15}\/status(es)?\/.*/i, 'https://publish.twitter.com/oembed'],
	[/https?:\/\/(www\.)?twitter\.com\/\w{1,15}$/i, 'https://publish.twitter.com/oembed'],
	[/https?:\/\/(www\.)?twitter\.com\/\w{1,15}\/likes$/i, 'https://publish.twitter.com/oembed'],
	[/https?:\/\/(www\.)?twitter\.com\/\w{1,15}\/lists\/.*/i, 'https://publish.twitter.com/oembed'],
	[/https?:\/\/(www\.)?twitter\.com\/\w{1,15}\/timelines\/.*/i, 'https://publish.twitter.com/oembed'],
	[/https?:\/\/(www\.)?twitter\.com\/i\/moments\/.*/i, 'https://publish.twitter.com/oembed'],
	[/https?:\/\/(www\.)?soundcloud\.com\/.*/i, 'https://soundcloud.com/oembed'],
	[/https?:\/\/(open|play)\.spotify\.com\/.*/i, 'https://embed.spotify.com/oembed/'],
	[/https?:\/\/(www\.)?issuu\.com\/.+\/docs\/.+/i, 'https://issuu.com/oembed_wp'],
	[/https?:\/\/(www\.)?mixcloud\.com\/.*/i, 'https://app.mixcloud.com/oembed/'],
	[/https?:\/\/(www\.|embed\.)?ted\.com\/talks\/.*/i, 'https://www.ted.com/services/v1/oembed.{format}'],
	[/https?:\/\/(www\.)?(animoto|video214)\.com\/play\/.*/i, 'https://animoto.com/oembeds/create'],
	[/https?:\/\/(.+)\.tumblr\.com\/.*/i, 'https://www.tumblr.com/oembed/1.0'],
	[/https?:\/\/(www\.)?kickstarter\.com\/projects\/.*/i, 'https://www.kickstarter.com/services/oembed'],
	[/https?:\/\/kck\.st\/.*/i, 'https://www.kickstarter.com/services/oembed'],
	[/https?:\/\/cloudup\.com\/.*/i, 'https://cloudup.com/oembed'],
	[/https?:\/\/((legacy|www)\.)?reverbnation\.com\/.*/i, 'https://legacy.reverbnation.com/oembed'],
	[/https?:\/\/videopress\.com\/v\/.*/, `https://public-api.wordpress.com/oembed/?for=${host}`],
	[/https?:\/\/(www\.)?reddit\.com\/r\/[^\/]+\/comments\/.*/i, 'https://www.reddit.com/oembed'],
	[/https?:\/\/(www\.)?speakerdeck\.com\/.*/i, 'https://speakerdeck.com/oembed.{format}'],
	[/https?:\/\/([a-z0-9-]+\.)?amazon\.(com|com\.mx|com\.br|ca)\/.*/i, 'https://read.amazon.com/kp/api/oembed'],
	[/https?:\/\/([a-z0-9-]+\.)?amazon\.(co\.uk|de|fr|it|es|in|nl|ru)\/.*/i, 'https://read.amazon.co.uk/kp/api/oembed'],
	[/https?:\/\/([a-z0-9-]+\.)?amazon\.(co\.jp|com\.au)\/.*/i, 'https://read.amazon.com.au/kp/api/oembed'],
	[/https?:\/\/([a-z0-9-]+\.)?amazon\.cn\/.*/i, 'https://read.amazon.cn/kp/api/oembed'],
	[/https?:\/\/(www\.)?a\.co\/.*/i, 'https://read.amazon.com/kp/api/oembed'],
	[/https?:\/\/(www\.)?amzn\.to\/.*/i, 'https://read.amazon.com/kp/api/oembed'],
	[/https?:\/\/(www\.)?amzn\.eu\/.*/i, 'https://read.amazon.co.uk/kp/api/oembed'],
	[/https?:\/\/(www\.)?amzn\.in\/.*/i, 'https://read.amazon.in/kp/api/oembed'],
	[/https?:\/\/(www\.)?amzn\.asia\/.*/i, 'https://read.amazon.com.au/kp/api/oembed'],
	[/https?:\/\/(www\.)?z\.cn\/.*/i, 'https://read.amazon.cn/kp/api/oembed'],
	[/https?:\/\/(www\.)?tiktok\.com\/.*\/video\/.*/i, 'https://www.tiktok.com/oembed'],
	[/https?:\/\/(www\.)?tiktok\.com\/@.*/i, 'https://www.tiktok.com/oembed'],
	[/https?:\/\/([a-z]{2}|www)\.pinterest\.com(\.(au|mx))?\/.*/i, 'https://www.pinterest.com/oembed.json'],
	[/https?:\/\/(www\.)?wolframcloud\.com\/obj\/.+/i, 'https://www.wolframcloud.com/oembed'],
	[/https?:\/\/pca\.st\/.+/i, 'https://pca.st/oembed.json'],
	[/https?:\/\/((play|www)\.)?anghami\.com\/.*/i, 'https://api.anghami.com/rest/v1/oembed.view'],
	[/https?:\/\/bsky.app\/profile\/.*\/post\/.*/i, 'https://embed.bsky.app/oembed'],
	[/https?:\/\/(www\.)?canva\.com\/design\/.*\/view.*/i, 'https://canva.com/_oembed'],
];

// @ports wp-includes/class-wp-oembed.php WP_oEmbed::get_provider 7.2 (the sanctioned providers: its discovery, when `discover`
// is on, is get_data()'s, discover() being asynchronous)
// @ports wp-includes/class-wp-oembed.php WP_oEmbed::__construct 7.2 (the providers)
// The provider's endpoint for a URL, or false.
export function get_provider(wp: WP, url: string, _args: { discover: boolean } = { discover: true }): string | false {
	const host = encodeURIComponent(wp.options.get('home') ?? wp.siteurl).replace(/%20/g, '+'); // urlencode( home_url() )
	for (const [match_mask, endpoint] of providers(host)) {
		if (match_mask.test(url)) return endpoint.replace('{format}', 'json'); // JSON is easier to deal with than XML.
	}
	return false;
}

// htmlspecialchars_decode() (ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML401: PHP 8's default): &amp; &lt; &gt; &quot; (named: case
// sensitive, no &apos;) and the five characters' decimal or hexadecimal references, in one pass
const htmlspecialchars_decode = (s: string) => s.replace(/&(?:(amp|lt|gt|quot)|#0*(34|38|39|60|62)|#[xX]0*(22|26|27|3[cC]|3[eE]));/g,
	(_m, name?: string, dec?: string, hex?: string) => name ? ({ amp: '&', lt: '<', gt: '>', quot: '"' } as Record<string, string>)[name] : String.fromCharCode(dec ? Number(dec) : parseInt(hex!, 16)));

// @ports wp-includes/class-wp-oembed.php WP_oEmbed::discover 7.2
// Attempts to discover link tags at the given URL for an oEmbed provider: the provider's endpoint, or false.
export async function discover(wp: WP, url: string): Promise<string | false> {
	const providers: { json?: string; xml?: string } = {};
	// Filters oEmbed remote get arguments.
	const args = await apply_filters(wp, 'oembed_remote_get_args', { limit_response_size: 153600 }, url); // 150 KB
	// Fetch URL content.
	const request = await wp_safe_remote_get(wp, url, args);
	let html = wp_remote_retrieve_body(request);
	if (html) {
		// Filters the link types that contain oEmbed provider URLs.
		const linktypes: Record<string, 'json' | 'xml'> = await apply_filters(wp, 'oembed_linktypes', { 'application/json+oembed': 'json', 'text/xml+oembed': 'xml', 'application/xml+oembed': 'xml' });
		// Strip <body>.
		const html_head_end = html.toLowerCase().indexOf('</head>');
		if (html_head_end > 0) html = html.slice(0, html_head_end);
		// Do a quick check.
		const tagfound = Object.keys(linktypes).some(linktype => html.toLowerCase().indexOf(linktype.toLowerCase()) > 0);
		if (tagfound) {
			for (const link of html.matchAll(/<link([^<>]+?)\/?>/gi)) {
				const atts = shortcode_parse_atts(link[1]);
				const type = atts.get('type') ?? '', href = atts.get('href') ?? '';
				if (type && linktypes[type] && href) {
					providers[linktypes[type]] = htmlspecialchars_decode(href);
					// Stop here if it's JSON (that's all we need).
					if (linktypes[type] === 'json') break;
				}
			}
		}
	}
	// JSON is preferred to XML.
	if (providers.json) return providers.json;
	if (providers.xml) return providers.xml;
	return false;
}

// @ports wp-includes/class-wp-oembed.php WP_oEmbed::get_data 7.2
export async function get_data(wp: WP, url: string, args: Record<string, unknown> = {}): Promise<OEmbedData | false> {
	let provider = get_provider(wp, url, { discover: false });
	// (get_provider()'s discovery)
	if (!provider && (args.discover === undefined || !!args.discover)) provider = await discover(wp, url);
	if (!provider) return false;
	return fetch_oembed(wp, provider, url, args);
}

// @ports wp-includes/class-wp-oembed.php WP_oEmbed::get_html 7.2
// The embed HTML for a URL, or false.
export async function get_html(wp: WP, url: string, args: Record<string, unknown> = {}): Promise<string | false> {
	// Filters the oEmbed result before any HTTP requests are made.
	const pre = await apply_filters<string | false | null>(wp, 'pre_oembed_result', null, url, args);
	if (pre !== null) return pre;
	const data = await get_data(wp, url, args);
	if (data === false) return false;
	// Filters the HTML returned by the oEmbed provider.
	return apply_filters(wp, 'oembed_result', await data2html(wp, data, url), url, args);
}

// @ports wp-includes/class-wp-oembed.php WP_oEmbed::fetch 7.2 (`fetch_oembed`: the method's name is the global fetch here)
// Connects to an oEmbed provider and returns the result.
export async function fetch_oembed(wp: WP, provider: string, url: string, args: Record<string, unknown> = {}): Promise<OEmbedData | false> {
	const parsed = { ...(await wp_embed_defaults(wp, url)), ...args } as Record<string, unknown>;
	// (add_query_arg() is given the URL itself: ours encodes the values it adds, PHP's is given urlencode( $url ))
	provider = add_query_arg({ maxwidth: Math.trunc(Number(parsed.width) || 0) }, provider);
	provider = add_query_arg({ maxheight: Math.trunc(Number(parsed.height) || 0) }, provider);
	provider = add_query_arg({ url }, provider);
	provider = add_query_arg({ dnt: 1 }, provider);
	// Filters the oEmbed URL to be fetched.
	provider = await apply_filters(wp, 'oembed_fetch_url', provider, url, parsed);
	for (const format of ['json', 'xml'] as const) {
		const result = await _fetch_with_format(wp, provider, format);
		if (result === 'not-implemented') continue;
		return result || false;
	}
	return false;
}

// @ports wp-includes/class-wp-oembed.php WP_oEmbed::_fetch_with_format 7.2 ('not-implemented': the WP_Error of a 501 answer)
async function _fetch_with_format(wp: WP, provider_url_with_args: string, format: 'json' | 'xml'): Promise<OEmbedData | false | 'not-implemented'> {
	provider_url_with_args = add_query_arg({ format }, provider_url_with_args);
	const args = await apply_filters(wp, 'oembed_remote_get_args', {}, provider_url_with_args);
	const response = await wp_safe_remote_get(wp, provider_url_with_args, args);
	if (wp_remote_retrieve_response_code(response) === 501) return 'not-implemented';
	const body = wp_remote_retrieve_body(response);
	if (!body) return false;
	if (format === 'xml') throw new Error(`BINA's oEmbed answers in XML (WP_oEmbed::_parse_xml, ${provider_url_with_args}) are not ported yet.`);
	return _parse_json(body);
}

// @ports wp-includes/class-wp-oembed.php WP_oEmbed::_parse_json 7.2
function _parse_json(response_body: string): OEmbedData | false {
	let data: unknown;
	try { data = JSON.parse(response_body.trim()); } catch { return false; }
	// (a JSON object: json_decode() makes it a stdClass; an empty one is still an object)
	return data && typeof data === 'object' && !Array.isArray(data) ? (data as OEmbedData) : false;
}

// PHP's empty() on an object's property.
const empty = (v: unknown) => v === undefined || v === null || v === false || v === '' || v === 0 || v === '0' || (Array.isArray(v) && !v.length);
// is_numeric()
const is_numeric = (v: unknown) => typeof v === 'number' || (typeof v === 'string' && /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/.test(v));

// @ports wp-includes/class-wp-oembed.php WP_oEmbed::data2html 7.2
// Converts a data object from WP_oEmbed::fetch() and returns the HTML.
export async function data2html(wp: WP, data: OEmbedData | false, url: string): Promise<string | false> {
	if (!data || typeof data !== 'object' || empty(data.type)) return false;
	let html: string | false = false;
	switch (data.type) {
		case 'photo': {
			if (empty(data.url) || empty(data.width) || empty(data.height)) break;
			if (typeof data.url !== 'string' || !is_numeric(data.width) || !is_numeric(data.height)) break;
			const title = !empty(data.title) && typeof data.title === 'string' ? data.title : '';
			html = `<a href="${esc_url(url)}"><img src="${esc_url(data.url)}" alt="${esc_attr(title)}" width="${esc_attr(String(data.width))}" height="${esc_attr(String(data.height))}" /></a>`;
			break;
		}
		case 'video':
		case 'rich':
			if (!empty(data.html) && typeof data.html === 'string') html = data.html;
			break;
		case 'link':
			if (!empty(data.title) && typeof data.title === 'string') html = `<a href="${esc_url(url)}">${esc_html(data.title)}</a>`;
			break;
		default:
			html = false;
	}
	// Filters the returned oEmbed HTML.
	return apply_filters(wp, 'oembed_dataparse', html, data, url);
}

// @ports wp-includes/class-wp-oembed.php WP_oEmbed::_strip_newlines 7.2
// Strips any new lines from the HTML (but not inside a <pre>).
function _strip_newlines(html: string | false): string | false {
	if (!String(html).includes('\n')) return html;
	let out = String(html);
	const found = new Map<string, string>();
	const token = '__PRE__';
	const search = ['\t', '\n', '\r', ' '];
	const replace = ['__TAB__', '__NL__', '__CR__', '__SPACE__'];
	const str_replace = (from: string[], to: string[], s: string) => from.reduce((acc, f, i) => acc.replaceAll(f, to[i]), s);
	const tokenized = str_replace(search, replace, out);
	[...tokenized.matchAll(/(<pre[^>]*>.+?<\/pre>)/gi)].forEach((match, i) => {
		const tag_html = str_replace(replace, search, match[0]);
		const tag_token = token + i;
		found.set(tag_token, tag_html);
		out = out.replaceAll(tag_html, tag_token);
	});
	const replaced = str_replace(replace, search, out);
	const stripped = replaced.replaceAll('\r\n', '').replaceAll('\n', '');
	return str_replace([...found.keys()], [...found.values()], stripped);
}
// WP_oEmbed::__construct: Fix any embeds that contain new lines in the middle of the HTML which breaks wpautop(). (The object
// is made the first time something asks for it, a module while the page renders: after the theme's callbacks.)
add_late_action('oembed_dataparse', 'WP_oEmbed::_strip_newlines', (_wp: WP, html: string | false) => _strip_newlines(html), 10);
