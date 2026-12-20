// ← wp-admin/includes/class-wp-list-table.php: the base of every admin list (posts, pages, comments, users…).
// A list loads its rows in prepare_items(), then prints synchronously like WordPress.
import { esc_attr } from '../../html';
import type { WP } from '../../wp-settings';

export type View = { url: string; label: string; current: boolean };
// [orderby, desc_first, abbr, "Table ordered by …" text, initial order]
export type Sortable = [string, boolean, string?, string?, string?];

// @ports wp-includes/functions.php wp_removable_query_args 7.2
const REMOVABLE = ['activate', 'activated', 'admin_email_remind_later', 'approved', 'core-major-auto-updates-saved', 'deactivate', 'delete_count',
	'deleted', 'disabled', 'doing_wp_cron', 'enabled', 'error', 'hotkeys_highlight_first', 'hotkeys_highlight_last', 'ids', 'locked', 'message',
	'same', 'saved', 'settings-updated', 'skipped', 'spammed', 'trashed', 'unspammed', 'untrashed', 'update', 'updated', 'wp-post-new-reload'];

// @ports wp-includes/formatting.php esc_url 7.2 (for URLs we built: & becomes &#038;)
export const esc_url = (url: string) => url.replace(/&(?!#038;)/g, '&#038;').replace(/ /g, '%20');

// @ports wp-includes/functions.php add_query_arg 7.2 (new keys appended, existing ones replaced in place)
export function add_query_arg(args: Record<string, string | number>, url: string): string {
	const [base, query = ''] = url.split('?');
	const params = new URLSearchParams(query);
	for (const [k, v] of Object.entries(args)) params.set(k, String(v));
	const qs = params.toString();
	return qs ? `${base}?${qs}` : base;
}
export function remove_query_arg(keys: string[], url: string): string {
	const [base, query = ''] = url.split('?');
	const params = new URLSearchParams(query);
	for (const k of keys) params.delete(k);
	const qs = params.toString();
	return qs ? `${base}?${qs}` : base;
}

// @ports wp-admin/includes/class-wp-list-table.php WP_List_Table 7.2
export abstract class WP_List_Table<T> {
	items: T[] = [];
	protected pagination_args = { total_items: 0, per_page: 20, total_pages: 0 };
	private actions_printed = false;
	private cb_counter = 1; // per table (WordPress uses a static; a Worker serves many requests)

	constructor(protected wp: WP, protected args: { plural: string; singular?: string; screen: string }) {}

	abstract get_columns(): Record<string, string>;
	protected get_sortable_columns(): Record<string, Sortable> { return {}; }
	protected get_hidden_columns(): string[] { return []; }
	protected get_bulk_actions(): Record<string, string> { return {}; }
	protected get_default_primary_column_name() { return ''; }
	protected extra_tablenav(_which: 'top' | 'bottom'): string { return ''; }
	protected abstract single_row(item: T): string;
	protected abstract no_items(): string;
	protected get_table_classes() { return ['widefat', 'fixed', 'striped', this.args.plural]; }

	has_items() { return this.items.length > 0; }
	get_pagenum() {
		const n = Number(this.wp.url.searchParams.get('paged')) || 1;
		return this.pagination_args.total_pages && n > this.pagination_args.total_pages ? this.pagination_args.total_pages : Math.max(1, n);
	}
	protected set_pagination_args(total_items: number, per_page: number) {
		this.pagination_args = { total_items, per_page, total_pages: Math.ceil(total_items / per_page) };
	}
	protected current_url() { return remove_query_arg(REMOVABLE, this.wp.url.href); }

	// @ports wp-admin/includes/class-wp-list-table.php WP_List_Table::get_column_info 7.2
	protected get_column_info(): [Record<string, string>, string[], Record<string, Sortable>, string] {
		return [this.get_columns(), this.get_hidden_columns(), this.get_sortable_columns(), this.get_default_primary_column_name()];
	}
	get_column_count() {
		const [columns, hidden] = this.get_column_info();
		return Object.keys(columns).filter(c => !hidden.includes(c)).length;
	}

	// @ports wp-admin/includes/class-wp-list-table.php WP_List_Table::views 7.2
	views(views: Record<string, View>, heading: string): string {
		const items = Object.entries(views).map(([cls, v]) =>
			`\t<li class='${cls}'><a href="${esc_url(v.url)}"${v.current ? ' class="current" aria-current="page"' : ''}>${v.label}</a>`);
		if (!items.length) return '';
		return `<h2 class='screen-reader-text'>${heading}</h2><ul class='subsubsub'>\n${items.join(' |</li>\n')}</li>\n</ul>`;
	}

	// @ports wp-admin/includes/class-wp-list-table.php WP_List_Table::search_box 7.2
	search_box(text: string, input_id: string): string {
		const q = this.wp.url.searchParams;
		if (!q.get('s') && !this.has_items()) return '';
		let hidden = '';
		if (q.get('orderby')) hidden += `<input type="hidden" name="orderby" value="${esc_attr(q.get('orderby')!)}" />`;
		if (q.get('order')) hidden += `<input type="hidden" name="order" value="${esc_attr(q.get('order')!)}" />`;
		return `${hidden}
<p class="search-box">
	<label class="screen-reader-text" for="${input_id}-search-input">${text}:</label>
	<input type="search" id="${input_id}-search-input" name="s" value="${esc_attr(q.get('s') ?? '')}" />
		<input type="submit" id="search-submit" class="button button-compact" value="${text}"  /></p>
		`;
	}

	// @ports wp-admin/includes/class-wp-list-table.php WP_List_Table::bulk_actions 7.2
	protected bulk_actions(which: string): string {
		const two = this.actions_printed ? '2' : '';
		this.actions_printed = true;
		const actions = this.get_bulk_actions();
		if (!Object.keys(actions).length) return '';
		return `<label for="bulk-action-selector-${which}" class="screen-reader-text">Select bulk action</label><select name="action${two}" id="bulk-action-selector-${which}">\n<option value="-1">Bulk actions</option>\n`
			+ Object.entries(actions).map(([k, v]) => `\t<option value="${k}"${k === 'edit' ? ' class="hide-if-no-js"' : ''}>${v}</option>\n`).join('')
			+ `</select>\n<input type="submit" name="bulk_action" id="doaction${two}" class="button action button-compact" value="Apply"  />\n`;
	}

	// @ports wp-admin/includes/class-wp-list-table.php WP_List_Table::pagination 7.2
	protected pagination(which: 'top' | 'bottom'): string {
		const { total_items, total_pages } = this.pagination_args;
		if (!total_items) return '<div class="tablenav-pages no-pages"><span class="displaying-num">0 items</span></div>';
		const current = this.get_pagenum();
		const url = this.current_url();
		const nav = (cls: string, label: string, sign: string, href: string) =>
			`<a class='${cls} button' href='${esc_url(href)}'><span class='screen-reader-text'>${label}</span><span aria-hidden='true'>${sign}</span></a>`;
		const off = (sign: string) => `<span class="tablenav-pages-navspan button disabled" aria-hidden="true">${sign}</span>`;
		const links = [
			current === 1 ? off('&laquo;') : nav('first-page', 'First page', '&laquo;', remove_query_arg(['paged'], url)),
			current === 1 ? off('&lsaquo;') : nav('prev-page', 'Previous page', '&lsaquo;', add_query_arg({ paged: Math.max(1, current - 1) }, url)),
		];
		const total = `<span class='total-pages'>${total_pages}</span>`;
		links.push(which === 'bottom'
			? `<span class="screen-reader-text">Current Page</span><span id="table-paging" class="paging-input"><span class="tablenav-paging-text">${current} of ${total}</span></span>`
			: `<span class="paging-input"><label for="current-page-selector" class="screen-reader-text">Current Page</label><input class='current-page' id='current-page-selector' type='text'\n\t\t\t\t\tname='paged' value='${current}' size='${String(total_pages).length}' aria-describedby='table-paging' /><span class='tablenav-paging-text'> of ${total}</span></span>`);
		links.push(current === total_pages ? off('&rsaquo;') : nav('next-page', 'Next page', '&rsaquo;', add_query_arg({ paged: Math.min(total_pages, current + 1) }, url)));
		links.push(current === total_pages ? off('&raquo;') : nav('last-page', 'Last page', '&raquo;', add_query_arg({ paged: total_pages }, url)));
		const page_class = total_pages ? (total_pages < 2 ? ' one-page' : '') : ' no-pages';
		return `<div class='tablenav-pages${page_class}'><span class="displaying-num">${total_items} item${total_items === 1 ? '' : 's'}</span>\n<span class='pagination-links'>${links.join('\n')}</span></div>`;
	}

	// @ports wp-admin/includes/class-wp-list-table.php WP_List_Table::print_column_headers 7.2
	protected print_column_headers(with_id = true): string {
		const [columns, hidden, sortable, primary] = this.get_column_info();
		const url = remove_query_arg(['paged'], this.current_url());
		let current_orderby = this.wp.url.searchParams.get('orderby') ?? '';
		let current_order = this.wp.url.searchParams.get('order') === 'desc' ? 'desc' : 'asc';
		const cols = { ...columns };
		if (cols.cb) {
			const n = this.cb_counter++;
			cols.cb = `<input id="cb-select-all-${n}" type="checkbox" />\n\t\t\t<label for="cb-select-all-${n}"><span class="screen-reader-text">Select All</span></label>`;
		}
		return Object.entries(cols).map(([key, name]) => {
			const cls = ['manage-column', `column-${key}`];
			let aria = '', abbr_attr = '', order_text = '', display = name;
			if (hidden.includes(key)) cls.push('hidden');
			if (key === 'cb') cls.push('check-column');
			else if (['posts', 'comments', 'links'].includes(key)) cls.push('num');
			if (key === primary) cls.push('column-primary');
			if (sortable[key]) {
				const [orderby, desc_first, abbr = '', , initial = ''] = sortable[key];
				if (current_orderby === '' && initial) { current_orderby = orderby; current_order = initial; }
				let order: string;
				if (current_orderby === orderby) {
					order = current_order === 'asc' ? 'desc' : 'asc';
					aria = current_order === 'asc' ? ' aria-sort="ascending"' : ' aria-sort="descending"';
					cls.push('sorted', current_order);
				} else {
					order = desc_first ? 'desc' : 'asc';
					cls.push('sortable', order === 'desc' ? 'asc' : 'desc');
					order_text = ` <span class="screen-reader-text">${order === 'asc' ? 'Sort ascending.' : 'Sort descending.'}</span>`;
				}
				abbr_attr = abbr ? ` abbr="${esc_attr(abbr)}"` : '';
				display = `<a href="${esc_url(add_query_arg({ orderby, order }, url))}"><span>${name}</span><span class="sorting-indicators"><span class="sorting-indicator asc" aria-hidden="true"></span><span class="sorting-indicator desc" aria-hidden="true"></span></span>${order_text}</a>`;
			}
			const tag = key === 'cb' ? 'td' : 'th';
			const scope = tag === 'th' ? 'scope="col"' : '';
			const id = with_id ? `id='${key}'` : '';
			return `<${tag} ${scope} ${id} class='${cls.join(' ')}' ${aria} ${abbr_attr}>${display}</${tag}>`;
		}).join('');
	}

	// @ports wp-admin/includes/class-wp-list-table.php WP_List_Table::print_table_description 7.2
	protected print_table_description(): string {
		const [columns, , sortable] = this.get_column_info();
		let current_orderby = this.wp.url.searchParams.get('orderby') ?? '';
		let current_order = this.wp.url.searchParams.get('order') === 'desc' ? 'desc' : 'asc';
		for (const key of Object.keys(columns)) {
			if (!sortable[key]) continue;
			const [orderby, , , text, initial] = sortable[key];
			if (!text) return '';
			if (current_orderby === '' && initial) { current_orderby = orderby; current_order = initial; }
			if (current_orderby === orderby) return `<caption class="screen-reader-text">${text} ${current_order === 'asc' ? 'Ascending.' : 'Descending.'}</caption>`;
		}
		return '';
	}

	// @ports wp-admin/includes/class-wp-list-table.php WP_List_Table::display_tablenav 7.2
	protected display_tablenav(which: 'top' | 'bottom', nonce: string): string {
		if (which === 'bottom' && !this.has_items()) return '';
		const top = which === 'top' ? `<input type="hidden" id="_wpnonce" name="_wpnonce" value="${nonce}" /><input type="hidden" name="_wp_http_referer" value="${esc_attr(this.wp.url.pathname + this.wp.url.search)}" />` : '';
		return `${top}	<div class="tablenav ${which}">

				<div class="alignleft actions bulkactions${this.has_items() ? '' : ' hidden'}">
			${this.bulk_actions(which)}		</div>
		${this.extra_tablenav(which)}${this.pagination(which)}
		<br class="clear" />
	</div>
`;
	}

	// @ports wp-admin/includes/class-wp-list-table.php WP_List_Table::display 7.2
	display(nonce: string, heading: string): string {
		const rows = this.has_items() ? this.items.map(i => this.single_row(i)).join('') : `<tr class="no-items"><td class="colspanchange" colspan="${this.get_column_count()}">${this.no_items()}</td></tr>`;
		return `${this.display_tablenav('top', nonce)}		<h2 class='screen-reader-text'>${heading}</h2><table class="wp-list-table ${this.get_table_classes().join(' ')}">
		${this.print_table_description()}	<thead>
	<tr>
		${this.print_column_headers()}	</tr>
	</thead>

	<tbody id="the-list"${this.args.singular ? ` data-wp-lists='list:${this.args.singular}'` : ''}
				>
				${rows}
		</tbody>

	<tfoot>
	<tr>
		${this.print_column_headers(false)}	</tr>
	</tfoot>

</table>
	${this.display_tablenav('bottom', nonce)}`;
	}

	// @ports wp-admin/includes/class-wp-list-table.php WP_List_Table::row_actions 7.2
	protected row_actions(actions: Record<string, string>, always_visible = false): string {
		const keys = Object.keys(actions);
		if (!keys.length) return '';
		return `<div class="${always_visible ? 'row-actions visible' : 'row-actions'}">`
			+ keys.map((k, i) => `<span class='${k}'>${actions[k]}${i < keys.length - 1 ? ' | ' : ''}</span>`).join('')
			+ '</div><button type="button" class="toggle-row"><span class="screen-reader-text">Show more details</span></button>';
	}

	// @ports wp-admin/includes/class-wp-list-table.php WP_List_Table::months_dropdown 7.2
	protected async months_dropdown(post_type: string): Promise<string> {
		const status = this.wp.url.searchParams.get('post_status');
		const extra = status === 'trash' ? "post_status = 'trash'" : "post_status != 'auto-draft' AND post_status != 'trash'";
		const { results } = await this.wp.db.prepare(`SELECT DISTINCT substr(post_date, 1, 4) y, substr(post_date, 6, 2) m FROM wp_posts WHERE post_type = ? AND ${extra} ORDER BY post_date DESC`)
			.bind(post_type).all<{ y: string; m: string }>();
		const months = results.filter((r, i, all) => all.findIndex(x => x.y === r.y && x.m === r.m) === i);
		if (!months.length) return '';
		const selected = Number(this.wp.url.searchParams.get('m')) || 0;
		const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
		return `		<label for="filter-by-date" class="screen-reader-text">Filter by date</label>
		<select name="m" id="filter-by-date">
			<option${selected === 0 ? " selected='selected'" : ''} value="0">All dates</option>
		${months.filter(r => Number(r.y)).map(r => `<option ${selected === Number(r.y + r.m) ? "selected='selected'" : ''} value='${r.y}${r.m}'>${names[Number(r.m) - 1]} ${r.y}</option>\n`).join('')}		</select>
`;
	}

	// @ports wp-admin/includes/class-wp-list-table.php WP_List_Table::comments_bubble 7.2
	protected comments_bubble(post_id: number, approved: number, pending: number, trashed: boolean): string {
		const plural = (n: number, one: string, many: string) => (n === 1 ? one : many).replace('%s', String(n));
		const approved_only = plural(approved, '%s comment', '%s comments');
		const approved_phrase = plural(approved, '%s approved comment', '%s approved comments');
		let out: string;
		if (!approved && !pending) out = '<span aria-hidden="true">&#8212;</span><span class="screen-reader-text">No comments</span>';
		else if (approved && trashed) out = `<span class="post-com-count post-com-count-approved"><span class="comment-count-approved" aria-hidden="true">${approved}</span><span class="screen-reader-text">${pending ? approved_phrase : approved_only}</span></span>`;
		else if (approved) out = `<a href="${esc_url(`${this.wp.siteurl}/wp-admin/edit-comments.php?p=${post_id}&comment_status=approved`)}" class="post-com-count post-com-count-approved"><span class="comment-count-approved" aria-hidden="true">${approved}</span><span class="screen-reader-text">${pending ? approved_phrase : approved_only}</span></a>`;
		else out = `<span class="post-com-count post-com-count-no-comments"><span class="comment-count comment-count-no-comments" aria-hidden="true">${approved}</span><span class="screen-reader-text">${pending ? 'No approved comments' : 'No comments'}</span></span>`;
		if (pending) out += `<a href="${esc_url(`${this.wp.siteurl}/wp-admin/edit-comments.php?p=${post_id}&comment_status=moderated`)}" class="post-com-count post-com-count-pending"><span class="comment-count-pending" aria-hidden="true">${pending}</span><span class="screen-reader-text">${plural(pending, '%s pending comment', '%s pending comments')}</span></a>`;
		else out += `<span class="post-com-count post-com-count-pending post-com-count-no-pending"><span class="comment-count comment-count-no-pending" aria-hidden="true">${pending}</span><span class="screen-reader-text">${approved ? 'No pending comments' : 'No comments'}</span></span>`;
		return out;
	}
}
