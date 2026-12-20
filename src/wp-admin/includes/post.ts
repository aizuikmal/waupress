// ← wp-admin/includes/post.php
import type { WP } from '../../wp-settings';
import { current_time_mysql } from '../../wp-includes/functions';

// @ports wp-admin/includes/post.php get_default_post_to_edit 7.2 (create_in_db: an auto-draft row)
export async function get_default_post_to_edit(wp: WP, post_type = 'post'): Promise<number> {
	const now = current_time_mysql();
	const res = await wp.db.prepare(`INSERT INTO wp_posts (post_author, post_date, post_date_gmt, post_title, post_status, post_type, post_modified, post_modified_gmt, comment_status, ping_status)
		VALUES (?, ?, ?, 'Auto Draft', 'auto-draft', ?, ?, ?, ?, ?)`)
		.bind(wp.user!.ID, now, '0000-00-00 00:00:00', post_type, now, now, wp.options.get('default_comment_status') ?? 'open', wp.options.get('default_ping_status') ?? 'open').run();
	const id = res.meta.last_row_id;
	await wp.db.prepare('UPDATE wp_posts SET guid = ? WHERE ID = ?').bind(`${wp.siteurl}/?p=${id}`, id).run();
	return id;
}
