// ← wp-admin/async-upload.php: where plupload sends files (the Media Library, Add Media File), and the
// attachment row Add Media File shows after an upload (fetch=3).
import { esc_attr, esc_html, html as h, raw } from '../html';
import { can_post, current_user_can } from '../wp-includes/capabilities';
import { esc_url } from '../wp-includes/formatting';
import { wp_die, wp_json_encode, wp_nonce_ays } from '../wp-includes/functions';
import { wp_get_attachment_image_src, wp_prepare_attachment_for_js } from '../wp-includes/media';
import { get_attached_file, get_post, wp_get_attachment_url } from '../wp-includes/post';
import { wp_verify_nonce } from '../wp-includes/pluggable';
import { admin_url, nocache_headers, type WP } from '../wp-settings';
import { media_handle_upload } from './includes/media';
import { wp_redirect } from './post';

// A form field (the Workers types give FormData.get as a string).
const entry = (form: FormData, k: string) => form.get(k) as unknown as File | string | null;
const plain = (body: string, extra: Record<string, string> = {}) => new Response(body, { headers: { 'Content-Type': 'text/plain; charset=UTF-8', ...extra } });

// The parent post to attach to: only one the user can edit.
async function parent_id(wp: WP, value: File | string | null): Promise<number> {
	const id = Math.abs(parseInt(String(value ?? ''), 10) || 0);
	const post = id ? await get_post(wp, id) : null;
	return post && (await can_post(wp, post, 'edit')) ? id : 0;
}

// @ports wp-admin/includes/ajax-actions.php wp_ajax_upload_attachment 7.2 (no custom header or background context)
async function wp_ajax_upload_attachment(wp: WP, form: FormData): Promise<Response> {
	const headers = { ...nocache_headers, 'X-Content-Type-Options': 'nosniff' };
	if (!wp_verify_nonce(wp, String(form.get('_wpnonce') ?? form.get('_ajax_nonce') ?? ''), 'media-form')) return plain('-1', headers);
	const file = entry(form, 'async-upload');
	const name = file instanceof File ? esc_html(file.name) : '';
	const fail = (message: string) => plain(wp_json_encode({ success: false, data: { message, filename: name } }), headers);
	if (!(await current_user_can(wp, 'upload_files'))) return fail('Sorry, you are not allowed to upload files.');
	let post_id = 0;
	if (form.has('post_id')) {
		post_id = Math.abs(parseInt(String(form.get('post_id')), 10) || 0);
		const post = post_id ? await get_post(wp, post_id) : null;
		if (post_id && (!post || !(await can_post(wp, post, 'edit')))) return fail('Sorry, you are not allowed to attach files to this post.');
	}
	if (!(file instanceof File)) return fail('No file was uploaded.');
	const id = await media_handle_upload(wp, file, post_id);
	if (typeof id !== 'number') return fail(id.error);
	const attachment = await wp_prepare_attachment_for_js(wp, (await get_post(wp, id))!);
	return plain(wp_json_encode({ success: true, data: attachment }), headers);
}

// The row of a finished upload on Add Media File.
async function fetch_item(wp: WP, id: number): Promise<Response> {
	const post = await get_post(wp, id);
	if (!post || post.post_type !== 'attachment') return wp_die(h`Invalid post type.`);
	const thumb = await wp_get_attachment_image_src(wp, post, 'thumbnail', true);
	const file = await get_attached_file(wp, id) || '';
	const name = file.slice(file.lastIndexOf('/') + 1);
	const title = post.post_title || name;
	// @ports wp-includes/formatting.php wp_html_excerpt 7.2
	const excerpt = title.length > 60 ? `${esc_html(title.slice(0, 60))}&hellip;` : esc_html(title);
	const edit = (await can_post(wp, post, 'edit')) ? `<a class="edit-attachment" href="${esc_url(admin_url(wp, `post.php?post=${id}&amp;action=edit`))}">Edit</a>` : '<span class="edit-attachment">Success</span>';
	return plain(`			<div class="media-item-wrapper">
				<div class="attachment-details">
					${thumb ? `<img class="pinkynail" src="${esc_url(thumb[0])}" alt="" />` : ''}					<div class="filename new">
						<span class="media-list-title word-wrap-break-word"><strong>${excerpt}</strong></span>
						<span class="media-list-subtitle word-wrap-break-word">${esc_html(name)}</span>
						<div class="attachment-tools">
							${edit}							<span class="media-item-copy-container copy-to-clipboard-container edit-attachment">
								<button type="button" class="button button-small copy-attachment-url"
									data-clipboard-text="${esc_url(await wp_get_attachment_url(wp, post) || '')}"
								>Copy URL to clipboard</button>
								<span class="success hidden" aria-hidden="true">Copied!</span>
							</span>
						</div>
					</div>
				</div>
			</div>
			`);
}

// @ports wp-admin/async-upload.php 7.2
export async function async_upload_php(wp: WP, form: FormData): Promise<Response> {
	const get = (k: string) => entry(form, k) ?? wp.url.searchParams.get(k);
	if (get('action') === 'upload-attachment') return wp_ajax_upload_attachment(wp, form);
	if (!(await current_user_can(wp, 'upload_files'))) return wp_die(h`Sorry, you are not allowed to upload files.`);
	const attachment_id = parseInt(String(get('attachment_id') ?? ''), 10) || 0;
	if (attachment_id && get('fetch')) return fetch_item(wp, attachment_id);
	if (!wp_verify_nonce(wp, String(get('_wpnonce') ?? ''), 'media-form')) return wp_nonce_ays(wp, 'media-form');
	const file = entry(form, 'async-upload');
	if (!(file instanceof File)) return wp_die(h`No file was uploaded.`);
	const id = await media_handle_upload(wp, file, await parent_id(wp, get('post_id')));
	if (typeof id !== 'number') {
		const button = `dismiss-${crypto.randomUUID().slice(0, 13)}`, desc = `error-description-${crypto.randomUUID().slice(0, 13)}`;
		const message = `<button type="button" id="${button}" class="dismiss button-link" aria-describedby="${desc}">Dismiss</button> <strong>&#8220;${esc_html(file.name)}&#8221; has failed to upload.</strong><br />${esc_html(id.error)}`;
		const js = `( $, { speakMessage, buttonSelector } ) => {
			setTimeout( () => wp.a11y.speak( speakMessage ), 1500 );
			$( buttonSelector ).on( 'click', function () {
				$( this )
					.parents( 'div.media-item' )
					.slideUp( 200, function () {
						$( this ).remove();
						wp.a11y.speak( wp.i18n.__( 'Error dismissed.' ) );
						$( '#plupload-browse-button' ).trigger( 'focus' );
					} );
			} );
		}`;
		// @ports wp-admin/includes/misc.php wp_admin_notice 7.2 (no paragraph)
		return plain(`<div id="${esc_attr(desc)}" class="notice error-div error">${message}</div>\n<script>\n( ${js} )( jQuery, ${wp_json_encode({ speakMessage: `${file.name} has failed to upload.`, buttonSelector: `button#${button}` }, { unescaped_slashes: true, hex_tag: true })} )\n</script>\n`);
	}
	return plain(String(id)); // short form: the attachment id
}

// @ports wp-admin/media-new.php 7.2 (the browser uploader's Upload button)
export async function media_new_html_upload(wp: WP, form: FormData, post_id: number): Promise<Response> {
	const file = entry(form, 'async-upload');
	if (form.has('html-upload') && file instanceof File && file.size + file.name.length > 0) {
		if (!wp_verify_nonce(wp, String(form.get('_wpnonce') ?? ''), 'media-form')) return wp_nonce_ays(wp, 'media-form');
		const id = await media_handle_upload(wp, file, post_id);
		if (typeof id !== 'number') return wp_die(raw(esc_html(id.error)));
	}
	return wp_redirect(wp, admin_url(wp, 'upload.php'));
}
