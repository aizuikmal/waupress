// ← wp-includes/blocks/video.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';
import { WP_HTML_Tag_Processor } from '../html-api/class-wp-html-tag-processor';
import { wp_enqueue_script_module } from '../class-wp-scripts';
import { get_post, wp_get_attachment_metadata } from '../post';

// @ports wp-includes/blocks/video.php render_block_core_video 7.2
// Renders the `core/video` block on the server to supply the width and height attributes from the attachment metadata, and
// to stop an autoplaying video when the user prefers reduced motion.
export async function render_block_core_video(wp: WP, attributes: BlockAttrs, content: string): Promise<string> {
	// If the content lacks any video tag (either <video> or <VIDEO>), abort.
	if (!content.toLowerCase().includes('<video')) return content;
	// When the video has autoplay, the interactivity script stops it for a user who prefers reduced motion.
	const autoplay_processor = new WP_HTML_Tag_Processor(content);
	if (autoplay_processor.next_tag({ tag_name: 'VIDEO' }) && autoplay_processor.get_attribute('autoplay') !== null) {
		wp_enqueue_script_module(wp, '@wordpress/block-library/video/view');
		autoplay_processor.set_attribute('data-wp-interactive', 'core/video');
		autoplay_processor.set_attribute('data-wp-init', 'callbacks.stopAutoplay');
		content = autoplay_processor.get_updated_html();
	}
	// If the 'id' attribute is not populated for a video attachment, abort.
	const id = (attributes as Record<string, unknown>).id;
	if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) return content;
	// If the 'id' attribute wasn't for an attachment, abort.
	if ((await get_post(wp, id))?.post_type !== 'attachment') return content;
	// Get the width and height metadata for the video, and abort if absent or invalid.
	const metadata = await wp_get_attachment_metadata(wp, id);
	const width = metadata ? metadata.width : undefined, height = metadata ? metadata.height : undefined;
	if (!Number.isInteger(width) || !Number.isInteger(height) || !(width! > 0 && height! > 0)) return content;
	// Locate the VIDEO tag to add the dimensions.
	const p = new WP_HTML_Tag_Processor(content);
	if (!p.next_tag({ tag_name: 'VIDEO' })) return content;
	p.set_attribute('width', String(width));
	p.set_attribute('height', String(height));
	// The aspect-ratio style keeps the video from changing size as it loads (before any style it has).
	let style = p.get_attribute('style');
	if (typeof style !== 'string') style = '';
	p.set_attribute('style', `aspect-ratio: ${width} / ${height};${style}`);
	return p.get_updated_html();
}
register_block_type('core/video', { render_callback: render_block_core_video });
