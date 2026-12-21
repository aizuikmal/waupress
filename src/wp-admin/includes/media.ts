// ← wp-admin/includes/media.php: taking an uploaded file in as an attachment.
import type { WP } from '../../wp-settings';
import { current_time_mysql } from '../../wp-includes/functions';
import { get_post, wp_insert_attachment, wp_update_attachment_metadata } from '../../wp-includes/post';
import { _wp_handle_upload } from './file';
import { wp_generate_attachment_metadata } from './image';

// @ports wp-admin/includes/media.php media_handle_upload 7.2 (no EXIF title or caption yet)
// The id of the new attachment, or the error message.
export async function media_handle_upload(wp: WP, file: File, post_id: number, post_data: { post_title?: string } = {}): Promise<number | { error: string }> {
	let time = current_time_mysql(Number(wp.options.get('gmt_offset') ?? 0));
	const post = post_id ? await get_post(wp, post_id) : null;
	// The post date does not usually matter for pages, so a page's upload is not backdated.
	if (post && post.post_type !== 'page' && Number(post.post_date.slice(0, 4)) > 0) time = post.post_date;
	const upload = await _wp_handle_upload(wp, file, time);
	if ('error' in upload) return upload;
	const dot = file.name.lastIndexOf('.');
	const title = (dot > 0 ? file.name.slice(0, dot) : file.name).replace(/<[^>]*>/g, '').replace(/[\r\n\t ]+/g, ' ').trim();
	const id = await wp_insert_attachment(wp, { post_mime_type: upload.type, guid: upload.url, post_parent: post_id, post_title: post_data.post_title ?? title, post_content: '', post_excerpt: '' }, upload.file);
	await wp_update_attachment_metadata(wp, id, await wp_generate_attachment_metadata(wp, id, upload.file, new Uint8Array(await file.arrayBuffer())));
	return id;
}
