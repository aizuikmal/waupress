// ← wp-includes/widgets/class-wp-widget-meta.php: WP_Widget_Meta, the log in / admin, feed and WordPress.org links.
import type { WP } from '../../wp-settings';
import type { WidgetImpl } from '../widgets';
import { widget_title } from '../class-wp-widget';
import { esc_attr } from '../../html';
import { esc_url, sanitize_text_field } from '../formatting';
import { current_theme_supports_html5, wp_loginout, wp_register } from '../general-template';
import { do_action } from '../plugin';

export const WP_Widget_Meta: WidgetImpl = {
	// @ports wp-includes/widgets/class-wp-widget-meta.php WP_Widget_Meta::widget 7.2 (the widget_title filters: WordPress's own; no navigation_widgets_format or
	// widget_meta_poweredby filters)
	async widget(wp: WP, args, instance) {
		const default_title = 'Meta';
		let title = widget_title(instance.title ? String(instance.title) : default_title);
		let out = args.before_widget;
		if (title) out += (args.before_title ?? '') + title + (args.after_title ?? '');
		const format = (await current_theme_supports_html5(wp, 'navigation-widgets')) ? 'html5' : 'xhtml';
		if (format === 'html5') {
			// The title may be filtered: Strip out HTML and make sure the aria-label is never empty.
			title = title.replace(/<[^>]*>/g, '').trim();
			out += `<nav aria-label="${esc_attr(title || default_title)}">`;
		}
		const home = (wp.options.get('home') ?? wp.siteurl).replace(/\/$/, '');
		const pretty = !!wp.options.get('permalink_structure');
		// get_bloginfo( 'rss2_url' ), get_bloginfo( 'comments_rss2_url' ): get_feed_link()
		const feed = pretty ? `${home}/feed/` : `${home}/?feed=rss2`, comments_feed = pretty ? `${home}/comments/feed/` : `${home}/?feed=comments-rss2`;
		// (PHP drops the newline after each ?>)
		out += `
		<ul>
			${await wp_register(wp)}			<li>${wp_loginout(wp)}</li>
			<li><a href="${esc_url(feed)}">Entries feed</a></li>
			<li><a href="${esc_url(comments_feed)}">Comments feed</a></li>

			<li><a href="${esc_url('https://wordpress.org/')}">WordPress.org</a></li>${await do_action(wp, 'wp_meta')}
		</ul>

		`;
		if (format === 'html5') out += '</nav>';
		return out + args.after_widget;
	},
	// @ports wp-includes/widgets/class-wp-widget-meta.php WP_Widget_Meta::update 7.2
	async update(_wp, new_instance, old_instance) {
		return { ...old_instance, title: sanitize_text_field(String(new_instance.title ?? '')) };
	},
	// @ports wp-includes/widgets/class-wp-widget-meta.php WP_Widget_Meta::form 7.2
	form(field, instance) {
		// (PHP drops the newline after the ?>)
		return `		<p>
			<label for="${field('title').id}">Title:</label>
			<input class="widefat" id="${field('title').id}" name="${field('title').name}" type="text" value="${esc_attr(String(instance.title ?? ''))}" />
		</p>
		`;
	},
};
