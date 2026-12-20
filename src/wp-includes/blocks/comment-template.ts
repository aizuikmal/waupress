// ← wp-includes/blocks/comment-template.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { build_comment_query_vars_from_block } from '../blocks';
import { get_comments, type Comment } from '../comment';
import { comment_loop, get_comment_class } from '../comment-template';
import { get_post } from '../post';
import { post_password_required } from '../post-template';

// @ports wp-includes/blocks/comment-template.php block_core_comment_template_render_comments 7.2
async function render_comments(wp: WP, comments: Comment[], block: WP_Block): Promise<string> {
	const loop = comment_loop(wp);
	const threaded = wp.options.get('thread_comments') === '1', max_depth = Number(wp.options.get('thread_comments_depth') ?? 5);
	let content = '';
	for (const c of comments) {
		const filter = (context: Record<string, unknown>) => ({ ...context, commentId: c.comment_ID });
		wp.globals.context_filters.unshift(filter);
		let html = await new WP_Block(wp, block.parsed_block).render({ dynamic: false });
		wp.globals.context_filters.splice(wp.globals.context_filters.indexOf(filter), 1);
		const post = await get_post(wp, c.comment_post_ID);
		const classes = `class="${(await get_comment_class(wp, c, post)).join(' ')}"`;
		if (c.children?.length && threaded) {
			if (loop.depth < max_depth) { loop.depth++; html += `<ol>${await render_comments(wp, c.children, block)}</ol>`; loop.depth--; }
			else html += await render_comments(wp, c.children, block);
		}
		content += `<li id="comment-${c.comment_ID}" ${classes}>${html}</li>`;
	}
	return content;
}

// @ports wp-includes/blocks/comment-template.php render_block_core_comment_template 7.2
export async function render_block_core_comment_template(wp: WP, _attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	if (!block.context.postId) return '';
	const post = await get_post(wp, Number(block.context.postId));
	if (post && post_password_required(wp, post)) return '';
	let { comments } = await get_comments(wp, await build_comment_query_vars_from_block(wp, block));
	if (!comments.length) return '';
	if (wp.options.get('comment_order') === 'desc') comments = comments.reverse();
	return `<ol ${get_block_wrapper_attributes(wp)}>${await render_comments(wp, comments, block)}</ol>`;
}
register_block_type('core/comment-template', { render_callback: render_block_core_comment_template, skip_inner_blocks: true });
