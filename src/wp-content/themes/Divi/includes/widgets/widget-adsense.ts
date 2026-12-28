// ← wp-content/themes/Divi/includes/widgets/widget-adsense.php: AdsenseWidget, an ad code in a box.
import type { WP } from '../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../html';
import { port_widget } from '../../../../../wp-includes/widgets';
import { widget_title } from '../../../../../wp-includes/class-wp-widget';
import { current_user_can } from '../../../../../wp-includes/capabilities';
import { esc_textarea, sanitize_text_field } from '../../../../../wp-includes/formatting';
import { wp_kses_post } from '../../../../../wp-includes/kses';

port_widget('adsensewidget', {
	// @ports wp-content/themes/Divi/includes/widgets/widget-adsense.php AdsenseWidget::widget 4.27.6
	async widget(_wp: WP, args, instance) {
		const title = widget_title(instance.title ? esc_html(String(instance.title)) : esc_html('Adsense'));
		const adsenseCode = instance.adsenseCode ? String(instance.adsenseCode) : '';
		let out = args.before_widget;
		if (title) out += (args.before_title ?? '') + title + (args.after_title ?? '');
		out += `		<div style="overflow: hidden;">
			${adsenseCode}			<div class="clearfix"></div>
		</div>
	`;
		return out + args.after_widget;
	},
	// @ports wp-content/themes/Divi/includes/widgets/widget-adsense.php AdsenseWidget::update 4.27.6
	async update(wp, new_instance, old_instance) {
		// ($new_instance['adsenseCode'] missing: null, kept as it is for a user with unfiltered_html)
		const code = new_instance.adsenseCode ?? null;
		// stripslashes( wp_filter_post_kses( addslashes( … ) ) ): wp_kses_post
		return { ...old_instance, title: sanitize_text_field(String(new_instance.title ?? '')), adsenseCode: (await current_user_can(wp, 'unfiltered_html')) ? code : wp_kses_post(String(code ?? '')) };
	},
	// @ports wp-content/themes/Divi/includes/widgets/widget-adsense.php AdsenseWidget::form 4.27.6
	form(field, given) {
		//Defaults
		const instance = { title: esc_html('Adsense'), adsenseCode: '', ...given };
		return `<p><label for="${esc_attr(field('title').id)}">${esc_html('Title')}:</label><input class="widefat" id="${esc_attr(field('title').id)}" name="${esc_attr(field('title').name)}" type="text" value="${esc_attr(String(instance.title ?? ''))}" /></p>`
			+ `<p><label for="${esc_attr(field('adsenseCode').id)}">${esc_html('Adsense Code')}:</label><textarea cols="20" rows="12" class="widefat" id="${esc_attr(field('adsenseCode').id)}" name="${esc_attr(field('adsenseCode').name)}" >${esc_textarea(String(instance.adsenseCode ?? ''))}</textarea></p>`;
	},
});
