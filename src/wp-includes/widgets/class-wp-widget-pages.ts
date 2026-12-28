// ← wp-includes/widgets/class-wp-widget-pages.php: WP_Widget_Pages, the site's pages.
import type { WP } from '../../wp-settings';
import type { WidgetImpl } from '../widgets';
import { widget_title } from '../class-wp-widget';
import { esc_attr } from '../../html';
import { sanitize_text_field } from '../formatting';
import { current_theme_supports_html5, selected } from '../general-template';
import { wp_list_pages } from '../post-template';

export const WP_Widget_Pages: WidgetImpl = {
	// @ports wp-includes/widgets/class-wp-widget-pages.php WP_Widget_Pages::widget 7.2 (the widget_title filters: WordPress's own; no widget_pages_args or
	// navigation_widgets_format filters)
	async widget(wp: WP, args, instance) {
		const default_title = 'Pages';
		let title = widget_title(instance.title ? String(instance.title) : default_title);
		let sortby = instance.sortby ? String(instance.sortby) : 'menu_order';
		const exclude = instance.exclude ? String(instance.exclude) : '';
		if (sortby === 'menu_order') sortby = 'menu_order, post_title';
		// wp_parse_id_list( $exclude )
		const output = await wp_list_pages(wp, { title_li: '', sort_column: sortby, exclude: [...new Set(exclude.split(/[\s,]+/).map(v => Math.abs(Math.trunc(Number.parseInt(v, 10) || 0))))].filter(Boolean) });
		if (!output) return '';
		let out = args.before_widget;
		if (title) out += (args.before_title ?? '') + title + (args.after_title ?? '');
		const format = (await current_theme_supports_html5(wp, 'navigation-widgets')) ? 'html5' : 'xhtml';
		if (format === 'html5') {
			// The title may be filtered: Strip out HTML and make sure the aria-label is never empty.
			title = title.replace(/<[^>]*>/g, '').trim();
			out += `<nav aria-label="${esc_attr(title || default_title)}">`;
		}
		// (PHP drops the newline after each ?>)
		out += `
			<ul>
				${output}			</ul>

			`;
		if (format === 'html5') out += '</nav>';
		return out + args.after_widget;
	},
	// @ports wp-includes/widgets/class-wp-widget-pages.php WP_Widget_Pages::update 7.2
	async update(_wp, new_instance, old_instance) {
		const sortby = String(new_instance.sortby ?? '');
		return {
			...old_instance, title: sanitize_text_field(String(new_instance.title ?? '')),
			sortby: ['post_title', 'menu_order', 'ID'].includes(sortby) ? sortby : 'menu_order', exclude: sanitize_text_field(String(new_instance.exclude ?? '')),
		};
	},
	// @ports wp-includes/widgets/class-wp-widget-pages.php WP_Widget_Pages::form 7.2
	form(field, given) {
		// Defaults.
		const instance = { sortby: 'post_title', title: '', exclude: '', ...given };
		// (PHP drops the newline after the ?>)
		return `		<p>
			<label for="${esc_attr(field('title').id)}">Title:</label>
			<input class="widefat" id="${esc_attr(field('title').id)}" name="${esc_attr(field('title').name)}" type="text" value="${esc_attr(String(instance.title))}" />
		</p>

		<p>
			<label for="${esc_attr(field('sortby').id)}">Sort by:</label>
			<select name="${esc_attr(field('sortby').name)}" id="${esc_attr(field('sortby').id)}" class="widefat">
				<option value="post_title"${selected(instance.sortby, 'post_title')}>Page title</option>
				<option value="menu_order"${selected(instance.sortby, 'menu_order')}>Page order</option>
				<option value="ID"${selected(instance.sortby, 'ID')}>Page ID</option>
			</select>
		</p>

		<p>
			<label for="${esc_attr(field('exclude').id)}">Exclude:</label>
			<input type="text" value="${esc_attr(String(instance.exclude))}" name="${esc_attr(field('exclude').name)}" id="${esc_attr(field('exclude').id)}" class="widefat" />
			<br />
			<small>Page IDs, separated by commas.</small>
		</p>
		`;
	},
};
