// ← wp-admin/includes/class-wp-posts-list-table.php: the Posts and Pages lists, and any registered post type's.
import { get_the_excerpt, wp_dropdown_pages } from '../../wp-includes/post-template';
import { esc_attr, esc_html } from '../../html';
import type { WP } from '../../wp-settings';
import { admin_url } from '../../wp-settings';
import { can_post, current_user_can } from '../../wp-includes/capabilities';
import { ADMIN_ALL_STATUSES, empty_wp_query, wp_count_posts, wp_query, type Post, type QueryVars } from '../../wp-includes/class-wp-query';
import { mysql2date } from '../../wp-includes/functions';
import { get_edit_post_link, get_permalink, get_preview_post_link } from '../../wp-includes/link-template';
import { get_option, get_user_setting, set_user_setting } from '../../wp-includes/option';
import { wp_create_nonce } from '../../wp-includes/pluggable';
import { current_theme_supports, get_theme_support } from '../../wp-includes/theme';
import { apply_filters, do_action } from '../../wp-includes/plugin';
import { _post_states, get_post_states } from './template';
import { get_object_taxonomies, get_taxonomy, get_the_terms, wp_dropdown_categories, wp_terms_checklist, type TaxonomyFull, type Term } from '../../wp-includes/taxonomy';
import { get_post_type_object, is_post_type_viewable, type PostTypeFull } from '../../wp-includes/post';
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

// The columns WordPress prints itself (inline_edit's $core_columns); any other is a custom column.
const CORE_COLUMNS = ['cb', 'date', 'title', 'categories', 'tags', 'comments', 'author'];

// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table 7.2
export class WP_Posts_List_Table extends WP_List_Table<Post> {
	mode = 'list';
	private type: PostTypeFull;
	private q: QueryVars = { post_type: 'post', posts_per_page: 20 };
	private counts: Record<string, number> = {};
	private user_posts_count = 0;
	private sticky_posts: number[] = [];
	private sticky_posts_count = 0;
	private hidden: string[] = [];
	private is_trash = false;
	private columns: Record<string, string> = {};
	private authors = new Map<number, Author>();
	private terms = new Map<string, Map<number, Term[]>>(); // taxonomy -> post ID -> its terms (columns, post classes, inline data)
	private custom = new Map<string, string>();               // "post ID|column": what the custom column actions print
	private thumbnails = new Set<number>(); // posts with a featured image (_thumbnail_id)
	private excerpts = new Map<number, string>(); // the_excerpt() of each row, in Extended view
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
		this.type = get_post_type_object(wp, post_type)!;
	}

	private tax(name: string): TaxonomyFull { return get_taxonomy(this.wp, name)!; }

	// What every request needs: the user's rights, hidden columns, the sticky posts and the columns.
	private async setup() {
		const wp = this.wp;
		for (const cap of Object.keys(this.can) as (keyof typeof this.can)[]) this.can[cap] = await current_user_can(wp, this.type.cap[cap]);
		this.hidden = Object.values((await get_user_meta(wp.db, wp.user!.ID, `manage${this.args.screen}columnshidden`)) || {}) as string[];
		this.sticky_posts = Object.values((await get_option(wp, 'sticky_posts', [])) as Record<string, number>).map(Number);
		this.columns = await this.build_columns();
	}

	// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::get_columns 7.2 (built once: the filters
	// it runs are async)
	private async build_columns(): Promise<Record<string, string>> {
		const wp = this.wp, pt = this.post_type;
		let columns: Record<string, string> = { cb: '<input type="checkbox" />', title: 'Title' };
		if (this.type.supports.includes('author')) columns.author = 'Author';
		let taxonomies = get_object_taxonomies(wp, pt).filter(t => this.tax(t).show_admin_column);
		taxonomies = (await apply_filters(wp, `manage_taxonomies_for_${pt}_columns`, taxonomies, pt)).filter(t => get_taxonomy(wp, t));
		for (const t of taxonomies) columns[t === 'category' ? 'categories' : t === 'post_tag' ? 'tags' : `taxonomy-${t}`] = this.tax(t).labels.name;
		const status = wp.url.searchParams.get('post_status') || 'all';
		if (this.type.supports.includes('comments') && !['pending', 'draft', 'future'].includes(status)) columns.comments = '<span class="vers comment-grey-bubble" title="Comments" aria-hidden="true"></span><span class="screen-reader-text">Comments</span>';
		columns.date = 'Date';
		columns = pt === 'page' ? await apply_filters(wp, 'manage_pages_columns', columns) : await apply_filters(wp, 'manage_posts_columns', columns, pt);
		return apply_filters(wp, `manage_${pt}_posts_columns`, columns);
	}

	// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::prepare_items 7.2
	// @ports wp-admin/includes/post.php wp_edit_posts_query 7.2 (and the query vars wp() reads: a taxonomy's query var; pre_get_posts)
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
		const tax_query = get_object_taxonomies(wp, this.post_type).filter(t => !['category', 'post_tag'].includes(t)).map(t => this.tax(t))
			.filter(t => t.query_var && get(t.query_var)).map(t => ({ taxonomy: t.name, slug: get(t.query_var as string), hierarchical: t.hierarchical }));
		this.q = {
			post_type: this.post_type, post_status, posts_per_page: per_page, paged: Number(get('paged')) || 1,
			author: Number(get('author')) || undefined, s: get('s') || undefined, m: Number(get('m')) || undefined,
			cat: Number(get('cat')) || undefined, category_name: get('category_name') || undefined, tag: get('tag') || undefined,
			orderby: get('orderby') || (['pending', 'draft'].includes(post_status) ? 'modified' : undefined),
			order: get('order') || (post_status === 'pending' ? 'ASC' : undefined),
			post__in: get('show_sticky') ? this.sticky_posts : undefined,
			tax_query: tax_query.length ? tax_query : undefined,
		};
		// Users who can only edit their own posts see Mine by default.
		this.user_posts_count = (await wp.db.prepare(`SELECT COUNT(*) n FROM wp_posts WHERE post_type = ? AND post_status NOT IN ('trash', 'auto-draft') AND post_author = ?`).bind(this.post_type, uid).first<{ n: number }>())?.n ?? 0;
		if (this.user_posts_count && !this.can.edit_others_posts && !get('post_status') && !get('all_posts') && !get('author') && !get('show_sticky')) this.q.author = uid;
		if (this.sticky_posts.length && this.post_type === 'post') {
			this.sticky_posts_count = (await wp.db.prepare(`SELECT COUNT(*) n FROM wp_posts WHERE post_type = ? AND post_status NOT IN ('trash', 'auto-draft') AND ID IN (${this.sticky_posts.map(() => '?').join(',')})`)
				.bind(this.post_type, ...this.sticky_posts).first<{ n: number }>())?.n ?? 0;
		}
		// A hierarchical type with no other order: all of them, in menu order then title (wp_edit_posts_query).
		if (this.type.hierarchical && !this.q.orderby) Object.assign(this.q, { orderby: 'menu_order title', order: 'asc', posts_per_page: -1, paged: 1 });
		this.hierarchical_display = this.type.hierarchical && this.q.orderby === 'menu_order title';
		// wp() runs the main query: a theme can change it on pre_get_posts ($query->set: its query_vars).
		const main = Object.assign(empty_wp_query(), { main: true, query_vars: this.q as unknown as ReturnType<typeof empty_wp_query>['query_vars'] });
		await do_action(wp, 'pre_get_posts', main);
		this.q = main.query_vars as unknown as QueryVars;
		this.counts = await apply_filters(wp, 'wp_count_posts', await wp_count_posts(wp, this.post_type), this.post_type, 'readable');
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

	// Authors, terms, custom columns, pending comments, templates and rights for the rows to print.
	private async load(posts: Post[]) {
		const wp = this.wp;
		const ids = posts.map(p => p.ID);
		const authorIds = [...new Set(posts.map(p => p.post_author))];
		if (authorIds.length) {
			const { results } = await wp.db.prepare(`SELECT ID, display_name, user_login FROM wp_users WHERE ID IN (${authorIds.map(() => '?').join(',')})`).bind(...authorIds).all<Author>();
			for (const a of results) this.authors.set(a.ID, a);
		}
		for (const t of get_object_taxonomies(wp, this.post_type)) this.terms.set(t, await get_the_terms(wp, ids, t));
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
			this.actions.set(p.ID, await apply_filters(wp, this.type.hierarchical ? 'page_row_actions' : 'post_row_actions', this.base_row_actions(p, this.can_edit(p)), p));
			this.states.set(p.ID, await get_post_states(wp, p, { sticky_posts: this.sticky_posts }));
		}
		// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::column_default 7.2 (a custom column: its actions)
		for (const p of posts) for (const name of Object.keys(this.columns)) {
			if (CORE_COLUMNS.includes(name) || name.startsWith('taxonomy-')) continue;
			const out = (await do_action(wp, this.type.hierarchical ? 'manage_pages_custom_column' : 'manage_posts_custom_column', name, p.ID))
				+ await do_action(wp, `manage_${p.post_type}_posts_custom_column`, name, p.ID);
			this.custom.set(`${p.ID}|${name}`, out);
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

	protected no_items() { return this.is_trash ? this.type.labels.not_found_in_trash : this.type.labels.not_found; }
	protected get_hidden_columns() { return this.hidden; }
	protected get_default_primary_column_name() { return 'title'; }
	protected get_table_classes() { return ['widefat', 'fixed', 'striped', `table-view-${this.mode}`, this.type.hierarchical ? 'pages' : 'posts']; }

	// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::get_columns 7.2 (built by build_columns)
	get_columns() { return this.columns; }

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

	// The filters before the Filter button (extra_tablenav 'top'), built in prepare_items: the months, the categories (a type
	// in the category taxonomy), what restrict_manage_posts prints; the button only when there is any.
	// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::categories_dropdown 7.2
	private async build_filters(): Promise<string> {
		const months = await this.months_dropdown(this.post_type);
		const cats = !get_object_taxonomies(this.wp, this.post_type).includes('category') ? '' : `<label class="screen-reader-text" for="cat">Filter by category</label>${await wp_dropdown_categories(this.wp, Number(this.wp.url.searchParams.get('cat')) || 0, 'All Categories')}`;
		const output = `${months}${cats}${await do_action(this.wp, 'restrict_manage_posts', this.post_type, 'top')}`;
		return output ? `${output}<input type="submit" name="filter_action" id="post-query-submit" class="button button-compact" value="Filter"  />` : '';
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

	private post_states(post: Post): string { return _post_states(this.states.get(post.ID) ?? []); }

	private post_terms(post: Post, taxonomy: string): Term[] { return this.terms.get(taxonomy)?.get(post.ID) ?? []; }

	// @ports wp-admin/includes/template.php get_inline_data 7.2
	private inline_data(post: Post): string {
		const d = (f: string) => mysql2date(f, post.post_date);
		let out = `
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
	<div class="post_password">${esc_html(post.post_password)}</div>`;
		if (this.type.hierarchical) out += `<div class="post_parent">${post.post_parent}</div>`;
		out += `<div class="page_template">${esc_html(this.templates.get(post.ID) || 'default')}</div>`;
		if (this.type.supports.includes('page-attributes')) out += `<div class="menu_order">${post.menu_order}</div>`;
		for (const name of get_object_taxonomies(this.wp, this.post_type)) {
			const tax = this.tax(name);
			if (!tax.show_in_quick_edit) continue;
			const terms = this.post_terms(post, name);
			out += tax.hierarchical ? `<div class="post_category" id="${name}_${post.ID}">${terms.map(t => t.term_id).join(',')}</div>`
				: `<div class="tags_input" id="${name}_${post.ID}">${esc_html(terms.map(t => t.name).join(', '))}</div>`;
		}
		if (!this.type.hierarchical) out += `<div class="sticky">${this.sticky_posts.includes(post.ID) ? 'sticky' : ''}</div>`;
		if (this.type.supports.includes('post-formats')) out += '<div class="post_format"></div>';
		return out + '</div>';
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
		if (parent_name !== undefined) out += ` | ${this.type.labels.parent_item_colon} ${esc_html(parent_name)}`;
		out += '</strong>\n';
		if (this.mode === 'excerpt' && !this.type.hierarchical) {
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
		if (is_post_type_viewable(this.wp, post.post_type)) {
			if (['pending', 'draft', 'future'].includes(post.post_status)) {
				if (can_edit) actions.view = `<a href="${esc_url(get_preview_post_link(this.wp, post))}" rel="bookmark" aria-label="Preview &#8220;${title}&#8221;">Preview</a>`;
			} else if (post.post_status !== 'trash') {
				actions.view = `<a href="${get_permalink(this.wp, post)}" rel="bookmark" aria-label="View &#8220;${title}&#8221;">View</a>`;
			}
		}
		return actions;
	}

	// @ports wp-includes/post-template.php get_post_class 7.2 (admin: the public taxonomies' terms)
	private post_class(post: Post): string {
		const classes = [`post-${post.ID}`, `type-${post.post_type}`, `status-${post.post_status}`, ...(this.type.supports.includes('post-formats') ? ['format-standard'] : [])];
		if (post.post_password) classes.push('post-password-required');
		else if (this.thumbnails.has(post.ID)) classes.push('has-post-thumbnail');
		classes.push('hentry');
		for (const name of get_object_taxonomies(this.wp, this.post_type)) {
			if (!this.tax(name).public) continue;
			for (const t of this.post_terms(post, name)) classes.push(name === 'post_tag' ? `tag-${t.slug}` : `${name}-${t.slug}`);
		}
		return [...new Set(classes)].join(' ');
	}

	// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::column_default 7.2 (a taxonomy's column)
	private column_taxonomy(post: Post, taxonomy: string): string {
		const tax = this.tax(taxonomy);
		const terms = this.post_terms(post, taxonomy);
		if (!terms.length) return `<span aria-hidden="true">&#8212;</span><span class="screen-reader-text">${tax.labels.no_terms}</span>`;
		return terms.map(t => {
			const qv: Record<string, string> = post.post_type !== 'post' ? { post_type: post.post_type } : {};
			if (tax.query_var) qv[tax.query_var] = t.slug; else Object.assign(qv, { taxonomy, term: t.slug });
			return `<a href="${esc_url(add_query_arg(qv, 'edit.php'))}">${esc_html(t.name)}</a>`;
		}).join(', ');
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
			const taxonomy = name === 'categories' ? 'category' : name === 'tags' ? 'post_tag' : name.startsWith('taxonomy-') ? name.slice(9) : '';
			return `<td class='${classes}' ${data}>${taxonomy ? this.column_taxonomy(post, taxonomy) : this.custom.get(`${post.ID}|${name}`) ?? ''}</td>`;
		}).join('');
		const author = post.post_author === this.wp.user!.ID ? 'self' : 'other';
		let depth = 0;
		for (let p = post.post_parent; p && depth < 100; depth++) p = this.ancestors.get(p)?.post_parent ?? 0;
		return `<tr id="post-${post.ID}" class="iedit author-${author} level-${depth} ${this.post_class(post)}">
			${cells}		</tr>
		`;
	}

	// The Quick Edit and Bulk Edit forms (hidden, cloned by inline-edit-post.js), for the post type's features and taxonomies.
	// @ports wp-admin/includes/class-wp-posts-list-table.php WP_Posts_List_Table::inline_edit 7.2
	async inline_edit(): Promise<string> {
		const wp = this.wp, pt = this.post_type, type = this.type;
		const supports = (f: string) => type.supports.includes(f);
		const hierarchical: TaxonomyFull[] = [], flat: TaxonomyFull[] = [];
		for (const name of get_object_taxonomies(wp, pt)) {
			const tax = this.tax(name);
			if (!(await apply_filters(wp, 'quick_edit_show_taxonomy', tax.show_in_quick_edit, name, pt))) continue;
			(tax.hierarchical ? hierarchical : flat).push(tax);
		}
		const checklists = new Map<string, string>();
		for (const tax of hierarchical) checklists.set(tax.name, await wp_terms_checklist(wp, tax.name));
		const can_assign = new Map<string, boolean>();
		for (const tax of flat) can_assign.set(tax.name, await current_user_can(wp, tax.cap.assign_terms));
		const m = this.mode === 'excerpt' ? 'excerpt' : 'list';
		const can_publish = this.can.publish_posts;
		const colspan = this.get_column_count();
		const first = this.items[0];
		const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
		const mm = first ? mysql2date('m', first.post_date) : '01';
		const d = (f: string) => (first ? mysql2date(f, first.post_date) : '');
		// @ports wp-admin/includes/template.php touch_time 7.2 (Quick Edit: for a post, multi)
		const touch_time = `<div class="timestamp-wrap"><label><span class="screen-reader-text">Month</span><select class="form-required" name="mm">
${months.map((mo, i) => `\t\t\t<option value="${String(i + 1).padStart(2, '0')}" data-text="${mo}" ${String(i + 1).padStart(2, '0') === mm ? " selected='selected'" : ''}>${String(i + 1).padStart(2, '0')}-${mo}</option>\n`).join('')}</select></label> <label><span class="screen-reader-text">Day</span><input type="text" name="jj" value="${d('d')}" size="2" maxlength="2" autocomplete="off" class="form-required" inputmode="numeric" /></label>, <label><span class="screen-reader-text">Year</span><input type="text" name="aa" value="${d('Y')}" size="4" maxlength="4" autocomplete="off" class="form-required" inputmode="numeric" /></label> at <label><span class="screen-reader-text">Hour</span><input type="text" name="hh" value="${d('H')}" size="2" maxlength="2" autocomplete="off" class="form-required" inputmode="numeric" /></label>:<label><span class="screen-reader-text">Minute</span><input type="text" name="mn" value="${d('i')}" size="2" maxlength="2" autocomplete="off" class="form-required" inputmode="numeric" /></label></div><input type="hidden" id="ss" name="ss" value="${d('s')}" />`;
		const authors = supports('author') && this.can.edit_others_posts ? await authors_dropdown(wp, type.cap.edit_posts) : null;
		const templates = await page_templates(wp, pt);
		const template_options = templates.map(([slug, title]) => `\n\t<option value='${slug}' >${title}</option>`).join('');
		const formats = current_theme_supports(wp, 'post-formats') && supports('post-formats') ? ((get_theme_support(wp, 'post-formats') as unknown[])[0] as string[]) : null;
		const custom: string[][] = [[], []]; // [quick, bulk]: what quick_edit_custom_box / bulk_edit_custom_box print
		for (const column of Object.keys(this.columns)) {
			if (CORE_COLUMNS.includes(column)) continue;
			custom[0].push(await do_action(wp, 'quick_edit_custom_box', column, pt, ''));
			custom[1].push(await do_action(wp, 'bulk_edit_custom_box', column, pt));
		}
		const parents = type.hierarchical && supports('page-attributes') ? [
			(await wp_dropdown_pages(wp, { name: 'post_parent', show_option_none: 'Main Page (no parent)', option_none_value: 0 })),
			(await wp_dropdown_pages(wp, { name: 'post_parent', id: 'bulk_edit_post_parent', show_option_none: 'Main Page (no parent)', option_none_value: 0, show_option_no_change: '&mdash; No Change &mdash;' })),
		] : ['', ''];
		const sticky = pt === 'post' && can_publish && this.can.edit_others_posts;
		const nonce = wp_create_nonce(wp, 'inlineeditnonce');
		const hclass = hierarchical.length ? 'post' : 'page';

		let out = '\n\t\t<form method="get">\n\t\t<table style="display: none"><tbody id="inlineedit">\n\t\t';
		for (const bulk of [false, true]) {
			const classes = `inline-edit-row inline-edit-row-${hclass} ${bulk ? `bulk-edit-row bulk-edit-row-${hclass} bulk-edit-${pt}` : `quick-edit-row quick-edit-row-${hclass} inline-edit-${pt}`}`;
			const which = bulk ? 'bulk' : 'quick';
			out += `\t\t\t<tr id="${bulk ? 'bulk-edit' : 'inline-edit'}" class="${classes}" style="display: none">\n\t\t\t<td colspan="${colspan}" class="colspanchange">\n\t\t\t<div class="inline-edit-wrapper" role="region" aria-labelledby="${which}-edit-legend">\n\t\t\t<fieldset class="inline-edit-col-left">\n\t\t\t\t<legend class="inline-edit-legend" id="${which}-edit-legend">${bulk ? 'Bulk Edit' : 'Quick Edit'}</legend>\n\t\t\t\t<div class="inline-edit-col">\n\n\t\t\t\t`;
			if (supports('title')) {
				out += '\n\t\t\t\t\t';
				if (bulk) out += '\n\t\t\t\t\t\t<div id="bulk-title-div">\n\t\t\t\t\t\t\t<div id="bulk-titles"></div>\n\t\t\t\t\t\t</div>\n\n\t\t\t\t\t';
				else {
					out += '\n\t\t\t\t\t\t<label>\n\t\t\t\t\t\t\t<span class="title">Title</span>\n\t\t\t\t\t\t\t<span class="input-text-wrap"><input type="text" name="post_title" class="ptitle" value="" /></span>\n\t\t\t\t\t\t</label>\n\n\t\t\t\t\t\t';
					if (is_post_type_viewable(wp, pt)) out += '\n\t\t\t\t\t\t\t<label>\n\t\t\t\t\t\t\t\t<span class="title">Slug</span>\n\t\t\t\t\t\t\t\t<span class="input-text-wrap"><input type="text" name="post_name" value="" autocomplete="off" spellcheck="false" /></span>\n\t\t\t\t\t\t\t</label>\n\n\t\t\t\t\t\t';
					out += '\n\t\t\t\t\t';
				}
				out += '\n\t\t\t\t';
			}
			out += '\n\t\t\t\t';
			if (!bulk) out += `\t\t\t\t\t<fieldset class="inline-edit-date">\n\t\t\t\t\t\t<legend><span class="title">Date</span></legend>\n\t\t\t\t\t\t${touch_time}\t\t\t\t\t</fieldset>\n\t\t\t\t\t<br class="clear" />\n\t\t\t\t`;
			out += '\n\t\t\t\t';
			const authors_dropdown_html = authors ? `<label class="inline-edit-author"><span class="title">Author</span>${authors(bulk)}</label>` : '';
			if (supports('author') && !bulk) out += authors_dropdown_html;
			out += '\n\t\t\t\t';
			if (!bulk && can_publish) out += '\n\t\t\t\t\t<div class="inline-edit-group wp-clearfix">\n\t\t\t\t\t\t<label class="alignleft">\n\t\t\t\t\t\t\t<span class="title">Password</span>\n\t\t\t\t\t\t\t<span class="input-text-wrap"><input type="text" name="post_password" class="inline-edit-password-input ltr" value="" /></span>\n\t\t\t\t\t\t</label>\n\n\t\t\t\t\t\t<span class="alignleft inline-edit-or">\n\t\t\t\t\t\t\t&ndash;OR&ndash;\t\t\t\t\t\t</span>\n\t\t\t\t\t\t<label class="alignleft inline-edit-private">\n\t\t\t\t\t\t\t<input type="checkbox" name="keep_private" value="private" />\n\t\t\t\t\t\t\t<span class="checkbox-title">Private</span>\n\t\t\t\t\t\t</label>\n\t\t\t\t\t</div>\n\n\t\t\t\t';
			out += '\n\t\t\t\t</div>\n\t\t\t</fieldset>\n\n\t\t\t';
			if (hierarchical.length && !bulk) {
				out += '\n\t\t\t\t<fieldset class="inline-edit-col-center inline-edit-categories">\n\t\t\t\t\t<div class="inline-edit-col">\n\n\t\t\t\t\t';
				for (const tax of hierarchical) {
					out += `\n\t\t\t\t\t\t<span class="title inline-edit-categories-label">${esc_html(tax.labels.name)}</span>\n\t\t\t\t\t\t<input type="hidden" name="${tax.name === 'category' ? 'post_category[]' : `tax_input[${esc_attr(tax.name)}][]`}" value="0" />\n\t\t\t\t\t\t<ul class="cat-checklist ${esc_attr(tax.name)}-checklist">\n\t\t\t\t\t\t\t${checklists.get(tax.name)}\t\t\t\t\t\t</ul>\n\n\t\t\t\t\t`;
				}
				out += '\n\t\t\t\t\t</div>\n\t\t\t\t</fieldset>\n\n\t\t\t';
			}
			out += '\n\t\t\t<fieldset class="inline-edit-col-right">\n\t\t\t\t<div class="inline-edit-col">\n\n\t\t\t\t';
			if (supports('author') && bulk) out += authors_dropdown_html;
			out += '\n\t\t\t\t';
			if (supports('page-attributes')) {
				out += '\n\t\t\t\t\t';
				if (type.hierarchical) out += `\n\t\t\t\t\t\t<label>\n\t\t\t\t\t\t\t<span class="title">Parent</span>\n\t\t\t\t\t\t\t${parents[bulk ? 1 : 0]}\t\t\t\t\t\t</label>\n\n\t\t\t\t\t`;
				out += '\n\t\t\t\t\t';
				if (!bulk) out += '\n\t\t\t\t\t\t<label>\n\t\t\t\t\t\t\t<span class="title">Order</span>\n\t\t\t\t\t\t\t<span class="input-text-wrap"><input type="text" name="menu_order" class="inline-edit-menu-order-input" value="0" /></span>\n\t\t\t\t\t\t</label>\n\n\t\t\t\t\t';
				out += '\n\t\t\t\t';
			}
			out += '\n\t\t\t\t';
			if (templates.length || pt === 'page') { // (a classic theme's own page templates are not read yet: pages keep the select)
				out += '\n\t\t\t\t\t<label>\n\t\t\t\t\t\t<span class="title">Template</span>\n\t\t\t\t\t\t<select name="page_template">\n\t\t\t\t\t\t\t';
				if (bulk) out += '\t\t\t\t\t\t\t<option value="-1">&mdash; No Change &mdash;</option>\n\t\t\t\t\t\t\t';
				out += `\t\t\t\t\t\t\t\t\t\t\t\t\t\t<option value="default">Default template</option>\n\t\t\t\t\t\t\t${template_options}\t\t\t\t\t\t</select>\n\t\t\t\t\t</label>\n\n\t\t\t\t`;
			}
			out += '\n\t\t\t\t';
			if (flat.length && !bulk) {
				out += '\n\t\t\t\t\t';
				for (const tax of flat) {
					out += '\n\t\t\t\t\t\t';
					if (can_assign.get(tax.name)) {
						const n = esc_attr(tax.name);
						out += `\t\t\t\t\t\t\t\t\t\t\t\t\t\t<div class="inline-edit-tags-wrap">\n\t\t\t\t\t\t\t<label class="inline-edit-tags">\n\t\t\t\t\t\t\t\t<span class="title">${esc_html(tax.labels.name)}</span>\n\t\t\t\t\t\t\t\t<textarea data-wp-taxonomy="${n}" cols="22" rows="1" name="tax_input[${n}]" class="tax_input_${n}" aria-describedby="inline-edit-${n}-desc"></textarea>\n\t\t\t\t\t\t\t</label>\n\t\t\t\t\t\t\t<p class="howto" id="inline-edit-${n}-desc">${esc_html(tax.labels.separate_items_with_commas)}</p>\n\t\t\t\t\t\t\t</div>\n\t\t\t\t\t\t`;
					}
					out += '\n\t\t\t\t\t';
				}
				out += '\n\t\t\t\t';
			}
			out += '\n\t\t\t\t';
			if (supports('comments') || supports('trackbacks')) {
				out += '\n\t\t\t\t\t';
				out += '\n\t\t\t\t\t\t<div class="inline-edit-group wp-clearfix">\n\n\t\t\t\t\t\t';
				if (bulk) {
					if (supports('comments')) out += '\n\t\t\t\t\t\t\t<label class="alignleft">\n\t\t\t\t\t\t\t\t<span class="title">Comments</span>\n\t\t\t\t\t\t\t\t<select name="comment_status">\n\t\t\t\t\t\t\t\t\t<option value="">&mdash; No Change &mdash;</option>\n\t\t\t\t\t\t\t\t\t<option value="open">Allow</option>\n\t\t\t\t\t\t\t\t\t<option value="closed">Do not allow</option>\n\t\t\t\t\t\t\t\t</select>\n\t\t\t\t\t\t\t</label>\n\n\t\t\t\t\t\t';
					out += '\n\t\t\t\t\t\t';
					if (supports('trackbacks')) out += '\n\t\t\t\t\t\t\t<label class="alignright">\n\t\t\t\t\t\t\t\t<span class="title">Pings</span>\n\t\t\t\t\t\t\t\t<select name="ping_status">\n\t\t\t\t\t\t\t\t\t<option value="">&mdash; No Change &mdash;</option>\n\t\t\t\t\t\t\t\t\t<option value="open">Allow</option>\n\t\t\t\t\t\t\t\t\t<option value="closed">Do not allow</option>\n\t\t\t\t\t\t\t\t</select>\n\t\t\t\t\t\t\t</label>\n\n\t\t\t\t\t\t';
				} else {
					if (supports('comments')) out += '\n\t\t\t\t\t\t\t<label class="alignleft">\n\t\t\t\t\t\t\t\t<input type="checkbox" name="comment_status" value="open" />\n\t\t\t\t\t\t\t\t<span class="checkbox-title">Allow Comments</span>\n\t\t\t\t\t\t\t</label>\n\n\t\t\t\t\t\t';
					out += '\n\t\t\t\t\t\t';
					if (supports('trackbacks')) out += '\n\t\t\t\t\t\t\t<label class="alignleft">\n\t\t\t\t\t\t\t\t<input type="checkbox" name="ping_status" value="open" />\n\t\t\t\t\t\t\t\t<span class="checkbox-title">Allow Pings</span>\n\t\t\t\t\t\t\t</label>\n\n\t\t\t\t\t\t';
				}
				out += '\n\t\t\t\t\t\t</div>\n\n\t\t\t\t\t';
				out += '\n\t\t\t\t';
			}
			const statuses: [string, string][] = [...(bulk ? [['-1', '&mdash; No Change &mdash;'] as [string, string]] : []),
				...(can_publish ? [['publish', 'Published'], ['future', 'Scheduled'], ...(bulk ? [['private', 'Private']] : [])] as [string, string][] : []),
				['pending', 'Pending Review'], ['draft', 'Draft']];
			out += `\n\t\t\t\t\t<div class="inline-edit-group wp-clearfix">\n\n\t\t\t\t\t\t<label class="inline-edit-status alignleft">\n\t\t\t\t\t\t\t<span class="title">Status</span>\n\t\t\t\t\t\t\t<select name="_status">\n\t\t\t\t\t\t\t\t${statuses.map(([v, l]) => `\t\t\t\t\t\t\t\t\t<option value="${v}">${l}</option>\n\t\t\t\t\t\t\t\t\t`).join('')}\t\t\t\t\t\t\t</select>\n\t\t\t\t\t\t</label>\n\n\t\t\t\t\t\t`;
			if (sticky) {
				out += '\n\t\t\t\t\t\t\t';
				out += bulk ? '\n\t\t\t\t\t\t\t\t<label class="alignright">\n\t\t\t\t\t\t\t\t\t<span class="title">Sticky</span>\n\t\t\t\t\t\t\t\t\t<select name="sticky">\n\t\t\t\t\t\t\t\t\t\t<option value="-1">&mdash; No Change &mdash;</option>\n\t\t\t\t\t\t\t\t\t\t<option value="sticky">Sticky</option>\n\t\t\t\t\t\t\t\t\t\t<option value="unsticky">Not Sticky</option>\n\t\t\t\t\t\t\t\t\t</select>\n\t\t\t\t\t\t\t\t</label>\n\n\t\t\t\t\t\t\t'
					: '\n\t\t\t\t\t\t\t\t<label class="alignleft">\n\t\t\t\t\t\t\t\t\t<input type="checkbox" name="sticky" value="sticky" />\n\t\t\t\t\t\t\t\t\t<span class="checkbox-title">Make this post sticky</span>\n\t\t\t\t\t\t\t\t</label>\n\n\t\t\t\t\t\t\t';
				out += '\n\t\t\t\t\t\t';
			}
			out += '\n\t\t\t\t\t</div>\n\n\t\t\t\t';
			if (bulk && formats) {
				out += `\t\t\t\t\t\n\t\t\t\t\t<label class="alignleft">\n\t\t\t\t\t\t<span class="title">Format</span>\n\t\t\t\t\t\t<select name="post_format">\n\t\t\t\t\t\t\t<option value="-1">&mdash; No Change &mdash;</option>\n\t\t\t\t\t\t\t<option value="0">Standard</option>\n\t\t\t\t\t\t\t`;
				out += `\t\t\t\t\t\t\t\t${formats.map(f => `\t\t\t\t\t\t\t\t\t<option value="${esc_attr(f)}">${esc_html(POST_FORMAT_STRINGS[f] ?? f)}</option>\n\t\t\t\t\t\t\t\t`).join('')}\t\t\t\t\t\t\t`;
				out += '\t\t\t\t\t\t</select>\n\t\t\t\t\t</label>\n\n\t\t\t\t';
			}
			out += '\n\t\t\t\t</div>\n\t\t\t</fieldset>\n\n\t\t\t';
			out += custom[bulk ? 1 : 0].join('');
			out += '\n\t\t\t<div class="submit inline-edit-save">\n\t\t\t\t';
			out += bulk ? '\t\t\t\t\t<input type="submit" name="bulk_edit" id="bulk_edit" class="button button-primary" value="Update"  />\t\t\t\t'
				: `\t\t\t\t\t<input type="hidden" id="_inline_edit" name="_inline_edit" value="${nonce}" />\t\t\t\t\t<button type="button" class="button button-primary save">Update</button>\n\t\t\t\t`;
			out += '\n\t\t\t\t<button type="button" class="button cancel">Cancel</button>\n\n\t\t\t\t';
			if (!bulk) out += '\t\t\t\t\t<span class="spinner"></span>\n\t\t\t\t';
			out += `\n\t\t\t\t<input type="hidden" name="post_view" value="${esc_attr(m)}" />\n\t\t\t\t<input type="hidden" name="screen" value="${esc_attr(this.args.screen)}" />\n\t\t\t\t`;
			if (!bulk && !supports('author')) out += '\t\t\t\t\t<input type="hidden" name="post_author" value="" />\n\t\t\t\t';
			out += '\n\t\t\t\t<div class="notice notice-error notice-alt inline hidden"><p class="error"></p></div>\t\t\t</div>\n\t\t</div> <!-- end of .inline-edit-wrapper -->\n\n\t\t\t</td></tr>\n\n\t\t\t';
		}
		return out + '\t\t</tbody></table>\n\t\t</form>\n\t\t';
	}
}

// @ports wp-includes/post-formats.php get_post_format_strings 7.2
const POST_FORMAT_STRINGS: Record<string, string> = { standard: 'Standard', aside: 'Aside', chat: 'Chat', gallery: 'Gallery', link: 'Link', image: 'Image', quote: 'Quote', status: 'Status', video: 'Video', audio: 'Audio' };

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

