// ← wp-admin/includes/class-wp-terms-list-table.php: the Categories and Tags lists, and any registered taxonomy's.
import { esc_attr } from '../../html';
import type { WP } from '../../wp-settings';
import { esc_url } from '../../wp-includes/formatting';
import { add_query_arg } from '../../wp-includes/functions';
import { wp_create_nonce } from '../../wp-includes/pluggable';
import { get_user_meta } from '../../wp-includes/user';
import {
	current_user_can_term, get_edit_term_link, get_taxonomy, get_term_link, get_terms_query, is_taxonomy_viewable, term_description_display, term_name_display,
	wp_count_terms, type FullTerm, type TaxonomyFull,
} from '../../wp-includes/taxonomy';
import { get_post_type_object } from '../../wp-includes/post';
import { apply_filters } from '../../wp-includes/plugin';
import { WP_List_Table, type Sortable } from './class-wp-list-table';

// @ports wp-admin/includes/class-wp-terms-list-table.php WP_Terms_List_Table 7.2
export class WP_Terms_List_Table extends WP_List_Table<FullTerm> {
	private level = 0;
	private hierarchical: boolean;
	private callback_args = { search: '', orderby: '', number: 20, offset: 0 };
	private rights = new Map<number, { edit: boolean; delete: boolean }>();
	private links = new Map<number, string>();
	private actions = new Map<number, Record<string, string>>(); // each row's actions, through tag_row_actions and {$taxonomy}_row_actions
	private tax: TaxonomyFull;
	private parents = new Map<number, FullTerm>(); // ancestors of a page that starts inside a subtree
	private levels = new Map<number, number>(); // term_id → number of ancestors (the row's level-N class)
	private uri = ''; // what row links return to (wp_http_referer)

	constructor(wp: WP, private taxonomy: string, private post_type = 'post') {
		super(wp, { plural: 'tags', singular: 'tag', screen: `edit-${taxonomy}` });
		this.tax = get_taxonomy(wp, taxonomy)!;
		this.hierarchical = this.tax.hierarchical;
	}

	// @ports wp-admin/includes/class-wp-terms-list-table.php WP_Terms_List_Table::prepare_items 7.2
	async prepare_items(uri?: string) {
		const wp = this.wp, get = (k: string) => wp.url.searchParams.get(k) ?? '';
		this.uri = uri ?? wp.url.pathname + wp.url.search;
		const per_page = Number(await get_user_meta(wp.db, wp.user!.ID, `edit_${this.taxonomy}_per_page`)) || 20;
		const search = get('s').trim();
		const orderby = get('orderby').trim(), order = get('order').trim();
		const page = Math.max(1, Number(get('paged')) || 1);
		this.callback_args = { search, orderby, number: per_page, offset: (page - 1) * per_page };
		const all = this.hierarchical && !orderby;
		this.items = await get_terms_query(wp, {
			taxonomy: this.taxonomy, search, orderby: orderby || 'name', order: order || 'ASC',
			number: all ? 0 : per_page, offset: all ? 0 : (page - 1) * per_page,
		});
		this.set_pagination_args(await wp_count_terms(wp, this.taxonomy, search), per_page);
		await this.load(this.items);
	}

	// Rights, archive links and levels (number of ancestors) for the rows to print, and the ancestors a
	// paged or searched list doesn't hold.
	private async load(terms: FullTerm[]) {
		const wp = this.wp;
		const known = new Map(terms.map(t => [t.term_id, t]));
		const find = async (id: number) => {
			if (!known.has(id)) {
				const [t] = await get_terms_query(wp, { taxonomy: this.taxonomy, include: [id] });
				if (!t) return undefined;
				known.set(id, t);
				this.parents.set(id, t);
			}
			return known.get(id);
		};
		for (const t of terms) {
			let n = 0;
			for (let p = t.parent; p && n < 100; n++) p = (await find(p))?.parent ?? 0;
			this.levels.set(t.term_id, n);
		}
		for (const t of known.values()) {
			if (!this.levels.has(t.term_id)) { let n = 0; for (let p = t.parent; p && n < 100; n++) p = (await find(p))?.parent ?? 0; this.levels.set(t.term_id, n); }
			this.rights.set(t.term_id, { edit: await current_user_can_term(wp, 'edit_term', t), delete: await current_user_can_term(wp, 'delete_term', t) });
			this.links.set(t.term_id, await get_term_link(wp, t));
		}
		for (const t of known.values()) { // the rows and the parents a page that starts inside a subtree prints
			const actions = await apply_filters(wp, 'tag_row_actions', this.base_row_actions(t), t);
			this.actions.set(t.term_id, await apply_filters(wp, `${this.taxonomy}_row_actions`, actions, t));
		}
	}

	// One row, as the add-tag and inline-save-tax ajax responses print it.
	async row(term: FullTerm, level: number, uri: string): Promise<string> {
		this.uri = uri;
		await this.load([term]);
		return this.single_row(term, level);
	}

	protected no_items() { return this.tax.labels.not_found; }
	protected get_default_primary_column_name() { return 'name'; }
	protected get_table_classes() { return ['widefat', 'fixed', 'striped', 'table-view-list', 'tags']; }

	// @ports wp-admin/includes/class-wp-terms-list-table.php WP_Terms_List_Table::get_bulk_actions 7.2
	protected get_bulk_actions(): Record<string, string> { return { delete: 'Delete' }; }

	// @ports wp-admin/includes/class-wp-terms-list-table.php WP_Terms_List_Table::get_columns 7.2
	get_columns() {
		return { cb: '<input type="checkbox" />', name: 'Name', description: 'Description', slug: 'Slug', posts: 'Count' };
	}

	// @ports wp-admin/includes/class-wp-terms-list-table.php WP_Terms_List_Table::get_sortable_columns 7.2
	protected get_sortable_columns(): Record<string, Sortable> {
		const name_text = !this.wp.url.searchParams.has('orderby') && this.hierarchical ? 'Table ordered hierarchically.' : 'Table ordered by Name.';
		return {
			name: ['name', false, 'Name', name_text, 'asc'],
			description: ['description', false, 'Description', 'Table ordered by Description.'],
			slug: ['slug', false, 'Slug', 'Table ordered by Slug.'],
			posts: ['count', false, 'Count', 'Table ordered by Posts Count.'],
		};
	}

	// @ports wp-admin/includes/class-wp-terms-list-table.php WP_Terms_List_Table::display_rows_or_placeholder 7.2
	protected display_rows(): string {
		const { number, offset, search, orderby } = this.callback_args;
		if (this.hierarchical && !orderby) {
			const count = { n: 0 };
			return this._rows([...this.items], search ? new Set() : new Set(this.items.filter(t => t.parent).map(t => t.parent)), offset, number, count);
		}
		return this.items.map(t => this.single_row(t)).join('');
	}

	// @ports wp-admin/includes/class-wp-terms-list-table.php WP_Terms_List_Table::_rows 7.2
	// Like PHP's by-value array: a printed term leaves this level's copy, and each child level gets its own copy.
	private _rows(terms: FullTerm[], has_children: Set<number>, start: number, per_page: number, count: { n: number }, parent_term = 0, level = 0): string {
		const search = this.callback_args.search;
		const end = start + per_page;
		const rest = [...terms];
		let out = '';
		for (const term of terms) {
			if (count.n >= end) break;
			if (term.parent !== parent_term && !search) continue;
			// If the page starts in a subtree, print the parents.
			if (count.n === start && term.parent > 0 && !search) {
				const mine: FullTerm[] = [];
				const seen: number[] = [];
				for (let p = term.parent; p;) {
					const parent = this.items.find(t => t.term_id === p) ?? this.parents.get(p);
					if (!parent) break;
					mine.push(parent);
					p = parent.parent;
					if (seen.includes(p)) break;
					seen.push(p);
				}
				let num = mine.length;
				for (let parent = mine.pop(); parent; parent = mine.pop()) out += '\t' + this.single_row(parent, level - num--);
			}
			if (count.n >= start) out += '\t' + this.single_row(term, level);
			count.n++;
			rest.splice(rest.indexOf(term), 1);
			if (has_children.has(term.term_id) && !search) out += this._rows(rest, has_children, start, per_page, count, term.term_id, level + 1);
		}
		return out;
	}

	// @ports wp-admin/includes/class-wp-terms-list-table.php WP_Terms_List_Table::single_row 7.2
	protected single_row(tag: FullTerm, level = 0): string {
		this.level = level;
		const [columns, hidden, , primary] = this.get_column_info();
		const cells = Object.entries(columns).map(([name, label]) => {
			const classes = `${name} column-${name}${name === primary ? ' has-row-actions column-primary' : ''}${hidden.includes(name) ? ' hidden' : ''}`;
			const data = `data-colname="${esc_attr(label.replace(/<[^>]*>/g, ''))}"`;
			switch (name) {
				case 'cb': return `<td class="check-column">${this.column_cb(tag)}</td>`;
				case 'name': return `<th class='${classes}' ${data} scope="row" aria-label="${esc_attr(tag.name)}">${this.column_name(tag)}${this.handle_row_actions(tag)}</th>`;
				case 'description': return `<td class='${classes}' ${data}>${tag.description ? term_description_display(tag.description)
					: '<span aria-hidden="true">&#8212;</span><span class="screen-reader-text">No description</span>'}</td>`;
				case 'slug': return `<td class='${classes}' ${data}>${tag.slug}</td>`;
				case 'posts': return `<td class='${classes}' ${data}>${this.column_posts(tag)}</td>`;
			}
			return `<td class='${classes}' ${data}></td>`;
		}).join('');
		return `<tr id="tag-${tag.term_id}" class="level-${this.levels.get(tag.term_id) ?? 0}">${cells}</tr>`;
	}

	// @ports wp-admin/includes/class-wp-terms-list-table.php WP_Terms_List_Table::column_cb 7.2
	private column_cb(tag: FullTerm): string {
		if (!this.rights.get(tag.term_id)?.delete) return '&nbsp;';
		return `<input type="checkbox" name="delete_tags[]" value="${tag.term_id}" id="cb-select-${tag.term_id}" /><label for="cb-select-${tag.term_id}"><span class="screen-reader-text">Select ${tag.name}</span></label>`;
	}

	private edit_link(tag: FullTerm) {
		return esc_url(add_query_arg({ wp_http_referer: this.uri }, get_edit_term_link(this.wp, tag, this.post_type)));
	}

	// @ports wp-admin/includes/class-wp-terms-list-table.php WP_Terms_List_Table::column_name 7.2
	private column_name(tag: FullTerm): string {
		const name = term_name_display('&#8212; '.repeat(Math.max(0, this.level)) + ' ' + tag.name);
		const link = this.rights.get(tag.term_id)?.edit ? `<a class="row-title" href="${this.edit_link(tag)}">${name}</a>` : name;
		return `<strong>${link}</strong><br /><div class="hidden" id="inline_${tag.term_id}"><div class="name">${tag.name}</div><div class="slug">${tag.slug}</div><div class="parent">${tag.parent}</div></div>`;
	}

	// @ports wp-admin/includes/class-wp-terms-list-table.php WP_Terms_List_Table::handle_row_actions 7.2
	private handle_row_actions(tag: FullTerm): string {
		return this.row_actions(this.actions.get(tag.term_id) ?? {});
	}

	// The row actions handle_row_actions builds, before its filters.
	private base_row_actions(tag: FullTerm): Record<string, string> {
		const actions: Record<string, string> = {};
		const rights = this.rights.get(tag.term_id);
		const label = (s: string) => esc_attr(s.replace('%s', tag.name));
		if (rights?.edit) {
			actions.edit = `<a href="${this.edit_link(tag)}" aria-label="${label('Edit &#8220;%s&#8221;')}">Edit</a>`;
			actions['inline hide-if-no-js'] = `<button type="button" class="button-link editinline" aria-label="${label('Quick edit &#8220;%s&#8221; inline')}" aria-expanded="false">Quick&nbsp;Edit</button>`;
		}
		if (rights?.delete) {
			actions.delete = `<a href="edit-tags.php?action=delete&amp;taxonomy=${this.taxonomy}&amp;tag_ID=${tag.term_id}&amp;_wpnonce=${wp_create_nonce(this.wp, `delete-tag_${tag.term_id}`)}" class="delete-tag aria-button-if-js" aria-label="${label('Delete &#8220;%s&#8221;')}">Delete</a>`;
		}
		if (is_taxonomy_viewable(this.wp, this.taxonomy)) actions.view = `<a href="${this.links.get(tag.term_id)}" aria-label="${label('View &#8220;%s&#8221; archive')}">View</a>`;
		return actions;
	}

	// @ports wp-admin/includes/class-wp-terms-list-table.php WP_Terms_List_Table::column_posts 7.2
	private column_posts(tag: FullTerm): string {
		const count = tag.count.toLocaleString('en-US');
		if (!get_post_type_object(this.wp, this.post_type)?.show_ui) return count;
		const args: Record<string, string> = this.tax.query_var ? { [this.tax.query_var]: tag.slug } : { taxonomy: this.taxonomy, term: tag.slug };
		if (this.post_type !== 'post') args.post_type = this.post_type;
		return `<a href='${esc_url(add_query_arg(args, 'edit.php'))}'>${tag.count.toLocaleString('en-US')}</a>`;
	}

	// @ports wp-admin/includes/class-wp-terms-list-table.php WP_Terms_List_Table::inline_edit 7.2
	inline_edit(): string {
		return `
		<form method="get">
		<table style="display: none"><tbody id="inlineedit">

			<tr id="inline-edit" class="inline-edit-row" style="display: none">
			<td colspan="${this.get_column_count()}" class="colspanchange">
			<div class="inline-edit-wrapper">

			<fieldset>
				<legend class="inline-edit-legend">Quick Edit</legend>
				<div class="inline-edit-col">
				<label>
					<span class="title">Name</span>
					<span class="input-text-wrap"><input type="text" name="name" class="ptitle" value="" /></span>
				</label>

				<label>
					<span class="title">Slug</span>
					<span class="input-text-wrap"><input type="text" name="slug" class="ptitle" value="" /></span>
				</label>
				</div>
			</fieldset>


			<div class="inline-edit-save submit">
				<button type="button" class="save button button-primary">${this.tax.labels.update_item}</button>
				<button type="button" class="cancel button">Cancel</button>
				<span class="spinner"></span>

				<input type="hidden" id="_inline_edit" name="_inline_edit" value="${wp_create_nonce(this.wp, 'taxinlineeditnonce')}" />				<input type="hidden" name="taxonomy" value="${esc_attr(this.taxonomy)}" />
				<input type="hidden" name="post_type" value="${esc_attr(this.post_type)}" />

				<div class="notice notice-error notice-alt inline hidden"><p class="error"></p></div>			</div>
			</div>

			</td></tr>

		</tbody></table>
		</form>
		`;
	}
}

