// ← wp-includes/blocks/post-comments-form.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { wp_enqueue_script } from '../class-wp-scripts';
import { comment_form } from '../comment-template';
import { get_post } from '../post';
import { post_password_required } from '../post-template';

// @ports wp-includes/blocks/post-comments-form.php render_block_core_post_comments_form 7.2
export async function render_block_core_post_comments_form(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	if (block.context.postId === undefined) return '';
	const post = await get_post(wp, Number(block.context.postId));
	if (!post || post_password_required(wp, post)) return '';
	const classes = ['comment-respond'];
	if (attributes.textAlign !== undefined) classes.push(`has-text-align-${attributes.textAlign}`);
	if (attributes.style?.elements?.link?.color?.text !== undefined) classes.push('has-link-color');
	const wrapper = get_block_wrapper_attributes(wp, { class: classes.join(' ') });
	// post_comments_form_block_form_defaults(): the submit button as a button block.
	const form = (await comment_form(wp, post, { class_submit: 'wp-block-button__link wp-element-button', submit_field: '<p class="form-submit wp-block-button">%1$s %2$s</p>' }))
		.replace('class="comment-respond"', wrapper);
	wp_enqueue_script(wp, 'comment-reply');
	return form;
}
register_block_type('core/post-comments-form', { render_callback: render_block_core_post_comments_form });
