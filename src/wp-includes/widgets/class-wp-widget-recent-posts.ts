// ← wp-includes/widgets/class-wp-widget-recent-posts.php: WP_Widget_Recent_Posts, the newest published posts.
import type { WP } from '../../wp-settings';
import type { WidgetImpl } from '../widgets';
import { php_empty, widget_title } from '../class-wp-widget';
import { esc_attr } from '../../html';
import { sanitize_text_field } from '../formatting';
import { checked, current_theme_supports_html5, get_the_date } from '../general-template';
import { get_permalink } from '../link-template';
import { get_the_title } from '../post-template';
import { get_queried_object, type Post } from '../class-wp-query';

const absint = (v: unknown) => Math.abs(Math.trunc(Number.parseInt(String(v ?? ''), 10) || 0));

export const WP_Widget_Recent_Posts: WidgetImpl = {
	// @ports wp-includes/widgets/class-wp-widget-recent-posts.php WP_Widget_Recent_Posts::widget 7.2 (no widget_title,
	// widget_posts_args or navigation_widgets_format filters)
	async widget(wp: WP, args, instance) {
		const default_title = 'Recent Posts';
		let title = widget_title(instance.title ? String(instance.title) : default_title);
		const number = absint(instance.number) || 5;
		const show_date = !php_empty(instance.show_date);
		// new WP_Query( posts_per_page, no_found_rows, post_status publish, ignore_sticky_posts ): the newest posts first
		const posts = (await wp.db.prepare("SELECT * FROM wp_posts WHERE post_type = 'post' AND post_status = 'publish' ORDER BY post_date DESC, ID DESC LIMIT ?").bind(number).all<Post>()).results;
		if (!posts.length) return '';
		// (PHP drops the newline after each ?>)
		let out = `\n\t\t${args.before_widget}\n\t\t`;
		if (title) out += (args.before_title ?? '') + title + (args.after_title ?? '');
		const format = (await current_theme_supports_html5(wp, 'navigation-widgets')) ? 'html5' : 'xhtml';
		if (format === 'html5') {
			// The title may be filtered: Strip out HTML and make sure the aria-label is never empty.
			title = title.replace(/<[^>]*>/g, '').trim();
			out += `<nav aria-label="${esc_attr(title || default_title)}">`;
		}
		out += '\n\t\t<ul>\n\t\t\t';
		// get_queried_object_id()
		const main = wp.globals.wp_query;
		if (main) await get_queried_object(wp, main);
		const queried = main?.queried_object_id ?? 0;
		for (const recent_post of posts) {
			const post_title = get_the_title(recent_post);
			const item_title = post_title !== '' ? post_title : '(no title)';
			const aria_current = queried === recent_post.ID ? ' aria-current="page"' : '';
			out += `\t\t\t\t\t\t\t\t<li>\n\t\t\t\t\t<a href="${get_permalink(wp, recent_post)}"${aria_current}>${item_title}</a>\n\t\t\t\t\t`;
			if (show_date) out += `\t\t\t\t\t\t<span class="post-date">${get_the_date(wp, '', recent_post)}</span>\n\t\t\t\t\t`;
			out += '\t\t\t\t</li>\n\t\t\t';
		}
		out += '\t\t</ul>\n\n\t\t';
		if (format === 'html5') out += '</nav>';
		return out + args.after_widget;
	},
	// @ports wp-includes/widgets/class-wp-widget-recent-posts.php WP_Widget_Recent_Posts::update 7.2
	async update(_wp, new_instance, old_instance) {
		return {
			...old_instance, title: sanitize_text_field(String(new_instance.title ?? '')), number: Math.trunc(Number.parseInt(String(new_instance.number ?? ''), 10) || 0),
			show_date: new_instance.show_date !== undefined && new_instance.show_date !== null ? !!new_instance.show_date && new_instance.show_date !== '0' : false,
		};
	},
	// @ports wp-includes/widgets/class-wp-widget-recent-posts.php WP_Widget_Recent_Posts::form 7.2
	form(field, instance) {
		const title = instance.title !== undefined && instance.title !== null ? esc_attr(String(instance.title)) : '';
		const number = instance.number !== undefined && instance.number !== null ? absint(instance.number) : 5;
		const show_date = instance.show_date !== undefined && instance.show_date !== null ? !!instance.show_date && instance.show_date !== '0' : false;
		// (PHP drops the newline after the ?>)
		return `		<p>
			<label for="${field('title').id}">Title:</label>
			<input class="widefat" id="${field('title').id}" name="${field('title').name}" type="text" value="${title}" />
		</p>

		<p>
			<label for="${field('number').id}">Number of posts to show:</label>
			<input class="tiny-text" id="${field('number').id}" name="${field('number').name}" type="number" step="1" min="1" value="${number}" size="3" />
		</p>

		<p>
			<input class="checkbox" type="checkbox"${checked(show_date)} id="${field('show_date').id}" name="${field('show_date').name}" />
			<label for="${field('show_date').id}">Display post date?</label>
		</p>
		`;
	},
};
