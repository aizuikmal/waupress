// ← wp-includes/rest-api/endpoints/class-wp-rest-autosaves-controller.php
// /wp/v2/posts/<id>/autosaves: the editor's periodic saves. On the author's own draft an autosave
// updates the post itself; otherwise it is kept as the user's autosave revision.
import type { WP } from '../../../wp-settings';
import { can_post } from '../../capabilities';
import type { Post } from '../../class-wp-query';
import { get_post, wp_check_post_lock, wp_save_post_revision, wp_update_post } from '../../post';
import { CREATABLE, READABLE, rest_ensure_response, route, type WP_REST_Request, type WP_REST_Response } from '../../rest-api';
import { get_items_permissions_check, get_parent, prepare_revision_for_response } from './class-wp-rest-revisions-controller';

const str = (v: unknown) => (typeof v === 'string' ? v : v && typeof v === 'object' && 'raw' in v ? String((v as { raw: unknown }).raw) : undefined);

// @ports wp-includes/rest-api/endpoints/class-wp-rest-autosaves-controller.php WP_REST_Autosaves_Controller::get_items 7.2
async function get_items(wp: WP, req: WP_REST_Request) {
	const parent = (await get_parent(wp, req)) as Post;
	const rows = (await wp.db.prepare("SELECT * FROM wp_posts WHERE post_parent = ? AND post_type = 'revision' AND post_name LIKE ? ORDER BY post_date DESC, ID DESC")
		.bind(parent.ID, `${parent.ID}-autosave%`).all<Post>()).results;
	return rest_ensure_response(await Promise.all(rows.map(r => prepare_revision_for_response(wp, r, parent, String(req.params.context ?? 'view'), true))));
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-autosaves-controller.php WP_REST_Autosaves_Controller::create_item 7.2
// @ports wp-includes/rest-api/endpoints/class-wp-rest-autosaves-controller.php WP_REST_Autosaves_Controller::create_post_autosave 7.2
async function create_item(wp: WP, req: WP_REST_Request): Promise<WP_REST_Response> {
	const post = (await get_parent(wp, req)) as Post;
	const fields = { post_title: str(req.params.title), post_content: str(req.params.content), post_excerpt: str(req.params.excerpt) };
	const draft = post.post_status === 'draft' || post.post_status === 'auto-draft';
	let id = post.ID;
	if (draft && post.post_author === wp.user!.ID && !(await wp_check_post_lock(wp, post.ID))) {
		await wp_update_post(wp, post.ID, fields, true);
	} else {
		const ws = (v: string) => v.replace(/\s+/g, ' ');
		const changed = (['post_title', 'post_content', 'post_excerpt'] as const).some(f => fields[f] !== undefined && ws(fields[f]!) !== ws(post[f]));
		const old = await wp.db.prepare("SELECT ID FROM wp_posts WHERE post_parent = ? AND post_type = 'revision' AND post_name LIKE ? AND post_author = ?").bind(post.ID, `${post.ID}-autosave%`, wp.user!.ID).first<{ ID: number }>();
		if (!changed && old) id = old.ID;
		else {
			// One autosave per user: the old one is replaced.
			if (old) await wp.db.prepare('DELETE FROM wp_posts WHERE ID = ?').bind(old.ID).run();
			id = (await wp_save_post_revision(wp, post.ID, true, Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined))))!;
		}
	}
	const saved = (await get_post(wp, id))!;
	return prepare_revision_for_response(wp, saved, post, 'edit', true);
}

export const routes = [
	route('/wp/v2/(?P<base>posts|pages)/(?P<id>[\\d]+)/autosaves',
		{ methods: READABLE, callback: get_items, permission: get_items_permissions_check },
		{ methods: CREATABLE, callback: create_item, permission: async (wp, req) => {
			const parent = await get_parent(wp, req);
			return 'ID' in parent && (await can_post(wp, parent, 'edit')) ? true : get_items_permissions_check(wp, req);
		} }),
];
