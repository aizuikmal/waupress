// ← wp-admin/edit-form-advanced.php: the classic edit screen: attachments (Edit Media), and a page when a theme turns the
// block editor off for it (Divi's "Enable Classic Editor"); other posts open the block editor (edit-form-blocks.ts).
import { esc_attr, esc_html } from '../html';
import type { Post } from '../wp-includes/class-wp-query';
import { can_post } from '../wp-includes/capabilities';
import { esc_url } from '../wp-includes/formatting';
import { mysql2date, size_format, wp_get_referer } from '../wp-includes/functions';
import { get_attachment_link } from '../wp-includes/link-template';
import { get_attached_file, get_post, get_post_meta, post_type_supports, wp_get_attachment_metadata, wp_get_attachment_url, wp_set_post_lock } from '../wp-includes/post';
import { wp_attachment_is_image, wp_get_attachment_image_src, wp_get_original_image_url } from '../wp-includes/media';
import { wp_create_nonce } from '../wp-includes/pluggable';
import { get_user_by, get_user_meta } from '../wp-includes/user';
import { get_option } from '../wp-includes/option';
import { admin_url, type WP } from '../wp-settings';
import { admin_page } from './admin-header';
import { EDITOR_FOOTER, editor_js, print_default_editor_scripts, rich_editor_footer, wp_link_dialog } from './includes/editor-footer';
import { postbox, wp_comment_reply, wp_comment_trashnotice } from './includes/template';

const HELP_TABS = [{ id: 'overview', title: 'Overview', content: '<p>This screen allows you to edit fields for metadata in a file within the media library.</p><p>For images only, you can click on Edit Image under the thumbnail to expand out an inline image editor with icons for cropping, rotating, or flipping the image as well as for undoing and redoing. The boxes on the right give you more options for scaling the image, for cropping it, and for cropping the thumbnail in a different way than you crop the original image. You can click on Help in those boxes to get more information.</p><p>Note that you crop the image by clicking on it (the Crop icon is already selected) and dragging the cropping frame to select the desired part. Then click Save to retain the cropping.</p><p>Remember to click Update to save metadata entered or changed.</p>' }];
const HELP_SIDEBAR = '<p><strong>For more information:</strong></p><p><a href="https://wordpress.org/documentation/article/edit-media/">Documentation on Edit Media</a></p><p><a href="https://wordpress.org/support/forums/">Support forums</a></p>';

// The boxes of an attachment's screen, as edit-form-advanced.php registers them (no taxonomies, no thumbnails).
const BOXES = [
	{ id: 'submitdiv', title: 'Save', context: 'side' },
	{ id: 'commentstatusdiv', title: 'Discussion', context: 'normal' }, { id: 'commentsdiv', title: 'Comments', context: 'normal' },
	{ id: 'slugdiv', title: 'Slug', context: 'normal' }, { id: 'authordiv', title: 'Author', context: 'normal' },
];
// @ports wp-admin/includes/screen.php get_hidden_meta_boxes 7.2 (the defaults for a user who has not chosen)
const DEFAULT_HIDDEN = ['slugdiv', 'trackbacksdiv', 'postcustom', 'postexcerpt', 'commentstatusdiv', 'commentsdiv', 'authordiv', 'revisionsdiv'];

// @ports wp-admin/includes/media.php edit_form_image_editor 7.2 (images and other files; no audio/video players)
async function edit_form_image_editor(wp: WP, post: Post): Promise<string> {
	const id = post.ID;
	const thumb = await wp_get_attachment_image_src(wp, post, [900, 450], true);
	const alt = String(await get_post_meta(wp, id, '_wp_attachment_image_alt'));
	const file = await get_attached_file(wp, id) || '';
	let holder = '';
	if (wp_attachment_is_image(post, file)) {
		const button = `<input type='button' id='imgedit-open-btn-${id}' onclick='imageEdit.open( ${id}, "${wp_create_nonce(wp, `image_editor-${id}`)}" )' class='button' value='Edit Image' /> <span class='spinner'></span>`;
		holder = `		<div class="imgedit-response" id="imgedit-response-${id}"></div>

		<div class="wp_attachment_image wp-clearfix" id="media-head-${id}">
			<p id="thumbnail-head-${id}"><img class="thumbnail" src="${thumb ? thumb[0] : ''}" style="max-width:100%" alt="" /></p>
			<p>${button}</p>
		</div>
		<div style="display:none" class="image-editor" id="image-editor-${id}">
				</div>
		`;
	} else if (thumb) {
		holder = `		<div class="wp_attachment_image wp-clearfix" id="media-head-${id}">
			<p id="thumbnail-head-${id}">
				<img class="thumbnail" src="${thumb[0]}" style="max-width:100%" alt="" />
			</p>
		</div>
		`;
	}
	const is_image = post.post_mime_type.startsWith('image');
	const alt_fields = is_image ? `		<p class="attachment-alt-text">
			<label for="attachment_alt"><strong>Alternative Text</strong></label><br />
			<textarea class="widefat" name="_wp_attachment_image_alt" id="attachment_alt" aria-describedby="alt-text-description">${esc_attr(alt)}</textarea>
		</p>
		<p class="attachment-alt-text-description" id="alt-text-description">
		<a href="https://www.w3.org/WAI/tutorials/images/decision-tree/" target="_blank">Learn how to describe the purpose of the image<span class="screen-reader-text"> (opens in a new tab)</span><span aria-hidden="true" class="dashicons dashicons-external"></span></a>. Leave empty if the image is purely decorative.		</p>
	` : '';
	// wp_editor( format_to_edit( content ), 'attachment_content' ): quicktags only, and the editor's stylesheet the first time.
	wp.assets.styles.done.add('editor-buttons');
	return `		<div class="wp_attachment_holder wp-clearfix">
	${holder}</div>
	<div class="wp_attachment_details edit-form-section">
	${alt_fields}
		<p>
			<label for="attachment_caption"><strong>
				${is_image ? 'Image Caption' : 'Short Description'}			</strong></label><br />
			<textarea class="widefat" name="excerpt" id="attachment_caption">${post.post_excerpt}</textarea>
		</p>


	<label for="attachment_content" class="attachment-content-description"><strong>Description</strong>
	${/^(audio|video)\//.test(post.post_mime_type) ? ': Displayed on attachment pages.' : ''}	</label>
	<div id="wp-attachment_content-wrap" class="wp-core-ui wp-editor-wrap html-active"><link rel='stylesheet' id='editor-buttons-css' href='${wp.siteurl}/wp-includes/css/editor.min.css?ver=7.2' media='all' />
<div id="wp-attachment_content-editor-container" class="wp-editor-container"><div id="qt_attachment_content_toolbar" class="quicktags-toolbar hide-if-no-js"></div><textarea class="wp-editor-area" rows="5" cols="40" name="content" id="attachment_content">${esc_html(post.post_content)}</textarea></div>
</div>


	</div>
	<input type="hidden" id="image-edit-context" value="edit-attachment" />
`;
}

// @ports wp-admin/includes/meta-boxes.php attachment_submit_meta_box 7.2
// @ports wp-admin/includes/media.php attachment_submitbox_metadata 7.2
async function attachment_submit_meta_box(wp: WP, post: Post): Promise<string> {
	const id = post.ID;
	const file = await get_attached_file(wp, id) || '';
	const meta = await wp_get_attachment_metadata(wp, id);
	const url = await wp_get_attachment_url(wp, post) || '';
	const author = await get_user_by(wp.db, 'id', post.post_author);
	const by = author
		? `Uploaded by: <a href="${author.ID === wp.user!.ID ? admin_url(wp, 'profile.php') : admin_url(wp, `user-edit.php?user_id=${author.ID}`)}"><strong>${author.display_name || author.user_nicename}</strong></a>`
		: 'Uploaded by: <strong>(no author)</strong>';
	let uploaded_to = '';
	if (post.post_parent) {
		const parent = await get_post(wp, post.post_parent);
		if (parent && (parent.post_status === 'publish' || (await can_post(wp, parent, 'edit')))) {
			uploaded_to = `
				<div class="misc-pub-section misc-pub-uploadedto">
									Uploaded to: <a href="${admin_url(wp, `post.php?post=${parent.ID}&action=edit`)}"><strong>${parent.post_title || '(no title)'}</strong></a>
							</div>
			`;
		}
	}
	const ext = /^.*?\.(\w+)$/.exec(file)?.[1];
	const filetype = ext ? esc_html(ext.toUpperCase()) : post.post_mime_type.replace('image/', '').toUpperCase();
	const bytes = meta && Number(meta.filesize) > 0 ? Number(meta.filesize) : 0;
	const size = bytes ? `
			<div class="misc-pub-section misc-pub-filesize">
			File size: <strong>${size_format(bytes)}</strong>
		</div>
		` : '';
	const dims = meta && meta.width !== undefined && meta.height !== undefined ? `			<div class="misc-pub-section misc-pub-dimensions">
			Dimensions: <strong><span id='media-dims-${id}'>${meta.width} by ${meta.height} pixels</span></strong>
		</div>
		` : '';
	const original = meta && meta.original_image ? `			<div class="misc-pub-section misc-pub-original-image word-wrap-break-word">
			Original image:			<a href="${esc_url(await wp_get_original_image_url(wp, post) || '')}">
				<strong>${esc_html(meta.original_image)}</strong>
			</a>
		</div>
		` : '';
	const can_delete = await can_post(wp, post, 'delete');
	return `<div class="submitbox" id="submitpost">

<div id="minor-publishing">

	<div style="display:none;">
	<p class="submit"><input type="submit" name="save" id="save" class="button" value="Save"  /></p></div>


<div id="misc-publishing-actions">
	<div class="misc-pub-section curtime misc-pub-curtime">
		<span id="timestamp">
			Uploaded on: <b>${mysql2date('M j, Y \\a\\t H:i', post.post_date)}</b>		</span>
	</div><!-- .misc-pub-section -->

		<div class="misc-pub-section misc-pub-uploadedby word-wrap-break-word">
					${by}
			</div>

	${uploaded_to}
	<div class="misc-pub-section misc-pub-attachment">
		<label for="attachment_url">File URL:</label>
		<input type="text" class="widefat urlfield ltr" readonly="readonly" name="attachment_url" id="attachment_url" value="${esc_attr(url)}" />
		<span class="copy-to-clipboard-container">
			<button type="button" class="button copy-attachment-url edit-media" data-clipboard-target="#attachment_url">Copy URL to clipboard</button>
			<span class="success hidden" aria-hidden="true">Copied!</span>
		</span>
	</div>
	<div class="misc-pub-section misc-pub-download">
		<a href="${esc_url(url)}" download>Download file</a>
	</div>
	<div class="misc-pub-section misc-pub-filename">
		File name: <strong>${esc_html(file.slice(file.lastIndexOf('/') + 1))}</strong>
	</div>
	<div class="misc-pub-section misc-pub-filetype">
		File type:		<strong>
		${filetype}		</strong>
	</div>

	${size}${dims}${original}</div><!-- #misc-publishing-actions -->
<div class="clear"></div>
</div><!-- #minor-publishing -->

<div id="major-publishing-actions">
	<div id="delete-action">
	${can_delete ? `<a class="submitdelete deletion" onclick='return showNotice.warn();' href="${admin_url(wp, `post.php?post=${id}&amp;action=delete&amp;_wpnonce=${wp_create_nonce(wp, `delete-post_${id}`)}`)}">Delete permanently</a>` : ''}	</div>

	<div id="publishing-action">
		<span class="spinner"></span>
		<input name="original_publish" type="hidden" id="original_publish" value="Update" />
		<input name="save" type="submit" class="button button-primary button-large" id="publish" value="Update" />
	</div>
	<div class="clear"></div>
</div><!-- #major-publishing-actions -->

</div>

	`;
}

// @ports wp-admin/includes/meta-boxes.php post_comment_status_meta_box 7.2
export const post_comment_status_meta_box = (post: Post) => `<input name="advanced_view" type="hidden" value="1" />
<p class="meta-options">
	<label for="comment_status" class="selectit"><input name="comment_status" type="checkbox" id="comment_status" value="open" ${post.comment_status === 'open' ? " checked='checked'" : ''} /> Allow comments</label><br />
	<label for="ping_status" class="selectit"><input name="ping_status" type="checkbox" id="ping_status" value="open" ${post.ping_status === 'open' ? " checked='checked'" : ''} />
		Allow <a href="https://wordpress.org/documentation/article/introduction-to-blogging/#managing-comments">trackbacks and pingbacks</a>	</label>
	</p>
	`;

// @ports wp-admin/includes/meta-boxes.php post_comment_meta_box 7.2 (the list loads by ajax when there are comments)
export async function post_comment_meta_box(wp: WP, post: Post): Promise<string> {
	const total = (await wp.db.prepare("SELECT COUNT(*) n FROM wp_comments WHERE comment_post_ID = ? AND comment_approved IN ('0', '1')").bind(post.ID).first<{ n: number }>())?.n ?? 0;
	const referer = esc_attr(wp.url.pathname + wp.url.search).replaceAll('&amp;', '&#038;'); // wp_referer_field(): the request URI
	return `<input type="hidden" id="add_comment_nonce" name="add_comment_nonce" value="${wp_create_nonce(wp, 'add-comment')}" />	<p class="hide-if-no-js" id="add-new-comment"><button type="button" class="button" onclick="window.commentReply && commentReply.addcomment(${post.ID});">Add Comment</button></p>
	<input type="hidden" id="_ajax_fetch_list_nonce" name="_ajax_fetch_list_nonce" value="${wp_create_nonce(wp, 'fetch-list-WP_Post_Comments_List_Table')}" /><input type="hidden" name="_wp_http_referer" value="${referer}" /><table class="widefat fixed striped table-view-list comments wp-list-table comments-box" style="display:none;">
	<tbody id="the-comment-list"
		 data-wp-lists='list:comment'		>
			</tbody>
</table>
		${total < 1 ? '<p id="no-comments">No comments yet.</p>' : `<p class="hide-if-no-js" id="show-comments"><a href="#commentstatusdiv" onclick="commentsBox.load(${total});return false;">Show comments</a> <span class="spinner"></span></p>`}${wp_comment_trashnotice()}
	`;
}

// @ports wp-admin/includes/meta-boxes.php post_slug_meta_box 7.2
export const post_slug_meta_box = (post: Post) => `<label class="screen-reader-text" for="post_name">
	Slug</label><input name="post_name" type="text" class="large-text" id="post_name" value="${esc_attr(post.post_name)}" />
	`;

// @ports wp-admin/includes/meta-boxes.php post_author_meta_box 7.2
// @ports wp-includes/user.php wp_dropdown_users 7.2 (capability edit_posts, "display name (login)")
export async function post_author_meta_box(wp: WP, post: Post): Promise<string> {
	const { results } = await wp.db.prepare("SELECT u.ID, u.display_name, u.user_login, m.meta_value caps FROM wp_users u JOIN wp_usermeta m ON m.user_id = u.ID AND m.meta_key = 'wp_capabilities' ORDER BY u.display_name COLLATE NOCASE").all<{ ID: number; display_name: string; user_login: string; caps: string }>();
	const roles = (await get_option(wp, 'wp_user_roles', {})) as Record<string, { capabilities: Record<string, boolean> }>;
	const users = results.filter(u => [...u.caps.matchAll(/s:\d+:"([^"]+)";b:1/g)].some(m => roles[m[1]]?.capabilities.edit_posts));
	const selected = post.post_author || wp.user!.ID;
	return `<label class="screen-reader-text" for="post_author_override">
	Author</label>
	<select name='post_author_override' id='post_author_override' class=''>
${users.map(u => `	<option value='${u.ID}'${u.ID === selected ? " selected='selected'" : ''}>${esc_html(u.display_name)} (${esc_html(u.user_login)})</option>\n`).join('')}</select>`;
}

// @ports wp-admin/includes/class-wp-screen.php WP_Screen::render_screen_options 7.2 (boxes, layout, additional settings)
function screen_options(hidden: string[], columns: number, reordering: boolean): string {
	const boxes = BOXES.filter(b => b.id !== 'submitdiv').map(b => `<label for="${b.id}-hide"><input class="hide-postbox-tog" name="${b.id}-hide" type="checkbox" id="${b.id}-hide" value="${b.id}" ${hidden.includes(b.id) ? '' : " checked='checked'"} />${b.title}</label>`).join('');
	return `		<fieldset class="metabox-prefs">
		<legend>Screen elements</legend>
		<p>
			Some screen elements can be shown or hidden by using the checkboxes.			Expand or collapse the elements by clicking on their headings, and arrange them by dragging their headings or by clicking on the up and down arrows.							Use the setting below to control whether screen elements can be rearranged.					</p>
		<div class="metabox-prefs-container">
		${boxes}		</div>
		</fieldset>
				<fieldset class='columns-prefs'>
		<legend class="screen-layout">Layout</legend>
					<label class="columns-prefs-1">
			<input type='radio' name='screen_columns' value='1' ${columns === 1 ? " checked='checked'" : ''} />
			1 column			</label>
					<label class="columns-prefs-2">
			<input type='radio' name='screen_columns' value='2' ${columns === 2 ? " checked='checked'" : ''} />
			2 columns			</label>
				</fieldset>
		<fieldset class="metabox-prefs additional-settings-prefs"><legend>Additional settings</legend><input class="meta-box-reordering-toggle" name="meta-box-reordering" type="checkbox" id="meta-box-reordering" value="enabled"${reordering ? " checked='checked'" : ''} /><label for="meta-box-reordering">Allow screen elements to be rearranged</label><span class="editor-expand hidden"><input type="checkbox" id="editor-expand-toggle" checked='checked' /><label for="editor-expand-toggle">Enable full-height editor and distraction-free functionality.</label></span></fieldset>
`;
}

// @ports wp-admin/includes/post.php _admin_notice_post_locked 7.2 (not locked: the hidden dialog heartbeat fills in)
const _admin_notice_post_locked = (wp: WP, back: [string, string] = [admin_url(wp, 'edit.php?post_type=attachment'), 'Media']) => `	<div id="post-lock-dialog" class="notification-dialog-wrap hidden">
	<div class="notification-dialog-background"></div>
	<div class="notification-dialog">
			<div class="post-taken-over">
			<div class="post-locked-avatar"></div>
			<p class="wp-tab-first" tabindex="0">
			<span class="currently-editing"></span><br />
			<span class="locked-saving hidden"><img src="${admin_url(wp, 'images/spinner-2x.gif')}" width="16" height="16" alt="" /> Saving revision&hellip;</span>
			<span class="locked-saved hidden">Your latest changes were saved as a revision.</span>
			</p>
						<p><a class="button button-primary wp-tab-last" href="${back[0]}">${back[1]}</a></p>
		</div>
			</div>
	</div>
	`;
// @ports wp-admin/includes/post.php wp_local_storage_notice 7.2
const LOCAL_STORAGE_NOTICE = '<div class="notice is-dismissible hidden" id="local-storage-notice"><p class="local-restore">The backup of this post in your browser is different from the version below.<button class="button restore-backup" type="button">Restore the backup</button></p><p class="help">This will replace the current editor content with the last backup version. You can use undo and redo in the editor to get the old content back or to return to the restored version.</p></div>';
// @ports wp-admin/includes/class-wp-list-table.php WP_List_Table::_js_vars 7.2 (the Comments box's table, printed twice as WordPress does)
const LIST_ARGS = (screen = 'attachment') => `<script>
var list_args = {"class":"WP_Post_Comments_List_Table","screen":{"id":"${screen}","base":"post"}};
</script>
`;

// @ports wp-admin/edit-form-advanced.php 7.2 (attachments)
// @ports wp-admin/includes/post.php get_sample_permalink_html 7.2 (attachments)
export async function edit_form_advanced(wp: WP, post: Post): Promise<Response> {
	// $messages['attachment']: "Media file updated." for every message number.
	const n = Number(wp.url.searchParams.get('message'));
	const message = n >= 1 && n <= 10 ? '<div class="notice notice-success is-dismissible updated" id="message"><p>Media file updated.</p></div>' : '';
	const id = post.ID;
	const uid = wp.user!.ID;
	const lock = await wp_set_post_lock(wp, id);
	const hidden_meta = await get_user_meta(wp.db, uid, 'metaboxhidden_attachment');
	const hidden = Array.isArray(hidden_meta) || (hidden_meta && typeof hidden_meta === 'object') ? Object.values(hidden_meta as object) as string[] : DEFAULT_HIDDEN;
	const closed = Object.values((await get_user_meta(wp.db, uid, 'closedpostboxes_attachment')) || {}) as string[];
	const columns = Number(await get_user_meta(wp.db, uid, 'screen_layout_attachment')) || 2;
	const referer = wp_get_referer(wp);
	const http_referer = `/wp-admin/post.php?post=${id}&#038;action=edit`;
	const link = await get_attachment_link(wp, post);
	const prefix = link.endsWith(`${post.post_name}/`) ? link.slice(0, -(post.post_name.length + 1)) : '';
	const permalink = prefix
		? `<span id="sample-permalink"><a href="${esc_url(link)}">${prefix}<span id="editable-post-name">${esc_html(post.post_name)}</span>/</a></span>
&lrm;<span id="edit-slug-buttons"><button type="button" class="edit-slug button button-small hide-if-no-js" aria-label="Edit permalink">Edit</button></span>
<span id="editable-post-name-full">${esc_html(post.post_name)}</span>`
		: `<a id="sample-permalink" href="${esc_url(link)}">${link}</a>`;
	const box = async (b: typeof BOXES[number]) => {
		const inside = b.id === 'submitdiv' ? await attachment_submit_meta_box(wp, post) : b.id === 'commentstatusdiv' ? post_comment_status_meta_box(post)
			: b.id === 'commentsdiv' ? await post_comment_meta_box(wp, post) : b.id === 'slugdiv' ? post_slug_meta_box(post) : await post_author_meta_box(wp, post);
		return postbox(b, inside, closed.includes(b.id), hidden.includes(b.id));
	};
	const side = (await Promise.all(BOXES.filter(b => b.context === 'side').map(box))).join('');
	const normal = (await Promise.all(BOXES.filter(b => b.context === 'normal').map(box))).join('');
	const body = `<div class="wrap">
<h1 class="wp-heading-inline">
Edit Media</h1>

 <a href="${admin_url(wp, 'media-new.php')}" class="page-title-action">Add Media File</a>
<hr class="wp-header-end">

${message}<div class="notice error hidden" id="lost-connection-notice"><p><span class="spinner"></span> <strong>Connection lost.</strong> Saving has been disabled until you are reconnected. <span class="hide-if-no-sessionstorage">This post is being backed up in your browser, just in case.</span></p></div><form name="post" action="post.php" method="post" id="post"
>
<input type="hidden" id="_wpnonce" name="_wpnonce" value="${wp_create_nonce(wp, `update-post_${id}`)}" /><input type="hidden" name="_wp_http_referer" value="${http_referer}" /><input type="hidden" id="user-id" name="user_ID" value="${uid}" />
<input type="hidden" id="hiddenaction" name="action" value="editpost" />
<input type="hidden" id="originalaction" name="originalaction" value="editpost" />
<input type="hidden" id="post_author" name="post_author" value="${esc_attr(String(post.post_author))}" />
<input type="hidden" id="post_type" name="post_type" value="attachment" />
<input type="hidden" id="original_post_status" name="original_post_status" value="${esc_attr(post.post_status)}" />
<input type="hidden" id="referredby" name="referredby" value="${referer ? esc_url(referer) : ''}" />
${lock ? `<input type="hidden" id="active_post_lock" value="${lock.join(':')}" />\n` : ''}	<input type="hidden" name="_wp_original_http_referer" value="${esc_attr(referer)}" /><input type='hidden' id='post_ID' name='post_ID' value='${id}' /><input type="hidden" id="meta-box-order-nonce" name="meta-box-order-nonce" value="${wp_create_nonce(wp, 'meta-box-order')}" /><input type="hidden" id="closedpostboxesnonce" name="closedpostboxesnonce" value="${wp_create_nonce(wp, 'closedpostboxes')}" />

<div id="poststuff">
<div id="post-body" class="metabox-holder columns-${columns}">
<div id="post-body-content">

<div id="titlediv">
<div id="titlewrap">
		<label class="screen-reader-text" id="title-prompt-text" for="title">Add title</label>
	<input type="text" name="post_title" size="30" value="${esc_attr(post.post_title)}" id="title" spellcheck="true" autocomplete="off" />
	</div>
	<div class="inside">
		<div id="edit-slug-box" class="hide-if-no-js">
			<strong>Permalink:</strong>
${permalink}
	</div>
			</div>
	<input type="hidden" id="samplepermalinknonce" name="samplepermalinknonce" value="${wp_create_nonce(wp, 'samplepermalink')}" /></div><!-- /titlediv -->
${await edit_form_image_editor(wp, post)}</div><!-- /post-body-content -->

<div id="postbox-container-1" class="postbox-container">
<div id="side-sortables" class="meta-box-sortables">${side}</div></div>
<div id="postbox-container-2" class="postbox-container">
<div id="normal-sortables" class="meta-box-sortables">${normal}</div><div id="advanced-sortables" class="meta-box-sortables"></div></div>
</div><!-- /post-body -->
<br class="clear" />
</div><!-- /poststuff -->
</form>
</div>

${await wp_comment_reply(wp, 'single')}


`;
	return admin_page(wp, {
		title: 'Edit Media', hook_suffix: 'post.php', screen_id: 'attachment', parent_file: 'upload.php', submenu_file: 'upload.php', typenow: 'attachment',
		scripts: ['admin-comments', 'post', 'image-edit'], styles: ['imgareaselect'], late_scripts: ['quicktags', 'wplink', 'jquery-ui-autocomplete'],
		screen: { help_tabs: HELP_TABS, help_sidebar: HELP_SIDEBAR, options: screen_options(hidden, columns, true), nonce: wp_create_nonce(wp, 'screen-options-nonce') },
		body,
		// @ports wp-admin/includes/misc.php wp_page_reload_on_back_button_js 7.2
		head: `	<script>
		if ( typeof performance !== 'undefined' && performance.navigation && performance.navigation.type === 2 ) {
			document.location.reload( true );
		}
	</script>
	`,
		admin_footer: _admin_notice_post_locked(wp) + LOCAL_STORAGE_NOTICE + LIST_ARGS() + LIST_ARGS(),
		after_scripts: EDITOR_FOOTER(wp, ['attachment_content', 'replycontent']),
		editing: post,
	});
}

// ---- Posts and pages (a theme turned the block editor off) ----

const PAGE_HELP_TABS = [
	{ id: 'about-pages', title: 'About Pages', content: '<p>Pages are similar to posts in that they have a title, body text, and associated metadata, but they are different in that they are not part of the chronological blog stream, kind of like permanent posts. Pages are not categorized or tagged, but can have a hierarchy. You can nest pages under other pages by making one the &#8220;Parent&#8221; of the other, creating a group of pages.</p><p>Creating a Page is very similar to creating a Post, and the screens can be customized in the same way using drag and drop, the Screen Options tab, and expanding/collapsing boxes as you choose. This screen also has the distraction-free writing space, available in both the Visual and Code modes via the Fullscreen buttons. The Page editor mostly works the same as the Post editor, but there are some Page-specific features in the Page Attributes box.</p>' },
	{ id: 'inserting-media', title: 'Inserting Media', content: '<p>You can upload and insert media (images, audio, documents, etc.) by clicking the Add Media button. You can select from the images and files already uploaded to the Media Library, or upload new media to add to your page or post. To create an image gallery, select the images to add and click the &#8220;Create a new gallery&#8221; button.</p><p>You can also embed media from many popular websites including Twitter, YouTube, Flickr and others by pasting the media URL on its own line into the content of your post/page. <a href="https://wordpress.org/documentation/article/embeds/">Learn more about embeds</a>.</p>' },
	{ id: 'page-attributes', title: 'Page Attributes', content: '<p><strong>Parent</strong> &mdash; You can arrange your pages in hierarchies. For example, you could have an &#8220;About&#8221; page that has &#8220;Life Story&#8221; and &#8220;My Dog&#8221; pages under it. There are no limits to how many levels you can nest pages.</p><p><strong>Template</strong> &mdash; Some themes have custom templates you can use for certain pages that might have additional features or custom layouts. If so, you&#8217;ll see them in this dropdown menu.</p><p><strong>Order</strong> &mdash; Pages are usually ordered alphabetically, but you can choose your own order by entering a number (1 for first, etc.) in this field.</p>' },
];
const PAGE_HELP_SIDEBAR = '<p><strong>For more information:</strong></p><p><a href="https://wordpress.org/documentation/article/pages-add-new-screen/">Documentation on Adding New Pages</a></p><p><a href="https://wordpress.org/documentation/article/pages-screen/">Documentation on Editing Pages</a></p><p><a href="https://wordpress.org/support/forums/">Support forums</a></p>';

// @ports wp-admin/includes/meta-boxes.php register_and_do_post_meta_boxes 7.2 (a page or a theme's post type: no post formats or
// trackbacks)
async function register_and_do_post_meta_boxes(wp: WP, post: Post) {
	const { add_meta_box } = await import('./includes/template');
	const boxes = await import('./includes/meta-boxes');
	const { current_user_can } = await import('../wp-includes/capabilities');
	const { current_theme_supports, get_page_templates } = await import('../wp-includes/theme');
	const { do_action } = await import('../wp-includes/plugin');
	const { get_post_type_object, wp_get_latest_revision_id_and_total_count } = await import('../wp-includes/post');
	const { get_object_taxonomies, get_taxonomy } = await import('../wp-includes/taxonomy');
	const type = post.post_type;
	const type_object = get_post_type_object(wp, type)!;
	const thumbnail_support = current_theme_supports(wp, 'post-thumbnails') && post_type_supports(wp, type, 'thumbnail');
	// We should aim to show the revisions meta box only when there are revisions.
	let publish_callback_args: Record<string, unknown> = { __back_compat_meta_box: true };
	if (post_type_supports(wp, type, 'revisions') && post.post_status !== 'auto-draft') {
		const revisions = await wp_get_latest_revision_id_and_total_count(wp, post.ID);
		if (revisions.count > 1) {
			publish_callback_args = { revisions_count: revisions.count, revision_id: revisions.latest_id, __back_compat_meta_box: true };
			add_meta_box(wp, 'revisionsdiv', 'Revisions', (w, p) => boxes.post_revisions_meta_box(w, p as Post), type, 'normal', 'core', { __back_compat_meta_box: true });
		}
	}
	add_meta_box(wp, 'submitdiv', 'Publish', (w, p, box) => boxes.post_submit_meta_box(w, p as Post, box as { args: Record<string, unknown> | null }), type, 'side', 'core', publish_callback_args);
	// All taxonomies (their default boxes: a category list for a hierarchical one, else a tag box).
	for (const tax_name of get_object_taxonomies(wp, type)) {
		const taxonomy = get_taxonomy(wp, tax_name)!;
		if (!taxonomy.show_ui) continue;
		const callback = taxonomy.hierarchical ? boxes.post_categories_meta_box : boxes.post_tags_meta_box;
		add_meta_box(wp, taxonomy.hierarchical ? `${tax_name}div` : `tagsdiv-${tax_name}`, taxonomy.labels.name, (w, p, box) => callback(w, p as Post, box as { args: Record<string, unknown> | null }), type, 'side', 'core', { taxonomy: tax_name, __back_compat_meta_box: true });
	}
	if (post_type_supports(wp, type, 'page-attributes') || get_page_templates(wp, type).length > 0) {
		add_meta_box(wp, 'pageparentdiv', type_object.labels.attributes, (w, p) => boxes.page_attributes_meta_box(w, p as Post), type, 'side', 'core', { __back_compat_meta_box: true });
	}
	if (thumbnail_support && (await current_user_can(wp, 'upload_files'))) {
		add_meta_box(wp, 'postimagediv', esc_html(type_object.labels.featured_image), (w, p) => boxes.post_thumbnail_meta_box(w, p as Post), type, 'side', 'low', { __back_compat_meta_box: true });
	}
	// (the theme's post type supports: Divi adds excerpts to pages)
	if (post_type_supports(wp, type, 'excerpt')) add_meta_box(wp, 'postexcerpt', 'Excerpt', (w, p) => boxes.post_excerpt_meta_box(w, p as Post), type, 'normal', 'core', { __back_compat_meta_box: true });
	if (post_type_supports(wp, type, 'custom-fields')) add_meta_box(wp, 'postcustom', 'Custom Fields', (w, p) => boxes.post_custom_meta_box(w, p as Post), type, 'normal', 'core', { __back_compat_meta_box: true, __block_editor_compatible_meta_box: true });
	// comments_open() || pings_open() || the type supports comments
	if (post.comment_status === 'open' || post.ping_status === 'open' || post_type_supports(wp, type, 'comments')) {
		add_meta_box(wp, 'commentstatusdiv', 'Discussion', (_w, p) => post_comment_status_meta_box(p as Post), type, 'normal', 'core', { __back_compat_meta_box: true });
	}
	if (['publish', 'private'].includes(post.post_status) && (post.comment_status === 'open' || post.ping_status === 'open' || Number(post.comment_count) > 0 || post_type_supports(wp, type, 'comments'))) {
		add_meta_box(wp, 'commentsdiv', 'Comments', (w, p) => post_comment_meta_box(w, p as Post), type, 'normal', 'core', { __back_compat_meta_box: true });
	}
	if (!(post.post_status === 'pending' && !(await current_user_can(wp, type_object.cap.publish_posts)))) add_meta_box(wp, 'slugdiv', 'Slug', (_w, p) => post_slug_meta_box(p as Post), type, 'normal', 'core', { __back_compat_meta_box: true });
	if (post_type_supports(wp, type, 'author') && (await current_user_can(wp, type_object.cap.edit_others_posts))) add_meta_box(wp, 'authordiv', 'Author', (w, p) => post_author_meta_box(w, p as Post), type, 'normal', 'core', { __back_compat_meta_box: true });
	await do_action(wp, 'add_meta_boxes', type, post);
	await do_action(wp, `add_meta_boxes_${type}`, post);
	for (const context of ['normal', 'advanced', 'side']) await do_action(wp, 'do_meta_boxes', type, context, post);
}

// @ports wp-includes/class-wp-editor.php _WP_Editors::editor 7.2 (the post's editor: Visual and Code tabs where WordPress gives
// rich editing, else Code only; Visual first unless the settings say otherwise)
// @ports wp-includes/formatting.php format_for_editor 7.2
async function wp_editor_content(wp: WP, content: string): Promise<{ html: string; rich: boolean }> {
	const { apply_filters } = await import('../wp-includes/plugin');
	const { user_can_richedit } = await import('./edit-form-blocks');
	const settings = await apply_filters(wp, 'wp_editor_settings', { default_editor: '', tinymce: true }, 'content') as { default_editor: string; tinymce: boolean };
	const rich = settings.tinymce && user_can_richedit(wp, String(await get_user_meta(wp.db, wp.user!.ID, 'rich_editing')));
	if (rich && settings.default_editor === 'html') throw new Error("WordPress's classic editor opening in Code mode with the Visual editor available is not ported yet.");
	if (rich && (await get_user_setting_editor(wp)) === 'html') throw new Error("WordPress's classic editor with the user's last choice of Code mode is not ported yet.");
	// htmlspecialchars( …, ENT_NOQUOTES ) for TinyMCE's textarea; esc_textarea otherwise
	const text = rich ? content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') : esc_html(content);
	const tabs = rich ? `<button type="button" id="content-tmce" aria-pressed="true" class="wp-switch-editor switch-tmce" data-wp-editor-id="content">Visual</button>
<button type="button" id="content-html" class="wp-switch-editor switch-html" data-wp-editor-id="content">Code</button>
` : '';
	// wp_print_styles( 'editor-buttons' ) in the first editor, where nothing printed it in the head (wp_enqueue_editor() does)
	const buttons_css = wp.assets.styles.done.has('editor-buttons') ? '' : `<link rel='stylesheet' id='editor-buttons-css' href='${wp.siteurl}/wp-includes/css/editor.min.css?ver=7.2' media='all' />\n`;
	wp.assets.styles.done.add('editor-buttons');
	return { rich, html: `	<div id="wp-content-wrap" class="wp-core-ui wp-editor-wrap ${rich ? 'tmce' : 'html'}-active has-dfw">${buttons_css}<div id="wp-content-editor-tools" class="wp-editor-tools hide-if-no-js"><div id="wp-content-media-buttons" class="wp-media-buttons"><button type="button" id="insert-media-button" class="button insert-media add_media" data-editor="content" aria-haspopup="dialog" aria-controls="wp-media-modal"><span class="wp-media-buttons-icon" aria-hidden="true"></span> Add Media</button></div>
<div class="wp-editor-tabs">${tabs}</div>
</div>
<div id="wp-content-editor-container" class="wp-editor-container"><div id="ed_toolbar" class="quicktags-toolbar hide-if-no-js"></div><textarea class="wp-editor-area" style="height: 300px"${rich ? ' autocomplete="off"' : ''} cols="40" name="content" id="content">${text}</textarea></div>
</div>
` };
}
// wp_default_editor(): the user's last choice (the editor user setting)
const get_user_setting_editor = async (wp: WP) => (await import('../wp-includes/option')).get_user_setting(wp, 'editor', '');

// @ports wp-admin/edit-form-advanced.php 7.2 (a page or a theme's post type, editing it: post.php; a post's own boxes and help
// are not ported)
// @ports wp-admin/includes/post.php get_sample_permalink_html 7.2 (a published page with pretty permalinks)
export async function edit_form_advanced_post(wp: WP, post: Post): Promise<Response> {
	if (post.post_type === 'post') throw new Error(`WordPress's classic editor for a ${post.post_type} (edit-form-advanced.php) is not ported yet.`);
	const id = post.ID;
	const uid = wp.user!.ID;
	const type = post.post_type;
	const { get_post_type_object, is_post_type_viewable } = await import('../wp-includes/post');
	const { current_user_can } = await import('../wp-includes/capabilities');
	const type_object = get_post_type_object(wp, type)!;
	const page = type === 'page';
	const viewable = is_post_type_viewable(wp, type);
	// The message after a save ($messages: a post's for a type that has none of its own; no post_updated_messages filters; a
	// revision restored throws)
	let message = '';
	if (wp.url.searchParams.has('message')) {
		const n = Math.abs(parseInt(wp.url.searchParams.get('message') ?? '', 10) || 0);
		if (n === 5) throw new Error("The classic editor's message for a revision restored is not ported yet.");
		const { get_permalink, get_preview_post_link } = await import('../wp-includes/link-template');
		const word = page ? 'page' : 'post', Word = page ? 'Page' : 'Post';
		const link = (url: string, text: string, blank = false) => (viewable ? ` <a${blank ? ' target="_blank"' : ''} href="${esc_url(url)}">${text}</a>` : '');
		const view = link(get_permalink(wp, post), `View ${word}`), preview = link(get_preview_post_link(wp, post), `Preview ${word}`, true), scheduled = link(get_permalink(wp, post), `Preview ${word}`, true);
		const date = `${mysql2date('M j, Y', post.post_date)} at ${mysql2date('H:i', post.post_date)}`;
		const messages: string[] = ['', `${Word} updated.${view}`, 'Custom field updated.', 'Custom field deleted.', `${Word} updated.`, '', `${Word} published.${view}`,
			`${Word} saved.`, `${Word} submitted.${preview}`, `${Word} scheduled for: <strong>${date}</strong>.${scheduled}`, `${Word} draft updated.${preview}`];
		const { wp_get_admin_notice } = await import('../wp-includes/functions');
		if (messages[n]) message = wp_get_admin_notice(messages[n], { type: 'success', dismissible: true, id: 'message', additional_classes: ['updated'] });
	}
	wp.globals.post = post as unknown as typeof wp.globals.post; // global $post (post.php)
	const { add_action, do_action } = await import('../wp-includes/plugin');
	const { wp_enqueue_script, wp_enqueue_style } = await import('../wp-includes/class-wp-scripts');
	const { wp_enqueue_media, wp_print_media_templates } = await import('../wp-includes/media');
	// wp-admin/admin.php has queued these before post.php runs (admin_page queues them again: no change)
	wp_enqueue_style(wp, 'admin-bar');
	wp_enqueue_script(wp, 'common', 'admin-bar');
	// @ports wp-admin/post.php 7.2 (edit, the classic screen: the lock's autosave, the comments' scripts where the type has
	// comments; no comment hotkeys)
	wp_enqueue_script(wp, 'autosave');
	if (post_type_supports(wp, type, 'comments')) wp_enqueue_script(wp, 'admin-comments');
	wp_enqueue_script(wp, 'post');
	// wp_editor_expand: the full-height editor, on unless the user turned it off
	const { get_user_setting } = await import('../wp-includes/option');
	wp_enqueue_script(wp, 'editor-expand');
	const editor_expand = (await get_user_setting(wp, 'editor_expand', 'on')) === 'on';
	// add_thickbox(); wp_enqueue_media( array( 'post' => $post->ID ) )
	const { current_theme_supports } = await import('../wp-includes/theme');
	if (current_theme_supports(wp, 'post-thumbnails')) {
		wp_enqueue_script(wp, 'thickbox');
		wp_enqueue_style(wp, 'thickbox');
		await wp_enqueue_media(wp, { post });
	}
	if (await wp.db.prepare("SELECT 1 FROM wp_posts WHERE post_parent = ? AND post_type = 'revision' AND post_name LIKE ?").bind(id, `${id}-autosave%`).first()) throw new Error("The classic editor with an autosave of the post is not ported yet.");
	await register_and_do_post_meta_boxes(wp, post);
	// The comment reply box (a type with comments) and the Comments box (as register_and_do_post_meta_boxes decides it)
	const comments = post_type_supports(wp, type, 'comments');
	const comments_box = ['publish', 'private'].includes(post.post_status) && (post.comment_status === 'open' || post.ping_status === 'open' || Number(post.comment_count) > 0 || comments);
	const lock = await wp_set_post_lock(wp, id);
	const hidden = await (await import('./includes/template')).get_hidden_meta_boxes(wp, type);
	const closed = Object.values((await get_user_meta(wp.db, uid, `closedpostboxes_${type}`)) || {}) as string[];
	const columns = Number(await get_user_meta(wp.db, uid, `screen_layout_${type}`)) === 1 ? 1 : 2;
	const referer = wp_get_referer(wp);
	const http_referer = esc_attr(wp.url.pathname + wp.url.search).replaceAll('&amp;', '&#038;');
	const { get_permalink } = await import('../wp-includes/link-template');
	const { get_sample_permalink } = await import('./includes/post');
	// The permalink box: a viewable, public type (a theme's: not ported)
	let slug_box = '';
	if (viewable && type_object.public) {
		if (!page) throw new Error(`The classic editor's permalink for a ${type} is not ported yet.`);
		if (post.post_status !== 'publish') throw new Error("The classic editor's permalink for a post that is not published is not ported yet.");
		const [sample, name] = await get_sample_permalink(wp, post);
		if (!sample.includes('%pagename%')) throw new Error("The classic editor's permalink with plain permalinks is not ported yet.");
		const prefix = sample.slice(0, sample.indexOf('%pagename%'));
		slug_box = `		<div id="edit-slug-box" class="hide-if-no-js">
			<strong>Permalink:</strong>
<span id="sample-permalink"><a href="${esc_url(get_permalink(wp, post))}">${prefix}<span id="editable-post-name">${esc_html(name)}</span>${sample.slice(sample.indexOf('%pagename%') + 10)}</a></span>
&lrm;<span id="edit-slug-buttons"><button type="button" class="edit-slug button button-small hide-if-no-js" aria-label="Edit permalink">Edit</button></span>
<span id="editable-post-name-full">${esc_html(name)}</span>	</div>
			`;
	}
	const { do_meta_boxes, meta_box_prefs } = await import('./includes/template');
	// The page's last editor (_edit_last), or none
	const last = Number(await get_post_meta(wp, id, '_edit_last')) || 0;
	const last_user = last ? await get_user_by(wp.db, 'id', last) : null;
	const when = `${mysql2date('F j, Y', post.post_modified)} at ${mysql2date('g:i a', post.post_modified)}`;
	const last_edit = last_user ? `Last edited by ${esc_html(last_user.display_name)} on ${when}` : `Last edited on ${when}`;
	// What prints in the page's body runs once the head has printed, as in PHP (admin-header.php, then the form)
	let rich_editing = false;
	// _WP_Editors::editor_settings: TinyMCE's body classes name the page template (its file's basename, dots as dashes)
	const template_slug = String((await get_post_meta(wp, id, '_wp_page_template')) || '');
	const page_template_class = !template_slug || template_slug === 'default' ? 'default' : template_slug.replace(/^.*\//, '').replace(/\.php$/, '').replaceAll('.', '-').replace(/[^A-Za-z0-9_-]/g, '');
	const body = async () => {
	const after_title = await do_action(wp, 'edit_form_after_title', post);
	const { html: editor, rich } = await wp_editor_content(wp, post.post_content);
	rich_editing = rich;
	const after_editor = await do_action(wp, 'edit_form_after_editor', post);
	const submitpage = await do_action(wp, page ? 'submitpage_box' : 'submitpost_box', post);
	const side = await do_meta_boxes(wp, type, 'side', post, hidden, closed);
	const normal = await do_meta_boxes(wp, type, 'normal', post, hidden, closed);
	const edit_page_form = await do_action(wp, page ? 'edit_page_form' : 'edit_form_advanced', post);
	const advanced = await do_meta_boxes(wp, type, 'advanced', post, hidden, closed);
	const sidebar = await do_action(wp, 'dbx_post_sidebar', post);
	const form_tag = await do_action(wp, 'post_edit_form_tag', post);
	const form_top = await do_action(wp, 'edit_form_top', post);
	const before_permalink = await do_action(wp, 'edit_form_before_permalink', post);
	return `<div class="wrap">
<h1 class="wp-heading-inline">
${esc_html(type_object.labels.edit_item)}</h1>

${(await current_user_can(wp, type_object.cap.create_posts)) ? ` <a href="${esc_url(admin_url(wp, `post-new.php?post_type=${type}`))}" class="page-title-action">${esc_html(type_object.labels.add_new_item)}</a>` : ''}
<hr class="wp-header-end">

${message}<div class="notice error hidden" id="lost-connection-notice"><p><span class="spinner"></span> <strong>Connection lost.</strong> Saving has been disabled until you are reconnected. <span class="hide-if-no-sessionstorage">This post is being backed up in your browser, just in case.</span></p></div><form name="post" action="post.php" method="post" id="post"
${form_tag}>
<input type="hidden" id="_wpnonce" name="_wpnonce" value="${wp_create_nonce(wp, `update-post_${id}`)}" /><input type="hidden" name="_wp_http_referer" value="${http_referer}" /><input type="hidden" id="user-id" name="user_ID" value="${uid}" />
<input type="hidden" id="hiddenaction" name="action" value="editpost" />
<input type="hidden" id="originalaction" name="originalaction" value="editpost" />
<input type="hidden" id="post_author" name="post_author" value="${esc_attr(String(post.post_author))}" />
<input type="hidden" id="post_type" name="post_type" value="${type}" />
<input type="hidden" id="original_post_status" name="original_post_status" value="${esc_attr(post.post_status)}" />
<input type="hidden" id="referredby" name="referredby" value="${referer ? esc_url(referer) : ''}" />
${lock ? `<input type="hidden" id="active_post_lock" value="${lock.join(':')}" />\n` : ''}	<input type="hidden" name="_wp_original_http_referer" value="${esc_attr(referer)}" /><input type='hidden' id='post_ID' name='post_ID' value='${id}' /><input type="hidden" id="meta-box-order-nonce" name="meta-box-order-nonce" value="${wp_create_nonce(wp, 'meta-box-order')}" /><input type="hidden" id="closedpostboxesnonce" name="closedpostboxesnonce" value="${wp_create_nonce(wp, 'closedpostboxes')}" />

${form_top}<div id="poststuff">
<div id="post-body" class="metabox-holder columns-${columns}">
<div id="post-body-content">

<div id="titlediv">
<div id="titlewrap">
		<label class="screen-reader-text" id="title-prompt-text" for="title">Add title</label>
	<input type="text" name="post_title" size="30" value="${esc_attr(post.post_title)}" id="title" spellcheck="true" autocomplete="off" />
			<a href="#content" class="button-secondary screen-reader-text skiplink" onclick="if (tinymce) { tinymce.execCommand( 'mceFocus', false, 'content' ); }">Skip to Editor</a>
		</div>
	${before_permalink}<div class="inside">
${slug_box}	</div>
	<input type="hidden" id="samplepermalinknonce" name="samplepermalinknonce" value="${wp_create_nonce(wp, 'samplepermalink')}" /></div><!-- /titlediv -->
	${after_title}<div id="postdivrich" class="postarea${editor_expand ? ' wp-editor-expand' : ''}">

${editor}
<table id="post-status-info" role="presentation"><tbody><tr>
	<td id="wp-word-count" class="hide-if-no-js">
	Word count: <span class="word-count">0</span>	</td>
	<td class="autosave-info">
	<span class="autosave-message">&nbsp;</span>
	<span id="last-edit">${last_edit}</span>	</td>
	<td id="content-resize-handle" class="hide-if-no-js"><br /></td>
</tr></tbody></table>

</div>
	${after_editor}</div><!-- /post-body-content -->

<div id="postbox-container-1" class="postbox-container">
${submitpage}${side}</div>
<div id="postbox-container-2" class="postbox-container">
${normal}${edit_page_form}${advanced}</div>
${sidebar}</div><!-- /post-body -->
<br class="clear" />
</div><!-- /poststuff -->
</form>
</div>

${comments ? await wp_comment_reply(wp, 'single') : ''}


`;
	};
	const { apply_the_title } = await import('../wp-includes/post-template');
	const title = apply_the_title(post.post_title);
	const users = (await wp.db.prepare('SELECT COUNT(*) n FROM wp_users').first<{ n: number }>())?.n ?? 0;
	// $_wp_editor_expand and the Screen Options' Layout and Additional settings
	const options = `		<fieldset class="metabox-prefs">
		<legend>Screen elements</legend>
		<p>
			Some screen elements can be shown or hidden by using the checkboxes.			Expand or collapse the elements by clicking on their headings, and arrange them by dragging their headings or by clicking on the up and down arrows.							Use the setting below to control whether screen elements can be rearranged.					</p>
		<div class="metabox-prefs-container">
		${meta_box_prefs(wp, type, hidden)}		</div>
		</fieldset>
				<fieldset class='columns-prefs'>
		<legend class="screen-layout">Layout</legend>
					<label class="columns-prefs-1">
			<input type='radio' name='screen_columns' value='1' ${columns === 1 ? " checked='checked'" : ''} />
			1 column			</label>
					<label class="columns-prefs-2">
			<input type='radio' name='screen_columns' value='2' ${columns === 2 ? " checked='checked'" : ''} />
			2 columns			</label>
				</fieldset>
		<fieldset class="metabox-prefs additional-settings-prefs"><legend>Additional settings</legend><input class="meta-box-reordering-toggle" name="meta-box-reordering" type="checkbox" id="meta-box-reordering" value="enabled" checked='checked' /><label for="meta-box-reordering">Allow screen elements to be rearranged</label><span class="editor-expand hidden"><input type="checkbox" id="editor-expand-toggle"${editor_expand ? " checked='checked'" : ''} /><label for="editor-expand-toggle">Enable full-height editor and distraction-free functionality.</label></span></fieldset>
`;
	void add_action;
	const edit_item = type_object.labels.edit_item;
	return admin_page(wp, {
		title: title ? `${edit_item} &#8220;${title}&#8221;` : edit_item, hook_suffix: 'post.php', screen_id: type, parent_file: `edit.php?post_type=${type}`, submenu_file: `edit.php?post_type=${type}`, typenow: type,
		// (_WP_Editors::enqueue_scripts: the editors' scripts; the post's editor has media buttons: media-upload, wp-embed)
		scripts: [], late_scripts: ['quicktags', 'wplink', 'jquery-ui-autocomplete', 'media-upload', 'wp-embed'], late_first: () => (rich_editing ? ['editor'] : []),
		// (the help tabs: a page's; a theme's post type has none)
		screen: page ? { help_tabs: PAGE_HELP_TABS, help_sidebar: PAGE_HELP_SIDEBAR, options, nonce: wp_create_nonce(wp, 'screen-options-nonce') } : { help_tabs: [], help_sidebar: '', options, nonce: wp_create_nonce(wp, 'screen-options-nonce') },
		body,
		head: "\t<script>\n\t\tif ( typeof performance !== 'undefined' && performance.navigation && performance.navigation.type === 2 ) {\n\t\t\tdocument.location.reload( true );\n\t\t}\n\t</script>\n\t",
		admin_footer: (users > 1 ? _admin_notice_post_locked(wp, [admin_url(wp, `edit.php?post_type=${type}`), type_object.labels.all_items]) : '') + '\n',
		// (the Comments box's list table prints its arguments, twice)
		late: async () => `${wp_print_media_templates(wp)}${LOCAL_STORAGE_NOTICE}${comments_box ? LIST_ARGS(type) + LIST_ARGS(type) : ''}`,
		// wp_enqueue_editor() (the theme's) prints the default editor settings first, and the link dialog then comes before the
		// editors' settings (_WP_Editors's footer callbacks in the order they were added)
		// (without wp_enqueue_editor(): no default editor settings, the editors' settings then the link dialog)
		after_scripts: () => {
			const enqueued = !!wp.globals.default_editor_enqueued;
			if (rich_editing) return rich_editor_footer(wp, `content post-type-${type} post-status-${post.post_status} page-template-${page_template_class} locale-en-us`, !post.post_content.includes('<!-- wp:'), comments, enqueued);
			const editors = editor_js(wp, comments ? [{ id: 'content', dfw: true }, { id: 'replycontent' }] : [{ id: 'content', dfw: true }], true);
			return enqueued ? print_default_editor_scripts() + wp_link_dialog(wp) + editors + '\t\t' : `\n${editors}${wp_link_dialog(wp)}`;
		},
		editing: post,
	});
}
