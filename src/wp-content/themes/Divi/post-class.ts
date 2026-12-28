// post_class() as Divi's templates print it: get_post_class() with the post_class filters (Divi's add none for a
// standard post outside the builder).
import { esc_attr } from '../../../html';
import type { WP } from '../../../wp-settings';
import { get_post_meta } from '../../../wp-includes/post';
import { get_post_class, post_password_required } from '../../../wp-includes/post-template';
import { apply_filters } from '../../../wp-includes/plugin';

// @ports wp-includes/post-template.php post_class 7.2 (the attribute, for the loop's post)
export async function post_class(wp: WP, css_class: string): Promise<string> {
	const post = wp.globals.post;
	// No post (a 404): the classes given, unfiltered.
	if (!post) return `class="${esc_attr(css_class.split(/\s+/).filter(Boolean).join(' '))}"`;
	// The terms of the post's public taxonomies, in their registration order (each by name; not the post format's: format-standard)
	const { get_object_taxonomies, get_taxonomy, get_the_terms } = await import('../../../wp-includes/taxonomy');
	const terms = [];
	for (const taxonomy of get_object_taxonomies(wp, post.post_type)) {
		if (taxonomy === 'post_format' || !get_taxonomy(wp, taxonomy)?.public) continue;
		terms.push(...((await get_the_terms(wp, [post.ID], taxonomy)).get(post.ID) ?? []));
	}
	const q = wp.globals.wp_query;
	const sticky_on_home = !!q?.is_home && !q.is_paged && post.post_type === 'post' && (wp.options.get('sticky_posts') ?? '').includes(`i:${post.ID};`);
	const has_thumbnail = !!Number(await get_post_meta(wp, post.ID, '_thumbnail_id'));
	const classes = get_post_class(post, terms, false, { css_class, sticky_on_home, password_required: post_password_required(wp, post), has_thumbnail });
	return `class="${esc_attr((await apply_filters(wp, 'post_class', classes, [css_class], post.ID)).join(' '))}"`;
}
