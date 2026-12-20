// ← wp-admin/post.php: actions on a single post: Quick Draft save, trash, restore, delete.
import type { Context } from 'hono';
import { html as h } from '../html';
import { can_post, current_user_can } from '../wp-includes/capabilities';
import { current_time_mysql, wp_die, wp_get_referer, wp_nonce_ays } from '../wp-includes/functions';
import { wp_verify_nonce } from '../wp-includes/pluggable';
import { get_post, wp_delete_post, wp_trash_post, wp_untrash_post } from '../wp-includes/post';
import { admin_url, nocache_headers, type WP } from '../wp-settings';
import { add_query_arg, remove_query_arg } from '../wp-includes/functions';
import { wp_dashboard_quick_press } from './includes/dashboard';

// @ports wp-includes/pluggable.php wp_redirect 7.2
export const wp_redirect = (wp: WP, location: string) => {
	const headers = new Headers({ ...nocache_headers, Location: location });
	for (const ck of wp.cookies) headers.append('Set-Cookie', ck);
	return new Response(null, { status: 302, headers });
};

const html = (body: string) => new Response(body, { headers: { 'Content-Type': 'text/html; charset=UTF-8' } });

export async function post_php(c: Context, wp: WP): Promise<Response> {
	const form = c.req.method === 'POST' ? await c.req.parseBody() : {};
	const req = (k: string) => (typeof form[k] === 'string' ? (form[k] as string) : wp.url.searchParams.get(k) ?? '');
	const post_id = Number(req('post') || req('post_ID')) || 0;
	const post = post_id ? await get_post(wp, post_id) : null;
	// Where to go back to: the list the user came from (never post.php itself).
	let sendback = wp_get_referer(wp);
	if (!sendback || sendback.includes('post.php') || sendback.includes('post-new.php')) {
		sendback = admin_url(wp, 'edit.php');
		if (post && post.post_type !== 'post') sendback = add_query_arg({ post_type: post.post_type }, sendback);
	} else {
		sendback = remove_query_arg(['trashed', 'untrashed', 'deleted', 'ids'], sendback);
	}
	switch (req('action')) {
		// @ports wp-admin/post.php trash 7.2
		case 'trash': {
			if (!wp_verify_nonce(wp, req('_wpnonce'), `trash-post_${post_id}`)) return wp_nonce_ays(wp, '');
			if (!post) return wp_die(h`The item you are trying to move to the Trash no longer exists.`, '', 410);
			if (!(await can_post(wp, post, 'delete'))) return wp_die(h`Sorry, you are not allowed to move this item to the Trash.`, '', 403);
			if (!(await wp_trash_post(wp, post_id))) return wp_die(h`Error in moving the item to Trash.`, '', 500);
			return wp_redirect(wp, add_query_arg({ trashed: 1, ids: post_id }, sendback));
		}
		// @ports wp-admin/post.php untrash 7.2
		case 'untrash': {
			if (!wp_verify_nonce(wp, req('_wpnonce'), `untrash-post_${post_id}`)) return wp_nonce_ays(wp, '');
			if (!post) return wp_die(h`The item you are trying to restore from the Trash no longer exists.`, '', 410);
			if (!(await can_post(wp, post, 'delete'))) return wp_die(h`Sorry, you are not allowed to restore this item from the Trash.`, '', 403);
			if (!(await wp_untrash_post(wp, post_id))) return wp_die(h`Error in restoring the item from Trash.`, '', 500);
			return wp_redirect(wp, add_query_arg({ untrashed: 1, ids: post_id }, sendback));
		}
		// @ports wp-admin/post.php delete 7.2
		case 'delete': {
			if (!wp_verify_nonce(wp, req('_wpnonce'), `delete-post_${post_id}`)) return wp_nonce_ays(wp, '');
			if (!post) return wp_die(h`This item has already been deleted.`, '', 410);
			if (!(await can_post(wp, post, 'delete'))) return wp_die(h`Sorry, you are not allowed to delete this item.`, '', 403);
			if (!(await wp_delete_post(wp, post_id))) return wp_die(h`Error in deleting the item.`, '', 500);
			return wp_redirect(wp, add_query_arg({ deleted: 1 }, sendback));
		}
		// @ports wp-admin/post.php post-quickdraft-save 7.2
		case 'post-quickdraft-save': {
			if (!wp_verify_nonce(wp, req('_wpnonce'), 'add-post')) return html(await wp_dashboard_quick_press(wp, 'Unable to submit this form, please refresh and try again.'));
			if (!(await current_user_can(wp, 'edit_posts'))) return html('');
			const title = req('post_title').trim(), content = req('content').trim();
			if (!title && !content) return html(await wp_dashboard_quick_press(wp, 'Cannot create a draft post with empty title and content.'));
			const body = content && !content.includes('<!-- wp:paragraph -->')
				? `<!-- wp:paragraph -->${content.replace(/\r\n|\r|\n/g, '<br />')}<!-- /wp:paragraph -->` : content;
			const now = current_time_mysql();
			// @ports wp-admin/includes/post.php edit_post 7.2 (auto-draft -> draft)
			await wp.db.prepare(`UPDATE wp_posts SET post_title = ?, post_content = ?, post_status = 'draft', post_date = ?, post_modified = ?, post_modified_gmt = ?,
				comment_status = ?, ping_status = ? WHERE ID = ? AND post_status = 'auto-draft' AND post_author = ?`)
				.bind(title, body, now, now, now, wp.options.get('default_comment_status') ?? 'open', wp.options.get('default_ping_status') ?? 'open', Number(req('post_ID')), wp.user!.ID).run();
			return html(await wp_dashboard_quick_press(wp, 'Draft created successfully.', 'success'));
		}
	}
	return new Response('', { status: 302, headers: { Location: `${wp.siteurl}/wp-admin/edit.php` } });
}
