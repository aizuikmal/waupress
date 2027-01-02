// ← wp-includes/widgets/class-wp-widget-media-gallery.php: WP_Widget_Media_Gallery, images from the media library as a
// [gallery].
import type { WP } from '../../wp-settings';
import type { Instance } from '../widgets';
import { sanitize_text_field } from '../formatting';
import { gallery_shortcode } from '../media';
import { wp_parse_id_list } from '../rest-api';
import { get_intermediate_image_sizes } from './class-wp-widget-media-image';
import { WP_Widget_Media, is_attachment, schema_defaults, type InstanceSchema } from './class-wp-widget-media';

// @ports wp-includes/widgets/class-wp-widget-media-gallery.php WP_Widget_Media_Gallery::get_instance_schema 7.2 (no
// widget_media_gallery_instance_schema filters)
const get_instance_schema = (wp: WP): InstanceSchema => ({
	title: { type: 'string', default: '', sanitize_callback: (_wp, v) => sanitize_text_field(String(v)), description: 'Title for the widget', should_preview_update: false },
	ids: { type: 'array', items: { type: 'integer' }, default: [], sanitize_callback: (_wp, v) => wp_parse_id_list(v) },
	columns: { type: 'integer', default: 3, minimum: 1, maximum: 9 },
	size: { type: 'string', enum: [...get_intermediate_image_sizes(wp), 'full', 'custom'], default: 'thumbnail' },
	link_type: { type: 'string', enum: ['post', 'file', 'none'], default: 'post', media_prop: 'link', should_preview_update: false },
	orderby_random: { type: 'boolean', default: false, media_prop: '_orderbyRandom', should_preview_update: false },
});

// A shortcode attribute as PHP's (string) makes it (an array of ids: "Array", as in PHP 8 it warns and prints that).
const att = (v: unknown) => (Array.isArray(v) ? 'Array' : v === true ? '1' : v === false || v === null || v === undefined ? '' : String(v));

// @ports wp-includes/widgets/class-wp-widget-media-gallery.php WP_Widget_Media_Gallery::render_media 7.2
async function render_media(wp: WP, given: Instance): Promise<string> {
	const instance: Instance = { ...schema_defaults(get_instance_schema(wp)), ...given };
	const shortcode_atts: Instance = { ...instance, link: instance.link_type };
	if (instance.orderby_random && instance.orderby_random !== '0') shortcode_atts.orderby = 'rand';
	// (gallery_shortcode() reads ids as a list of ids: an array is joined the way wp_parse_id_list() reads it)
	const atts = new Map(Object.entries(shortcode_atts).map(([k, v]) => [k, k === 'ids' && Array.isArray(v) ? v.join(',') : att(v)]));
	return gallery_shortcode(wp, atts);
}

// @ports wp-includes/widgets/class-wp-widget-media-gallery.php WP_Widget_Media_Gallery::has_content 7.2
async function has_content(wp: WP, instance: Instance): Promise<boolean> {
	if (!instance.ids || (Array.isArray(instance.ids) && !instance.ids.length) || instance.ids === '0') return false;
	for (const id of wp_parse_id_list(instance.ids)) if (!(await is_attachment(wp, id))) return false;
	return true;
}

export const WP_Widget_Media_Gallery = WP_Widget_Media({ get_instance_schema, render_media, has_content });
