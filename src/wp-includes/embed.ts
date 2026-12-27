// ← wp-includes/embed.php: oEmbed for the content of other sites (wp_oembed_get) and the filters WordPress runs on what a
// provider answers (default-filters.php: the iframe's title, the sanitizing of an untrusted provider's HTML, and its own
// posts answered without a request). Ported for the sanctioned providers; embedding this site's own posts, and an
// untrusted provider's HTML (which is never fetched without discovery), throw.
import type { WP } from '../wp-settings';
import { home_url } from '../wp-settings';
import { esc_attr } from '../html';
import { add_filter, apply_filters } from './plugin';
import { content_width } from './media';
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

// @ports wp-includes/embed.php wp_filter_pre_oembed_result 7.2 (another site's URL; this site's own posts throw)
// @ports wp-includes/embed.php get_oembed_response_data_for_url 7.2 (single site; url_to_postid's host check)
// Answers a URL of this site's own posts without a request (null: not this site's, ask the provider).
function wp_filter_pre_oembed_result(_wp: WP, result: string | null, url: string): string | null {
	// url_to_postid(): Bail early if the URL does not belong to this site (only a leading 'www.' is optional).
	const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
	const url_host = host(url);
	if (url_host && url_host !== host(home_url(_wp))) return result;
	throw new Error(`BINA's oEmbed of this site's own posts (get_oembed_response_data_for_url, ${url}) is not ported yet.`);
}

// default-filters.php
add_filter('oembed_dataparse', 'wp_filter_oembed_iframe_title_attribute', wp_filter_oembed_iframe_title_attribute, 5);
add_filter('oembed_dataparse', 'wp_filter_oembed_result', wp_filter_oembed_result, 10);
add_filter('pre_oembed_result', 'wp_filter_pre_oembed_result', wp_filter_pre_oembed_result, 10);
