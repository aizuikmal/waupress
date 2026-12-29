// ← wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php
// /wp/v2/<rest_base> for every post type this controller serves (create_initial_rest_routes): /wp/v2/posts, /wp/v2/pages,
// /wp/v2/blocks (user patterns), /wp/v2/navigation (menus), and the active theme's types shown in REST (Divi's /wp/v2/project).
// The fields a type has, and which context shows each, come from the schema WordPress publishes (OPTIONS, see registered.json
// and themes.json); a type with no published schema gets get_item_schema's fields (get_type_item_schema).
import { maybe_unserialize } from '../../../php';
import type { PhpValue } from '../../../php';
import type { WP } from '../../../wp-settings';
import { get_sample_permalink } from '../../../wp-admin/includes/post';
import { can_post, current_user_can } from '../../capabilities';
import type { Post } from '../../class-wp-query';
import { current_time_mysql } from '../../functions';
import { get_default_comment_status } from '../../comment';
import { get_attachment_link, get_permalink } from '../../link-template';
import {
	after_hooks_deferred, get_page_template_slug, get_post, get_post_meta, get_post_type_object, inserting, is_post_type_viewable, is_sticky, post_type_supports,
	post_type_supports_revisions, stick_post, theme_post_types, unstick_post, update_post_meta, wp_save_post_revision,
	wp_delete_post, wp_get_latest_revision_id_and_total_count, wp_set_post_terms, wp_trash_post, wp_update_post, type PostUpdate, type PostTypeFull,
} from '../../post';
import { apply_the_content, block_version, get_post_class, get_the_excerpt, wpautop } from '../../post-template';
import { wptexturize } from '../../formatting';
import {
	collection_links, filter_response_by_context, get_item_schema, get_theme_item_schema, rest_authorization_required_code, rest_ensure_response, rest_error,
	rest_get_date_with_gmt, rest_get_route_for_post_type_items, rest_get_route_for_taxonomy_items, rest_is_field_included, rest_url, mysql_to_rfc3339, wp_parse_id_list, wp_parse_list,
	CORE_REST_TAXONOMIES, type Link, type Schema, type WP_REST_Request, type WP_REST_Response,
} from '../../rest-api';
import { get_object_taxonomies, get_taxonomy, wp_set_object_terms, type Term } from '../../taxonomy';
import { CREATABLE, DELETABLE, EDITABLE, READABLE, route } from '../../rest-api';

// @ports wp-includes/rest-api.php create_initial_rest_routes 7.2 (the post types: a WP_REST_Posts_Controller for each type shown
// in REST whose controller it is)
// rest_base -> post type, for this request: WordPress's posts, pages, blocks (WP_REST_Blocks_Controller, a subclass) and menus
// (create_initial_post_types), then the active theme's types shown in REST. Media has its own routes
// (class-wp-rest-attachments-controller.ts); templates, template parts and global styles their own controllers.
function rest_post_types(wp: WP): Record<string, string> {
	const types: Record<string, string> = { posts: 'post', pages: 'page', blocks: 'wp_block', navigation: 'wp_navigation' };
	for (const t of theme_post_types(wp)) {
		if (!t.show_in_rest) continue;
		// WP_Post_Type::get_rest_controller(): the type's rest_controller_class, in its rest_namespace
		if ((t.rest_controller_class ?? 'WP_REST_Posts_Controller') !== 'WP_REST_Posts_Controller') throw new Error(`rest_controller_class ${t.rest_controller_class} (post type ${t.name}) is not ported yet`);
		if ((t.rest_namespace ?? 'wp/v2') !== 'wp/v2') throw new Error(`rest_namespace ${t.rest_namespace} (post type ${t.name}) is not ported yet`);
		// WP_REST_Posts_Controller::__construct: $this->rest_base = ! empty( $obj->rest_base ) ? $obj->rest_base : $obj->name
		types[t.rest_base || t.name] = t.name;
	}
	return types;
}
const type_of = (wp: WP, base: string): string | undefined => rest_post_types(wp)[base];
// rest_get_route_for_post_type_items( $post_type ) without its namespace: the type's rest_base (posts when it has none).
const base_of = (wp: WP, type: string) => rest_get_route_for_post_type_items(wp, type).replace(/^\/wp\/v2\//, '') || 'posts';

// $post_type_obj->cap: WordPress's own types not in get_post_type_object yet (create_initial_post_types' capabilities), else the
// type object's (capability_type post or page for post, page, attachment and a theme's types).
type Caps = PostTypeFull['cap'];
function post_type_caps(wp: WP, type: string): Caps {
	// A menu's capabilities are all edit_theme_options (register_post_type( 'wp_navigation' )).
	if (type === 'wp_navigation') return { edit_posts: 'edit_theme_options', edit_others_posts: 'edit_theme_options', delete_posts: 'edit_theme_options', publish_posts: 'edit_theme_options', create_posts: 'edit_theme_options', read_private_posts: 'edit_theme_options' };
	// wp_block: create_posts is publish_posts; publish_posts (capability_type 'block': publish_blocks in WordPress) as served so far.
	if (type === 'wp_block') return { edit_posts: 'edit_posts', edit_others_posts: 'edit_others_posts', delete_posts: 'delete_posts', publish_posts: 'publish_posts', create_posts: 'publish_posts', read_private_posts: 'read_private_posts' };
	return get_post_type_object(wp, type)?.cap
		?? { edit_posts: 'edit_posts', edit_others_posts: 'edit_others_posts', delete_posts: 'delete_posts', publish_posts: 'publish_posts', create_posts: 'edit_posts', read_private_posts: 'read_private_posts' };
}

// post_type_supports() for WordPress's own types not in get_post_type_object yet (create_initial_post_types' supports).
const CORE_SUPPORTS: Record<string, string[]> = {
	attachment: ['title', 'author', 'comments'],
	wp_block: ['title', 'excerpt', 'editor', 'revisions', 'custom-fields', 'author'],
	wp_navigation: ['title', 'editor', 'revisions'],
};
const supports = (wp: WP, type: string, feature: string) => CORE_SUPPORTS[type]?.includes(feature) ?? post_type_supports(wp, type, feature);

// wp_list_filter( get_object_taxonomies( $this->post_type, 'objects' ), array( 'show_in_rest' => true ) ), keyed by
// rest_base ( ! empty( $taxonomy->rest_base ) ? $taxonomy->rest_base : $taxonomy->name ) -> taxonomy.
function rest_taxonomies(wp: WP, post_type: string): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [name, t] of Object.entries(CORE_REST_TAXONOMIES)) if (t.object_type.includes(post_type)) out[t.rest_base] = name;
	for (const name of get_object_taxonomies(wp, post_type)) {
		const tax = get_taxonomy(wp, name)!;
		if (tax.show_in_rest) out[tax.rest_base || tax.name] = name;
	}
	return out;
}
// $tax->cap: wp_pattern_category has WordPress's default term capabilities, as get_taxonomy gives.
const taxonomy_caps = (wp: WP, name: string) => get_taxonomy(wp, name)?.cap ?? { manage_terms: 'manage_categories', edit_terms: 'manage_categories', delete_terms: 'manage_categories', assign_terms: 'edit_posts' };
const is_taxonomy_hierarchical = (wp: WP, name: string) => CORE_REST_TAXONOMIES[name]?.hierarchical ?? !!get_taxonomy(wp, name)?.hierarchical;

// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::get_item_schema 7.2
// The schema WordPress publishes for the type (the active theme's, else core's: registered.json). A type with none dumped (a
// theme's type, before `npm run upstream theme-rest` lists it) gets the properties get_item_schema gives it: the base ones,
// permalink_template, generated_slug and class_list when viewable and public, parent when hierarchical, then by its supports,
// template and its taxonomies; each defined as in the posts (or pages) schema, which is the same definition.
function get_type_item_schema(wp: WP, post_type: string, base: string): Schema {
	const dumped = get_theme_item_schema(wp, `/wp/v2/${base}`) ?? get_item_schema(`/wp/v2/${base}`); // the active theme's additions (its post meta)
	if (dumped) return dumped;
	const posts = get_theme_item_schema(wp, '/wp/v2/posts')!, pages = get_theme_item_schema(wp, '/wp/v2/pages')!;
	const def = (name: string) => posts.properties?.[name] ?? pages.properties![name];
	const post_type_obj = get_post_type_object(wp, post_type);
	if (!post_type_obj) throw new Error(`get_item_schema for post type ${post_type} is not ported yet`);
	const properties: Record<string, Schema> = {};
	for (const name of ['date', 'date_gmt', 'guid', 'id', 'link', 'modified', 'modified_gmt', 'slug', 'status', 'type', 'password']) properties[name] = def(name);
	if (is_post_type_viewable(wp, post_type) && post_type_obj.public) for (const name of ['permalink_template', 'generated_slug', 'class_list']) properties[name] = def(name);
	if (post_type_obj.hierarchical) properties.parent = def('parent');
	const post_type_attributes: Record<string, string[]> = {
		title: ['title'], editor: ['content'], author: ['author'], excerpt: ['excerpt'], thumbnail: ['featured_media'], comments: ['comment_status', 'ping_status'],
		revisions: [], 'page-attributes': ['menu_order'], 'post-formats': ['format'], 'custom-fields': ['meta'],
	};
	for (const [attribute, names] of Object.entries(post_type_attributes)) {
		if (!post_type_supports(wp, post_type, attribute)) continue;
		for (const name of names) properties[name] = def(name);
	}
	if (post_type === 'post') properties.sticky = def('sticky');
	properties.template = def('template');
	for (const [tax_base, tax] of Object.entries(rest_taxonomies(wp, post_type))) {
		properties[tax_base] = { description: `The terms assigned to the post in the ${tax} taxonomy.`, type: 'array', items: { type: 'integer' }, context: ['view', 'edit'] };
	}
	return { ...posts, title: post_type, properties };
}

const ZERO = '0000-00-00 00:00:00';
const str = (v: PhpValue | undefined) => (v === undefined || v === null ? '' : typeof v === 'object' ? '' : String(v));
const context = (req: WP_REST_Request) => str(req.params.context) || 'view';

// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::get_post 7.2
async function get_post_checked(wp: WP, req: WP_REST_Request): Promise<Post | WP_REST_Response> {
	const id = Number(req.params.id);
	const post = id > 0 ? await get_post(wp, id) : null;
	if (!post || post.post_type !== type_of(wp, str(req.params.base))) return rest_error('rest_post_invalid_id', 'Invalid post ID.', 404);
	return post;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::check_read_permission 7.2
async function check_read_permission(wp: WP, post: Post): Promise<boolean> {
	if (post.post_status === 'publish') return true;
	if (post.post_status === 'private') return post.post_author === wp.user?.ID || current_user_can(wp, post_type_caps(wp, post.post_type).read_private_posts);
	if (post.post_status === 'inherit' && post.post_parent) { const parent = await get_post(wp, post.post_parent); return !!parent && check_read_permission(wp, parent); }
	return can_post(wp, post, 'edit');
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::get_items_permissions_check 7.2
const get_items_permissions_check = async (wp: WP, req: WP_REST_Request) =>
	context(req) === 'edit' && !(await current_user_can(wp, post_type_caps(wp, type_of(wp, str(req.params.base))!).edit_posts))
		? rest_error('rest_forbidden_context', 'Sorry, you are not allowed to edit posts in this post type.', rest_authorization_required_code(wp)) : true as const;

async function get_item_permissions_check(wp: WP, req: WP_REST_Request) {
	const post = await get_post_checked(wp, req);
	if ('status' in post) return post;
	if (context(req) === 'edit' && !(await can_post(wp, post, 'edit'))) return rest_error('rest_forbidden_context', 'Sorry, you are not allowed to edit this post.', rest_authorization_required_code(wp));
	if (!(await check_read_permission(wp, post))) return rest_error('rest_forbidden', 'Sorry, you are not allowed to do that.', rest_authorization_required_code(wp));
	return true as const;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::update_item_permissions_check 7.2
async function update_item_permissions_check(wp: WP, req: WP_REST_Request) {
	const post = await get_post_checked(wp, req);
	if ('status' in post) return post;
	const cap = post_type_caps(wp, post.post_type);
	if (!(await can_post(wp, post, 'edit'))) return rest_error('rest_cannot_edit', 'Sorry, you are not allowed to edit this post.', rest_authorization_required_code(wp));
	const author = Number(req.params.author) || 0;
	if (author && author !== wp.user?.ID && !(await current_user_can(wp, cap.edit_others_posts))) return rest_error('rest_cannot_edit_others', 'Sorry, you are not allowed to update posts as this user.', rest_authorization_required_code(wp));
	if (req.has('sticky') && (await is_sticky(wp, post.ID)) !== !!req.params.sticky && !((await current_user_can(wp, cap.edit_others_posts)) && (await current_user_can(wp, cap.publish_posts))))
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
	const base = base_of(wp, post.post_type);
	const schema = get_type_item_schema(wp, post.post_type, base);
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
	for (const [rest_base, tax] of Object.entries(rest_taxonomies(wp, post.post_type))) {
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
	const builtin = post.post_type === 'post' || post.post_type === 'page';
	if ((builtin || supports(wp, post.post_type, 'author')) && post.post_author) links.author = [{ embeddable: true, href: rest_url(wp, `wp/v2/users/${post.post_author}`) }];
	if (builtin || supports(wp, post.post_type, 'comments')) links.replies = [{ embeddable: true, href: rest_url(wp, `wp/v2/comments?post=${post.ID}`) }];
	if (builtin || supports(wp, post.post_type, 'revisions')) {
		const rev = await wp_get_latest_revision_id_and_total_count(wp, post.ID);
		links['version-history'] = [{ count: rev.count, href: rest_url(wp, `wp/v2/${base}/${post.ID}/revisions`) }];
		if (rev.count) links['predecessor-version'] = [{ id: rev.latest_id, href: rest_url(wp, `wp/v2/${base}/${post.ID}/revisions/${rev.latest_id}`) }];
	}
	// $post_type_obj->hierarchical (pages and a theme's hierarchical types; WordPress's other types are not)
	if (get_post_type_object(wp, post.post_type)?.hierarchical && post.post_parent) {
		const parent = await get_post(wp, post.post_parent); // rest_get_route_for_post( $post->post_parent )
		if (parent) links.up = [{ embeddable: true, href: rest_url(wp, `wp/v2/${base_of(wp, parent.post_type)}/${post.post_parent}`) }];
	}
	if (thumbnail) {
		const media = await get_post(wp, thumbnail);
		// get_post_status(): an attachment inherits (an unattached one is published); read_post for the rest.
		if (media && (['publish', 'inherit'].includes(media.post_status) || (await current_user_can(wp, 'read_private_posts')))) links['https://api.w.org/featuredmedia'] = [{ embeddable: true, href: rest_url(wp, `wp/v2/media/${thumbnail}`) }];
	}
	if (post.post_type !== 'attachment') links['https://api.w.org/attachment'] = [{ href: rest_url(wp, `wp/v2/media?parent=${post.ID}`) }];
	// get_object_taxonomies( $post->post_type ), skipping those with no REST route (not shown in REST)
	const term_links: Link[] = [];
	for (const tax of [...Object.keys(CORE_REST_TAXONOMIES).filter(n => CORE_REST_TAXONOMIES[n].object_type.includes(post.post_type)), ...get_object_taxonomies(wp, post.post_type)]) {
		const taxonomy_route = rest_get_route_for_taxonomy_items(wp, tax);
		if (!taxonomy_route) continue;
		term_links.push({ taxonomy: tax, embeddable: true, href: rest_url(wp, `${taxonomy_route}?post=${post.ID}`) });
	}
	if (term_links.length) links['https://api.w.org/term'] = term_links;
	if (ctx === 'edit') {
		const rels: string[] = [];
		const can = (cap: string) => current_user_can(wp, cap);
		const cap = post_type_caps(wp, post.post_type);
		if (post.post_type !== 'attachment' && (await can(cap.publish_posts))) rels.push('publish');
		if (await can('unfiltered_html')) rels.push('unfiltered-html');
		if (post.post_type === 'post' && (await can(cap.edit_others_posts)) && (await can(cap.publish_posts))) rels.push('sticky');
		if (supports(wp, post.post_type, 'author') && (await can(cap.edit_others_posts))) rels.push('assign-author');
		if (post.post_type !== 'attachment' && post.post_status !== 'trash' && (await can_post(wp, post, 'delete'))) rels.push('trash');
		if (post.post_type === 'page' && post.post_status === 'publish' && (await can('manage_options'))
			&& Number(wp.options.get('page_on_front')) !== post.ID && Number(wp.options.get('page_for_posts')) !== post.ID) rels.push('set-homepage', 'set-posts-page');
		for (const [tax_base, tax] of Object.entries(rest_taxonomies(wp, post.post_type))) {
			const tax_cap = taxonomy_caps(wp, tax);
			if (await can(is_taxonomy_hierarchical(wp, tax) ? tax_cap.edit_terms : tax_cap.assign_terms)) rels.push(`create-${tax_base}`);
			if (await can(tax_cap.assign_terms)) rels.push(`assign-${tax_base}`);
		}
		for (const rel of rels) links[`https://api.w.org/action-${rel}`] = [{ href: self }];
	}
	res.links = links;
	return res;
}

async function get_item(wp: WP, req: WP_REST_Request): Promise<WP_REST_Response> {
	const post = (await get_post_checked(wp, req)) as Post;
	const res = await prepare_item_for_response(wp, post, context(req), wp_parse_list(req.params._fields));
	// is_post_type_viewable(): posts, pages, attachments and a theme's publicly queryable types.
	if (post.post_type === 'attachment' || is_post_type_viewable(wp, post.post_type)) res.headers.Link = `<${get_permalink(wp, post)}>; rel="alternate"; type=text/html`;
	return res;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::get_items 7.2
// The params the editors send: page, per_page, search, include, exclude, author, status, orderby, order, slug, terms.
async function get_items(wp: WP, req: WP_REST_Request): Promise<WP_REST_Response> {
	const p = req.params;
	const type = type_of(wp, str(p.base))!, taxonomies = rest_taxonomies(wp, type), cap = post_type_caps(wp, type);
	const per_page = Math.min(100, Math.max(1, Number(p.per_page) || 10));
	const page = Math.max(1, Number(p.page) || 1);
	const where = ['post_type = ?'], args: (string | number)[] = [type];
	const statuses = wp_parse_list(p.status ?? 'publish');
	for (const s of statuses) {
		// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::sanitize_post_statuses 7.2
		if (s !== 'publish' && !((await current_user_can(wp, cap.edit_posts)) || (s === 'private' && (await current_user_can(wp, cap.read_private_posts)))))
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
		if (['publish', 'future', 'private'].includes(s) && !(await current_user_can(wp, post_type_caps(wp, post.post_type).publish_posts)))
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
	// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::handle_terms 7.2
	for (const [tax_base, tax] of Object.entries(rest_taxonomies(wp, post.post_type))) {
		if (!req.has(tax_base)) continue;
		if (tax === 'category') await wp_set_post_terms(wp, post.ID, 'category', wp_parse_id_list(p.categories));
		else if (tax === 'post_tag') await wp_set_post_terms(wp, post.ID, 'post_tag', wp_parse_id_list(p.tags), true);
		else await wp_set_object_terms(wp, post.ID, wp_parse_id_list(p[tax_base]), tax);
	}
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
	const type = type_of(wp, str(req.params.base))!, now = current_time_mysql();
	// create_item_permissions_check: $post_type->cap->create_posts
	if (!(await current_user_can(wp, post_type_caps(wp, type).create_posts))) return rest_error('rest_cannot_create', 'Sorry, you are not allowed to create posts as this user.', rest_authorization_required_code(wp));
	// wp_insert_post(): comment_status and ping_status default to get_default_comment_status( $post_type[, 'pingback'] )
	const res = await wp.db.prepare(`INSERT INTO wp_posts (post_author, post_date, post_date_gmt, post_title, post_status, post_type, post_modified, post_modified_gmt, comment_status, ping_status)
		VALUES (?, ?, ?, '', 'draft', ?, ?, ?, ?, ?)`).bind(wp.user!.ID, now, ZERO, type, now, now, get_default_comment_status(wp, type), get_default_comment_status(wp, type, 'pingback')).run();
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
		const guid = type === 'wp_block' || type === 'wp_navigation' ? made.guid : get_permalink(wp, made);
		await wp.db.prepare('UPDATE wp_posts SET post_modified = post_date, post_modified_gmt = post_date_gmt, guid = ? WHERE ID = ?').bind(guid, id).run();
		if (made.post_date_gmt === ZERO) await wp.db.prepare('UPDATE wp_posts SET post_modified_gmt = ? WHERE ID = ?').bind(made.post_modified_gmt, id).run();
		out = await prepare_item_for_response(wp, (await get_post(wp, id))!, 'edit');
	}
	out.status = 201;
	out.headers.Location = rest_url(wp, `wp/v2/${str(req.params.base)}/${id}`);
	return out;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-posts-controller.php WP_REST_Posts_Controller::register_routes 7.2
// The two routes for every rest_base: registered while its post type is (rest_post_types).
const registered = (wp: WP, groups: Record<string, string>) => type_of(wp, groups.base) !== undefined;
export const routes = [
	{ ...route('/wp/v2/(?P<base>[\\w-]+)',
		{ methods: READABLE, callback: get_items, permission: get_items_permissions_check },
		{ methods: CREATABLE, callback: create_item }), registered },
	{ ...route('/wp/v2/(?P<base>[\\w-]+)/(?P<id>[\\d]+)',
		{ methods: READABLE, callback: get_item, permission: get_item_permissions_check },
		{ methods: EDITABLE, callback: update_item, permission: update_item_permissions_check },
		{ methods: DELETABLE, callback: delete_item, permission: delete_item_permissions_check }), registered },
];
export { get_post_checked, check_read_permission };
