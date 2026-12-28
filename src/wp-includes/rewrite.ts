// ← wp-includes/rewrite.php: the rewrite API's functions. Ported: url_to_postid (for the oEmbed of a URL, which asks whether it
// is one of this site's posts first).
import type { WP } from '../wp-settings';
import { home_url } from '../wp-settings';
import { get_page_by_path, new_wp_query, type QV } from './class-wp-query';
import { PUBLIC_QUERY_VARS } from './class-wp';
import { rewrite_rules } from './class-wp-rewrite';
import { get_post, get_post_type_object, theme_post_types } from './post';

// parse_url( $url, PHP_URL_HOST ) and PHP_URL_SCHEME: '' for none (a relative URL).
const url_host = (url: string) => /^(?:[a-z][a-z\d+.-]*:)?\/\/(?:[^/?#@]*@)?([^/?#:]*)/i.exec(url)?.[1] ?? '';
const url_scheme = (url: string) => /^([a-z][a-z\d+.-]*):/i.exec(url)?.[1] ?? '';
const preg_quote = (s: string) => s.replace(/[.\\+*?[^\]$(){}=!<>|:#/-]/g, '\\$&');
const trailingslashit = (s: string) => s.replace(/[/\\]+$/, '') + '/';

// @ports wp-includes/rewrite.php wp_resolve_numeric_slug_conflicts 7.2 (a numeric slug that may be a date part: not ported, throws)
// Resolves numeric slugs that collide with date permalinks.
function wp_resolve_numeric_slug_conflicts(wp: WP, query_vars: QV): QV {
	if (query_vars.year === undefined && query_vars.monthnum === undefined && query_vars.day === undefined) return query_vars;
	// Identify the 'postname' position in the permastruct array.
	const permastructs = (wp.options.get('permalink_structure') ?? '').split('/').filter(Boolean);
	const postname_index = permastructs.indexOf('%postname%');
	if (postname_index === -1) return query_vars;
	let compare = '';
	if (postname_index === 0 && (query_vars.year !== undefined || query_vars.monthnum !== undefined)) compare = 'year';
	else if (postname_index && permastructs[postname_index - 1] === '%year%' && (query_vars.monthnum !== undefined || query_vars.day !== undefined)) compare = 'monthnum';
	else if (postname_index && permastructs[postname_index - 1] === '%monthnum%' && query_vars.day !== undefined) compare = 'day';
	if (!compare) return query_vars;
	throw new Error(`BINA's numeric slugs that may be a date's ${compare} (wp_resolve_numeric_slug_conflicts) are not ported yet.`);
}

// @ports wp-includes/rewrite.php url_to_postid 7.2 (no url_to_postid filters; the permalinks without index.php that
// rewrite_rules() has)
// Examines a URL and tries to determine the post ID it represents: 0 on failure.
export async function url_to_postid(wp: WP, url: string): Promise<number> {
	const home = home_url(wp).replace(/\/$/, ''); // home_url()
	// Only a leading 'www.' is optional. Removing it anywhere else would match a different host.
	const host = url_host(url).replace(/^www\./, '');
	const home_url_host = url_host(home).replace(/^www\./, '');
	// Bail early if the URL does not belong to this site.
	if (host && host !== home_url_host) return 0;
	// First, check to see if there is a 'p=N' or 'page_id=N' to match against.
	const values = /[?&](p|page_id|attachment_id)=(\d+)/.exec(url);
	if (values) {
		const id = Math.abs(parseInt(values[2], 10));
		if (id) return id;
	}
	// Get rid of the #anchor, and of the URL's ?query=string.
	url = url.split('#')[0].split('?')[0];
	// Set the correct URL scheme (set_url_scheme).
	const scheme = url_scheme(home);
	url = url.trim();
	if (url.startsWith('//')) url = `http:${url}`;
	url = url.replace(/^\w+:\/\//, `${scheme}://`);
	// Add 'www.' if it is absent and should be there; strip it if it is present and shouldn't be.
	if (home.includes('://www.') && !url.includes('://www.')) url = url.replace('://', '://www.');
	if (!home.includes('://www.')) url = url.replaceAll('://www.', '://');
	if (url.replace(/^\/+|\/+$/g, '') === home && wp.options.get('show_on_front') === 'page') {
		const page_on_front = Number(wp.options.get('page_on_front') ?? 0);
		if (page_on_front && await get_post(wp, page_on_front)) return page_on_front;
	}
	// Check to see if we are using rewrite rules.
	const rewrite = rewrite_rules(wp);
	// Not using rewrite rules, and 'p=N' and 'page_id=N' methods failed, so we're out of options.
	if (!rewrite.length) return 0;
	// Strip 'index.php/' if we're not using path info permalinks.
	url = url.replaceAll('index.php/', '');
	if (trailingslashit(url).includes(`${home}/`)) {
		// Chop off http://domain.com/[path].
		url = url.replaceAll(home, '');
	} else {
		// Chop off /path/to/blog.
		const home_path = /^(?:[a-z][a-z\d+.-]*:)?\/\/[^/]*(\/[^?#]*)?/i.exec(`${home}/`)?.[1] ?? '';
		url = trailingslashit(url).replace(new RegExp(`^${preg_quote(home_path)}`), '');
	}
	// Trim leading and lagging slashes.
	const request = url.replace(/^\/+|\/+$/g, '');
	// The post types' query vars (WordPress's attachment and the theme's).
	const post_type_query_vars = new Map<string, string>([['attachment', 'attachment']]);
	for (const t of theme_post_types(wp)) {
		const qv = get_post_type_object(wp, t.name)?.query_var;
		if (qv) post_type_query_vars.set(qv, t.name);
	}
	const use_verbose_page_rules = /^[^%]*%(?:postname|category|tag|author)%/.test(wp.options.get('permalink_structure') ?? '');
	// Look for matches.
	for (const [match, rule_query] of rewrite) {
		const matches = new RegExp(`^${match}`).exec(request);
		if (!matches) continue;
		if (use_verbose_page_rules) {
			const varmatch = /pagename=\$matches\[([0-9]+)\]/.exec(rule_query);
			if (varmatch) {
				// This is a verbose page match, let's check to be sure about it.
				const page = await get_page_by_path(wp, matches[Number(varmatch[1])] ?? '');
				if (!page) continue;
				// (the internal statuses: not public, protected or private, and excluded from search)
				if (['trash', 'auto-draft', 'inherit'].includes(page.post_status)) continue;
			}
		}
		// Substitute the substring matches into the query (WP_MatchesMapRegex::apply: urlencoded).
		const query_string = rule_query.replace(/^.+\?/, '').replace(/\$matches\[(\d+)\]/g, (_, n: string) => encodeURIComponent(matches[Number(n)] ?? '').replace(/%20/g, '+'));
		// Filter out non-public query vars.
		let query: QV = {};
		for (const [key, value] of new URLSearchParams(query_string)) {
			if (!PUBLIC_QUERY_VARS.includes(key) && !post_type_query_vars.has(key)) continue;
			query[key] = value;
			if (post_type_query_vars.has(key)) {
				query.post_type = post_type_query_vars.get(key)!;
				query.name = value;
			}
		}
		// Resolve conflicts between posts with numeric slugs and date archive queries.
		query = wp_resolve_numeric_slug_conflicts(wp, query);
		// Do the query.
		const q = await new_wp_query(wp, query);
		return q.posts.length && q.is_singular ? q.posts[0].ID : 0;
	}
	return 0;
}
