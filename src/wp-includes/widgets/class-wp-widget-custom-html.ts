// ← wp-includes/widgets/class-wp-widget-custom-html.php: WP_Widget_Custom_HTML, a title and HTML as it is.
import type { WP } from '../../wp-settings';
import type { WidgetImpl } from '../widgets';
import { widget_title } from '../class-wp-widget';
import { esc_attr } from '../../html';
import { esc_textarea, sanitize_text_field } from '../formatting';
import { apply_filters } from '../plugin';
import { current_user_can } from '../capabilities';
import { wp_kses_post } from '../kses';
import { get_queried_object, type Post } from '../class-wp-query';

const default_instance = { title: '', content: '' };

export const WP_Widget_Custom_HTML: WidgetImpl = {
	// @ports wp-includes/widgets/class-wp-widget-custom-html.php WP_Widget_Custom_HTML::widget 7.2 (the widget_title filters: WordPress's
	// own; widget_text: balanceTags, which changes nothing unless the use_balanceTags option is on; no gallery shortcode filter)
	async widget(wp: WP, args, given) {
		// Override global $post so filters (and shortcodes) apply in a consistent context.
		const original_post = wp.globals.post;
		const q = wp.globals.wp_query;
		wp.globals.post = q?.is_singular ? (await get_queried_object(wp, q)) as Post | null : null;
		const instance = { ...default_instance, ...given };
		const title = widget_title(String(instance.title ?? ''));
		if (wp.options.get('use_balanceTags') === '1') throw new Error('The use_balanceTags option (balanceTags on widget_text) is not ported yet.');
		let content: string;
		try {
			// Prepare instance data that looks like a normal Text widget.
			const { content: text, ...rest } = instance;
			content = await apply_filters(wp, 'widget_text', String(instance.content ?? ''), { ...rest, text: text ?? '', filter: false, visual: false });
			content = await apply_filters(wp, 'widget_custom_html_content', content, instance);
		} finally {
			// Restore post global.
			wp.globals.post = original_post;
		}
		// Inject the Text widget's container class name alongside this widget's class name for theme styling compatibility.
		let out = args.before_widget.replace(/(?<=\sclass=["'])/, 'widget_text ');
		if (title) out += (args.before_title ?? '') + title + (args.after_title ?? '');
		out += '<div class="textwidget custom-html-widget">'; // The textwidget class is for theme styling compatibility.
		out += content;
		out += '</div>';
		return out + args.after_widget;
	},
	// @ports wp-includes/widgets/class-wp-widget-custom-html.php WP_Widget_Custom_HTML::update 7.2
	async update(wp, new_instance, old_instance) {
		const content = new_instance.content ?? null; // (missing: null, as PHP reads it)
		return {
			...default_instance, ...old_instance, title: sanitize_text_field(String(new_instance.title ?? '')),
			content: (await current_user_can(wp, 'unfiltered_html')) ? content : wp_kses_post(String(content ?? '')),
		};
	},
	// @ports wp-includes/widgets/class-wp-widget-custom-html.php WP_Widget_Custom_HTML::form 7.2
	form(field, given) {
		const instance = { ...default_instance, ...given };
		return `\t\t<input id="${field('title').id}" name="${field('title').name}" class="title sync-input" type="hidden" value="${esc_attr(String(instance.title ?? ''))}" />
		<textarea id="${field('content').id}" name="${field('content').name}" class="content sync-input" hidden>${esc_textarea(String(instance.content ?? ''))}</textarea>
		`;
	},
};
