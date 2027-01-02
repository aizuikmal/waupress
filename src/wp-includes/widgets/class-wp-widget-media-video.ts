// ← wp-includes/widgets/class-wp-widget-media-video.php: WP_Widget_Media_Video, a video file in WordPress's player ([video]),
// or a YouTube / Vimeo video, or another site's oEmbed, at the sidebar's width.
import type { WP } from '../../wp-settings';
import type { Instance } from '../widgets';
import { wp_kses_post } from '../kses';
import { wp_get_video_extensions, wp_video_shortcode } from '../media';
import { wp_oembed_get } from '../embed';
import { wp_get_attachment_url } from '../post';
import { as_atts } from './class-wp-widget-media-audio';
import { WP_Widget_Media, is_attachment_with_mime_type, media_instance_schema, schema_defaults, type InstanceSchema } from './class-wp-widget-media';

// @ports wp-includes/widgets/class-wp-widget-media-video.php WP_Widget_Media_Video::get_instance_schema 7.2
async function get_instance_schema(wp: WP): Promise<InstanceSchema> {
	const schema: InstanceSchema = {
		preload: { type: 'string', enum: ['none', 'auto', 'metadata'], default: 'metadata', description: 'Preload', should_preview_update: false },
		loop: { type: 'boolean', default: false, description: 'Loop', should_preview_update: false },
		content: { type: 'string', default: '', sanitize_callback: (_wp, v) => wp_kses_post(String(v)), description: 'Tracks (subtitles, captions, descriptions, chapters, or metadata)', should_preview_update: false },
	};
	for (const ext of await wp_get_video_extensions(wp)) schema[ext] = { type: 'string', default: '', format: 'uri', description: `URL to the ${ext} video source file` };
	return { ...schema, ...media_instance_schema() };
}

// @ports wp-includes/widgets/class-wp-widget-media-video.php WP_Widget_Media_Video::inject_video_max_width_style 7.2
export const inject_video_max_width_style = (html: string) => html.replace(/\sheight="\d+"/g, '').replace(/\swidth="\d+"/g, '').replace(/(?<=width:)\s*\d+px(?=;?)/g, '100%');

// @ports wp-includes/widgets/class-wp-widget-media-video.php WP_Widget_Media_Video::render_media 7.2
async function render_media(wp: WP, given: Instance): Promise<string> {
	const instance: Instance = { ...schema_defaults(await get_instance_schema(wp)), ...given };
	const attachment = await is_attachment_with_mime_type(wp, instance.attachment_id, 'video');
	let src: string | false = instance.url === null || instance.url === undefined ? '' : String(instance.url);
	if (attachment) src = await wp_get_attachment_url(wp, attachment);
	if (!src || src === '0') return '';
	const youtube_pattern = /^https?:\/\/(?:www\.)?(?:youtube\.com\/watch|youtu\.be\/)/;
	const vimeo_pattern = /^https?:\/\/(.+\.)?vimeo\.com\/.*/;
	if (attachment || youtube_pattern.test(src) || vimeo_pattern.test(src)) {
		// (the wp_video_shortcode filter, for this call only)
		const html = await wp_video_shortcode(wp, as_atts({ ...instance, src }), String(instance.content ?? ''));
		return html === null ? '' : inject_video_max_width_style(html);
	}
	const embed = await wp_oembed_get(wp, src);
	return inject_video_max_width_style(embed === false ? '' : embed);
}

export const WP_Widget_Media_Video = WP_Widget_Media({ get_instance_schema, render_media });
