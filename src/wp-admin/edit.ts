// ← wp-admin/edit.php: the Posts and Pages lists, and any registered post type's (show_ui).
import { esc_html } from '../html';
import { current_user_can } from '../wp-includes/capabilities';
import { wp_get_referer, wp_nonce_ays, wp_die } from '../wp-includes/functions';
import { wp_create_nonce, wp_verify_nonce } from '../wp-includes/pluggable';
import { can_post } from '../wp-includes/capabilities';
import { get_post, get_post_type_object, wp_delete_post, wp_trash_post, wp_untrash_post } from '../wp-includes/post';
import { html as h } from '../html';
import { wp_redirect } from './post';
import { bulk_edit_posts } from './includes/post';
import { get_user_meta } from '../wp-includes/user';
import { admin_url, type WP } from '../wp-settings';
import { admin_page } from './admin-header';
import { esc_url } from '../wp-includes/formatting';
import { get_post_type_archive_link } from '../wp-includes/link-template';
import { add_query_arg, remove_query_arg } from '../wp-includes/functions';
import { apply_filters, do_action } from '../wp-includes/plugin';
import { WP_Posts_List_Table } from './includes/class-wp-posts-list-table';

const HELP_TABS = [
	{ id: 'overview', title: 'Overview', content: '<p>This screen provides access to all of your posts. You can customize the display of this screen to suit your workflow.</p>' },
	{ id: 'screen-content', title: 'Screen Content', content: '<p>You can customize the display of this screen&#8217;s contents in a number of ways:</p><ul><li>You can hide/display columns based on your needs and decide how many posts to list per screen using the Screen Options tab.</li><li>You can filter the list of posts by post status using the text links above the posts list to only show posts with that status. The default view is to show all posts.</li><li>You can view posts in a simple title list or with an excerpt using the Screen Options tab.</li><li>You can refine the list to show only posts in a specific category or from a specific month by using the dropdown menus above the posts list. Click the Filter button after making your selection. You also can refine the list by clicking on the post author, category or tag in the posts list.</li></ul>' },
	{ id: 'action-links', title: 'Available Actions', content: '<p>Hovering over a row in the posts list will display action links that allow you to manage your post. You can perform the following actions:</p><ul><li><strong>Edit</strong> takes you to the editing screen for that post. You can also reach that screen by clicking on the post title.</li><li><strong>Quick Edit</strong> provides inline access to the metadata of your post, allowing you to update post details without leaving this screen.</li><li><strong>Trash</strong> removes your post from this list and places it in the Trash, from which you can permanently delete it.</li><li><strong>Preview</strong> will show you what your draft post will look like if you publish it. View will take you to your live site to view the post. Which link is available depends on your post&#8217;s status.</li></ul>' },
	{ id: 'bulk-actions', title: 'Bulk actions', content: '<p>You can also edit or move multiple posts to the Trash at once. Select the posts you want to act on using the checkboxes, then select the action you want to take from the Bulk actions menu and click Apply.</p><p>When using Bulk Edit, you can change the metadata (categories, author, etc.) for all selected posts at once. To remove a post from the grouping, just click the <span class="dashicons dashicons-dismiss" aria-hidden="true" style="font-size: 16px; width: 16px; vertical-align: middle;"></span><span class="screen-reader-text">remove</span> button next to its name in the Bulk Edit area that appears.</p>' },
];
const HELP_SIDEBAR = '<p><strong>For more information:</strong></p><p><a href="https://wordpress.org/documentation/article/posts-screen/">Documentation on Managing Posts</a></p><p><a href="https://wordpress.org/support/forums/">Support forums</a></p>';
const PAGE_HELP_TABS = [
	{ id: 'overview', title: 'Overview', content: '<p>Pages are similar to posts in that they have a title, body text, and associated metadata, but they are different in that they are not part of the chronological blog stream, kind of like permanent posts. Pages are not categorized or tagged, but can have a hierarchy. You can nest pages under other pages by making one the &#8220;Parent&#8221; of the other, creating a group of pages.</p>' },
	{ id: 'managing-pages', title: 'Managing Pages', content: '<p>Managing pages is very similar to managing posts, and the screens can be customized in the same way.</p><p>You can also perform the same types of actions, including narrowing the list by using the filters, acting on a page using the action links that appear when you hover over a row, or using the Bulk actions menu to edit the metadata for multiple pages at once.</p>' },
];
const PAGE_HELP_SIDEBAR = '<p><strong>For more information:</strong></p><p><a href="https://wordpress.org/documentation/article/pages-screen/">Documentation on Managing Pages</a></p><p><a href="https://wordpress.org/support/forums/">Support forums</a></p>';

// @ports wp-admin/includes/class-wp-screen.php WP_Screen::render_screen_options 7.2 (list screens: columns, per page, view mode)
function screen_options(table: WP_Posts_List_Table, hidden: string[], per_page: number, post_type: string): string {
	const columns = Object.entries(table.get_columns()).filter(([k]) => !['cb', 'title'].includes(k));
	return `		<fieldset class="metabox-prefs">
		<legend>Columns</legend>
		${columns.map(([k, label]) => `<label><input class="hide-column-tog" name="${k}-hide" type="checkbox" id="${k}-hide" value="${k}"${hidden.includes(k) ? '' : " checked='checked'"} />${label.replace(/<span class="vers[^>]*><\/span><span class="screen-reader-text">([^<]*)<\/span>/, '$1')}</label>\n`).join('')}		</fieldset>
				<fieldset class="screen-options">
		<legend>Pagination</legend>
							<label for="edit_${post_type}_per_page">Number of items per page:</label>
				<input type="number" step="1" min="1" max="999" class="screen-per-page small-text" name="wp_screen_options[value]"
					id="edit_${post_type}_per_page"
					value="${per_page}" />
							<input type="hidden" name="wp_screen_options[option]" value="edit_${post_type}_per_page" />
		</fieldset>
				<fieldset class="metabox-prefs view-mode">
			<legend>View mode</legend>
			<label for="list-view-mode">
				<input id="list-view-mode" type="radio" name="mode" value="list" ${table.mode === 'list' ? " checked='checked'" : ''} />
				Compact view			</label>
			<label for="excerpt-view-mode">
				<input id="excerpt-view-mode" type="radio" name="mode" value="excerpt" ${table.mode === 'excerpt' ? " checked='checked'" : ''} />
				Extended view			</label>
		</fieldset>
		<p class="submit"><input type="submit" name="screen-options-apply" id="screen-options-apply" class="button button-primary" value="Apply"  /></p>
`;
}

// The notice after a row or bulk action (?trashed=1&ids=… etc.).
function bulk_notice(wp: WP, post_type: string): string {
	const q = wp.url.searchParams;
	const n = (k: string) => Number(q.get(k)) || 0;
	const plural = (count: number, one: string, many: string) => (count === 1 ? one : many).replace('%s', String(count)).replace(/\bpost(s?)\b/g, post_type === 'page' ? 'page$1' : 'post$1');
	const messages: string[] = [];
	if (n('updated')) messages.push(plural(n('updated'), '%s post updated.', '%s posts updated.'));
	if (n('locked')) messages.push(n('locked') === 1 ? `1 ${post_type} not updated, somebody is editing it.` : `${n('locked')} ${post_type}s not updated, somebody is editing them.`);
	if (n('deleted')) messages.push(plural(n('deleted'), '%s post permanently deleted.', '%s posts permanently deleted.'));
	if (n('trashed')) {
		messages.push(plural(n('trashed'), '%s post moved to the Trash.', '%s posts moved to the Trash.'));
		if (q.get('ids')) {
			const ids = q.get('ids')!.replace(/[^0-9,]/g, '');
			messages.push(`<a href="${esc_url(`edit.php?post_type=${post_type}&doaction=undo&action=untrash&ids=${ids}&_wpnonce=${wp_create_nonce(wp, 'bulk-posts')}`)}">Undo</a>`);
		}
	}
	if (n('untrashed')) {
		messages.push(plural(n('untrashed'), '%s post restored from the Trash.', '%s posts restored from the Trash.'));
		const ids = (q.get('ids') ?? '').split(',').filter(Boolean);
		if (ids.length === 1) messages.push(`<a href="${admin_url(wp, `post.php?post=${ids[0]}&amp;action=edit`)}">${esc_html(get_post_type_object(wp, post_type)?.labels.edit_item ?? 'Edit Post')}</a>`);
	}
	return messages.length ? `<div id="message" class="updated notice is-dismissible"><p>${messages.join(' ')}</p></div>` : '';
}

// @ports wp-admin/edit.php 7.2 (the bulk actions: trash, untrash incl. Undo, delete, Empty Trash)
async function bulk_action(wp: WP, post_type: string): Promise<Response | null> {
	const q = wp.url.searchParams;
	const pick = (k: string) => (q.get(k) && q.get(k) !== '-1' ? q.get(k)! : '');
	let doaction = q.has('delete_all') || q.has('delete_all2') ? 'delete_all' : pick('action') || pick('action2');
	if (!doaction) {
		// A filter or search submit carries the nonce fields; WordPress drops them from the URL.
		if (q.get('_wp_http_referer')) return wp_redirect(wp, remove_query_arg(['_wp_http_referer', '_wpnonce'], wp.url.pathname + wp.url.search));
		return null;
	}
	if (!wp_verify_nonce(wp, q.get('_wpnonce'), 'bulk-posts')) return wp_nonce_ays(wp, '');
	let sendback = remove_query_arg(['trashed', 'untrashed', 'deleted', 'locked', 'ids'], wp_get_referer(wp)) || admin_url(wp, 'edit.php');
	sendback = add_query_arg({ paged: Number(q.get('paged')) || 1 }, sendback);
	let ids: number[] = [];
	if (doaction === 'delete_all') {
		const status = (q.get('post_status') ?? '').replace(/[^a-z0-9_-]+/gi, '');
		ids = (await wp.db.prepare('SELECT ID FROM wp_posts WHERE post_type = ? AND post_status = ?').bind(post_type, status).all<{ ID: number }>()).results.map(r => r.ID);
		doaction = 'delete';
	} else if (q.get('ids')) ids = q.get('ids')!.split(',').map(Number).filter(Boolean);
	else ids = q.getAll('post[]').map(Number).filter(Boolean);
	if (!ids.length) return wp_redirect(wp, sendback);

	const allowed = async (id: number) => { const post = await get_post(wp, id); return !!post && (await can_post(wp, post, 'delete')); };
	switch (doaction) {
		case 'trash': {
			let trashed = 0;
			for (const id of ids) {
				if (!(await allowed(id))) return wp_die(h`Sorry, you are not allowed to move this item to the Trash.`);
				if (!(await wp_trash_post(wp, id))) return wp_die(h`Error in moving the item to Trash.`);
				trashed++;
			}
			sendback = add_query_arg({ trashed, ids: ids.join(','), locked: 0 }, sendback);
			break;
		}
		case 'untrash': {
			let untrashed = 0;
			for (const id of ids) {
				if (!(await allowed(id))) return wp_die(h`Sorry, you are not allowed to restore this item from the Trash.`);
				if (!(await wp_untrash_post(wp, id, q.get('doaction') === 'undo'))) return wp_die(h`Error in restoring the item from Trash.`);
				untrashed++;
			}
			sendback = add_query_arg({ untrashed }, sendback);
			break;
		}
		case 'delete': {
			let deleted = 0;
			for (const id of ids) {
				if (!(await allowed(id))) return wp_die(h`Sorry, you are not allowed to delete this item.`);
				if (!(await wp_delete_post(wp, id))) return wp_die(h`Error in deleting the item.`);
				deleted++;
			}
			sendback = add_query_arg({ deleted }, sendback);
			break;
		}
		case 'edit': {
			if (q.has('bulk_edit')) {
				const fields = Object.fromEntries([...q.keys()].map(k => [k, q.get(k)!]));
				const done = await bulk_edit_posts(wp, fields, ids);
				sendback = add_query_arg({ updated: done.updated, skipped: done.skipped, locked: done.locked }, sendback);
			}
			break;
		}
	}
	return wp_redirect(wp, remove_query_arg(['action', 'action2', 'tags_input', 'post_author', 'comment_status', 'ping_status', '_status', 'post', 'post[]', 'bulk_edit', 'post_view'], sendback));
}

// @ports wp-admin/edit.php 7.2
export async function edit_php(wp: WP): Promise<Response> {
	const post_type = wp.url.searchParams.get('post_type') || 'post';
	const type = get_post_type_object(wp, post_type);
	if (!type) return wp_die(h`Invalid post type.`);
	if (!type.show_ui) return wp_die(h`Sorry, you are not allowed to edit posts in this post type.`);
	if (!(await current_user_can(wp, type.cap.edit_posts))) return wp_die(h`<h1>You need a higher level of permission.</h1><p>Sorry, you are not allowed to edit posts in this post type.</p>`, '', 403);
	const page = post_type === 'page';
	// wp-admin/admin.php fires the page's load- hook before the page (a theme's callbacks: Divi's Library); admin_init ran already.
	await do_action(wp, 'load-edit.php');
	const done = await bulk_action(wp, post_type);
	if (done) return done;
	const table = new WP_Posts_List_Table(wp, post_type);
	await table.prepare_items();
	const s = wp.url.searchParams.get('s') ?? '';
	const status = wp.url.searchParams.get('post_status');
	const hidden = Object.values((await get_user_meta(wp.db, wp.user!.ID, `manageedit-${post_type}columnshidden`)) || {}) as string[];
	const per_page = Number(await get_user_meta(wp.db, wp.user!.ID, `edit_${post_type}_per_page`)) || 20;
	const author = wp.url.searchParams.get('author');
	const file = post_type === 'post' ? 'edit.php' : `edit.php?post_type=${post_type}`;
	const views = await apply_filters(wp, `views_edit-${post_type}`, table.get_views_links(table.get_views()));
	const body = `<div class="wrap">
<h1 class="wp-heading-inline">
${esc_html(type.labels.name)}</h1>

${(await current_user_can(wp, type.cap.create_posts)) ? ` <a href="${admin_url(wp, post_type === 'post' ? 'post-new.php' : `post-new.php?post_type=${post_type}`)}" class="page-title-action">${esc_html(type.labels.add_new_item)}</a>` : ''}${s ? `<span class="subtitle">Search results for: <strong>${esc_html(s)}</strong></span>` : ''}
<hr class="wp-header-end">

${bulk_notice(wp, post_type)}
${table.print_views(views, type.labels.filter_items_list)}
<form id="posts-filter" method="get">
${table.search_box(type.labels.search_items, 'post')}
<input type="hidden" name="post_status" class="post_status_page" value="${esc_html(status || 'all')}" />
<input type="hidden" name="post_type" class="post_type_page" value="${post_type}" />
${author ? `<input type="hidden" name="author" value="${esc_html(author)}" />\n` : ''}${wp.url.searchParams.get('show_sticky') ? '<input type="hidden" name="show_sticky" value="1" />\n' : ''}

${table.display(wp_create_nonce(wp, 'bulk-posts'), type.labels.items_list)}
</form>

${table.has_items() ? await table.inline_edit() : ''}
<div id="ajax-response"></div>
<div class="clear"></div>
</div>
`;
	// @ports wp-includes/admin-bar.php wp_admin_bar_edit_menu 7.2 (a posts list: the type's archive, when it is public and has one)
	const archive = type.public && type.show_in_admin_bar && !(post_type === 'post' && wp.options.get('show_on_front') === 'posts') ? get_post_type_archive_link(wp, post_type) : false;
	const help = post_type === 'post' ? { help_tabs: HELP_TABS, help_sidebar: HELP_SIDEBAR } : page ? { help_tabs: PAGE_HELP_TABS, help_sidebar: PAGE_HELP_SIDEBAR } : { help_tabs: [], help_sidebar: '' };
	return admin_page(wp, {
		archive_link: archive ? [type.labels.view_items, archive] : undefined,
		title: type.labels.name, hook_suffix: 'edit.php', screen_id: `edit-${post_type}`, parent_file: file, submenu_file: file, typenow: post_type,
		scripts: ['inline-edit-post', 'heartbeat'], styles: [],
		screen: { ...help, options: screen_options(table, hidden, per_page, post_type), nonce: wp_create_nonce(wp, 'screen-options-nonce') },
		body,
	});
}
