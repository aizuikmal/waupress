// ← wp-content/themes/Divi/includes/widgets/widget-ads.php: AdvWidget, up to eight linked banner images.
import type { WP } from '../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../html';
import { port_widget, type Instance } from '../../../../../wp-includes/widgets';
import { widget_title } from '../../../../../wp-includes/class-wp-widget';
import { esc_url } from '../../../../../wp-includes/formatting';
import { checked } from '../../../../../wp-includes/general-template';

const NUMBERS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];
const FIELDS = ['Path', 'Url', 'Title', 'Alt'] as const;
const str = (v: unknown) => (v === undefined || v === null || v === false ? '' : v === true ? '1' : String(v));
const stripslashes = (s: string) => s.replace(/\\(.?)/g, (_m, c: string) => (c === '0' ? '\0' : c));

port_widget('advwidget', {
	// @ports wp-content/themes/Divi/includes/widgets/widget-ads.php AdvWidget::widget 4.27.6
	async widget(wp: WP, args, instance) {
		const title = widget_title(instance.title ? esc_html(str(instance.title)) : esc_html('Advertisement'));
		const use_relpath = instance.use_relpath !== undefined && instance.use_relpath !== null ? instance.use_relpath : false;
		const new_window = instance.new_window !== undefined && instance.new_window !== null ? instance.new_window : false;
		const truthy = (v: unknown) => !(v === false || v === 0 || v === '' || v === '0');
		let out = args.before_widget;
		if (title) out += (args.before_title ?? '') + title + (args.after_title ?? '');
		out += '<div class="adwrap">\n';
		for (const n of NUMBERS) {
			const path = str(instance[`banner${n}Path`]), url = str(instance[`banner${n}Url`]);
			const banner_title = str(instance[`banner${n}Title`]) || 'advertisement', alt = str(instance[`banner${n}Alt`]) || 'advertisement';
			if (path === '') continue;
			const src = truthy(use_relpath) ? `${esc_url(wp.options.get('home') ?? wp.siteurl)}${`/${esc_attr(path)}`}` : esc_attr(path);
			out += `	<a href="${esc_url(url)}" ${truthy(new_window) ? 'target="_blank"' : ''}><img src="${src}" alt="${esc_attr(alt)}" title="${esc_attr(banner_title)}" /></a>\n`;
		}
		out += '</div>\n';
		return out + args.after_widget;
	},
	// @ports wp-content/themes/Divi/includes/widgets/widget-ads.php AdvWidget::update 4.27.6
	async update(_wp, new_instance, old_instance) {
		const instance: Instance = { ...old_instance, title: stripslashes(str(new_instance.title)), use_relpath: 0, new_window: 0 };
		if (new_instance.use_relpath !== undefined && new_instance.use_relpath !== null) instance.use_relpath = 1;
		if (new_instance.new_window !== undefined && new_instance.new_window !== null) instance.new_window = 1;
		for (const n of NUMBERS) {
			instance[`banner${n}Path`] = esc_attr(str(new_instance[`banner${n}Path`]));
			instance[`banner${n}Url`] = esc_url(str(new_instance[`banner${n}Url`]));
			instance[`banner${n}Title`] = esc_attr(str(new_instance[`banner${n}Title`]));
			instance[`banner${n}Alt`] = esc_attr(str(new_instance[`banner${n}Alt`]));
		}
		return instance;
	},
	// @ports wp-content/themes/Divi/includes/widgets/widget-ads.php AdvWidget::form 4.27.6
	form(field, given) {
		//Defaults
		const instance: Instance = { title: 'Advertisement', use_relpath: false, new_window: true };
		for (const n of NUMBERS) for (const f of FIELDS) instance[`banner${n}${f}`] = '';
		Object.assign(instance, given);
		const attr = (name: string) => ({ id: esc_attr(field(name).id), name: esc_attr(field(name).name) });
		let out = `<p><label for="${attr('title').id}">${esc_html('Title')}:</label><input class="widefat" id="${attr('title').id}" name="${attr('title').name}" type="text" value="${esc_html(str(instance.title))}" /></p>`;
		// (PHP drops the newline after the ?>)
		out += `
		<input class="checkbox" type="checkbox" ${checked(instance.use_relpath, true)} id="${attr('use_relpath').id}" name="${attr('use_relpath').name}" />
		<label for="${attr('use_relpath').id}">${esc_html('Use Relative Image Paths')}</label><br />
		<input class="checkbox" type="checkbox" ${checked(instance.new_window, true)} id="${attr('new_window').id}" name="${attr('new_window').name}" />
		<label for="${attr('new_window').id}">${esc_html('Open in a new window')}</label><br /><br />

		`;
		NUMBERS.forEach((n, i) => {
			// (the eighth banner's values are escaped once more first)
			const value = (f: string) => (i === 7 ? (f === 'Url' ? esc_url(str(instance[`banner${n}${f}`])) : esc_attr(str(instance[`banner${n}${f}`]))) : str(instance[`banner${n}${f}`]));
			for (const [f, label] of [['Path', 'Image'], ['Url', 'Url'], ['Title', 'Title'], ['Alt', 'Alt']] as const) {
				const a = attr(`banner${n}${f}`);
				out += `<p><label for="${a.id}">${esc_html('Banner')} #${i + 1} ${esc_html(label)}:</label><input class="widefat" id="${a.id}" name="${a.name}" type="text" value="${f === 'Url' ? esc_url(value(f)) : esc_attr(value(f))}" /></p>`;
			}
		});
		return `${out}<p><small>${esc_html("If you don't want to display some banners - leave approptiate fields blank")}.</small></p>`;
	},
});
