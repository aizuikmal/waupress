// ← wp-includes/widgets/class-wp-widget-media-audio.php: WP_Widget_Media_Audio, an audio file (from the media library or a URL)
// in WordPress's player ([audio]).
import type { WP } from '../../wp-settings';
import type { Instance } from '../widgets';
import { wp_audio_shortcode, wp_get_audio_extensions } from '../media';
import { wp_get_attachment_url } from '../post';
import { WP_Widget_Media, is_attachment_with_mime_type, media_instance_schema, schema_defaults, type InstanceSchema } from './class-wp-widget-media';

// @ports wp-includes/widgets/class-wp-widget-media-audio.php WP_Widget_Media_Audio::get_instance_schema 7.2
async function get_instance_schema(wp: WP): Promise<InstanceSchema> {
	const schema: InstanceSchema = {
		preload: { type: 'string', enum: ['none', 'auto', 'metadata'], default: 'none', description: 'Preload' },
		loop: { type: 'boolean', default: false, description: 'Loop' },
	};
	for (const ext of await wp_get_audio_extensions(wp)) schema[ext] = { type: 'string', default: '', format: 'uri', description: `URL to the ${ext} audio source file` };
	return { ...schema, ...media_instance_schema() };
}

// The instance as shortcode attributes ((string) of each value).
export const as_atts = (instance: Instance) => new Map(Object.entries(instance).map(([k, v]) => [k, v === true ? '1' : v === false || v === null ? '' : Array.isArray(v) ? 'Array' : String(v)]));

// @ports wp-includes/widgets/class-wp-widget-media-audio.php WP_Widget_Media_Audio::render_media 7.2
async function render_media(wp: WP, given: Instance): Promise<string> {
	const instance: Instance = { ...schema_defaults(await get_instance_schema(wp)), ...given };
	const attachment = await is_attachment_with_mime_type(wp, instance.attachment_id, 'audio');
	const src = attachment ? await wp_get_attachment_url(wp, attachment) : instance.url;
	return (await wp_audio_shortcode(wp, as_atts({ ...instance, src: src === false ? '' : src }))) ?? '';
}

export const WP_Widget_Media_Audio = WP_Widget_Media({ get_instance_schema, render_media });
