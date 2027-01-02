// ← wp-includes/post-template.php, and the slice of the_content / the_excerpt filters the REST API
// needs. The full the_content chain (do_blocks, wptexturize, wpautop, shortcodes…) comes with the front end.
import { wp_is_block_theme } from '../wp-content/themes';
import type { Post, PostData } from './class-wp-query';
import type { Term } from './taxonomy';
import { esc_url, force_balance_tags, wpautop, wptexturize } from './formatting';
import { wp_kses_no_null } from './kses';
import { do_shortcode, shortcode_tag_names, shortcode_unautop } from './shortcodes';
import { add_filter, add_late_action, apply_filters } from './plugin';
import { is_admin, type WP } from '../wp-settings';
import { esc_attr, esc_html } from '../html';
import { do_blocks, render_block } from './blocks';
import { has_blocks, parse_blocks, type ParsedBlock } from './class-wp-block-parser';
import { wp_enqueue_style } from './class-wp-scripts';
import { get_permalink } from './link-template';
import { add_query_arg } from './functions';
import { COOKIEHASH, getCookie, phpass_check } from './pluggable';

// @ports wp-includes/post-template.php get_post_class 7.2
// Outside wp-admin (the front end, the REST API) the post type is a class too.
export function get_post_class(post: Post, terms: Term[] = [], is_admin = false, extra: { css_class?: string; sticky_on_home?: boolean; is_sticky?: boolean; password_required?: boolean; has_thumbnail?: boolean; format?: string | false } = {}): string[] {
	// (the classes given: preg_split( '#\s+#', $css_class ))
	const classes = [...(extra.css_class ? extra.css_class.split(/\s+/) : []), `post-${post.ID}`, ...(is_admin ? [] : [post.post_type]), `type-${post.post_type}`, `status-${post.post_status}`];
	// (post formats: a post's, get_post_format(), given as `format`; a caller that gives none gets format-standard)
	if (post.post_type === 'post') classes.push(extra.format ? `format-${extra.format.replace(/%[a-fA-F0-9][a-fA-F0-9]/g, '').replace(/[^A-Za-z0-9_-]/g, '')}` : 'format-standard');
	if (extra.password_required ?? !!post.post_password) classes.push('post-password-required');
	else if (post.post_password) classes.push('post-password-protected');
	if (extra.has_thumbnail && post.post_type !== 'attachment' && !(extra.password_required ?? !!post.post_password)) classes.push('has-post-thumbnail');
	if (extra.sticky_on_home) classes.push('sticky');
	else if (extra.is_sticky && is_admin) classes.push('status-sticky');
	classes.push('hentry');
	for (const t of terms) classes.push(`${t.taxonomy === 'post_tag' ? 'tag' : t.taxonomy}-${t.slug}`);
	return [...new Set(classes)];
}

export { wpautop };

// What the_content prints for block content, for now: block delimiters removed, and the class name
// block supports give a paragraph. Classic (non-block) content gets wpautop's paragraphs.
// @ports wp-includes/blocks.php do_blocks 7.2 (static blocks only)
export function static_block_content(content: string): string {
	if (!content) return '';
	if (!content.includes('<!-- wp:')) return wpautop(content);
	return content
		.replace(/<!-- \/?wp:[\s\S]*?-->/g, '')
		.replace(/<p(?=[\s>])(?![^>]*\bclass=)/g, '<p class="wp-block-paragraph"');
}

// @ports wp-includes/formatting.php wp_trim_excerpt 7.2 (55 words, " [&hellip;]")
// @ports wp-includes/formatting.php wp_trim_words 7.2
export function get_the_excerpt_rendered(post: Post): string {
	if (post.post_excerpt) return wpautop(post.post_excerpt);
	const text = static_block_content(post.post_content).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
	if (!text) return '';
	const words = text.split(' ');
	return wpautop(words.length > 55 ? words.slice(0, 55).join(' ') + ' [&hellip;]' : text);
}

// @ports wp-includes/blocks.php block_version 7.2
export const block_version = (content: string) => (content.includes('<!-- wp:') ? 1 : 0);

// apply_filters( 'the_title', … ): wptexturize, convert_chars, trim.
export const apply_the_title = (title: string) => wptexturize(title).replace(/&(?![a-zA-Z#][a-zA-Z0-9]*;)/g, '&#038;').trim();

// @ports wp-includes/post-template.php get_the_title 7.2 (and the the_title filters; `wp` given in code that also runs in wp-admin,
// where the Protected:/Private: prefixes are left off)
export function get_the_title(post: Post, wp?: WP): string {
	let title = post.post_title ?? '';
	if (wp && is_admin(wp)) { /* no prefix */ }
	else if (post.post_password) title = `Protected: ${title}`;
	else if (post.post_status === 'private') title = `Private: ${title}`;
	return apply_the_title(title);
}

// @ports wp-includes/post-template.php wp_get_attachment_link 7.2
// Retrieves an attachment page link using an image or icon, if possible: to the file, or to its attachment page ($permalink).
export async function wp_get_attachment_link(wp: WP, id: number, size: string | [number, number] = 'thumbnail', permalink = false, icon = false, text: string | false = false, attr: Record<string, string> = {}): Promise<string> {
	const { get_attached_file, get_post, wp_get_attachment_url } = await import('./post');
	const { wp_get_attachment_image } = await import('./media');
	const { get_attachment_link } = await import('./link-template');
	const _post = await get_post(wp, id);
	if (!_post || _post.post_type !== 'attachment' || !(await wp_get_attachment_url(wp, _post))) return 'Missing Attachment';
	let url = (await wp_get_attachment_url(wp, _post)) as string;
	if (permalink) url = await get_attachment_link(wp, _post);
	let link_text: string;
	if (text) link_text = text;
	else if (size && size !== 'none') link_text = await wp_get_attachment_image(wp, _post, size, icon, attr);
	else link_text = '';
	const trim = (v: string) => v.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
	if (trim(link_text) === '') link_text = _post.post_title;
	if (trim(link_text) === '') link_text = esc_html(String(await get_attached_file(wp, _post.ID) || '').replace(/^.*\//, '').replace(/\.[^.]*$/, '')); // pathinfo( …, PATHINFO_FILENAME )
	// Filters the list of attachment link attributes.
	const attributes = await apply_filters<Record<string, string>>(wp, 'wp_get_attachment_link_attributes', { href: url }, _post.ID);
	let link_attributes = '';
	for (const [name, value] of Object.entries(attributes)) link_attributes += ` ${esc_attr(name)}='${name === 'href' ? esc_url(value) : esc_attr(value)}'`;
	const link_html = `<a${link_attributes}>${link_text}</a>`;
	// Filters a retrieved attachment page link.
	return apply_filters(wp, 'wp_get_attachment_link', link_html, id, size, permalink, icon, text, attr);
}

// @ports wp-includes/post-template.php post_password_required 7.2
export function post_password_required(wp: WP, post: Post): boolean {
	if (!post.post_password) return false;
	const hash = getCookie(wp, `wp-postpass_${COOKIEHASH(wp)}`);
	if (!hash) return true;
	return !hash.startsWith('$P$B') || !phpass_check(post.post_password, hash);
}

// @ports wp-includes/post-template.php get_the_password_form 7.2 (no invalid-password notice yet)
export async function get_the_password_form(wp: WP, post: Post): Promise<string> {
	const id = `pwbox-${post.ID}`;
	// A block theme styles the button as a button block.
	const block = wp_is_block_theme(wp);
	if (block) wp_enqueue_style(wp, 'wp-block-button');
	const button = block ? '<span class="wp-block-button"><input type="submit" name="Submit" class="wp-block-button__link wp-element-button" value="Enter" /></span>' : '<input type="submit" name="Submit" value="Enter" />';
	const output = `<form action="${wp.siteurl}/wp-login.php?action=postpass" class="post-password-form" method="post"><input type="hidden" name="redirect_to" value="${esc_attr(get_permalink(wp, post))}" />
	<p>This content is password-protected. To view it, please enter the password below.</p>
	<p><label for="${id}">Password: <input name="post_password" id="${id}" type="password" spellcheck="false" required size="20" /></label> ${button}</p></form>
	`;

	return apply_filters(wp, 'the_password_form', output, post);
}

// @ports wp-includes/post-template.php the_title_attribute 7.2 (not echoed: the value)
export function the_title_attribute(wp: WP, post: Post, before = '', after = ''): string | null {
	let title = get_the_title(post, wp);
	if (title.length === 0) return null;
	title = before + title + after;
	return esc_attr(title.replace(/<[^>]*>/g, '')); // strip_tags()
}

// @ports wp-includes/post-template.php get_the_content 7.2
// `elements`: what setup_postdata() set up for the post (generate_postdata()). A caller that doesn't pass them yet gets the
// password form or the content whole, without the <!--more--> teaser or the <!--nextpage--> pages, as before.
export async function get_the_content(wp: WP, post: Post, more_link_text: string | null = null, strip_teaser = false, elements?: PostData): Promise<string> {
	if (!elements) return post_password_required(wp, post) ? await get_the_password_form(wp, post) : post.post_content;
	if (more_link_text === null) {
		more_link_text = `<span aria-label="${`Continue reading ${the_title_attribute(wp, post) ?? ''}`}">${'(more&hellip;)'}</span>`;
	}
	let output = '';
	let has_teaser = false;
	// If post password required and it doesn't match the cookie.
	if (post_password_required(wp, post)) return get_the_password_form(wp, post);
	// If the requested page doesn't exist.
	let page_no = elements.page;
	if (page_no > elements.pages.length) {
		// Give them the highest numbered page that DOES exist.
		page_no = elements.pages.length;
	}
	let content: string | string[] = elements.pages[page_no - 1];
	const matches = /<!--more(.*?)?-->/.exec(content);
	if (matches) {
		if (has_block('more', content)) {
			// Remove the core/more block delimiters. They will be left over after $content is split up.
			content = content.replace(/<!-- \/?wp:more(.*?) -->/g, '');
		}
		// explode( $matches[0], $content, 2 )
		const at = content.indexOf(matches[0]);
		content = at === -1 ? [content] : [content.slice(0, at), content.slice(at + matches[0].length)];
		if (matches[1] && matches[1] !== '0' && more_link_text !== '' && more_link_text !== '0') {
			more_link_text = wp_kses_no_null(matches[1].replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '')).replace(/<[^>]*>/g, ''); // strip_tags( wp_kses_no_null( trim() ) )
		}
		has_teaser = true;
	} else {
		content = [content];
	}
	if (post.post_content.includes('<!--noteaser-->') && (!elements.multipage || page_no === 1)) strip_teaser = true;
	let teaser = content[0];
	if (elements.more && strip_teaser && has_teaser) teaser = '';
	output += teaser;
	if (content.length > 1) {
		if (elements.more) {
			output += `<span id="more-${post.ID}"></span>${content[1]}`;
		} else {
			if (more_link_text !== '' && more_link_text !== '0') {
				// Filters the Read More link text.
				output += await apply_filters(wp, 'the_content_more_link', ` <a href="${get_permalink(wp, post)}#more-${post.ID}" class="more-link">${more_link_text}</a>`, more_link_text);
			}
			output = force_balance_tags(output);
		}
	}
	return output;
}

// @ports wp-includes/blocks.php has_block 7.2 (in a string of content)
export function has_block(block_name: string, content: string): boolean {
	if (!has_blocks(content)) return false;
	if (!block_name.includes('/')) block_name = `core/${block_name}`;
	// Test for existence of block by its fully qualified name.
	let found = content.includes(`<!-- wp:${block_name} `);
	if (!found) {
		// If the given block name would serialize to a different name, test for the existence by the serialized name.
		const serialized_block_name = block_name.startsWith('core/') ? block_name.slice(5) : block_name; // strip_core_block_namespace()
		if (serialized_block_name !== block_name) found = content.includes(`<!-- wp:${serialized_block_name} `);
	}
	return found;
}

// @ports wp-includes/formatting.php capital_P_dangit 7.2
export const capital_P_dangit = (s: string) => s.replace(/(?<=[\s>(&#8216;&#8220;'"])Wordpress\b|\bWordpress(?=[\s.,:;!?)<'"])/g, 'WordPress');

// default-filters.php: WordPress's the_content callbacks, by priority (a theme's run after them at the same priority):
// do_blocks 9, wptexturize 10, wpautop 10 (not for block content), shortcode_unautop 10, prepend_attachment 10,
// capital_P_dangit 11, do_shortcode 11, wp_filter_content_tags 12.
// do_blocks() takes wpautop off for block content until _restore_wpautop_hook (11) puts it back, as WordPress does
// (a the_content run nested in a shortcode at 11 goes without it too). Put back with add_filter( …, 10 ), it then runs at the
// end of priority 10, after shortcode_unautop and the theme's callbacks: on the rest of the request (`wpautop_restored`) the
// late entry below is the one that runs, so a later post's [gallery] keeps the <p> wpautop gives it, as in WordPress.
const wpautop_removed = new WeakSet<WP>();
const wpautop_restored = new WeakSet<WP>();
// @ports wp-includes/blocks.php do_blocks 7.2 (the wpautop switch)
add_filter('the_content', 'do_blocks', async (wp: WP, content: string) => {
	if (!wpautop_removed.has(wp) && has_blocks(content)) wpautop_removed.add(wp);
	return do_blocks(wp, content);
}, 9);
add_filter('the_content', 'wptexturize', async (wp: WP, content: string) =>
	wptexturize(content, shortcode_tag_names(wp), await apply_filters(wp, 'no_texturize_shortcodes', ['code'])), 10);
add_filter('the_content', 'wpautop', (wp: WP, content: string) => (wpautop_removed.has(wp) || wpautop_restored.has(wp) ? content : wpautop(content)), 10);
add_filter('the_content', 'shortcode_unautop', (wp: WP, content: string) => shortcode_unautop(wp, content), 10);
add_filter('the_content', 'prepend_attachment', async (wp: WP, content: string) =>
	(wp.globals.post?.post_type === 'attachment' ? prepend_attachment(wp, wp.globals.post, content) : content), 10);
add_filter('the_content', 'capital_P_dangit', (_wp: WP, content: string) => capital_P_dangit(content), 11);
add_filter('the_content', 'do_shortcode', (wp: WP, content: string) => do_shortcode(wp, content), 11);
// @ports wp-includes/blocks.php _restore_wpautop_hook 7.2
add_filter('the_content', '_restore_wpautop_hook', (wp: WP, content: string) => { wpautop_removed.delete(wp); wpautop_restored.add(wp); return content; }, 11);
// wpautop as _restore_wpautop_hook adds it back: last at priority 10.
add_late_action('the_content', 'wpautop (put back)', (wp: WP, content: string) => (wpautop_restored.has(wp) && !wpautop_removed.has(wp) ? wpautop(content) : content), 10);
add_filter('the_content', 'wp_filter_content_tags', async (wp: WP, content: string) => (await import('./media')).wp_filter_content_tags(wp, content, 'the_content'), 12);

// default-filters.php: WordPress's the_excerpt callbacks, by priority: wptexturize, convert_chars, wpautop, shortcode_unautop
// 10, wp_filter_content_tags 12 (no smilies or insecure home URLs, as for the_content).
add_filter('the_excerpt', 'wptexturize', async (wp: WP, excerpt: string) => wptexturize(excerpt, shortcode_tag_names(wp), await apply_filters(wp, 'no_texturize_shortcodes', ['code'])), 10);
// @ports wp-includes/formatting.php convert_chars 7.2
add_filter('the_excerpt', 'convert_chars', (_wp: WP, excerpt: string) => (excerpt.includes('&') ? excerpt.replace(/&([^#])(?![a-z1-4]{1,8};)/gi, '&#038;$1') : excerpt), 10);
add_filter('the_excerpt', 'wpautop', (_wp: WP, excerpt: string) => wpautop(excerpt), 10);
add_filter('the_excerpt', 'shortcode_unautop', (wp: WP, excerpt: string) => shortcode_unautop(wp, excerpt), 10);
add_filter('the_excerpt', 'wp_filter_content_tags', async (wp: WP, excerpt: string) => (await import('./media')).wp_filter_content_tags(wp, excerpt, 'the_excerpt'), 12);

// apply_filters( 'the_content', … )
export async function apply_the_content(wp: WP, content: string): Promise<string> {
	const g = wp.globals, was = g.doing_the_content;
	g.doing_the_content = true;
	try {
		return await apply_filters(wp, 'the_content', content);
	} finally {
		g.doing_the_content = was;
	}
}

// @ports wp-includes/formatting.php wp_trim_words 7.2 (words, not characters)
export function wp_trim_words(text: string, num_words = 55, more = '&hellip;'): string {
	const words = text.replace(/<(script|style)[^>]*?>[\s\S]*?<\/\1>/gi, '').replace(/<[^>]*>/g, '').trim().split(/[\n\r\t ]+/).filter(Boolean);
	return words.length > num_words ? words.slice(0, num_words).join(' ') + more : words.join(' ');
}

const EXCERPT_INNER = [null, 'core/freeform', 'core/heading', 'core/html', 'core/list', 'core/list-item', 'core/media-text', 'core/paragraph', 'core/preformatted', 'core/pullquote', 'core/quote', 'core/table', 'core/verse'];
const EXCERPT_WRAPPERS = ['core/columns', 'core/column', 'core/group', 'core/list'];
// @ports wp-includes/blocks.php excerpt_remove_blocks 7.2
// @ports wp-includes/blocks.php _excerpt_render_inner_blocks 7.2
async function excerpt_remove_blocks(wp: WP, content: string): Promise<string> {
	if (!has_blocks(content)) return content;
	const allowed = [...EXCERPT_INNER, ...EXCERPT_WRAPPERS];
	const inner = async (block: ParsedBlock): Promise<string> => {
		let out = '';
		for (const b of block.innerBlocks) {
			if (b.attrs?.metadata?.blockVisibility === false || !allowed.includes(b.blockName)) continue;
			out += b.innerBlocks.length ? await inner(b) : await render_block(wp, b);
		}
		return out;
	};
	let out = '';
	for (const block of parse_blocks(content)) {
		if (block.attrs?.metadata?.blockVisibility === false || !allowed.includes(block.blockName)) continue;
		if (block.innerBlocks.length) {
			if (EXCERPT_WRAPPERS.includes(block.blockName!)) { out += await inner(block); continue; }
			if (block.innerBlocks.some(b => !EXCERPT_INNER.includes(b.blockName) || b.innerBlocks.length)) continue;
		}
		out += await render_block(wp, block);
	}
	return out;
}

// @ports wp-includes/post-template.php get_the_excerpt 7.2 (with wp_trim_excerpt)
// @ports wp-includes/formatting.php wp_trim_excerpt 7.2
export async function get_the_excerpt(wp: WP, post: Post, excerpt_length = 55, excerpt_more = ' [&hellip;]'): Promise<string> {
	if (post_password_required(wp, post)) return 'There is no excerpt because this is a protected post.';
	if (post.post_excerpt.trim() !== '') return post.post_excerpt;
	let text = await excerpt_remove_blocks(wp, await get_the_content(wp, post));
	text = capital_P_dangit(wpautop(wptexturize(text)));
	return wp_trim_words(text.replaceAll(']]>', ']]&gt;'), excerpt_length, excerpt_more);
}

// @ports wp-includes/post-template.php prepend_attachment 7.2
// @ports wp-includes/post-template.php wp_get_attachment_link 7.2 ('medium', linked to the file)
export async function prepend_attachment(wp: WP, post: Post, content: string): Promise<string> {
	const { wp_get_attachment_image } = await import('./media');
	const { wp_get_attachment_url } = await import('./post');
	const url = await wp_get_attachment_url(wp, post) || '';
	const g = wp.globals, was = g.doing_the_content;
	g.doing_the_content = true; // inside the_content: its filter (wp_filter_content_tags) adds the loading attributes
	let text: string;
	try { text = await wp_get_attachment_image(wp, post, 'medium'); } finally { g.doing_the_content = was; }
	if (!text) text = esc_html(post.post_title) || '(no title)';
	return `<p class="attachment"><a href='${url}'>${text}</a></p>\n${content}`;
}

// @ports wp-includes/post-template.php wp_dropdown_pages 7.2 (published pages, menu_order then title, hierarchical)
// @ports wp-includes/post-template.php walk_page_dropdown_tree 7.2
export async function wp_dropdown_pages(wp: WP, a: { name: string; id?: string; selected?: number; show_option_none?: string; option_none_value?: string | number; show_option_no_change?: string; exclude_tree?: number; sort_column?: 'menu_order, post_title' | 'post_title'; post_status?: string[] }): Promise<string> {
	const statuses = a.post_status ?? ['publish'];
	const order = (a.sort_column ?? 'menu_order, post_title') === 'post_title' ? 'post_title COLLATE NOCASE ASC' : 'menu_order ASC, post_title COLLATE NOCASE ASC';
	const { results } = await wp.db.prepare(`SELECT ID, post_title, post_parent FROM wp_posts WHERE post_type = 'page' AND post_status IN (${statuses.map(() => '?').join(',')}) ORDER BY ${order}`)
		.bind(...statuses).all<{ ID: number; post_title: string; post_parent: number }>();
	let pages = results;
	if (a.exclude_tree) {
		const drop = new Set([a.exclude_tree]);
		for (let grew = true; grew;) { grew = false; for (const p of pages) if (drop.has(p.post_parent) && !drop.has(p.ID)) { drop.add(p.ID); grew = true; } }
		pages = pages.filter(p => !drop.has(p.ID));
	}
	if (!pages.length) return '';
	const ids = new Set(pages.map(p => p.ID));
	// Walker::walk: top level first; pages whose parent isn't in the list count as top level.
	const walk = (parent: number, depth: number): string => pages.filter(p => (depth === 0 ? !ids.has(p.post_parent) || p.post_parent === 0 : p.post_parent === parent))
		.map(p => `\t<option class="level-${depth}" value="${p.ID}"${p.ID === a.selected ? ' selected="selected"' : ''}>${'&nbsp;'.repeat(depth * 3)}${esc_html(p.post_title)}</option>\n${walk(p.ID, depth + 1)}`).join('');
	let out = `<select name='${esc_attr(a.name)}' id='${esc_attr(a.id ?? a.name)}'>\n`;
	if (a.show_option_no_change) out += `\t<option value="-1">${a.show_option_no_change}</option>\n`;
	if (a.show_option_none) out += `\t<option value="${esc_attr(String(a.option_none_value ?? ''))}">${a.show_option_none}</option>\n`;
	return `${out}${walk(0, 0)}</select>\n`;
}

export type ListPagesArgs = {
	depth: number; show_date: string; date_format: string; child_of: number; exclude: number[]; title_li: string; authors: string;
	sort_column: string; sort_order: 'ASC' | 'DESC'; link_before: string; link_after: string; item_spacing: 'preserve' | 'discard';
};

// @ports wp-includes/post.php get_pages 7.2 (published pages, sorted; a subtree with child_of; exclusions)
export async function get_pages(wp: WP, a: Partial<ListPagesArgs>): Promise<Post[]> {
	const COLUMNS: Record<string, string> = { post_title: 'post_title', menu_order: 'menu_order', post_date: 'post_date', post_modified: 'post_modified', ID: 'ID', post_author: 'post_author', post_name: 'post_name' };
	const dir = (a.sort_order ?? 'ASC').toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
	const order = (a.sort_column || 'post_title').split(',').map(c => c.trim().replace(/^post_/, '')).map(c => COLUMNS[c] ?? COLUMNS[`post_${c}`]).filter(Boolean)
		.map(c => `${c === 'post_title' ? 'post_title COLLATE NOCASE' : c} ${dir}`).join(', ') || `post_title COLLATE NOCASE ${dir}`;
	let pages = (await wp.db.prepare(`SELECT * FROM wp_posts WHERE post_type = 'page' AND post_status = 'publish' ORDER BY ${order}`).all<Post>()).results;
	if (a.child_of) {
		const under = (id: number): number[] => pages.filter(p => p.post_parent === id).flatMap(p => [p.ID, ...under(p.ID)]);
		const keep = new Set(under(a.child_of));
		pages = pages.filter(p => keep.has(p.ID));
	}
	if (a.exclude?.length) pages = pages.filter(p => !a.exclude!.includes(p.ID));
	return pages;
}

// @ports wp-includes/post-template.php wp_list_pages 7.2 (the list as a string)
export async function wp_list_pages(wp: WP, given: Partial<ListPagesArgs> = {}): Promise<string> {
	const args: ListPagesArgs = {
		depth: 0, show_date: '', date_format: wp.options.get('date_format') ?? 'F j, Y', child_of: 0, exclude: [], title_li: 'Pages', authors: '',
		sort_column: 'menu_order, post_title', sort_order: 'ASC', link_before: '', link_after: '', item_spacing: 'preserve', ...given,
	};
	if (!['preserve', 'discard'].includes(args.item_spacing)) args.item_spacing = 'preserve';
	const pages = await get_pages(wp, args);
	if (!pages.length) return '';
	let out = args.title_li ? `<li class="pagenav">${args.title_li}<ul>` : '';
	const q = wp.globals.wp_query;
	let current_page = 0;
	if (q && (q.is_page || q.is_attachment || q.is_posts_page)) current_page = q.queried_object_id;
	else if (q?.is_singular && (q.queried_object as Post | null)?.post_type === 'page') current_page = (q.queried_object as Post).ID;
	out += await walk_page_tree(wp, pages, args.depth, current_page, args);
	if (args.title_li) out += '</ul></li>';
	return out;
}

// @ports wp-includes/post-template.php walk_page_tree 7.2 (Walker_Page)
export async function walk_page_tree(wp: WP, pages: Post[], depth: number, current_page: number, a: ListPagesArgs): Promise<string> {
	const { Walker_Page } = await import('./class-walker-page');
	const pages_with_children: Record<number, true> = {};
	for (const page of pages) if (page.post_parent) pages_with_children[page.post_parent] = true;
	return new Walker_Page(wp).walk(pages, depth, { __array: true, item_spacing: a.item_spacing, link_before: a.link_before, link_after: a.link_after, show_date: a.show_date, date_format: a.date_format, pages_with_children }, current_page);
}

// The content globals setup_postdata() made for the global post in the loop ($page, $more, $pages, $multipage): the main
// query's (WP_Query::generate_postdata), for the_content and wp_link_pages.
const postdata = async (wp: WP, post: Post): Promise<PostData | undefined> => {
	const q = wp.globals.wp_query;
	if (!q) return undefined;
	const { generate_postdata } = await import('./class-wp-query');
	return generate_postdata(wp, q, post);
};

// @ports wp-includes/post-template.php the_content 7.2 (what it prints; the post's pages and its more tag as setup_postdata()
// set them up: `elements` when the caller has them, else the main query's)
export const the_content = async (wp: WP, post: Post, elements?: PostData) => (await apply_the_content(wp, await get_the_content(wp, post, null, false, elements ?? await postdata(wp, post)))).replaceAll(']]>', ']]&gt;');

export type LinkPagesArgs = {
	before: string; after: string; link_before: string; link_after: string; aria_current: string; next_or_number: string;
	separator: string; nextpagelink: string; previouspagelink: string; pagelink: string; echo: number;
};
// @ports wp-includes/post-template.php wp_link_pages 7.2 (what it returns; $page, $numpages, $multipage and $more are what
// setup_postdata() set up for the post, generate_postdata())
export async function wp_link_pages(wp: WP, post: Post, args: Partial<LinkPagesArgs> = {}): Promise<string> {
	const elements = await postdata(wp, post);
	if (!elements) return '';
	const { page, multipage, more } = elements;
	const numpages = elements.pages.length;
	const defaults: LinkPagesArgs = {
		before: `<p class="post-nav-links">${'Pages:'}`,
		after: '</p>',
		link_before: '',
		link_after: '',
		aria_current: 'page',
		next_or_number: 'number',
		separator: ' ',
		nextpagelink: 'Next page',
		previouspagelink: 'Previous page',
		pagelink: '%',
		echo: 1,
	};
	let parsed_args: LinkPagesArgs = { ...defaults, ...args }; // wp_parse_args()
	// Filters the arguments used in retrieving page links for paginated posts.
	parsed_args = await apply_filters(wp, 'wp_link_pages_args', parsed_args);
	let output = '';
	if (multipage) {
		if (parsed_args.next_or_number === 'number') {
			output += parsed_args.before;
			for (let i = 1; i <= numpages; i++) {
				let link = parsed_args.link_before + parsed_args.pagelink.replaceAll('%', String(i)) + parsed_args.link_after;
				if (i !== page || (!more && page === 1)) {
					link = _wp_link_page(wp, post, i) + link + '</a>';
				} else if (i === page) {
					link = `<span class="post-page-numbers current" aria-current="${esc_attr(parsed_args.aria_current)}">${link}</span>`;
				}
				// Filters the HTML output of individual page number links.
				link = await apply_filters(wp, 'wp_link_pages_link', link, i);
				// Use the custom links separator beginning with the second link.
				output += i === 1 ? ' ' : parsed_args.separator;
				output += link;
			}
			output += parsed_args.after;
		} else if (more) {
			output += parsed_args.before;
			const prev = page - 1;
			if (prev > 0) {
				const link = _wp_link_page(wp, post, prev) + parsed_args.link_before + parsed_args.previouspagelink + parsed_args.link_after + '</a>';
				output += await apply_filters(wp, 'wp_link_pages_link', link, prev);
			}
			const next = page + 1;
			if (next <= numpages) {
				if (prev) output += parsed_args.separator;
				const link = _wp_link_page(wp, post, next) + parsed_args.link_before + parsed_args.nextpagelink + parsed_args.link_after + '</a>';
				output += await apply_filters(wp, 'wp_link_pages_link', link, next);
			}
			output += parsed_args.after;
		}
	}
	// Filters the HTML output of page links for paginated posts.
	return apply_filters(wp, 'wp_link_pages', output, args);
}

// @ports wp-includes/post-template.php _wp_link_page 7.2 (not in a preview: a preview of a post in pages is not ported yet)
function _wp_link_page(wp: WP, post: Post, i: number): string {
	const structure = wp.options.get('permalink_structure') ?? '';
	// user_trailingslashit(): a trailing slash when the permalink structure ends with one.
	const user_trailingslashit = (s: string) => (structure.endsWith('/') ? `${s.replace(/\/+$/, '')}/` : s.replace(/\/+$/, ''));
	const trailingslashit = (s: string) => `${s.replace(/[/\\]+$/, '')}/`;
	let url: string;
	if (i === 1) {
		url = get_permalink(wp, post);
	} else if (!structure || ['draft', 'pending'].includes(post.post_status)) {
		url = add_query_arg({ page: i }, get_permalink(wp, post));
	} else if (wp.options.get('show_on_front') === 'page' && Number(wp.options.get('page_on_front') ?? 0) === post.ID) {
		url = trailingslashit(get_permalink(wp, post)) + user_trailingslashit(`page/${i}`); // $wp_rewrite->pagination_base
	} else {
		url = trailingslashit(get_permalink(wp, post)) + user_trailingslashit(String(i));
	}
	if (wp.globals.wp_query?.is_preview) throw new Error('A preview of a post split into pages (_wp_link_page, get_preview_post_link) is not ported yet.');
	return `<a href="${esc_url(url)}" class="post-page-numbers">`;
}
