// ← wp-includes/taxonomy.php, category-template.php: terms, and which posts have them.
import type { WP } from '../wp-settings';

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
	const options = term_tree(await get_terms(wp, 'category')).map(({ term, depth }) =>
		`\t<option class="level-${depth}" value="${term.term_id}"${term.term_id === selected ? ' selected="selected"' : ''}>${'&nbsp;&nbsp;&nbsp;'.repeat(depth)}${term.name}</option>\n`).join('');
	return `<select  name='cat' id='cat' class='postform'>\n\t<option value='0'>${all}</option>\n${options}</select>\n`;
}

// @ports wp-admin/includes/template.php wp_terms_checklist 7.2 (the Quick Edit category list)
export async function wp_terms_checklist(wp: WP): Promise<string> {
	const terms = await get_terms(wp, 'category');
	// The ten most used categories get class "popular-category" (they also fill the Most Used tab).
	const popular = new Set(terms.filter(t => t.count > 0).sort((a, b) => b.count - a.count).slice(0, 10).map(t => t.term_id));
	const walk = (parent: number): string => terms.filter(t => t.parent === parent).map(t => {
		const kids = terms.some(c => c.parent === t.term_id) ? `<ul class='children'>\n${walk(t.term_id)}</ul>\n` : '';
		return `\n<li id='in-category-${t.term_id}-1'${popular.has(t.term_id) ? ' class="popular-category"' : ''}><label class="selectit"><input value="${t.term_id}" type="checkbox" name="post_category[]" id="in-category-${t.term_id}-2" /> ${t.name}</label>${kids}</li>`;
	}).join('\n') + (parent ? '\n' : '');
	return walk(0);
}

// @ports wp-includes/taxonomy.php get_term_link 7.2 (categories with their parents' slugs, tags)
export async function get_term_link(wp: WP, term: Term): Promise<string> {
	const base = term.taxonomy === 'category' ? 'category' : term.taxonomy === 'post_tag' ? 'tag' : term.taxonomy;
	if (!wp.options.get('permalink_structure')) return `${wp.siteurl}/?${term.taxonomy === 'category' ? `cat=${term.term_id}` : `tag=${term.slug}`}`;
	let path = term.slug;
	for (let parent = term.parent; parent;) {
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
