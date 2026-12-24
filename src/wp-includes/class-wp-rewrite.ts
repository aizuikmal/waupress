// ← wp-includes/class-wp-rewrite.php
// The rewrite rules WordPress builds from the permalink structure: regex -> query string, in order.
// The first rule that matches a request decides its query vars (WP::parse_request).
import type { WP } from '../wp-settings';
import { theme_post_types } from './post';

const EP_PERMALINK = 1, EP_DATE = 4, EP_ROOT = 64, EP_COMMENTS = 128, EP_SEARCH = 256, EP_CATEGORIES = 512, EP_TAGS = 1024, EP_AUTHORS = 2048, EP_PAGES = 4096, EP_NONE = 0;
const FEEDS = ['feed', 'rdf', 'rss', 'rss2', 'atom'];
// rewritecode -> rewritereplace, queryreplace (plus the taxonomies' tags).
const TAGS: [string, string, string][] = [
	['%year%', '([0-9]{4})', 'year='], ['%monthnum%', '([0-9]{1,2})', 'monthnum='], ['%day%', '([0-9]{1,2})', 'day='],
	['%hour%', '([0-9]{1,2})', 'hour='], ['%minute%', '([0-9]{1,2})', 'minute='], ['%second%', '([0-9]{1,2})', 'second='],
	['%postname%', '([^/]+)', 'name='], ['%post_id%', '([0-9]+)', 'p='], ['%author%', '([^/]+)', 'author_name='],
	['%pagename%', '([^/]+?)', 'pagename='], ['%search%', '(.+)', 's='],
	['%category%', '(.+?)', 'category_name='], ['%post_tag%', '([^/]+)', 'tag='], ['%post_format%', '([^/]+)', 'post_format='],
];
// The taxonomies' permastructs (register_taxonomy -> add_permastruct): name, struct, ep_mask.
// The taxonomies' permastructs (register_taxonomy, with_front): the permalink front, then the base set on Permalink Settings.
export function term_base(wp: WP, taxonomy: string): string {
	const structure = wp.options.get('permalink_structure') ?? '';
	const front = structure.includes('%') ? structure.slice(0, structure.indexOf('%')) : '/';
	const option = taxonomy === 'category' ? wp.options.get('category_base') : taxonomy === 'post_tag' ? wp.options.get('tag_base') : '';
	const base = (option ?? '').replace(/^\/+|\/+$/g, '') || (taxonomy === 'category' ? 'category' : taxonomy === 'post_tag' ? 'tag' : 'type');
	return `${front.replace(/^\//, '')}${base}`;
}
const extra_permastructs = (wp: WP): [string, string, number][] => [['category', `${term_base(wp, 'category')}/%category%`, EP_CATEGORIES], ['post_tag', `${term_base(wp, 'post_tag')}/%post_tag%`, EP_TAGS], ['post_format', `${term_base(wp, 'post_format')}/%post_format%`, EP_NONE]];
// add_rewrite_rule( …, 'top' ): the REST API and the sitemaps.
const EXTRA_RULES_TOP: [string, string][] = [
	['^wp-json/?$', 'index.php?rest_route=/'], ['^wp-json/(.*)?', 'index.php?rest_route=/$matches[1]'],
	['^index.php/wp-json/?$', 'index.php?rest_route=/'], ['^index.php/wp-json/(.*)?', 'index.php?rest_route=/$matches[1]'],
	['^wp-sitemap\\.xml$', 'index.php?sitemap=index'],
	['^wp-sitemap-([a-z]+?)-([a-z\\d_-]+?)-(\\d+?)\\.xml$', 'index.php?sitemap=$matches[1]&sitemap-subtype=$matches[2]&paged=$matches[3]'],
	['^wp-sitemap-([a-z]+?)-(\\d+?)\\.xml$', 'index.php?sitemap=$matches[1]&paged=$matches[2]'],
];

type Rules = Map<string, string>;
// PHP's array_merge: a repeated key takes the later value and keeps its first position.
const merge = (...maps: Rules[]): Rules => { const out: Rules = new Map(); for (const m of maps) for (const [k, v] of m) out.set(k, v); return out; };
const replace_tags = (s: string, i: 1 | 2, extra: [string, string, string][] = []) => [...TAGS, ...extra].reduce((acc, t) => acc.split(t[0]).join(t[i]), s);
const preg_index = (n: number) => `$matches[${n}]`;

// @ports wp-includes/class-wp-rewrite.php WP_Rewrite::generate_rewrite_rules 7.2 (no endpoints)
// (`tags`: rewrite tags added for this structure, add_rewrite_tag: a post type's)
export function generate_rewrite_rules(permalink_structure: string, ep_mask = EP_NONE, paged = true, feed = true, forcomments = false, walk_dirs = true, page_on_front = 0, overrides: Record<string, string> = {}, tags: [string, string, string][] = []): Rules {
	const replace = (s: string, i: 1 | 2) => { let out = s; if (i === 1) for (const [tag, v] of Object.entries(overrides)) out = out.split(tag).join(v); return replace_tags(out, i, tags); };
	const feedregex2 = `(${FEEDS.join('|')})/?$`;
	const feedregex = `feed/${feedregex2}`;
	const trackbackregex = 'trackback/?$', pageregex = 'page/?([0-9]{1,})/?$', commentregex = 'comment-page-([0-9]{1,})/?$', embedregex = 'embed/?$';
	let front = permalink_structure.includes('%') ? permalink_structure.slice(0, permalink_structure.indexOf('%')) : permalink_structure;
	const tokens = permalink_structure.match(/%.+?%/g) ?? [];
	const queries: string[] = [];
	tokens.forEach((t, i) => { queries[i] = (i > 0 ? queries[i - 1] + '&' : '') + replace(t, 2) + preg_index(i + 1); });
	let structure = permalink_structure;
	if (front !== '/') structure = structure.split(front).join('');
	structure = structure.replace(/^\/+|\/+$/g, '');
	const dirs = walk_dirs ? structure.split('/') : [structure];
	front = front.replace(/^\/+/, '');
	let post_rewrite: Rules = new Map();
	let struct = front;
	for (let j = 0; j < dirs.length; j++) {
		struct = (struct + dirs[j] + '/').replace(/^\/+/, '');
		let match = replace(struct, 1);
		const num_toks = (struct.match(/%.+?%/g) ?? []).length;
		let query = num_toks && queries[num_toks - 1] !== undefined ? queries[num_toks - 1] : '';
		const ep_specific = dirs[j] === '%year%' ? 8 : dirs[j] === '%monthnum%' ? 16 : dirs[j] === '%day%' ? 32 : 0;
		void ep_specific;
		const pagematch = match + pageregex, pagequery = `index.php?${query}&paged=${preg_index(num_toks + 1)}`;
		const commentmatch = match + commentregex, commentquery = `index.php?${query}&cpage=${preg_index(num_toks + 1)}`;
		const rootcommentquery = `index.php?${query}&page_id=${page_on_front}&cpage=${preg_index(num_toks + 1)}`;
		let feedquery = `index.php?${query}&feed=${preg_index(num_toks + 1)}`;
		if (forcomments) feedquery += '&withcomments=1';
		let rewrite: Rules = new Map();
		if (feed) rewrite = new Map([[match + feedregex, feedquery], [match + feedregex2, feedquery], [match + embedregex, `index.php?${query}&embed=true`]]);
		if (paged) rewrite = merge(rewrite, new Map([[pagematch, pagequery]]));
		if (ep_mask & EP_PAGES || ep_mask & EP_PERMALINK) rewrite = merge(rewrite, new Map([[commentmatch, commentquery]]));
		else if (ep_mask & EP_ROOT && page_on_front) rewrite = merge(rewrite, new Map([[commentmatch, rootcommentquery]]));
		if (num_toks) {
			let post = false, page = false;
			if (struct.includes('%postname%') || struct.includes('%post_id%') || struct.includes('%pagename%')
				|| ['%year%', '%monthnum%', '%day%', '%hour%', '%minute%', '%second%'].every(t => struct.includes(t))) {
				post = true;
				if (struct.includes('%pagename%')) page = true;
			}
			// For custom post types, we need to add on endpoints as well (a hierarchical type's attachments are page style).
			const type_tag = !post ? tags.find(t => struct.includes(t[0])) : undefined;
			if (type_tag) { post = true; page = type_tag[1] === '(.+?)'; }
			let trackbackmatch = '', trackbackquery = '', embedmatch = '', embedquery = '';
			let sub1 = '', sub2 = '';
			const subquery = `index.php?attachment=${preg_index(1)}`;
			if (post) {
				trackbackmatch = match + trackbackregex; trackbackquery = `index.php?${query}&tb=1`;
				embedmatch = match + embedregex; embedquery = `index.php?${query}&embed=true`;
				match = match.replace(/\/+$/, '');
				const base = match.replace(/[()]/g, '');
				sub1 = `${base}/([^/]+)/`;
				sub2 = `${base}/attachment/([^/]+)/`;
				const subs = (sub: string): Rules => new Map([
					[sub + '?$', subquery], [sub + trackbackregex, `${subquery}&tb=1`], [sub + feedregex, `${subquery}&feed=${preg_index(2)}`],
					[sub + feedregex2, `${subquery}&feed=${preg_index(2)}`], [sub + commentregex, `${subquery}&cpage=${preg_index(2)}`], [sub + embedregex, `${subquery}&embed=true`],
				]);
				match += '(?:/([0-9]+))?/?$';
				query = `index.php?${query}&page=${preg_index(num_toks + 1)}`;
				rewrite = merge(rewrite, new Map([[match, query]]));
				rewrite = merge(new Map([[trackbackmatch, trackbackquery]]), rewrite);
				rewrite = merge(new Map([[embedmatch, embedquery]]), rewrite);
				if (!page) rewrite = merge(rewrite, subs(sub1));
				rewrite = merge(subs(sub2), rewrite);
			} else {
				match += '?$';
				query = `index.php?${query}`;
				rewrite = merge(rewrite, new Map([[match, query]]));
			}
		}
		post_rewrite = merge(rewrite, post_rewrite);
	}
	return post_rewrite;
}

const cache = new Map<string, [string, string][]>();

// @ports wp-includes/class-wp-post-type.php WP_Post_Type::add_rewrite_rules 7.2 (the active theme's post types with a rewrite, in the
// order registered: their rewrite tag and permastruct; post type archives are not ported: no archive rules)
// [struct, add_permastruct's args, the rewrite tag]
function post_type_permastructs(wp: WP, front: string): [string, { ep_mask: number; paged: boolean; feed: boolean }, [string, string, string]][] {
	const out: [string, { ep_mask: number; paged: boolean; feed: boolean }, [string, string, string]][] = [];
	for (const t of theme_post_types(wp)) {
		if (t.rewrite === false) continue;
		const r = typeof t.rewrite === 'object' ? t.rewrite : {};
		const slug = r.slug || t.name;
		const with_front = r.with_front ?? true;
		const feeds = r.feeds !== undefined && t.has_archive ? r.feeds : !!t.has_archive;
		const publicly_queryable = t.publicly_queryable ?? t.public;
		// (set_props: a query var of true is the type's name)
		const query_var = t.query_var === false || (t.query_var === undefined && !publicly_queryable) ? false : typeof t.query_var === 'string' ? t.query_var : t.name;
		const tag: [string, string, string] = t.hierarchical
			? [`%${t.name}%`, '(.+?)', query_var ? `${query_var}=` : `post_type=${t.name}&pagename=`]
			: [`%${t.name}%`, '([^/]+)', query_var ? `${query_var}=` : `post_type=${t.name}&name=`];
		// add_permastruct(): with the front, the WP_Rewrite front ('/' when the structure starts with its tag), else the root.
		out.push([(with_front ? front : '/') + `${slug}/%${t.name}%`, { ep_mask: EP_PERMALINK, paged: r.pages ?? true, feed: feeds }, tag]);
	}
	return out;
}

// @ports wp-includes/class-wp-rewrite.php WP_Rewrite::rewrite_rules 7.2 (permalinks without index.php, no custom post types)
export function rewrite_rules(wp: WP): [string, string][] {
	const permalink_structure = wp.options.get('permalink_structure') ?? '';
	const page_on_front = Number(wp.options.get('page_on_front') ?? 0);
	const random_base = (wp.options.get('wp_random_base') ?? '').replace(/^\/+|\/+$/g, '') || 'random';
	const key = `${permalink_structure}|${page_on_front}|${term_base(wp, 'category')}|${term_base(wp, 'post_tag')}|${random_base}|${wp.options.get('template') ?? ''}`;
	const hit = cache.get(key);
	if (hit) return hit;
	if (!permalink_structure) return [];
	const front = permalink_structure.slice(0, permalink_structure.indexOf('%'));
	const extra_top = merge(new Map(EXTRA_RULES_TOP), ...extra_permastructs(wp).map(([, struct, ep]) => generate_rewrite_rules(struct, ep, true, true, false, false, page_on_front)),
		...post_type_permastructs(wp, front).map(([struct, args, tag]) => generate_rewrite_rules(struct, args.ep_mask, args.paged, args.feed, false, true, page_on_front, {}, [tag])));
	const date_endian = ['%year%/%monthnum%/%day%', '%day%/%monthnum%/%year%', '%monthnum%/%day%/%year%'].find(e => permalink_structure.includes(e)) ?? '%year%/%monthnum%/%day%';
	const date_front = (permalink_structure.match(/%.+?%/g) ?? []).slice(0, 3).includes('%post_id%') ? front + 'date/' : front;
	// @ports wp-includes/class-wp-rewrite.php WP_Rewrite::random_rewrite_rules 7.2 (no post type archives)
	const random: Rules = new Map([[`${random_base}/?$`, 'index.php?random=1']]);
	for (const s of [`${random_base}/author/%author%`, `${random_base}/category/%category%`, `${random_base}/tag/%post_tag%`, `${random_base}/type/%post_format%`]) {
		for (const [k, v] of generate_rewrite_rules(s, EP_NONE, false, false, false, false)) random.set(k, v + '&random=1');
	}
	for (const k of extra_top.keys()) random.delete(k);
	const verbose = /^[^%]*%(?:postname|category|tag|author)%/.test(permalink_structure);
	const post = generate_rewrite_rules(permalink_structure, EP_PERMALINK, true, true, false, true, page_on_front);
	const date = generate_rewrite_rules(date_front + date_endian, EP_DATE, true, true, false, true, page_on_front);
	const root = generate_rewrite_rules('/', EP_ROOT, true, true, false, true, page_on_front);
	const comments = generate_rewrite_rules('comments', EP_COMMENTS, false, true, true, false, page_on_front);
	const search = generate_rewrite_rules('search/%search%', EP_SEARCH, true, true, false, true, page_on_front);
	const author = generate_rewrite_rules(front + 'author/%author%', EP_AUTHORS, true, true, false, true, page_on_front);
	// @ports wp-includes/class-wp-rewrite.php WP_Rewrite::page_rewrite_rules 7.2
	const page = generate_rewrite_rules('%pagename%', EP_PAGES, true, true, false, false, page_on_front, { '%pagename%': '(.?.+?)' });
	const fixed: Rules = new Map([
		['robots\\.txt$', 'index.php?robots=1'], ['favicon\\.ico$', 'index.php?favicon=1'], ['sitemap\\.xml', 'index.php?sitemap=index'],
		['.*wp-(atom|rdf|rss|rss2|feed|commentsrss2)\\.php$', 'index.php?feed=old'], ['.*wp-app\\.php(/.*)?$', 'index.php?error=403'], ['.*wp-register.php$', 'index.php?register=true'],
	]);
	const rules = verbose
		? merge(extra_top, fixed, random, root, comments, search, author, date, page, post)
		: merge(extra_top, fixed, random, root, comments, search, author, date, post, page);
	const list = [...rules.entries()];
	cache.set(key, list);
	return list;
}
