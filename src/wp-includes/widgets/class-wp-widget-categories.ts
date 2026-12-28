// ← wp-includes/widgets/class-wp-widget-categories.php: WP_Widget_Categories, the post categories as a list (the dropdown is
// not ported yet).
import type { WP } from '../../wp-settings';
import type { Instance, WidgetImpl } from '../widgets';
import { esc_attr } from '../../html';
import { sanitize_text_field } from '../formatting';
import { checked, current_theme_supports_html5 } from '../general-template';
import { wp_list_categories } from '../category-template';
import { php_empty, widget_title } from '../class-wp-widget';

export const WP_Widget_Categories: WidgetImpl = {
	// @ports wp-includes/widgets/class-wp-widget-categories.php WP_Widget_Categories::widget 7.2 (the list; the widget_title filters: WordPress's own; no
	// widget_categories_args or navigation_widgets_format filters)
	async widget(wp: WP, args, instance) {
		const default_title = 'Categories';
		let title = widget_title(instance.title ? String(instance.title) : default_title);
		const count = !php_empty(instance.count);
		const hierarchical = !php_empty(instance.hierarchical);
		if (!php_empty(instance.dropdown)) throw new Error("The Categories widget's dropdown (wp_dropdown_categories) is not ported yet.");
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
				${(await wp_list_categories(wp, { orderby: 'name', show_count: count, hierarchical, title_li: '' })) || ''}			</ul>

			`;
		if (format === 'html5') out += '</nav>';
		return out + args.after_widget;
	},
	// @ports wp-includes/widgets/class-wp-widget-categories.php WP_Widget_Categories::update 7.2
	async update(_wp, new_instance, old_instance) {
		return {
			...old_instance, title: sanitize_text_field(String(new_instance.title ?? '')), count: php_empty(new_instance.count) ? 0 : 1,
			hierarchical: php_empty(new_instance.hierarchical) ? 0 : 1, dropdown: php_empty(new_instance.dropdown) ? 0 : 1,
		};
	},
	// @ports wp-includes/widgets/class-wp-widget-categories.php WP_Widget_Categories::form 7.2
	form(field, given) {
		// Defaults.
		const instance: Instance = { title: '', ...given };
		const bool = (v: unknown) => v !== undefined && v !== null && !php_empty(v);
		// (PHP drops the newline after the ?>)
		return `		<p>
			<label for="${field('title').id}">Title:</label>
			<input class="widefat" id="${field('title').id}" name="${field('title').name}" type="text" value="${esc_attr(String(instance.title ?? ''))}" />
		</p>

		<p>
			<input type="checkbox" class="checkbox" id="${field('dropdown').id}" name="${field('dropdown').name}"${checked(bool(instance.dropdown))} />
			<label for="${field('dropdown').id}">Display as dropdown</label>
			<br />

			<input type="checkbox" class="checkbox" id="${field('count').id}" name="${field('count').name}"${checked(bool(instance.count))} />
			<label for="${field('count').id}">Show post counts</label>
			<br />

			<input type="checkbox" class="checkbox" id="${field('hierarchical').id}" name="${field('hierarchical').name}"${checked(bool(instance.hierarchical))} />
			<label for="${field('hierarchical').id}">Show hierarchy</label>
		</p>
		`;
	},
};
