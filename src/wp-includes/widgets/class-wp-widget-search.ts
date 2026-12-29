// ← wp-includes/widgets/class-wp-widget-search.php: WP_Widget_Search, a search form.
import type { WP } from '../../wp-settings';
import type { WidgetImpl } from '../widgets';
import { widget_title } from '../class-wp-widget';
import { esc_attr } from '../../html';
import { sanitize_text_field } from '../formatting';
import { get_search_form } from '../general-template';

export const WP_Widget_Search: WidgetImpl = {
	// @ports wp-includes/widgets/class-wp-widget-search.php WP_Widget_Search::widget 7.2 (the widget_title filters: WordPress's own)
	async widget(wp: WP, args, instance) {
		const title = widget_title(instance.title ? String(instance.title) : '');
		let out = args.before_widget;
		if (title) out += (args.before_title ?? '') + title + (args.after_title ?? '');
		// Use active theme search form if it exists.
		out += await get_search_form(wp);
		return out + args.after_widget;
	},
	// @ports wp-includes/widgets/class-wp-widget-search.php WP_Widget_Search::form 7.2
	form(field, instance) {
		const title = String(instance.title ?? '');
		// (PHP drops the newline after the ?>)
		return `		<p>
			<label for="${field('title').id}">Title:</label>
			<input class="widefat" id="${field('title').id}" name="${field('title').name}" type="text" value="${esc_attr(title)}" />
		</p>
		`;
	},
	// @ports wp-includes/widgets/class-wp-widget-search.php WP_Widget_Search::update 7.2
	async update(_wp, new_instance, old_instance) {
		return { ...old_instance, title: sanitize_text_field(String(new_instance.title ?? '')) };
	},
};
