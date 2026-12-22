// ← wp-includes/blocks/latest-comments.php
import { esc_attr } from '../../html';
import type { WP } from '../../wp-settings';
import { get_avatar } from '../admin-bar';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import type { Comment } from '../comment';
import { get_comment_author, get_comment_link } from '../comment-template';
import { esc_url, wpautop } from '../formatting';
import { mysql2date } from '../functions';
import { get_post } from '../post';
import { get_the_title, post_password_required } from '../post-template';

// @ports wp-includes/blocks/latest-comments.php render_block_core_latest_comments 7.2
export async function render_block_core_latest_comments(wp: WP, attributes: BlockAttrs): Promise<string> {
	const display = attributes.displayExcerpt !== undefined ? (attributes.displayExcerpt ? 'excerpt' : 'none') : (attributes.displayContent ?? 'excerpt');
	// get_comments( number, status approve, post_status publish ): newest first.
	const comments = (await wp.db.prepare(`SELECT c.* FROM wp_comments c JOIN wp_posts p ON p.ID = c.comment_post_ID
		WHERE c.comment_approved = '1' AND p.post_status = 'publish' AND c.comment_type NOT IN ('note', 'reaction') ORDER BY c.comment_date_gmt DESC, c.comment_ID DESC LIMIT ?`)
		.bind(Number(attributes.commentsToShow ?? 5)).all<Comment>()).results;
	let items = '';
	for (const comment of comments) {
		items += '<li class="wp-block-latest-comments__comment">';
		if (attributes.displayAvatar) items += await get_avatar(wp, comment.comment_author_email, 48, 'wp-block-latest-comments__comment-avatar');
		items += '<article><footer class="wp-block-latest-comments__comment-meta">';
		let author_url = comment.comment_author_url;
		if (!author_url && comment.user_id) {
			const nicename = (await wp.db.prepare('SELECT user_nicename FROM wp_users WHERE ID = ?').bind(comment.user_id).first<{ user_nicename: string }>())?.user_nicename ?? '';
			author_url = `${wp.siteurl}/author/${nicename}/`;
		}
		const author = await get_comment_author(wp, comment);
		const author_markup = author_url ? `<a class="wp-block-latest-comments__comment-author" href="${esc_url(author_url)}">${author}</a>` : `<span class="wp-block-latest-comments__comment-author">${author}</span>`;
		const post = await get_post(wp, comment.comment_post_ID);
		const title = (post ? get_the_title(post, wp) : '') || '(no title)'; // wp_latest_comments_draft_or_post_title
		items += `${author_markup} on <a class="wp-block-latest-comments__comment-link" href="${esc_url(await get_comment_link(wp, comment))}">${title}</a>`;
		if (attributes.displayDate) items += `<time datetime="${esc_attr(mysql2date('c', comment.comment_date))}" class="wp-block-latest-comments__comment-date">${mysql2date(wp.options.get('date_format') ?? 'F j, Y', comment.comment_date)}</time>`;
		items += '</footer>';
		if (display === 'full') items += `<div class="wp-block-latest-comments__comment-excerpt">${wpautop(post && post_password_required(wp, post) ? 'Password protected' : comment.comment_content)}</div>`;
		else if (display === 'excerpt') {
			// get_comment_excerpt(): the first 20 words, tags out.
			const words = comment.comment_content.replace(/<[^>]*>/g, '').trim().split(/\s+/).filter(Boolean);
			items += `<div class="wp-block-latest-comments__comment-excerpt">${wpautop(words.length > 20 ? `${words.slice(0, 20).join(' ')}&hellip;` : words.join(' '))}</div>`;
		}
		items += '</article></li>';
	}
	const classes: string[] = [];
	if (attributes.displayAvatar) classes.push('has-avatars');
	if (attributes.displayDate) classes.push('has-dates');
	if (display !== 'none') classes.push('has-excerpts');
	if (!comments.length) classes.push('no-comments');
	const wrapper = get_block_wrapper_attributes(wp, { class: classes.join(' ') });
	return comments.length ? `<ol ${wrapper}>${items}</ol>` : `<div ${wrapper}>No comments to show.</div>`;
}
register_block_type('core/latest-comments', { render_callback: render_block_core_latest_comments });
