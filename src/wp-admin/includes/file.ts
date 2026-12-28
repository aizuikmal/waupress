// ← wp-admin/includes/file.php: taking an uploaded file into the uploads (R2).
import type { WP } from '../../wp-settings';
import { current_user_can } from '../../wp-includes/capabilities';
import { wp_check_filetype_and_ext, wp_unique_filename, wp_upload_dir } from '../../wp-includes/functions';
import media_data from '../../wp-includes/media.json' with { type: 'json' };

export type Upload = { file: string; url: string; type: string } | { error: string };

// @ports wp-admin/includes/file.php _wp_handle_upload 7.2 (wp_handle_upload and wp_handle_sideload)
// The file goes to wp-content/uploads/<month of `time`>/<unique name> in R2. PHP's own size limit
// (upload_max_filesize) is checked here, with the message PHP's error code gets. `overrides.test_type` false: any type is
// taken, as it came; `test_size` false: an empty file too.
export async function _wp_handle_upload(wp: WP, file: File, time: string | null = null, attachment_filename = '', dir_override?: string, overrides: { test_type?: boolean; test_size?: boolean } = {}): Promise<Upload> {
	const max = media_data.max_upload_size as number;
	if (file.size > max) return { error: 'The uploaded file exceeds the upload_max_filesize directive in php.ini.' };
	if ((overrides.test_size ?? true) && !(file.size > 0)) return { error: 'File is empty. Please upload something more substantial. This error could also be caused by uploads being disabled in your php.ini file or by post_max_size being defined as smaller than upload_max_filesize in php.ini.' };
	const bytes = new Uint8Array(await file.arrayBuffer());
	const test_type = overrides.test_type ?? true;
	const checked: { ext: string | false; type: string | false; proper_filename: string | false } = test_type ? await wp_check_filetype_and_ext(bytes, file.name) : { ext: false, type: false, proper_filename: false };
	const name = checked.proper_filename || file.name;
	if (test_type && (!checked.type || !checked.ext) && !(await current_user_can(wp, 'unfiltered_upload'))) return { error: 'Sorry, you are not allowed to upload this file type.' };
	const type = checked.type || file.type;
	const uploads = wp_upload_dir(wp, time);
	const path = dir_override ?? uploads.path, url = dir_override ? `${wp.siteurl}/${dir_override}` : uploads.url;
	const filename = await wp_unique_filename(wp, path, name, attachment_filename);
	const key = `${path}/${filename}`;
	await wp.env.UPLOADS.put(key, bytes, { httpMetadata: { contentType: type } });
	return { file: key, url: `${url}/${filename}`, type };
}

// @ports wp-admin/includes/file.php wp_tempnam 7.2 (get_temp_dir() is tmp/ in R2, where nothing is served from: the R2 key)
// A new, empty temporary file, named <name>-<6 random characters>.tmp.
export async function wp_tempnam(wp: WP, filename = '', dir = 'tmp'): Promise<string> {
	if (filename === '' || ['.', '/', '\\'].includes(filename)) filename = uniqid();
	// Use the basename of the given file without the extension as the name for the temporary directory.
	const temp_filename = filename.replace(/\\/g, '/').replace(/\/+$/, '').split('/').pop()!.replace(/\.[^.]*$/, '') || 'tmp';
	// Suffix some random data to avoid filename conflicts.
	const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
	const name = await wp_unique_filename(wp, dir, `${temp_filename}-${Array.from(crypto.getRandomValues(new Uint8Array(6)), b => chars[b % chars.length]).join('')}.tmp`);
	await wp.env.UPLOADS.put(`${dir}/${name}`, ''); // touch( $temp_filename )
	return `${dir}/${name}`;
}

// @ports PHP uniqid (13 hex digits: the time's seconds, then its microseconds)
export function uniqid(prefix = ''): string {
	const us = Math.floor(performance.timeOrigin * 1000 + performance.now() * 1000);
	return prefix + Math.floor(us / 1e6).toString(16).padStart(8, '0') + (us % 1e6).toString(16).padStart(5, '0');
}
