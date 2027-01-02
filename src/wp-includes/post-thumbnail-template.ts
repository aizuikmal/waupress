// ← wp-includes/post-thumbnail-template.php: a post's featured image.
import type { WP } from '../wp-settings';
import type { Post } from './class-wp-query';
import { wp_get_attachment_image, wp_get_attachment_image_url, type SizeArg } from './media';
import { apply_filters } from './plugin';
import { get_post, get_post_meta } from './post';

// @ports wp-includes/post-thumbnail-template.php get_post_thumbnail_id 7.2
export const get_post_thumbnail_id = async (wp: WP, post_id: number) => Number(await get_post_meta(wp, post_id, '_thumbnail_id')) || 0;

// @ports wp-includes/post-thumbnail-template.php has_post_thumbnail 7.2
export const has_post_thumbnail = async (wp: WP, post_id: number) => (await get_post_thumbnail_id(wp, post_id)) > 0;

// @ports wp-includes/post-thumbnail-template.php get_the_post_thumbnail 7.2 ('post-thumbnail' falls back to the full size)
export async function get_the_post_thumbnail(wp: WP, post: Pick<Post, 'ID'>, size: SizeArg = 'post-thumbnail', attr: Record<string, string> = {}): Promise<string> {
	const id = await get_post_thumbnail_id(wp, post.ID);
	// @ports wp-includes/post-thumbnail-template.php update_post_thumbnail_cache 7.2 (in the loop: the global query's thumbnails_cached)
	const q = wp.globals.wp_query;
	if (id && q && (q.main ? wp.globals.in_the_loop : q.in_the_loop)) q.thumbnails_cached = true;
	const attachment = id ? await get_post(wp, id) : null;
	if (!attachment || attachment.post_type !== 'attachment') return '';
	return wp_get_attachment_image(wp, attachment, size, false, attr, 'wp_get_attachment_image', true);
}

// @ports wp-includes/post-thumbnail-template.php get_the_post_thumbnail_url 7.2 (by the post's ID)
export async function get_the_post_thumbnail_url(wp: WP, post_id: number, size: SizeArg = 'post-thumbnail'): Promise<string | false> {
	const post_thumbnail_id = await get_post_thumbnail_id(wp, post_id);
	if (!post_thumbnail_id) return false;
	const thumbnail_url = await wp_get_attachment_image_url(wp, post_thumbnail_id, size);
	return apply_filters(wp, 'post_thumbnail_url', thumbnail_url, post_id, size);
}
