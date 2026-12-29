// ← wp-includes/widgets/class-wp-widget-tag-cloud.php: WP_Widget_Tag_Cloud, a taxonomy's most used terms in sizes by use.
import type { WP } from '../../wp-settings';
import type { Instance, WidgetImpl } from '../widgets';
import { php_empty, widget_title } from '../class-wp-widget';
import { esc_attr, esc_html } from '../../html';
import { sanitize_text_field } from '../formatting';
import { checked, current_theme_supports_html5, selected } from '../general-template';
import { wp_tag_cloud } from '../category-template';
import { get_taxonomy, theme_taxonomies } from '../taxonomy';

// @ports wp-includes/widgets/class-wp-widget-tag-cloud.php WP_Widget_Tag_Cloud::_get_current_taxonomy 7.2
const _get_current_taxonomy = (wp: WP, instance: Instance) => (!php_empty(instance.taxonomy) && get_taxonomy(wp, String(instance.taxonomy)) ? String(instance.taxonomy) : 'post_tag');

// get_taxonomies( array( 'show_tagcloud' => true ), 'object' ): WordPress's (category, post_tag, link_category: show_tagcloud
// follows show_ui) and the active theme's, in registration order: name => label. (Divi registers its Library's taxonomies,
// ET_Core_Post_Object::register_all, before et_pb_register_posttypes' project ones.)
function tagcloud_taxonomies(wp: WP): [string, string][] {
	const out: [string, string][] = [['category', 'Categories'], ['post_tag', 'Tags'], ['link_category', 'Link Categories']];
	const library_first = (t: { object_type: string[] }) => (t.object_type.includes('et_pb_layout') ? 0 : 1);
	for (const t of [...theme_taxonomies(wp)].sort((a, b) => library_first(a) - library_first(b))) {
		const full = get_taxonomy(wp, t.name)!;
		if ((t as { show_tagcloud?: boolean }).show_tagcloud ?? full.show_ui) out.push([t.name, full.labels.name]);
	}
	return out;
}

export const WP_Widget_Tag_Cloud: WidgetImpl = {
	// @ports wp-includes/widgets/class-wp-widget-tag-cloud.php WP_Widget_Tag_Cloud::widget 7.2 (the widget_title filters: WordPress's
	// own; no widget_tag_cloud_args or navigation_widgets_format filters)
	async widget(wp: WP, args, instance) {
		const current_taxonomy = _get_current_taxonomy(wp, instance);
		let title = !php_empty(instance.title) ? String(instance.title) : current_taxonomy === 'post_tag' ? 'Tags' : get_taxonomy(wp, current_taxonomy)!.labels.name;
		const default_title = title;
		const tag_cloud = await wp_tag_cloud(wp, { taxonomy: current_taxonomy, show_count: !php_empty(instance.count) });
		if (!tag_cloud) return '';
		title = widget_title(title);
		let out = args.before_widget;
		if (title) out += (args.before_title ?? '') + title + (args.after_title ?? '');
		const format = (await current_theme_supports_html5(wp, 'navigation-widgets')) ? 'html5' : 'xhtml';
		if (format === 'html5') {
			// The title may be filtered: Strip out HTML and make sure the aria-label is never empty.
			title = title.replace(/<[^>]*>/g, '').trim();
			out += `<nav aria-label="${esc_attr(title || default_title)}">`;
		}
		out += `<div class="tagcloud">${tag_cloud}</div>\n`;
		if (format === 'html5') out += '</nav>';
		return out + args.after_widget;
	},
	// @ports wp-includes/widgets/class-wp-widget-tag-cloud.php WP_Widget_Tag_Cloud::update 7.2
	async update(_wp, new_instance) {
		return {
			title: sanitize_text_field(String(new_instance.title ?? '')), count: php_empty(new_instance.count) ? 0 : 1,
			taxonomy: String(new_instance.taxonomy ?? '').replace(/\\(.?)/g, '$1'), // stripslashes()
		};
	},
	// @ports wp-includes/widgets/class-wp-widget-tag-cloud.php WP_Widget_Tag_Cloud::form 7.2
	form(field, instance, wp) {
		const title = !php_empty(instance.title) ? String(instance.title) : '';
		const count = instance.count !== undefined && instance.count !== null ? !php_empty(instance.count) : false;
		const taxonomies = tagcloud_taxonomies(wp);
		const current_taxonomy = _get_current_taxonomy(wp, instance);
		// (PHP drops the newline after each ?>)
		let out = `\t\t<p>
			<label for="${field('title').id}">Title:</label>
			<input type="text" class="widefat" id="${field('title').id}" name="${field('title').name}" value="${esc_attr(title)}" />
		</p>
		`;
		if (taxonomies.length === 0) {
			out += `\t\t\t\t<input type="hidden" id="${field('taxonomy').id}" name="${field('taxonomy').name}" value="" />
				<p>
					The tag cloud will not be displayed since there are no taxonomies that support the tag cloud widget.				</p>
				`;
		} else if (taxonomies.length === 1) {
			out += `\t\t\t\t<input type="hidden" id="${field('taxonomy').id}" name="${field('taxonomy').name}" value="${esc_attr(taxonomies[0][0])}" />
				`;
		} else {
			out += `\t\t\t\t<p>
					<label for="${field('taxonomy').id}">Taxonomy:</label>
					<select class="widefat" id="${field('taxonomy').id}" name="${field('taxonomy').name}">
					`;
			for (const [taxonomy, label] of taxonomies) {
				out += `\t\t\t\t\t\t<option value="${esc_attr(taxonomy)}" ${selected(taxonomy, current_taxonomy)}>\n\t\t\t\t\t\t\t${esc_html(label)}\t\t\t\t\t\t</option>\n\t\t\t\t\t`;
			}
			out += `\t\t\t\t\t</select>
				</p>
				`;
		}
		if (taxonomies.length > 0) {
			out += `\t\t\t<p>
				<input type="checkbox" class="checkbox" id="${field('count').id}" name="${field('count').name}" ${checked(count, true)} />
				<label for="${field('count').id}">Show tag counts</label>
			</p>
			`;
		}
		return out;
	},
};
