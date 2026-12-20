// ← wp-includes/class-wp-theme-json-resolver.php: the user's global styles post (Site Editor > Styles).
// What theme.json itself resolves to is dumped from WordPress for now (block-editor.json, registered.json).
import type { WP } from '../wp-settings';
import { current_time_mysql } from './functions';
import { ACTIVE_THEME } from './rest-api';

// @ports wp-includes/class-wp-theme-json-resolver.php WP_Theme_JSON_Resolver::get_user_data_from_wp_global_styles 7.2 (create_post)
// @ports wp-includes/class-wp-theme-json-resolver.php WP_Theme_JSON_Resolver::get_user_global_styles_post_id 7.2
export async function get_user_global_styles_post_id(wp: WP, stylesheet = ACTIVE_THEME): Promise<number> {
	const name = `wp-global-styles-${encodeURIComponent(stylesheet)}`;
	const found = await wp.db.prepare("SELECT p.ID FROM wp_posts p JOIN wp_term_relationships r ON r.object_id = p.ID JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id JOIN wp_terms t ON t.term_id = tt.term_id WHERE p.post_type = 'wp_global_styles' AND p.post_status = 'publish' AND tt.taxonomy = 'wp_theme' AND t.slug = ? ORDER BY p.post_date DESC LIMIT 1")
		.bind(stylesheet).first<{ ID: number }>();
	if (found) return found.ID;
	if (!wp.user) return 0;
	const now = current_time_mysql();
	const res = await wp.db.prepare(`INSERT INTO wp_posts (post_author, post_date, post_date_gmt, post_content, post_title, post_excerpt, post_status, comment_status, ping_status, post_name, post_modified, post_modified_gmt, post_type, to_ping, pinged, post_content_filtered, guid)
		VALUES (?, ?, ?, ?, 'Custom Styles', '', 'publish', 'closed', 'closed', ?, ?, ?, 'wp_global_styles', '', '', '', '')`)
		.bind(wp.user.ID, now, now, '{"version": 3, "isGlobalStylesUserThemeJSON": true }', name, now, now).run();
	const id = res.meta.last_row_id;
	await wp.db.prepare('UPDATE wp_posts SET guid = ? WHERE ID = ?').bind(`${wp.siteurl}/?p=${id}`, id).run();
	let term = await wp.db.prepare("SELECT tt.term_taxonomy_id tt FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = 'wp_theme' AND t.slug = ?").bind(stylesheet).first<{ tt: number }>();
	if (!term) {
		const t = await wp.db.prepare('INSERT INTO wp_terms (name, slug, term_group) VALUES (?, ?, 0)').bind(stylesheet, stylesheet).run();
		const tt = await wp.db.prepare("INSERT INTO wp_term_taxonomy (term_id, taxonomy, description, parent, count) VALUES (?, 'wp_theme', '', 0, 0)").bind(t.meta.last_row_id).run();
		term = { tt: tt.meta.last_row_id };
	}
	await wp.db.prepare('INSERT INTO wp_term_relationships (object_id, term_taxonomy_id, term_order) VALUES (?, ?, 0)').bind(id, term.tt).run();
	await wp.db.prepare('UPDATE wp_term_taxonomy SET count = count + 1 WHERE term_taxonomy_id = ?').bind(term.tt).run();
	return id;
}
