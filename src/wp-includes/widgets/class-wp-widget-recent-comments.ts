// ← wp-includes/widgets/class-wp-widget-recent-comments.php: WP_Widget_Recent_Comments, the newest approved comments.
import type { WP } from '../../wp-settings';
import type { WidgetImpl } from '../widgets';
import { esc_attr } from '../../html';
import { esc_url, sanitize_text_field } from '../formatting';
import { current_theme_supports_html5 } from '../general-template';
import { get_comment_author_link, get_comment_link } from '../comment-template';
import { get_post } from '../post';
import { get_the_title } from '../post-template';
import type { Comment } from '../comment';
import { widget_number, widget_title } from '../class-wp-widget';

const absint = (v: unknown) => Math.abs(Math.trunc(Number.parseInt(String(v ?? ''), 10) || 0));
// The widget's static $first_instance: the first one on a page gets the id "recentcomments".
const first_instance_done = new WeakSet<WP>();

// @ports wp-includes/widgets/class-wp-widget-recent-comments.php WP_Widget_Recent_Comments::recent_comments_style 7.2 (no
// show_recent_comments_widget_style filters)
export const recent_comments_style = '<style>.recentcomments a{display:inline !important;padding:0 !important;margin:0 !important;}</style>';

export const WP_Widget_Recent_Comments: WidgetImpl = {
	// @ports wp-includes/widgets/class-wp-widget-recent-comments.php WP_Widget_Recent_Comments::widget 7.2 (no widget_title,
	// widget_comments_args or navigation_widgets_format filters)
	async widget(wp: WP, args, instance) {
		let output = '';
		const default_title = 'Recent Comments';
		let title = widget_title(instance.title ? String(instance.title) : default_title);
		const number = absint(instance.number) || 5;
		// get_comments( number, status approve, post_status publish ): the newest first
		const comments = (await wp.db.prepare(`SELECT c.* FROM wp_comments c JOIN wp_posts p ON p.ID = c.comment_post_ID WHERE c.comment_approved = '1' AND p.post_status = 'publish'
			AND c.comment_type NOT IN ('note', 'reaction') ORDER BY c.comment_date_gmt DESC, c.comment_ID DESC LIMIT ?`).bind(number).all<Comment>()).results;
		output += args.before_widget;
		if (title) output += (args.before_title ?? '') + title + (args.after_title ?? '');
		const recent_comments_id = first_instance_done.has(wp) ? `recentcomments-${widget_number(args.widget_id, args.number)}` : 'recentcomments';
		first_instance_done.add(wp);
		const format = (await current_theme_supports_html5(wp, 'navigation-widgets')) ? 'html5' : 'xhtml';
		if (format === 'html5') {
			// The title may be filtered: Strip out HTML and make sure the aria-label is never empty.
			title = title.replace(/<[^>]*>/g, '').trim();
			output += `<nav aria-label="${esc_attr(title || default_title)}">`;
		}
		output += `<ul id="${esc_attr(recent_comments_id)}">`;
		for (const comment of comments) {
			const post = await get_post(wp, comment.comment_post_ID);
			output += '<li class="recentcomments">';
			// translators: Comments widget. 1: Comment author, 2: Post link.
			output += `<span class="comment-author-link">${await get_comment_author_link(wp, comment)}</span> on <a href="${esc_url(await get_comment_link(wp, comment))}">${post ? get_the_title(post) : ''}</a>`;
			output += '</li>';
		}
		output += '</ul>';
		if (format === 'html5') output += '</nav>';
		return output + args.after_widget;
	},
	// @ports wp-includes/widgets/class-wp-widget-recent-comments.php WP_Widget_Recent_Comments::update 7.2
	async update(_wp, new_instance, old_instance) {
		return { ...old_instance, title: sanitize_text_field(String(new_instance.title ?? '')), number: absint(new_instance.number) };
	},
	// @ports wp-includes/widgets/class-wp-widget-recent-comments.php WP_Widget_Recent_Comments::form 7.2
	form(field, instance) {
		const title = String(instance.title ?? '');
		const number = instance.number !== undefined && instance.number !== null ? absint(instance.number) : 5;
		// (PHP drops the newline after the ?>)
		return `		<p>
			<label for="${field('title').id}">Title:</label>
			<input class="widefat" id="${field('title').id}" name="${field('title').name}" type="text" value="${esc_attr(title)}" />
		</p>

		<p>
			<label for="${field('number').id}">Number of comments to show:</label>
			<input class="tiny-text" id="${field('number').id}" name="${field('number').name}" type="number" step="1" min="1" value="${number}" size="3" />
		</p>
		`;
	},
};
