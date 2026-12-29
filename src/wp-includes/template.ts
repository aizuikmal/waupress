// ← wp-includes/template.php, template-loader.php
// The template hierarchy: for the main query, the list of template names to try, most specific first.
import type { WP } from '../wp-settings';
import { get_queried_object, type Post, type WP_Query } from './class-wp-query';
import { get_page_template_slug } from './post';
import type { Term } from './taxonomy';
import type { WP_User } from './user';
import { locate_block_template } from './block-template';
import { locate_template, wp_is_block_theme } from '../wp-content/themes';

const decoded = (slug: string) => { try { return decodeURIComponent(slug); } catch { return slug; } };
// "name-{slug}": the decoded slug, then the raw one when it differs.
const by_slug = (prefix: string, slug: string) => (decoded(slug) !== slug ? [`${prefix}-${decoded(slug)}`, `${prefix}-${slug}`] : [`${prefix}-${slug}`]);

// @ports wp-includes/template.php get_query_template 7.2 (a block theme: its block template; a classic one: the first
// PHP template it has, kept in wp.globals.classic_template)
async function get_query_template(wp: WP, type: string, templates: string[] = []): Promise<boolean> {
	const names = templates.length ? templates : [type];
	if (wp_is_block_theme(wp)) return locate_block_template(wp, type, names);
	// (a custom template's slug is a file name already: page-template-blank.php)
	const located = locate_template(wp, names.map(t => (t.endsWith('.php') ? t : `${t}.php`)));
	if (located) wp.globals.classic_template = located;
	return !!located;
}

// @ports wp-includes/template.php get_single_template 7.2
async function get_single_template(wp: WP, q: WP_Query) {
	const post = (await get_queried_object(wp, q)) as Post | null;
	const templates: string[] = [];
	if (post) {
		const custom = await get_page_template_slug(wp, post.ID);
		if (custom && !/(^|\/)\.\.(\/|$)/.test(custom)) templates.push(custom);
		templates.push(...by_slug(`single-${post.post_type}`, post.post_name), `single-${post.post_type}`);
	}
	templates.push('single');
	return get_query_template(wp, 'single', templates);
}

// @ports wp-includes/template.php get_page_template 7.2
async function get_page_template(wp: WP, q: WP_Query) {
	const post = (await get_queried_object(wp, q)) as Post | null;
	const templates: string[] = [];
	if (post) {
		const custom = await get_page_template_slug(wp, post.ID);
		if (custom && !/(^|\/)\.\.(\/|$)/.test(custom)) templates.push(custom);
		if (post.post_name) templates.push(...by_slug('page', post.post_name));
		templates.push(`page-${post.ID}`);
	}
	templates.push('page');
	return get_query_template(wp, 'page', templates);
}

// @ports wp-includes/template.php get_category_template 7.2
// @ports wp-includes/template.php get_tag_template 7.2
async function get_term_template(wp: WP, q: WP_Query, type: 'category' | 'tag') {
	const term = (await get_queried_object(wp, q)) as Term | null;
	const templates = term ? [...by_slug(type, term.slug), `${type}-${term.term_id}`] : [];
	return get_query_template(wp, type, [...templates, type]);
}

// @ports wp-includes/template.php get_author_template 7.2
async function get_author_template(wp: WP, q: WP_Query) {
	const author = (await get_queried_object(wp, q)) as WP_User | null;
	const templates = author ? [`author-${author.user_nicename}`, `author-${author.ID}`] : [];
	return get_query_template(wp, 'author', [...templates, 'author']);
}

// @ports wp-includes/template-loader.php 7.2 (the block template for the main query; false when none)
export async function template_loader(wp: WP, q: WP_Query): Promise<boolean> {
	const tags: [boolean, () => Promise<boolean>][] = [
		[q.is_embed, () => get_query_template(wp, 'embed')],
		[q.is_404, () => get_query_template(wp, '404')],
		[q.is_search, () => get_query_template(wp, 'search')],
		[q.is_front_page, () => get_query_template(wp, 'front-page')],
		[q.is_home, () => get_query_template(wp, 'home', ['home', 'index'])],
		[q.is_privacy_policy, () => get_query_template(wp, 'privacy-policy')],
		[q.is_single, () => get_single_template(wp, q)],
		[q.is_page, () => get_page_template(wp, q)],
		[q.is_singular, () => get_query_template(wp, 'singular')],
		[q.is_category, () => get_term_template(wp, q, 'category')],
		[q.is_tag, () => get_term_template(wp, q, 'tag')],
		[q.is_author, () => get_author_template(wp, q)],
		[q.is_date, () => get_query_template(wp, 'date')],
		[q.is_archive, () => get_query_template(wp, 'archive')],
	];
	for (const [is, get] of tags) if (is && (await get())) return true;
	if (!wp_is_block_theme(wp)) { wp.globals.classic_template = locate_template(wp, ['index.php']); return !!wp.globals.classic_template; }
	return get_query_template(wp, 'index');
}
