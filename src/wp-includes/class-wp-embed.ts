// ← wp-includes/class-wp-embed.php: WP_Embed, the [embed] shortcode and auto-embeds. Ported: only the cache WP_Embed::shortcode
// keeps of an oEmbed result in the meta of the post being shown, for what renders oEmbed HTML while a page is served.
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
