// ← wp-admin/includes/file.php: taking an uploaded file into the uploads (R2).
import type { WP } from '../../wp-settings';
import { current_user_can } from '../../wp-includes/capabilities';
import { wp_check_filetype_and_ext, wp_unique_filename, wp_upload_dir } from '../../wp-includes/functions';
import media_data from '../../wp-includes/media.json' with { type: 'json' };

export type Upload = { file: string; url: string; type: string } | { error: string };

// @ports wp-admin/includes/file.php _wp_handle_upload 7.2 (wp_handle_upload and wp_handle_sideload)
// The file goes to wp-content/uploads/<month of `time`>/<unique name> in R2. PHP's own size limit
// (upload_max_filesize) is checked here, with the message PHP's error code gets.
export async function _wp_handle_upload(wp: WP, file: File, time: string | null = null, attachment_filename = '', dir_override?: string): Promise<Upload> {
	const max = media_data.max_upload_size as number;
	if (file.size > max) return { error: 'The uploaded file exceeds the upload_max_filesize directive in php.ini.' };
	if (!(file.size > 0)) return { error: 'File is empty. Please upload something more substantial. This error could also be caused by uploads being disabled in your php.ini file or by post_max_size being defined as smaller than upload_max_filesize in php.ini.' };
	const bytes = new Uint8Array(await file.arrayBuffer());
	const checked = await wp_check_filetype_and_ext(bytes, file.name);
	const name = checked.proper_filename || file.name;
	if ((!checked.type || !checked.ext) && !(await current_user_can(wp, 'unfiltered_upload'))) return { error: 'Sorry, you are not allowed to upload this file type.' };
	const type = checked.type || file.type;
	const uploads = wp_upload_dir(wp, time);
	const path = dir_override ?? uploads.path, url = dir_override ? `${wp.siteurl}/${dir_override}` : uploads.url;
	const filename = await wp_unique_filename(wp, path, name, attachment_filename);
	const key = `${path}/${filename}`;
	await wp.env.UPLOADS.put(key, bytes, { httpMetadata: { contentType: type } });
	return { file: key, url: `${url}/${filename}`, type };
}
