// ← wp-includes/post.php: changing posts (status, trash, delete) and their meta.
import { maybe_serialize, maybe_unserialize, type PhpValue } from '../php';
import type { WP } from '../wp-settings';
import type { Post } from './class-wp-query';
import { current_time_mysql } from './functions';
import { get_option, update_option } from './option';

// @ports wp-includes/post.php get_post 7.2
export const get_post = (wp: WP, id: number) => wp.db.prepare('SELECT * FROM wp_posts WHERE ID = ?').bind(id).first<Post>();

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

// @ports wp-includes/taxonomy.php _update_post_term_count 7.2 (counts published posts)
export async function update_post_term_count(wp: WP, tt_ids: number[]) {
	for (const tt of tt_ids) {
		await wp.db.prepare(`UPDATE wp_term_taxonomy SET count = (SELECT COUNT(*) FROM wp_term_relationships r JOIN wp_posts p ON p.ID = r.object_id
			WHERE r.term_taxonomy_id = ? AND p.post_status = 'publish' AND p.post_type IN ('post', 'page')) WHERE term_taxonomy_id = ?`).bind(tt, tt).run();
	}
}
const post_tt_ids = async (wp: WP, id: number) =>
	(await wp.db.prepare('SELECT term_taxonomy_id t FROM wp_term_relationships WHERE object_id = ?').bind(id).all<{ t: number }>()).results.map(r => r.t);

// A status change as wp_update_post makes it: modified dates, the __trashed slug, term counts.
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
export async function wp_untrash_post(wp: WP, id: number, previous_status = false): Promise<boolean> {
	const post = await get_post(wp, id);
	if (!post || post.post_status !== 'trash') return false;
	const previous = String(await get_post_meta(wp, id, '_wp_trash_meta_status'));
	await delete_post_meta(wp, id, '_wp_trash_meta_status');
	await delete_post_meta(wp, id, '_wp_trash_meta_time');
	await set_post_status(wp, post, post.post_type === 'attachment' ? 'inherit' : previous_status && previous ? previous : 'draft');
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
