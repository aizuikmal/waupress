// ← wp-includes/general-template.php, post-template.php (body_class), default-filters.php (wp_head and
// wp_footer callbacks, in their priority order), feed.php, embed.php, link-template.php, rest-api.php.
import type { WP } from '../wp-settings';
import { esc_attr, esc_html } from '../html';
import { get_queried_object, type Post, type WP_Query } from './class-wp-query';
import { add_query_arg, current_time_mysql, mysql2date, number_format_i18n, wp_nonce_url } from './functions';
import { esc_url, wptexturize } from './formatting';
import { get_day_link, get_month_link, get_pagenum_link, get_permalink, get_year_link } from './link-template';
import { html_entity_decode } from './class-wp-scripts';
import { get_page_template_slug, get_post_type_object, post_type_supports } from './post';
import { get_post_format } from './post-formats';
import { get_option } from './option';
import { apply_filters } from './plugin';
import { get_the_title } from './post-template';
import { get_term_link, type Term } from './taxonomy';
import type { WP_User } from './user';

const WP_VERSION = '7.2';

// @ports wp-includes/general-template.php get_bloginfo 7.2 ('display': texturized and escaped)
export const get_bloginfo_display = (wp: WP, show: 'name' | 'description') =>
	esc_html(wptexturize(wp.options.get(show === 'name' ? 'blogname' : 'blogdescription') ?? '')).replace(/&amp;(#?\w+;)/g, '&$1');

// @ports wp-includes/general-template.php get_search_query 7.2
export const get_search_query = (q: WP_Query) => esc_attr(String(q.query_vars.s ?? ''));

// @ports wp-includes/general-template.php wp_get_document_title 7.2
export async function wp_get_document_title(wp: WP, q: WP_Query): Promise<string> {
	// Filters the document title before it is generated: a non-empty one is used as it is.
	const pre = await apply_filters(wp, 'pre_get_document_title', '');
	if (pre) return pre;
	const parts: string[] = [];
	const obj = await get_queried_object(wp, q);
	const date_of = () => (wp.globals.post ? wp.globals.post.post_date : '');
	let title = '';
	if (q.is_404) title = 'Page not found';
	else if (q.is_search) title = `Search Results for &#8220;${get_search_query(q)}&#8221;`;
	else if (q.is_front_page) title = get_bloginfo_display(wp, 'name');
	else if (q.is_home || q.is_singular) title = obj && 'post_title' in obj ? wptexturize(esc_html_title((obj as Post).post_title)) : '';
	else if (q.is_category || q.is_tag) title = obj && 'name' in obj ? wptexturize(esc_html_title((obj as Term).name)) : '';
	else if (q.is_author && obj) title = esc_html((obj as WP_User).display_name);
	else if (q.is_year) title = mysql2date('Y', date_of());
	else if (q.is_month) title = mysql2date('F Y', date_of());
	else if (q.is_day) title = mysql2date(wp.options.get('date_format') ?? 'F j, Y', date_of());
	parts.push(title);
	const paged = Number(q.query_vars.paged ?? 0), page = Number(q.query_vars.page ?? 0);
	if ((paged >= 2 || page >= 2) && !q.is_404) parts.push(`Page ${Math.max(paged, page)}`);
	parts.push(q.is_front_page ? get_bloginfo_display(wp, 'description') : get_bloginfo_display(wp, 'name'));
	return parts.filter(Boolean).join(' &#8211; ');
}
const esc_html_title = (s: string) => s.replace(/<[^>]*>/g, '');

// @ports wp-includes/post-template.php get_body_class 7.2
export async function get_body_class(wp: WP, q: WP_Query, admin_bar: boolean): Promise<string[]> {
	const c: string[] = [];
	if (q.is_front_page) c.push('home');
	if (q.is_home) c.push('blog');
	if (q.is_privacy_policy) c.push('privacy-policy');
	if (q.is_archive) c.push('archive');
	if (q.is_date) c.push('date');
	if (q.is_search) c.push('search', q.posts.length ? 'search-results' : 'search-no-results');
	if (q.is_paged) c.push('paged');
	if (q.is_404) c.push('error404');
	if (q.is_singular) {
		const post = (await get_queried_object(wp, q)) as Post;
		c.push('wp-singular');
		const slug = await get_page_template_slug(wp, post.ID);
		if (slug) {
			c.push(`${post.post_type}-template`);
			for (const part of slug.split('/')) c.push(`${post.post_type}-template-${sanitize_html_class(part.replace(/\.php$/, '').replace(/[./]/g, '-'))}`);
			c.push(`${post.post_type}-template-${sanitize_html_class(slug.replace(/\./g, '-'))}`);
		} else c.push(`${post.post_type}-template-default`);
		if (q.is_single) {
			c.push('single', `single-${sanitize_html_class(post.post_type)}`, `postid-${post.ID}`);
			if (post_type_supports(wp, post.post_type, 'post-formats')) {
				const post_format = await get_post_format(wp, post);
				c.push(post_format ? `single-format-${sanitize_html_class(post_format)}` : 'single-format-standard');
			}
		}
		if (q.is_page) {
			c.push('page', `page-id-${post.ID}`);
			if (await wp.db.prepare("SELECT 1 FROM wp_posts WHERE post_parent = ? AND post_type = 'page' AND post_status = 'publish' LIMIT 1").bind(post.ID).first()) c.push('page-parent');
			if (post.post_parent) c.push('page-child', `parent-pageid-${post.post_parent}`);
		}
	} else if (q.is_archive) {
		const obj = await get_queried_object(wp, q);
		if (q.is_author) { c.push('author'); if (obj) c.push(`author-${sanitize_html_class((obj as WP_User).user_nicename) || (obj as WP_User).ID}`, `author-${(obj as WP_User).ID}`); }
		else if (q.is_category || q.is_tag) {
			const prefix = q.is_category ? 'category' : 'tag', term = obj as Term | null;
			c.push(prefix);
			if (term) {
				let cls: string | number = sanitize_html_class(term.slug);
				if (/^\d+$/.test(cls) || !cls.replace(/^-+|-+$/g, '')) cls = term.term_id;
				c.push(`${prefix}-${cls}`, `${prefix}-${term.term_id}`);
			}
		}
	}
	if (wp.user) c.push('logged-in');
	if (admin_bar) c.push('admin-bar', 'no-customize-support');
	// A block theme supports responsive embeds by default; a classic one when it says so.
	const { wp_is_block_theme } = await import('../wp-content/themes');
	const { current_theme_supports } = await import('./theme');
	if (wp_is_block_theme(wp) || current_theme_supports(wp, 'responsive-embeds')) c.push('wp-embed-responsive');
	let page = Number(q.query_vars.page ?? 0);
	if (!page || page < 2) page = Number(q.query_vars.paged ?? 0);
	if (page > 1 && !q.is_404) {
		c.push(`paged-${page}`);
		const kind = q.is_single ? 'single' : q.is_page ? 'page' : q.is_category ? 'category' : q.is_tag ? 'tag' : q.is_date ? 'date' : q.is_author ? 'author' : q.is_search ? 'search' : '';
		if (kind) c.push(`${kind}-paged-${page}`);
	}
	c.push(`wp-theme-${sanitize_html_class(wp.options.get('template') ?? '')}`);
	const filtered = await apply_filters(wp, 'body_class', c.map(esc_attr), [] as string[]);
	return [...new Set(filtered)];
}

// @ports wp-includes/formatting.php sanitize_html_class 7.2
export const sanitize_html_class = (s: string) => s.replace(/%[a-fA-F0-9][a-fA-F0-9]/g, '').replace(/[^A-Za-z0-9_-]/g, '');

// @ports wp-includes/robots-template.php wp_robots 7.2
// @ports wp-includes/robots-template.php wp_robots_noindex 7.2
// @ports wp-includes/robots-template.php wp_robots_noindex_search 7.2
// @ports wp-includes/robots-template.php wp_robots_no_robots 7.2
// @ports wp-includes/robots-template.php wp_robots_max_image_preview_large 7.2
export function wp_robots(wp: WP, q: WP_Query, customize_preview = false): string {
	const pub = wp.options.get('blog_public') !== '0';
	const robots: string[] = [];
	if (!pub || q.is_search) robots.push('noindex', pub ? 'follow' : 'nofollow');
	if (pub) robots.push('max-image-preview:large');
	// The Customizer's preview: wp_robots_no_robots, added by customize_preview_init.
	if (customize_preview && !robots.includes('noindex')) robots.push('noindex', pub ? 'follow' : 'nofollow');
	// @ports wp-includes/default-filters.php wp_robots_no_robots 7.2 (reply links and the unapproved comment preview)
	const s = wp.url.searchParams;
	if ((s.has('replytocom') || (s.has('unapproved') && s.has('moderation-hash'))) && !robots.includes('noindex')) robots.push('noindex', pub ? 'follow' : 'nofollow');
	return robots.length ? `<meta name='robots' content='${robots.join(', ')}' />\n` : '';
}

// @ports wp-includes/general-template.php feed_links 7.2
export function feed_links(wp: WP): string {
	const name = get_bloginfo_display(wp, 'name');
	return `<link rel="alternate" type="application/rss+xml" title="${esc_attr(`${name} &raquo; Feed`)}" href="${wp.siteurl}/feed/" />\n`
		+ `<link rel="alternate" type="application/rss+xml" title="${esc_attr(`${name} &raquo; Comments Feed`)}" href="${wp.siteurl}/comments/feed/" />\n`;
}

// @ports wp-includes/general-template.php feed_links_extra 7.2
export async function feed_links_extra(wp: WP, q: WP_Query): Promise<string> {
	const name = get_bloginfo_display(wp, 'name');
	const obj = await get_queried_object(wp, q);
	const link = (title: string, href: string) => `<link rel="alternate" type="application/rss+xml" title="${esc_attr(title)}" href="${href}" />\n`;
	if (q.is_singular && obj) {
		const post = obj as Post;
		if (post.comment_status === 'open' || post.ping_status === 'open' || post.comment_count > 0) return link(`${name} &raquo; ${esc_html_title(get_the_title(post))} Comments Feed`, get_permalink(wp, post).replace(/\/?$/, '/') + 'feed/');
	} else if (q.is_category && obj) return link(`${name} &raquo; ${(obj as Term).name} Category Feed`, `${await get_term_link(wp, obj as Term)}feed/`);
	else if (q.is_tag && obj) return link(`${name} &raquo; ${(obj as Term).name} Tag Feed`, `${await get_term_link(wp, obj as Term)}feed/`);
	else if (q.is_author && obj) return link(`${name} &raquo; Posts by ${(obj as WP_User).display_name} Feed`, `${wp.siteurl}/author/${(obj as WP_User).user_nicename}/feed/`);
	else if (q.is_search) return link(`${name} &raquo; Search Results for &#8220;${get_search_query(q)}&#8221; Feed`, `${wp.siteurl}/search/${encodeURIComponent(String(q.query_vars.s))}/feed/rss2/`);
	return '';
}

// @ports wp-includes/embed.php wp_oembed_add_discovery_links 7.2
// @ports wp-includes/embed.php is_post_embeddable 7.2 (a type's embeddable is its public)
export function wp_oembed_add_discovery_links(wp: WP, q: WP_Query): string {
	if (!q.is_singular || !q.posts[0]) return '';
	if (!['post', 'page', 'attachment'].includes(q.posts[0].post_type) && !get_post_type_object(wp, q.posts[0].post_type)?.public) return '';
	const url = `${wp.siteurl}/wp-json/oembed/1.0/embed?url=${encodeURIComponent(get_permalink(wp, q.posts[0]))}`;
	return `<link rel="alternate" title="oEmbed (JSON)" type="application/json+oembed" href="${url}" />\n<link rel="alternate" title="oEmbed (XML)" type="text/xml+oembed" href="${url}&#038;format=xml" />\n`;
}

// @ports wp-includes/rest-api.php rest_output_link_wp_head 7.2
// @ports wp-includes/rest-api.php wp_get_rest_url_for_current_page 7.2 (posts, pages, terms, authors)
export async function rest_output_link_wp_head(wp: WP, q: WP_Query): Promise<string> {
	let out = `<link rel="https://api.w.org/" href="${wp.siteurl}/wp-json/" />`;
	const obj = await get_queried_object(wp, q);
	let route = '';
	// (rest_get_route_for_post: a theme's type only with show_in_rest, at its name)
	const type = q.is_singular && obj ? (obj as Post).post_type : '';
	const base = type === 'page' ? 'pages' : type === 'post' ? 'posts' : type === 'attachment' ? 'media' : get_post_type_object(wp, type)?.show_in_rest ? type : '';
	if (q.is_singular && obj && base) route = `wp/v2/${base}/${(obj as Post).ID}`;
	else if ((q.is_category || q.is_tag) && obj) route = `wp/v2/${q.is_category ? 'categories' : 'tags'}/${(obj as Term).term_id}`;
	else if (q.is_author && obj) route = `wp/v2/users/${(obj as WP_User).ID}`;
	if (route) out += `<link rel="alternate" title="JSON" type="application/json" href="${wp.siteurl}/wp-json/${route}" />`;
	return out;
}

// @ports wp-includes/general-template.php rsd_link 7.2
export const rsd_link = (wp: WP) => `<link rel="EditURI" type="application/rsd+xml" title="RSD" href="${wp.siteurl}/xmlrpc.php?rsd" />\n`;
// @ports wp-includes/general-template.php wp_generator 7.2
export const wp_generator = () => `<meta name="generator" content="WordPress ${WP_VERSION}" />\n`;

// @ports wp-includes/link-template.php rel_canonical 7.2
// @ports wp-includes/link-template.php wp_shortlink_wp_head 7.2
export function rel_canonical_and_shortlink(wp: WP, q: WP_Query): string {
	if (!q.is_singular || !q.posts[0]) return '';
	const post = q.posts[0];
	// @ports wp-includes/link-template.php wp_get_canonical_url 7.2 (the queried post: with its page, a post in pages; a comments
	// page's, get_comments_pagenum_link, is not ported: the post's)
	let canonical_url = get_permalink(wp, post);
	const page = Number.parseInt(String(q.query_vars.page ?? 0), 10) || 0;
	if (page >= 2) {
		const structure = wp.options.get('permalink_structure') ?? '';
		canonical_url = !structure ? add_query_arg({ page }, canonical_url)
			: `${canonical_url.replace(/[/\\]+$/, '')}/${structure.endsWith('/') ? `${page}/` : String(page)}`; // trailingslashit() . user_trailingslashit()
	}
	let out = post.post_status === 'publish' ? `<link rel="canonical" href="${canonical_url}" />\n` : '';
	// @ports wp-includes/link-template.php wp_get_shortlink 7.2
	const front = post.post_type === 'page' && wp.options.get('show_on_front') === 'page' && Number(wp.options.get('page_on_front')) === post.ID;
	// (`?p=` for public post types only)
	const is_public = ['post', 'page', 'attachment'].includes(post.post_type) || !!get_post_type_object(wp, post.post_type)?.public;
	if (front || is_public) out += `<link rel='shortlink' href='${front ? wp.siteurl + '/' : `${wp.siteurl}/?p=${post.ID}`}' />\n`;
	return out;
}

let emoji_loader = '';
// @ports wp-includes/formatting.php print_emoji_detection_script 7.2
export async function print_emoji_detection_script(wp: WP): Promise<string> {
	emoji_loader ||= (await (await wp.env.ASSETS.fetch(new Request(`${wp.siteurl}/wp-includes/js/wp-emoji-loader.min.js`))).text()).trim();
	const settings = { baseUrl: 'https://s.w.org/images/core/emoji/17.0.2/72x72/', ext: '.png', svgUrl: 'https://s.w.org/images/core/emoji/17.0.2/svg/', svgExt: '.svg', source: { concatemoji: `${wp.siteurl}/wp-includes/js/wp-emoji-release.min.js?ver=${WP_VERSION}` } };
	return `<script id="wp-emoji-settings" type="application/json">\n${JSON.stringify(settings)}\n</script>\n<script type="module">\n${emoji_loader}\n//# sourceURL=${wp.siteurl}/wp-includes/js/wp-emoji-loader.min.js\n</script>\n`;
}

// @ports wp-includes/general-template.php get_the_archive_title 7.2 (categories, tags, authors, dates)
export async function get_the_archive_title(wp: WP, q: WP_Query, show_prefix = true): Promise<string> {
	let title = 'Archives', prefix = '';
	const obj = await get_queried_object(wp, q);
	const date = wp.globals.post?.post_date ?? '';
	if (q.is_category) { title = obj ? (obj as Term).name : ''; prefix = 'Category:'; }
	else if (q.is_tag) { title = obj ? (obj as Term).name : ''; prefix = 'Tag:'; }
	else if (q.is_author) { title = obj ? esc_html((obj as WP_User).display_name) : ''; prefix = 'Author:'; }
	else if (q.is_year) { title = mysql2date('Y', date); prefix = 'Year:'; }
	else if (q.is_month) { title = mysql2date('F Y', date); prefix = 'Month:'; }
	else if (q.is_day) { title = mysql2date('F j, Y', date); prefix = 'Day:'; }
	if (!show_prefix) prefix = '';
	return prefix ? `${prefix} <span>${title}</span>` : title;
}

// @ports wp-includes/general-template.php get_site_icon_url 7.2
export async function get_site_icon_url(wp: WP, size = 512, url = ''): Promise<string> {
	const id = Number(await get_option(wp, 'site_icon', 0)) || 0;
	if (id) {
		const { get_post } = await import('./post');
		const { wp_get_attachment_image_src } = await import('./media');
		const post = await get_post(wp, id);
		const src = post ? await wp_get_attachment_image_src(wp, post, size >= 512 ? 'full' : [size, size]) : false;
		if (src) url = src[0];
	}
	return url;
}

// @ports wp-includes/general-template.php has_site_icon 7.2
export const has_site_icon = async (wp: WP) => !!(await get_site_icon_url(wp));

// @ports wp-includes/general-template.php wp_site_icon 7.2 (the favicon and app icons in wp_head, admin_head, login_head)
export async function wp_site_icon(wp: WP, customize_preview = false): Promise<string> {
	if (!(await has_site_icon(wp)) && !customize_preview) return '';
	const tags: string[] = [];
	// The default favicon in the Customizer, so the preview has an element to update.
	const icon_32 = (await get_site_icon_url(wp, 32)) || (customize_preview ? '/favicon.ico' : ''), icon_192 = await get_site_icon_url(wp, 192), icon_180 = await get_site_icon_url(wp, 180), icon_270 = await get_site_icon_url(wp, 270);
	if (icon_32) tags.push(`<link rel="icon" href="${esc_url(icon_32)}" sizes="32x32" />`);
	if (icon_192) tags.push(`<link rel="icon" href="${esc_url(icon_192)}" sizes="192x192" />`);
	if (icon_180) tags.push(`<link rel="apple-touch-icon" href="${esc_url(icon_180)}" />`);
	if (icon_270) tags.push(`<meta name="msapplication-TileImage" content="${esc_url(icon_270)}" />`);
	return tags.map(t => `${t}\n`).join('');
}

type PaginateArgs = {
	base?: string; format?: string; total?: number; current?: number; aria_current?: string; show_all?: boolean; prev_next?: boolean;
	prev_text?: string; next_text?: string; end_size?: number; mid_size?: number; type?: 'plain' | 'list' | 'array';
	add_args?: Record<string, string | number>; add_fragment?: string; before_page_number?: string; after_page_number?: string;
};
// @ports wp-includes/general-template.php paginate_links 7.2
export function paginate_links(wp: WP, args: PaginateArgs = {}): string | string[] | null {
	const q = wp.globals.wp_query;
	const structure = wp.options.get('permalink_structure') ?? '';
	const pretty = !!structure, trailing = structure.endsWith('/');
	let pagenum_link = html_entity_decode(get_pagenum_link(wp));
	const url_parts = pagenum_link.split('?');
	const total_default = q?.max_num_pages ?? 0;
	const current_default = Number(q?.query_vars.paged) || 1;
	pagenum_link = pretty && !trailing ? url_parts[0].replace(/\/+$/, '') : url_parts[0].replace(/\/+$/, '') + '/';
	pagenum_link += '%_%';
	let format = structure.startsWith('/index.php') && !pagenum_link.includes('index.php') ? 'index.php/' : '';
	format += pretty ? (trailing ? 'page/%#%/' : 'page/%#%') : '?paged=%#%';
	if (pretty && !trailing) format = '/' + format.replace(/^\/+/, '');
	const a = {
		base: pagenum_link, format, total: total_default, current: current_default, aria_current: 'page', show_all: false, prev_next: true,
		prev_text: '&laquo; Previous', next_text: 'Next &raquo;', end_size: 1, mid_size: 2, type: 'plain' as const, add_args: {} as Record<string, string | number>,
		add_fragment: '', before_page_number: '', after_page_number: '', ...args,
	};
	// The query string of the current page is carried over, except what the format sets.
	if (url_parts[1] !== undefined) {
		const format_query = a.base.replace('%_%', a.format).split('?')[1] ?? '';
		const url_args = Object.fromEntries(new URLSearchParams(url_parts[1]));
		for (const k of new URLSearchParams(format_query).keys()) delete url_args[k];
		a.add_args = { ...a.add_args, ...Object.fromEntries(Object.entries(url_args).map(([k, v]) => [k, encodeURIComponent(v)])) };
	}
	const total = Math.trunc(Number(a.total));
	if (total < 2) return null;
	const current = Math.trunc(Number(a.current));
	const end_size = Math.max(1, Math.trunc(Number(a.end_size)));
	let mid_size = Math.trunc(Number(a.mid_size));
	if (mid_size < 0) mid_size = 2;
	const has_args = Object.keys(a.add_args).length > 0;
	const link_to = (n: number, first: boolean) => {
		let link = a.base.replace('%_%', first ? '' : a.format).replace('%#%', String(n));
		if (has_args) link = add_query_arg(a.add_args, link);
		return link + a.add_fragment;
	};
	const links: string[] = [];
	let dots = false;
	if (a.prev_next && current && 1 < current) links.push(`<a class="prev page-numbers" href="${esc_url(link_to(current - 1, current === 2))}">${a.prev_text}</a>`);
	for (let n = 1; n <= total; n++) {
		if (n === current) {
			links.push(`<span aria-current="${esc_attr(a.aria_current)}" class="page-numbers current">${a.before_page_number}${number_format_i18n(n)}${a.after_page_number}</span>`);
			dots = true;
		} else if (a.show_all || n <= end_size || (current && n >= current - mid_size && n <= current + mid_size) || n > total - end_size) {
			links.push(`<a class="page-numbers" href="${esc_url(link_to(n, n === 1))}">${a.before_page_number}${number_format_i18n(n)}${a.after_page_number}</a>`);
			dots = true;
		} else if (dots && !a.show_all) {
			links.push('<span class="page-numbers dots">&hellip;</span>');
			dots = false;
		}
	}
	if (a.prev_next && current && current < total) links.push(`<a class="next page-numbers" href="${esc_url(link_to(current + 1, false))}">${a.next_text}</a>`);
	if (a.type === 'array') return links;
	if (a.type === 'list') return `<ul class='page-numbers'>\n\t<li>${links.join('</li>\n\t<li>')}</li>\n</ul>\n`;
	return links.join('\n');
}

// @ports wp-includes/general-template.php get_archives_link 7.2
export function get_archives_link(url: string, text: string, format = 'html', before = '', after = '', selected = false): string {
	text = wptexturize(text);
	url = esc_url(url);
	const aria = selected ? ' aria-current="page"' : '';
	if (format === 'link') return `\t<link rel='archives' title='${esc_attr(text)}' href='${url}' />\n`;
	if (format === 'option') return `\t<option value='${url}'${selected ? " selected='selected'" : ''}>${before} ${text} ${after}</option>\n`;
	if (format === 'html') return `\t<li>${before}<a href='${url}'${aria}>${text}</a>${after}</li>\n`;
	return `\t${before}<a href='${url}'${aria}>${text}</a>${after}\n`;
}

const ARCHIVE_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// @ports wp-includes/general-template.php wp_get_archives 7.2 (monthly, yearly and daily, for posts; the list as a string)
export async function wp_get_archives(wp: WP, given: { type?: string; limit?: number; format?: string; before?: string; after?: string; show_post_count?: boolean; order?: string } = {}): Promise<string> {
	const a = { type: 'monthly', format: 'html', before: '', after: '', show_post_count: false, order: 'DESC', ...given };
	if (a.type === '') a.type = 'monthly';
	const order = a.order.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
	const limit = a.limit ? ` LIMIT ${Math.abs(Math.trunc(a.limit))}` : '';
	const q = wp.globals.wp_query;
	const vars = (q?.query_vars ?? {}) as { year?: number; monthnum?: number; day?: number };
	let out = '';
	const after_of = (posts: number) => (a.show_post_count ? `&nbsp;(${posts})${a.after}` : a.after);
	if (a.type === 'monthly') {
		const rows = (await wp.db.prepare(`SELECT CAST(strftime('%Y', post_date) AS INTEGER) year, CAST(strftime('%m', post_date) AS INTEGER) month, COUNT(ID) posts FROM wp_posts
			WHERE post_type = 'post' AND post_status = 'publish' GROUP BY year, month ORDER BY MAX(post_date) ${order}${limit}`).all<{ year: number; month: number; posts: number }>()).results;
		for (const r of rows) {
			const selected = !!q?.is_archive && String(vars.year ?? '') === String(r.year) && String(vars.monthnum ?? '') === String(r.month);
			out += get_archives_link(get_month_link(wp, r.year, r.month), `${ARCHIVE_MONTHS[r.month - 1]} ${r.year}`, a.format, a.before, after_of(r.posts), selected);
		}
	} else if (a.type === 'yearly') {
		const rows = (await wp.db.prepare(`SELECT CAST(strftime('%Y', post_date) AS INTEGER) year, COUNT(ID) posts FROM wp_posts
			WHERE post_type = 'post' AND post_status = 'publish' GROUP BY year ORDER BY MAX(post_date) ${order}${limit}`).all<{ year: number; posts: number }>()).results;
		for (const r of rows) out += get_archives_link(get_year_link(wp, r.year), String(r.year), a.format, a.before, after_of(r.posts), !!q?.is_archive && String(vars.year ?? '') === String(r.year));
	} else if (a.type === 'daily') {
		const rows = (await wp.db.prepare(`SELECT CAST(strftime('%Y', post_date) AS INTEGER) year, CAST(strftime('%m', post_date) AS INTEGER) month, CAST(strftime('%d', post_date) AS INTEGER) day,
			COUNT(ID) posts FROM wp_posts WHERE post_type = 'post' AND post_status = 'publish' GROUP BY year, month, day ORDER BY MAX(post_date) ${order}${limit}`).all<{ year: number; month: number; day: number; posts: number }>()).results;
		for (const r of rows) {
			const selected = !!q?.is_archive && String(vars.year ?? '') === String(r.year) && String(vars.monthnum ?? '') === String(r.month) && String(vars.day ?? '') === String(r.day);
			out += get_archives_link(get_day_link(wp, r.year, r.month, r.day), mysql2date(wp.options.get('date_format') ?? 'F j, Y', `${r.year}-${String(r.month).padStart(2, '0')}-${String(r.day).padStart(2, '0')} 00:00:00`), a.format, a.before, after_of(r.posts), selected);
		}
	}
	return out;
}

// @ports wp-includes/general-template.php get_the_date 7.2 (the post's local date, English; no get_the_date filters)
// @ports wp-includes/general-template.php get_post_time 7.2 (local time, translated: date_i18n of post_date)
export const get_the_date = (wp: WP, format: string, post: Pick<Post, 'post_date'>) =>
	mysql2date(format !== '' ? format : (wp.options.get('date_format') ?? 'F j, Y'), post.post_date);

// @ports wp-includes/general-template.php get_the_time 7.2 (the post's local time, English; no get_the_time filters)
export const get_the_time = (wp: WP, format: string, post: Pick<Post, 'post_date'>) =>
	mysql2date(format !== '' ? format : (wp.options.get('time_format') ?? 'g:i a'), post.post_date);

// @ports wp-includes/general-template.php wp_lostpassword_url 7.2 (not multisite; no lostpassword_url filters)
export const wp_lostpassword_url = (wp: WP, redirect = '') =>
	add_query_arg({ action: 'lostpassword', ...(redirect ? { redirect_to: redirect } : {}) }, `${wp.siteurl}/wp-login.php`);

// @ports wp-includes/general-template.php wp_logout_url 7.2 (no logout_url filters)
export const wp_logout_url = (wp: WP, redirect = '') =>
	wp_nonce_url(wp, add_query_arg(redirect ? { redirect_to: redirect } : {}, `${wp.siteurl}/wp-login.php?action=logout`), 'log-out');

// PHP's (string) cast of a checked() / selected() value: true is "1", false and null "".
const php_strval = (v: unknown) => (v === true ? '1' : v === false || v === null || v === undefined ? '' : String(v));
// @ports wp-includes/general-template.php __checked_selected_helper 7.2 (returned, not echoed)
export const __checked_selected_helper = (helper: unknown, current: unknown, type: string) => (php_strval(helper) === php_strval(current) ? ` ${type}='${type}'` : '');
// @ports wp-includes/general-template.php checked 7.2 (returned, not echoed)
export const checked = (value: unknown, current: unknown = true) => __checked_selected_helper(value, current, 'checked');
// @ports wp-includes/general-template.php selected 7.2 (returned, not echoed)
export const selected = (value: unknown, current: unknown = true) => __checked_selected_helper(value, current, 'selected');

// @ports wp-includes/general-template.php wp_register 7.2 (returned, not echoed; no register filters)
export async function wp_register(wp: WP, before = '<li>', after = '</li>'): Promise<string> {
	const { current_user_can } = await import('./capabilities');
	if (!wp.user) return wp.options.get('users_can_register') && wp.options.get('users_can_register') !== '0' ? `${before}<a href="${esc_url(`${wp.siteurl}/wp-login.php?action=register`)}">Register</a>${after}` : '';
	if (await current_user_can(wp, 'read')) return `${before}<a href="${wp.siteurl}/wp-admin/">Site Admin</a>${after}`;
	return '';
}

// @ports wp-includes/general-template.php wp_loginout 7.2 (returned, not echoed; no loginout filters)
export const wp_loginout = (wp: WP, redirect = '') => (!wp.user
	? `<a href="${esc_url(add_query_arg(redirect ? { redirect_to: redirect } : {}, `${wp.siteurl}/wp-login.php`))}">Log in</a>`
	: `<a href="${esc_url(wp_logout_url(wp, redirect))}">Log out</a>`);

// current_theme_supports( 'html5', $what ): a block theme supports them all (_add_default_theme_supports), a classic one the
// kinds it listed.
export async function current_theme_supports_html5(wp: WP, what: string): Promise<boolean> {
	const { wp_is_block_theme } = await import('../wp-content/themes');
	if (wp_is_block_theme(wp)) return true;
	const { get_theme_support } = await import('./theme');
	const kinds = get_theme_support(wp, 'html5');
	return Array.isArray(kinds) ? kinds.flat().includes(what) : !!kinds;
}

// @ports wp-includes/general-template.php get_search_form 7.2 (returned; no searchform.php in the themes here; no
// pre_get_search_form, search_form_args, search_form_format or get_search_form filters)
export async function get_search_form(wp: WP, args: { aria_label?: string } = {}): Promise<string> {
	const format = (await current_theme_supports_html5(wp, 'search-form')) ? 'html5' : 'xhtml';
	// Build a string containing an aria-label to use for the search form.
	const aria_label = args.aria_label ? `aria-label="${esc_attr(args.aria_label)}" ` : '';
	const query = wp.globals.wp_query ? get_search_query(wp.globals.wp_query) : '';
	if (format === 'html5') {
		return `<form role="search" ${aria_label}method="get" class="search-form" action="${esc_url(`${wp.options.get('home') ?? wp.siteurl}/`)}">
				<label>
					<span class="screen-reader-text">Search for:</span>
					<input type="search" class="search-field" placeholder="${esc_attr('Search &hellip;')}" value="${query}" name="s" />
				</label>
				<input type="submit" class="search-submit" value="${esc_attr('Search')}" />
			</form>`;
	}
	return `<form role="search" ${aria_label}method="get" id="searchform" class="searchform" action="${esc_url(`${wp.options.get('home') ?? wp.siteurl}/`)}">
				<div>
					<label class="screen-reader-text" for="s">Search for:</label>
					<input type="text" value="${query}" name="s" id="s" />
					<input type="submit" id="searchsubmit" value="${esc_attr('Search')}" />
				</div>
			</form>`;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// @ports wp-includes/general-template.php calendar_week_mod 7.2
const calendar_week_mod = (num: number) => num - 7 * Math.floor(num / 7);
// gmdate( 'w' ) of a date: its weekday, 0 for Sunday.
const weekday = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day)).getUTCDay();

// @ports wp-includes/general-template.php get_calendar 7.2 (returned; posts, with day initials; no get_calendar_args or get_calendar
// filters, no object cache)
export async function get_calendar(wp: WP, args: { initial?: boolean; post_type?: string } = {}): Promise<string | null> {
	const a = { initial: true, post_type: 'post', ...args };
	const q = wp.globals.wp_query;
	const vars = (q?.query_vars ?? {}) as { m?: string | number; monthnum?: string | number; year?: string | number };
	const w = Math.trunc(Number(wp.url.searchParams.get('w') ?? 0)) || 0;
	const post_type = a.post_type;
	// Quick check. If we have no posts at all, abort!
	if (!q?.posts.length) {
		const gotsome = await wp.db.prepare("SELECT 1 as test FROM wp_posts WHERE post_type = ? AND post_status = 'publish' LIMIT 1").bind(post_type).first();
		if (!gotsome) return null;
	}
	// week_begins = 0 stands for Sunday.
	const week_begins = Math.abs(Math.trunc(Number(wp.options.get('start_of_week') ?? 0)) || 0) % 7;
	// Read the current date.
	const now = current_time_mysql(Number(wp.options.get('gmt_offset') ?? 0));
	const [current_year, current_month, current_day] = [Number(now.slice(0, 4)), Number(now.slice(5, 7)), Number(now.slice(8, 10))];
	const m = String(vars.m ?? '');
	// Let's figure out when we are.
	let thismonth: number, thisyear: number;
	if (Number(vars.monthnum) && Number(vars.year)) { thismonth = Math.trunc(Number(vars.monthnum)); thisyear = Math.trunc(Number(vars.year)); }
	else if (w) {
		// We need to get the month from MySQL (DATE_ADD( 'Y0101', INTERVAL d DAY )).
		thisyear = Math.trunc(Number(m.slice(0, 4))) || 0;
		const d = (w - 1) * 7 + 6;
		thismonth = new Date(Date.UTC(thisyear, 0, 1 + d)).getUTCMonth() + 1;
	} else if (m && m !== '0') {
		thisyear = Math.trunc(Number(m.slice(0, 4))) || 0;
		thismonth = m.length < 6 ? 1 : Math.trunc(Number(m.slice(4, 6))) || 0;
	} else { thisyear = current_year; thismonth = current_month; }
	const last_day = new Date(Date.UTC(thisyear, thismonth, 0)).getUTCDate();
	const z = (n: number) => String(n).padStart(2, '0');
	// Get the next and previous month and year with at least one post.
	const previous = await wp.db.prepare(`SELECT CAST(strftime('%m', post_date) AS INTEGER) AS month, CAST(strftime('%Y', post_date) AS INTEGER) AS year FROM wp_posts
		WHERE post_date < ? AND post_type = ? AND post_status = 'publish' ORDER BY post_date DESC LIMIT 1`).bind(`${thisyear}-${z(thismonth)}-01`, post_type).first<{ month: number; year: number }>();
	const next = await wp.db.prepare(`SELECT CAST(strftime('%m', post_date) AS INTEGER) AS month, CAST(strftime('%Y', post_date) AS INTEGER) AS year FROM wp_posts
		WHERE post_date > ? AND post_type = ? AND post_status = 'publish' ORDER BY post_date ASC LIMIT 1`).bind(`${thisyear}-${z(thismonth)}-${last_day} 23:59:59`, post_type).first<{ month: number; year: number }>();
	/* translators: Calendar caption: 1: Month name, 2: 4-digit year. */
	let calendar_output = `<table id="wp-calendar" class="wp-calendar-table">
	<caption>${ARCHIVE_MONTHS[thismonth - 1]} ${thisyear}</caption>
	<thead>
	<tr>`;
	for (let wdcount = 0; wdcount <= 6; wdcount++) {
		const wd = WEEKDAYS[(wdcount + week_begins) % 7];
		const day_name = a.initial ? wd[0] : wd.slice(0, 3);
		calendar_output += `\n\t\t<th scope="col" aria-label="${esc_attr(wd)}">${day_name}</th>`;
	}
	calendar_output += `
	</tr>
	</thead>
	<tbody>
	<tr>`;
	// Get days with posts.
	const daywithpost = (await wp.db.prepare(`SELECT DISTINCT CAST(strftime('%d', post_date) AS INTEGER) AS day FROM wp_posts WHERE post_date >= ? AND post_type = ? AND post_status = 'publish'
		AND post_date <= ?`).bind(`${thisyear}-${z(thismonth)}-01 00:00:00`, post_type, `${thisyear}-${z(thismonth)}-${last_day} 23:59:59`).all<{ day: number }>()).results.map(r => r.day);
	// See how much we should pad in the beginning.
	let pad = calendar_week_mod(weekday(thisyear, thismonth, 1) - week_begins);
	if (pad > 0) calendar_output += `\n\t\t<td colspan="${esc_attr(String(pad))}" class="pad">&nbsp;</td>`;
	let newrow = false;
	let day = 1;
	for (; day <= last_day; ++day) {
		if (newrow) calendar_output += '\n\t</tr>\n\t<tr>\n\t\t';
		newrow = false;
		calendar_output += current_day === day && current_month === thismonth && current_year === thisyear ? '<td id="today">' : '<td>';
		if (daywithpost.includes(day)) {
			// Any posts today?
			const label = `Posts published on ${ARCHIVE_MONTHS[thismonth - 1]} ${day}, ${thisyear}`;
			calendar_output += `<a href="${get_day_link(wp, thisyear, thismonth, day)}" aria-label="${esc_attr(label)}">${day}</a>`;
		} else calendar_output += day;
		calendar_output += '</td>';
		if (calendar_week_mod(weekday(thisyear, thismonth, day) - week_begins) === 6) newrow = true;
	}
	pad = 7 - calendar_week_mod(weekday(thisyear, thismonth, day) - week_begins);
	if (pad > 0 && pad < 7) calendar_output += `\n\t\t<td class="pad" colspan="${esc_attr(String(pad))}">&nbsp;</td>`;
	calendar_output += '\n\t</tr>\n\t</tbody>';
	calendar_output += '\n\t</table>';
	calendar_output += '<nav aria-label="Previous and next months" class="wp-calendar-nav">';
	calendar_output += previous
		? `\n\t\t<span class="wp-calendar-nav-prev"><a href="${get_month_link(wp, previous.year, previous.month)}">&laquo; ${ARCHIVE_MONTHS[previous.month - 1].slice(0, 3)}</a></span>`
		: '\n\t\t<span class="wp-calendar-nav-prev">&nbsp;</span>';
	calendar_output += '\n\t\t<span class="pad">&nbsp;</span>';
	calendar_output += next
		? `\n\t\t<span class="wp-calendar-nav-next"><a href="${get_month_link(wp, next.year, next.month)}">${ARCHIVE_MONTHS[next.month - 1].slice(0, 3)} &raquo;</a></span>`
		: '\n\t\t<span class="wp-calendar-nav-next">&nbsp;</span>';
	calendar_output += `
	</nav>`;
	return calendar_output;
}
