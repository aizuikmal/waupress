// ← wp-content/themes/Divi/includes/widgets/widget-about.php: AboutMeWidget, an image and a text about the author.
import type { WP } from '../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../html';
import { port_widget } from '../../../../../wp-includes/widgets';
import { widget_title } from '../../../../../wp-includes/class-wp-widget';
import { current_user_can } from '../../../../../wp-includes/capabilities';
import { esc_textarea, esc_url, sanitize_text_field } from '../../../../../wp-includes/formatting';
import { wp_kses_post } from '../../../../../wp-includes/kses';

port_widget('aboutmewidget', {
	// @ports wp-content/themes/Divi/includes/widgets/widget-about.php AboutMeWidget::widget 4.27.6 (no image: et_new_thumb_resize's
	// et_resize_image of one is not ported yet)
	async widget(_wp: WP, args, instance) {
		const title = widget_title(instance.title ? esc_html(String(instance.title)) : esc_html('About Me'));
		const imagePath = instance.imagePath ? esc_url(String(instance.imagePath ?? '')) : '';
		const aboutText = instance.aboutText ? String(instance.aboutText) : '';
		if (imagePath !== '') throw new Error("Divi's About Me widget with an image (et_new_thumb_resize: et_resize_image) is not ported yet.");
		let out = args.before_widget;
		if (title) out += (args.before_title ?? '') + title + (args.after_title ?? '');
		// et_new_thumb_resize( et_multisite_thumbnail( '' ), 74, 74, '', true ): no image, ''
		out += `		<div class="clearfix">
			<img src="" id="about-image" alt="" />
			${wp_kses_post(aboutText)}		</div>
	`;
		return out + args.after_widget;
	},
	// @ports wp-content/themes/Divi/includes/widgets/widget-about.php AboutMeWidget::update 4.27.6
	async update(wp, new_instance, old_instance) {
		// ($new_instance['aboutText'] missing: null, kept as it is for a user with unfiltered_html)
		const text = new_instance.aboutText ?? null;
		return {
			...old_instance, title: sanitize_text_field(String(new_instance.title ?? '')), imagePath: esc_url(String(new_instance.imagePath ?? '')),
			// stripslashes( wp_filter_post_kses( addslashes( … ) ) ): wp_kses_post
			aboutText: (await current_user_can(wp, 'unfiltered_html')) ? text : wp_kses_post(String(text ?? '')),
		};
	},
	// @ports wp-content/themes/Divi/includes/widgets/widget-about.php AboutMeWidget::form 4.27.6
	form(field, given) {
		//Defaults
		const instance = { title: esc_html('About Me'), imagePath: '', aboutText: '', ...given };
		return `<p><label for="${esc_attr(field('title').id)}">${esc_html('Title')}:</label><input class="widefat" id="${esc_attr(field('title').id)}" name="${esc_attr(field('title').name)}" type="text" value="${esc_attr(String(instance.title ?? ''))}" /></p>`
			+ `<p><label for="${esc_attr(field('imagePath').id)}">${esc_html('Image')}:</label><textarea cols="20" rows="2" class="widefat" id="${esc_attr(field('imagePath').id)}" name="${esc_attr(field('imagePath').name)}" >${esc_url(String(instance.imagePath ?? ''))}</textarea></p>`
			+ `<p><label for="${esc_attr(field('aboutText').id)}">${esc_html('Text')}:</label><textarea cols="20" rows="5" class="widefat" id="${esc_attr(field('aboutText').id)}" name="${esc_attr(field('aboutText').name)}" >${esc_textarea(String(instance.aboutText ?? ''))}</textarea></p>`;
	},
});
