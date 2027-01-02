// ← wp-includes/blocks/comments-title.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { get_comments_number } from '../comment-template';
import { get_the_title, post_password_required } from '../post-template';

// @ports wp-includes/blocks/comments-title.php render_block_core_comments_title 7.2
export async function render_block_core_comments_title(wp: WP, attributes: BlockAttrs): Promise<string> {
	const post = wp.globals.post;
	if (!post || post_password_required(wp, post)) return '';
	const align = attributes.textAlign ? `has-text-align-${attributes.textAlign}` : '';
	const show_title = !!attributes.showPostTitle, show_count = !!attributes.showCommentsCount;
	const wrapper = get_block_wrapper_attributes(wp, { class: align });
	const count = await get_comments_number(wp, post), title = get_the_title(post, wp);
	const tag = attributes.level !== undefined ? `h${attributes.level}` : 'h2';
	if (count === 0) return '';
	const n = count.toLocaleString('en-US');
	let text: string;
	if (show_count) {
		if (show_title) text = count === 1 ? `One response to &#8220;${title}&#8221;` : `${n} response${count === 1 ? '' : 's'} to &#8220;${title}&#8221;`;
		else text = count === 1 ? 'One response' : `${n} response${count === 1 ? '' : 's'}`;
	} else if (show_title) text = count === 1 ? `Response to &#8220;${title}&#8221;` : `Responses to &#8220;${title}&#8221;`;
	else text = count === 1 ? 'Response' : 'Responses';
	return `<${tag} id="comments" ${wrapper}>${text}</${tag}>`;
}
register_block_type('core/comments-title', { render_callback: render_block_core_comments_title });
