// post_class() as Divi's templates print it: get_post_class() with the post_class filters (Divi's add none for a
// standard post outside the builder).
import { esc_attr } from '../../../html';
import { is_admin, type WP } from '../../../wp-settings';
import type { Post } from '../../../wp-includes/class-wp-query';
import { get_post_meta } from '../../../wp-includes/post';
import { get_post_class, post_password_required } from '../../../wp-includes/post-template';
import { apply_filters } from '../../../wp-includes/plugin';
import { theme_taxonomies } from '../../../wp-includes/taxonomy';
import { get_post_format } from '../../../wp-includes/post-formats';

// @ports wp-includes/post-template.php post_class 7.2 (the attribute, for the loop's post)
export async function post_class(wp: WP, css_class: string): Promise<string> {
	const post = wp.globals.post;
	// No post (a 404): the classes given, unfiltered.
	if (!post) return `class="${esc_attr(css_class.split(/\s+/).filter(Boolean).join(' '))}"`;
	return `class="${esc_attr((await get_post_class_filtered(wp, post, css_class)).join(' '))}"`;
}

// @ports wp-includes/post-template.php get_post_class 7.2 (a post's classes, with the post_class filters)
export async function get_post_class_filtered(wp: WP, post: Post, css_class: string): Promise<string[]> {
	// All public taxonomies registered to the post type, in their registration order: category, post_tag and post_format, then
	// the theme's (a project's project_category and project_tag).
	const taxonomies = [...(post.post_type === 'post' ? ['category', 'post_tag', 'post_format'] : []),
		...theme_taxonomies(wp).filter(t => t.public !== false && t.object_type.includes(post.post_type)).map(t => t.name)];
	const terms = taxonomies.length ? (await wp.db.prepare(`SELECT t.term_id, t.name, t.slug, tt.term_taxonomy_id, tt.taxonomy, tt.parent, tt.count FROM wp_term_relationships r
		JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id JOIN wp_terms t ON t.term_id = tt.term_id
		WHERE r.object_id = ? AND tt.taxonomy IN (${taxonomies.map(() => '?').join(', ')}) ORDER BY t.name`).bind(post.ID, ...taxonomies).all<{ term_id: number; name: string; slug: string; term_taxonomy_id: number; taxonomy: string; parent: number; count: number }>()).results
		.sort((a, b) => taxonomies.indexOf(a.taxonomy) - taxonomies.indexOf(b.taxonomy)) : [];
	const q = wp.globals.wp_query;
	const is_sticky = post.post_type === 'post' && (wp.options.get('sticky_posts') ?? '').includes(`i:${post.ID};`);
	const sticky_on_home = is_sticky && !!q?.is_home && !q.is_paged;
	const has_thumbnail = !!Number(await get_post_meta(wp, post.ID, '_thumbnail_id'));
	const format = await get_post_format(wp, post);
	const classes = get_post_class(post, terms, is_admin(wp), { css_class, sticky_on_home, is_sticky, password_required: post_password_required(wp, post), has_thumbnail, format });
	return apply_filters(wp, 'post_class', classes, [css_class], post.ID);
}
