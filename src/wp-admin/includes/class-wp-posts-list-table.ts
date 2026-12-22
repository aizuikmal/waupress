// ← wp-admin/includes/class-wp-posts-list-table.php: the Posts and Pages lists.
import { get_the_excerpt, wp_dropdown_pages } from '../../wp-includes/post-template';
import { esc_attr, esc_html } from '../../html';
import type { WP } from '../../wp-settings';
import { admin_url } from '../../wp-settings';
import { can_post, current_user_can } from '../../wp-includes/capabilities';
import { ADMIN_ALL_STATUSES, wp_count_posts, wp_query, type Post, type QueryVars } from '../../wp-includes/class-wp-query';
import { mysql2date } from '../../wp-includes/functions';
import { get_edit_post_link, get_permalink } from '../../wp-includes/link-template';
import { get_option, get_user_setting, set_user_setting } from '../../wp-includes/option';
import { wp_create_nonce } from '../../wp-includes/pluggable';
import { current_theme_supports, get_theme_support } from '../../wp-includes/theme';
import { apply_filters } from '../../wp-includes/plugin';
import { get_the_terms, wp_dropdown_categories, wp_terms_checklist, type Term } from '../../wp-includes/taxonomy';
import { get_user_meta } from '../../wp-includes/user';
import { esc_url } from '../../wp-includes/formatting';
import { add_query_arg } from '../../wp-includes/functions';
import { WP_List_Table, type Sortable, type View } from './class-wp-list-table';

// Status labels as registered (register_post_status): label_count singular/plural.
const STATUS_LABELS: Record<string, [string, string]> = {
	publish: ['Published', 'Published'], future: ['Scheduled', 'Scheduled'], draft: ['Draft', 'Drafts'],
	pending: ['Pending', 'Pending'], private: ['Private', 'Private'], trash: ['Trash', 'Trash'],
};

type Author = { ID: number; display_name: string; user_login: string };

// @ports wp-admin/includes/template.php _draft_or_post_title 7.2 (get_the_title adds no Private:/Protected: in wp-admin)
export const draft_or_post_title = (post: Post) => esc_html(post.post_title.trim() || '(no title)');

// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table 7.2
export class WP_Posts_List_Table extends WP_List_Table<Post> {
	mode = 'list';
	private q: QueryVars = { post_type: 'post', posts_per_page: 20 };
	private counts: Record<string, number> = {};
	private user_posts_count = 0;
	private sticky_posts: number[] = [];
	private sticky_posts_count = 0;
	private hidden: string[] = [];
	private is_trash = false;
	private authors = new Map<number, Author>();
	private categories = new Map<number, Term[]>();
	private thumbnails = new Set<number>(); // posts with a featured image (_thumbnail_id)
	private excerpts = new Map<number, string>(); // the_excerpt() of each row, in Extended view
	private tags = new Map<number, Term[]>();
	private pending = new Map<number, number>();
	private templates = new Map<number, string>();
	private rights = new Map<number, { edit: boolean; delete: boolean }>();
	private actions = new Map<number, Record<string, string>>(); // each row's actions, through post_row_actions / page_row_actions
	private states = new Map<number, string[]>();                 // each row's post states, through display_post_states
	private can = { edit_posts: false, edit_others_posts: false, delete_posts: false, publish_posts: false };
	private filters = '';
	private hierarchical_display = false;
	private current_level = 0;
	private to_display: [number, number][] = []; // hierarchical display: [post ID, level] on this page
	private ancestors = new Map<number, Post>(); // the parents of the rows, for levels and "Child of …"

	constructor(wp: WP, private post_type = 'post') {
		super(wp, { plural: 'posts', screen: `edit-${post_type}` });
	}

	// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::prepare_items 7.2
	// @ports wp-admin/includes/post.php wp_edit_posts_query 7.2
	// What every request needs: the user's rights, hidden columns and the sticky posts.
	private async setup() {
		const wp = this.wp;
		for (const cap of Object.keys(this.can) as (keyof typeof this.can)[]) this.can[cap] = await current_user_can(wp, cap);
		this.hidden = Object.values((await get_user_meta(wp.db, wp.user!.ID, `manage${this.args.screen}columnshidden`)) || {}) as string[];
		this.sticky_posts = Object.values((await get_option(wp, 'sticky_posts', [])) as Record<string, number>).map(Number);
	}

	// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::prepare_items 7.2
	// @ports wp-admin/includes/post.php wp_edit_posts_query 7.2
	async prepare_items() {
		const wp = this.wp, get = (k: string) => wp.url.searchParams.get(k) ?? '';
		const uid = wp.user!.ID;
		await this.setup();
		if (get('mode')) {
			this.mode = get('mode') === 'excerpt' ? 'excerpt' : 'list';
			await set_user_setting(wp, 'posts_list_mode', this.mode);
		} else {
			this.mode = await get_user_setting(wp, 'posts_list_mode', 'list');
		}
		const per_page = Number(await get_user_meta(wp.db, uid, `edit_${this.post_type}_per_page`)) || 20;
		const statuses = [...ADMIN_ALL_STATUSES, 'trash'];
		const post_status = statuses.includes(get('post_status')) ? get('post_status') : '';
		this.is_trash = post_status === 'trash';
		this.q = {
			post_type: this.post_type, post_status, posts_per_page: per_page, paged: Number(get('paged')) || 1,
			author: Number(get('author')) || undefined, s: get('s') || undefined, m: Number(get('m')) || undefined,
			cat: Number(get('cat')) || undefined, category_name: get('category_name') || undefined, tag: get('tag') || undefined,
			orderby: get('orderby') || (['pending', 'draft'].includes(post_status) ? 'modified' : undefined),
			order: get('order') || (post_status === 'pending' ? 'ASC' : undefined),
			post__in: get('show_sticky') ? this.sticky_posts : undefined,
		};
		// Users who can only edit their own posts see Mine by default.
		this.user_posts_count = (await wp.db.prepare(`SELECT COUNT(*) n FROM wp_posts WHERE post_type = ? AND post_status NOT IN ('trash', 'auto-draft') AND post_author = ?`).bind(this.post_type, uid).first<{ n: number }>())?.n ?? 0;
		if (this.user_posts_count && !this.can.edit_others_posts && !get('post_status') && !get('all_posts') && !get('author') && !get('show_sticky')) this.q.author = uid;
		if (this.sticky_posts.length && this.post_type === 'post') {
			this.sticky_posts_count = (await wp.db.prepare(`SELECT COUNT(*) n FROM wp_posts WHERE post_type = ? AND post_status NOT IN ('trash', 'auto-draft') AND ID IN (${this.sticky_posts.map(() => '?').join(',')})`)
				.bind(this.post_type, ...this.sticky_posts).first<{ n: number }>())?.n ?? 0;
		}
		// A hierarchical type with no other order: all of them, in menu order then title (wp_edit_posts_query).
		if (this.post_type === 'page' && !this.q.orderby) Object.assign(this.q, { orderby: 'menu_order title', order: 'asc', posts_per_page: -1, paged: 1 });
		this.hierarchical_display = this.post_type === 'page' && this.q.orderby === 'menu_order title';
		this.counts = await wp_count_posts(wp, this.post_type);
		const { posts, found_posts } = await wp_query(wp, this.q);
		if (this.hierarchical_display) {
			this.to_display = this._display_rows_hierarchical(posts, Math.max(1, Number(get('paged')) || 1), per_page);
			const by_id = new Map(posts.map(p => [p.ID, p]));
			this.items = this.to_display.map(([id]) => by_id.get(id)!);
			this.set_pagination_args(posts.length, per_page);
			for (const p of posts) this.ancestors.set(p.ID, p);
		} else {
			this.items = posts;
			this.set_pagination_args(found_posts, per_page);
		}
		await this.load(this.items);
		this.filters = await this.build_filters();
	}

	// Authors, terms, pending comments, templates and rights for the rows to print.
	private async load(posts: Post[]) {
		const wp = this.wp;
		const ids = posts.map(p => p.ID);
		const authorIds = [...new Set(posts.map(p => p.post_author))];
		if (authorIds.length) {
			const { results } = await wp.db.prepare(`SELECT ID, display_name, user_login FROM wp_users WHERE ID IN (${authorIds.map(() => '?').join(',')})`).bind(...authorIds).all<Author>();
			for (const a of results) this.authors.set(a.ID, a);
		}
		this.categories = await get_the_terms(wp, ids, 'category');
		this.tags = await get_the_terms(wp, ids, 'post_tag');
		if (ids.length) {
			const { results } = await wp.db.prepare(`SELECT comment_post_ID id, COUNT(*) n FROM wp_comments WHERE comment_approved = '0' AND comment_post_ID IN (${ids.map(() => '?').join(',')}) GROUP BY comment_post_ID`).bind(...ids).all<{ id: number; n: number }>();
			for (const r of results) this.pending.set(r.id, r.n);
			const meta = await wp.db.prepare(`SELECT post_id id, meta_value v FROM wp_postmeta WHERE meta_key = '_wp_page_template' AND post_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<{ id: number; v: string }>();
			for (const r of meta.results) this.templates.set(r.id, r.v);
			const thumbs = await wp.db.prepare(`SELECT post_id id FROM wp_postmeta WHERE meta_key = '_thumbnail_id' AND CAST(meta_value AS INTEGER) > 0 AND post_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<{ id: number }>();
			for (const r of thumbs.results) this.thumbnails.add(r.id);
		}
		for (const p of posts) this.rights.set(p.ID, { edit: await can_post(wp, p, 'edit'), delete: await can_post(wp, p, 'delete') });
		for (const p of posts) {
			this.actions.set(p.ID, await apply_filters(wp, p.post_type === 'page' ? 'page_row_actions' : 'post_row_actions', this.base_row_actions(p, this.can_edit(p)), p));
			this.states.set(p.ID, await apply_filters(wp, 'display_post_states', this.base_post_states(p), p));
		}
		// Parents of every row, whatever their status (the level-N class, "Child of …").
		for (const p of posts) {
			for (let parent = p.post_parent, n = 0; parent && n < 100; n++) {
				if (!this.ancestors.has(parent)) {
					const row = await wp.db.prepare('SELECT * FROM wp_posts WHERE ID = ?').bind(parent).first<Post>();
					if (!row) break;
					this.ancestors.set(parent, row);
				}
				parent = this.ancestors.get(parent)!.post_parent;
			}
		}
		if (this.mode === 'excerpt') for (const p of posts) this.excerpts.set(p.ID, p.post_password ? 'There is no excerpt because this is a protected post.' : await get_the_excerpt(wp, p));
	}

	// One row, as the Quick Edit ajax response prints it (display_rows for a single post).
	async row(post: Post, mode: string, level = 0): Promise<string> {
		await this.setup();
		this.mode = mode === 'excerpt' ? 'excerpt' : 'list';
		await this.load([post]);
		return this.single_row(post, level);
	}

	// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::_display_rows_hierarchical 7.2
	// Which pages this page of the table shows, and at what level: each parent followed by its children; when a
	// page starts inside a subtree, its parents first; orphans (parent not listed) last, at level 0.
	private _display_rows_hierarchical(pages: Post[], pagenum: number, per_page: number): [number, number][] {
		const start = (pagenum - 1) * per_page, end = start + per_page;
		const to_display = new Map<number, number>();
		let count = 0;
		let top = pages;
		const children = new Map<number, Post[]>();
		const searching = !!this.wp.url.searchParams.get('s');
		if (!searching) {
			top = [];
			for (const page of pages) {
				if (page.post_parent > 0 && page.post_parent !== page.ID) children.set(page.post_parent, [...(children.get(page.post_parent) ?? []), page]);
				else top.push(page);
			}
		}
		const by_id = new Map(pages.map(p => [p.ID, p]));
		// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::_page_rows 7.2
		const page_rows = (parent: number, level: number) => {
			const kids = children.get(parent);
			if (!kids) return;
			for (const page of kids) {
				if (count >= end) break;
				if (count === start && page.post_parent > 0) {
					const mine: Post[] = [];
					for (let p = page.post_parent; p;) {
						const parent_post = by_id.get(p) ?? this.ancestors.get(p);
						if (!parent_post) break;
						mine.push(parent_post);
						p = parent_post.post_parent;
					}
					let num = mine.length;
					for (let my = mine.pop(); my; my = mine.pop()) to_display.set(my.ID, level - num--);
				}
				if (count >= start) to_display.set(page.ID, level);
				count++;
				page_rows(page.ID, level + 1);
			}
			children.delete(parent); // what is left are orphans
		};
		for (const page of top) {
			if (count >= end) break;
			if (count >= start) to_display.set(page.ID, 0);
			count++;
			if (!searching) page_rows(page.ID, 1);
		}
		if (!searching && count < end) {
			for (const orphans of children.values()) for (const op of orphans) {
				if (count >= end) break;
				if (count >= start) to_display.set(op.ID, 0);
				count++;
			}
		}
		return [...to_display];
	}

	protected no_items() { return this.post_type === 'page' ? (this.is_trash ? 'No pages found in Trash.' : 'No pages found.') : this.is_trash ? 'No posts found in Trash.' : 'No posts found.'; }
	protected get_hidden_columns() { return this.hidden; }
	protected get_default_primary_column_name() { return 'title'; }
	protected get_table_classes() { return ['widefat', 'fixed', 'striped', `table-view-${this.mode}`, this.post_type === 'page' ? 'pages' : 'posts']; }

	// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::get_columns 7.2
	get_columns() {
		const status = this.wp.url.searchParams.get('post_status') || 'all';
		const columns: Record<string, string> = { cb: '<input type="checkbox" />', title: 'Title', author: 'Author', ...(this.post_type === 'post' ? { categories: 'Categories', tags: 'Tags' } : {}) };
		if (!['pending', 'draft', 'future'].includes(status)) columns.comments = '<span class="vers comment-grey-bubble" title="Comments" aria-hidden="true"></span><span class="screen-reader-text">Comments</span>';
		columns.date = 'Date';
		return columns;
	}

	// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::get_sortable_columns 7.2
	protected get_sortable_columns(): Record<string, Sortable> {
		if (this.post_type === 'page') return {
			title: ['title', false, 'Title', this.wp.url.searchParams.has('orderby') ? 'Table ordered by Title.' : 'Table ordered by Hierarchical Menu Order and Title.', 'asc'],
			parent: ['parent', false],
			comments: ['comment_count', false, 'Comments', 'Table ordered by Comments.'],
			date: ['date', true, 'Date', 'Table ordered by Date.'],
		};
		return {
			title: ['title', false, 'Title', 'Table ordered by Title.'],
			parent: ['parent', false],
			comments: ['comment_count', false, 'Comments', 'Table ordered by Comments.'],
			date: ['date', true, 'Date', 'Table ordered by Date.', 'desc'],
		};
	}

	// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::get_views 7.2
	get_views(): Record<string, View> {
		const get = (k: string) => this.wp.url.searchParams.get(k);
		const uid = this.wp.user!.ID;
		const total = ADMIN_ALL_STATUSES.reduce((sum, s) => sum + (this.counts[s] ?? 0), 0);
		const views: Record<string, View> = {};
		const allArgs: Record<string, string | number> = { post_type: this.post_type };
		let mine: View | null = null;
		if (this.user_posts_count && this.user_posts_count !== total) {
			mine = { url: add_query_arg({ post_type: this.post_type, author: uid }, 'edit.php'), label: `Mine <span class="count">(${this.user_posts_count})</span>`, current: Number(get('author')) === uid };
			allArgs.all_posts = 1;
		}
		const params = [...this.wp.url.searchParams.keys()].filter(k => k !== 'paged');
		const base = params.length === 0 || (params.length === 1 && (get('post_type') === this.post_type || !!get('mode')));
		views.all = { url: add_query_arg(allArgs, 'edit.php'), label: `All <span class="count">(${total})</span>`, current: base || !!get('all_posts') };
		if (mine) views.mine = mine;
		for (const status of [...ADMIN_ALL_STATUSES, 'trash']) {
			const n = this.counts[status];
			if (!n) continue;
			const [one, many] = STATUS_LABELS[status];
			views[status] = { url: add_query_arg({ post_status: status, post_type: this.post_type }, 'edit.php'), label: `${n === 1 ? one : many} <span class="count">(${n})</span>`, current: get('post_status') === status };
		}
		if (this.sticky_posts_count) {
			const entries = Object.entries(views);
			const at = entries.findIndex(([k]) => k === (views.publish ? 'publish' : 'all')) + 1;
			entries.splice(at, 0, ['sticky', { url: add_query_arg({ post_type: this.post_type, show_sticky: 1 }, 'edit.php'), label: `Sticky <span class="count">(${this.sticky_posts_count})</span>`, current: !!get('show_sticky') }]);
			return Object.fromEntries(entries);
		}
		return views;
	}

	// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::get_bulk_actions 7.2
	protected get_bulk_actions() {
		const actions: Record<string, string> = {};
		if (this.can.edit_posts) { if (this.is_trash) actions.untrash = 'Restore'; else actions.edit = 'Bulk edit'; }
		if (this.can.delete_posts) { if (this.is_trash) actions.delete = 'Delete permanently'; else actions.trash = 'Move to Trash'; }
		return actions;
	}

	// The month and category filters (extra_tablenav 'top'), loaded in prepare_items.
	private async build_filters(): Promise<string> {
		const months = await this.months_dropdown(this.post_type);
		const cats = this.post_type !== 'post' ? '' : `<label class="screen-reader-text" for="cat">Filter by category</label>${await wp_dropdown_categories(this.wp, Number(this.wp.url.searchParams.get('cat')) || 0, 'All Categories')}`;
		return `${months}${cats}<input type="submit" name="filter_action" id="post-query-submit" class="button button-compact" value="Filter"  />`;
	}

	// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::extra_tablenav 7.2
	protected extra_tablenav(which: 'top' | 'bottom') {
		const empty_trash = this.is_trash && this.has_items() && this.can.edit_others_posts
			? `<input type="submit" name="delete_all" id="delete_all" class="button apply" value="Empty Trash"  />` : '';
		return `		<div class="alignleft actions">
				${which === 'top' ? this.filters : ''}${empty_trash}		</div>
`;
	}

	protected display_rows(): string {
		if (!this.hierarchical_display) return this.items.map(p => this.single_row(p)).join('');
		return this.to_display.map(([id, level]) => '\t' + this.single_row(this.items.find(p => p.ID === id)!, level)).join('');
	}

	private can_edit(post: Post) { return this.rights.get(post.ID)?.edit ?? false; }
	private can_delete(post: Post) { return this.rights.get(post.ID)?.delete ?? false; }

	// @ports wp-admin/includes/template.php _post_states 7.2
	private post_states(post: Post): string {
		const states = this.states.get(post.ID) ?? [];
		return states.length ? ' &mdash; ' + states.map((s, i) => `<span class='post-state'>${s}${i < states.length - 1 ? ', ' : ''}</span>`).join('') : '';
	}

	// @ports wp-admin/includes/template.php get_post_states 7.2 (before display_post_states)
	private base_post_states(post: Post): string[] {
		const view = this.wp.url.searchParams.get('post_status') ?? '';
		const states: string[] = [];
		if (post.post_password) states.push('Password protected');
		if (post.post_status === 'private' && view !== 'private') states.push('Private');
		if (post.post_status === 'draft' && view !== 'draft') states.push('Draft');
		if (post.post_status === 'pending' && view !== 'pending') states.push('Pending');
		if (this.sticky_posts.includes(post.ID)) states.push('Sticky');
		if (post.post_status === 'future') states.push('Scheduled');
		if (this.wp.options.get('show_on_front') === 'page') {
			if (Number(this.wp.options.get('page_on_front')) === post.ID) states.push('Front Page');
			if (Number(this.wp.options.get('page_for_posts')) === post.ID) states.push('Posts Page');
		}
		if (Number(this.wp.options.get('wp_page_for_privacy_policy')) === post.ID) states.push('Privacy Policy Page');
		return states;
	}

	// @ports wp-admin/includes/template.php get_inline_data 7.2
	private inline_data(post: Post): string {
		const d = (f: string) => mysql2date(f, post.post_date);
		const cats = (this.categories.get(post.ID) ?? []).map(t => t.term_id).join(',');
		const tags = (this.tags.get(post.ID) ?? []).map(t => t.name).join(', ');
		return `
<div class="hidden" id="inline_${post.ID}">
	<div class="post_title">${esc_html(post.post_title.trim())}</div>
	<div class="post_name">${post.post_name}</div>
	<div class="post_author">${post.post_author}</div>
	<div class="comment_status">${esc_html(post.comment_status)}</div>
	<div class="ping_status">${esc_html(post.ping_status)}</div>
	<div class="_status">${esc_html(post.post_status)}</div>
	<div class="jj">${d('d')}</div>
	<div class="mm">${d('m')}</div>
	<div class="aa">${d('Y')}</div>
	<div class="hh">${d('H')}</div>
	<div class="mn">${d('i')}</div>
	<div class="ss">${d('s')}</div>
	<div class="post_password">${esc_html(post.post_password)}</div>${this.post_type === 'page'
		? `<div class="post_parent">${post.post_parent}</div><div class="page_template">${esc_html(this.templates.get(post.ID) || 'default')}</div><div class="menu_order">${post.menu_order}</div></div>`
		: `<div class="page_template">${esc_html(this.templates.get(post.ID) || 'default')}</div><div class="post_category" id="category_${post.ID}">${cats}</div><div class="tags_input" id="post_tag_${post.ID}">${esc_html(tags)}</div><div class="sticky">${this.sticky_posts.includes(post.ID) ? 'sticky' : ''}</div><div class="post_format"></div></div>`}`;
	}

	// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::column_title 7.2
	private column_title(post: Post, can_edit: boolean): string {
		let parent_name: string | undefined;
		// Sent level 0 though it has a parent (a search, an orphan): find its real level and the top parent's name.
		if (this.hierarchical_display && this.current_level === 0 && post.post_parent > 0) {
			for (let find = post.post_parent; find > 0;) {
				const parent = this.ancestors.get(find);
				if (!parent) break;
				this.current_level++;
				find = parent.post_parent;
				parent_name ??= parent.post_title;
			}
		}
		const title = draft_or_post_title(post);
		let out = can_edit && post.post_status !== 'trash' ? '<div class="locked-info"><span class="locked-avatar"></span> <span class="locked-text"></span></div>\n' : '';
		const pad = '<span aria-hidden="true">&#8212;</span> '.repeat(this.current_level);
		let described_by = '', linked = '', nolink = '';
		const parent = post.post_parent ? this.ancestors.get(post.post_parent) : undefined;
		if (parent) {
			const child_of = esc_html(`Child of ${parent.post_title.replace(/<[^>]*>/g, '')}`);
			described_by = ` aria-describedby="post-hierarchy-${post.ID}"`;
			linked = `<span id="post-hierarchy-${post.ID}" class="hidden">${child_of}</span>`;
			nolink = `<span id="post-hierarchy-${post.ID}" class="screen-reader-text"> (${child_of})</span>`;
		}
		out += '<strong>';
		out += can_edit && post.post_status !== 'trash' ? `${pad}<a class="row-title" href="${get_edit_post_link(this.wp, post.ID)}"${described_by}>${title}</a>${linked}` : `${pad}<span>${title}${nolink}</span>`;
		out += this.post_states(post);
		if (parent_name !== undefined) out += ` | Parent Page: ${esc_html(parent_name)}`;
		out += '</strong>\n';
		if (this.mode === 'excerpt' && this.post_type !== 'page') {
			const excerpt = esc_html(this.excerpts.get(post.ID) ?? '').replace(/&amp;hellip;/g, '&hellip;');
			out += post.post_password ? `<span class="protected-post-excerpt">${excerpt}</span>` : excerpt;
		}
		if (can_edit) out += this.inline_data(post);
		return out;
	}

	// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::handle_row_actions 7.2
	private row_actions_for(post: Post): string {
		return this.row_actions(this.actions.get(post.ID) ?? {}, this.mode === 'excerpt');
	}

	// The row actions handle_row_actions builds, before the row-actions filter.
	private base_row_actions(post: Post, can_edit: boolean): Record<string, string> {
		const title = draft_or_post_title(post);
		const actions: Record<string, string> = {};
		const link = (action: string) => `${admin_url(this.wp, `post.php?post=${post.ID}&amp;action=${action}`)}&amp;_wpnonce=${wp_create_nonce(this.wp, `${action}-post_${post.ID}`)}`;
		if (can_edit && post.post_status !== 'trash') {
			actions.edit = `<a href="${get_edit_post_link(this.wp, post.ID)}" aria-label="${esc_attr(`Edit “${title}”`).replace('“', '&#8220;').replace('”', '&#8221;')}">Edit</a>`;
			actions['inline hide-if-no-js'] = `<button type="button" class="button-link editinline" aria-label="Quick edit &#8220;${title}&#8221; inline" aria-expanded="false">Quick&nbsp;Edit</button>`;
		}
		if (this.can_delete(post)) {
			if (post.post_status === 'trash') {
				actions.untrash = `<a href="${link('untrash')}" aria-label="Restore &#8220;${title}&#8221; from the Trash">Restore</a>`;
				actions.delete = `<a href="${link('delete')}" class="submitdelete" aria-label="Delete &#8220;${title}&#8221; permanently">Delete Permanently</a>`;
			} else {
				actions.trash = `<a href="${link('trash')}" class="submitdelete" aria-label="Move &#8220;${title}&#8221; to the Trash">Trash</a>`;
			}
		}
		if (['pending', 'draft', 'future'].includes(post.post_status)) {
			if (can_edit) actions.view = `<a href="${esc_url(`${this.wp.siteurl}/?${post.post_type === 'page' ? 'page_id' : 'p'}=${post.ID}&preview=true`)}" rel="bookmark" aria-label="Preview &#8220;${title}&#8221;">Preview</a>`;
		} else if (post.post_status !== 'trash') {
			actions.view = `<a href="${get_permalink(this.wp, post)}" rel="bookmark" aria-label="View &#8220;${title}&#8221;">View</a>`;
		}
		return actions;
	}

	// @ports wp-includes/post-template.php get_post_class 7.2 (admin)
	private post_class(post: Post): string {
		const classes = [`post-${post.ID}`, `type-${post.post_type}`, `status-${post.post_status}`, ...(post.post_type === 'post' ? ['format-standard'] : [])];
		if (post.post_password) classes.push('post-password-required');
		else if (this.thumbnails.has(post.ID)) classes.push('has-post-thumbnail');
		classes.push('hentry');
		for (const t of this.categories.get(post.ID) ?? []) classes.push(`category-${t.slug}`);
		for (const t of this.tags.get(post.ID) ?? []) classes.push(`tag-${t.slug}`);
		return classes.join(' ');
	}

	// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::single_row 7.2
	protected single_row(post: Post, level = 0): string {
		this.current_level = level;
		const [columns, hidden, , primary] = this.get_column_info();
		const can_edit = this.can_edit(post);
		const title = draft_or_post_title(post);
		const cells = Object.entries(columns).map(([name, label]) => {
			const classes = `${name} column-${name}${name === primary ? ' has-row-actions column-primary' : ''}${hidden.includes(name) ? ' hidden' : ''}`;
			const data = `data-colname="${esc_attr(label.replace(/<[^>]*>/g, ''))}"`;
			switch (name) {
				case 'cb': return `<td class="check-column">${can_edit ? `			<input id="cb-select-${post.ID}" type="checkbox" name="post[]" value="${post.ID}" />
			<label for="cb-select-${post.ID}">
				<span class="screen-reader-text">
				Select ${title}				</span>
			</label>
			<div class="locked-indicator">
				<span class="locked-indicator-icon" aria-hidden="true"></span>
				<span class="screen-reader-text">
				&#8220;${title}&#8221; is locked				</span>
			</div>
			` : ''}</td>`;
				case 'title': return `<th scope="row" class="${classes} page-title" ${data} aria-label="${esc_attr(post.post_title || 'no title')}">${this.column_title(post, can_edit)}${this.row_actions_for(post)}</th>`;
				case 'author': {
					const a = this.authors.get(post.post_author);
					return `<td class='${classes}' ${data}>${a ? `<a href="${esc_url(add_query_arg({ post_type: post.post_type, author: a.ID }, 'edit.php'))}">${esc_html(a.display_name)}</a>` : '<span aria-hidden="true">&#8212;</span><span class="screen-reader-text">(no author)</span>'}</td>`;
				}
				case 'categories': case 'tags': {
					const terms = (name === 'categories' ? this.categories : this.tags).get(post.ID) ?? [];
					const qv = name === 'categories' ? 'category_name' : 'tag';
					return `<td class='${classes}' ${data}>${terms.length ? terms.map(t => `<a href="${esc_url(add_query_arg({ [qv]: t.slug }, 'edit.php'))}">${esc_html(t.name)}</a>`).join(', ')
						: `<span aria-hidden="true">&#8212;</span><span class="screen-reader-text">${name === 'categories' ? 'Uncategorized' : 'No tags'}</span>`}</td>`;
				}
				case 'comments': return `<td class='${classes}' ${data}>		<div class="post-com-count-wrapper">
		${this.comments_bubble(post.ID, post.comment_count, this.pending.get(post.ID) ?? 0, post.post_status === 'trash')}		</div>
		</td>`;
				case 'date': {
					const when = post.post_date === '0000-00-00 00:00:00' ? 'Unpublished' : `${mysql2date('Y/m/d', post.post_date)} at ${mysql2date('g:i a', post.post_date)}`;
					const missed = post.post_status === 'future' && Date.parse(post.post_date_gmt.replace(' ', 'T') + 'Z') < Date.now();
					const status = post.post_status === 'publish' ? 'Published' : post.post_status === 'future' ? (missed ? '<strong class="error-message">Missed schedule</strong>' : 'Scheduled') : 'Last Modified';
					return `<td class='${classes}' ${data}>${status}<br />${when}</td>`;
				}
			}
			return `<td class='${classes}' ${data}></td>`;
		}).join('');
		const author = post.post_author === this.wp.user!.ID ? 'self' : 'other';
		let depth = 0;
		for (let p = post.post_parent; p && depth < 100; depth++) p = this.ancestors.get(p)?.post_parent ?? 0;
		return `<tr id="post-${post.ID}" class="iedit author-${author} level-${depth} ${this.post_class(post)}">
			${cells}		</tr>
		`;
	}

	// The Quick Edit and Bulk Edit forms (hidden, cloned by inline-edit-post.js).
	// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::inline_edit 7.2
	async inline_edit(): Promise<string> {
		const wp = this.wp;
		const colspan = this.get_column_count();
		const first = this.items[0];
		const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
		const mm = first ? mysql2date('m', first.post_date) : '01';
		const month_options = months.map((m, i) => `\t\t\t<option value="${String(i + 1).padStart(2, '0')}" data-text="${m}" ${String(i + 1).padStart(2, '0') === mm ? " selected='selected'" : ''}>${String(i + 1).padStart(2, '0')}-${m}</option>\n`).join('');
		const d = (f: string) => (first ? mysql2date(f, first.post_date) : '');
		const authors = await authors_dropdown(wp, this.post_type === 'page' ? 'edit_pages' : 'edit_posts');
		const templates = await page_templates(wp, this.post_type);
		const checklist = await wp_terms_checklist(wp);
		const can_publish = this.can.publish_posts;
		const statusOptions = (bulk: boolean) => [
			...(bulk ? [['-1', '&mdash; No Change &mdash;']] : []),
			...(can_publish ? [['publish', 'Published'], ['future', 'Scheduled'], ...(bulk ? [['private', 'Private']] : [])] : []),
			['pending', 'Pending Review'], ['draft', 'Draft'],
		].map(([v, l]) => `\t\t\t\t\t\t\t\t\t<option value="${v}">${l}</option>\n\t\t\t\t\t\t\t\t\t`).join('');
		const template_select = (bulk: boolean) => templates.length ? `
					<label>
						<span class="title">Template</span>
						<select name="page_template">
							${bulk ? '<option value="-1">&mdash; No Change &mdash;</option>\n\t\t\t\t\t\t\t' : '\t\t\t\t\t\t\t'}								<option value="default">Default template</option>

${templates.map(([slug, title]) => `\t<option value='${slug}' >${title}</option>`).join('\n')}						</select>
					</label>

				` : '';
		if (this.post_type === 'page') {
			const options = templates.map(([slug, title]) => `\n\t<option value='${slug}' >${title}</option>`).join('');
			return INLINE_EDIT_PAGE({
				colspan, month_options, jj: d('d'), aa: d('Y'), hh: d('H'), mn: d('i'), ss: d('s'),
				authors: authors(false), bulk_authors: authors(true), template_options: options,
				parent: (await wp_dropdown_pages(wp, { name: 'post_parent', show_option_none: 'Main Page (no parent)', option_none_value: 0 })).trimEnd(),
				bulk_parent: (await wp_dropdown_pages(wp, { name: 'post_parent', id: 'bulk_edit_post_parent', show_option_none: 'Main Page (no parent)', option_none_value: 0, show_option_no_change: '&mdash; No Change &mdash;' })).trimEnd(),
				status: statusOptions(false), bulk_status: statusOptions(true), nonce: wp_create_nonce(wp, 'inlineeditnonce'), mode: this.mode, screen: this.args.screen,
			});
		}
		return INLINE_EDIT({
			colspan, month_options, jj: d('d'), aa: d('Y'), hh: d('H'), mn: d('i'), ss: d('s'), checklist,
			authors: authors(false), bulk_authors: authors(true), template: template_select(false), bulk_template: template_select(true),
			status: statusOptions(false), bulk_status: statusOptions(true), sticky: this.post_type === 'post' && can_publish && await current_user_can(wp, 'edit_others_posts'),
			// Bulk Edit's Format, when the theme supports post formats (only posts here do).
			formats: current_theme_supports(wp, 'post-formats') && this.post_type === 'post' ? ((get_theme_support(wp, 'post-formats') as unknown[])[0] as string[]) : null,
			nonce: wp_create_nonce(wp, 'inlineeditnonce'), mode: this.mode, screen: this.args.screen,
		});
	}
}

// @ports wp-includes/user.php wp_dropdown_users 7.2 (capability: the post type's edit_posts, "display name (login)")
async function authors_dropdown(wp: WP, cap = 'edit_posts'): Promise<(bulk: boolean) => string> {
	const { results } = await wp.db.prepare(`SELECT u.ID, u.display_name, u.user_login, m.meta_value caps FROM wp_users u JOIN wp_usermeta m ON m.user_id = u.ID AND m.meta_key = 'wp_capabilities' ORDER BY u.display_name COLLATE NOCASE`).all<Author & { caps: string }>();
	const roles = (await get_option(wp, 'wp_user_roles', {})) as Record<string, { capabilities: Record<string, boolean> }>;
	const users = results.filter(u => [...u.caps.matchAll(/s:\d+:"([^"]+)";b:1/g)].some(m => roles[m[1]]?.capabilities[cap]));
	return (bulk: boolean) => `<select name='post_author' class='authors'>\n${bulk ? "\t<option value='-1'>&mdash; No Change &mdash;</option>\n" : ''}${users.map(u => `\t<option value='${u.ID}'>${esc_html(u.display_name)} (${esc_html(u.user_login)})</option>\n`).join('')}</select>`;
}

// @ports wp-includes/class-wp-theme.php WP_Theme::get_page_templates 7.2 (block theme: theme.json customTemplates)
async function page_templates(wp: WP, post_type: string): Promise<[string, string][]> {
	const res = await wp.env.ASSETS.fetch(new Request(`${wp.siteurl}/wp-content/themes/${wp.options.get('stylesheet')}/theme.json`));
	if (!res.ok) return [];
	const json = await res.json().catch(() => ({})) as { customTemplates?: { name: string; title: string; postTypes?: string[] }[] };
	return (json.customTemplates ?? []).filter(t => (t.postTypes ?? ['page']).includes(post_type))
		.map(t => [t.name, t.title] as [string, string]).sort((a, b) => a[1].localeCompare(b[1]));
}

type InlineEditParts = {
	colspan: number; month_options: string; jj: string; aa: string; hh: string; mn: string; ss: string; checklist: string;
	authors: string; bulk_authors: string; template: string; bulk_template: string; status: string; bulk_status: string;
	sticky: boolean; formats: string[] | null; nonce: string; mode: string; screen: string;
};

// @ports wp-includes/post-formats.php get_post_format_strings 7.2
const POST_FORMAT_STRINGS: Record<string, string> = { standard: 'Standard', aside: 'Aside', chat: 'Chat', gallery: 'Gallery', link: 'Link', image: 'Image', quote: 'Quote', status: 'Status', video: 'Video', audio: 'Audio' };

const INLINE_EDIT = (p: InlineEditParts) => `
		<form method="get">
		<table style="display: none"><tbody id="inlineedit">
					<tr id="inline-edit" class="inline-edit-row inline-edit-row-post quick-edit-row quick-edit-row-post inline-edit-post" style="display: none">
			<td colspan="${p.colspan}" class="colspanchange">
			<div class="inline-edit-wrapper" role="region" aria-labelledby="quick-edit-legend">
			<fieldset class="inline-edit-col-left">
				<legend class="inline-edit-legend" id="quick-edit-legend">Quick Edit</legend>
				<div class="inline-edit-col">



						<label>
							<span class="title">Title</span>
							<span class="input-text-wrap"><input type="text" name="post_title" class="ptitle" value="" /></span>
						</label>


							<label>
								<span class="title">Slug</span>
								<span class="input-text-wrap"><input type="text" name="post_name" value="" autocomplete="off" spellcheck="false" /></span>
							</label>




									<fieldset class="inline-edit-date">
						<legend><span class="title">Date</span></legend>
						<div class="timestamp-wrap"><label><span class="screen-reader-text">Month</span><select class="form-required" name="mm">
${p.month_options}</select></label> <label><span class="screen-reader-text">Day</span><input type="text" name="jj" value="${p.jj}" size="2" maxlength="2" autocomplete="off" class="form-required" inputmode="numeric" /></label>, <label><span class="screen-reader-text">Year</span><input type="text" name="aa" value="${p.aa}" size="4" maxlength="4" autocomplete="off" class="form-required" inputmode="numeric" /></label> at <label><span class="screen-reader-text">Hour</span><input type="text" name="hh" value="${p.hh}" size="2" maxlength="2" autocomplete="off" class="form-required" inputmode="numeric" /></label>:<label><span class="screen-reader-text">Minute</span><input type="text" name="mn" value="${p.mn}" size="2" maxlength="2" autocomplete="off" class="form-required" inputmode="numeric" /></label></div><input type="hidden" id="ss" name="ss" value="${p.ss}" />					</fieldset>
					<br class="clear" />

				<label class="inline-edit-author"><span class="title">Author</span>${p.authors}</label>

					<div class="inline-edit-group wp-clearfix">
						<label class="alignleft">
							<span class="title">Password</span>
							<span class="input-text-wrap"><input type="text" name="post_password" class="inline-edit-password-input ltr" value="" /></span>
						</label>

						<span class="alignleft inline-edit-or">
							&ndash;OR&ndash;						</span>
						<label class="alignleft inline-edit-private">
							<input type="checkbox" name="keep_private" value="private" />
							<span class="checkbox-title">Private</span>
						</label>
					</div>


				</div>
			</fieldset>


				<fieldset class="inline-edit-col-center inline-edit-categories">
					<div class="inline-edit-col">


						<span class="title inline-edit-categories-label">Categories</span>
						<input type="hidden" name="post_category[]" value="0" />
						<ul class="cat-checklist category-checklist">
							${p.checklist}
						</ul>


					</div>
				</fieldset>


			<fieldset class="inline-edit-col-right">
				<div class="inline-edit-col">



				${p.template}


																				<div class="inline-edit-tags-wrap">
							<label class="inline-edit-tags">
								<span class="title">Tags</span>
								<textarea data-wp-taxonomy="post_tag" cols="22" rows="1" name="tax_input[post_tag]" class="tax_input_post_tag" aria-describedby="inline-edit-post_tag-desc"></textarea>
							</label>
							<p class="howto" id="inline-edit-post_tag-desc">Separate tags with commas</p>
							</div>





						<div class="inline-edit-group wp-clearfix">


							<label class="alignleft">
								<input type="checkbox" name="comment_status" value="open" />
								<span class="checkbox-title">Allow Comments</span>
							</label>



							<label class="alignleft">
								<input type="checkbox" name="ping_status" value="open" />
								<span class="checkbox-title">Allow Pings</span>
							</label>


						</div>



					<div class="inline-edit-group wp-clearfix">

						<label class="inline-edit-status alignleft">
							<span class="title">Status</span>
							<select name="_status">
								${p.status}</select>
						</label>

						${p.sticky ? `

								<label class="alignleft">
									<input type="checkbox" name="sticky" value="sticky" />
									<span class="checkbox-title">Make this post sticky</span>
								</label>


						` : ''}
					</div>


				</div>
			</fieldset>


			<div class="submit inline-edit-save">
									<input type="hidden" id="_inline_edit" name="_inline_edit" value="${p.nonce}" />					<button type="button" class="button button-primary save">Update</button>

				<button type="button" class="button cancel">Cancel</button>

									<span class="spinner"></span>

				<input type="hidden" name="post_view" value="${p.mode}" />
				<input type="hidden" name="screen" value="${p.screen}" />

				<div class="notice notice-error notice-alt inline hidden"><p class="error"></p></div>			</div>
		</div> <!-- end of .inline-edit-wrapper -->

			</td></tr>

						<tr id="bulk-edit" class="inline-edit-row inline-edit-row-post bulk-edit-row bulk-edit-row-post bulk-edit-post" style="display: none">
			<td colspan="${p.colspan}" class="colspanchange">
			<div class="inline-edit-wrapper" role="region" aria-labelledby="bulk-edit-legend">
			<fieldset class="inline-edit-col-left">
				<legend class="inline-edit-legend" id="bulk-edit-legend">Bulk Edit</legend>
				<div class="inline-edit-col">



						<div id="bulk-title-div">
							<div id="bulk-titles"></div>
						</div>






				</div>
			</fieldset>




			<fieldset class="inline-edit-col-right">
				<div class="inline-edit-col">

				<label class="inline-edit-author"><span class="title">Author</span>${p.bulk_authors}</label>

				${p.bulk_template}







						<div class="inline-edit-group wp-clearfix">


							<label class="alignleft">
								<span class="title">Comments</span>
								<select name="comment_status">
									<option value="">&mdash; No Change &mdash;</option>
									<option value="open">Allow</option>
									<option value="closed">Do not allow</option>
								</select>
							</label>



							<label class="alignright">
								<span class="title">Pings</span>
								<select name="ping_status">
									<option value="">&mdash; No Change &mdash;</option>
									<option value="open">Allow</option>
									<option value="closed">Do not allow</option>
								</select>
							</label>


						</div>



					<div class="inline-edit-group wp-clearfix">

						<label class="inline-edit-status alignleft">
							<span class="title">Status</span>
							<select name="_status">
								${p.bulk_status}</select>
						</label>

						${p.sticky ? `

								<label class="alignright">
									<span class="title">Sticky</span>
									<select name="sticky">
										<option value="-1">&mdash; No Change &mdash;</option>
										<option value="sticky">Sticky</option>
										<option value="unsticky">Not Sticky</option>
									</select>
								</label>


						` : ''}
					</div>

${p.formats ? `				
					<label class="alignleft">
						<span class="title">Format</span>
						<select name="post_format">
							<option value="-1">&mdash; No Change &mdash;</option>
							<option value="0">Standard</option>
																								${p.formats.map(f => `<option value="${esc_attr(f)}">${esc_html(POST_FORMAT_STRINGS[f] ?? f)}</option>
																								`).join('')}													</select>
					</label>

` : ''}
				</div>
			</fieldset>


			<div class="submit inline-edit-save">
									<input type="submit" name="bulk_edit" id="bulk_edit" class="button button-primary" value="Update"  />
				<button type="button" class="button cancel">Cancel</button>


				<input type="hidden" name="post_view" value="${p.mode}" />
				<input type="hidden" name="screen" value="${p.screen}" />

				<div class="notice notice-error notice-alt inline hidden"><p class="error"></p></div>			</div>
		</div> <!-- end of .inline-edit-wrapper -->

			</td></tr>

					</tbody></table>
		</form>
		`;

type InlineEditPageParts = {
	colspan: number; month_options: string; jj: string; aa: string; hh: string; mn: string; ss: string; authors: string; bulk_authors: string;
	parent: string; bulk_parent: string; template_options: string; status: string; bulk_status: string; nonce: string; mode: string; screen: string;
};

// The Pages version: parent, order and template instead of categories, tags and sticky.
const INLINE_EDIT_PAGE = (p: InlineEditPageParts) => `
		<form method="get">
		<table style="display: none"><tbody id="inlineedit">
					<tr id="inline-edit" class="inline-edit-row inline-edit-row-page quick-edit-row quick-edit-row-page inline-edit-page" style="display: none">
			<td colspan="${p.colspan}" class="colspanchange">
			<div class="inline-edit-wrapper" role="region" aria-labelledby="quick-edit-legend">
			<fieldset class="inline-edit-col-left">
				<legend class="inline-edit-legend" id="quick-edit-legend">Quick Edit</legend>
				<div class="inline-edit-col">

				
					
						<label>
							<span class="title">Title</span>
							<span class="input-text-wrap"><input type="text" name="post_title" class="ptitle" value="" /></span>
						</label>

						
							<label>
								<span class="title">Slug</span>
								<span class="input-text-wrap"><input type="text" name="post_name" value="" autocomplete="off" spellcheck="false" /></span>
							</label>

						
					
				
									<fieldset class="inline-edit-date">
						<legend><span class="title">Date</span></legend>
						<div class="timestamp-wrap"><label><span class="screen-reader-text">Month</span><select class="form-required" name="mm">
${p.month_options}</select></label> <label><span class="screen-reader-text">Day</span><input type="text" name="jj" value="${p.jj}" size="2" maxlength="2" autocomplete="off" class="form-required" inputmode="numeric" /></label>, <label><span class="screen-reader-text">Year</span><input type="text" name="aa" value="${p.aa}" size="4" maxlength="4" autocomplete="off" class="form-required" inputmode="numeric" /></label> at <label><span class="screen-reader-text">Hour</span><input type="text" name="hh" value="${p.hh}" size="2" maxlength="2" autocomplete="off" class="form-required" inputmode="numeric" /></label>:<label><span class="screen-reader-text">Minute</span><input type="text" name="mn" value="${p.mn}" size="2" maxlength="2" autocomplete="off" class="form-required" inputmode="numeric" /></label></div><input type="hidden" id="ss" name="ss" value="${p.ss}" />					</fieldset>
					<br class="clear" />
				
				<label class="inline-edit-author"><span class="title">Author</span>${p.authors}</label>
				
					<div class="inline-edit-group wp-clearfix">
						<label class="alignleft">
							<span class="title">Password</span>
							<span class="input-text-wrap"><input type="text" name="post_password" class="inline-edit-password-input ltr" value="" /></span>
						</label>

						<span class="alignleft inline-edit-or">
							&ndash;OR&ndash;						</span>
						<label class="alignleft inline-edit-private">
							<input type="checkbox" name="keep_private" value="private" />
							<span class="checkbox-title">Private</span>
						</label>
					</div>

				
				</div>
			</fieldset>

			
			<fieldset class="inline-edit-col-right">
				<div class="inline-edit-col">

				
				
					
						<label>
							<span class="title">Parent</span>
							${p.parent}
						</label>

					
					
						<label>
							<span class="title">Order</span>
							<span class="input-text-wrap"><input type="text" name="menu_order" class="inline-edit-menu-order-input" value="0" /></span>
						</label>

					
				
				
					<label>
						<span class="title">Template</span>
						<select name="page_template">
																					<option value="default">Default template</option>
							${p.template_options}						</select>
					</label>

				
				
				
					
						<div class="inline-edit-group wp-clearfix">

						
							<label class="alignleft">
								<input type="checkbox" name="comment_status" value="open" />
								<span class="checkbox-title">Allow Comments</span>
							</label>

						
						
						</div>

					
				
					<div class="inline-edit-group wp-clearfix">

						<label class="inline-edit-status alignleft">
							<span class="title">Status</span>
							<select name="_status">
								${p.status}</select>
						</label>

						
					</div>

				
				</div>
			</fieldset>

			
			<div class="submit inline-edit-save">
									<input type="hidden" id="_inline_edit" name="_inline_edit" value="${p.nonce}" />					<button type="button" class="button button-primary save">Update</button>
				
				<button type="button" class="button cancel">Cancel</button>

									<span class="spinner"></span>
				
				<input type="hidden" name="post_view" value="${p.mode}" />
				<input type="hidden" name="screen" value="${p.screen}" />
				
				<div class="notice notice-error notice-alt inline hidden"><p class="error"></p></div>			</div>
		</div> <!-- end of .inline-edit-wrapper -->

			</td></tr>

						<tr id="bulk-edit" class="inline-edit-row inline-edit-row-page bulk-edit-row bulk-edit-row-page bulk-edit-page" style="display: none">
			<td colspan="${p.colspan}" class="colspanchange">
			<div class="inline-edit-wrapper" role="region" aria-labelledby="bulk-edit-legend">
			<fieldset class="inline-edit-col-left">
				<legend class="inline-edit-legend" id="bulk-edit-legend">Bulk Edit</legend>
				<div class="inline-edit-col">

				
					
						<div id="bulk-title-div">
							<div id="bulk-titles"></div>
						</div>

					
				
				
				
				
				</div>
			</fieldset>

			
			<fieldset class="inline-edit-col-right">
				<div class="inline-edit-col">

				<label class="inline-edit-author"><span class="title">Author</span>${p.bulk_authors}</label>
				
					
						<label>
							<span class="title">Parent</span>
							${p.bulk_parent}
						</label>

					
					
				
				
					<label>
						<span class="title">Template</span>
						<select name="page_template">
														<option value="-1">&mdash; No Change &mdash;</option>
																					<option value="default">Default template</option>
							${p.template_options}						</select>
					</label>

				
				
				
					
						<div class="inline-edit-group wp-clearfix">

						
							<label class="alignleft">
								<span class="title">Comments</span>
								<select name="comment_status">
									<option value="">&mdash; No Change &mdash;</option>
									<option value="open">Allow</option>
									<option value="closed">Do not allow</option>
								</select>
							</label>

						
						
						</div>

					
				
					<div class="inline-edit-group wp-clearfix">

						<label class="inline-edit-status alignleft">
							<span class="title">Status</span>
							<select name="_status">
								${p.bulk_status}</select>
						</label>

						
					</div>

				
				</div>
			</fieldset>

			
			<div class="submit inline-edit-save">
									<input type="submit" name="bulk_edit" id="bulk_edit" class="button button-primary" value="Update"  />				
				<button type="button" class="button cancel">Cancel</button>

				
				<input type="hidden" name="post_view" value="${p.mode}" />
				<input type="hidden" name="screen" value="${p.screen}" />
				
				<div class="notice notice-error notice-alt inline hidden"><p class="error"></p></div>			</div>
		</div> <!-- end of .inline-edit-wrapper -->

			</td></tr>

					</tbody></table>
		</form>
		`;
