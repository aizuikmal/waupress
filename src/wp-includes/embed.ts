// ← wp-includes/embed.php: oEmbed for the content of other sites (wp_oembed_get), the embed handlers WP_Embed tries first (a
// YouTube embed URL, an audio or a video file) and the filters WordPress runs on what a provider answers (default-filters.php:
// the iframe's title, the sanitizing of an untrusted provider's HTML, and its own posts answered without a request). Ported
// for the sanctioned providers and discovery; embedding this site's own posts, and an untrusted provider's HTML, throw.
import type { WP } from '../wp-settings';
import { home_url } from '../wp-settings';
import { esc_attr } from '../html';
import { add_filter, apply_filters } from './plugin';
import { content_width, wp_get_audio_extension_list, wp_get_video_extension_list } from './media';
import { esc_url } from './formatting';
import { wp_enqueue_script } from './class-wp-scripts';
import { autoembed } from './class-wp-embed';
import type { PhpValue } from '../php';
import { wp_allowed_protocols, wp_kses_hair, type KsesHairAttr } from './kses';
import { get_html, get_provider, type OEmbedData } from './class-wp-oembed';

// @ports wp-includes/embed.php wp_embed_defaults 7.2
// The default embed dimensions: the theme's content width (500 without one), and 1.5 times that up to 1000 high.
export async function wp_embed_defaults(wp: WP, url = ''): Promise<{ width: number; height: number }> {
	let width = content_width(wp) ? Math.trunc(content_width(wp)) : 0;
	if (!width) width = 500;
	const height = Math.min(Math.ceil(width * 1.5), 1000);
	// Filters the default array of embed dimensions.
	return apply_filters(wp, 'embed_defaults', { width, height }, url);
}

// @ports wp-includes/embed.php wp_oembed_get 7.2
// @ports wp-includes/embed.php _wp_oembed_get_object 7.2 (WP_oEmbed's methods are this module's functions)
// Attempts to fetch the embed HTML for a provided URL using oEmbed: the HTML, or false.
export const wp_oembed_get = (wp: WP, url: string, args: Record<string, unknown> = {}) => get_html(wp, url, args);

// ---- Embed handlers ----

type EmbedHandler = { regex: RegExp; callback: (wp: WP, matches: RegExpExecArray, attr: Record<string, PhpValue>, url: string, rawattr: Record<string, PhpValue>) => Promise<string | false> };
// WP_Embed::$handlers[ $priority ][ $id ]
export const embed_handlers = new Map<number, Map<string, EmbedHandler>>();

// @ports wp-includes/embed.php wp_embed_register_handler 7.2
// @ports wp-includes/class-wp-embed.php WP_Embed::register_handler 7.2
// Registers an embed handler: a regex and a callback that turns a URL it matches into embed HTML (false: not this one).
export function wp_embed_register_handler(id: string, regex: RegExp, callback: EmbedHandler['callback'], priority = 10) {
	if (!embed_handlers.has(priority)) embed_handlers.set(priority, new Map());
	embed_handlers.get(priority)!.set(id, { regex, callback });
}

// @ports wp-includes/embed.php wp_embed_handler_youtube 7.2
// YouTube iframe embed handler callback: an embed URL is turned into a watch URL and embedded with oEmbed.
async function wp_embed_handler_youtube(wp: WP, matches: RegExpExecArray, attr: Record<string, PhpValue>, url: string, rawattr: Record<string, PhpValue>): Promise<string> {
	const embed = await autoembed(wp, `https://youtube.com/watch?v=${encodeURIComponent(matches[2]).replace(/%20/g, '+')}`); // urlencode()
	// Filters the YoutTube embed output.
	return apply_filters(wp, 'wp_embed_handler_youtube', embed, attr, url, rawattr);
}

// @ports wp-includes/embed.php wp_embed_handler_audio 7.2
// Audio embed handler callback: an [audio] shortcode for the file.
async function wp_embed_handler_audio(wp: WP, _matches: RegExpExecArray, attr: Record<string, PhpValue>, url: string, rawattr: Record<string, PhpValue>): Promise<string> {
	const audio = `[audio src="${esc_url(url)}" /]`;
	// Filters the audio embed output.
	return apply_filters(wp, 'wp_embed_handler_audio', audio, attr, url, rawattr);
}

// @ports wp-includes/embed.php wp_embed_handler_video 7.2
// Video embed handler callback: a [video] shortcode for the file (with the embed's own width and height, when it has both).
async function wp_embed_handler_video(wp: WP, _matches: RegExpExecArray, attr: Record<string, PhpValue>, url: string, rawattr: Record<string, PhpValue>): Promise<string> {
	let dimensions = '';
	if (!empty(rawattr.width) && !empty(rawattr.height)) {
		dimensions += `width="${Math.trunc(Number(rawattr.width)) || 0}" `;
		dimensions += `height="${Math.trunc(Number(rawattr.height)) || 0}" `;
	}
	const video = `[video ${dimensions} src="${esc_url(url)}" /]`;
	// Filters the video embed output.
	return apply_filters(wp, 'wp_embed_handler_video', video, attr, url, rawattr);
}

// @ports wp-includes/embed.php wp_maybe_load_embeds 7.2 (plugins_loaded 0; no load_default_embeds, wp_audio_embed_handler or
// wp_video_embed_handler filters, and the extensions WordPress lists: the wp_audio_extensions and wp_video_extensions filters
// are per request, these handlers are registered once)
wp_embed_register_handler('youtube_embed_url', /https?:\/\/(www\.)?youtube\.com\/(?:v|embed)\/([^/]+)/i, wp_embed_handler_youtube);
wp_embed_register_handler('audio', new RegExp(`^https?://.+?\\.(${wp_get_audio_extension_list.join('|')})$`, 'i'), wp_embed_handler_audio, 9999);
wp_embed_register_handler('video', new RegExp(`^https?://.+?\\.(${wp_get_video_extension_list.join('|')})$`, 'i'), wp_embed_handler_video, 9999);

// @ports wp-includes/embed.php wp_maybe_enqueue_oembed_host_js 7.2 (wp_oembed_add_host_js is always on wp_head)
// Enqueue the wp-embed script if the provided oEmbed HTML contains a post embed.
function wp_maybe_enqueue_oembed_host_js(wp: WP, html: string): string {
	if (/<blockquote\s[^>]*?wp-embedded-content/.test(html)) wp_enqueue_script(wp, 'wp-embed');
	return html;
}
add_filter('embed_oembed_html', 'wp_maybe_enqueue_oembed_host_js', wp_maybe_enqueue_oembed_host_js);

// PHP's empty()
const empty = (v: unknown) => v === undefined || v === null || v === false || v === '' || v === 0 || v === '0' || (Array.isArray(v) && !v.length);

// @ports wp-includes/embed.php wp_filter_oembed_iframe_title_attribute 7.2
// Gives the oEmbed iframe a title attribute (the provider's title, or the one its iframe has), first among its attributes.
async function wp_filter_oembed_iframe_title_attribute(wp: WP, result: string | false, data: OEmbedData, url: string): Promise<string | false> {
	if (result === false || !['rich', 'video'].includes(data.type as string)) return result;
	{
		let title = !empty(data.title) ? String(data.title) : '';
		let attrs: Record<string, KsesHairAttr> | undefined;
		const matches = /<iframe([^>]*)>/i.exec(result);
		if (matches) {
			attrs = wp_kses_hair(matches[1], wp_allowed_protocols());
			for (const [attr, item] of Object.entries(attrs)) {
				const lower_attr = attr.toLowerCase();
				if (lower_attr === attr) continue;
				if (!(lower_attr in attrs)) { attrs[lower_attr] = item; delete attrs[attr]; }
			}
		}
		if (attrs?.title && !empty(attrs.title.value)) title = attrs.title.value;
		// Filters the title attribute of the given oEmbed HTML iframe.
		title = await apply_filters(wp, 'oembed_iframe_title_attribute', title, result, data, url);
		if (title === '') return result;
		if (attrs && 'title' in attrs) {
			delete attrs.title;
			const attr_string = Object.values(attrs).map(a => a.whole).join(' ');
			result = result.replaceAll(matches![0], `<iframe ${attr_string.trim()}>`);
		}
		return result.replace(/<iframe /gi, `<iframe title="${esc_attr(title)}" `);
	}
}

// @ports wp-includes/embed.php wp_filter_oembed_result 7.2 (a trusted provider's HTML, unchanged; an untrusted one's, which only
// discovery or a pre_oembed_result filter gives, throws)
// Filters the given oEmbed HTML: an untrusted provider's is filtered heavily for security.
function wp_filter_oembed_result(wp: WP, result: string | false, data: OEmbedData, url: string): string | false {
	if (result === false || !['rich', 'video'].includes(data.type as string)) return result;
	// Don't modify the HTML for trusted providers.
	if (get_provider(wp, url, { discover: false }) !== false) return result;
	throw new Error(`BINA's oEmbed HTML from an untrusted provider (wp_filter_oembed_result, ${url}) is not ported yet.`);
}

// @ports wp-includes/embed.php wp_filter_pre_oembed_result 7.2 (another site's URL, or a file of this one's; this site's own
// posts throw)
// @ports wp-includes/embed.php get_oembed_response_data_for_url 7.2 (single site; url_to_postid's host check, and its answer for
// a file under wp-content/, which no rewrite rule or query variable makes a post of: 0)
// Answers a URL of this site's own posts without a request (null: not this site's, ask the provider).
function wp_filter_pre_oembed_result(_wp: WP, result: string | null, url: string): string | null {
	// url_to_postid(): Bail early if the URL does not belong to this site (only a leading 'www.' is optional).
	const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
	const url_host = host(url);
	if (url_host && url_host !== host(home_url(_wp))) return result;
	let parsed: URL | null = null;
	try { parsed = new URL(url); } catch { /* not a URL: url_to_postid() goes on */ }
	if (parsed && !parsed.search && parsed.pathname.startsWith(new URL(home_url(_wp, '/wp-content/')).pathname)) return result; // ! $post_id
	throw new Error(`BINA's oEmbed of this site's own posts (get_oembed_response_data_for_url, ${url}) is not ported yet.`);
}

// default-filters.php
add_filter('oembed_dataparse', 'wp_filter_oembed_iframe_title_attribute', wp_filter_oembed_iframe_title_attribute, 5);
add_filter('oembed_dataparse', 'wp_filter_oembed_result', wp_filter_oembed_result, 10);
add_filter('pre_oembed_result', 'wp_filter_pre_oembed_result', wp_filter_pre_oembed_result, 10);
