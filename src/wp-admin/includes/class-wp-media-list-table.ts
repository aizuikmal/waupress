// ← wp-admin/includes/class-wp-media-list-table.php: the Media Library in list mode (and the list-mode
// half of wp-admin/upload.php: its bulk actions, help and screen options).
import { esc_attr, esc_html } from '../../html';
import { html as h } from '../../html';
import type { Post } from '../../wp-includes/class-wp-query';
import { wp_query, type QueryVars } from '../../wp-includes/class-wp-query';
import { can_post, current_user_can } from '../../wp-includes/capabilities';
import { esc_url } from '../../wp-includes/formatting';
import { add_query_arg, human_time_diff, mysql2date, remove_query_arg, wp_die, wp_get_referer, wp_nonce_ays } from '../../wp-includes/functions';
import { get_attachment_link } from '../../wp-includes/link-template';
import { get_attached_file, get_post, wp_delete_attachment, wp_get_attachment_url } from '../../wp-includes/post';
import { wp_get_attachment_image } from '../../wp-includes/media';
import { wp_create_nonce, wp_verify_nonce } from '../../wp-includes/pluggable';
import { get_user_by, get_user_meta } from '../../wp-includes/user';
import media_data from '../../wp-includes/media.json' with { type: 'json' };
import { admin_url, type WP } from '../../wp-settings';
import { admin_page } from '../admin-header';
import { wp_redirect } from '../post';
import { WP_List_Table, type Sortable } from './class-wp-list-table';

const POST_MIME_TYPES = media_data.post_mime_types as unknown as Record<string, [string, string, string[]]>;

// @ports wp-includes/post.php wp_match_mime_types 7.2 (whether `wildcard` matches any of `types`)
export function wp_match_mime_types(wildcard: string, types: string[]): boolean {
	const patterns: RegExp[] = [];
	for (const mime of wildcard.split(',').map(m => m.trim())) {
		const regex = mime.split('*').map(p => p.replace(/[.\\+?^${}()|[\]\/#-]/g, '\\$&')).join('[-._a-z0-9]*');
		patterns.push(new RegExp(`^${regex}$`));
		if (!mime.includes('/')) patterns.push(new RegExp(`^${regex}/`), new RegExp(regex));
	}
	return types.some(t => patterns.some(p => p.test(t)));
}

const _draft_or_post_title = (post: Post) => esc_html(post.post_title || '(no title)');

// @ports wp-admin/includes/class-wp-media-list-table.php WP_Media_List_Table 7.2 (MEDIA_TRASH off; no attachment taxonomies)
export class WP_Media_List_Table extends WP_List_Table<Post> {
	private detached: boolean;
	private is_trash: boolean;
	private avail_post_mime_types: string[] = [];
	private authors = new Map<number, string>();
	private parents = new Map<number, Post | null>();
	private rows: string[] = [];
	hidden: string[] = [];
	per_page = 20;

	constructor(wp: WP) {
		super(wp, { plural: 'media', screen: 'upload' });
		const filter = wp.url.searchParams.get('attachment-filter');
		this.detached = filter === 'detached';
		this.is_trash = filter === 'trash';
	}

	// @ports wp-admin/includes/class-wp-media-list-table.php WP_Media_List_Table::prepare_items 7.2
	// @ports wp-admin/includes/post.php wp_edit_attachments_query_vars 7.2
	// @ports wp-admin/includes/post.php wp_edit_attachments_query 7.2
	async prepare_items() {
		const wp = this.wp, q = wp.url.searchParams;
		this.per_page = Number(await get_user_meta(wp.db, wp.user!.ID, 'upload_per_page')) || 20;
		this.hidden = Object.values((await get_user_meta(wp.db, wp.user!.ID, 'manageuploadcolumnshidden')) || {}) as string[];
		const statuses = ['inherit'];
		if (await current_user_can(wp, 'read_private_posts')) statuses.push('private');
		const vars: QueryVars = { post_type: 'attachment', post_statuses: this.is_trash ? ['trash'] : statuses, posts_per_page: this.per_page, paged: Number(q.get('paged')) || 1 };
		const filter = q.get('attachment-filter') ?? '';
		let mime = q.get('post_mime_type') ?? '';
		if (mime && !(mime in POST_MIME_TYPES)) mime = '';
		for (const type of Object.keys(POST_MIME_TYPES)) if (filter === `post_mime_type:${type}`) { mime = type; break; }
		if (mime) vars.post_mime_type = mime;
		if (q.has('detached') || filter === 'detached') vars.post_parent = 0;
		if (q.has('mine') || filter === 'mine') vars.author = wp.user!.ID;
		else if (q.get('author')) vars.author = Number(q.get('author')) || undefined;
		if (q.get('s')) { vars.s = q.get('s')!; vars.search_filename = true; }
		if (Number(q.get('m'))) vars.m = Number(q.get('m'));
		if (q.get('orderby')) vars.orderby = q.get('orderby')!;
		if (q.get('order')) vars.order = q.get('order')!;
		const { posts, found_posts } = await wp_query(wp, vars);
		this.items = posts;
		this.set_pagination_args(found_posts, this.per_page);
		// @ports wp-includes/post.php get_available_post_mime_types 7.2
		this.avail_post_mime_types = (await wp.db.prepare("SELECT DISTINCT post_mime_type FROM wp_posts WHERE post_type = 'attachment' AND post_mime_type != ''").all<{ post_mime_type: string }>()).results.map(r => r.post_mime_type);
		this.rows = await Promise.all(posts.map(p => this.render_row(p)));
	}

	// @ports wp-admin/includes/class-wp-media-list-table.php WP_Media_List_Table::get_views 7.2
	private get_type_options(): string[] {
		const filter = this.wp.url.searchParams.get('attachment-filter') ?? '';
		const sel = (b: boolean) => (b ? " selected='selected'" : '');
		const out = [`<option value=""${sel(filter === '1')}>All media items</option>`]; // selected( $filter, true ): only for "1"
		for (const [mime_type, label] of Object.entries(POST_MIME_TYPES)) {
			if (!wp_match_mime_types(mime_type, this.avail_post_mime_types)) continue;
			const selected = !!filter && filter.startsWith('post_mime_type:') && wp_match_mime_types(mime_type, filter.slice('post_mime_type:'.length).split(','));
			out.push(`<option value="post_mime_type:${esc_attr(mime_type)}"${sel(selected)}>${label[0]}</option>`);
		}
		out.push(`<option value="detached"${this.detached ? ' selected="selected"' : ''}>Unattached</option>`);
		out.push(`<option value="mine"${sel(filter === 'mine')}>Mine</option>`);
		if (this.is_trash) out.push(`<option value="trash"${sel(true)}>Trash</option>`);
		return out;
	}

	protected get_bulk_actions(): Record<string, string> {
		const actions: Record<string, string> = this.is_trash ? { untrash: 'Restore', delete: 'Delete permanently' } : { delete: 'Delete permanently' };
		if (this.detached) actions.attach = 'Attach';
		return actions;
	}

	protected no_items() { return this.is_trash ? 'No media files found in Trash.' : 'No media files found.'; }

	// @ports wp-admin/includes/class-wp-list-table.php WP_List_Table::view_switcher 7.2
	private view_switcher(): string {
		const here = this.wp.url.pathname + this.wp.url.search;
		return `		<input type="hidden" name="mode" value="list" />
		<div class="view-switch">
		<a href='${esc_url(remove_query_arg(['attachment-filter'], add_query_arg({ mode: 'list' }, here)))}' class='view-list current' id='view-switch-list' aria-current="page"><span class='screen-reader-text'>List view</span></a>
<a href='${esc_url(remove_query_arg(['attachment-filter'], add_query_arg({ mode: 'grid' }, here)))}' class='view-grid' id='view-switch-grid'><span class='screen-reader-text'>Grid view</span></a>
		</div>
		`;
	}

	// @ports wp-admin/includes/class-wp-media-list-table.php WP_Media_List_Table::views 7.2
	// @ports wp-admin/includes/class-wp-media-list-table.php WP_Media_List_Table::extra_tablenav 7.2 ('bar')
	async media_views(): Promise<string> {
		const s = this.wp.url.searchParams.get('s') ?? '';
		const empty_trash = this.is_trash && this.has_items() ? '<input type="submit" name="delete_all" id="delete_all" class="button apply compact" value="Empty Trash"  />' : '';
		return `<h2 class='screen-reader-text'>Filter media items list</h2>		<div class="wp-filter">
			<div class="filter-items">
		${this.view_switcher()}
				<label for="attachment-filter" class="screen-reader-text">
					Filter by type				</label>
				<select class="attachment-filters" name="attachment-filter" id="attachment-filter">
					${this.get_type_options().map(v => `\t${v}\n`).join('')}				</select>

						<div class="actions">
			${this.is_trash ? '' : await this.months_dropdown('attachment')}		<input type="submit" name="filter_action" id="post-query-submit" class="button button-compact" value="Filter"  />${empty_trash}		</div>
					</div>

			<div class="search-form">
				<p class="search-box">
					<label class="screen-reader-text" for="media-search-input">
					Search Media					</label>
					<input type="search" id="media-search-input" class="search" name="s" value="${esc_attr(s)}">
					<input id="search-submit" type="submit" class="button button-compact" value="Search Media">
				</p>
			</div>
		</div>
		`;
	}

	get_columns(): Record<string, string> {
		const cols: Record<string, string> = { cb: '<input type="checkbox" />', title: 'File', author: 'Author' };
		if (!this.detached) cols.parent = 'Uploaded to';
		cols.date = 'Date';
		return cols;
	}
	protected get_sortable_columns(): Record<string, Sortable> {
		return {
			title: ['title', false, 'File', 'Table ordered by File Name.'], author: ['author', false, 'Author', 'Table ordered by Author.'],
			parent: ['parent', false, 'Uploaded to', 'Table ordered by Uploaded To.'], date: ['date', true, 'Date', 'Table ordered by Date.', 'desc'],
		};
	}
	protected get_hidden_columns() { return this.hidden; }
	protected get_default_primary_column_name() { return 'title'; }
	protected get_table_classes() { return ['widefat', 'fixed', 'striped', 'table-view-list', 'media']; }
	protected single_row(post: Post): string { return this.rows[this.items.indexOf(post)]; }

	// @ports wp-admin/includes/class-wp-media-list-table.php WP_Media_List_Table::display_rows 7.2
	// @ports wp-admin/includes/class-wp-list-table.php WP_List_Table::single_row_columns 7.2
	private async render_row(post: Post): Promise<string> {
		const wp = this.wp;
		const can_edit = await can_post(wp, post, 'edit');
		const title = _draft_or_post_title(post);
		const hidden = (col: string) => (this.hidden.includes(col) ? ' hidden' : '');
		const cells: string[] = [];
		cells.push(`<td class="check-column">${can_edit ? `			<input type="checkbox" name="media[]" id="cb-select-${post.ID}" value="${post.ID}" />
			<label for="cb-select-${post.ID}">
				<span class="screen-reader-text">
				Select ${title}				</span>
			</label>
			` : ''}</td>`);
		cells.push(`<th class='title column-title has-row-actions column-primary' data-colname="File" scope="row" aria-label="${esc_attr(post.post_title || '(no title)')}">${await this.column_title(post, can_edit, title)}${await this.row_actions_for(post, can_edit, title)}</th>`);
		cells.push(`<td class='author column-author${hidden('author')}' data-colname="Author">${await this.column_author(post)}</td>`);
		if (!this.detached) cells.push(`<td class='parent column-parent${hidden('parent')}' data-colname="Uploaded to">${await this.column_parent(post, can_edit)}</td>`);
		cells.push(`<td class='date column-date${hidden('date')}' data-colname="Date">${this.column_date(post)}</td>`);
		const owner = post.post_author === wp.user!.ID ? 'self' : 'other';
		return `<tr id="post-${post.ID}" class="author-${owner} status-${post.post_status}">
				${cells.join('')}			</tr>
			`;
	}

	// @ports wp-admin/includes/class-wp-media-list-table.php WP_Media_List_Table::column_title 7.2
	private async column_title(post: Post, can_edit: boolean, title: string): Promise<string> {
		const mime = post.post_mime_type.split('/')[0];
		const thumb = await wp_get_attachment_image(this.wp, post, [60, 60], true, { alt: '' });
		const [start, end] = can_edit && !this.is_trash ? [`<a href="${admin_url(this.wp, `post.php?post=${post.ID}&amp;action=edit`)}">`, '</a>'] : ['', ''];
		const file = await get_attached_file(this.wp, post.ID) || '';
		return `		<strong${thumb ? ' class="has-media-icon"' : ''}>
			${start}${thumb ? `				<span class="media-icon ${`${mime}-icon`.replace(/[^A-Za-z0-9_-]/g, '')}">${thumb}</span>
				` : ''}${title}${end}		</strong>
		<p class="filename">
			<span class="screen-reader-text">
				File name:			</span>
			${esc_html(file.slice(file.lastIndexOf('/') + 1))}		</p>
		`;
	}

	// @ports wp-admin/includes/class-wp-media-list-table.php WP_Media_List_Table::_get_row_actions 7.2
	private async row_actions_for(post: Post, can_edit: boolean, att_title: string): Promise<string> {
		const wp = this.wp, actions: Record<string, string> = {};
		if (!this.is_trash && can_edit) actions.edit = `<a href="${esc_url(admin_url(wp, `post.php?post=${post.ID}&amp;action=edit`))}" aria-label="Edit &#8220;${esc_attr(att_title)}&#8221;">Edit</a>`;
		if (await can_post(wp, post, 'delete')) {
			if (this.is_trash) actions.untrash = `<a href="${esc_url(`post.php?action=untrash&amp;post=${post.ID}&amp;_wpnonce=${wp_create_nonce(wp, `untrash-post_${post.ID}`)}`)}" class="submitdelete aria-button-if-js" aria-label="Restore &#8220;${esc_attr(att_title)}&#8221; from the Trash">Restore</a>`;
			const confirm = !this.is_trash ? " onclick='return showNotice.warn();'" : '';
			actions.delete = `<a href="${esc_url(`post.php?action=delete&amp;post=${post.ID}&amp;_wpnonce=${wp_create_nonce(wp, `delete-post_${post.ID}`)}`)}" class="submitdelete aria-button-if-js"${confirm} aria-label="Delete &#8220;${esc_attr(att_title)}&#8221; permanently">Delete Permanently</a>`;
		}
		const url = await wp_get_attachment_url(wp, post);
		if (!this.is_trash) {
			actions.view = `<a href="${esc_url(await get_attachment_link(wp, post))}" aria-label="View &#8220;${esc_attr(att_title)}&#8221;" rel="bookmark">View</a>`;
			if (url) actions.copy = `<span class="copy-to-clipboard-container"><button type="button" class="button-link copy-attachment-url media-library" data-clipboard-text="${esc_url(url)}" aria-label="Copy &#8220;${esc_attr(att_title)}&#8221; URL to clipboard">Copy URL</button><span class="success hidden" aria-hidden="true">Copied!</span></span>`;
		}
		if (url) actions.download = `<a href="${esc_url(url)}" aria-label="Download &#8220;${esc_attr(att_title)}&#8221;" download>Download file</a>`;
		if (this.detached && can_edit) actions.attach = `<a href="#the-list" onclick="findPosts.open( 'media[]', '${post.ID}' ); return false;" class="hide-if-no-js aria-button-if-js" aria-label="Attach &#8220;${esc_attr(att_title)}&#8221; to existing content">Attach</a>`;
		return this.row_actions(actions);
	}

	// @ports wp-admin/includes/class-wp-media-list-table.php WP_Media_List_Table::column_author 7.2
	private async column_author(post: Post): Promise<string> {
		if (!this.authors.has(post.post_author)) this.authors.set(post.post_author, (await get_user_by(this.wp.db, 'id', post.post_author))?.display_name ?? '');
		const author = this.authors.get(post.post_author)!;
		return author ? `<a href="${esc_url(`upload.php?author=${post.post_author}`)}">${esc_html(author)}</a>` : '<span aria-hidden="true">&#8212;</span><span class="screen-reader-text">(no author)</span>';
	}

	// @ports wp-admin/includes/class-wp-media-list-table.php WP_Media_List_Table::column_date 7.2
	private column_date(post: Post): string {
		if (post.post_date === '0000-00-00 00:00:00') return 'Unpublished';
		const time = Date.parse(post.post_date_gmt.replace(' ', 'T') + 'Z') / 1000;
		const diff = Date.now() / 1000 - time;
		return time && diff > 0 && diff < 86400 ? `${human_time_diff(time)} ago` : mysql2date('Y/m/d', post.post_date);
	}

	// @ports wp-admin/includes/class-wp-media-list-table.php WP_Media_List_Table::column_parent 7.2
	private async column_parent(post: Post, can_edit: boolean): Promise<string> {
		const wp = this.wp;
		if (!this.parents.has(post.post_parent)) this.parents.set(post.post_parent, post.post_parent > 0 ? await get_post(wp, post.post_parent) : null);
		const parent = this.parents.get(post.post_parent);
		if (parent) {
			const title = _draft_or_post_title(parent);
			let out = (await can_post(wp, parent, 'edit')) ? `<strong><a href="${admin_url(wp, `post.php?post=${parent.ID}&amp;action=edit`)}">${title}</a></strong>`
				: parent.post_status === 'publish' ? `<strong>${title}</strong>` : '(Private post)';
			if (can_edit) out += `<br /><a href="upload.php?parent_post_id=${parent.ID}&media[]=${post.ID}&_wpnonce=${wp_create_nonce(wp, 'bulk-media')}" class="hide-if-no-js detach-from-parent" aria-label="${esc_attr(`Detach from &#8220;${title}&#8221;`)}">Detach</a>`;
			return out;
		}
		return `(Unattached)			${can_edit ? `<br /><a href="#the-list" onclick="findPosts.open( 'media[]', '${post.ID}' ); return false;" class="hide-if-no-js aria-button-if-js" aria-label="Attach &#8220;${esc_attr(_draft_or_post_title(post))}&#8221; to existing content">Attach</a>` : ''}`;
	}
}

const HELP_TABS = [
	{ id: 'overview', title: 'Overview', content: '<p>All the files you&#8217;ve uploaded are listed in the Media Library, with the most recent uploads listed first. You can use the Screen Options tab to customize the display of this screen.</p><p>You can narrow the list by file type/status or by date using the dropdown menus above the media table.</p><p>You can view your media in a simple visual grid or a list with columns. Switch between these views using the icons to the left above the media.</p>' },
	{ id: 'actions-links', title: 'Available Actions', content: '<p>Hovering over a row reveals action links that allow you to manage media items. You can perform the following actions:</p><ul><li><strong>Edit</strong> takes you to a simple screen to edit that individual file&#8217;s metadata. You can also reach that screen by clicking on the media file name or thumbnail.</li><li><strong>Delete Permanently</strong> will delete the file from the media library (as well as from any posts to which it is currently attached).</li><li><strong>View</strong> will take you to a public display page for that file.</li><li><strong>Copy URL</strong> copies the URL for the media file to your clipboard.</li><li><strong>Download file</strong> downloads the original media file to your device.</li></ul>' },
	{ id: 'attaching-files', title: 'Attaching Files', content: '<p>If a media file has not been attached to any content, you will see that in the Uploaded To column, and can click on Attach to launch a small popup that will allow you to search for existing content and attach the file.</p>' },
];
const HELP_SIDEBAR = '<p><strong>For more information:</strong></p><p><a href="https://wordpress.org/documentation/article/media-library-screen/">Documentation on Media Library</a></p><p><a href="https://wordpress.org/support/forums/">Support forums</a></p>';

// @ports wp-admin/includes/class-wp-screen.php WP_Screen::render_screen_options 7.2 (columns and per page)
function screen_options(table: WP_Media_List_Table): string {
	const columns = Object.entries(table.get_columns()).filter(([k]) => !['cb', 'title'].includes(k));
	return `		<fieldset class="metabox-prefs">
		<legend>Columns</legend>
		${columns.map(([k, label]) => `<label><input class="hide-column-tog" name="${k}-hide" type="checkbox" id="${k}-hide" value="${k}"${table.hidden.includes(k) ? '' : " checked='checked'"} />${label}</label>\n`).join('')}		</fieldset>
				<fieldset class="screen-options">
		<legend>Pagination</legend>
							<label for="upload_per_page">Number of items per page:</label>
				<input type="number" step="1" min="1" max="999" class="screen-per-page small-text" name="wp_screen_options[value]"
					id="upload_per_page"
					value="${table.per_page}" />
							<input type="hidden" name="wp_screen_options[option]" value="upload_per_page" />
		</fieldset>
		<p class="submit"><input type="submit" name="screen-options-apply" id="screen-options-apply" class="button button-primary" value="Apply"  /></p>
`;
}

// @ports wp-admin/includes/template.php find_posts_div 7.2
const find_posts_div = (wp: WP) => `	<div id="find-posts" class="find-box" style="display: none;">
		<div id="find-posts-head" class="find-box-head">
			Attach to existing content			<button type="button" id="find-posts-close"><span class="screen-reader-text">
				Close media attachment panel			</span></button>
		</div>
		<div class="find-box-inside">
			<div class="find-box-search">
								<input type="hidden" name="affected" id="affected" value="" />
				<input type="hidden" id="_ajax_nonce" name="_ajax_nonce" value="${wp_create_nonce(wp, 'find-posts')}" />				<label class="screen-reader-text" for="find-posts-input">
					Search				</label>
				<input type="text" id="find-posts-input" name="ps" value="" />
				<span class="spinner"></span>
				<input type="button" id="find-posts-search" value="Search" class="button" />
				<div class="clear"></div>
			</div>
			<div id="find-posts-response"></div>
		</div>
		<div class="find-box-buttons">
			<input type="submit" name="find-posts-submit" id="find-posts-submit" class="button button-primary alignright" value="Select"  />			<div class="clear"></div>
		</div>
	</div>
	`;

// @ports wp-admin/includes/media.php wp_media_attach_action 7.2
async function wp_media_attach_action(wp: WP, parent_id: number, ids: number[], action: 'attach' | 'detach'): Promise<Response> {
	if (!parent_id) return wp_redirect(wp, admin_url(wp, 'upload.php'));
	const parent = await get_post(wp, parent_id);
	if (!parent || !(await can_post(wp, parent, 'edit'))) return wp_die(h`Sorry, you are not allowed to edit this post.`);
	const attached: number[] = [];
	for (const id of ids) {
		const att = await get_post(wp, id);
		if (att && (await can_post(wp, att, 'edit'))) attached.push(id);
	}
	if (attached.length) {
		const marks = attached.map(() => '?').join(',');
		if (action === 'attach') await wp.db.prepare(`UPDATE wp_posts SET post_parent = ? WHERE post_type = 'attachment' AND ID IN (${marks})`).bind(parent_id, ...attached).run();
		else await wp.db.prepare(`UPDATE wp_posts SET post_parent = 0 WHERE post_type = 'attachment' AND ID IN (${marks}) AND post_parent = ?`).bind(...attached, parent_id).run();
	}
	let location = 'upload.php';
	const referer = wp_get_referer(wp);
	if (referer && referer.includes('upload.php')) location = remove_query_arg(['attached', 'detach'], referer);
	return wp_redirect(wp, add_query_arg({ [action === 'attach' ? 'attached' : 'detach']: attached.length }, location));
}

// @ports wp-admin/upload.php 7.2 (list mode: bulk actions, then the table)
export async function upload_list(wp: WP, message: string): Promise<Response> {
	const q = wp.url.searchParams;
	const media = q.getAll('media[]').map(Number).filter(Boolean);
	const pick = (k: string) => (q.get(k) && q.get(k) !== '-1' ? q.get(k)! : '');
	const doaction = q.has('found_post_id') && media.length ? 'attach' : q.has('parent_post_id') && media.length ? 'detach'
		: q.has('delete_all') || q.has('delete_all2') ? 'delete_all' : pick('action') || pick('action2');
	if (doaction) {
		if (!wp_verify_nonce(wp, q.get('_wpnonce'), 'bulk-media')) return wp_nonce_ays(wp, '');
		if (doaction === 'attach') return wp_media_attach_action(wp, Number(q.get('found_post_id')) || 0, media, 'attach');
		if (doaction === 'detach') return wp_media_attach_action(wp, Number(q.get('parent_post_id')) || 0, media, 'detach');
		let ids = media.length ? media : (q.get('ids') ?? '').split(',').map(Number).filter(Boolean);
		if (doaction === 'delete_all') ids = (await wp.db.prepare("SELECT ID FROM wp_posts WHERE post_type = 'attachment' AND post_status = 'trash'").all<{ ID: number }>()).results.map(r => r.ID);
		let location = 'upload.php';
		const referer = wp_get_referer(wp);
		if (referer && referer.includes('upload.php')) location = remove_query_arg(['trashed', 'untrashed', 'deleted', 'message', 'ids', 'posted'], referer);
		if ((doaction === 'delete' || doaction === 'delete_all') && ids.length) {
			for (const id of ids) {
				const post = await get_post(wp, id);
				if (!post || !(await can_post(wp, post, 'delete'))) return wp_die(h`Sorry, you are not allowed to delete this item.`);
				if (!(await wp_delete_attachment(wp, id))) return wp_die(h`Error in deleting the attachment.`);
			}
			location = add_query_arg({ deleted: ids.length }, location);
		}
		return wp_redirect(wp, location);
	}
	if (q.get('_wp_http_referer')) return wp_redirect(wp, remove_query_arg(['_wp_http_referer', '_wpnonce'], wp.url.pathname + wp.url.search));

	const table = new WP_Media_List_Table(wp);
	await table.prepare_items();
	const s = q.get('s') ?? '';
	const body = `<div class="wrap">
<h1 class="wp-heading-inline">Media Library</h1>

	<a href="${admin_url(wp, 'media-new.php')}" class="page-title-action">Add Media File</a>
						${s ? `<span class="subtitle">Search results for: <strong>${esc_html(s)}</strong></span>` : ''}
<hr class="wp-header-end">

${message}
<form id="posts-filter" method="get">

${await table.media_views()}
${table.display(wp_create_nonce(wp, 'bulk-media'), 'Media items list')}
<div id="ajax-response"></div>
${find_posts_div(wp)}</form>
</div>

`;
	return admin_page(wp, {
		title: 'Media Library', hook_suffix: 'upload.php', screen_id: 'upload', parent_file: 'upload.php', submenu_file: 'upload.php', typenow: 'attachment',
		scripts: ['media'], styles: [],
		screen: { help_tabs: HELP_TABS, help_sidebar: HELP_SIDEBAR, options: screen_options(table), nonce: wp_create_nonce(wp, 'screen-options-nonce') },
		body,
	});
}
