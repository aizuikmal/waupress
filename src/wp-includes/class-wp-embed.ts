// ← wp-includes/class-wp-embed.php: WP_Embed, the [embed] shortcode and auto-embeds (a URL on a line or in a paragraph of its
// own, on the_content and widget_block_content at 8: run_shortcode, then autoembed), the embed handlers (embed.php registers
// WordPress's: a YouTube embed URL, an audio or a video file) and the cache of oEmbed results in the meta of the post being
// shown. Not ported: cache_oembed (the edit screen's Ajax call from maybe_run_ajax_cache, wp_ajax_oembed_cache, throws on a
// post with embeds) and delete_oembed_caches (when a post is saved, WP_Embed::$usecache false).
//
// The cache: per URL and embed arguments ($attr: wp_embed_defaults() with the shortcode's attributes over them), the HTML
// under `_oembed_<md5( $url . serialize( $attr ) )>` and the time it was fetched under `_oembed_time_<same>`; a failed
// fetch is kept as '{{unknown}}'. Without a post, in an oembed_cache post named after the key. On a page view
// WP_Embed::$usecache is true, so a cached answer is served whatever its age. These are the rows WordPress itself writes for
// the same URL, so a site's existing rows are used as they are and ours read back in WordPress.
import { createHash } from 'node:crypto';
import type { WP } from '../wp-settings';
import { serialize, type PhpValue } from '../php';
import { esc_html } from '../html';
import { esc_url, wp_replace_in_html_tags } from './formatting';
import { add_action, add_filter, apply_filters } from './plugin';
import { get_post, get_post_meta, update_post_meta, wp_insert_post, wp_update_post } from './post';
import { add_shortcode, do_shortcode, with_shortcode_tags, type ShortcodeAtts, type ShortcodeCallback } from './shortcodes';
import { embed_handlers, wp_embed_defaults, wp_oembed_get } from './embed';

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

const DAY_IN_SECONDS = 86400;

// The WP_Embed object's properties, per request ($GLOBALS['wp_embed']).
type EmbedState = { post_ID: number | null; usecache: boolean; linkifunknown: boolean; last_attr: Record<string, PhpValue>; last_url: string; return_false_on_fail: boolean };
const states = new WeakMap<WP, EmbedState>();
const state = (wp: WP): EmbedState => {
	let s = states.get(wp);
	if (!s) states.set(wp, s = { post_ID: null, usecache: true, linkifunknown: true, last_attr: {}, last_url: '', return_false_on_fail: false });
	return s;
};

// PHP's empty()
const empty = (v: unknown) => v === undefined || v === null || v === false || v === '' || v === 0 || v === '0' || (Array.isArray(v) && !v.length);

// A shortcode's attributes as the array WordPress passes ([embed]'s: none is an empty one).
const atts_array = (atts: ShortcodeAtts | Record<string, PhpValue>): Record<string, PhpValue> => (atts instanceof Map ? Object.fromEntries(atts) : atts);

// @ports wp-includes/class-wp-embed.php WP_Embed::run_shortcode 7.2
// Processes the [embed] shortcode: it runs before wpautop() (the_content 8), with every other shortcode taken out for it.
export async function run_shortcode(wp: WP, content: string): Promise<string> {
	// Back up current registered shortcodes and clear them all out, add the [embed] one, do it (only the [embed] one is
	// registered), then put the original shortcodes back.
	const tags = new Map<string, ShortcodeCallback>([['embed', (wp, atts, url) => shortcode(wp, atts, url ?? '')]]);
	return with_shortcode_tags(wp, tags, () => do_shortcode(wp, content, true));
}

// @ports wp-includes/class-wp-embed.php WP_Embed::get_embed_handler_html 7.2
// Returns embed HTML for a given URL from embed handlers, or false.
export async function get_embed_handler_html(wp: WP, attr: Record<string, PhpValue>, url: string): Promise<string | false> {
	const rawattr = attr;
	attr = { ...(await wp_embed_defaults(wp, url)), ...attr }; // wp_parse_args( $attr, wp_embed_defaults( $url ) )
	for (const priority of [...embed_handlers.keys()].sort((a, b) => a - b)) { // ksort( $this->handlers )
		for (const handler of embed_handlers.get(priority)!.values()) {
			const matches = handler.regex.exec(url);
			if (matches) {
				const ret = await handler.callback(wp, matches, attr, url, rawattr);
				// Filters the returned embed HTML.
				if (ret !== false) return apply_filters(wp, 'embed_handler_html', ret, url, attr);
			}
		}
	}
	return false;
}

// @ports wp-includes/class-wp-embed.php WP_Embed::find_oembed_post_id 7.2 (no object cache across requests)
// Finds the oEmbed cache post ID for a given cache key.
async function find_oembed_post_id(wp: WP, cache_key: string): Promise<number | null> {
	const row = await wp.db.prepare("SELECT ID FROM wp_posts WHERE post_type = 'oembed_cache' AND post_status = 'publish' AND post_name = ? ORDER BY post_date DESC LIMIT 1")
		.bind(cache_key).first<{ ID: number }>();
	return row ? row.ID : null;
}

// @ports wp-includes/class-wp-embed.php WP_Embed::shortcode 7.2
// The do_shortcode() callback function: attempts to convert a URL into embed HTML, from the cache when it can, or else the
// URL itself (a link to it, when $linkifunknown).
export async function shortcode(wp: WP, atts: ShortcodeAtts | Record<string, PhpValue>, url = ''): Promise<string> {
	const s = state(wp);
	const post = wp.globals.post;
	let attr = atts_array(atts);
	if (empty(url) && !empty(attr.src)) url = String(attr.src);
	s.last_url = url;
	if (empty(url)) {
		s.last_attr = attr;
		return '';
	}
	const rawattr = attr;
	attr = { ...(await wp_embed_defaults(wp, url)), ...attr }; // wp_parse_args( $attr, wp_embed_defaults( $url ) )
	s.last_attr = attr;
	// KSES converts & into &amp; and we need to undo this.
	url = url.replaceAll('&amp;', '&');
	// Look for known internal handlers.
	const embed_handler_html = await get_embed_handler_html(wp, rawattr, url);
	if (embed_handler_html !== false) return embed_handler_html;
	let post_id: number | null = post && !empty(post.ID) ? post.ID : null;
	// Potentially set by WP_Embed::cache_oembed().
	if (!empty(s.post_ID)) post_id = s.post_ID;
	// Check for a cached result (stored as custom post or in the post meta).
	const key_suffix = createHash('md5').update(url + serialize(attr as PhpValue)).digest('hex');
	const cachekey = `_oembed_${key_suffix}`;
	const cachekey_time = `_oembed_time_${key_suffix}`;
	// Filters the oEmbed TTL value (time to live).
	const ttl = Number(await apply_filters(wp, 'oembed_ttl', DAY_IN_SECONDS, url, attr, post_id));
	let cache: PhpValue = '';
	let cache_time = 0;
	const cached_post_id = await find_oembed_post_id(wp, key_suffix);
	if (post_id) {
		cache = await get_post_meta(wp, post_id, cachekey);
		cache_time = Number(await get_post_meta(wp, post_id, cachekey_time)) || 0;
	} else if (cached_post_id) {
		const cached_post = (await get_post(wp, cached_post_id))!;
		cache = cached_post.post_content;
		cache_time = Math.floor(Date.parse(`${cached_post.post_modified_gmt.replace(' ', 'T')}Z`) / 1000) || 0; // strtotime()
	}
	const cached_recently = Math.floor(Date.now() / 1000) - cache_time < ttl;
	if (s.usecache || cached_recently) {
		// Failures are cached. Serve one if we're using the cache.
		if (cache === '{{unknown}}') return maybe_make_link(wp, url);
		// Filters the cached oEmbed HTML.
		if (!empty(cache)) return apply_filters(wp, 'embed_oembed_html', String(cache), url, attr, post_id);
	}
	// Filters whether to inspect the given URL for discoverable link tags.
	attr = { ...attr, discover: await apply_filters(wp, 'embed_oembed_discover', true) }; // (a copy: $this->last_attr keeps none)
	// Use oEmbed to get the HTML.
	const html = await wp_oembed_get(wp, url, attr);
	if (post_id) {
		if (html) {
			await update_post_meta(wp, post_id, cachekey, html);
			await update_post_meta(wp, post_id, cachekey_time, Math.floor(Date.now() / 1000));
		} else if (!cache) {
			await update_post_meta(wp, post_id, cachekey, '{{unknown}}');
		}
	} else {
		// (kses_remove_filters(): our wp_insert_post does not filter the content)
		const insert_post_args = { post_name: key_suffix, post_status: 'publish', post_type: 'oembed_cache' };
		if (html) {
			if (cached_post_id) await wp_update_post(wp, cached_post_id, { post_content: html });
			else await wp_insert_post(wp, { ...insert_post_args, post_content: html });
		} else if (!cache) {
			await wp_insert_post(wp, { ...insert_post_args, post_content: '{{unknown}}' });
		}
	}
	// If there was a result, return it.
	if (html) return apply_filters(wp, 'embed_oembed_html', html, url, attr, post_id);
	// Still unknown.
	return maybe_make_link(wp, url);
}

// PCRE's ^ and $ with the m modifier: at a line's start and before a \n only (a JavaScript multiline ^ and $ also stop at a
// \r); \s: PCRE's ASCII white space.
const LINE_URL = /(?:^|(?<=\n))([ \t\n\x0B\f\r]*)(https?:\/\/[^ \t\n\x0B\f\r<>"]+)([ \t\n\x0B\f\r]*)(?=\n|$)/gi;
const PARAGRAPH_URL = /(<p(?: [^>]*)?>[ \t\n\x0B\f\r]*)(https?:\/\/[^ \t\n\x0B\f\r<>"]+)([ \t\n\x0B\f\r]*<\/p>)/gi;

// preg_replace_callback() with an async callback.
async function replace_callback(text: string, re: RegExp, fn: (m: RegExpExecArray) => Promise<string>): Promise<string> {
	let out = '', last = 0;
	for (const m of text.matchAll(re)) {
		out += text.slice(last, m.index) + await fn(m as RegExpExecArray);
		last = m.index! + m[0].length;
	}
	return out + text.slice(last);
}

// @ports wp-includes/class-wp-embed.php WP_Embed::autoembed 7.2
// Passes any unlinked URLs that are on their own line to WP_Embed::shortcode() for potential embedding.
export async function autoembed(wp: WP, content: string): Promise<string> {
	// Replace line breaks from all HTML elements with placeholders.
	content = wp_replace_in_html_tags(content, '\n', '<!-- wp-line-break -->');
	if (/(^|[ \t\n\x0B\f\r]|>)https?:\/\//i.test(content)) {
		// Find URLs on their own line.
		content = await replace_callback(content, LINE_URL, m => autoembed_callback(wp, m));
		// Find URLs in their own paragraph.
		content = await replace_callback(content, PARAGRAPH_URL, m => autoembed_callback(wp, m));
	}
	// Put the line breaks back.
	return content.replaceAll('<!-- wp-line-break -->', '\n');
}

// @ports wp-includes/class-wp-embed.php WP_Embed::autoembed_callback 7.2
// Callback function for WP_Embed::autoembed(): an unknown URL stays as it is, not linked.
async function autoembed_callback(wp: WP, matches: RegExpExecArray): Promise<string> {
	const s = state(wp);
	const oldval = s.linkifunknown;
	s.linkifunknown = false;
	const ret = await shortcode(wp, {}, matches[2]);
	s.linkifunknown = oldval;
	return matches[1] + ret + matches[3];
}

// @ports wp-includes/class-wp-embed.php WP_Embed::maybe_make_link 7.2 (return_false_on_fail is never set here: a string)
// Conditionally makes a hyperlink based on an internal class variable.
async function maybe_make_link(wp: WP, url: string): Promise<string> {
	const output = state(wp).linkifunknown ? `<a href="${esc_url(url)}">${esc_html(url)}</a>` : url;
	// Filters the returned, maybe-linked embed URL.
	return apply_filters(wp, 'embed_maybe_make_link', output, url);
}

// @ports wp-includes/class-wp-embed.php WP_Embed::__construct 7.2 (the filters and the [embed] placeholder)
// Hack to get the [embed] shortcode to run before wpautop(), then attempts to embed all URLs in a post (widget_block_content's
// are run by WP_Widget_Block::widget).
add_filter('the_content', 'WP_Embed::run_shortcode', (wp: WP, content: string) => run_shortcode(wp, content), 8);
// Shortcode placeholder for strip_shortcodes() (__return_false, which prints as '').
add_shortcode('embed', () => '');
add_filter('the_content', 'WP_Embed::autoembed', (wp: WP, content: string) => autoembed(wp, content), 8);

// The cached result for a URL (with its embed arguments), or what `get_html` gives, which is then cached: WP_Embed::shortcode's
// cache for a caller that asks the provider itself (Divi's et_builder_get_oembed). `post_id` is the post being shown (0 for
// none: the oembed_cache post is not used, so it is asked each time, as PHP's wp_oembed_get() does).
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
