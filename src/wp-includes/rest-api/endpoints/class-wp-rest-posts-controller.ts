// ← wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php
// /wp/v2/posts, /wp/v2/pages, /wp/v2/blocks (user patterns) and /wp/v2/navigation (menus). The fields a type has, and which
// context shows each, come from the schema WordPress publishes (OPTIONS, see registered.json).
import { maybe_unserialize } from '../../../php';
import type { PhpValue } from '../../../php';
import type { WP } from '../../../wp-settings';
import { get_sample_permalink } from '../../../wp-admin/includes/post';
import { can_post, current_user_can } from '../../capabilities';
import type { Post } from '../../class-wp-query';
import { current_time_mysql } from '../../functions';
import { get_attachment_link, get_permalink } from '../../link-template';
import {
	after_hooks_deferred, get_page_template_slug, get_post, get_post_meta, inserting, is_sticky, post_type_supports_revisions, stick_post, unstick_post, update_post_meta, wp_save_post_revision,
	wp_delete_post, wp_get_latest_revision_id_and_total_count, wp_set_post_terms, wp_trash_post, wp_update_post, type PostUpdate,
} from '../../post';
import { apply_the_content, block_version, get_post_class, get_the_excerpt, wpautop } from '../../post-template';
import { wptexturize } from '../../formatting';
import {
	collection_links, filter_response_by_context, get_item_schema, get_theme_item_schema, rest_authorization_required_code, rest_ensure_response, rest_error,
	rest_get_date_with_gmt, rest_is_field_included, rest_url, mysql_to_rfc3339, wp_parse_id_list, wp_parse_list,
	type Link, type WP_REST_Request, type WP_REST_Response,
} from '../../rest-api';
import type { Term } from '../../taxonomy';
import { CREATABLE, DELETABLE, EDITABLE, READABLE, route } from '../../rest-api';

// rest_base -> post type, and the taxonomies each type shows (rest_base -> taxonomy).
const TYPES: Record<string, { type: string; taxonomies: Record<string, string> }> = {
	posts: { type: 'post', taxonomies: { categories: 'category', tags: 'post_tag' } },
	pages: { type: 'page', taxonomies: {} },
	blocks: { type: 'wp_block', taxonomies: { wp_pattern_category: 'wp_pattern_category' } },
	navigation: { type: 'wp_navigation', taxonomies: {} },
	media: { type: 'attachment', taxonomies: {} }, // its own routes: class-wp-rest-attachments-controller.ts
};
const base_of = (type: string) => Object.keys(TYPES).find(b => TYPES[b].type === type) ?? 'posts';
const ZERO = '0000-00-00 00:00:00';
const str = (v: PhpValue | undefined) => (v === undefined || v === null ? '' : typeof v === 'object' ? '' : String(v));
const context = (req: WP_REST_Request) => str(req.params.context) || 'view';

// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::get_post 7.2
async function get_post_checked(wp: WP, req: WP_REST_Request): Promise<Post | WP_REST_Response> {
	const id = Number(req.params.id);
	const post = id > 0 ? await get_post(wp, id) : null;
	if (!post || post.post_type !== TYPES[str(req.params.base)]?.type) return rest_error('rest_post_invalid_id', 'Invalid post ID.', 404);
	return post;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::check_read_permission 7.2
async function check_read_permission(wp: WP, post: Post): Promise<boolean> {
	if (post.post_status === 'publish') return true;
	if (post.post_status === 'private') return post.post_author === wp.user?.ID || current_user_can(wp, post.post_type === 'page' ? 'read_private_pages' : 'read_private_posts');
	if (post.post_status === 'inherit' && post.post_parent) { const parent = await get_post(wp, post.post_parent); return !!parent && check_read_permission(wp, parent); }
	return can_post(wp, post, 'edit');
}

const get_items_permissions_check = async (wp: WP, req: WP_REST_Request) =>
	context(req) === 'edit' && !(await current_user_can(wp, 'edit_posts'))
		? rest_error('rest_forbidden_context', 'Sorry, you are not allowed to edit posts in this post type.', rest_authorization_required_code(wp)) : true as const;

async function get_item_permissions_check(wp: WP, req: WP_REST_Request) {
	const post = await get_post_checked(wp, req);
	if ('status' in post) return post;
	if (context(req) === 'edit' && !(await can_post(wp, post, 'edit'))) return rest_error('rest_forbidden_context', 'Sorry, you are not allowed to edit this post.', rest_authorization_required_code(wp));
	if (!(await check_read_permission(wp, post))) return rest_error('rest_forbidden', 'Sorry, you are not allowed to do that.', rest_authorization_required_code(wp));
	return true as const;
}

async function update_item_permissions_check(wp: WP, req: WP_REST_Request) {
	const post = await get_post_checked(wp, req);
	if ('status' in post) return post;
	if (!(await can_post(wp, post, 'edit'))) return rest_error('rest_cannot_edit', 'Sorry, you are not allowed to edit this post.', rest_authorization_required_code(wp));
	const author = Number(req.params.author) || 0;
	if (author && author !== wp.user?.ID && !(await current_user_can(wp, 'edit_others_posts'))) return rest_error('rest_cannot_edit_others', 'Sorry, you are not allowed to update posts as this user.', rest_authorization_required_code(wp));
	if (req.has('sticky') && (await is_sticky(wp, post.ID)) !== !!req.params.sticky && !((await current_user_can(wp, 'edit_others_posts')) && (await current_user_can(wp, 'publish_posts'))))
		return rest_error('rest_cannot_assign_sticky', 'Sorry, you are not allowed to make posts sticky.', rest_authorization_required_code(wp));
	return true as const;
}

async function delete_item_permissions_check(wp: WP, req: WP_REST_Request) {
	const post = await get_post_checked(wp, req);
	if ('status' in post) return post;
	return (await can_post(wp, post, 'delete')) ? true as const : rest_error('rest_cannot_delete', 'Sorry, you are not allowed to delete this post.', rest_authorization_required_code(wp));
}

async function post_terms(wp: WP, id: number): Promise<Term[]> {
	return (await wp.db.prepare(`SELECT t.term_id, t.name, t.slug, tt.term_taxonomy_id, tt.taxonomy, tt.parent, tt.count FROM wp_term_relationships r
		JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id JOIN wp_terms t ON t.term_id = tt.term_id WHERE r.object_id = ? ORDER BY t.name`).bind(id).all<Term>()).results;
}

// apply_filters( 'the_content', $post->post_content ) with the post set up (setup_postdata).
export async function rendered_content(wp: WP, post: Post): Promise<string> {
	const was = wp.globals.post;
	wp.globals.post = post;
	try { return await apply_the_content(wp, post.post_content); } finally { wp.globals.post = was; }
}

// apply_filters( 'the_excerpt', apply_filters( 'get_the_excerpt', … ) ): wptexturize, convert_chars, wpautop.
async function rendered_excerpt(wp: WP, post: Post): Promise<string> {
	const was = wp.globals.post;
	wp.globals.post = post;
	// Reached only when the password check passed (can_access_password_content): the excerpt of the content.
	// block_core_post_excerpt_excerpt_length: in wp-admin (is_admin(), e.g. the editor's preloaded requests) the Post Excerpt
	// block's filter sets 101 words; a /wp-json request keeps excerpt_length's 55
	const length = wp.url.pathname.startsWith('/wp-admin/') ? 101 : undefined;
	try { return wpautop(wptexturize(await get_the_excerpt(wp, { ...post, post_password: '' }, length)).replace(/&(?![a-zA-Z#][a-zA-Z0-9]*;)/g, '&#038;')); } finally { wp.globals.post = was; }
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::prepare_item_for_response 7.2
// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::prepare_links 7.2
// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::get_available_actions 7.2
export async function prepare_item_for_response(wp: WP, post: Post, ctx: string, fields: string[] = []): Promise<WP_REST_Response> {
	const base = base_of(post.post_type);
	const schema = (get_theme_item_schema(wp, `/wp/v2/${base}`) ?? get_item_schema(`/wp/v2/${base}`))!; // the active theme's additions (its post meta)
	const want = (f: string) => !!schema.properties?.[f.split('.')[0]] && (!fields.length || rest_is_field_included(f, fields));
	const can_edit = await can_post(wp, post, 'edit');
	const protected_ok = !post.post_password || (ctx === 'edit' && can_edit);
	const terms = await post_terms(wp, post.ID);
	const d: Record<string, unknown> = {};
	if (want('id')) d.id = post.ID;
	if (want('date')) d.date = mysql_to_rfc3339(post.post_date);
	if (want('date_gmt')) d.date_gmt = mysql_to_rfc3339(post.post_date_gmt === ZERO ? post.post_date : post.post_date_gmt);
	if (want('guid')) d.guid = { rendered: post.guid, raw: post.guid };
	if (want('modified')) d.modified = mysql_to_rfc3339(post.post_modified);
	if (want('modified_gmt')) d.modified_gmt = mysql_to_rfc3339(post.post_modified_gmt === ZERO ? post.post_modified : post.post_modified_gmt);
	if (want('password')) d.password = post.post_password;
	if (want('slug')) d.slug = post.post_name;
	if (want('status')) d.status = post.post_status;
	if (want('type')) d.type = post.post_type;
	if (want('link')) d.link = post.post_type === 'attachment' ? await get_attachment_link(wp, post) : get_permalink(wp, post);
	if (want('title')) d.title = { raw: post.post_title, rendered: post.post_title };
	if (want('content')) d.content = { raw: post.post_content, rendered: protected_ok ? await rendered_content(wp, post) : '', protected: !!post.post_password, block_version: block_version(post.post_content) };
	if (want('excerpt')) d.excerpt = { raw: post.post_excerpt, rendered: protected_ok ? await rendered_excerpt(wp, post) : '', protected: !!post.post_password };
	if (want('author')) d.author = Number(post.post_author);
	if (want('featured_media')) d.featured_media = Number(await get_post_meta(wp, post.ID, '_thumbnail_id')) || 0;
	if (want('parent')) d.parent = Number(post.post_parent);
	if (want('menu_order')) d.menu_order = Number(post.menu_order);
	if (want('comment_status')) d.comment_status = post.comment_status;
	if (want('ping_status')) d.ping_status = post.ping_status;
	if (want('sticky')) d.sticky = await is_sticky(wp, post.ID);
	if (want('template')) d.template = await get_page_template_slug(wp, post.ID);
	if (want('format')) d.format = 'standard';
	if (want('meta')) {
		const meta: Record<string, unknown> = {};
		for (const [key, def] of Object.entries((schema.properties!.meta as { properties?: Record<string, { default?: unknown }> }).properties ?? {})) {
			const v = await get_post_meta(wp, post.ID, key);
			meta[key] = v === '' ? def.default ?? '' : v;
		}
		d.meta = Object.keys(meta).length ? meta : []; // an empty PHP array
	}
	for (const [rest_base, tax] of Object.entries(TYPES[base].taxonomies)) {
		if (want(rest_base)) d[rest_base] = terms.filter(t => t.taxonomy === tax).map(t => t.term_id); // get_the_terms(): by name
	}
	if (want('permalink_template') || want('generated_slug')) {
		const [template, slug] = post.post_type === 'attachment' ? [await get_attachment_link(wp, post, true), post.post_name] : await get_sample_permalink(wp, post);
		if (want('permalink_template')) d.permalink_template = template;
		if (want('generated_slug')) d.generated_slug = slug;
	}
	const thumbnail = Number(await get_post_meta(wp, post.ID, '_thumbnail_id')) || 0;
	if (want('class_list')) d.class_list = get_post_class(post, terms, wp.url.pathname.startsWith('/wp-admin/'), { has_thumbnail: !!thumbnail }); // is_admin(): preloaded by an admin page
	filter_response_by_context(d, ctx, schema);

	const res = rest_ensure_response(d);
	if (fields.length && !fields.includes('_links')) return res;
	const self = rest_url(wp, `wp/v2/${base}/${post.ID}`);
	const links: Record<string, Link[]> = {
		self: [{ href: self }],
		collection: [{ href: rest_url(wp, `wp/v2/${base}`) }],
		about: [{ href: rest_url(wp, `wp/v2/types/${post.post_type}`) }],
	};
	const content_type = post.post_type === 'post' || post.post_type === 'page' || post.post_type === 'attachment';
	if ((content_type || post.post_type === 'wp_block') && post.post_author) links.author = [{ embeddable: true, href: rest_url(wp, `wp/v2/users/${post.post_author}`) }];
	if (content_type) links.replies = [{ embeddable: true, href: rest_url(wp, `wp/v2/comments?post=${post.ID}`) }];
	if ((content_type && post.post_type !== 'attachment') || post.post_type === 'wp_block' || post.post_type === 'wp_navigation') {
		const rev = await wp_get_latest_revision_id_and_total_count(wp, post.ID);
		links['version-history'] = [{ count: rev.count, href: rest_url(wp, `wp/v2/${base}/${post.ID}/revisions`) }];
		if (rev.count) links['predecessor-version'] = [{ id: rev.latest_id, href: rest_url(wp, `wp/v2/${base}/${post.ID}/revisions/${rev.latest_id}`) }];
	}
	if (post.post_type === 'page' && post.post_parent) links.up = [{ embeddable: true, href: rest_url(wp, `wp/v2/pages/${post.post_parent}`) }];
	if (thumbnail) {
		const media = await get_post(wp, thumbnail);
		// get_post_status(): an attachment inherits (an unattached one is published); read_post for the rest.
		if (media && (['publish', 'inherit'].includes(media.post_status) || (await current_user_can(wp, 'read_private_posts')))) links['https://api.w.org/featuredmedia'] = [{ embeddable: true, href: rest_url(wp, `wp/v2/media/${thumbnail}`) }];
	}
	if (post.post_type !== 'attachment') links['https://api.w.org/attachment'] = [{ href: rest_url(wp, `wp/v2/media?parent=${post.ID}`) }];
	const taxes = { post: ['category', 'post_tag'], page: [], wp_block: ['wp_pattern_category'] }[post.post_type] ?? [];
	if (taxes.length) {
		links['https://api.w.org/term'] = taxes.map(tax => ({ taxonomy: tax, embeddable: true, href: rest_url(wp, `wp/v2/${{ category: 'categories', post_tag: 'tags' }[tax] ?? tax}?post=${post.ID}`) }));
	}
	if (ctx === 'edit') {
		const rels: string[] = [];
		const can = (cap: string) => current_user_can(wp, cap);
		const plural = post.post_type === 'page' ? 'pages' : 'posts';
		// A menu's capabilities are all edit_theme_options (register_post_type( 'wp_navigation' )).
		const nav = post.post_type === 'wp_navigation';
		if (post.post_type !== 'attachment' && (await can(nav ? 'edit_theme_options' : `publish_${plural}`))) rels.push('publish');
		if (await can('unfiltered_html')) rels.push('unfiltered-html');
		if (post.post_type === 'post' && (await can('edit_others_posts')) && (await can('publish_posts'))) rels.push('sticky');
		if (!nav && (await can(`edit_others_${plural}`))) rels.push('assign-author');
		if (post.post_type !== 'attachment' && post.post_status !== 'trash' && (await can_post(wp, post, 'delete'))) rels.push('trash');
		if (post.post_type === 'page' && post.post_status === 'publish' && (await can('manage_options'))
			&& Number(wp.options.get('page_on_front')) !== post.ID && Number(wp.options.get('page_for_posts')) !== post.ID) rels.push('set-homepage', 'set-posts-page');
		for (const tax of taxes) {
			const tb = { category: 'categories', post_tag: 'tags' }[tax] ?? tax;
			if (await can(tax === 'category' ? 'manage_categories' : 'edit_posts')) rels.push(`create-${tb}`);
			if (await can('edit_posts')) rels.push(`assign-${tb}`);
		}
		for (const rel of rels) links[`https://api.w.org/action-${rel}`] = [{ href: self }];
	}
	res.links = links;
	return res;
}

async function get_item(wp: WP, req: WP_REST_Request): Promise<WP_REST_Response> {
	const post = (await get_post_checked(wp, req)) as Post;
	const res = await prepare_item_for_response(wp, post, context(req), wp_parse_list(req.params._fields));
	// is_post_type_viewable(): posts, pages and attachments.
	if (['post', 'page', 'attachment'].includes(post.post_type)) res.headers.Link = `<${get_permalink(wp, post)}>; rel="alternate"; type=text/html`;
	return res;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::get_items 7.2
// The params the editors send: page, per_page, search, include, exclude, author, status, orderby, order, slug, terms.
async function get_items(wp: WP, req: WP_REST_Request): Promise<WP_REST_Response> {
	const p = req.params;
	const { type, taxonomies } = TYPES[str(p.base)];
	const per_page = Math.min(100, Math.max(1, Number(p.per_page) || 10));
	const page = Math.max(1, Number(p.page) || 1);
	const where = ['post_type = ?'], args: (string | number)[] = [type];
	const statuses = wp_parse_list(p.status ?? 'publish');
	for (const s of statuses) {
		if (s !== 'publish' && !(await current_user_can(wp, s === 'private' ? 'read_private_posts' : 'edit_posts')))
			return rest_error('rest_invalid_param', 'Invalid parameter(s): status', 400, { params: { status: 'Status is forbidden.' } });
	}
	if (!statuses.includes('any')) { where.push(`post_status IN (${statuses.map(() => '?').join(',')})`); args.push(...statuses); }
	else where.push("post_status NOT IN ('trash', 'auto-draft', 'inherit')");
	const include = wp_parse_id_list(p.include), exclude = wp_parse_id_list(p.exclude), author = wp_parse_id_list(p.author);
	if (include.length) { where.push(`ID IN (${include.map(() => '?').join(',')})`); args.push(...include); }
	if (exclude.length) { where.push(`ID NOT IN (${exclude.map(() => '?').join(',')})`); args.push(...exclude); }
	if (author.length) { where.push(`post_author IN (${author.map(() => '?').join(',')})`); args.push(...author); }
	if (p.slug !== undefined) { const slugs = wp_parse_list(p.slug); where.push(`post_name IN (${slugs.map(() => '?').join(',')})`); args.push(...slugs); }
	if (str(p.search)) { where.push('(post_title LIKE ? OR post_excerpt LIKE ? OR post_content LIKE ?)'); const s = `%${str(p.search)}%`; args.push(s, s, s); }
	for (const [rest_base, tax] of Object.entries(taxonomies)) {
		const ids = wp_parse_id_list(p[rest_base]);
		if (!ids.length) continue;
		where.push(`ID IN (SELECT r.object_id FROM wp_term_relationships r JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id WHERE tt.taxonomy = ? AND tt.term_id IN (${ids.map(() => '?').join(',')}))`);
		args.push(tax, ...ids);
	}
	const orderby = { date: 'post_date', id: 'ID', title: 'post_title', slug: 'post_name', modified: 'post_modified', menu_order: 'menu_order', include: 'ID' }[str(p.orderby) || 'date'] ?? 'post_date';
	const order = str(p.order).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
	const total = (await wp.db.prepare(`SELECT COUNT(*) n FROM wp_posts WHERE ${where.join(' AND ')}`).bind(...args).first<{ n: number }>())!.n;
	const rows = (await wp.db.prepare(`SELECT * FROM wp_posts WHERE ${where.join(' AND ')} ORDER BY ${orderby} ${order}, ID ${order} LIMIT ? OFFSET ?`).bind(...args, per_page, (page - 1) * per_page).all<Post>()).results;
	// ignore_sticky=false (the Query Loop's "include sticky posts"): on the first page of a plain query, sticky
	// posts come first, fetched when they are not among the results (WP_Query::get_posts on is_home).
	const terms_filtered = Object.keys(taxonomies).some(b => wp_parse_id_list(p[b]).length);
	if (type === 'post' && p.ignore_sticky !== undefined && ['false', '0', ''].includes(String(p.ignore_sticky)) && page <= 1 && !include.length && !author.length
		&& !str(p.search) && p.slug === undefined && p.sticky === undefined && !terms_filtered) {
		let stickies = (Object.values((maybe_unserialize(wp.options.get('sticky_posts') ?? 'a:0:{}') as Record<string, number>) ?? {})).map(Number);
		let offset = 0;
		for (let i = 0; i < rows.length; i++) {
			if (!stickies.includes(rows[i].ID)) continue;
			const [sp] = rows.splice(i, 1);
			rows.splice(offset++, 0, sp);
			stickies = stickies.filter(id => id !== sp.ID);
		}
		stickies = stickies.filter(id => !exclude.includes(id));
		if (stickies.length) {
			const { results } = await wp.db.prepare(`SELECT * FROM wp_posts WHERE ID IN (${stickies.join(',')}) AND post_type = 'post' AND post_status = 'publish' ORDER BY post_date DESC`).all<Post>();
			for (const sp of results) rows.splice(offset++, 0, sp);
		}
	}
	const items: WP_REST_Response[] = [];
	for (const post of rows) if (await check_read_permission(wp, post)) items.push(await prepare_item_for_response(wp, post, context(req), wp_parse_list(p._fields)));
	const pages = Math.ceil(total / per_page);
	const link = collection_links(wp, `wp/v2/${str(p.base)}`, req.query, page, pages);
	return rest_ensure_response(items, { 'X-WP-Total': total, 'X-WP-TotalPages': pages, ...(link ? { Link: link } : {}) });
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::prepare_item_for_database 7.2
// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::handle_status_param 7.2
async function prepare_item_for_database(wp: WP, req: WP_REST_Request, post: Post): Promise<PostUpdate | WP_REST_Response> {
	const p = req.params, out: PostUpdate = {};
	const raw = (v: PhpValue | undefined) => (typeof v === 'string' ? v : v && typeof v === 'object' && 'raw' in v ? str((v as Record<string, PhpValue>).raw) : undefined);
	if (req.has('title')) out.post_title = raw(p.title);
	if (req.has('content')) out.post_content = raw(p.content);
	if (req.has('excerpt')) out.post_excerpt = raw(p.excerpt);
	if (req.has('status') && p.status !== post.post_status) {
		const s = str(p.status);
		if (['publish', 'future', 'private'].includes(s) && !(await current_user_can(wp, post.post_type === 'page' ? 'publish_pages' : 'publish_posts')))
			return rest_error('rest_cannot_publish', s === 'private' ? 'Sorry, you are not allowed to create private posts in this post type.' : 'Sorry, you are not allowed to publish posts in this post type.', rest_authorization_required_code(wp));
		out.post_status = ['draft', 'pending', 'private', 'publish', 'future', 'trash'].includes(s) ? s : 'draft';
	}
	if (p.date) {
		const d = rest_get_date_with_gmt(str(p.date));
		if (d && d[0] !== post.post_date) { [out.post_date, out.post_date_gmt] = d; out.edit_date = true; }
	} else if (p.date_gmt) {
		const d = rest_get_date_with_gmt(str(p.date_gmt), true);
		if (d && d[1] !== post.post_date_gmt) { [out.post_date, out.post_date_gmt] = d; out.edit_date = true; }
	}
	if ((req.has('date') && p.date === null) || (req.has('date_gmt') && p.date_gmt === null)) { out.post_date = ZERO; out.post_date_gmt = ZERO; }
	if (req.has('slug')) out.post_name = str(p.slug);
	if (p.author) out.post_author = Number(p.author);
	if (req.has('password')) {
		out.post_password = str(p.password);
		if (out.post_password && p.sticky) return rest_error('rest_invalid_field', 'A post can not be sticky and have a password.', 400);
		if (out.post_password && (await is_sticky(wp, post.ID))) return rest_error('rest_invalid_field', 'A sticky post can not be password protected.', 400);
	}
	if (p.sticky && post.post_password && !req.has('password')) return rest_error('rest_invalid_field', 'A password protected post can not be set to sticky.', 400);
	if (req.has('parent')) out.post_parent = Number(p.parent) || 0;
	if (req.has('menu_order')) out.menu_order = Number(p.menu_order) || 0;
	if (p.comment_status) out.comment_status = str(p.comment_status);
	if (p.ping_status) out.ping_status = str(p.ping_status);
	return out;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::update_item 7.2
async function update_item(wp: WP, req: WP_REST_Request): Promise<WP_REST_Response> {
	const post = (await get_post_checked(wp, req)) as Post;
	const data = await prepare_item_for_database(wp, req, post);
	if ('status' in data && typeof data.status === 'number') return data as WP_REST_Response;
	const update = data as PostUpdate;
	after_hooks_deferred.set(wp, post.ID); // wp_update_post( …, true, false ): the after-insert hooks at the end
	try {
	await wp_update_post(wp, post.ID, update);
	const p = req.params;
	if (p.featured_media !== undefined) {
		const m = Number(p.featured_media);
		if (m) await update_post_meta(wp, post.ID, '_thumbnail_id', m);
		else await wp.db.prepare("DELETE FROM wp_postmeta WHERE post_id = ? AND meta_key = '_thumbnail_id'").bind(post.ID).run();
	}
	if (req.has('sticky') && post.post_type === 'post') await (p.sticky ? stick_post(wp, post.ID) : unstick_post(wp, post.ID));
	if (req.has('template')) await wp_update_post(wp, post.ID, { page_template: str(p.template) });
	const { taxonomies } = TYPES[base_of(post.post_type)];
	if (req.has('categories') && taxonomies.categories) await wp_set_post_terms(wp, post.ID, 'category', wp_parse_id_list(p.categories));
	if (req.has('tags') && taxonomies.tags) await wp_set_post_terms(wp, post.ID, 'post_tag', wp_parse_id_list(p.tags), true);
	// rest_insert_{$this->post_type}: the post as saved, before its meta is written
	const { apply_filters, do_action } = await import('../../plugin');
	await do_action(wp, `rest_insert_${post.post_type}`, await get_post(wp, post.ID), req, false);
	if (p.meta && typeof p.meta === 'object') {
		for (const [k, v] of Object.entries(p.meta)) {
			// WP_REST_Meta_Fields::update_value: null resets (deletes) the field; any other value, '' too, is stored
			if (v === null) await wp.db.prepare('DELETE FROM wp_postmeta WHERE post_id = ? AND meta_key = ?').bind(post.ID, k).run();
			// update_metadata(): the update_post_metadata filter can answer instead (a theme's, during a REST update)
			else if ((await apply_filters(wp, 'update_post_metadata', null, post.ID, k, v)) !== null) continue;
			else await update_post_meta(wp, post.ID, k, v);
		}
	}
	// @ports wp-admin/includes/post.php edit_post 7.2 (who edited last, for the lock and the revisions screen)
	if (inserting.get(wp) !== post.ID) await update_post_meta(wp, post.ID, '_edit_last', wp.user!.ID); // (not for a post REST creates)
	} finally { after_hooks_deferred.delete(wp); }
	// wp_after_insert_post( $post, true, $post_before ): wp_save_post_revision_on_insert, an update (a post REST creates has none)
	if (inserting.get(wp) !== post.ID && post_type_supports_revisions(wp, post.post_type)) await wp_save_post_revision(wp, post.ID);
	return prepare_item_for_response(wp, (await get_post(wp, post.ID))!, 'edit');
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::delete_item 7.2
async function delete_item(wp: WP, req: WP_REST_Request): Promise<WP_REST_Response> {
	const post = (await get_post_checked(wp, req)) as Post;
	if (req.params.force && req.params.force !== 'false') {
		const previous = await prepare_item_for_response(wp, post, 'edit');
		await wp_delete_post(wp, post.ID);
		return rest_ensure_response({ deleted: true, previous: previous.data });
	}
	if (post.post_status === 'trash') return rest_error('rest_already_trashed', 'The post has already been deleted.', 410);
	await wp_trash_post(wp, post.ID);
	return prepare_item_for_response(wp, (await get_post(wp, post.ID))!, 'edit');
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::create_item 7.2 (a draft, then the update rules)
async function create_item(wp: WP, req: WP_REST_Request): Promise<WP_REST_Response> {
	if (!(await current_user_can(wp, 'edit_posts'))) return rest_error('rest_cannot_create', 'Sorry, you are not allowed to create posts as this user.', rest_authorization_required_code(wp));
	const type = TYPES[str(req.params.base)].type, now = current_time_mysql();
	const res = await wp.db.prepare(`INSERT INTO wp_posts (post_author, post_date, post_date_gmt, post_title, post_status, post_type, post_modified, post_modified_gmt, comment_status, ping_status)
		VALUES (?, ?, ?, '', 'draft', ?, ?, ?, 'closed', 'closed')`).bind(wp.user!.ID, now, ZERO, type, now, now).run();
	const id = res.meta.last_row_id;
	await wp.db.prepare('UPDATE wp_posts SET guid = ? WHERE ID = ?').bind(`${wp.siteurl}/?p=${id}`, id).run();
	req.params.id = String(id);
	inserting.set(wp, id);
	let out: WP_REST_Response;
	try { out = await update_item(wp, req); } finally { inserting.delete(wp); }
	if ((out.status ?? 200) < 300) {
		// wp_insert_post(): a new post's modified time is its date, and its guid the permalink it has once inserted (with its
		// final status: a published page's pretty URL); the draft row made here took ?p= first. (Blocks and navigation keep
		// ?p=, what get_permalink gives them.)
		const made = (await get_post(wp, id))!;
		const guid = type === 'post' || type === 'page' ? get_permalink(wp, made) : made.guid;
		await wp.db.prepare('UPDATE wp_posts SET post_modified = post_date, post_modified_gmt = post_date_gmt, guid = ? WHERE ID = ?').bind(guid, id).run();
		if (made.post_date_gmt === ZERO) await wp.db.prepare('UPDATE wp_posts SET post_modified_gmt = ? WHERE ID = ?').bind(made.post_modified_gmt, id).run();
		out = await prepare_item_for_response(wp, (await get_post(wp, id))!, 'edit');
	}
	out.status = 201;
	out.headers.Location = rest_url(wp, `wp/v2/${str(req.params.base)}/${id}`);
	return out;
}

export const routes = [
	route('/wp/v2/(?P<base>posts|pages|blocks|navigation)',
		{ methods: READABLE, callback: get_items, permission: get_items_permissions_check },
		{ methods: CREATABLE, callback: create_item }),
	route('/wp/v2/(?P<base>posts|pages|blocks|navigation)/(?P<id>[\\d]+)',
		{ methods: READABLE, callback: get_item, permission: get_item_permissions_check },
		{ methods: EDITABLE, callback: update_item, permission: update_item_permissions_check },
		{ methods: DELETABLE, callback: delete_item, permission: delete_item_permissions_check }),
];
export { get_post_checked, check_read_permission };
