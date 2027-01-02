// ← wp-includes/category-template.php and class-walker-category.php: lists of terms (wp_list_categories), as the
// Categories block and widget and Divi's fallback menu print them.
import { esc_attr, esc_html } from '../html';
import { home_url, type WP } from '../wp-settings';
import { get_queried_object } from './class-wp-query';
import { Walker, type Out } from './class-wp-walker';
import { esc_url } from './formatting';
import { number_format_i18n } from './functions';
import { get_permalink } from './link-template';
import { get_post } from './post';
import { get_object_taxonomies, get_term, get_term_link, get_the_terms, term_description_display, type FullTerm, type Term } from './taxonomy';

export type ListCategoriesArgs = {
	child_of: number; current_category: number; depth: number; exclude: number[]; exclude_tree: number[]; hide_empty: boolean;
	hide_title_if_empty: boolean; hierarchical: boolean; order: string; orderby: string;
	separator: string; show_count: boolean; show_option_all: string; show_option_none: string; style: 'list' | 'none'; taxonomy: string;
	title_li: string; use_desc_for_title: boolean; pad_counts?: boolean; parent?: number; class?: string; number?: number; include?: number[];
};
const DEFAULTS: ListCategoriesArgs = {
	child_of: 0, current_category: 0, depth: 0, exclude: [], exclude_tree: [], hide_empty: true, hide_title_if_empty: false, hierarchical: true,
	order: 'ASC', orderby: 'name', separator: '<br />', show_count: false, show_option_all: '', show_option_none: 'No categories', style: 'list',
	taxonomy: 'category', title_li: 'Categories', use_desc_for_title: false,
};

// The post types a taxonomy's terms count (register_taxonomy's object_type), and whether it is hierarchical.
const OBJECT_TYPES: Record<string, string[]> = { category: ['post'], post_tag: ['post'], post_format: ['post'] };
const HIERARCHICAL = new Set(['category']);

// @ports wp-includes/taxonomy.php get_terms 7.2 (what get_categories asks for: order, emptiness with the hierarchy kept,
// a parent or a subtree, exclusions, padded counts)
export async function get_categories(wp: WP, a: Partial<ListCategoriesArgs>): Promise<FullTerm[]> {
	const taxonomy = a.taxonomy ?? 'category';
	// WP_Term_Query::parse_orderby / parse_order: an empty orderby is the term id; an empty order is DESC.
	const orderby = a.orderby ?? 'name';
	const col = orderby === '' || orderby === 'id' || orderby === 'term_id' ? 't.term_id'
		: ({ name: 't.name', slug: 't.slug', count: 'tt.count', term_group: 't.term_group', description: 'tt.description', parent: 'tt.parent' } as Record<string, string>)[orderby] ?? 't.name';
	const order = (a.order ?? 'ASC').toUpperCase();
	const dir = order === '' || !['ASC', 'DESC'].includes(order) ? (order === '' ? 'DESC' : 'ASC') : order;
	const all = (await wp.db.prepare(`SELECT t.term_id, t.name, t.slug, tt.term_taxonomy_id, tt.taxonomy, tt.parent, tt.count, tt.description, t.term_group
		FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = ? ORDER BY ${col} ${dir}`).bind(taxonomy).all<FullTerm>()).results;
	const children = new Map<number, number[]>();
	for (const t of all) { if (!children.has(t.parent)) children.set(t.parent, []); children.get(t.parent)!.push(t.term_id); }
	const descendants = (id: number): number[] => (children.get(id) ?? []).flatMap(c => [c, ...descendants(c)]);
	let terms = all;
	if (a.child_of) { const sub = new Set(descendants(a.child_of)); terms = terms.filter(t => sub.has(t.term_id)); }
	if (a.parent !== undefined) terms = terms.filter(t => t.parent === a.parent);
	if (a.include?.length) terms = terms.filter(t => a.include!.includes(t.term_id));
	if (a.exclude?.length) terms = terms.filter(t => !a.exclude!.includes(t.term_id));
	if (a.exclude_tree?.length) { const out = new Set(a.exclude_tree.flatMap(id => [id, ...descendants(id)])); terms = terms.filter(t => !out.has(t.term_id)); }
	// @ports wp-includes/taxonomy.php _pad_term_counts 7.2 (a term counts the published posts of its subtree, each once)
	if (a.pad_counts && HIERARCHICAL.has(taxonomy)) {
		const types = OBJECT_TYPES[taxonomy] ?? ['post'];
		const rows = (await wp.db.prepare(`SELECT tt.term_id, r.object_id FROM wp_term_relationships r JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id
			JOIN wp_posts p ON p.ID = r.object_id WHERE tt.taxonomy = ? AND p.post_status = 'publish' AND p.post_type IN (${types.map(() => '?').join(',')})`).bind(taxonomy, ...types).all<{ term_id: number; object_id: number }>()).results;
		const objects = new Map<number, Set<number>>();
		for (const r of rows) { if (!objects.has(r.term_id)) objects.set(r.term_id, new Set()); objects.get(r.term_id)!.add(r.object_id); }
		for (const t of terms) {
			const set = new Set<number>();
			for (const id of [t.term_id, ...descendants(t.term_id)]) for (const o of objects.get(id) ?? []) set.add(o);
			t.count = set.size;
		}
	}
	// hide_empty: an empty term stays when a term under it has posts (the hierarchy is kept).
	if (a.hide_empty ?? true) {
		const count = new Map(all.map(t => [t.term_id, t.count]));
		terms = terms.filter(t => t.count > 0 || (HIERARCHICAL.has(taxonomy) && (a.hierarchical ?? true) && descendants(t.term_id).some(d => (count.get(d) ?? 0) > 0)));
	}
	return a.number ? terms.slice(0, a.number) : terms;
}

// @ports wp-includes/category-template.php wp_list_categories 7.2 (the list as a string; no feeds, no show_option_all
// for taxonomies of other post types)
export async function wp_list_categories(wp: WP, given: Partial<ListCategoriesArgs> = {}): Promise<string | false> {
	const args: ListCategoriesArgs = { ...DEFAULTS, ...given };
	if (args.pad_counts === undefined && args.show_count && args.hierarchical) args.pad_counts = true;
	if (args.hierarchical) { args.exclude_tree = [...args.exclude_tree, ...args.exclude]; args.exclude = []; }
	args.class ??= args.taxonomy === 'category' ? 'categories' : args.taxonomy;
	if (!OBJECT_TYPES[args.taxonomy]) return false;
	const categories = await get_categories(wp, args);
	let out = '';
	const titled = args.title_li && args.style === 'list' && (categories.length || !args.hide_title_if_empty);
	if (titled) out = `<li class="${esc_attr(args.class)}">${args.title_li}<ul>`;
	if (!categories.length) {
		if (args.show_option_none) out += args.style === 'list' ? `<li class="cat-item-none">${args.show_option_none}</li>` : args.show_option_none;
	} else {
		if (args.show_option_all) {
			const page_for_posts = Number(wp.options.get('page_for_posts') ?? 0);
			const posts_post = wp.options.get('show_on_front') === 'page' && page_for_posts ? await get_post(wp, page_for_posts) : null;
			const posts_page = esc_url(posts_post ? get_permalink(wp, posts_post) : home_url(wp, '/'));
			out += args.style === 'list' ? `<li class='cat-item-all'><a href='${posts_page}'>${args.show_option_all}</a></li>` : `<a href='${posts_page}'>${args.show_option_all}</a>`;
		}
		const q = wp.globals.wp_query;
		if (!args.current_category && q && (q.is_category || q.is_tax || q.is_tag)) {
			const current = await get_queried_object(wp, q) as FullTerm | null;
			if (current && current.taxonomy === args.taxonomy) args.current_category = q.queried_object_id;
		}
		out += await new Walker_Category(wp).walk(categories, args.hierarchical ? args.depth : -1, args);
	}
	if (titled) out += '</ul></li>';
	return out;
}

// @ports wp-includes/class-walker-category.php Walker_Category 7.2 (no feed links)
export class Walker_Category extends Walker<FullTerm, [ListCategoriesArgs]> {
	override tree_type = 'category';
	override db_fields = { parent: 'parent', id: 'term_id' };
	constructor(private wp: WP) { super(); }

	override async start_lvl(out: Out, depth: number, args: ListCategoriesArgs) {
		if (args.style === 'list') out.s += `${'\t'.repeat(depth)}<ul class='children'>\n`;
	}
	override async end_lvl(out: Out, depth: number, args: ListCategoriesArgs) {
		if (args.style === 'list') out.s += `${'\t'.repeat(depth)}</ul>\n`;
	}
	override async start_el(out: Out, category: FullTerm, _depth: number, args: ListCategoriesArgs) {
		const cat_name = esc_attr(category.name); // list_cats
		if (cat_name === '') return;
		const atts: Record<string, string> = { href: await get_term_link(this.wp, category) };
		if (args.use_desc_for_title && category.description) atts.title = category.description.replace(/<[^>]*>/g, '');
		let attributes = '';
		for (const [attr, value] of Object.entries(atts)) if (value !== '') attributes += ` ${attr}="${attr === 'href' ? esc_url(value) : esc_attr(value)}"`;
		let link = `<a${attributes}>${cat_name}</a>`;
		if (args.show_count) link += ` (${category.count.toLocaleString('en-US')})`;
		if (args.style === 'list') {
			const classes = ['cat-item', `cat-item-${category.term_id}`];
			if (args.current_category) {
				const terms = await get_categories(this.wp, { taxonomy: category.taxonomy, include: [args.current_category], hide_empty: false });
				for (let current of terms) {
					if (category.term_id === current.term_id) { classes.push('current-cat'); link = link.replace('<a', '<a aria-current="page"'); }
					else if (category.term_id === current.parent) classes.push('current-cat-parent');
					while (current?.parent) {
						if (category.term_id === current.parent) { classes.push('current-cat-ancestor'); break; }
						current = (await get_categories(this.wp, { taxonomy: category.taxonomy, include: [current.parent], hide_empty: false }))[0];
					}
				}
			}
			out.s += `\t<li class="${esc_attr(classes.join(' '))}">${link}\n`;
		} else out.s += `\t${link}${args.separator}\n`;
	}
	override async end_el(out: Out, _category: FullTerm, _depth: number, args: ListCategoriesArgs) {
		if (args.style === 'list') out.s += '</li>\n';
	}
}

// @ports wp-includes/category-template.php get_the_category_list 7.2 (no parents; no the_category_list or the_category filters)
export async function get_the_category_list(wp: WP, post_id: number, separator: string): Promise<string> {
	const { get_object_taxonomies } = await import('./taxonomy');
	const post = await get_post(wp, post_id);
	// is_object_in_taxonomy( get_post_type( $post_id ), 'category' )
	if (!post || !get_object_taxonomies(wp, post.post_type).includes('category')) return '';
	const categories = (await get_the_terms(wp, [post_id], 'category')).get(post_id) ?? []; // get_the_category()
	if (!categories.length) return 'Uncategorized';
	const rel = wp.options.get('permalink_structure') ? 'rel="category tag"' : 'rel="category"';
	const links: string[] = [];
	for (const category of categories) links.push(`<a href="${esc_url(await get_term_link(wp, category))}" ${rel}>${category.name}</a>`);
	// No separator: a list.
	if (separator === '') return `<ul class="post-categories">${links.map(link => `\n\t<li>${link}</li>`).join('')}</ul>`;
	return links.join(separator);
}

// @ports wp-includes/category-template.php term_description 7.2 (the queried term's on a category, tag or taxonomy archive;
// get_term_field( 'description' ) with its display filters; no term: '')
export async function term_description(wp: WP, term = 0): Promise<string> {
	const q = wp.globals.wp_query;
	if (!term && q && (q.is_tax || q.is_tag || q.is_category)) {
		const queried = await get_queried_object(wp, q);
		if (queried) term = (queried as Term).term_id ?? 0;
	}
	const found = await get_term(wp, term);
	return found ? term_description_display(found.description ?? '') : '';
}

// PHP's string of a float (precision 14): 15.333333333333, 22.
const php_float = (n: number) => String(Number(n.toPrecision(14)));
// strnatcasecmp(): natural order, ignoring case.
const strnatcasecmp = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });

type TagCloudArgs = { smallest: number; largest: number; unit: string; number: number; format: string; separator: string; orderby: string; order: string; taxonomy: string; show_count: boolean | number };
// @ports wp-includes/category-template.php wp_tag_cloud 7.2 (returned; links to the terms' archives; no include, exclude, post_type
// or wp_tag_cloud filters)
export async function wp_tag_cloud(wp: WP, given: Partial<TagCloudArgs> = {}): Promise<string | null> {
	const args: TagCloudArgs = { smallest: 8, largest: 22, unit: 'pt', number: 45, format: 'flat', separator: '\n', orderby: 'name', order: 'ASC', taxonomy: 'post_tag', show_count: 0, ...given };
	// Always query top tags (get_terms: orderby count DESC, hide_empty).
	const tags = (await wp.db.prepare(`SELECT t.term_id, t.name, t.slug, tt.term_taxonomy_id, tt.taxonomy, tt.parent, tt.count FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id
		WHERE tt.taxonomy = ? AND tt.count > 0 ORDER BY tt.count DESC, t.term_id ASC${args.number ? ' LIMIT ?' : ''}`).bind(args.taxonomy, ...(args.number ? [args.number] : [])).all<Term>()).results;
	if (!tags.length) return null;
	const linked: (Term & { link: string; id: number })[] = [];
	for (const tag of tags) linked.push({ ...tag, link: await get_term_link(wp, tag), id: tag.term_id });
	// Here's where those top tags get sorted according to $args.
	return wp_generate_tag_cloud(linked, args);
}

// @ports wp-includes/category-template.php default_topic_count_scale 7.2
const default_topic_count_scale = (count: number) => Math.round(Math.log10(count + 1) * 100);

// @ports wp-includes/category-template.php wp_generate_tag_cloud 7.2 (the flat and list formats; the default count text; no RAND
// order, tag_cloud_sort, wp_generate_tag_cloud_data or wp_generate_tag_cloud filters)
export function wp_generate_tag_cloud(given_tags: (Term & { link: string; id: number })[], args: TagCloudArgs): string {
	if (!given_tags.length) return '';
	if (args.order === 'RAND') throw new Error('wp_generate_tag_cloud in a random order is not ported yet.');
	// SQL cannot save you; this is a second (potentially different) sort on a subset of data.
	let tags = [...given_tags].sort(args.orderby === 'name' ? (a, b) => strnatcasecmp(a.name, b.name) : (a, b) => a.count - b.count);
	if (args.order === 'DESC') tags.reverse();
	if (args.number > 0) tags = tags.slice(0, args.number);
	const counts = tags.map(tag => default_topic_count_scale(tag.count));
	const min_count = Math.min(...counts);
	let spread = Math.max(...counts) - min_count;
	if (spread <= 0) spread = 1;
	let font_spread = args.largest - args.smallest;
	if (font_spread < 0) font_spread = 1;
	const font_step = font_spread / spread;
	// Determine whether to output an 'aria-label' attribute with the tag name and count.
	const aria_label = !!args.show_count || font_spread > 0;
	const a = tags.map((tag, key) => {
		const formatted_count = `${number_format_i18n(tag.count)} ${tag.count === 1 ? 'item' : 'items'}`;
		const font_size = args.smallest + (counts[key] - min_count) * font_step;
		const label = aria_label ? ` aria-label="${esc_attr(tag.name)} (${esc_attr(formatted_count)})"` : '';
		const show_count = args.show_count ? `<span class="tag-link-count"> (${tag.count})</span>` : '';
		return `<a href="${esc_url(tag.link)}"${tag.link !== '#' ? '' : ' role="button"'} class="${esc_attr(`tag-cloud-link tag-link-${tag.id} tag-link-position-${key + 1}`)}" style="font-size: ${esc_attr(php_float(font_size).replace(',', '.') + args.unit)};"${label}>${esc_html(tag.name)}${show_count}</a>`;
	});
	if (args.format === 'list') return `<ul class='wp-tag-cloud' role='list'>\n\t<li>${a.join('</li>\n\t<li>')}</li>\n</ul>\n`;
	return a.join(args.separator);
}

type DropdownCategoriesArgs = { show_option_none: string; orderby: string; show_count: boolean; hierarchical: boolean; id: string; name: string; class: string; taxonomy: string; option_none_value: number; selected: number | string };
// @ports wp-includes/class-walker-category-dropdown.php Walker_CategoryDropdown 7.2 (the term id as the value; no list_cats filters)
class Walker_CategoryDropdown extends Walker<FullTerm, [DropdownCategoriesArgs]> {
	override tree_type = 'category';
	override db_fields = { parent: 'parent', id: 'term_id' };
	override async start_el(out: Out, category: FullTerm, depth: number, args: DropdownCategoriesArgs) {
		const pad = '&nbsp;'.repeat(depth * 3);
		out.s += `\t<option class="level-${depth}" value="${esc_attr(String(category.term_id))}"`;
		// Type-juggling causes false matches, so we force everything to a string.
		if (String(category.term_id) === String(args.selected)) out.s += ' selected="selected"';
		out.s += `>${pad}${category.name}`;
		if (args.show_count) out.s += `&nbsp;&nbsp;(${number_format_i18n(category.count)})`;
		out.s += '</option>\n';
	}
}

// @ports wp-includes/category-template.php wp_dropdown_categories 7.2 (returned; a taxonomy's terms with their emptiness and
// counts as the front end asks: hide_empty, pad_counts with show_count and hierarchical; no show_option_all, tab_index,
// required or wp_dropdown_cats filters)
export async function wp_dropdown_categories(wp: WP, given: Partial<DropdownCategoriesArgs>): Promise<string> {
	const q = wp.globals.wp_query;
	const args: DropdownCategoriesArgs = {
		show_option_none: '', orderby: 'id', show_count: false, hierarchical: false, id: '', name: 'cat', class: 'postform', taxonomy: 'category', option_none_value: -1,
		selected: q?.is_category ? String(q.query_vars.cat ?? '') : 0, ...given,
	};
	const categories = await get_categories(wp, { taxonomy: args.taxonomy, orderby: args.orderby, hide_empty: true, hierarchical: args.hierarchical, pad_counts: args.show_count && args.hierarchical });
	const name = esc_attr(args.name), cls = esc_attr(args.class), id = args.id ? esc_attr(args.id) : name;
	let output = `<select  name='${name}' id='${id}' class='${cls}'>\n`;
	if (!categories.length && args.show_option_none) output += `\t<option value='${esc_attr(String(args.option_none_value))}' selected='selected'>${args.show_option_none}</option>\n`;
	if (categories.length) {
		if (args.show_option_none) output += `\t<option value='${esc_attr(String(args.option_none_value))}'${String(args.option_none_value) === String(args.selected) ? " selected='selected'" : ''}>${args.show_option_none}</option>\n`;
		output += await new Walker_CategoryDropdown().walk(categories, args.hierarchical ? 0 : -1, args);
	}
	return `${output}</select>\n`;
}
