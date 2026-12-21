// ← wp-admin/media-new.php: Add Media File (plupload, or the browser's own file input).
import { brand } from '../brand';
import { html as h } from '../html';
import { current_user_can, can_post } from '../wp-includes/capabilities';
import { size_format, wp_die } from '../wp-includes/functions';
import { get_user_setting } from '../wp-includes/option';
import { get_post } from '../wp-includes/post';
import { wp_create_nonce } from '../wp-includes/pluggable';
import { wp_enqueue_media_new_upload, wp_set_up_cross_origin_isolation } from '../wp-includes/media';
import { wp_enqueue_script } from '../wp-includes/class-wp-scripts';
import media_data from '../wp-includes/media.json' with { type: 'json' };
import { admin_url, type WP } from '../wp-settings';
import { admin_page } from './admin-header';

const HELP_TABS = [{ id: 'overview', title: 'Overview', content: '<p>You can upload media files here without creating a post first. This allows you to upload files to use with posts and pages later and/or to get a web link for a particular file that you can share. There are three options for uploading files:</p><ul><li><strong>Drag and drop</strong> your files into the area below. Multiple files are allowed.</li><li>Clicking <strong>Select Files</strong> opens a navigation window showing you files in your operating system. Selecting <strong>Open</strong> after clicking on the file you want activates a progress bar on the uploader screen.</li><li>Revert to the <strong>Browser Uploader</strong> by clicking the link below the drag and drop box.</li></ul>' }];
const HELP_SIDEBAR = '<p><strong>For more information:</strong></p><p><a href="https://wordpress.org/documentation/article/media-add-new-screen/">Documentation on Uploading Media Files</a></p><p><a href="https://wordpress.org/support/forums/">Support forums</a></p>';

// @ports wp-admin/includes/media.php wp_max_upload_size 7.2 (the reference's PHP limit, so the screens match;
// the real limit is the Worker's request body size)
export const wp_max_upload_size = () => media_data.max_upload_size as number;

// @ports wp-admin/includes/media.php media_upload_form 7.2 (no errors to show; WebP and AVIF can be edited)
export function media_upload_form(wp: WP, post_id: number): string {
	const max = wp_max_upload_size();
	const init = {
		resize_height: Number(wp.options.get('large_size_h')) || 1024, resize_width: Number(wp.options.get('large_size_w')) || 1024,
		wpUploaderInit: {
			browse_button: 'plupload-browse-button', container: 'plupload-upload-ui', drop_element: 'drag-drop-area', file_data_name: 'async-upload',
			url: admin_url(wp, 'async-upload.php'), filters: { max_file_size: `${max}b` },
			multipart_params: { post_id, _wpnonce: wp_create_nonce(wp, 'media-form'), type: '', tab: '', short: '1' },
		},
	};
	return `	<div id="media-upload-notice">
		</div>
	<div id="media-upload-error">
		</div>
	<script>
Object.assign( window, ${JSON.stringify(init)} );
</script>

	<div id="plupload-upload-ui" class="hide-if-no-js">
		<div id="drag-drop-area">
		<div class="drag-drop-inside">
		<p class="drag-drop-info">Drop files to upload</p>
		<p>or</p>
		<p class="drag-drop-buttons"><input id="plupload-browse-button" type="button" value="Select Files" class="button" /></p>
		</div>
	</div>
		<p class="upload-flash-bypass">
	You are using the multi-file uploader. Problems? Try the <button type="button" class="button-link">browser uploader</button> instead.	</p>
		</div>

	<div id="html-upload-ui" class="hide-if-js">
		<p id="async-upload-wrap">
		<label class="screen-reader-text" for="async-upload">
			Upload		</label>
		<input type="file" name="async-upload" id="async-upload" />
		<input type="submit" name="html-upload" id="html-upload" class="button button-primary" value="Upload"  />		<a href="#" onclick="try{top.tb_remove();}catch(e){}; return false;">Cancel</a>
	</p>
	<div class="clear"></div>
		<p class="upload-html-bypass hide-if-no-js">
	You are using the browser&#8217;s built-in file uploader. The ${brand.name} uploader includes multiple file selection and drag and drop capability. <button type="button" class="button-link">Switch to the multi-file uploader</button>.	</p>
		</div>

<p class="max-upload-size">
	Maximum upload file size: ${size_format(max)}.</p>
	`;
}

// @ports wp-admin/media-new.php 7.2
export async function media_new_php(wp: WP, form: FormData | null): Promise<Response> {
	if (!(await current_user_can(wp, 'upload_files'))) return wp_die(h`Sorry, you are not allowed to upload files.`);
	let post_id = Math.abs(parseInt(wp.url.searchParams.get('post_id') ?? String(form?.get('post_id') ?? ''), 10) || 0);
	if (post_id) {
		const post = await get_post(wp, post_id);
		if (!post || !(await can_post(wp, post, 'edit'))) post_id = 0;
	}
	if (form) {
		// The browser uploader's Upload button (the multi-file uploader posts to async-upload.php instead).
		const { media_new_html_upload } = await import('./async-upload') as { media_new_html_upload: (wp: WP, form: FormData, post_id: number) => Promise<Response> };
		return media_new_html_upload(wp, form, post_id);
	}
	await wp_set_up_cross_origin_isolation(wp);
	wp_enqueue_script(wp, 'plupload-handlers');
	wp_enqueue_media_new_upload(wp);
	const scripts = wp.assets.scripts.queue;
	wp.assets.scripts.queue = [];
	const html_uploader = (await get_user_setting(wp, 'uploader')) || wp.url.searchParams.has('browser-uploader');
	const nonce = wp_create_nonce(wp, 'media-form');
	const body = `		<div class="wrap">
	<h1>Upload Media</h1>

	<form enctype="multipart/form-data" method="post" action="${admin_url(wp, 'media-new.php')}" class="wp-upload-form media-upload-form type-form validate${html_uploader ? ' html-uploader' : ''}" id="file-form">

	${media_upload_form(wp, post_id)}
	<script>
	var post_id = ${post_id}, shortform = 3;
	</script>
	<input type="hidden" name="post_id" id="post_id" value="${post_id}" />
	<input type="hidden" id="_wpnonce" name="_wpnonce" value="${nonce}" /><input type="hidden" name="_wp_http_referer" value="${wp.url.pathname}${wp.url.search.replaceAll('&', '&#038;')}" />	<div id="media-items" class="hide-if-no-js"></div>
	</form>
</div>

`;
	return admin_page(wp, {
		title: 'Upload Media', hook_suffix: 'media-new.php', screen_id: 'media', parent_file: 'upload.php', submenu_file: 'media-new.php', typenow: '',
		scripts,
		screen: { help_tabs: HELP_TABS, help_sidebar: HELP_SIDEBAR, nonce: '' },
		body,
	});
}
