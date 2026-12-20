// ← wp-includes/class-wp.php
// A public request: match the path against the rewrite rules, take the public query vars from the
// match and the query string, run the main query, and decide whether it is a 404.
import type { WP } from '../wp-settings';
import { get_queried_object, new_wp_query, set_404, type QV, type WP_Query } from './class-wp-query';
import { get_page_by_path } from './class-wp-query';
import { rewrite_rules } from './class-wp-rewrite';

// @ports wp-includes/class-wp.php WP::$public_query_vars 7.2
const PUBLIC_QUERY_VARS = ['m', 'p', 'posts', 'w', 'cat', 'withcomments', 'withoutcomments', 's', 'search', 'exact', 'sentence', 'calendar', 'page', 'paged',
	'more', 'tb', 'pb', 'author', 'order', 'orderby', 'year', 'monthnum', 'day', 'hour', 'minute', 'second', 'name', 'category_name', 'tag', 'feed', 'author_name',
	'pagename', 'page_id', 'error', 'attachment', 'attachment_id', 'subpost', 'subpost_id', 'preview', 'robots', 'favicon', 'taxonomy', 'term', 'cpage',
	'post_type', 'embed', 'sitemap', 'sitemap-subtype', 'sitemap-stylesheet', 'random', 'rest_route', 'post_format'];

export type Request = { query_vars: QV; matched_rule: string; matched_query: string; error?: string };

// @ports wp-includes/class-wp.php WP::parse_request 7.2
export async function parse_request(wp: WP): Promise<Request> {
	const req: Request = { query_vars: {}, matched_rule: '', matched_query: '' };
	const home_path = new URL(wp.options.get('home') ?? wp.siteurl).pathname.replace(/^\/+|\/+$/g, '');
	let requested_path = wp.url.pathname.replace(/^\/+|\/+$/g, '');
	if (home_path && requested_path.startsWith(home_path)) requested_path = requested_path.slice(home_path.length).replace(/^\/+/, '');
	if (requested_path === 'index.php') requested_path = '';
	let perma: QV | null = null;
	if (requested_path) {
		const verbose = /^[^%]*%(?:postname|category|tag|author)%/.test(wp.options.get('permalink_structure') ?? '');
		for (const [match, query] of rewrite_rules(wp)) {
			const re = new RegExp('^' + match);
			const m = re.exec(requested_path) ?? re.exec(safe_decode(requested_path));
			if (!m) continue;
			if (verbose) {
				const v = query.match(/pagename=\$matches\[([0-9]+)\]/);
				if (v && !(await get_page_by_path(wp, m[Number(v[1])] ?? ''))) continue;
			}
			req.matched_rule = match;
			// WP_MatchesMapRegex::apply: $matches[n] -> the urlencoded match.
			req.matched_query = query.replace(/^.+\?/, '').replace(/\$matches\[(\d+)\]/g, (_, n: string) => encodeURIComponent(m[Number(n)] ?? '').replace(/%2F/g, '/'));
			perma = Object.fromEntries(new URLSearchParams(req.matched_query));
			break;
		}
	}
	const get = Object.fromEntries(wp.url.searchParams);
	for (const v of PUBLIC_QUERY_VARS) {
		const value = get[v] ?? perma?.[v];
		if (value !== undefined) req.query_vars[v] = String(value);
	}
	for (const v of ['tag', 'post_format']) if (req.query_vars[v] !== undefined) req.query_vars[v] = req.query_vars[v].replace(/ /g, '+');
	if (req.query_vars.error === '404' && req.matched_rule) delete req.query_vars.error;
	return req;
}
const safe_decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

// @ports wp-includes/class-wp.php WP::handle_404 7.2
export async function handle_404(wp: WP, q: WP_Query, query_vars: QV): Promise<number> {
	if (q.is_404) return 404;
	let set = true;
	if (q.posts.length) {
		let found = true;
		const post = q.posts[0];
		if (q.is_singular && query_vars.page) {
			const next = '<!--nextpage-->';
			found = post.post_content.includes(next) && parseInt(String(query_vars.page).replace(/^\/+|\/+$/g, ''), 10) <= post.post_content.split(next).length;
		}
		if (q.is_posts_page && query_vars.page) found = false;
		if (found) set = false;
	} else if (!q.is_paged) {
		const author = Number(q.query_vars.author);
		if ((q.is_author && author > 0 && (await wp.db.prepare('SELECT 1 FROM wp_users WHERE ID = ?').bind(author).first()))
			|| ((q.is_tag || q.is_category || q.is_tax) && (await get_queried_object(wp, q)))
			|| q.is_home || q.is_search || q.is_feed) set = false;
	}
	if (set) { set_404(q); return 404; }
	return 200;
}

// @ports wp-includes/class-wp.php WP::main 7.2 (parse_request, query_posts, handle_404)
export async function wp_main(wp: WP): Promise<{ query: WP_Query; status: number; request: Request }> {
	const request = await parse_request(wp);
	const query = await new_wp_query(wp, request.query_vars, true);
	wp.globals.wp_query = query;
	const status = await handle_404(wp, query, request.query_vars);
	// @ports wp-includes/class-wp.php WP::register_globals 7.2 ($post is the main query's first post)
	wp.globals.post = query.posts[0] ?? null;
	return { query, status, request };
}
