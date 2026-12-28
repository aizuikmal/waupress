// ← wp-includes/blocks/post-template.php
import { get_post_format } from '../post-formats';
import type { WP } from '../../wp-settings';
import { esc_attr } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import { WP_Block } from '../class-wp-block';
import { has_post_thumbnail } from '../post-thumbnail-template';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { new_wp_query, type WP_Query } from '../class-wp-query';
import { build_query_vars_from_query_block } from '../blocks';
import { sanitize_title } from '../formatting';
import { is_sticky } from '../post';
import { get_post_class, post_password_required } from '../post-template';
import { get_the_terms } from '../taxonomy';

// @ports wp-includes/blocks/post-template.php render_block_core_post_template 7.2
export async function render_block_core_post_template(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	const page_key = block.context.queryId !== undefined ? `query-${block.context.queryId}-page` : 'query-page';
	const enhanced = !!block.context.enhancedPagination;
	const page = parseInt(wp.url.searchParams.get(page_key) ?? '', 10) || 1;
	const query: WP_Query = block.context.query?.inherit ? wp.globals.wp_query! : await new_wp_query(wp, build_query_vars_from_query_block(wp, block, page));
	if (!query.posts.length) return '';
	let classnames = '';
	const dl = block.context.displayLayout;
	if (dl && block.context.query && dl.type === 'flex') classnames = `is-flex-container columns-${dl.columns}`;
	if (attributes.style?.elements?.link?.color?.text !== undefined) classnames += ' has-link-color';
	const layout = attributes.layout ?? {};
	if (layout.type === 'grid' && layout.columnCount) classnames += ' ' + sanitize_title(`columns-${layout.columnCount}`);
	if (layout.type === 'grid' && layout.columnCount && layout.minimumColumnWidth) classnames += ' has-native-responsive-grid';
	const wrapper = get_block_wrapper_attributes(wp, { class: classnames.trim() });
	const ids = query.posts.map(p => p.ID);
	// (the public taxonomies of posts, in their registration order: post_format's terms make classes too)
	const terms = await Promise.all(['category', 'post_tag', 'post_format'].map(t => get_the_terms(wp, ids, t)));
	const main = wp.globals.wp_query;
	let content = '';
	const main_loop = query === main && !wp.globals.in_the_loop;
	for (const post of query.posts) {
		wp.globals.post = post; // the_post()
		if (main_loop) wp.globals.in_the_loop = true;
		const filter = (context: Record<string, unknown>) => ({ ...context, postType: post.post_type, postId: post.ID });
		wp.globals.context_filters.unshift(filter);
		const block_content = await new WP_Block(wp, { ...block.parsed_block, blockName: 'core/null' }).render({ dynamic: false });
		wp.globals.context_filters.splice(wp.globals.context_filters.indexOf(filter), 1);
		const sticky = !!main?.is_home && !main.is_paged && (await is_sticky(wp, post.ID));
		const classes = get_post_class(post, [...(terms[0].get(post.ID) ?? []), ...(terms[1].get(post.ID) ?? []), ...(terms[2].get(post.ID) ?? [])], false, { css_class: 'wp-block-post', sticky_on_home: sticky, password_required: post_password_required(wp, post), has_thumbnail: await has_post_thumbnail(wp, post.ID), format: await get_post_format(wp, post) });
		content += `<li${enhanced ? ` data-wp-key="post-template-item-${post.ID}"` : ''} class="${esc_attr(classes.join(' '))}">${block_content}</li>`;
	}
	if (main_loop) wp.globals.in_the_loop = false; // have_posts() at the end: loop_end
	wp.globals.post = main?.posts[0] ?? null; // wp_reset_postdata()
	return `<ul ${wrapper}>${content}</ul>`;
}
register_block_type('core/post-template', { render_callback: render_block_core_post_template, skip_inner_blocks: true });
