// ← wp-admin/upload.php: the Media Library, as a grid (wp.media, filled by admin-ajax query-attachments)
// or as a list table.
import { esc_attr } from '../html';
import { current_user_can } from '../wp-includes/capabilities';
import { wp_die } from '../wp-includes/functions';
import { html as h } from '../html';
import { get_user_meta, update_user_meta } from '../wp-includes/user';
import { admin_url, type WP } from '../wp-settings';
import { admin_page } from './admin-header';
import { wp_enqueue_media, wp_print_media_templates, wp_set_up_cross_origin_isolation } from '../wp-includes/media';
import { wp_enqueue_script, wp_localize_script } from '../wp-includes/class-wp-scripts';

const GRID_HELP_TABS = [
	{ id: 'overview', title: 'Overview', content: '<p>All the files you&#8217;ve uploaded are listed in the Media Library, with the most recent uploads listed first.</p><p>You can view your media in a simple visual grid or a list with columns. Switch between these views using the icons to the left above the media.</p><p>To delete media items, click the <strong>Bulk select</strong> button at the top of the screen. Select any items you wish to delete, then click the <strong>Delete permanently</strong> button. Clicking the <strong>Cancel</strong> button takes you back to viewing your media.</p>' },
	{ id: 'attachment-details', title: 'Attachment Details', content: '<p>Clicking an item will display an Attachment Details dialog, which allows you to preview media and make quick edits. Any changes you make to the attachment details will be automatically saved.</p><p>Use the buttons at the top of the dialog, or <code>alt</code>/<code>option</code> plus the left or right arrow keys on your keyboard, to navigate between media items quickly.</p><p>You can also delete individual items and access the extended edit screen from the details dialog.</p>' },
];
const HELP_SIDEBAR = '<p><strong>For more information:</strong></p><p><a href="https://wordpress.org/documentation/article/media-library-screen/">Documentation on Media Library</a></p><p><a href="https://wordpress.org/support/forums/">Support forums</a></p>';

// The notice after an action (?deleted=1, ?posted=1, ...).
function message(wp: WP): string {
	const q = wp.url.searchParams;
	const n = (k: string) => Math.abs(parseInt(q.get(k) ?? '', 10)) || 0;
	const plural = (count: number, one: string, many: string) => (count === 1 ? one : many.replace('%s', count.toLocaleString('en-US')));
	let m = '';
	if (q.get('posted')) m = 'Media file updated.';
	if (n('attached')) m = plural(n('attached'), 'Media file attached.', '%s media files attached.');
	if (n('detach')) m = plural(n('detach'), 'Media file detached.', '%s media files detached.');
	if (n('deleted')) m = plural(n('deleted'), 'Media file permanently deleted.', '%s media files permanently deleted.');
	const messages: Record<string, string> = { 1: 'Media file updated.', 2: 'Media file permanently deleted.', 3: 'Error saving media file.', 5: 'Media file restored from the Trash.' };
	if (q.get('message') && messages[q.get('message')!]) m = messages[q.get('message')!];
	// @ports wp-admin/includes/misc.php wp_admin_notice 7.2 (id "message", updated, dismissible)
	return m ? `<div id="message" class="notice updated is-dismissible"><p>${m}</p></div>` : '';
}

// @ports wp-admin/upload.php 7.2 (grid mode; list mode is upload_list in class-wp-media-list-table.ts)
export async function upload_php(wp: WP): Promise<Response> {
	if (!(await current_user_can(wp, 'upload_files'))) return wp_die(h`Sorry, you are not allowed to upload files.`);
	const q = wp.url.searchParams;
	let mode: string;
	if (q.get('mode') === 'grid' || q.get('mode') === 'list') {
		mode = q.get('mode')!;
		await update_user_meta(wp.db, wp.user!.ID, 'media_library_mode', mode);
	} else mode = String((await get_user_meta(wp.db, wp.user!.ID, 'media_library_mode')) || 'grid');
	if (mode !== 'grid') return (await import('./includes/class-wp-media-list-table')).upload_list(wp, message(wp));

	// The screen is isolated (wp_set_up_cross_origin_isolation on current_screen), so the browser can resize uploads.
	await wp_set_up_cross_origin_isolation(wp);
	// What the page queues before admin-header.php adds the rest: wp_enqueue_media(), media-grid, media.
	await wp_enqueue_media(wp);
	wp_enqueue_script(wp, 'media-grid', 'media');
	const scripts = wp.assets.scripts.queue, styles = wp.assets.styles.queue;
	wp.assets.scripts.queue = []; wp.assets.styles.queue = [];
	// @ports wp-admin/includes/post.php wp_edit_attachments_query_vars 7.2 (what the grid starts from: type, date and author filters)
	const query_vars: Record<string, string> = {};
	for (const [k, v] of q) if (v && ['post_mime_type', 'm', 'author', 'attachment-filter'].includes(k)) query_vars[k] = v;
	wp_localize_script(wp, 'media-grid', '_wpMediaGridSettings', { adminUrl: new URL(admin_url(wp)).pathname, queryVars: query_vars });

	const s = q.get('s') ?? '';
	const body = `	<div class="wrap" id="wp-media-grid" data-search="${esc_attr(s)}">
		<h1 class="wp-heading-inline">Media Library</h1>

					<a href="${admin_url(wp, 'media-new.php')}" class="page-title-action aria-button-if-js">Add Media File</a>

		<hr class="wp-header-end">

		${message(wp)}<div class="notice error hide-if-js"><p>The grid view for the Media Library requires JavaScript. <a href="upload.php?mode=list">Switch to the list view</a>.</p></div>	</div>
	`;
	return admin_page(wp, {
		title: 'Media Library', hook_suffix: 'upload.php', screen_id: 'upload', parent_file: 'upload.php', submenu_file: 'upload.php', typenow: 'attachment',
		scripts, styles,
		screen: { help_tabs: GRID_HELP_TABS, help_sidebar: HELP_SIDEBAR, nonce: '' },
		body,
		admin_footer: wp_print_media_templates(wp),
	});
}
