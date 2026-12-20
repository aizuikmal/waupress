// ← wp-admin/post.php: actions on a single post. So far: the dashboard's Quick Draft save.
import type { Context } from 'hono';
import { current_user_can } from '../wp-includes/capabilities';
import { current_time_mysql } from '../wp-includes/functions';
import { wp_verify_nonce } from '../wp-includes/pluggable';
import type { WP } from '../wp-settings';
import { wp_dashboard_quick_press } from './includes/dashboard';

const html = (body: string) => new Response(body, { headers: { 'Content-Type': 'text/html; charset=UTF-8' } });

export async function post_php(c: Context, wp: WP): Promise<Response> {
	const form = c.req.method === 'POST' ? await c.req.parseBody() : {};
	const req = (k: string) => (typeof form[k] === 'string' ? (form[k] as string) : wp.url.searchParams.get(k) ?? '');
	switch (req('action')) {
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
