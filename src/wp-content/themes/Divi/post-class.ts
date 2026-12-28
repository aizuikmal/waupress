// post_class() as Divi's templates print it: get_post_class() with the post_class filters (Divi's add none for a
// standard post outside the builder).
import { esc_attr } from '../../../html';
import type { WP } from '../../../wp-settings';
import { get_post_meta } from '../../../wp-includes/post';
import { get_post_class, post_password_required } from '../../../wp-includes/post-template';
import { apply_filters } from '../../../wp-includes/plugin';
import { get_post_format } from '../../../wp-includes/post-formats';

// @ports wp-includes/post-template.php post_class 7.2 (the attribute, for the loop's post)
export async function post_class(wp: WP, css_class: string): Promise<string> {
	const post = wp.globals.post;
	// No post (a 404): the classes given, unfiltered.
	if (!post) return `class="${esc_attr(css_class.split(/\s+/).filter(Boolean).join(' '))}"`;
	const terms = (await wp.db.prepare(`SELECT t.term_id, t.name, t.slug, tt.term_taxonomy_id, tt.taxonomy, tt.parent, tt.count FROM wp_term_relationships r
		JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id JOIN wp_terms t ON t.term_id = tt.term_id
		WHERE r.object_id = ? AND tt.taxonomy IN ('category', 'post_tag', 'post_format') ORDER BY CASE tt.taxonomy WHEN 'category' THEN 0 WHEN 'post_tag' THEN 1 ELSE 2 END, t.name`).bind(post.ID).all<{ term_id: number; name: string; slug: string; term_taxonomy_id: number; taxonomy: string; parent: number; count: number }>()).results;
	const q = wp.globals.wp_query;
	const sticky_on_home = !!q?.is_home && !q.is_paged && post.post_type === 'post' && (wp.options.get('sticky_posts') ?? '').includes(`i:${post.ID};`);
	const has_thumbnail = !!Number(await get_post_meta(wp, post.ID, '_thumbnail_id'));
	const format = await get_post_format(wp, post);
	const classes = get_post_class(post, terms, false, { css_class, sticky_on_home, password_required: post_password_required(wp, post), has_thumbnail, format });
	return `class="${esc_attr((await apply_filters(wp, 'post_class', classes, [css_class], post.ID)).join(' '))}"`;
}
