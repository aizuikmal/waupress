// ← wp-includes/widgets/class-wp-widget-text.php: WP_Widget_Text, a title and text (legacy, or made in the visual editor).
import type { WP } from '../../wp-settings';
import type { Instance, WidgetImpl } from '../widgets';
import { php_empty, widget_title } from '../class-wp-widget';
import { esc_attr } from '../../html';
import { esc_textarea, sanitize_text_field, wpautop, wptexturize } from '../formatting';
import { checked } from '../general-template';
import { add_filter, apply_filters } from '../plugin';
import { do_shortcode, shortcode_tag_names, shortcode_unautop } from '../shortcodes';
import { capital_P_dangit } from '../post-template';
import { current_user_can } from '../capabilities';
import { wp_kses_post } from '../kses';
import { wp_get_admin_notice } from '../functions';
import { get_queried_object, type Post } from '../class-wp-query';

// default-filters.php: widget_text_content (no convert_smilies, as the_content here; wp_replace_insecure_home_url changes
// nothing on a site whose home is not https)
add_filter('widget_text_content', 'wptexturize', (wp: WP, text: string) => wptexturize(text, shortcode_tag_names(wp)), 10);
add_filter('widget_text_content', 'wpautop', (_wp: WP, text: string) => wpautop(text), 10);
add_filter('widget_text_content', 'shortcode_unautop', (wp: WP, text: string) => shortcode_unautop(wp, text), 10);
add_filter('widget_text_content', 'capital_P_dangit', (_wp: WP, text: string) => capital_P_dangit(text), 11);
add_filter('widget_text_content', 'do_shortcode', (wp: WP, text: string) => do_shortcode(wp, text), 11);
add_filter('widget_text_content', 'wp_filter_content_tags', async (wp: WP, text: string) => (await import('../media')).wp_filter_content_tags(wp, text, 'widget_text_content'), 12);

// @ports wp-includes/widgets/class-wp-widget-text.php WP_Widget_Text::inject_video_max_width_style 7.2
const inject_video_max_width_style = (html: string) => html.replace(/\sheight="\d+"/g, '').replace(/\swidth="\d+"/g, '').replace(/(?<=width:)\s*\d+px(?=;?)/g, '100%');

// @ports wp-includes/widgets/class-wp-widget-text.php WP_Widget_Text::is_legacy_instance 7.2 (the DOMDocument sniff of the
// text's elements is not ported yet)
function is_legacy_instance(instance: Instance): boolean {
	// Legacy mode when not in visual mode.
	if (instance.visual !== undefined && instance.visual !== null) return php_empty(instance.visual);
	// Or, the widget has been added/updated in 4.8.0 then filter prop is 'content' and it is no longer legacy.
	if (instance.filter === 'content') return false;
	// If the text is empty, then nothing is preventing migration to TinyMCE.
	if (php_empty(instance.text)) return false;
	const text = String(instance.text);
	const wpautop = !php_empty(instance.filter);
	const has_line_breaks = text.trim().includes('\n');
	// If auto-paragraphs are not enabled and there are line breaks, then ensure legacy mode.
	if (!wpautop && has_line_breaks) return true;
	// If an HTML comment is present, assume legacy mode.
	if (text.includes('<!--')) return true;
	throw new Error("The Text widget's legacy check of its HTML (WP_Widget_Text::is_legacy_instance, DOMDocument) is not ported yet.");
}

export const WP_Widget_Text: WidgetImpl = {
	// @ports wp-includes/widgets/class-wp-widget-text.php WP_Widget_Text::widget 7.2 (the widget_title filters: WordPress's own;
	// widget_text: balanceTags, which changes nothing unless the use_balanceTags option is on; no gallery shortcode filter)
	async widget(wp: WP, args, given) {
		const instance = { ...given };
		const title = widget_title(instance.title ? String(instance.title) : '');
		let text = instance.text ? String(instance.text) : '';
		let is_visual_text_widget = !php_empty(instance.visual) && !php_empty(instance.filter);
		// In 4.8.0 only, visual Text widgets get filter=content, without visual prop; upgrade instance props just-in-time.
		if (!is_visual_text_widget) is_visual_text_widget = instance.filter === 'content';
		if (is_visual_text_widget) { instance.filter = true; instance.visual = true; }
		if (wp.options.get('use_balanceTags') === '1') throw new Error('The use_balanceTags option (balanceTags on widget_text) is not ported yet.');
		// Override global $post so filters (and shortcodes) apply in a consistent context.
		const original_post = wp.globals.post;
		const q = wp.globals.wp_query;
		wp.globals.post = q?.is_singular ? (await get_queried_object(wp, q)) as Post | null : null;
		try {
			text = await apply_filters(wp, 'widget_text', text, instance);
			if (is_visual_text_widget) text = await apply_filters(wp, 'widget_text_content', text, instance);
			// Now in legacy mode, add paragraphs and line breaks when checkbox is checked.
			else if (!php_empty(instance.filter)) text = wpautop(text);
		} finally {
			// Restore post global.
			wp.globals.post = original_post;
		}
		let out = args.before_widget;
		if (title) out += (args.before_title ?? '') + title + (args.after_title ?? '');
		text = text.replace(/<(video|iframe|object|embed)\s[^>]*>/gi, inject_video_max_width_style);
		out += `			<div class="textwidget">${text}</div>
		`;
		return out + args.after_widget;
	},
	// @ports wp-includes/widgets/class-wp-widget-text.php WP_Widget_Text::update 7.2
	async update(wp, given, old_instance) {
		const new_instance: Instance = { title: '', text: '', filter: false, visual: null, ...given };
		const instance: Instance = { ...old_instance };
		instance.title = sanitize_text_field(String(new_instance.title ?? ''));
		instance.text = (await current_user_can(wp, 'unfiltered_html')) ? new_instance.text : wp_kses_post(String(new_instance.text ?? ''));
		instance.filter = !php_empty(new_instance.filter);
		// Upgrade 4.8.0 format.
		if (old_instance.filter === 'content') instance.visual = true;
		if (new_instance.filter === 'content') instance.visual = true;
		if (new_instance.visual !== undefined && new_instance.visual !== null) instance.visual = !php_empty(new_instance.visual);
		// Filter is always true in visual mode.
		if (!php_empty(instance.visual)) instance.filter = true;
		return instance;
	},
	// @ports wp-includes/widgets/class-wp-widget-text.php WP_Widget_Text::form 7.2 (the_editor_content: format_for_editor, as
	// user_can_richedit() has it for the browsers the admin supports)
	async form(field, given, wp) {
		const instance: Instance = { title: '', text: '', ...given };
		const f = (name: string) => field(name);
		if (!is_legacy_instance(instance)) {
			const { user_can_richedit } = await import('../../wp-admin/edit-form-blocks');
			const { get_user_meta } = await import('../user');
			let text = String(instance.text ?? '');
			// format_for_editor(): htmlspecialchars( ENT_NOQUOTES )
			if (user_can_richedit(wp, String(await get_user_meta(wp.db, wp.user?.ID ?? 0, 'rich_editing'))) && text) text = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
			// Prevent premature closing of textarea in case format_for_editor() didn't apply or the_editor_content filter did a wrong thing.
			const escaped_text = text.replace(/<\/textarea/gi, '&lt;/textarea');
			// (PHP drops the newline after each ?>)
			return `\t\t\t\t\t\t\t\t<input id="${f('title').id}" name="${f('title').name}" class="title sync-input" type="hidden" value="${esc_attr(String(instance.title ?? ''))}">
			<textarea id="${f('text').id}" name="${f('text').name}" class="text sync-input" hidden>${escaped_text}</textarea>
			<input id="${f('filter').id}" name="${f('filter').name}" class="filter sync-input" type="hidden" value="on">
			<input id="${f('visual').id}" name="${f('visual').name}" class="visual sync-input" type="hidden" value="on">
		`;
		}
		const widget_info_message = instance.visual === undefined || instance.visual === null
			? 'This widget may contain code that may work better in the &#8220;Custom HTML&#8221; widget. How about trying that widget instead?'
			: 'This widget may have contained code that may work better in the &#8220;Custom HTML&#8221; widget. If you have not yet, how about trying that widget instead?';
		return `\t\t\t\t\t<input id="${f('visual').id}" name="${f('visual').name}" class="visual" type="hidden" value="">
			<p>
				<label for="${f('title').id}">Title:</label>
				<input class="widefat" id="${f('title').id}" name="${f('title').name}" type="text" value="${esc_attr(String(instance.title ?? ''))}" />
			</p>
			${wp_get_admin_notice(widget_info_message, { type: 'info', additional_classes: ['notice-alt', 'inline'] })}			<p>
				<label for="${f('text').id}">Content:</label>
				<textarea class="widefat" rows="16" cols="20" id="${f('text').id}" name="${f('text').name}">${esc_textarea(String(instance.text ?? ''))}</textarea>
			</p>
			<p>
				<input id="${f('filter').id}" name="${f('filter').name}" type="checkbox"${checked(!php_empty(instance.filter))} />&nbsp;<label for="${f('filter').id}">Automatically add paragraphs</label>
			</p>
			`;
	},
};
