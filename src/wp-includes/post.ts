// ← wp-includes/post.php: changing posts (status, trash, delete) and their meta.
import { maybe_serialize, maybe_unserialize, type PhpValue } from '../php';
import type { WP } from '../wp-settings';
import { add_action, do_action } from './plugin';
import type { Post } from './class-wp-query';
import { sanitize_title } from './formatting';
import { current_time_mysql, wp_ext2type, wp_upload_dir } from './functions';
import { get_option, update_option } from './option';

// @ports wp-includes/post.php get_post 7.2
export const get_post = (wp: WP, id: number) => wp.db.prepare('SELECT * FROM wp_posts WHERE ID = ?').bind(id).first<Post>();

// @ports wp-includes/post.php get_post_ancestors 7.2 (the ids, nearest first; stops at a loop)
export async function get_post_ancestors(wp: WP, id: number): Promise<number[]> {
	const post = id ? await get_post(wp, id) : null;
	if (!post || !Number(post.post_parent) || Number(post.post_parent) === post.ID) return [];
	const ancestors = [Number(post.post_parent)];
	let id_ = ancestors[0];
	for (;;) {
		const parent = Number((await get_post(wp, id_))?.post_parent ?? 0);
		// Loop detection: If the ancestor has been seen before, break.
		if (!parent || parent === post.ID || ancestors.includes(parent)) break;
		ancestors.push(id_ = parent);
	}
	return ancestors;
}

// @ports wp-includes/post.php get_post_meta 7.2 (single value)
export async function get_post_meta(wp: WP, id: number, key: string): Promise<PhpValue> {
	const row = await wp.db.prepare('SELECT meta_value FROM wp_postmeta WHERE post_id = ? AND meta_key = ? ORDER BY meta_id LIMIT 1').bind(id, key).first<{ meta_value: string }>();
	return row ? maybe_unserialize(row.meta_value) : '';
}
// @ports wp-includes/post.php add_post_meta 7.2
export const add_post_meta = (wp: WP, id: number, key: string, value: PhpValue) =>
	wp.db.prepare('INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (?, ?, ?)').bind(id, key, maybe_serialize(value)).run();
// @ports wp-includes/post.php update_post_meta 7.2
export async function update_post_meta(wp: WP, id: number, key: string, value: PhpValue) {
	const res = await wp.db.prepare('UPDATE wp_postmeta SET meta_value = ? WHERE post_id = ? AND meta_key = ?').bind(maybe_serialize(value), id, key).run();
	if (!res.meta.changes) await add_post_meta(wp, id, key, value);
}
// @ports wp-includes/post.php delete_post_meta 7.2
export const delete_post_meta = (wp: WP, id: number, key: string) =>
	wp.db.prepare('DELETE FROM wp_postmeta WHERE post_id = ? AND meta_key = ?').bind(id, key).run();

// @ports wp-includes/taxonomy.php _update_post_term_count 7.2 (counts the published posts of the taxonomy's object types; a
// taxonomy not registered here: posts and pages, as before)
export async function update_post_term_count(wp: WP, tt_ids: number[]) {
	const { get_taxonomy } = await import('./taxonomy'); // (taxonomy.ts imports this file)
	for (const tt of tt_ids) {
		const row = await wp.db.prepare('SELECT taxonomy FROM wp_term_taxonomy WHERE term_taxonomy_id = ?').bind(tt).first<{ taxonomy: string }>();
		const tax = row ? get_taxonomy(wp, row.taxonomy) : null;
		const types = tax && !['category', 'post_tag'].includes(tax.name) ? tax.object_type : ['post', 'page'];
		await wp.db.prepare(`UPDATE wp_term_taxonomy SET count = (SELECT COUNT(*) FROM wp_term_relationships r JOIN wp_posts p ON p.ID = r.object_id
			WHERE r.term_taxonomy_id = ? AND p.post_status = 'publish' AND p.post_type IN (${types.map(() => '?').join(',')})) WHERE term_taxonomy_id = ?`).bind(tt, ...types, tt).run();
	}
}
const post_tt_ids = async (wp: WP, id: number) =>
	(await wp.db.prepare('SELECT term_taxonomy_id t FROM wp_term_relationships WHERE object_id = ?').bind(id).all<{ t: number }>()).results.map(r => r.t);

// A status change as wp_update_post makes it: modified dates, the __trashed slug, term counts, and the revision
// (wp_save_post_revision_on_insert: a post with no revision yet gets one, as wp_trash_post / wp_untrash_post go through
// wp_update_post).
async function set_post_status(wp: WP, post: Post, status: string) {
	const now = current_time_mysql();
	let name = post.post_name;
	// @ports wp-includes/post.php wp_add_trashed_suffix_to_post_name_for_post 7.2
	if (status === 'trash' && name && !name.endsWith('__trashed')) {
		await add_post_meta(wp, post.ID, '_wp_desired_post_slug', name);
		name = `${name.slice(0, 191 - 9)}__trashed`;
	} else if (post.post_status === 'trash' && status !== 'trash') {
		const desired = await get_post_meta(wp, post.ID, '_wp_desired_post_slug');
		if (desired) { await delete_post_meta(wp, post.ID, '_wp_desired_post_slug'); name = String(desired); }
	}
	await wp.db.prepare('UPDATE wp_posts SET post_status = ?, post_name = ?, post_modified = ?, post_modified_gmt = ? WHERE ID = ?')
		.bind(status, name, now, now, post.ID).run();
	if ((post.post_status === 'publish') !== (status === 'publish')) await update_post_term_count(wp, await post_tt_ids(wp, post.ID));
	if (post_type_supports_revisions(wp, post.post_type)) await wp_save_post_revision(wp, post.ID);
}

// @ports wp-includes/post.php wp_trash_post 7.2
// @ports wp-includes/post.php wp_trash_post_comments 7.2
export async function wp_trash_post(wp: WP, id: number): Promise<boolean> {
	const post = await get_post(wp, id);
	if (!post || post.post_status === 'trash') return false;
	await add_post_meta(wp, id, '_wp_trash_meta_status', post.post_status);
	await add_post_meta(wp, id, '_wp_trash_meta_time', Math.floor(Date.now() / 1000));
	await set_post_status(wp, post, 'trash');
	const { results } = await wp.db.prepare('SELECT comment_ID, comment_approved FROM wp_comments WHERE comment_post_ID = ?').bind(id).all<{ comment_ID: number; comment_approved: string }>();
	if (results.length) {
		await add_post_meta(wp, id, '_wp_trash_meta_comments_status', Object.fromEntries(results.map(c => [c.comment_ID, c.comment_approved])));
		await wp.db.prepare("UPDATE wp_comments SET comment_approved = 'post-trashed' WHERE comment_post_ID = ?").bind(id).run();
	}
	return true;
}

// @ports wp-includes/post.php wp_untrash_post 7.2
// @ports wp-includes/post.php wp_untrash_post_comments 7.2
// Restored posts become drafts; the Undo link restores the previous status (wp_untrash_post_set_previous_status).
// `status`: what a wp_untrash_post_status filter would answer (a caller that adds one for this call: Divi's Library restores published).
export async function wp_untrash_post(wp: WP, id: number, previous_status = false, status?: string): Promise<boolean> {
	const post = await get_post(wp, id);
	if (!post || post.post_status !== 'trash') return false;
	const previous = String(await get_post_meta(wp, id, '_wp_trash_meta_status'));
	await delete_post_meta(wp, id, '_wp_trash_meta_status');
	await delete_post_meta(wp, id, '_wp_trash_meta_time');
	await set_post_status(wp, post, status ?? (post.post_type === 'attachment' ? 'inherit' : previous_status && previous ? previous : 'draft'));
	const statuses = await get_post_meta(wp, id, '_wp_trash_meta_comments_status');
	if (statuses && typeof statuses === 'object') {
		for (const [comment_id, status] of Object.entries(statuses)) {
			await wp.db.prepare('UPDATE wp_comments SET comment_approved = ? WHERE comment_ID = ?').bind(status === 'post-trashed' ? '0' : String(status), Number(comment_id)).run();
		}
		await delete_post_meta(wp, id, '_wp_trash_meta_comments_status');
	}
	return true;
}

// @ports wp-includes/post.php unstick_post 7.2
export async function unstick_post(wp: WP, id: number) {
	const sticky = Object.values((await get_option(wp, 'sticky_posts', [])) as Record<string, number>).map(Number);
	if (sticky.includes(id)) await update_option(wp, 'sticky_posts', sticky.filter(s => s !== id));
}

// @ports wp-includes/post.php wp_delete_post 7.2 (force: comments, meta, terms, revisions and the row go)
export async function wp_delete_post(wp: WP, id: number): Promise<boolean> {
	const post = await get_post(wp, id);
	if (!post) return false;
	await do_action(wp, 'delete_post', id, post);
	const tts = await post_tt_ids(wp, id);
	await unstick_post(wp, id);
	await wp.db.batch([
		wp.db.prepare('UPDATE wp_posts SET post_parent = ? WHERE post_parent = ? AND post_type != ?').bind(post.post_parent, id, 'revision'),
		wp.db.prepare("DELETE FROM wp_postmeta WHERE post_id IN (SELECT ID FROM wp_posts WHERE post_parent = ? AND post_type = 'revision')").bind(id),
		wp.db.prepare("DELETE FROM wp_posts WHERE post_parent = ? AND post_type = 'revision'").bind(id),
		wp.db.prepare('DELETE FROM wp_commentmeta WHERE comment_id IN (SELECT comment_ID FROM wp_comments WHERE comment_post_ID = ?)').bind(id),
		wp.db.prepare('DELETE FROM wp_comments WHERE comment_post_ID = ?').bind(id),
		wp.db.prepare('DELETE FROM wp_term_relationships WHERE object_id = ?').bind(id),
		wp.db.prepare('DELETE FROM wp_postmeta WHERE post_id = ?').bind(id),
		wp.db.prepare('DELETE FROM wp_posts WHERE ID = ?').bind(id),
	]);
	await update_post_term_count(wp, tts);
	return true;
}

// @ports wp-includes/post.php stick_post 7.2
export async function stick_post(wp: WP, id: number) {
	const sticky = Object.values((await get_option(wp, 'sticky_posts', [])) as Record<string, number>).map(Number);
	if (!sticky.includes(id)) await update_option(wp, 'sticky_posts', [...sticky, id]);
}

// @ports wp-includes/post.php wp_unique_post_slug 7.2 (drafts keep their slug; others get -2, -3 …)
export async function wp_unique_post_slug(wp: WP, slug: string, id: number, status: string, type: string): Promise<string> {
	if (['draft', 'pending', 'auto-draft'].includes(status) || !slug) return slug;
	// An attachment's slug is unique among every post type; others among their own type and attachments.
	const taken = async (s: string) => !!(await (type === 'attachment'
		? wp.db.prepare('SELECT ID FROM wp_posts WHERE post_name = ? AND ID != ?').bind(s, id)
		: wp.db.prepare("SELECT ID FROM wp_posts WHERE post_name = ? AND post_type IN (?, 'attachment') AND ID != ?").bind(s, type, id)).first());
	if (!(await taken(slug))) return slug;
	let n = 2;
	while (await taken(`${slug.slice(0, 200 - String(n).length - 1)}-${n}`)) n++;
	return `${slug.slice(0, 200 - String(n).length - 1)}-${n}`;
}

export type PostUpdate = Partial<Pick<Post, 'post_title' | 'post_content' | 'post_excerpt' | 'post_name' | 'post_date' | 'post_date_gmt' | 'post_author' | 'post_password' | 'post_status' | 'comment_status' | 'ping_status' | 'post_parent' | 'menu_order'>> & {
	page_template?: string;
	tax_input?: Record<string, (number | string)[]>; // a theme's taxonomies: term ids (or names, a new one made) per taxonomy
	edit_date?: boolean;   // the user picked the date (a draft keeps it instead of floating)
};
const ZERO_DATE = '0000-00-00 00:00:00';
const FLOATING = ['draft', 'pending', 'auto-draft'];

// @ports wp-includes/post.php _publish_post_hook 7.2 (on publish_post: a post published or updated while published; no XML-RPC,
// no import; the to_ping list and the do_pings event are not ported)
add_action('transition_post_status', '_publish_post_hook', async (wp: WP, new_status: string, _old: string, post: Post) => {
	if (new_status !== 'publish' || post.post_type !== 'post') return; // "{$new_status}_{$post->post_type}"
	const unique = async (key: string) => {
		if (!(await wp.db.prepare('SELECT 1 FROM wp_postmeta WHERE post_id = ? AND meta_key = ?').bind(post.ID, key).first())) await add_post_meta(wp, post.ID, key, '1');
	};
	if (!['', '0'].includes(String(wp.options.get('default_pingback_flag') ?? ''))) await unique('_pingme');
	await unique('_encloseme');
}, 5);

// @ports wp-includes/post.php wp_update_post 7.2 (wp_insert_post's rules for an existing post)
// doing_autosave: an autosave of the author's own draft updates the post without keeping a revision.
// A post in `inserting` (a REST create: a draft row, then these rules) is saved as a new post: no revision, and
// save_post's $update false (wp_save_post_revision_on_insert: no revision for a new post).
export const inserting = new WeakMap<WP, number>();
// A post in `after_hooks_deferred` (a REST update: wp_update_post( …, false ), fire_after_hooks off) gets its revision
// (wp_after_insert_post: wp_save_post_revision_on_insert) from the caller, once its terms and meta are written.
export const after_hooks_deferred = new WeakMap<WP, number>();
export async function wp_update_post(wp: WP, id: number, data: PostUpdate, doing_autosave = false): Promise<boolean> {
	const post = await get_post(wp, id);
	if (!post) return false;
	const next = { ...post, ...Object.fromEntries(Object.entries(data).filter(([k, v]) => v !== undefined && k !== 'edit_date' && k !== 'page_template' && k !== 'tax_input')) } as Post;
	if (data.post_date && !data.post_date_gmt) next.post_date_gmt = data.post_date; // site time is UTC (gmt_offset 0)
	// Drafts shouldn't be assigned a date unless explicitly done so by the user.
	if (FLOATING.includes(next.post_status) && !data.edit_date && post.post_date_gmt === ZERO_DATE) {
		next.post_date = current_time_mysql();
		next.post_date_gmt = '';
	}
	// @ports wp-includes/post.php wp_insert_post 7.2 (dates: floating for drafts, set when published)
	if (!next.post_date || next.post_date === ZERO_DATE) next.post_date = next.post_date_gmt && next.post_date_gmt !== ZERO_DATE ? next.post_date_gmt : current_time_mysql();
	if (!next.post_date_gmt || next.post_date_gmt === ZERO_DATE) next.post_date_gmt = FLOATING.includes(next.post_status) ? ZERO_DATE : next.post_date;
	// A published date in the future means scheduled, and a past one means published.
	const now = Date.now(), at = Date.parse(next.post_date_gmt.replace(' ', 'T') + 'Z');
	if (next.post_status === 'publish' && at - now >= 60_000) next.post_status = 'future';
	else if (next.post_status === 'future' && at - now < 60_000) next.post_status = 'publish';
	// Slug: sanitized, generated from the title once public, unique among public posts.
	if (next.post_name) next.post_name = sanitize_title(next.post_name) || String(id);
	else next.post_name = FLOATING.includes(next.post_status) ? '' : sanitize_title(next.post_title) || String(id);
	if (next.post_status !== 'trash') next.post_name = await wp_unique_post_slug(wp, next.post_name, id, next.post_status, next.post_type);
	const time = current_time_mysql();
	await wp.db.prepare(`UPDATE wp_posts SET post_title = ?, post_content = ?, post_excerpt = ?, post_name = ?, post_date = ?, post_date_gmt = ?, post_author = ?, post_password = ?, post_status = ?,
		comment_status = ?, ping_status = ?, post_parent = ?, menu_order = ?, post_modified = ?, post_modified_gmt = ? WHERE ID = ?`)
		.bind(next.post_title, next.post_content, next.post_excerpt, next.post_name, next.post_date, next.post_date_gmt, next.post_author, next.post_password, next.post_status,
			next.comment_status, next.ping_status, next.post_parent, next.menu_order, time, time, id).run();
	if (next.post_type === 'page') wp.pages.set(id, { name: next.post_name, parent: next.post_parent });
	// @ports wp-includes/post.php wp_insert_post 7.2 (page_template: written as given, 'default' too; one the theme does not have
	// becomes 'default'. '' here is the REST API's template removed: its handle_template)
	if (data.page_template !== undefined) {
		if (!data.page_template) await delete_post_meta(wp, id, '_wp_page_template');
		else {
			const { get_page_templates } = await import('./theme');
			const known = data.page_template === 'default' || get_page_templates(wp, next.post_type).some(([file]) => file === data.page_template);
			await update_post_meta(wp, id, '_wp_page_template', known ? data.page_template : 'default');
		}
	}
	// @ports wp-includes/post.php wp_insert_post 7.2 (tax_input: a theme's taxonomies; the terms set with wp_set_post_terms() where
	// the user may assign them; an unregistered taxonomy is skipped)
	// @ports wp-includes/post.php wp_set_post_terms 7.2 (a hierarchical taxonomy's values as term ids)
	for (const [taxonomy, given] of Object.entries(data.tax_input ?? {})) {
		const { get_taxonomy, wp_set_object_terms } = await import('./taxonomy');
		const { current_user_can } = await import('./capabilities');
		const tax = get_taxonomy(wp, taxonomy);
		if (!tax) continue;
		if (['category', 'post_tag', 'post_format'].includes(taxonomy)) throw new Error(`wp_insert_post's tax_input for ${taxonomy} is not ported yet.`);
		let terms = given.filter(t => t !== 0 && t !== '' && t !== '0'); // array_filter()
		if (!(await current_user_can(wp, tax.cap.assign_terms))) continue;
		if (tax.hierarchical) terms = [...new Set(terms.map(t => (typeof t === 'number' ? t : parseInt(t, 10) || 0)))];
		await wp_set_object_terms(wp, id, terms, taxonomy);
	}
	// A post needs at least one category (wp_insert_post): the default one when it has none.
	if (next.post_type === 'post' && next.post_status !== 'auto-draft'
		&& !(await wp.db.prepare("SELECT 1 FROM wp_term_relationships r JOIN wp_term_taxonomy x ON x.term_taxonomy_id = r.term_taxonomy_id WHERE r.object_id = ? AND x.taxonomy = 'category'").bind(id).first())) {
		await wp_set_post_terms(wp, id, 'category', []);
	}
	if ((post.post_status === 'publish') !== (next.post_status === 'publish')) await update_post_term_count(wp, await post_tt_ids(wp, id));
	await do_action(wp, 'transition_post_status', next.post_status, post.post_status, next); // wp_transition_post_status
	const update = inserting.get(wp) !== id;
	// save_post_{$post_type}, save_post, wp_insert_post: the post as saved
	const saved = (await get_post(wp, id))!;
	await do_action(wp, `save_post_${saved.post_type}`, id, saved, update);
	await do_action(wp, 'save_post', id, saved, update);
	await do_action(wp, 'wp_insert_post', id, saved, update);
	// wp_after_insert_post: wp_save_post_revision_on_insert (the revision comes after save_post, with the meta it wrote)
	if (update && !doing_autosave && after_hooks_deferred.get(wp) !== id && post_type_supports_revisions(wp, post.post_type)) await wp_save_post_revision(wp, id);
	return true;
}

// The post types registered with 'revisions' support: WordPress's (create_initial_post_types) and the active theme's.
const CORE_REVISIONS = ['post', 'page', 'wp_block', 'wp_template', 'wp_template_part', 'wp_global_styles', 'wp_navigation', 'custom_css'];
export const post_type_supports_revisions = (wp: WP, type: string) => CORE_REVISIONS.includes(type) || post_type_supports(wp, type, 'revisions');

// $_wp_post_type_features for a theme's post types (register_post_type's `supports`, add_post_type_support), by theme: they hold
// while that theme is active. A type whose other parts are not ported yet can declare its features alone.
const theme_type_features = new Map<string, Map<string, Set<string>>>();
// @ports wp-includes/post.php add_post_type_support 7.2 (`theme`: the theme that adds it)
export function add_post_type_support(theme: string, type: string, ...features: string[]) {
	if (!theme_type_features.has(theme)) theme_type_features.set(theme, new Map());
	const by_type = theme_type_features.get(theme)!;
	by_type.set(type, new Set([...(by_type.get(type) ?? []), ...features]));
}
// @ports wp-includes/post.php post_type_supports 7.2 (post and page as create_initial_post_types gives them, with what a theme
// adds to them; a theme's post types)
export const post_type_supports = (wp: WP, type: string, feature: string) => ((type === 'post' || type === 'page') && !!get_post_type_object(wp, type)?.supports.includes(feature))
	|| (theme_type_features.get(wp.options.get('template') ?? '')?.get(type)?.has(feature) ?? false);

// @ports wp-includes/revision.php wp_save_post_revision 7.2 (on post_updated: a copy when title, content or excerpt changed)
// @ports wp-includes/revision.php _wp_put_post_revision 7.2
// An autosave copies the post with the editor's unsaved fields, dated now.
export async function wp_save_post_revision(wp: WP, id: number, autosave = false, fields: Partial<Post> = {}): Promise<number | null> {
	const saved = await get_post(wp, id);
	if (!saved || saved.post_status === 'auto-draft') return null;
	const post = { ...saved, ...fields };
	if (autosave) post.post_modified = post.post_modified_gmt = current_time_mysql();
	if (!autosave) {
		const latest = await wp.db.prepare("SELECT ID, post_title, post_content, post_excerpt FROM wp_posts WHERE post_parent = ? AND post_type = 'revision' AND post_name LIKE ? ORDER BY post_date DESC, ID DESC LIMIT 1")
			.bind(id, `${id}-revision%`).first<Pick<Post, 'ID' | 'post_title' | 'post_content' | 'post_excerpt'>>();
		const ws = (v: string) => v.replace(/\r\n?/g, '\n').replace(/\s+/g, ' ');
		// @ports wp-includes/revision.php wp_check_revisioned_meta_fields_have_changed 7.2 (the revisioned meta, footnotes, as
		// the post and its latest revision have it)
		const meta_changed = async (rev: number) => {
			if (!['editor', 'custom-fields', 'revisions'].every(f => post_type_supports(wp, post.post_type, f))) return false;
			const values = async (pid: number) => JSON.stringify((await wp.db.prepare("SELECT meta_value FROM wp_postmeta WHERE post_id = ? AND meta_key = 'footnotes' ORDER BY meta_id").bind(pid).all<{ meta_value: string }>()).results.map(r => r.meta_value));
			return (await values(id)) !== (await values(rev));
		};
		if (latest && (['post_title', 'post_content', 'post_excerpt'] as const).every(f => ws(latest[f]) === ws(post[f])) && !(await meta_changed(latest.ID))) return null;
	}
	const res = await wp.db.prepare(`INSERT INTO wp_posts (post_author, post_date, post_date_gmt, post_content, post_title, post_excerpt, post_status, comment_status, ping_status,
		post_name, post_modified, post_modified_gmt, post_parent, post_type, to_ping, pinged, post_content_filtered, guid)
		VALUES (?, ?, ?, ?, ?, ?, 'inherit', 'closed', 'closed', ?, ?, ?, ?, 'revision', '', '', '', '')`)
		.bind(wp.user?.ID ?? post.post_author, post.post_modified, post.post_modified_gmt, post.post_content, post.post_title, post.post_excerpt,
			`${id}-${autosave ? 'autosave' : 'revision'}-v1`, post.post_modified, post.post_modified_gmt, id).run();
	const rid = res.meta.last_row_id;
	await wp.db.prepare('UPDATE wp_posts SET guid = ? WHERE ID = ?').bind(`${wp.siteurl}/?p=${rid}`, rid).run();
	// @ports wp-includes/revision.php wp_save_revisioned_meta_fields 7.2 (_wp_put_post_revision: the revisioned meta the post has,
	// copied; footnotes is registered so for a type with an editor, custom fields and revisions: register_block_core_footnotes)
	// @ports wp-includes/revision.php _wp_copy_post_meta 7.2
	if (['editor', 'custom-fields', 'revisions'].every(f => post_type_supports(wp, post.post_type, f))) {
		await wp.db.prepare("INSERT INTO wp_postmeta (post_id, meta_key, meta_value) SELECT ?, meta_key, meta_value FROM wp_postmeta WHERE post_id = ? AND meta_key = 'footnotes' ORDER BY meta_id").bind(rid, id).run();
	}
	return rid;
}

// @ports wp-includes/revision.php wp_get_post_autosave 7.2 (the user's autosave revision of a post, or null)
export const wp_get_post_autosave = (wp: WP, id: number, user_id = 0) =>
	wp.db.prepare(`SELECT * FROM wp_posts WHERE post_parent = ? AND post_type = 'revision' AND post_status = 'inherit' AND post_name IN (?, ?)${user_id ? ' AND post_author = ?' : ''} ORDER BY ID DESC LIMIT 1`)
		.bind(...[id, `${id}-autosave-v1`, `${id}-autosave`, ...(user_id ? [user_id] : [])]).first<Post>();
// @ports wp-includes/revision.php wp_delete_post_revision 7.2 (the revision row and its meta; no delete hooks)
export async function wp_delete_post_revision(wp: WP, revision_id: number) {
	await wp.db.prepare("DELETE FROM wp_posts WHERE ID = ? AND post_type = 'revision'").bind(revision_id).run();
	await wp.db.prepare('DELETE FROM wp_postmeta WHERE post_id = ?').bind(revision_id).run();
}

// @ports wp-includes/revision.php wp_get_latest_revision_id_and_total_count 7.2
export async function wp_get_latest_revision_id_and_total_count(wp: WP, id: number): Promise<{ latest_id: number; count: number }> {
	const rows = (await wp.db.prepare("SELECT ID FROM wp_posts WHERE post_parent = ? AND post_type = 'revision' AND post_status = 'inherit' AND post_name NOT LIKE ? ORDER BY post_date DESC, ID DESC")
		.bind(id, `${id}-autosave%`).all<{ ID: number }>()).results;
	return { latest_id: rows[0]?.ID ?? 0, count: rows.length };
}

// @ports wp-includes/post.php is_sticky 7.2
export const is_sticky = async (wp: WP, id: number) =>
	Object.values((await get_option(wp, 'sticky_posts', [])) as Record<string, number>).map(Number).includes(id);

// @ports wp-includes/post-template.php get_page_template_slug 7.2
export async function get_page_template_slug(wp: WP, id: number): Promise<string> {
	const template = String(await get_post_meta(wp, id, '_wp_page_template') || '');
	return template === 'default' ? '' : template;
}

// @ports wp-admin/includes/post.php wp_check_post_lock 7.2 (who else holds the lock, if it is fresh)
export async function wp_check_post_lock(wp: WP, id: number): Promise<number | false> {
	const lock = String(await get_post_meta(wp, id, '_edit_lock') || '');
	if (!lock) return false;
	const [time, user] = lock.split(':').map(Number);
	const holder = user || Number(await get_post_meta(wp, id, '_edit_last'));
	return time && time > Date.now() / 1000 - 150 && holder !== wp.user?.ID ? holder : false;
}

// @ports wp-admin/includes/post.php wp_set_post_lock 7.2
export async function wp_set_post_lock(wp: WP, id: number): Promise<[number, number] | false> {
	if (!wp.user) return false;
	const lock: [number, number] = [Math.floor(Date.now() / 1000), wp.user.ID];
	await update_post_meta(wp, id, '_edit_lock', lock.join(':'));
	return lock;
}

// @ports wp-includes/taxonomy.php wp_insert_term 7.2 (name -> new term with a unique slug)
async function term_by_name(wp: WP, name: string, taxonomy: string): Promise<number> {
	const found = await wp.db.prepare('SELECT tt.term_taxonomy_id tt FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = ? AND t.name = ?').bind(taxonomy, name).first<{ tt: number }>();
	if (found) return found.tt;
	let slug = sanitize_title(name) || 'term', n = 2;
	const base = slug;
	while (await wp.db.prepare('SELECT term_id FROM wp_terms WHERE slug = ?').bind(slug).first()) slug = `${base}-${n++}`;
	const term = await wp.db.prepare("INSERT INTO wp_terms (name, slug, term_group) VALUES (?, ?, 0)").bind(name, slug).run();
	const tt = await wp.db.prepare("INSERT INTO wp_term_taxonomy (term_id, taxonomy, description, parent, count) VALUES (?, ?, '', 0, 0)").bind(term.meta.last_row_id, taxonomy).run();
	return tt.meta.last_row_id;
}

// @ports wp-includes/post.php wp_set_post_terms 7.2 (replace a post's terms in one taxonomy)
// categories: term ids (empty = the default category); tags: names, created when new, or ids (by_id).
export async function wp_set_post_terms(wp: WP, id: number, taxonomy: 'category' | 'post_tag', terms: (number | string)[], by_id = false) {
	let tts: number[];
	if (taxonomy === 'post_tag' && by_id) {
		const ids = terms.map(Number).filter(Boolean);
		tts = ids.length ? (await wp.db.prepare(`SELECT term_taxonomy_id tt FROM wp_term_taxonomy WHERE taxonomy = 'post_tag' AND term_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<{ tt: number }>()).results.map(r => r.tt) : [];
	} else if (taxonomy === 'category') {
		const ids = terms.map(Number).filter(Boolean);
		if (!ids.length) ids.push(Number(wp.options.get('default_category') ?? 1));
		tts = (await wp.db.prepare(`SELECT term_taxonomy_id tt FROM wp_term_taxonomy WHERE taxonomy = 'category' AND term_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<{ tt: number }>()).results.map(r => r.tt);
	} else {
		tts = [];
		for (const name of terms.map(t => String(t).trim()).filter(Boolean)) tts.push(await term_by_name(wp, name, taxonomy));
	}
	const old = (await wp.db.prepare('SELECT r.term_taxonomy_id tt FROM wp_term_relationships r JOIN wp_term_taxonomy x ON x.term_taxonomy_id = r.term_taxonomy_id WHERE r.object_id = ? AND x.taxonomy = ?').bind(id, taxonomy).all<{ tt: number }>()).results.map(r => r.tt);
	const removed = old.filter(t => !tts.includes(t)), added = tts.filter(t => !old.includes(t));
	for (const t of removed) await wp.db.prepare('DELETE FROM wp_term_relationships WHERE object_id = ? AND term_taxonomy_id = ?').bind(id, t).run();
	for (const t of added) await wp.db.prepare('INSERT INTO wp_term_relationships (object_id, term_taxonomy_id, term_order) VALUES (?, ?, 0)').bind(id, t).run();
	await update_post_term_count(wp, [...removed, ...added]);
}

// What WordPress stores about an uploaded file (_wp_attachment_metadata).
export type AttachmentMetadata = {
	width?: number; height?: number; file?: string; filesize?: number; original_image?: string;
	sizes?: Record<string, { file: string; width: number; height: number; 'mime-type': string; filesize?: number }>;
	image_meta?: Record<string, PhpValue>; [key: string]: PhpValue | undefined;
};

// @ports wp-includes/post.php wp_get_attachment_metadata 7.2
// An empty PHP array comes back as a list: "sizes" is a map, so it becomes {}.
export async function wp_get_attachment_metadata(wp: WP, id: number): Promise<AttachmentMetadata | false> {
	const meta = (await get_post_meta(wp, id, '_wp_attachment_metadata')) || false;
	if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return Array.isArray(meta) ? {} : false;
	const m = meta as AttachmentMetadata;
	if (Array.isArray(m.sizes)) m.sizes = {};
	return m;
}

// @ports wp-includes/post.php get_attached_file 7.2 (the R2 key, wp-content/uploads/<_wp_attached_file>)
export async function get_attached_file(wp: WP, id: number): Promise<string | false> {
	const file = String(await get_post_meta(wp, id, '_wp_attached_file'));
	return file ? `${wp_upload_dir(wp).basedir}/${file}` : false;
}

// @ports wp-includes/post.php wp_get_attachment_url 7.2
export async function wp_get_attachment_url(wp: WP, post: Pick<Post, 'ID' | 'guid' | 'post_type'>): Promise<string | false> {
	if (post.post_type !== 'attachment') return false;
	const file = String(await get_post_meta(wp, post.ID, '_wp_attached_file'));
	if (!file) return post.guid || false;
	if (/^https?:\/\//.test(file)) return file;
	return `${wp_upload_dir(wp).baseurl}/${file}`;
}

// @ports wp-includes/post.php get_post_status 7.2 (an attachment takes its parent's status)
export async function get_post_status(wp: WP, post: Pick<Post, 'post_status' | 'post_type' | 'post_parent' | 'ID'>): Promise<string> {
	if (post.post_type === 'attachment' && post.post_status === 'inherit') {
		if (!post.post_parent || post.post_parent === post.ID) return 'publish';
		const parent = await get_post(wp, post.post_parent);
		if (!parent) return 'publish';
		if (parent.post_status === 'trash') return String(await get_post_meta(wp, parent.ID, '_wp_trash_meta_status')) || 'publish';
		return get_post_status(wp, parent);
	}
	return post.post_status;
}

const MIME_ICONS = ['archive', 'audio', 'code', 'default', 'document', 'interactive', 'spreadsheet', 'text', 'video'];
// @ports wp-includes/post.php wp_mime_type_icon 7.2 (the icons in wp-includes/images/media)
export async function wp_mime_type_icon(wp: WP, post: Pick<Post, 'ID' | 'post_mime_type'>, preferred_ext = '.png'): Promise<string> {
	const file = String(await get_post_meta(wp, post.ID, '_wp_attached_file'));
	const candidates: string[] = [];
	const ext = /^.+?\.([^.]+)$/.exec(file)?.[1];
	if (ext) { candidates.push(ext); const type = wp_ext2type(ext); if (type) candidates.push(type); }
	const mime = post.post_mime_type;
	candidates.push(mime, mime.replace('/', '_'), mime.split('/')[0]);
	const icon = candidates.find(c => MIME_ICONS.includes(c)) ?? 'default';
	return `${wp.siteurl}/wp-includes/images/media/${icon}${preferred_ext}`;
}

// @ports wp-includes/post.php wp_delete_attachment 7.2 (MEDIA_TRASH off: deleted at once)
// @ports wp-includes/post.php wp_delete_attachment_files 7.2 (the original, its sizes, the pre-scaling original, edited backups)
export async function wp_delete_attachment(wp: WP, id: number): Promise<Post | false> {
	const post = await get_post(wp, id);
	if (!post || post.post_type !== 'attachment') return false;
	const meta = await wp_get_attachment_metadata(wp, id);
	const backup_sizes = (await get_post_meta(wp, id, '_wp_attachment_backup_sizes')) as Record<string, { file: string }> | '';
	const file = await get_attached_file(wp, id);
	// WP_Site_Icon::delete_attachment_data: the Site Icon is gone with its image.
	if (Number(wp.options.get('site_icon') ?? 0) === id) { await wp.db.prepare("DELETE FROM wp_options WHERE option_name = 'site_icon'").run(); wp.options.delete('site_icon'); }
	await wp.db.batch([
		wp.db.prepare("DELETE FROM wp_postmeta WHERE meta_key = '_thumbnail_id' AND meta_value = ?").bind(String(id)),
		wp.db.prepare('DELETE FROM wp_commentmeta WHERE comment_id IN (SELECT comment_ID FROM wp_comments WHERE comment_post_ID = ?)').bind(id),
		wp.db.prepare('DELETE FROM wp_comments WHERE comment_post_ID = ?').bind(id),
		wp.db.prepare('DELETE FROM wp_term_relationships WHERE object_id = ?').bind(id),
		wp.db.prepare('DELETE FROM wp_postmeta WHERE post_id = ?').bind(id),
		wp.db.prepare('DELETE FROM wp_posts WHERE ID = ?').bind(id),
	]);
	if (file) {
		const dir = file.slice(0, file.lastIndexOf('/') + 1);
		const keys = new Set([file]);
		for (const s of Object.values(meta ? meta.sizes ?? {} : {})) keys.add(dir + s.file);
		if (meta && meta.original_image) keys.add(dir + meta.original_image);
		for (const s of Object.values(backup_sizes || {})) keys.add(dir + s.file);
		await wp.env.UPLOADS.delete([...keys]);
	}
	return post;
}

// @ports wp-includes/post.php update_attached_file 7.2 (the R2 key -> _wp_attached_file, relative to the uploads)
export const update_attached_file = (wp: WP, id: number, key: string) =>
	update_post_meta(wp, id, '_wp_attached_file', key.replace(/^wp-content\/uploads\//, ''));

// @ports wp-includes/post.php wp_update_attachment_metadata 7.2
export const wp_update_attachment_metadata = (wp: WP, id: number, data: AttachmentMetadata) =>
	update_post_meta(wp, id, '_wp_attachment_metadata', data as PhpValue);

export type AttachmentInsert = { post_title: string; post_content?: string; post_excerpt?: string; post_parent?: number; post_mime_type: string; guid: string; post_author?: number; post_date?: string; context?: string; alt?: string };
// @ports wp-includes/post.php wp_insert_attachment 7.2
// @ports wp-includes/post.php wp_insert_post 7.2 (a new attachment: slug, dates, comment and ping status)
export async function wp_insert_attachment(wp: WP, a: AttachmentInsert, file: string): Promise<number> {
	const gmt_offset = Number(wp.options.get('gmt_offset') ?? 0);
	const date = a.post_date ?? current_time_mysql(gmt_offset);
	const date_gmt = new Date(Date.parse(date.replace(' ', 'T') + 'Z') - gmt_offset * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
	const name = await wp_unique_post_slug(wp, sanitize_title(a.post_title) || 'image', 0, 'inherit', 'attachment');
	// get_default_comment_status( 'attachment' ): the site's comment setting; pings only for posts.
	const res = await wp.db.prepare(`INSERT INTO wp_posts (post_author, post_date, post_date_gmt, post_content, post_title, post_excerpt, post_status, comment_status, ping_status,
		post_name, post_modified, post_modified_gmt, post_parent, guid, menu_order, post_type, post_mime_type) VALUES (?, ?, ?, ?, ?, ?, 'inherit', ?, 'closed', ?, ?, ?, ?, ?, 0, 'attachment', ?)`)
		.bind(a.post_author ?? wp.user?.ID ?? 0, date, date_gmt, a.post_content ?? '', a.post_title, a.post_excerpt ?? '', wp.options.get('default_comment_status') ?? 'open',
			name, date, date_gmt, a.post_parent ?? 0, a.guid, a.post_mime_type).run();
	const id = res.meta.last_row_id;
	if (file) await update_attached_file(wp, id, file);
	// 'context' becomes _wp_attachment_context; meta_input the alt text.
	if (a.context) await update_post_meta(wp, id, '_wp_attachment_context', a.context);
	if (a.alt) await update_post_meta(wp, id, '_wp_attachment_image_alt', a.alt);
	return id;
}

export type PostInsert = {
	post_type: string; post_title?: string; post_content?: string; post_excerpt?: string; post_name?: string; post_status?: string;
	post_author?: number; post_parent?: number; menu_order?: number; comment_status?: string; ping_status?: string;
	tax_input?: Record<string, string | string[]>;  // taxonomy -> term names (created when new)
	meta_input?: Record<string, PhpValue>;
	// The post's own dates (else now: the modified dates are the post date's), other columns as given, and import_id: the ID
	// to take when no post has it.
	post_date?: string; post_date_gmt?: string; post_password?: string; post_content_filtered?: string; to_ping?: string; pinged?: string;
	post_mime_type?: string; import_id?: number;
};
// @ports wp-includes/post.php wp_insert_post 7.2 (a new post of any type: dates, slug, guid, terms by name, meta)
export async function wp_insert_post(wp: WP, p: PostInsert): Promise<number> {
	const status = p.post_status ?? 'draft';
	const given_date = p.post_date && p.post_date !== ZERO_DATE ? p.post_date : '';
	const now = given_date || current_time_mysql();
	// get_gmt_from_date(): the site's offset taken off.
	const gmt_of = (local: string) => new Date(Date.parse(local.replace(' ', 'T') + 'Z') - Number(wp.options.get('gmt_offset') ?? 0) * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
	const date_gmt = p.post_date_gmt && p.post_date_gmt !== ZERO_DATE ? p.post_date_gmt : FLOATING.includes(status) ? ZERO_DATE : given_date ? gmt_of(given_date) : now;
	const modified_gmt = given_date ? (date_gmt === ZERO_DATE ? gmt_of(given_date) : date_gmt) : now;
	// get_default_comment_status(): only posts take the site's settings; other types start closed.
	const comment = p.comment_status ?? (p.post_type === 'post' ? wp.options.get('default_comment_status') ?? 'open' : 'closed');
	const ping = p.ping_status ?? (p.post_type === 'post' ? wp.options.get('default_ping_status') ?? 'open' : 'closed');
	let name = p.post_name ? sanitize_title(p.post_name) : FLOATING.includes(status) ? '' : sanitize_title(p.post_title ?? '');
	const theme = p.tax_input?.wp_theme;
	if (name && theme && (p.post_type === 'wp_template' || p.post_type === 'wp_template_part')) {
		// @ports wp-includes/theme-templates.php wp_filter_wp_template_unique_post_slug 7.2 (unique within the theme)
		const taken = async (s: string) => !!(await wp.db.prepare(`SELECT p.ID FROM wp_posts p JOIN wp_term_relationships r ON r.object_id = p.ID JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id
			JOIN wp_terms t ON t.term_id = tt.term_id WHERE p.post_name = ? AND p.post_type = ? AND tt.taxonomy = 'wp_theme' AND t.name = ? LIMIT 1`).bind(s, p.post_type, String(theme)).first());
		if (await taken(name)) { let n = 2; while (await taken(`${name}-${n}`)) n++; name = `${name}-${n}`; }
	} else if (name) name = await wp_unique_post_slug(wp, name, 0, status, p.post_type);
	const import_id = p.import_id && !(await wp.db.prepare('SELECT ID FROM wp_posts WHERE ID = ?').bind(p.import_id).first()) ? p.import_id : null;
	const res = await wp.db.prepare(`INSERT INTO wp_posts (${import_id ? 'ID, ' : ''}post_author, post_date, post_date_gmt, post_content, post_title, post_excerpt, post_status, comment_status, ping_status,
		post_password, post_name, post_modified, post_modified_gmt, post_parent, menu_order, post_type, post_mime_type, to_ping, pinged, post_content_filtered, guid)
		VALUES (${import_id ? '?, ' : ''}?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '')`)
		.bind(...(import_id ? [import_id] : []), p.post_author ?? wp.user?.ID ?? 0, now, date_gmt, p.post_content ?? '', p.post_title ?? '', p.post_excerpt ?? '', status, comment, ping,
			p.post_password ?? '', name, now, modified_gmt, p.post_parent ?? 0, p.menu_order ?? 0, p.post_type, p.post_mime_type ?? '', p.to_ping ?? '', p.pinged ?? '', p.post_content_filtered ?? '').run();
	const id = import_id ?? res.meta.last_row_id;
	if (p.post_type === 'page') wp.pages.set(id, { name, parent: p.post_parent ?? 0 });
	// The guid is get_permalink(): a post's or page's (a published page's pretty URL, a draft's ?page_id= / ?p=), a theme's post
	// type's permalink (get_post_permalink), as WordPress stores it; Additional CSS (custom_css, a built-in type: the posts'
	// permalink structure); other types as before.
	let guid = `${wp.siteurl}/?p=${id}`;
	const as_post = ['post', 'page', 'custom_css'].includes(p.post_type);
	if (as_post || theme_post_types(wp).some(t => t.name === p.post_type)) {
		const { get_permalink } = await import('./link-template'); // (link-template.ts imports this file)
		const row = as_post ? await get_post(wp, id) : null;
		guid = row ? get_permalink(wp, row)
			: get_permalink(wp, { ID: id, post_name: name, post_type: p.post_type, post_status: status, post_date: now, post_author: p.post_author ?? wp.user?.ID ?? 0, post_parent: p.post_parent ?? 0 });
	}
	await wp.db.prepare('UPDATE wp_posts SET guid = ? WHERE ID = ?').bind(guid, id).run();
	for (const [taxonomy, terms] of Object.entries(p.tax_input ?? {})) {
		const tts: number[] = [];
		for (const term of (Array.isArray(terms) ? terms : [terms]).filter(Boolean)) tts.push(await term_by_name(wp, term, taxonomy));
		for (const tt of tts) await wp.db.prepare('INSERT INTO wp_term_relationships (object_id, term_taxonomy_id, term_order) VALUES (?, ?, 0)').bind(id, tt).run();
		await update_post_term_count(wp, tts);
	}
	for (const [key, value] of Object.entries(p.meta_input ?? {})) await update_post_meta(wp, id, key, value);
	const inserted = await get_post(wp, id);
	if (inserted) {
		await do_action(wp, 'transition_post_status', status, 'new', inserted); // wp_transition_post_status
		// save_post_{$post_type}, save_post, wp_insert_post: a new post
		await do_action(wp, `save_post_${inserted.post_type}`, id, inserted, false);
		await do_action(wp, 'save_post', id, inserted, false);
		await do_action(wp, 'wp_insert_post', id, inserted, false);
	}
	return id;
}

// A theme's post types (register_post_type), with what the screens built so far read. WordPress's own types are not
// in it: the screens handle them by name.
export type PostTypeObject = {
	name: string; public: boolean; capability_type: string; hierarchical?: boolean; has_archive?: boolean;
	labels: { name: string; singular_name: string; name_admin_bar?: string; menu_name?: string; all_items?: string; add_new_item?: string; archives?: string; search_items?: string } & Record<string, string | undefined>;
	show_ui?: boolean; show_in_menu?: boolean; show_in_admin_bar?: boolean; show_in_nav_menus?: boolean; menu_position?: number | null; menu_icon?: string | null;
	publicly_queryable?: boolean; query_var?: boolean | string; show_in_rest?: boolean; supports?: string[]; taxonomies?: string[];
	rest_base?: string; rest_namespace?: string; rest_controller_class?: string;
	rewrite?: { slug?: string; with_front?: boolean; pages?: boolean; feeds?: boolean } | boolean;
	// A type whose publicly_queryable is decided per request (Divi's Theme Builder types: set at init from the request), in
	// place of publicly_queryable where WordPress reads it for the request (WP::parse_request).
	publicly_queryable_on?: (wp: WP) => Promise<boolean>;
};
const post_types_by_theme = new Map<string, PostTypeObject[]>();
// @ports wp-includes/post.php register_post_type 7.2 (a theme's; show_in_admin_bar defaults to show_in_menu, which
// defaults to show_ui, which defaults to public, as does show_in_nav_menus)
export function register_post_type(theme: string, type: PostTypeObject) {
	if (type.supports) add_post_type_support(theme, type.name, ...type.supports); // WP_Post_Type::add_supports
	const show_ui = type.show_ui ?? type.public;
	const show_in_menu = type.show_in_menu ?? show_ui;
	const labels = { menu_name: type.labels.name, all_items: type.labels.name, ...type.labels };
	post_types_by_theme.set(theme, [...(post_types_by_theme.get(theme) ?? []).filter(t => t.name !== type.name),
		{ show_in_admin_bar: show_in_menu, show_in_nav_menus: type.public, menu_position: null, menu_icon: null, ...type, labels, show_ui, show_in_menu }]);
}
// The active theme's post types, in the order they were registered.
export const theme_post_types = (wp: WP) => post_types_by_theme.get(wp.options.get('template') ?? '') ?? [];

// @ports wp-includes/class-wp-post-type.php WP_Post_Type::get_default_labels 7.2 ([non-hierarchical, hierarchical])
const POST_TYPE_DEFAULT_LABELS: Record<string, [string | null, string | null]> = {
	name: ['Posts', 'Pages'], singular_name: ['Post', 'Page'], add_new: ['Add', 'Add'], add_new_item: ['Add Post', 'Add Page'], edit_item: ['Edit Post', 'Edit Page'],
	new_item: ['New Post', 'New Page'], view_item: ['View Post', 'View Page'], view_items: ['View Posts', 'View Pages'], search_items: ['Search Posts', 'Search Pages'],
	not_found: ['No posts found.', 'No pages found.'], not_found_in_trash: ['No posts found in Trash.', 'No pages found in Trash.'], parent_item_colon: [null, 'Parent Page:'],
	all_items: ['All Posts', 'All Pages'], archives: ['Post Archives', 'Page Archives'], attributes: ['Post Attributes', 'Page Attributes'],
	insert_into_item: ['Insert into post', 'Insert into page'], uploaded_to_this_item: ['Uploaded to this post', 'Uploaded to this page'],
	featured_image: ['Featured image', 'Featured image'], set_featured_image: ['Set featured image', 'Set featured image'], remove_featured_image: ['Remove featured image', 'Remove featured image'],
	use_featured_image: ['Use as featured image', 'Use as featured image'], filter_items_list: ['Filter posts list', 'Filter pages list'], filter_by_date: ['Filter by date', 'Filter by date'],
	items_list_navigation: ['Posts list navigation', 'Pages list navigation'], items_list: ['Posts list', 'Pages list'],
};

// @ports wp-includes/post.php _get_custom_object_labels 7.2 (shared with get_taxonomy_labels: the derived labels, then the defaults)
export function _get_custom_object_labels(labels: Record<string, string | undefined>, name: string, hierarchical: boolean, defaults: Record<string, [string | null, string | null]>): Record<string, string> {
	const l: Record<string, string | undefined> = { ...labels };
	if (l.singular_name === undefined && l.name !== undefined) l.singular_name = l.name;
	if (l.name_admin_bar === undefined) l.name_admin_bar = l.singular_name ?? name;
	if (l.menu_name === undefined && l.name !== undefined) l.menu_name = l.name;
	if (l.all_items === undefined && l.menu_name !== undefined) l.all_items = l.menu_name;
	if (l.archives === undefined && l.all_items !== undefined) l.archives = l.all_items;
	const out: Record<string, string> = {};
	for (const [k, v] of Object.entries(defaults)) out[k] = (hierarchical ? v[1] : v[0]) ?? '';
	for (const [k, v] of Object.entries(l)) if (v !== undefined) out[k] = v;
	return out;
}

export type PostTypeFull = {
	name: string; public: boolean; hierarchical: boolean; show_ui: boolean; supports: string[]; labels: Record<string, string>;
	publicly_queryable: boolean; query_var: string | false; show_in_rest: boolean; rewrite: { slug: string; with_front: boolean } | false;
	has_archive: boolean; show_in_admin_bar: boolean;
	// show_in_rest's: rest_base and rest_namespace (WP_Post_Type::set_props: wp/v2 when shown in REST), rest_controller_class
	rest_base: string | false; rest_namespace: string | false; rest_controller_class: string | false;
	cap: Record<'edit_posts' | 'edit_others_posts' | 'delete_posts' | 'publish_posts' | 'create_posts' | 'read_private_posts', string>;
};

// @ports wp-includes/post.php get_post_type_object 7.2 (post, page and the active theme's types: labels with their defaults
// (get_post_type_labels), capabilities from capability_type, supports)
export function get_post_type_object(wp: WP, name: string): PostTypeFull | null {
	const caps = (plural: string) => ({ edit_posts: `edit_${plural}`, edit_others_posts: `edit_others_${plural}`, delete_posts: `delete_${plural}`, publish_posts: `publish_${plural}`, create_posts: `edit_${plural}`, read_private_posts: `read_private_${plural}` });
	if (name === 'post' || name === 'page') {
		const page = name === 'page';
		return {
			name, public: true, hierarchical: page, show_ui: true, publicly_queryable: !page, query_var: false, show_in_rest: true, rewrite: false, has_archive: false, show_in_admin_bar: true,
			rest_base: page ? 'pages' : 'posts', rest_namespace: 'wp/v2', rest_controller_class: 'WP_REST_Posts_Controller',
			supports: page ? ['title', 'editor', 'author', 'thumbnail', 'page-attributes', 'custom-fields', 'comments', 'revisions'] : ['title', 'editor', 'author', 'thumbnail', 'excerpt', 'trackbacks', 'custom-fields', 'comments', 'revisions', 'post-formats'],
			labels: _get_custom_object_labels({}, name, page, POST_TYPE_DEFAULT_LABELS), cap: caps(page ? 'pages' : 'posts'),
		};
	}
	const t = theme_post_types(wp).find(p => p.name === name);
	if (!t) return null;
	const hierarchical = !!t.hierarchical;
	// register_post_type: publicly_queryable follows public, the query var is the type's name, a rewrite has the type's
	// name as its slug, with the front
	const publicly_queryable = t.publicly_queryable ?? t.public;
	return {
		name, public: t.public, hierarchical, show_ui: t.show_ui ?? t.public, publicly_queryable, show_in_rest: !!t.show_in_rest, has_archive: !!t.has_archive, show_in_admin_bar: !!t.show_in_admin_bar,
		rest_base: t.rest_base || false, rest_namespace: t.rest_namespace || (t.show_in_rest ? 'wp/v2' : false), rest_controller_class: t.rest_controller_class || false,
		query_var: t.query_var === false || !publicly_queryable ? false : typeof t.query_var === 'string' ? t.query_var : name,
		rewrite: t.rewrite === false ? false : { slug: (t.rewrite === true ? undefined : t.rewrite?.slug) ?? name, with_front: (t.rewrite === true ? undefined : t.rewrite?.with_front) ?? true },
		supports: t.supports ?? ['title', 'editor'], labels: _get_custom_object_labels(t.labels, name, hierarchical, POST_TYPE_DEFAULT_LABELS),
		cap: caps(t.capability_type === 'page' ? 'pages' : 'posts'),
	};
}


// get_post_types( array( 'publicly_queryable' => true ) ) holds the type, for this request: WordPress's post and attachment, a
// theme's publicly queryable types.
export async function post_type_publicly_queryable(wp: WP, post_type: string): Promise<boolean> {
	if (post_type === 'post' || post_type === 'attachment') return true;
	const t = theme_post_types(wp).find(p => p.name === post_type);
	if (!t) return false;
	return t.publicly_queryable_on ? t.publicly_queryable_on(wp) : (t.publicly_queryable ?? t.public);
}

// @ports wp-includes/post.php is_post_type_viewable 7.2 (publicly queryable, or a built-in public type)
export function is_post_type_viewable(wp: WP, post_type: string): boolean {
	const t = get_post_type_object(wp, post_type);
	return !!t && (t.publicly_queryable || ['post', 'page'].includes(t.name));
}

// get_posts() / get_children() arguments for attachments (a gallery's images): by `include` (an ID list), or a parent's less
// `exclude`, of one status and mime type, in an order.
export type AttachmentQuery = { include?: string; post_parent?: number; exclude?: string; post_status: string; post_mime_type: string; order: string; orderby: string };
// @ports wp-includes/post.php get_posts 7.2 (post_type attachment; include as post__in, its count as the number of posts)
// @ports wp-includes/post.php get_children 7.2 (post_type attachment; the parent's, less exclude)
// @ports wp-includes/functions.php wp_parse_id_list 7.2
// The attachments asked for, in WP_Query's order (orderby: its column keys, space separated, sharing the order; post__in; rand).
export async function get_attachments(wp: WP, q: AttachmentQuery): Promise<Post[]> {
	const { wp_post_mime_type_where } = await import('./class-wp-query');
	const ids = (list: string) => [...new Set(list.split(/[\s,]+/).filter(Boolean).map(v => Math.abs(Math.trunc(Number(v)) || 0)))];
	const where = ["p.post_type = 'attachment'", 'p.post_status = ?'], args: (string | number)[] = [q.post_status];
	const include = q.include ? ids(q.include) : [];
	if (q.include) where.push(include.length ? `p.ID IN (${include.join(', ')})` : '0 = 1');
	else {
		if (q.post_parent !== undefined) { where.push('p.post_parent = ?'); args.push(q.post_parent); }
		const exclude = q.exclude ? ids(q.exclude) : [];
		if (exclude.length) where.push(`p.ID NOT IN (${exclude.join(', ')})`);
	}
	const mt = wp_post_mime_type_where(q.post_mime_type);
	if (mt.sql) { where.push(mt.sql); args.push(...mt.args); }
	const column: Record<string, string> = { date: 'p.post_date', title: 'p.post_title', modified: 'p.post_modified', ID: 'p.ID', author: 'p.post_author', name: 'p.post_name', parent: 'p.post_parent', menu_order: 'p.menu_order' };
	const order = q.order.toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
	// (WP_Query::parse_orderby(): rand is RAND(), no order after it)
	if (q.orderby.trim() === 'rand') return (await wp.db.prepare(`SELECT p.* FROM wp_posts p WHERE ${where.join(' AND ')} ORDER BY RANDOM()`).bind(...args).all<Post>()).results;
	const by = q.orderby.split(/[\s,]+/).filter(k => column[k]).map(k => `${column[k]}${k === 'title' ? ' COLLATE NOCASE' : ''} ${order}`);
	let order_by = by.length ? by.join(', ') : `p.post_date ${order}, p.ID ${order}`;
	if (q.orderby === 'post__in' && include.length) order_by = `CASE p.ID ${include.map((id, i) => `WHEN ${id} THEN ${i}`).join(' ')} END`;
	return (await wp.db.prepare(`SELECT p.* FROM wp_posts p WHERE ${where.join(' AND ')} ORDER BY ${order_by}`).bind(...args).all<Post>()).results;
}
