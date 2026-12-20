// ← wp-includes/blocks/post-author-name.php
import type { WP } from '../../wp-settings';
import { esc_attr } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { esc_url } from '../formatting';
import { get_author_posts_url } from '../link-template';
import { get_post } from '../post';
import { get_user_by } from '../user';

// @ports wp-includes/blocks/post-author-name.php render_block_core_post_author_name 7.2
export async function render_block_core_post_author_name(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	const author_id = block.context.postId !== undefined ? (await get_post(wp, Number(block.context.postId)))?.post_author : Number(wp.globals.wp_query?.query_vars.author) || 0;
	if (!author_id) return '';
	if (block.context.postType !== undefined && !['post', 'page'].includes(block.context.postType)) return '';
	const user = await get_user_by(wp.db, 'id', Number(author_id));
	let name = user?.display_name ?? '';
	if (attributes.isLink && user) name = `<a href="${esc_url(get_author_posts_url(wp, user))}" target="${esc_attr(attributes.linkTarget ?? '')}" class="wp-block-post-author-name__link">${name}</a>`;
	const classes: string[] = [];
	if (attributes.textAlign !== undefined) classes.push(`has-text-align-${attributes.textAlign}`);
	if (attributes.style?.elements?.link?.color?.text !== undefined) classes.push('has-link-color');
	return `<div ${get_block_wrapper_attributes(wp, { class: classes.join(' ') })}>${name}</div>`;
}
register_block_type('core/post-author-name', { render_callback: render_block_core_post_author_name });
