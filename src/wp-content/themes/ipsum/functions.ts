// ← wp-content/themes/ipsum/functions.php: what the Ipsum theme (bundled with WordPress) adds at runtime.
// Its block styles, pattern categories, stylesheet and search aria-label support are in the dumps (npm run upstream).
import { register_block_bindings_source } from '../../../wp-includes/block-bindings';
import { comments_open, get_comments_link, get_comments_number } from '../../../wp-includes/comment-template';
import { get_post } from '../../../wp-includes/post';
import { get_the_title } from '../../../wp-includes/post-template';
import { esc_html } from '../../../html';
import { esc_url } from '../../../wp-includes/formatting';

// @ports wp-content/themes/ipsum/functions.php ipsum_comments_cta_binding 7.2
// The comments call to action under a post in the lists: nothing when comments are closed.
register_block_bindings_source('ipsum/comments-cta', {
	label: 'Comments call to action',
	uses_context: ['postId'],
	get_value: async (wp, _args, block) => {
		const id = block.context.postId;
		const post = typeof id === 'number' || (typeof id === 'string' && /^\d+$/.test(id)) ? await get_post(wp, Number(id)) : null;
		if (!post) return null;
		if (!comments_open(wp, post)) return '';
		const title = get_the_title(post).replace(/<[^>]*>/g, '').trim();
		const text = (await get_comments_number(wp, post)) > 0
			? title ? `Join the conversation<span class="screen-reader-text"> on ${esc_html(title)}</span>` : 'Join the conversation'
			: title ? `Be the first to comment<span class="screen-reader-text"> on ${esc_html(title)}</span>` : 'Be the first to comment';
		return `<a href="${esc_url(await get_comments_link(wp, post))}">${text}</a>`;
	},
});
