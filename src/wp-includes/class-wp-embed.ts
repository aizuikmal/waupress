// ← wp-includes/class-wp-embed.php: WP_Embed, the [embed] shortcode and auto-embeds. Ported: the cache WP_Embed::shortcode
// keeps of an oEmbed result in the meta of the post being shown, for what renders oEmbed HTML while a page is served, and the
// shortcode and auto-embeds of a URL (for what calls $wp_embed->autoembed()).
//
// The cache: per URL and embed arguments ($attr: wp_embed_defaults() with the shortcode's attributes over them), the HTML
// under `_oembed_<md5( $url . serialize( $attr ) )>` and the time it was fetched under `_oembed_time_<same>`; a failed
// fetch is kept as '{{unknown}}'. On a page view WP_Embed::$usecache is true, so a cached answer is served whatever its age
// (the oembed_ttl only matters when a post is saved, WP_Embed::cache_oembed, which is not ported). These are the rows
// WordPress itself writes for the same URL, so a site's existing rows are used as they are and ours read back in WordPress.
import { createHash } from 'node:crypto';
import type { WP } from '../wp-settings';
import { serialize, type PhpValue } from '../php';
import { get_post_meta, update_post_meta } from './post';
import { wp_embed_defaults } from './embed';
import { esc_html } from '../html';
import { esc_url } from './formatting';
import { add_action } from './plugin';

// @ports wp-includes/class-wp-embed.php WP_Embed::maybe_run_ajax_cache 7.2 (added by WP_Embed's constructor, on the classic
// screen's edit_form_advanced and edit_page_form)
// If a post/page was saved, then output JavaScript to make an Ajax request that will call WP_Embed::cache_oembed().
for (const hook of ['edit_form_advanced', 'edit_page_form']) {
	add_action(hook, 'WP_Embed::maybe_run_ajax_cache', (wp: WP, post: { ID: number } | null) => {
		if (!post || !wp.url.searchParams.get('message')) return ''; // empty( $_GET['message'] )
		return `<script>
	jQuery( function($) {
		$.get("/wp-admin/admin-ajax.php?action=oembed-cache&post=${post.ID}");
	} );
</script>
		`;
	});
}

// The cached result for a URL (with its embed arguments), or what `get_html` gives, which is then cached. `post_id` is the
// post being shown (0 for none: WP_Embed then keeps it in an oembed_cache post, not ported, so it is asked each time, as
// PHP's wp_oembed_get() does).
export async function wp_embed_cached_html(wp: WP, post_id: number, url: string, rawattr: Record<string, PhpValue>, get_html: () => Promise<string | false>): Promise<string | false> {
	if (!post_id) return get_html();
	const attr = { ...(await wp_embed_defaults(wp, url)), ...rawattr }; // wp_parse_args( $attr, wp_embed_defaults( $url ) )
	url = url.replaceAll('&amp;', '&'); // (as the shortcode's URL)
	// Check for a cached result (stored in the post meta).
	const key_suffix = createHash('md5').update(url + serialize(attr)).digest('hex');
	const cachekey = `_oembed_${key_suffix}`;
	const cachekey_time = `_oembed_time_${key_suffix}`;
	const cache = await get_post_meta(wp, post_id, cachekey);
	// ($this->usecache) Failures are cached. Serve one if we're using the cache.
	if (cache === '{{unknown}}') return false;
	if (cache) return String(cache);
	// Use oEmbed to get the HTML.
	const html = await get_html();
	if (html) {
		await update_post_meta(wp, post_id, cachekey, html);
		await update_post_meta(wp, post_id, cachekey_time, Math.floor(Date.now() / 1000));
	} else if (!cache) {
		await update_post_meta(wp, post_id, cachekey, '{{unknown}}');
	}
	return html;
}

// The handlers wp_embed_register_handler() registers (embed.php wp_maybe_load_embeds, default priority 10 and 9999 for the
// media files): each one's regex. What they return (a YouTube embed URL's oEmbed, an [audio] or [video] shortcode) is not
// ported yet: a match throws.
const EMBED_HANDLERS: [string, RegExp][] = [
	['youtube_embed_url', /https?:\/\/(www\.)?youtube\.com\/(?:v|embed)\/([^/]+)/i],
	['audio', /^https?:\/\/.+?\.(mp3|ogg|flac|m4a|wav)$/i],
	['video', /^https?:\/\/.+?\.(mp4|m4v|webm|ogv|flv)$/i],
];

// @ports wp-includes/class-wp-embed.php WP_Embed::get_embed_handler_html 7.2 (no wp_audio_extensions / wp_video_extensions filters)
async function get_embed_handler_html(_wp: WP, _attr: Record<string, PhpValue>, url: string): Promise<string | false> {
	for (const [id, regex] of EMBED_HANDLERS) {
		if (regex.test(url)) throw new Error(`BINA's embed handler "${id}" (WP_Embed::get_embed_handler_html, ${url}) is not ported yet.`);
	}
	return false;
}

// @ports wp-includes/class-wp-embed.php WP_Embed::shortcode 7.2 (a URL, no attributes; the shown post's meta cache, as
// wp_embed_cached_html keeps it: no oembed_cache post for no post, no embed_oembed_html filters)
// @ports wp-includes/class-wp-embed.php WP_Embed::maybe_make_link 7.2 (return_false_on_fail off, no embed_maybe_make_link filters)
// The [embed] shortcode's HTML for a URL: a handler's, the oEmbed HTML, or the URL (`linkifunknown`: as a link).
export async function wp_embed_shortcode(wp: WP, post_id: number, url: string, linkifunknown = true): Promise<string> {
	if (!url) return '';
	// KSES converts & into &amp; and we need to undo this.
	url = url.replaceAll('&amp;', '&');
	// Look for known internal handlers.
	const embed_handler_html = await get_embed_handler_html(wp, {}, url);
	if (embed_handler_html !== false) return embed_handler_html;
	// Use oEmbed to get the HTML (discover: the embed_oembed_discover filter's default, true).
	const { wp_oembed_get } = await import('./embed');
	const html = await wp_embed_cached_html(wp, post_id, url, {}, async () => wp_oembed_get(wp, url, { ...(await wp_embed_defaults(wp, url)), discover: true }));
	// If there was a result, return it.
	if (html) return html;
	// Still unknown.
	return linkifunknown ? `<a href="${esc_url(url)}">${esc_html(url)}</a>` : url;
}

// @ports wp-includes/class-wp-embed.php WP_Embed::autoembed 7.2 (content without HTML tags: wp_replace_in_html_tags is not ported)
// @ports wp-includes/class-wp-embed.php WP_Embed::autoembed_callback 7.2
// Passes any unlinked URLs that are on their own line to WP_Embed::shortcode() for potential embedding.
export async function autoembed(wp: WP, post_id: number, content: string): Promise<string> {
	// Replace line breaks from all HTML elements with placeholders.
	if (content.includes('<')) throw new Error("BINA's auto-embeds of HTML (wp_replace_in_html_tags) are not ported yet.");
	const replace = async (text: string, regex: RegExp) => {
		let out = '', last = 0;
		for (const m of text.matchAll(regex)) {
			out += text.slice(last, m.index) + m[1] + await wp_embed_shortcode(wp, post_id, m[2], false) + m[3];
			last = m.index! + m[0].length;
		}
		return out + text.slice(last);
	};
	if (/(^|\s|>)https?:\/\//i.test(content)) {
		// Find URLs on their own line.
		content = await replace(content, /^(\s*)(https?:\/\/[^\s<>"]+)(\s*)$/gim);
		// Find URLs in their own paragraph.
		content = await replace(content, /(<p(?: [^>]*)?>\s*)(https?:\/\/[^\s<>"]+)(\s*<\/p>)/gi);
	}
	// Put the line breaks back.
	return content.replaceAll('<!-- wp-line-break -->', '\n');
}
