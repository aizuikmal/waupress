// ← wp-includes/widgets/class-wp-widget-calendar.php: WP_Widget_Calendar, the month's calendar of posts.
import type { WP } from '../../wp-settings';
import type { WidgetImpl } from '../widgets';
import { widget_title } from '../class-wp-widget';
import { esc_attr } from '../../html';
import { sanitize_text_field } from '../formatting';
import { get_calendar } from '../general-template';

// WP_Widget_Calendar::$instance: the first calendar on a page gets the id calendar_wrap.
const instances = new WeakMap<WP, number>();

export const WP_Widget_Calendar: WidgetImpl = {
	// @ports wp-includes/widgets/class-wp-widget-calendar.php WP_Widget_Calendar::widget 7.2 (the widget_title filters: WordPress's own)
	async widget(wp: WP, args, instance) {
		const title = widget_title(instance.title ? String(instance.title) : '');
		let out = args.before_widget;
		if (title) out += (args.before_title ?? '') + title + (args.after_title ?? '');
		const n = instances.get(wp) ?? 0;
		out += n === 0 ? '<div id="calendar_wrap" class="calendar_wrap">' : '<div class="calendar_wrap">';
		out += (await get_calendar(wp)) ?? '';
		out += '</div>';
		instances.set(wp, n + 1);
		return out + args.after_widget;
	},
	// @ports wp-includes/widgets/class-wp-widget-calendar.php WP_Widget_Calendar::update 7.2
	async update(_wp, new_instance, old_instance) {
		return { ...old_instance, title: sanitize_text_field(String(new_instance.title ?? '')) };
	},
	// @ports wp-includes/widgets/class-wp-widget-calendar.php WP_Widget_Calendar::form 7.2
	form(field, instance) {
		const title = String(instance.title ?? '');
		return `\t\t<p>
			<label for="${field('title').id}">Title:</label>
			<input class="widefat" id="${field('title').id}" name="${field('title').name}" type="text" value="${esc_attr(title)}" />
		</p>
		`;
	},
};
