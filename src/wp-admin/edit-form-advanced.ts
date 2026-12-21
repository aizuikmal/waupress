// ← wp-admin/edit-form-advanced.php: the classic edit screen. Only attachments use it (Edit Media); posts and
// pages open the block editor (edit-form-blocks.ts).
import { esc_attr, esc_html } from '../html';
import type { Post } from '../wp-includes/class-wp-query';
import { can_post } from '../wp-includes/capabilities';
import { esc_url } from '../wp-includes/formatting';
import { mysql2date, size_format, wp_get_referer } from '../wp-includes/functions';
import { get_attachment_link } from '../wp-includes/link-template';
import { get_attached_file, get_post, get_post_meta, wp_get_attachment_metadata, wp_get_attachment_url, wp_set_post_lock } from '../wp-includes/post';
import { wp_attachment_is_image, wp_get_attachment_image_src, wp_get_original_image_url } from '../wp-includes/media';
import { wp_create_nonce } from '../wp-includes/pluggable';
import { get_user_by, get_user_meta } from '../wp-includes/user';
import { get_option } from '../wp-includes/option';
import { admin_url, type WP } from '../wp-settings';
import { admin_page } from './admin-header';
import { EDITOR_FOOTER } from './includes/editor-footer';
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
const post_comment_status_meta_box = (post: Post) => `<input name="advanced_view" type="hidden" value="1" />
<p class="meta-options">
	<label for="comment_status" class="selectit"><input name="comment_status" type="checkbox" id="comment_status" value="open" ${post.comment_status === 'open' ? " checked='checked'" : ''} /> Allow comments</label><br />
	<label for="ping_status" class="selectit"><input name="ping_status" type="checkbox" id="ping_status" value="open" ${post.ping_status === 'open' ? " checked='checked'" : ''} />
		Allow <a href="https://wordpress.org/documentation/article/introduction-to-blogging/#managing-comments">trackbacks and pingbacks</a>	</label>
	</p>
	`;

// @ports wp-admin/includes/meta-boxes.php post_comment_meta_box 7.2 (the list loads by ajax when there are comments)
async function post_comment_meta_box(wp: WP, post: Post): Promise<string> {
	const total = (await wp.db.prepare("SELECT COUNT(*) n FROM wp_comments WHERE comment_post_ID = ? AND comment_approved IN ('0', '1')").bind(post.ID).first<{ n: number }>())?.n ?? 0;
	const referer = `/wp-admin/post.php?post=${post.ID}&#038;action=edit`;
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
const post_slug_meta_box = (post: Post) => `<label class="screen-reader-text" for="post_name">
	Slug</label><input name="post_name" type="text" class="large-text" id="post_name" value="${esc_attr(post.post_name)}" />
	`;

// @ports wp-admin/includes/meta-boxes.php post_author_meta_box 7.2
// @ports wp-includes/user.php wp_dropdown_users 7.2 (capability edit_posts, "display name (login)")
async function post_author_meta_box(wp: WP, post: Post): Promise<string> {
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
const _admin_notice_post_locked = (wp: WP) => `	<div id="post-lock-dialog" class="notification-dialog-wrap hidden">
	<div class="notification-dialog-background"></div>
	<div class="notification-dialog">
			<div class="post-taken-over">
			<div class="post-locked-avatar"></div>
			<p class="wp-tab-first" tabindex="0">
			<span class="currently-editing"></span><br />
			<span class="locked-saving hidden"><img src="${admin_url(wp, 'images/spinner-2x.gif')}" width="16" height="16" alt="" /> Saving revision&hellip;</span>
			<span class="locked-saved hidden">Your latest changes were saved as a revision.</span>
			</p>
						<p><a class="button button-primary wp-tab-last" href="${admin_url(wp, 'edit.php?post_type=attachment')}">Media</a></p>
		</div>
			</div>
	</div>
	`;
// @ports wp-admin/includes/post.php wp_local_storage_notice 7.2
const LOCAL_STORAGE_NOTICE = '<div class="notice is-dismissible hidden" id="local-storage-notice"><p class="local-restore">The backup of this post in your browser is different from the version below.<button class="button restore-backup" type="button">Restore the backup</button></p><p class="help">This will replace the current editor content with the last backup version. You can use undo and redo in the editor to get the old content back or to return to the restored version.</p></div>';
// @ports wp-admin/includes/class-wp-list-table.php WP_List_Table::_js_vars 7.2 (the Comments box's table, printed twice as WordPress does)
const LIST_ARGS = `<script>
var list_args = {"class":"WP_Post_Comments_List_Table","screen":{"id":"attachment","base":"post"}};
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
		admin_footer: _admin_notice_post_locked(wp) + LOCAL_STORAGE_NOTICE + LIST_ARGS + LIST_ARGS,
		after_scripts: EDITOR_FOOTER(wp, ['attachment_content', 'replycontent']),
		editing: post,
	});
}
