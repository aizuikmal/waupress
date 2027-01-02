// ← wp-includes/post-formats.php: a post's format (the post_format taxonomy's term), for the templates that show one.
import type { WP } from '../wp-settings';
import type { Post } from './class-wp-query';
import { post_type_supports } from './post';
import { get_the_terms } from './taxonomy';

// @ports wp-includes/post-formats.php get_post_format 7.2
export async function get_post_format(wp: WP, post: Post | null): Promise<string | false> {
	if (!post) return false;
	if (!post_type_supports(wp, post.post_type, 'post-formats')) return false;
	const _format = (await get_the_terms(wp, [post.ID], 'post_format')).get(post.ID) ?? [];
	if (!_format.length) return false;
	const format = _format[0];
	return format.slug.replaceAll('post-format-', '');
}

// @ports wp-includes/post-formats.php has_post_format 7.2 (one format)
export async function has_post_format(wp: WP, format: string, post: Post | null): Promise<boolean> {
	return (await get_post_format(wp, post)) === format;
}
