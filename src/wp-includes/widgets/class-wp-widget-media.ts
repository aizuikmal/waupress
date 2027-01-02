// ← wp-includes/widgets/class-wp-widget-media.php: WP_Widget_Media, what the media widgets (Image, Gallery, Audio, Video) share:
// an instance described by a schema (its defaults, how each field is checked and cleaned), a form of hidden fields the media
// widgets' scripts fill in, and the title before the media.
import type { WP } from '../../wp-settings';
import type { Instance, WidgetImpl } from '../widgets';
import type { PhpValue } from '../../php';
import { esc_attr } from '../../html';
import { widget_title } from '../class-wp-widget';
import { rest_sanitize_value_from_schema, rest_validate_value_from_schema, type ValueSchema } from '../rest-api';
import { sanitize_text_field } from '../formatting';
import { sanitize_html_class } from '../general-template';
import { get_attached_file, get_post, type AttachmentMetadata } from '../post';
import { wp_check_filetype } from '../functions';
import { wp_get_audio_extensions, wp_get_video_extensions } from '../media';
import type { Post } from '../class-wp-query';

// One field of an instance schema: its JSON schema, its default and its sanitize callback.
export type FieldSchema = ValueSchema & { default: PhpValue; sanitize_callback?: (wp: WP, value: PhpValue) => PhpValue | Promise<PhpValue>; media_prop?: string; should_preview_update?: boolean; description?: string };
export type InstanceSchema = Record<string, FieldSchema>;

// @ports wp-includes/widgets/class-wp-widget-media.php WP_Widget_Media::get_instance_schema 7.2 (no widget_{$id_base}_instance_schema filters)
export const media_instance_schema = (): InstanceSchema => ({
	attachment_id: { type: 'integer', default: 0, minimum: 0, description: 'Attachment post ID', media_prop: 'id' },
	url: { type: 'string', default: '', format: 'uri', description: 'URL to the media file' },
	title: { type: 'string', default: '', sanitize_callback: (_wp, v) => sanitize_text_field(String(v)), description: 'Title for the widget', should_preview_update: false },
});

// wp_list_pluck( $schema, 'default' )
export const schema_defaults = (schema: InstanceSchema): Instance => Object.fromEntries(Object.entries(schema).map(([k, f]) => [k, f.default]));

// @ports wp-includes/post.php wp_attachment_is 7.2
export async function wp_attachment_is(wp: WP, type: string, post: Post | null): Promise<boolean> {
	if (!post) return false;
	const file = await get_attached_file(wp, post.ID);
	if (!file) return false;
	if (post.post_mime_type.startsWith(`${type}/`)) return true;
	const check = wp_check_filetype(file);
	if (!check.ext) return false;
	const ext = check.ext;
	if (post.post_mime_type !== 'import') return type === ext;
	switch (type) {
		case 'image': return ['jpg', 'jpeg', 'jpe', 'gif', 'png', 'webp', 'avif', 'heic'].includes(ext);
		case 'audio': return (await wp_get_audio_extensions(wp)).includes(ext);
		case 'video': return (await wp_get_video_extensions(wp)).includes(ext);
	}
	return false;
}

// (int) of an instance's attachment_id, as get_post() takes it
const post_id = (v: PhpValue) => (typeof v === 'number' ? Math.trunc(v) : typeof v === 'string' ? Math.trunc(Number(v)) || 0 : v === true ? 1 : 0);

// @ports wp-includes/widgets/class-wp-widget-media.php WP_Widget_Media::is_attachment_with_mime_type 7.2
export async function is_attachment_with_mime_type(wp: WP, attachment: PhpValue, mime_type: string): Promise<Post | null> {
	if (attachment === '' || attachment === 0 || attachment === '0' || !attachment) return null;
	const post = await get_post(wp, post_id(attachment));
	if (!post || post.post_type !== 'attachment') return null;
	return (await wp_attachment_is(wp, mime_type, post)) ? post : null;
}

// get_post_type( $id ) === 'attachment'
export const is_attachment = async (wp: WP, id: PhpValue) => !!id && (await get_post(wp, post_id(id)))?.post_type === 'attachment';

// @ports wp-includes/widgets/class-wp-widget-media.php WP_Widget_Media::sanitize_token_list 7.2
export const sanitize_token_list = (_wp: WP, tokens: PhpValue): string => {
	const list = typeof tokens === 'string' ? tokens.trim().split(/\s+/) : Array.isArray(tokens) ? tokens.map(String) : [];
	return list.map(sanitize_html_class).filter(t => t !== '' && t !== '0').join(' ');
};

// @ports wp-includes/media.php _wp_get_image_size_from_meta 7.2
export function _wp_get_image_size_from_meta(size_name: string, image_meta: AttachmentMetadata | false): [number, number] | false {
	const absint = (v: unknown) => Math.abs(Math.trunc(Number(v)) || 0);
	if (!image_meta) return size_name === 'full' ? [0, 0] : false;
	if (size_name === 'full') return [absint(image_meta.width), absint(image_meta.height)];
	const size = image_meta.sizes?.[size_name];
	if (size) return [absint(size.width), absint(size.height)];
	return false;
}

// PHP's (string) of an instance value in the form's hidden fields (an array: its values joined with commas).
const php_string = (v: PhpValue): string => (Array.isArray(v) ? v.map(php_string).join(',') : v === true ? '1' : v === false || v === null ? '' : typeof v === 'object' ? 'Array' : String(v));

// A media widget: its schema, whether an instance has something to show and how it shows it.
export type MediaWidget = {
	get_instance_schema: (wp: WP) => Promise<InstanceSchema> | InstanceSchema;
	has_content?: (wp: WP, instance: Instance) => Promise<boolean>;
	render_media: (wp: WP, instance: Instance) => Promise<string>;
};

// @ports wp-includes/widgets/class-wp-widget-media.php WP_Widget_Media::has_content 7.2
const has_content = async (wp: WP, instance: Instance) => (!!instance.attachment_id && instance.attachment_id !== '0' && await is_attachment(wp, instance.attachment_id)) || !!instance.url && instance.url !== '0';

export function WP_Widget_Media(media: MediaWidget): WidgetImpl {
	return {
		// @ports wp-includes/widgets/class-wp-widget-media.php WP_Widget_Media::widget 7.2 (no widget_{$id_base}_instance filters)
		async widget(wp, args, given) {
			const instance = { ...schema_defaults(await media.get_instance_schema(wp)), ...given };
			// Short-circuit if no media is selected.
			if (!(await (media.has_content ?? has_content)(wp, instance))) return '';
			let out = args.before_widget;
			const title = widget_title(php_string(instance.title));
			if (title) out += (args.before_title ?? '') + title + (args.after_title ?? '');
			out += await media.render_media(wp, instance);
			return out + args.after_widget;
		},
		// @ports wp-includes/widgets/class-wp-widget-media.php WP_Widget_Media::update 7.2
		async update(wp, new_instance, old_instance) {
			const out: Instance = { ...old_instance };
			for (const [field, field_schema] of Object.entries(await media.get_instance_schema(wp))) {
				if (!(field in new_instance)) continue;
				let value = new_instance[field];
				// Workaround for rest_validate_value_from_schema() due to the fact that rest_is_boolean( '' ) === false, while
				// rest_is_boolean( '1' ) is true.
				if (field_schema.type === 'boolean' && value === '') value = false;
				if (rest_validate_value_from_schema(value, field_schema, field) !== true) continue;
				value = rest_sanitize_value_from_schema(value, field_schema) as PhpValue;
				if (field_schema.sanitize_callback) value = await field_schema.sanitize_callback(wp, value);
				out[field] = value;
			}
			return out;
		},
		// @ports wp-includes/widgets/class-wp-widget-media.php WP_Widget_Media::form 7.2
		async form(field, given, wp) {
			const schema = await media.get_instance_schema(wp);
			const merged: Instance = { ...schema_defaults(schema), ...given };
			let out = '';
			for (const name of Object.keys(schema)) {
				const value = merged[name];
				out += `\t\t\t<input
				type="hidden"
				data-property="${esc_attr(name)}"
				class="media-widget-instance-property"
				name="${esc_attr(field(name).name)}"
				id="${esc_attr(field(name).id)}"
				value="${esc_attr(value === undefined ? '' : php_string(value))}"
			/>
			`;
			}
			return out;
		},
	};
}
