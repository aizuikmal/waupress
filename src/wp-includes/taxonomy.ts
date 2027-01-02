// ← wp-includes/taxonomy.php, category-template.php: terms, and which posts have them.
import { esc_html } from '../html';
import type { WP } from '../wp-settings';
import { do_action } from './plugin';
import { current_user_can } from './capabilities';
import { sanitize_text_field, sanitize_title, wpautop, wptexturize } from './formatting';
import { _get_custom_object_labels, update_post_term_count } from './post';
import { maybe_unserialize, type PhpValue } from '../php';
import { term_base } from './class-wp-rewrite';

export type Term = { term_id: number; name: string; slug: string; term_taxonomy_id: number; taxonomy: string; parent: number; count: number };
const TERM_COLS = 't.term_id, t.name, t.slug, tt.term_taxonomy_id, tt.taxonomy, tt.parent, tt.count';

// @ports wp-includes/taxonomy.php get_terms 7.2 (taxonomy, name order, empty terms included)
export async function get_terms(wp: WP, taxonomy: string): Promise<Term[]> {
	const { results } = await wp.db.prepare(`SELECT ${TERM_COLS} FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = ? ORDER BY t.name`)
		.bind(taxonomy).all<Term>();
	return results;
}

// @ports wp-includes/category-template.php get_the_terms 7.2 (for many posts at once)
// post ID -> its terms in `taxonomy`, ordered by name like wp_get_object_terms.
export async function get_the_terms(wp: WP, ids: number[], taxonomy: string): Promise<Map<number, Term[]>> {
	const out = new Map<number, Term[]>();
	if (!ids.length) return out;
	const { results } = await wp.db.prepare(`SELECT tr.object_id, ${TERM_COLS} FROM wp_term_relationships tr
		JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = tr.term_taxonomy_id JOIN wp_terms t ON t.term_id = tt.term_id
		WHERE tt.taxonomy = ? AND tr.object_id IN (${ids.map(() => '?').join(',')}) ORDER BY t.name`)
		.bind(taxonomy, ...ids).all<Term & { object_id: number }>();
	for (const r of results) out.set(r.object_id, [...(out.get(r.object_id) ?? []), r]);
	return out;
}

// Terms as a tree: parents first, each followed by its children (name order at each level).
export function term_tree(terms: Term[], parent = 0, depth = 0): { term: Term; depth: number }[] {
	return terms.filter(t => t.parent === parent)
		.flatMap(t => [{ term: t, depth }, ...term_tree(terms, t.term_id, depth + 1)]);
}

// @ports wp-includes/category-template.php wp_dropdown_categories 7.2 (hierarchical, show_option_all)
export async function wp_dropdown_categories(wp: WP, selected: number, all: string): Promise<string> {
	return wp_dropdown_categories_args(wp, { taxonomy: 'category', name: 'cat', selected, show_option_all: all });
}

// @ports wp-admin/includes/template.php wp_terms_checklist 7.2 (the Quick Edit category list)
export async function wp_terms_checklist(wp: WP, taxonomy = 'category'): Promise<string> {
	const terms = await get_terms(wp, taxonomy);
	const name = taxonomy === 'category' ? 'post_category' : `tax_input[${taxonomy}]`;
	// The ten most used categories get class "popular-category" (they also fill the Most Used tab).
	const popular = new Set(terms.filter(t => t.count > 0).sort((a, b) => b.count - a.count).slice(0, 10).map(t => t.term_id));
	const walk = (parent: number): string => terms.filter(t => t.parent === parent).map(t => {
		const kids = terms.some(c => c.parent === t.term_id) ? `<ul class='children'>\n${walk(t.term_id)}</ul>\n` : '';
		return `\n<li id='in-${taxonomy}-${t.term_id}-1'${popular.has(t.term_id) ? ' class="popular-category"' : ''}><label class="selectit"><input value="${t.term_id}" type="checkbox" name="${name}[]" id="in-${taxonomy}-${t.term_id}-2" /> ${t.name}</label>${kids}</li>`;
	}).join('\n') + (parent ? '\n' : '');
	return walk(0);
}

// @ports wp-includes/taxonomy.php get_term_link 7.2 (categories with their parents' slugs, tags)
export async function get_term_link(wp: WP, term: Term): Promise<string> {
	// A taxonomy with no rewrite and no query var: ?taxonomy=…&term=… (home_url)
	if (['nav_menu', 'link_category', 'wp_theme', 'wp_template_part_area', 'wp_pattern_category'].includes(term.taxonomy)) {
		return `${(wp.options.get('home') ?? wp.siteurl).replace(/\/$/, '')}/?taxonomy=${term.taxonomy}&term=${term.slug}`;
	}
	const base = ['category', 'post_tag', 'post_format'].includes(term.taxonomy) ? term_base(wp, term.taxonomy) : term.taxonomy;
	const theme_tax = !['category', 'post_tag', 'post_format'].includes(term.taxonomy) ? get_taxonomy(wp, term.taxonomy) : null;
	if (!wp.options.get('permalink_structure')) {
		if (theme_tax) return `${wp.siteurl}/?${theme_tax.query_var || 'taxonomy'}=${theme_tax.query_var ? term.slug : `${term.taxonomy}&term=${term.slug}`}`;
		return `${wp.siteurl}/?${term.taxonomy === 'category' ? `cat=${term.term_id}` : `tag=${term.slug}`}`;
	}
	let path = term.slug;
	// A theme's taxonomy: its parents' slugs only with a hierarchical rewrite.
	if (!theme_tax || (theme_tax.rewrite && theme_tax.rewrite.hierarchical)) for (let parent = term.parent; parent;) {
		const p = await wp.db.prepare('SELECT t.slug, tt.parent FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE t.term_id = ? AND tt.taxonomy = ?').bind(parent, term.taxonomy).first<{ slug: string; parent: number }>();
		if (!p) break;
		path = `${p.slug}/${path}`;
		parent = p.parent;
	}
	return `${wp.siteurl}/${base}/${path}/`;
}

// @ports wp-includes/category-template.php get_the_term_list 7.2
export async function get_the_term_list(wp: WP, post_id: number, taxonomy: string, before = '', sep = '', after = ''): Promise<string> {
	const terms = (await get_the_terms(wp, [post_id], taxonomy)).get(post_id) ?? [];
	if (!terms.length) return '';
	const links: string[] = [];
	for (const t of terms) links.push(`<a href="${await get_term_link(wp, t)}" rel="tag">${t.name}</a>`);
	return before + links.join(sep) + after;
}

export type FullTerm = Term & { description: string; term_group: number };
const FULL_COLS = `${TERM_COLS}, tt.description, t.term_group`;

// The labels register_taxonomy gives category and post_tag (the admin screens use them).
export const TAXONOMY_LABELS: Record<string, Record<string, string>> = {
	category: {
		name: 'Categories', singular_name: 'Category', search_items: 'Search Categories', add_new_item: 'Add Category', edit_item: 'Edit Category',
		update_item: 'Update Category', parent_item: 'Parent Category', not_found: 'No categories found.', items_list: 'Categories list',
		back_to_items: '&larr; Go to Categories', name_field_description: 'The name is how it appears on your site.',
		slug_field_description: 'The &#8220;slug&#8221; is the URL-friendly version of the name. It is usually all lowercase and contains only letters, numbers, and hyphens.',
		desc_field_description: 'The description is not prominent by default; however, some themes may show it.',
		parent_field_description: 'Assign a parent term to create a hierarchy. The term Jazz, for example, would be the parent of Bebop and Big Band.',
	},
	post_tag: {
		name: 'Tags', singular_name: 'Tag', search_items: 'Search Tags', add_new_item: 'Add Tag', edit_item: 'Edit Tag',
		update_item: 'Update Tag', parent_item: '', not_found: 'No tags found.', items_list: 'Tags list',
		back_to_items: '&larr; Go to Tags', name_field_description: 'The name is how it appears on your site.',
		slug_field_description: 'The &#8220;slug&#8221; is the URL-friendly version of the name. It is usually all lowercase and contains only letters, numbers, and hyphens.',
		desc_field_description: 'The description is not prominent by default; however, some themes may show it.',
		parent_field_description: '',
	},
};

// A theme's taxonomy (register_taxonomy in its functions.php), counted only while that theme is active.
export type TaxonomyObject = {
	name: string; object_type: string[]; hierarchical: boolean; public?: boolean;
	labels: { name: string; singular_name: string; menu_name?: string; all_items?: string; search_items?: string; most_used?: string } & Record<string, string | undefined>;
	show_ui?: boolean; show_in_menu?: boolean; show_in_nav_menus?: boolean;
	show_admin_column?: boolean; show_in_quick_edit?: boolean; query_var?: boolean | string; publicly_queryable?: boolean;
	rewrite?: { slug?: string; with_front?: boolean; hierarchical?: boolean } | false;
	show_in_rest?: boolean; rest_base?: string; rest_namespace?: string; rest_controller_class?: string;
};
const taxonomies_by_theme = new Map<string, TaxonomyObject[]>();
// @ports wp-includes/taxonomy.php register_taxonomy 7.2 (`theme`: the theme that registers it; show_ui, show_in_nav_menus
// default to public, show_in_menu to show_ui, menu_name to name)
export function register_taxonomy(theme: string, tax: TaxonomyObject) {
	const pub = tax.public ?? true;
	const show_ui = tax.show_ui ?? pub;
	const labels = { menu_name: tax.labels.name, all_items: tax.labels.name, ...tax.labels };
	taxonomies_by_theme.set(theme, [...(taxonomies_by_theme.get(theme) ?? []).filter(t => t.name !== tax.name),
		{ show_in_nav_menus: pub, ...tax, public: pub, labels, show_ui, show_in_menu: tax.show_in_menu ?? show_ui }]);
}
// The active theme's taxonomies, in the order they were registered.
export const theme_taxonomies = (wp: WP) => taxonomies_by_theme.get(wp.options.get('template') ?? '') ?? [];
// @ports wp-includes/taxonomy.php register_taxonomy_for_object_type 7.2 (a theme's taxonomy: false when it has none of the name)
export function register_taxonomy_for_object_type(theme: string, taxonomy: string, object_type: string): boolean {
	const tax = (taxonomies_by_theme.get(theme) ?? []).find(t => t.name === taxonomy);
	if (!tax) return false;
	if (!tax.object_type.includes(object_type)) tax.object_type = [...tax.object_type, object_type];
	return true;
}

// @ports wp-includes/class-wp-taxonomy.php WP_Taxonomy::get_default_labels 7.2 ([non-hierarchical, hierarchical])
const TAXONOMY_DEFAULT_LABELS: Record<string, [string | null, string | null]> = {
	name: ['Tags', 'Categories'], singular_name: ['Tag', 'Category'], search_items: ['Search Tags', 'Search Categories'], popular_items: ['Popular Tags', null],
	all_items: ['All Tags', 'All Categories'], parent_item: [null, 'Parent Category'], parent_item_colon: [null, 'Parent Category:'],
	name_field_description: ['The name is how it appears on your site.', 'The name is how it appears on your site.'],
	slug_field_description: ['The &#8220;slug&#8221; is the URL-friendly version of the name. It is usually all lowercase and contains only letters, numbers, and hyphens.', 'The &#8220;slug&#8221; is the URL-friendly version of the name. It is usually all lowercase and contains only letters, numbers, and hyphens.'],
	parent_field_description: [null, 'Assign a parent term to create a hierarchy. The term Jazz, for example, would be the parent of Bebop and Big Band.'],
	desc_field_description: ['The description is not prominent by default; however, some themes may show it.', 'The description is not prominent by default; however, some themes may show it.'],
	edit_item: ['Edit Tag', 'Edit Category'], view_item: ['View Tag', 'View Category'], update_item: ['Update Tag', 'Update Category'], add_new_item: ['Add Tag', 'Add Category'],
	new_item_name: ['New Tag Name', 'New Category Name'], separate_items_with_commas: ['Separate tags with commas', null], add_or_remove_items: ['Add or remove tags', null],
	choose_from_most_used: ['Choose from the most used tags', null], not_found: ['No tags found.', 'No categories found.'], no_terms: ['No tags', 'No categories'],
	filter_by_item: [null, 'Filter by category'], items_list_navigation: ['Tags list navigation', 'Categories list navigation'], items_list: ['Tags list', 'Categories list'],
	most_used: ['Most Used', 'Most Used'], back_to_items: ['&larr; Go to Tags', '&larr; Go to Categories'],
};
TAXONOMY_DEFAULT_LABELS.menu_name = TAXONOMY_DEFAULT_LABELS.name;

export type TaxonomyFull = {
	name: string; object_type: string[]; hierarchical: boolean; public: boolean; publicly_queryable: boolean; show_ui: boolean; show_in_quick_edit: boolean;
	show_admin_column: boolean; query_var: string | false; labels: Record<string, string>; rewrite: { slug: string; with_front: boolean; hierarchical: boolean } | false;
	// show_in_rest's: rest_base and rest_namespace (WP_Taxonomy::set_props: wp/v2 when shown in REST), rest_controller_class
	show_in_rest: boolean; rest_base: string | false; rest_namespace: string | false; rest_controller_class: string | false;
	cap: { manage_terms: string; edit_terms: string; delete_terms: string; assign_terms: string };
};
const BUILTIN_TAXONOMIES: Record<string, Omit<TaxonomyObject, 'name'>> = {
	category: { object_type: ['post'], hierarchical: true, labels: { name: 'Categories', singular_name: 'Category' }, show_admin_column: true, query_var: 'category_name', show_in_rest: true, rest_base: 'categories', rest_controller_class: 'WP_REST_Terms_Controller' },
	post_tag: { object_type: ['post'], hierarchical: false, labels: { name: 'Tags', singular_name: 'Tag' }, show_admin_column: true, query_var: 'tag', show_in_rest: true, rest_base: 'tags', rest_controller_class: 'WP_REST_Terms_Controller' },
	post_format: { object_type: ['post'], hierarchical: false, labels: { name: 'Formats', singular_name: 'Format' }, show_ui: false, query_var: 'post_format' },
};

// @ports wp-includes/taxonomy.php get_taxonomy 7.2 (category, post_tag, post_format and the active theme's: labels with their
// defaults (get_taxonomy_labels), the default capabilities, the query var and the flags that default to show_ui / public)
// @ports wp-includes/taxonomy.php get_taxonomy_labels 7.2
export function get_taxonomy(wp: WP, name: string): TaxonomyFull | null {
	const t = BUILTIN_TAXONOMIES[name] ? { name, ...BUILTIN_TAXONOMIES[name] } as TaxonomyObject : theme_taxonomies(wp).find(x => x.name === name);
	if (!t) return null;
	const pub = t.public ?? true;
	const publicly_queryable = t.publicly_queryable ?? pub;
	const show_ui = t.show_ui ?? pub;
	const labels = _get_custom_object_labels(name === 'category' || name === 'post_tag' ? {} : t.labels, name, t.hierarchical, TAXONOMY_DEFAULT_LABELS);
	labels.template_name ??= `${labels.singular_name} Archives`;
	return {
		name, object_type: t.object_type, hierarchical: t.hierarchical, public: pub, publicly_queryable, show_ui, show_in_quick_edit: t.show_in_quick_edit ?? show_ui,
		show_admin_column: !!t.show_admin_column, labels,
		query_var: t.query_var === false || (!publicly_queryable && !t.query_var) ? false : typeof t.query_var === 'string' ? t.query_var : name,
		rewrite: t.rewrite === false ? false : { slug: t.rewrite?.slug ?? name, with_front: t.rewrite?.with_front ?? true, hierarchical: t.rewrite?.hierarchical ?? name === 'category' },
		show_in_rest: !!t.show_in_rest, rest_base: t.rest_base || false, rest_namespace: t.rest_namespace || (t.show_in_rest ? 'wp/v2' : false), rest_controller_class: t.rest_controller_class || false,
		cap: { manage_terms: 'manage_categories', edit_terms: 'manage_categories', delete_terms: 'manage_categories', assign_terms: 'edit_posts' },
	};
}

// @ports wp-includes/taxonomy.php get_object_taxonomies 7.2 (names, in registration order)
export const get_object_taxonomies = (wp: WP, post_type: string): string[] =>
	[...Object.keys(BUILTIN_TAXONOMIES), ...theme_taxonomies(wp).map(t => t.name)].filter(n => get_taxonomy(wp, n)!.object_type.includes(post_type));

// @ports wp-includes/taxonomy.php is_taxonomy_viewable 7.2
export const is_taxonomy_viewable = (wp: WP, name: string) => !!get_taxonomy(wp, name)?.publicly_queryable;

type TermQuery = {
	taxonomy: string; search?: string; orderby?: string; order?: string; number?: number; offset?: number;
	include?: number[]; exclude_tree?: number; name?: string; parent?: number; slug?: string;
};

// @ports wp-includes/class-wp-term-query.php WP_Term_Query::get_terms 7.2 (search, include, name, slug, parent, orderby, paging; empty terms included)
// MySQL's collation compares names without case; NOCASE does the same here.
export async function get_terms_query(wp: WP, q: TermQuery): Promise<FullTerm[]> {
	const where = ['tt.taxonomy = ?'], args: (string | number)[] = [q.taxonomy];
	if (q.include?.length) { where.push(`t.term_id IN (${q.include.map(() => '?').join(',')})`); args.push(...q.include); }
	if (q.name !== undefined) { where.push('t.name = ? COLLATE NOCASE'); args.push(q.name); }
	if (q.slug !== undefined) { where.push('t.slug = ?'); args.push(q.slug); }
	if (q.parent !== undefined) { where.push('tt.parent = ?'); args.push(q.parent); }
	if (q.search) { where.push('((t.name LIKE ?) OR (t.slug LIKE ?))'); const like = `%${q.search.replace(/[\\%_]/g, '\\$&')}%`; args.push(like, sanitize_title(q.search) ? `%${sanitize_title(q.search)}%` : like); }
	const column: Record<string, string> = { name: 't.name COLLATE NOCASE', slug: 't.slug', description: 'tt.description COLLATE NOCASE', count: 'tt.count', term_id: 't.term_id', id: 't.term_id', none: '' };
	const by = column[q.orderby ?? 'name'] ?? 't.name COLLATE NOCASE';
	const order = (q.order ?? 'ASC').toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
	let sql = `SELECT ${FULL_COLS} FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE ${where.join(' AND ')}${by ? ` ORDER BY ${by} ${order}` : ''}`;
	if (q.number) sql += ` LIMIT ${Number(q.number)} OFFSET ${Number(q.offset) || 0}`;
	let terms = (await wp.db.prepare(sql).bind(...args).all<FullTerm>()).results;
	if (q.exclude_tree) {
		const drop = new Set([q.exclude_tree]);
		const all = await get_terms_query(wp, { taxonomy: q.taxonomy });
		for (let grew = true; grew;) { grew = false; for (const t of all) if (drop.has(t.parent) && !drop.has(t.term_id)) { drop.add(t.term_id); grew = true; } }
		terms = terms.filter(t => !drop.has(t.term_id));
	}
	return terms;
}

// @ports wp-includes/taxonomy.php wp_count_terms 7.2
export async function wp_count_terms(wp: WP, taxonomy: string, search = ''): Promise<number> {
	const args: string[] = [taxonomy];
	let where = 'tt.taxonomy = ?';
	if (search) { where += ' AND ((t.name LIKE ?) OR (t.slug LIKE ?))'; const like = `%${search.replace(/[\\%_]/g, '\\$&')}%`; args.push(like, sanitize_title(search) ? `%${sanitize_title(search)}%` : like); }
	return (await wp.db.prepare(`SELECT COUNT(*) n FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE ${where}`).bind(...args).first<{ n: number }>())?.n ?? 0;
}

// @ports wp-includes/taxonomy.php get_term 7.2 (by ID; any taxonomy when none is given)
export async function get_term(wp: WP, id: number, taxonomy?: string): Promise<FullTerm | null> {
	if (!id) return null;
	return (await wp.db.prepare(`SELECT ${FULL_COLS} FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE t.term_id = ?${taxonomy ? ' AND tt.taxonomy = ?' : ''}`)
		.bind(...(taxonomy ? [id, taxonomy] : [id])).first<FullTerm>()) ?? null;
}

// @ports wp-includes/category.php get_cat_name 7.2
export async function get_cat_name(wp: WP, id: number): Promise<string> {
	return (await get_term(wp, id, 'category'))?.name ?? '';
}

// @ports wp-includes/link-template.php get_edit_term_link 7.2
export function get_edit_term_link(wp: WP, term: Term, post_type = 'post'): string {
	const args: Record<string, string | number> = { taxonomy: term.taxonomy, tag_ID: term.term_id };
	if (post_type) args.post_type = post_type;
	return `${wp.siteurl}/wp-admin/term.php?${Object.entries(args).map(([k, v]) => `${k}=${v}`).join('&')}`;
}

// @ports wp-includes/capabilities.php map_meta_cap 7.2 (edit_term, delete_term: manage_categories; the default category can't be deleted)
export async function current_user_can_term(wp: WP, cap: 'edit_term' | 'delete_term', term: Term): Promise<boolean> {
	if (cap === 'delete_term' && term.taxonomy === 'category' && term.term_id === Number(wp.options.get('default_category') ?? 1)) return false;
	return current_user_can(wp, 'manage_categories');
}

// The term_name filters in the admin: sanitize_text_field, wptexturize, esc_html.
export const term_name_display = (name: string) => esc_html(wptexturize(sanitize_text_field(name)));
// The term_description filters: wptexturize, convert_chars, wpautop.
export const term_description_display = (description: string) => wpautop(wptexturize(description));

type DropdownArgs = { taxonomy: string; name: string; orderby?: string; selected?: number; exclude_tree?: number; show_option_none?: string; show_option_all?: string; aria_describedby?: string; id?: string };

// @ports wp-includes/category-template.php wp_dropdown_categories 7.2 (hierarchical, empty terms, none/all options)
export async function wp_dropdown_categories_args(wp: WP, a: DropdownArgs): Promise<string> {
	const terms = await get_terms_query(wp, { taxonomy: a.taxonomy, orderby: a.orderby ?? 'name', exclude_tree: a.exclude_tree });
	const options = term_tree(terms).map(({ term, depth }) =>
		`\t<option class="level-${depth}" value="${term.term_id}"${term.term_id === a.selected ? ' selected="selected"' : ''}>${'&nbsp;&nbsp;&nbsp;'.repeat(depth)}${term.name}</option>\n`).join('');
	const id = a.id ?? a.name;
	const describedby = a.aria_describedby ? ` aria-describedby="${a.aria_describedby}"` : '';
	// No terms: only the "none" option, selected; else "all", then "none" (selected when it is the selected value).
	const first = !terms.length ? (a.show_option_none ? `\t<option value='-1' selected='selected'>${a.show_option_none}</option>\n` : '')
		: a.show_option_all !== undefined ? `\t<option value='0'>${a.show_option_all}</option>\n` : a.show_option_none !== undefined ? `\t<option value='-1'>${a.show_option_none}</option>\n` : '';
	return `<select  name='${a.name}' id='${id}' class='postform'${describedby}>\n${first}${options}</select>\n`;
}

type TermResult = { term_id: number; term_taxonomy_id: number } | { error: string; message: string; data?: number };
const term_error = (error: string, message: string, data?: number): TermResult => ({ error, message, data });

// @ports wp-includes/taxonomy.php wp_unique_term_slug 7.2
async function wp_unique_term_slug(wp: WP, slug: string, term: { taxonomy: string; parent: number; term_id?: number }): Promise<string> {
	const exists = async (s: string, not?: number) => !!(await wp.db.prepare(`SELECT 1 FROM wp_terms WHERE slug = ?${not ? ' AND term_id != ?' : ''}`).bind(...(not ? [s, not] : [s])).first());
	const in_taxonomy = !!(await wp.db.prepare('SELECT 1 FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE t.slug = ? AND tt.taxonomy = ?').bind(slug, term.taxonomy).first());
	if (!(await exists(slug)) || !in_taxonomy) return slug;
	// A child gets its parents' slugs appended first.
	let suffix = '';
	if (term.taxonomy === 'category' && term.parent) {
		for (let p = term.parent; p;) {
			const parent = await get_term(wp, p, term.taxonomy);
			if (!parent) break;
			suffix += `-${parent.slug}`;
			if (!(await exists(slug + suffix))) break;
			p = parent.parent;
		}
	}
	if (suffix) slug = (slug + suffix).slice(0, 200);
	if (await exists(slug, term.term_id)) {
		let num = 2, alt: string;
		do { alt = `${slug.slice(0, 200 - `-${num}`.length)}-${num}`; num++; } while (await exists(alt));
		slug = alt;
	}
	return slug;
}

// The pre_term_name filters: sanitize_text_field, kses, then special characters encoded (not twice).
const pre_term_name = (name: string) => sanitize_text_field(name).replace(/&(?!(?:[a-zA-Z][a-zA-Z0-9]*|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// @ports wp-includes/taxonomy.php wp_insert_term 7.2
export async function wp_insert_term(wp: WP, term: string, taxonomy: string, args: { slug?: string; parent?: number; description?: string } = {}): Promise<TermResult> {
	if (!TAXONOMY_LABELS[taxonomy] && !['wp_pattern_category', 'nav_menu'].includes(taxonomy) && !theme_taxonomies(wp).some(t => t.name === taxonomy)) return term_error('invalid_taxonomy', 'Invalid taxonomy.');
	if (term.trim() === '') return term_error('empty_term_name', 'A name is required for this term.');
	let parent = Math.max(0, Number(args.parent) || 0);
	if (parent > 0 && !(await get_term(wp, parent))) return term_error('missing_parent', 'Parent term does not exist.');
	if (taxonomy !== 'category') parent = Math.max(0, parent);
	const name = pre_term_name(term);
	const description = args.description ?? '';
	if (name === '') return term_error('invalid_term_name', 'Invalid term name.');
	const slug_provided = !!args.slug;
	let slug = sanitize_title(slug_provided ? args.slug! : name);
	const [name_match] = (await get_terms_query(wp, { taxonomy, name, parent })).filter(t => t.name.toLowerCase() === name.toLowerCase());
	if (name_match) {
		const slug_match = (await get_terms_query(wp, { taxonomy, slug }))[0];
		if (!slug_provided || name_match.slug === slug || slug_match) {
			if (taxonomy === 'category') {
				const siblings = await get_terms_query(wp, { taxonomy, parent });
				let existing: FullTerm | undefined;
				if ((!slug_provided || name_match.slug === slug) && siblings.some(s => s.name === name)) existing = name_match;
				else if (slug_match && siblings.some(s => s.slug === slug)) existing = slug_match;
				if (existing) return term_error('term_exists', 'A term with the name provided already exists with this parent.', existing.term_id);
			} else {
				return term_error('term_exists', 'A term with the name provided already exists in this taxonomy.', name_match.term_id);
			}
		}
	}
	slug = await wp_unique_term_slug(wp, slug, { taxonomy, parent });
	const t = await wp.db.prepare('INSERT INTO wp_terms (name, slug, term_group) VALUES (?, ?, 0)').bind(name, slug).run();
	const term_id = t.meta.last_row_id;
	const tt = await wp.db.prepare('INSERT INTO wp_term_taxonomy (term_id, taxonomy, description, parent, count) VALUES (?, ?, ?, ?, 0)').bind(term_id, taxonomy, description, parent).run();
	await do_action(wp, 'created_term', term_id, tt.meta.last_row_id, taxonomy, args);
	return { term_id, term_taxonomy_id: tt.meta.last_row_id };
}

// @ports wp-includes/taxonomy.php term_exists 7.2 (in one taxonomy: an id, else a slug (sanitize_title of the name), then a name)
export async function term_exists(wp: WP, term: number | string, taxonomy: string): Promise<{ term_id: number; term_taxonomy_id: number } | null> {
	const base = 'SELECT t.term_id, tt.term_taxonomy_id FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = ? AND';
	if (typeof term === 'number') return term ? await wp.db.prepare(`${base} t.term_id = ?`).bind(taxonomy, term).first() : null;
	const name = term.trim();
	if (name === '') return null;
	const slug = sanitize_title(name);
	return (slug ? await wp.db.prepare(`${base} t.slug = ? ORDER BY t.term_id LIMIT 1`).bind(taxonomy, slug).first<{ term_id: number; term_taxonomy_id: number }>() : null)
		?? await wp.db.prepare(`${base} t.name = ? ORDER BY t.term_id LIMIT 1`).bind(taxonomy, name).first();
}

// @ports wp-includes/taxonomy.php wp_set_object_terms 7.2 (ints are term ids, strings names or slugs, made when missing; without
// append the object's other terms in the taxonomy go; the counts follow)
export async function wp_set_object_terms(wp: WP, object_id: number, terms: number | string | (number | string)[], taxonomy: string, append = false): Promise<number[]> {
	const list = [terms].flat();
	const old = (await wp.db.prepare('SELECT r.term_taxonomy_id tt FROM wp_term_relationships r JOIN wp_term_taxonomy x ON x.term_taxonomy_id = r.term_taxonomy_id WHERE r.object_id = ? AND x.taxonomy = ?')
		.bind(object_id, taxonomy).all<{ tt: number }>()).results.map(r => r.tt);
	const tt_ids: number[] = [], added: number[] = [];
	for (const term of list) {
		if (typeof term === 'string' && term.trim() === '') continue;
		let info = await term_exists(wp, term, taxonomy);
		if (!info) {
			if (typeof term === 'number') continue;
			const made = await wp_insert_term(wp, term, taxonomy);
			if ('error' in made) throw new Error(`wp_set_object_terms: ${made.message}`);
			info = made;
		}
		tt_ids.push(info.term_taxonomy_id);
		if (old.includes(info.term_taxonomy_id) || added.includes(info.term_taxonomy_id)) continue;
		await wp.db.prepare('INSERT INTO wp_term_relationships (object_id, term_taxonomy_id, term_order) VALUES (?, ?, 0)').bind(object_id, info.term_taxonomy_id).run();
		added.push(info.term_taxonomy_id);
	}
	const removed = append ? [] : old.filter(tt => !tt_ids.includes(tt));
	for (const tt of removed) await wp.db.prepare('DELETE FROM wp_term_relationships WHERE object_id = ? AND term_taxonomy_id = ?').bind(object_id, tt).run();
	await update_post_term_count(wp, [...new Set([...removed, ...tt_ids])]);
	return tt_ids;
}

// @ports wp-includes/taxonomy.php wp_update_term 7.2
export async function wp_update_term(wp: WP, term_id: number, taxonomy: string, args: { name?: string; slug?: string; parent?: number; description?: string }): Promise<TermResult> {
	const term = await get_term(wp, term_id, taxonomy);
	if (!term) return term_error('invalid_term', 'Empty Term.');
	const name = args.name !== undefined ? pre_term_name(args.name) : term.name;
	const description = args.description ?? term.description;
	const parent = Math.max(0, args.parent !== undefined ? Number(args.parent) || 0 : term.parent);
	if (name.trim() === '') return term_error('empty_term_name', 'A name is required for this term.');
	if (parent > 0 && !(await get_term(wp, parent))) return term_error('missing_parent', 'Parent term does not exist.');
	const empty_slug = !(args.slug ?? term.slug);
	let slug = sanitize_title(empty_slug ? name : (args.slug ?? term.slug));
	const duplicate = (await get_terms_query(wp, { taxonomy, slug }))[0];
	if (duplicate && duplicate.term_id !== term_id) {
		if (empty_slug || parent !== term.parent) slug = await wp_unique_term_slug(wp, slug, { taxonomy, parent, term_id });
		else return term_error('duplicate_term_slug', `The slug &#8220;${slug}&#8221; is already in use by another term.`);
	}
	await wp.db.prepare('UPDATE wp_terms SET name = ?, slug = ? WHERE term_id = ?').bind(name, slug, term_id).run();
	await wp.db.prepare('UPDATE wp_term_taxonomy SET description = ?, parent = ? WHERE term_taxonomy_id = ?').bind(description, parent, term.term_taxonomy_id).run();
	await do_action(wp, 'edited_term', term_id, term.term_taxonomy_id, taxonomy, args);
	return { term_id, term_taxonomy_id: term.term_taxonomy_id };
}

// @ports wp-includes/taxonomy.php wp_delete_term 7.2
// Children move up to the deleted term's parent; a post left with no category gets the default one.
export async function wp_delete_term(wp: WP, term_id: number, taxonomy: string): Promise<boolean | 0> {
	const term = await get_term(wp, term_id, taxonomy);
	if (!term) return false;
	const default_category = taxonomy === 'category' ? Number(wp.options.get('default_category') ?? 1) : 0;
	if (default_category === term_id) return 0;
	if (get_taxonomy(wp, taxonomy)?.hierarchical) await wp.db.prepare('UPDATE wp_term_taxonomy SET parent = ? WHERE parent = ? AND taxonomy = ?').bind(term.parent, term_id, taxonomy).run();
	const objects = (await wp.db.prepare('SELECT object_id id FROM wp_term_relationships WHERE term_taxonomy_id = ?').bind(term.term_taxonomy_id).all<{ id: number }>()).results.map(r => r.id);
	const default_tt = default_category ? (await get_term(wp, default_category, 'category'))?.term_taxonomy_id : undefined;
	const touched = new Set<number>();
	for (const id of objects) {
		const left = await wp.db.prepare('SELECT COUNT(*) n FROM wp_term_relationships r JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id WHERE r.object_id = ? AND tt.taxonomy = ?').bind(id, taxonomy).first<{ n: number }>();
		await wp.db.prepare('DELETE FROM wp_term_relationships WHERE object_id = ? AND term_taxonomy_id = ?').bind(id, term.term_taxonomy_id).run();
		if (default_tt && left?.n === 1) {
			await wp.db.prepare('INSERT OR IGNORE INTO wp_term_relationships (object_id, term_taxonomy_id, term_order) VALUES (?, ?, 0)').bind(id, default_tt).run();
			touched.add(default_tt);
		}
	}
	await wp.db.prepare('DELETE FROM wp_termmeta WHERE term_id = ?').bind(term_id).run();
	await wp.db.prepare('DELETE FROM wp_term_taxonomy WHERE term_taxonomy_id = ?').bind(term.term_taxonomy_id).run();
	if (!(await wp.db.prepare('SELECT 1 FROM wp_term_taxonomy WHERE term_id = ?').bind(term_id).first())) await wp.db.prepare('DELETE FROM wp_terms WHERE term_id = ?').bind(term_id).run();
	if (touched.size) await update_post_term_count(wp, [...touched]);
	await do_action(wp, 'delete_term', term_id, term.term_taxonomy_id, taxonomy, term);
	return true;
}

// @ports wp-includes/taxonomy.php get_term_meta 7.2 (single value)
export async function get_term_meta(wp: WP, term_id: number, key: string): Promise<PhpValue> {
	const row = await wp.db.prepare('SELECT meta_value FROM wp_termmeta WHERE term_id = ? AND meta_key = ? ORDER BY meta_id LIMIT 1').bind(term_id, key).first<{ meta_value: string }>();
	return row ? maybe_unserialize(row.meta_value) : '';
}

// @ports wp-includes/taxonomy.php term_is_ancestor_of 7.2 (by term ids; the parents walked up from the child)
export async function term_is_ancestor_of(wp: WP, term1: number, term2: number, taxonomy: string): Promise<boolean> {
	if (!term1 || !term2) return false;
	let parent = (await get_term(wp, term2, taxonomy))?.parent ?? 0;
	const seen = new Set<number>();
	while (parent && !seen.has(parent)) {
		if (parent === term1) return true;
		seen.add(parent);
		parent = (await get_term(wp, parent, taxonomy))?.parent ?? 0;
	}
	return false;
}

// @ports wp-includes/category-template.php has_term 7.2 (one term, by id)
// @ports wp-includes/taxonomy.php is_object_in_term 7.2
export async function has_term(wp: WP, term_id: number, taxonomy: string, post_id: number): Promise<boolean> {
	if (!post_id) return false;
	const row = await wp.db.prepare(`SELECT 1 FROM wp_term_relationships tr JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = tr.term_taxonomy_id
		WHERE tr.object_id = ? AND tt.taxonomy = ? AND tt.term_id = ?`).bind(post_id, taxonomy, term_id).first();
	return !!row;
}
