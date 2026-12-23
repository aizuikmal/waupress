// ← wp-includes/author-template.php: the post author's name.
import type { WP } from '../wp-settings';
import type { Post } from './class-wp-query';
import { apply_filters } from './plugin';
import { get_user_by, type WP_User } from './user';

// global $authordata: the loop's post author (setup_postdata), read once per author.
const authors = new WeakMap<WP, Map<number, WP_User | null>>();
export async function get_post_author(wp: WP, post: Pick<Post, 'post_author'>): Promise<WP_User | null> {
	let map = authors.get(wp);
	if (!map) authors.set(wp, map = new Map());
	const id = Number(post.post_author) || 0;
	if (!map.has(id)) map.set(id, id ? await get_user_by(wp.db, 'id', id) : null);
	return map.get(id) ?? null;
}

// @ports wp-includes/author-template.php get_the_author 7.2 ($authordata: the post's author)
export async function get_the_author(wp: WP, post: Pick<Post, 'post_author'>): Promise<string> {
	const authordata = await get_post_author(wp, post);
	return apply_filters(wp, 'the_author', authordata ? authordata.display_name : '');
}
