// ← wp-admin/post.php: actions on a single post: Quick Draft save, trash, restore, delete.
import type { Context } from 'hono';
import { html as h } from '../html';
import { can_post, current_user_can } from '../wp-includes/capabilities';
import { current_time_mysql, wp_die, wp_get_referer, wp_nonce_ays } from '../wp-includes/functions';
import { wp_verify_nonce } from '../wp-includes/pluggable';
import { get_post, get_post_meta, get_post_type_object, post_type_supports, update_post_meta, wp_set_post_terms, wp_delete_attachment, wp_delete_post, wp_trash_post, wp_untrash_post, wp_save_post_revision, wp_update_post, type PostUpdate } from '../wp-includes/post';
import { admin_url, nocache_headers, type WP } from '../wp-settings';
import { add_query_arg, remove_query_arg } from '../wp-includes/functions';
import { wp_dashboard_quick_press } from './includes/dashboard';
import { get_default_post_to_edit } from './includes/post';
import { edit_form_blocks } from './edit-form-blocks';
import { edit_form_advanced, edit_form_advanced_post } from './edit-form-advanced';
import { parse_request } from '../php';
import { apply_filters } from '../wp-includes/plugin';
import type { Post } from '../wp-includes/class-wp-query';

// @ports wp-includes/post.php use_block_editor_for_post_type 7.2 (a type shown in REST, supporting the editor)
// @ports wp-includes/post.php use_block_editor_for_post 7.2 (the meta box loader, which saves the block editor's meta boxes
// through the classic form, is not ported yet)
async function use_block_editor_for_post(wp: WP, post: Post): Promise<boolean> {
	if (wp.url.searchParams.has('meta-box-loader')) throw new Error("The block editor's meta box loader (saving meta boxes) is not ported yet.");
	const type_object = get_post_type_object(wp, post.post_type);
	const for_type = await apply_filters(wp, 'use_block_editor_for_post_type', !!type_object?.show_in_rest && post_type_supports(wp, post.post_type, 'editor'), post.post_type);
	return (wp.globals.use_block_editor = await apply_filters(wp, 'use_block_editor_for_post', for_type, post) as boolean);
}
// The classic editor's screen (edit-form-advanced.php for posts and pages; a theme turns it on: Divi's "Enable Classic
// Editor" option, under which its Backend Builder lives). A page being edited is ported (edit-form-advanced.ts).
const classic_editor = (wp: WP, post: Post): Promise<Response> => {
	if (post.post_status === 'auto-draft') throw new Error(`WordPress's classic editor for a new ${post.post_type} (post-new.php) is not ported yet.`);
	return edit_form_advanced_post(wp, post);
};

// @ports wp-admin/post-new.php 7.2 (posts and pages)
export async function post_new_php(wp: WP): Promise<Response> {
	const type = wp.url.searchParams.get('post_type') ?? 'post';
	if (!['post', 'page'].includes(type)) return wp_die(h`Invalid post type.`);
	if (!(await current_user_can(wp, type === 'page' ? 'edit_pages' : 'edit_posts')))
		return wp_die(h`<h1>You need a higher level of permission.</h1><p>Sorry, you are not allowed to create posts as this user.</p>`, '', 403);
	const post = (await get_post(wp, await get_default_post_to_edit(wp, type)))!;
	if (!(await use_block_editor_for_post(wp, post))) return classic_editor(wp, post);
	return edit_form_blocks(wp, { ...post, post_title: '' }, { title: type === 'page' ? 'Add Page' : 'Add Post', hook_suffix: 'post-new.php', submenu_file: type === 'page' ? 'post-new.php?post_type=page' : 'post-new.php' });
}

// @ports wp-includes/pluggable.php wp_redirect 7.2
export const wp_redirect = (wp: WP, location: string) => {
	const headers = new Headers({ ...nocache_headers, Location: location });
	for (const ck of wp.cookies) headers.append('Set-Cookie', ck);
	return new Response(null, { status: 302, headers });
};

// @ports wp-admin/post.php editpost 7.2 (posts, pages and a theme's post type: the block editor's meta box form, the classic form)
// @ports wp-admin/includes/post.php redirect_post 7.2 (no custom fields form)
async function editpost(wp: WP, c: Context, form: Record<string, string | File>): Promise<Response> {
	const data = parse_request(await c.req.parseBody({ all: true }) as Record<string, string>);
	void form;
	wp.globals.post_data = data; // $_POST, for the save_post callbacks
	const { edit_post_form } = await import('./includes/post');
	const post_id = await edit_post_form(wp, data);
	// Session cookie flag that the post was saved.
	const saving = (wp.req.headers.get('cookie') ?? '').split(';').map(x => x.trim()).find(x => x.startsWith('wp-saving-post='));
	if (saving && decodeURIComponent(saving.slice('wp-saving-post='.length)) === `${post_id}-check`) {
		wp.cookies.push(`wp-saving-post=${post_id}-saved; expires=${new Date(Date.now() + 86400_000).toUTCString()}; Max-Age=86400; path=/wp-admin${wp.url.protocol === 'https:' ? '; secure' : ''}`);
	}
	if (typeof data.addmeta === 'string' && data.addmeta || typeof data.deletemeta === 'string' && data.deletemeta) throw new Error("The classic editor's custom fields form is not ported yet.");
	const saved = (await get_post(wp, post_id))!;
	let location: string;
	if (data.save !== undefined || data.publish !== undefined) {
		const status = saved.post_status;
		const message = status === 'pending' ? 8 : status === 'future' ? 9 : status === 'draft' ? 10 : data.publish !== undefined ? 6 : 1;
		location = `${admin_url(wp, `post.php?post=${post_id}&action=edit`)}&message=${message}`; // add_query_arg( 'message', …, get_edit_post_link( $post_id, 'url' ) )
	} else {
		location = `${admin_url(wp, `post.php?post=${post_id}&action=edit`)}&message=4`;
	}
	return wp_redirect(wp, await apply_filters(wp, 'redirect_post_location', location, post_id));
}

const html = (body: string) => new Response(body, { headers: { 'Content-Type': 'text/html; charset=UTF-8' } });

export async function post_php(c: Context, wp: WP): Promise<Response> {
	const form = c.req.method === 'POST' ? await c.req.parseBody() : {};
	const req = (k: string) => (typeof form[k] === 'string' ? (form[k] as string) : wp.url.searchParams.get(k) ?? '');
	const post_id = Number(req('post') || req('post_ID')) || 0;
	const post = post_id ? await get_post(wp, post_id) : null;
	// Where to go back to: the list the user came from (never post.php itself).
	let sendback = wp_get_referer(wp);
	if (!sendback || sendback.includes('post.php') || sendback.includes('post-new.php')) {
		sendback = admin_url(wp, post?.post_type === 'attachment' ? 'upload.php' : 'edit.php');
		if (post && !['post', 'attachment'].includes(post.post_type)) sendback = add_query_arg({ post_type: post.post_type }, sendback);
	} else {
		sendback = remove_query_arg(['trashed', 'untrashed', 'deleted', 'ids'], sendback);
	}
	switch (req('action')) {
		// @ports wp-admin/post.php edit 7.2
		case 'edit': {
			if (!post_id) return wp_redirect(wp, admin_url(wp, 'post.php'));
			if (!post) return wp_die(h`You attempted to edit an item that does not exist. Perhaps it was deleted?`, '', 404);
			// (a theme's post type with a screen: the Divi Library's layouts; others are not ported)
			if (!['post', 'page', 'attachment'].includes(post.post_type)) {
				if (!get_post_type_object(wp, post.post_type)?.show_ui) return wp_die(h`Sorry, you are not allowed to edit posts in this post type.`, '', 403);
				if (post.post_type !== 'et_pb_layout') throw new Error(`The editor for a ${post.post_type} is not ported yet.`);
			}
			if (!(await can_post(wp, post, 'edit'))) return wp_die(h`Sorry, you are not allowed to edit this item.`, '', 403);
			if (post.post_type === 'attachment') return edit_form_advanced(wp, post);
			if (post.post_status === 'trash') return wp_die(h`You cannot edit this item because it is in the Trash. Please restore it and try again.`, '', 409);
			const page = post.post_type === 'page';
			if (!(await use_block_editor_for_post(wp, post))) return classic_editor(wp, post);
			return edit_form_blocks(wp, post, { title: page ? 'Edit Page' : 'Edit Post', hook_suffix: 'post.php', submenu_file: page ? 'edit.php?post_type=page' : 'edit.php' });
		}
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
		// @ports wp-admin/post.php editpost 7.2 (attachments: the Edit Media form; posts save through REST)
		// @ports wp-admin/includes/post.php edit_post 7.2 (attachments)
		// @ports wp-admin/post.php redirect_post 7.2
		case 'editpost': {
			// The block editor's meta box loader: WP_Screen::get asks use_block_editor_for_post(), which checks its nonce.
			if (wp.url.searchParams.has('meta-box-loader') && !wp_verify_nonce(wp, wp.url.searchParams.get('meta-box-loader-nonce'), 'meta-box-loader')) return wp_nonce_ays(wp, '');
			if (!wp_verify_nonce(wp, req('_wpnonce'), `update-post_${post_id}`)) return wp_nonce_ays(wp, '');
			if (post && ['post', 'page', 'et_pb_layout'].includes(post.post_type)) return editpost(wp, c, form); // (a theme's: the Divi Library's layouts)
			if (!post || post.post_type !== 'attachment') return wp_die(h`Invalid post type.`, '', 400);
			if (!(await can_post(wp, post, 'edit'))) return wp_die(h`Sorry, you are not allowed to edit this post.`, '', 403);
			const update: PostUpdate = { post_title: req('post_title'), post_excerpt: req('excerpt'), post_content: req('content') };
			if (typeof form.post_name === 'string') update.post_name = form.post_name;
			// The Discussion box's checkboxes only count when the box was on the page (advanced_view).
			if (typeof form.advanced_view === 'string') { update.comment_status = req('comment_status') === 'open' ? 'open' : 'closed'; update.ping_status = req('ping_status') === 'open' ? 'open' : 'closed'; }
			const author = Number(req('post_author_override'));
			if (author && author !== post.post_author && (await current_user_can(wp, 'edit_others_posts'))) update.post_author = author;
			await wp_update_post(wp, post_id, update);
			if (typeof form._wp_attachment_image_alt === 'string') {
				const alt = form._wp_attachment_image_alt;
				if (String(await get_post_meta(wp, post_id, '_wp_attachment_image_alt')) !== alt) await update_post_meta(wp, post_id, '_wp_attachment_image_alt', alt.replace(/<[^>]*>/g, '').replace(/[\r\n\t ]+/g, ' ').trim());
			}
			await update_post_meta(wp, post_id, '_edit_last', wp.user!.ID);
			return wp_redirect(wp, `${admin_url(wp, `post.php?post=${post_id}&action=edit`)}&message=${typeof form.save === 'string' || typeof form.publish === 'string' ? 1 : 4}`);
		}
		// @ports wp-admin/post.php delete 7.2
		case 'delete': {
			if (!wp_verify_nonce(wp, req('_wpnonce'), `delete-post_${post_id}`)) return wp_nonce_ays(wp, '');
			if (!post) return wp_die(h`This item has already been deleted.`, '', 410);
			if (!(await can_post(wp, post, 'delete'))) return wp_die(h`Sorry, you are not allowed to delete this item.`, '', 403);
			if (post.post_type === 'attachment') { if (!(await wp_delete_attachment(wp, post_id))) return wp_die(h`Error in deleting the attachment.`, '', 500); }
			else if (!(await wp_delete_post(wp, post_id))) return wp_die(h`Error in deleting the item.`, '', 500);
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
			const saved = await wp.db.prepare(`UPDATE wp_posts SET post_title = ?, post_content = ?, post_status = 'draft', post_date = ?, post_modified = ?, post_modified_gmt = ?,
				comment_status = ?, ping_status = ? WHERE ID = ? AND post_status = 'auto-draft' AND post_author = ?`)
				.bind(title, body, now, now, now, wp.options.get('default_comment_status') ?? 'open', wp.options.get('default_ping_status') ?? 'open', Number(req('post_ID')), wp.user!.ID).run();
			// wp_insert_post: a post with no category gets the default one.
			await wp_set_post_terms(wp, Number(req('post_ID')), 'category', []);
			// wp_update_post's revision (wp_save_post_revision_on_insert): the new draft's first one.
			if (saved.meta.changes) await wp_save_post_revision(wp, Number(req('post_ID')));
			return html(await wp_dashboard_quick_press(wp, 'Draft created successfully.', 'success'));
		}
	}
	return new Response('', { status: 302, headers: { Location: `${wp.siteurl}/wp-admin/edit.php` } });
}
