// ← wp-includes/canonical.php
// Old or untidy URLs answer with a 301 to the address WordPress would print for the same page:
// ?p=5 → the post's permalink, ?cat=1 → /category/…/, a missing trailing slash, a mistyped slug.
import type { WP } from '../wp-settings';
import { home_url } from '../wp-settings';
import { get_queried_object, type QV, type WP_Query } from './class-wp-query';
import { current_user_can } from './capabilities';
import { get_author_posts_url, get_permalink } from './link-template';
import { wp_get_attachment_url, get_post, get_post_status } from './post';
import { get_attachment_link } from './link-template';
import { get_term_link, type Term } from './taxonomy';
import { get_user_by } from './user';

type Parts = { scheme: string; host: string; port: string; path: string; query: string };

const parse_url = (url: string): Parts => {
	const u = new URL(url);
	return { scheme: u.protocol.replace(/:$/, ''), host: u.hostname, port: u.port, path: u.pathname, query: u.search.replace(/^\?/, '') };
};
const trailingslashit = (s: string) => s.replace(/[/\\]+$/, '') + '/';
const untrailingslashit = (s: string) => s.replace(/[/\\]+$/, '');
// @ports wp-includes/link-template.php user_trailingslashit 7.2
const user_trailingslashit = (wp: WP, s: string) => ((wp.options.get('permalink_structure') ?? '').endsWith('/') ? trailingslashit(s) : untrailingslashit(s));
// PHP's rtrim with a character list.
const rtrim_chars = (s: string, chars: string) => { let end = s.length; while (end && chars.includes(s[end - 1])) end--; return s.slice(0, end); };
const zeroise = (n: number | string, w: number) => String(n).padStart(w, '0');
// @ports wp-includes/link-template.php get_year_link get_month_link get_day_link 7.2
const get_year_link = (wp: WP, y: string | number) => home_url(wp, user_trailingslashit(wp, `${y}`));
const get_month_link = (wp: WP, y: string | number, m: string | number) => home_url(wp, user_trailingslashit(wp, `${y}/${zeroise(Number(m), 2)}`));
const get_day_link = (wp: WP, y: string | number, m: string | number, d: string | number) => home_url(wp, user_trailingslashit(wp, `${y}/${zeroise(Number(m), 2)}/${zeroise(Number(d), 2)}`));

// The query-string helpers on a bare query string (add_query_arg / remove_query_arg decode, then rebuild without encoding).
const parse_str = (qs: string) => [...new URLSearchParams(qs)];
const build_query = (pairs: [string, string][]) => pairs.map(([k, v]) => `${k}=${v}`).join('&');
const remove_qs = (keys: string[], qs: string) => build_query(parse_str(qs).filter(([k]) => !keys.includes(k)));
// @ports wp-includes/canonical.php _remove_qs_args_if_not_in_url 7.2
function _remove_qs_args_if_not_in_url(qs: string, args: string[], url: string): string {
	const in_url = new Set(parse_str(new URL(url).search).map(([k]) => k));
	return remove_qs(args.filter(a => !in_url.has(a)), qs);
}
const rawurlencode = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());

// @ports wp-includes/post.php is_post_publicly_viewable 7.2 (post, page and attachment are viewable types; get_post_status)
export const is_post_publicly_viewable = async (wp: WP, post: { ID: number; post_status: string; post_type: string; post_parent?: number }) =>
	['post', 'page', 'attachment'].includes(post.post_type) && (post.post_type === 'attachment' ? await get_post_status(wp, post as Parameters<typeof get_post_status>[1]) : post.post_status) === 'publish';

// @ports wp-includes/canonical.php redirect_guess_404_permalink 7.2 (no feeds)
async function redirect_guess_404_permalink(wp: WP, v: QV): Promise<string | false> {
	const name = String(v.name ?? '');
	if (!name) return false;
	const where = ["post_name LIKE ? ESCAPE '\\'"], args: unknown[] = [name.replace(/[\\%_]/g, c => '\\' + c) + '%'];
	if (v.post_type) {
		if (!['post', 'page', 'attachment'].includes(String(v.post_type))) return false;
		where.push('post_type = ?'); args.push(String(v.post_type));
	} else where.push("post_type IN ('post', 'page', 'attachment')");
	if (v.year) { where.push("CAST(strftime('%Y', post_date) AS INTEGER) = ?"); args.push(Number(v.year)); }
	if (v.monthnum) { where.push("CAST(strftime('%m', post_date) AS INTEGER) = ?"); args.push(Number(v.monthnum)); }
	if (v.day) { where.push("CAST(strftime('%d', post_date) AS INTEGER) = ?"); args.push(Number(v.day)); }
	const row = await wp.db.prepare(`SELECT ID FROM wp_posts WHERE ${where.join(' AND ')} AND post_status IN ('publish')`).bind(...args).first<{ ID: number }>();
	if (!row) return false;
	const post = (await get_post(wp, row.ID))!;
	if (Number(v.page) > 1) return trailingslashit(get_permalink(wp, post)) + user_trailingslashit(wp, String(v.page));
	return get_permalink(wp, post);
}

// @ports wp-includes/canonical.php redirect_canonical 7.2 (pretty permalinks; no feeds, sitemaps or multisite)
// The URL to send the visitor to, or null when the request is already canonical.
export async function redirect_canonical(wp: WP, q: WP_Query, requested_url: string, do_redirect = true): Promise<string | null> {
	// Only GET and HEAD requests reach the public site's router (index.ts), so no method check.
	if (q.is_search || q.is_preview) return null;
	const v = q.query_vars;
	const get = Object.fromEntries(new URL(requested_url).searchParams);
	const original = parse_url(requested_url);
	let redirect: Parts = { ...original };
	let redirect_url: string | false = false;
	let redirect_obj: { ID: number; post_status: string; post_type: string } | null = null;
	const permalink_of = async (id: number) => { const p = await get_post(wp, id); if (p) redirect_obj = p; return p ? get_permalink(wp, p) : false; };

	redirect.path = redirect.path.replace(/(%C2%A0)+$/i, '');
	if (v.preview) redirect.query = remove_qs(['preview'], redirect.query);
	let post_id = Number(v.p) || 0;

	if (q.is_singular && q.post_count < 1 && post_id) {
		const vars = await wp.db.prepare('SELECT post_type, post_parent FROM wp_posts WHERE ID = ?').bind(post_id).first<{ post_type: string; post_parent: number }>();
		if (vars) {
			if (vars.post_type === 'revision' && vars.post_parent > 0) post_id = vars.post_parent;
			redirect_url = await permalink_of(post_id);
			if (redirect_url) redirect.query = _remove_qs_args_if_not_in_url(redirect.query, ['p', 'page_id', 'attachment_id', 'pagename', 'name', 'post_type'], redirect_url);
		}
	}

	if (q.is_404) {
		post_id = Math.max(Number(v.p) || 0, Number(v.page_id) || 0, Number(v.attachment_id) || 0);
		const redirect_post = post_id ? await get_post(wp, post_id) : null;
		if (redirect_post && ['post', 'page', 'attachment'].includes(redirect_post.post_type) && redirect_post.post_status !== 'auto-draft') {
			redirect_url = get_permalink(wp, redirect_post);
			redirect_obj = redirect_post;
			redirect.query = _remove_qs_args_if_not_in_url(redirect.query, ['p', 'page_id', 'attachment_id', 'pagename', 'name', 'post_type'], redirect_url);
		}
		const { year, monthnum: month, day } = v;
		if (year && month && day) {
			const t = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
			if (!(t.getUTCMonth() === Number(month) - 1 && t.getUTCDate() === Number(day))) {
				redirect_url = get_month_link(wp, year, month);
				redirect.query = _remove_qs_args_if_not_in_url(redirect.query, ['year', 'monthnum', 'day'], redirect_url);
			}
		} else if (year && month && Number(month) > 12) {
			redirect_url = get_year_link(wp, year);
			redirect.query = _remove_qs_args_if_not_in_url(redirect.query, ['year', 'monthnum'], redirect_url);
		}
		if (v.page) {
			// The post the 404'd page number belongs to ($wp_query->post survives set_404).
			const obj = q.queried_object as { ID?: number } | null;
			const id = obj?.ID ?? q.posts[0]?.ID ?? 0;
			if (id) {
				redirect_url = await permalink_of(id);
				redirect.path = rtrim_chars(redirect.path, `${parseInt(String(v.page), 10) || 0}/`);
				redirect.query = remove_qs(['page'], redirect.query);
			}
		}
		if (!redirect_url) {
			// get_posts() turned a pagename into a name (the basename of the path).
			const guess_vars = { ...v, name: v.name || (v.pagename ? String(v.pagename).split('/').filter(Boolean).pop() : '') };
			redirect_url = await redirect_guess_404_permalink(wp, guess_vars);
			if (redirect_url) redirect.query = _remove_qs_args_if_not_in_url(redirect.query, ['page', 'feed', 'p', 'page_id', 'attachment_id', 'pagename', 'name', 'post_type'], redirect_url);
		}
	} else if (wp.options.get('permalink_structure')) {
		const show_on_front = wp.options.get('show_on_front');
		if (q.is_attachment && Object.keys(q.query).every(k => k === 'attachment' || k === 'attachment_id') && !redirect_url) {
			const attachment = await get_post(wp, Number(get.attachment_id ? v.attachment_id : q.posts[0]?.ID) || 0);
			redirect_url = attachment ? await get_attachment_link(wp, attachment) : false;
			if (attachment) redirect_obj = attachment;
			if (get.attachment_id && redirect_url) redirect.query = remove_qs(['attachment_id'], redirect.query);
		} else if (q.is_single && get.p && !redirect_url) {
			redirect_url = await permalink_of(Number(v.p));
			if (redirect_url) redirect.query = remove_qs(['p', 'post_type'], redirect.query);
		} else if (q.is_single && get.name && !redirect_url) {
			redirect_url = await permalink_of(q.queried_object_id || q.posts[0]?.ID);
			if (redirect_url) redirect.query = remove_qs(['name'], redirect.query);
		} else if (q.is_page && get.page_id && !redirect_url) {
			redirect_url = await permalink_of(Number(v.page_id));
			if (redirect_url) redirect.query = remove_qs(['page_id'], redirect.query);
		} else if (q.is_page && !redirect_url && show_on_front === 'page' && q.posts[0]?.ID === Number(wp.options.get('page_on_front'))) {
			redirect_url = home_url(wp, '/');
		} else if (q.is_home && get.page_id && !redirect_url && show_on_front === 'page' && Number(v.page_id) === Number(wp.options.get('page_for_posts'))) {
			redirect_url = await permalink_of(Number(wp.options.get('page_for_posts')));
			if (redirect_url) redirect.query = remove_qs(['page_id'], redirect.query);
		} else if (get.m && (q.is_year || q.is_month || q.is_day)) {
			const m = String(v.m);
			if (m.length === 4) redirect_url = get_year_link(wp, m);
			else if (m.length === 6) redirect_url = get_month_link(wp, m.slice(0, 4), m.slice(4, 6));
			else if (m.length === 8) redirect_url = get_day_link(wp, m.slice(0, 4), m.slice(4, 6), m.slice(6, 8));
			if (redirect_url) redirect.query = remove_qs(['m'], redirect.query);
		} else if (q.is_date) {
			const { year, monthnum: month, day } = v;
			if (q.is_day && year && month && get.day) { redirect_url = get_day_link(wp, year, month, day); redirect.query = remove_qs(['year', 'monthnum', 'day'], redirect.query); }
			else if (q.is_month && year && get.monthnum) { redirect_url = get_month_link(wp, year, month); redirect.query = remove_qs(['year', 'monthnum'], redirect.query); }
			else if (q.is_year && get.year) { redirect_url = get_year_link(wp, year); redirect.query = remove_qs(['year'], redirect.query); }
		} else if (q.is_author && get.author && /^[0-9]+$/.test(get.author)) {
			const author = await get_user_by(wp.db, 'id', Number(v.author));
			if (author && (await wp.db.prepare("SELECT ID FROM wp_posts WHERE post_author = ? AND post_status = 'publish' LIMIT 1").bind(author.ID).first())) {
				redirect_url = get_author_posts_url(wp, author);
				redirect.query = remove_qs(['author'], redirect.query);
			}
		} else if (q.is_category || q.is_tag) {
			const terms = q.is_category ? String(v.cat || v.category_name || '').split(',').filter(Boolean) : String(v.tag ?? '').split(/[,+]/).filter(Boolean);
			const obj = (await get_queried_object(wp, q)) as Term | null;
			if (terms.length <= 1 && obj?.term_id) {
				const tax_url = await get_term_link(wp, obj);
				if (redirect.query) {
					const qv_remove = ['term', 'taxonomy', ...(q.is_category ? ['category_name', 'cat'] : ['tag', 'tag_id'])];
					// Vars that came from the rewrite rule rather than the query string.
					const rewrite_vars = Object.keys(q.query).filter(k => !(k in get));
					if (!rewrite_vars.length) {
						redirect.query = remove_qs(qv_remove, redirect.query);
						const t = new URL(tax_url);
						if (t.search) redirect.query = build_query([...parse_str(redirect.query).filter(([k]) => !new URLSearchParams(t.search).has(k)), ...parse_str(t.search)]);
						else redirect.path = t.pathname;
					} else {
						for (const qv of qv_remove) if (rewrite_vars.includes(qv)) redirect.query = remove_qs([qv], redirect.query);
					}
				}
			}
		}

		if (q.is_singular && v.page) {
			const page = parseInt(String(v.page), 10) || 0;
			if (!redirect_url) redirect_url = await permalink_of(q.queried_object_id || q.posts[0]?.ID);
			if (page > 1 && redirect_url) {
				redirect_url = trailingslashit(redirect_url);
				redirect_url += q.is_front_page ? user_trailingslashit(wp, `page/${page}`) : user_trailingslashit(wp, String(page));
			}
			redirect.query = remove_qs(['page'], redirect.query);
		}

		if (v.paged || v.cpage) {
			const paged = Number(v.paged) || 0, cpage = Number(v.cpage) || 0;
			const paging = /\/page\/?[0-9]+?(\/+)?$/, comments_paging = /\/comment-page-[0-9]+(\/+)?$/;
			while (paging.test(redirect.path) || comments_paging.test(redirect.path)) {
				redirect.path = redirect.path.replace(paging, '/').replace(/\/comment-page-[0-9]+?(\/+)?$/, '/');
			}
			let addl_path = '';
			if (paged > 0) {
				redirect.query = remove_qs(['paged'], redirect.query);
				if (!q.is_single) {
					addl_path = addl_path ? trailingslashit(addl_path) : '';
					if (paged > 1) addl_path += user_trailingslashit(wp, `page/${paged}`);
				}
			}
			const default_comments_page = wp.options.get('default_comments_page');
			if (wp.options.get('page_comments') === '1' && ((default_comments_page === 'newest' && cpage > 0) || (default_comments_page !== 'newest' && cpage > 1))) {
				addl_path = (addl_path ? trailingslashit(addl_path) : '') + user_trailingslashit(wp, `comment-page-${cpage}`);
				redirect.query = remove_qs(['cpage'], redirect.query);
			}
			redirect.path = user_trailingslashit(wp, redirect.path.replace(/\/index\.php\/?$/, '/'));
			if (addl_path) redirect.path = trailingslashit(redirect.path) + addl_path;
			// As in WordPress, without the port (on a site with a port the loop check below then keeps the visitor where they are).
			redirect_url = `${redirect.scheme}://${redirect.host}${redirect.path}`;
		}
	}

	// Attachment pages are off by default (wp_attachment_pages_enabled): the visitor goes to the file.
	let is_attachment_redirect = false;
	if (q.is_attachment && wp.options.get('wp_attachment_pages_enabled') !== '1') {
		const attachment = await get_post(wp, Number(v.attachment_id) || q.posts[0]?.ID || 0);
		const attachment_url = attachment ? await wp_get_attachment_url(wp, attachment) : false;
		if (attachment_url !== redirect_url) {
			// Attached to a post, it shares the post's status: that post decides whether to redirect.
			if (attachment?.post_parent) redirect_obj = await get_post(wp, attachment.post_parent);
			redirect_url = attachment_url;
		}
		is_attachment_redirect = true;
	}

	redirect.query = redirect.query.replace(/^\??&*?/, '');
	if (redirect_url && redirect.query) {
		const parsed = parse_str(redirect.query);
		const target = new URL(redirect_url);
		const from_target = parse_str(target.search);
		let pairs = parsed;
		if (parsed.some(([k, val]) => k === 'name' && val) && from_target.length && !from_target.some(([k, val]) => k === 'name' && val)) pairs = pairs.filter(([k]) => k !== 'name');
		const merged = from_target.filter(([k]) => !pairs.some(([pk]) => pk === k)).concat(pairs.map(([k, val]) => [rawurlencode(k), rawurlencode(val)]));
		redirect_url = `${target.origin}${target.pathname}${merged.length ? '?' + build_query(merged) : ''}`;
	}
	if (redirect_url) redirect = parse_url(redirect_url);

	const user_home = parse_url(home_url(wp, ''));
	if (user_home.host) redirect.host = user_home.host;
	if (!user_home.path) user_home.path = '/';
	redirect.port = user_home.port;

	redirect.path = redirect.path.replace(/\/index\.php\/*?$/, '/');
	const punctuation = "( |%20|!|%21|\"|%22|'|%27|\\(|%28|\\)|%29|,|%2C|\\.|%2E|;|%3B|\\{|%7B|\\}|%7D|%E2%80%9C|%E2%80%9D)";
	redirect.path = redirect.path.replace(new RegExp(`${punctuation}+$`), '');
	if (redirect.query) {
		redirect.query = redirect.query.replace(new RegExp(`((^|&)(p|page_id|cat|tag)=[^&]*?)${punctuation}+$`), '$1');
		redirect.query = redirect.query.replace(/(^|&)(p|page_id|cat|tag)=?(&|$)/g, '&').replace(/^&+|&+$/g, '');
		redirect.query = redirect.query.replace(/(^|&)feed=rss(&|$)/, '$1feed=rss2$2').replace(/^\??&*?/, '');
	}
	redirect.path = redirect.path.replace('/index.php/', '/');

	if (wp.options.get('permalink_structure') && !is_attachment_redirect && !q.is_404 && (!q.is_front_page || (q.is_front_page && Number(v.paged) > 1))) {
		redirect.path = user_trailingslashit(wp, redirect.path);
	} else if (q.is_front_page) {
		redirect.path = trailingslashit(redirect.path);
	}
	if (redirect.path.includes('//')) redirect.path = redirect.path.replace(/\/+/g, '/');
	if (trailingslashit(redirect.path) === trailingslashit(user_home.path)) redirect.path = trailingslashit(redirect.path);

	const o = original.host.toLowerCase(), r = redirect.host.toLowerCase();
	if (o === r || (`www.${o}` !== r && `www.${r}` !== o)) redirect.host = original.host;

	const compare_original = [original.host, original.path, original.port, original.query].join('\n');
	const compare_redirect = [redirect.host, redirect.path, redirect.port, redirect.query].join('\n');
	if (compare_original !== compare_redirect) {
		redirect_url = `${redirect.scheme}://${redirect.host}${redirect.port ? ':' + redirect.port : ''}${redirect.path}${redirect.query ? '?' + redirect.query : ''}`;
	}
	if (!redirect_url || redirect_url === requested_url) return null;
	// Escaped octets compare in lower case.
	if (requested_url.includes('%') && redirect_url === requested_url.replace(/%[a-fA-F0-9]{2}/g, s => s.toLowerCase())) return null;

	if (redirect_obj) {
		const obj: { ID: number; post_status: string; post_type: string } = redirect_obj;
		const may_read_private = obj.post_status === 'private' && (await current_user_can(wp, 'read_private_posts'));
		if (!may_read_private && !(await is_post_publicly_viewable(wp, obj))) return null;
	}
	const strip_fragment = (u: string) => u.replace(/#.*$/, '');
	if (strip_fragment(redirect_url) === strip_fragment(requested_url)) return null;
	if (!do_redirect) return redirect_url;
	// A URL that would redirect again is a loop: stay put.
	return (await redirect_canonical(wp, q, redirect_url, false)) ? null : redirect_url;
}
