// ← wp-includes/widgets/class-wp-widget-media-image.php: WP_Widget_Media_Image, an image from the media library (or a URL),
// at a size, linked and captioned as chosen.
import type { WP } from '../../wp-settings';
import type { Instance } from '../widgets';
import { esc_attr } from '../../html';
import { esc_url, sanitize_text_field } from '../formatting';
import { wp_kses_post } from '../kses';
import { get_attachment_link } from '../link-template';
import { img_caption_shortcode, theme_image_subsizes, wp_get_attachment_image, wp_get_loading_optimization_attributes } from '../media';
import media_data from '../media.json' with { type: 'json' };
import { wp_get_attachment_metadata, wp_get_attachment_url } from '../post';
import { WP_Widget_Media, _wp_get_image_size_from_meta, is_attachment_with_mime_type, media_instance_schema, sanitize_token_list, schema_defaults, type InstanceSchema } from './class-wp-widget-media';

// @ports wp-includes/media.php get_intermediate_image_sizes 7.2 (no intermediate_image_sizes filters)
export const get_intermediate_image_sizes = (wp: WP) => ['thumbnail', 'medium', 'medium_large', 'large', ...Object.keys(media_data.additional_image_sizes), ...theme_image_subsizes(wp).map(([name]) => name)]
	.filter((name, i, all) => all.indexOf(name) === i);

// @ports wp-includes/widgets/class-wp-widget-media-image.php WP_Widget_Media_Image::get_instance_schema 7.2
const get_instance_schema = (wp: WP): InstanceSchema => ({
	size: { type: 'string', enum: [...get_intermediate_image_sizes(wp), 'full', 'custom'], default: 'medium', description: 'Size' },
	width: { type: 'integer', minimum: 0, default: 0, description: 'Width' }, // Via 'customWidth', only when size=custom; otherwise via 'width'.
	height: { type: 'integer', minimum: 0, default: 0, description: 'Height' }, // Via 'customHeight', only when size=custom; otherwise via 'height'.
	caption: { type: 'string', default: '', sanitize_callback: (_wp, v) => wp_kses_post(String(v)), description: 'Caption', should_preview_update: false },
	alt: { type: 'string', default: '', sanitize_callback: (_wp, v) => sanitize_text_field(String(v)), description: 'Alternative Text' },
	link_type: { type: 'string', enum: ['none', 'file', 'post', 'custom'], default: 'custom', media_prop: 'link', description: 'Link To', should_preview_update: true },
	link_url: { type: 'string', default: '', format: 'uri', media_prop: 'linkUrl', description: 'URL', should_preview_update: true },
	image_classes: { type: 'string', default: '', sanitize_callback: sanitize_token_list, media_prop: 'extraClasses', description: 'Image CSS Class', should_preview_update: false },
	link_classes: { type: 'string', default: '', sanitize_callback: sanitize_token_list, media_prop: 'linkClassName', should_preview_update: false, description: 'Link CSS Class' },
	link_rel: { type: 'string', default: '', sanitize_callback: sanitize_token_list, media_prop: 'linkRel', description: 'Link Rel', should_preview_update: false },
	link_target_blank: { type: 'boolean', default: false, media_prop: 'linkTargetBlank', description: 'Open link in a new tab', should_preview_update: false },
	image_title: { type: 'string', default: '', sanitize_callback: (_wp, v) => sanitize_text_field(String(v)), media_prop: 'title', description: 'Image Title Attribute', should_preview_update: false },
	...media_instance_schema(),
});

// PHP's empty() and (string)
const empty = (v: unknown) => v === undefined || v === null || v === false || v === '' || v === 0 || v === '0' || (Array.isArray(v) && !v.length);
const str = (v: unknown) => (v === true ? '1' : v === false || v === null || v === undefined ? '' : String(v));

// @ports wp-includes/widgets/class-wp-widget-media-image.php WP_Widget_Media_Image::render_media 7.2
async function render_media(wp: WP, given: Instance): Promise<string> {
	const instance: Instance = { size: 'thumbnail', ...schema_defaults(get_instance_schema(wp)), ...given };
	const attachment = await is_attachment_with_mime_type(wp, instance.attachment_id, 'image');
	let caption: string, width: unknown, image: string;
	if (attachment) {
		caption = '';
		if (!('caption' in instance) || instance.caption === null) caption = attachment.post_excerpt;
		else if (str(instance.caption).trim()) caption = str(instance.caption);
		const image_attributes: Record<string, string> = {
			class: `image wp-image-${attachment.ID} ${str(instance.image_classes)}`,
			style: 'max-width: 100%; height: auto;',
		};
		if (!empty(instance.image_title)) image_attributes.title = str(instance.image_title);
		if (!empty(instance.alt)) image_attributes.alt = str(instance.alt);
		let size: string | [number, number] = str(instance.size);
		if (size === 'custom' || ![...get_intermediate_image_sizes(wp), 'full'].includes(size)) {
			size = [Number(instance.width) || 0, Number(instance.height) || 0];
			width = instance.width;
		} else {
			const caption_size = _wp_get_image_size_from_meta(str(instance.size), await wp_get_attachment_metadata(wp, attachment.ID));
			width = !caption_size || !caption_size[0] ? 0 : caption_size[0];
		}
		image_attributes.class += ` attachment-${Array.isArray(size) ? size.join('x') : size} size-${Array.isArray(size) ? size.join('x') : size}`;
		image = await wp_get_attachment_image(wp, attachment, size, false, image_attributes);
	} else {
		if (empty(instance.url)) return '';
		instance.size = 'custom';
		caption = str(instance.caption);
		width = instance.width;
		const classes = `image ${str(instance.image_classes)}`;
		if (instance.width === 0) instance.width = '';
		if (instance.height === 0) instance.height = '';
		const attr: Record<string, string> = { class: classes, src: str(instance.url), alt: str(instance.alt), width: str(instance.width), height: str(instance.height) };
		// (both are set, '' too: isset())
		Object.assign(attr, wp_get_loading_optimization_attributes(wp, 'img', { width: Number(attr.width) || 0, height: Number(attr.height) || 0 }, 'widget_media_image'));
		image = '<img' + Object.entries(attr).map(([name, value]) => ` ${name}="${esc_attr(String(value))}"`).join('') + ' />';
	}
	let url: string | false = '';
	if (instance.link_type === 'file') url = attachment ? await wp_get_attachment_url(wp, attachment) : str(instance.url);
	else if (attachment && instance.link_type === 'post') url = await get_attachment_link(wp, attachment);
	else if (instance.link_type === 'custom' && !empty(instance.link_url)) url = str(instance.link_url);
	if (url) {
		let link = `<a href="${esc_url(url)}"`;
		if (!empty(instance.link_classes)) link += ` class="${esc_attr(str(instance.link_classes))}"`;
		if (!empty(instance.link_rel)) link += ` rel="${esc_attr(str(instance.link_rel))}"`;
		if (!empty(instance.link_target_blank)) link += ' target="_blank"';
		image = `${link}>${image}</a>`;
	}
	if (caption) image = await img_caption_shortcode(wp, new Map([['width', str(width)], ['caption', caption]]), image);
	return image;
}

export const WP_Widget_Media_Image = WP_Widget_Media({ get_instance_schema, render_media });
