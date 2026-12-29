// ← wp-admin/includes/post.php
import type { PhpValue } from '../../php';
import type { WP } from '../../wp-settings';
import { can_post, current_user_can } from '../../wp-includes/capabilities';
import type { Post } from '../../wp-includes/class-wp-query';
import { sanitize_title } from '../../wp-includes/formatting';
import { get_page_uri, get_permalink } from '../../wp-includes/link-template';
import { current_time_mysql } from '../../wp-includes/functions';
import { get_post, stick_post, unstick_post, update_post_meta, wp_set_post_terms, wp_unique_post_slug, wp_update_post, type PostUpdate } from '../../wp-includes/post';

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

type Fields = Record<string, PhpValue>;
const str = (v: PhpValue | undefined) => (v === undefined || v === null ? '' : String(v));

// @ports wp-admin/includes/post.php _wp_translate_postdata 7.2 (author, status and date rules)
// The changes a form asks for, as the user may make them. A string is an error to show.
async function translate_postdata(wp: WP, post: Post, d: Fields): Promise<PostUpdate | string> {
	const can = (cap: string) => current_user_can(wp, cap);
	const author = Number(d.post_author) || wp.user!.ID;
	if (author !== wp.user!.ID && !(await can('edit_others_posts'))) return 'Sorry, you are not allowed to edit posts as this user.';
	let status = str(d.post_status) || post.post_status;
	if (status === 'private' && !(await can('publish_posts'))) status = post.post_status || 'pending';
	if (['publish', 'future'].includes(status) && !(await can('publish_posts')) && !['publish', 'future'].includes(post.post_status)) status = 'pending';
	const update: PostUpdate = { post_author: author, post_status: status, comment_status: str(d.comment_status) || 'closed', ping_status: str(d.ping_status) || 'closed' };
	if (d.post_title !== undefined) update.post_title = str(d.post_title);
	if (d.post_name !== undefined) update.post_name = str(d.post_name);
	if (d.post_password !== undefined && (await can('publish_posts'))) update.post_password = str(d.post_password);
	if (d.page_template !== undefined) update.page_template = str(d.page_template);
	if (d.post_parent !== undefined) update.post_parent = await wp_check_post_hierarchy_for_loops(wp, Math.max(0, Number(d.post_parent) || 0), post.ID);
	if (d.menu_order !== undefined) update.menu_order = Number(d.menu_order) || 0;
	if (d.edit_date) {
		const n = (k: string) => Number(d[k]) || 0;
		const date = `${String(n('aa') || new Date().getUTCFullYear()).padStart(4, '0')}-${String(n('mm')).padStart(2, '0')}-${String(Math.min(31, n('jj'))).padStart(2, '0')} ${String(n('hh') % 24).padStart(2, '0')}:${String(n('mn') % 60).padStart(2, '0')}:${String(n('ss') % 60).padStart(2, '0')}`;
		const [y, m, day] = [n('aa'), n('mm'), n('jj')];
		if (new Date(Date.UTC(y, m - 1, day)).getUTCDate() !== day) return 'Invalid date.';
		if (date !== post.post_date) { update.post_date = date; update.post_date_gmt = date; }
	}
	return update;
}

// @ports wp-includes/post.php wp_check_post_hierarchy_for_loops 7.2 (a page can't sit under itself or its own children)
async function wp_check_post_hierarchy_for_loops(wp: WP, parent: number, id: number): Promise<number> {
	for (let p = parent, n = 0; p && n < 100; n++) {
		if (p === id) return 0;
		p = (await wp.db.prepare('SELECT post_parent FROM wp_posts WHERE ID = ?').bind(p).first<{ post_parent: number }>())?.post_parent ?? 0;
	}
	return parent;
}

// @ports wp-admin/includes/post.php edit_post 7.2 (the fields Quick Edit sends)
export async function edit_post(wp: WP, post: Post, d: Fields): Promise<string | null> {
	if (d.keep_private === 'private') { d.post_status = 'private'; d.post_password = ''; }
	else d.post_status = d._status;
	const update = await translate_postdata(wp, post, d);
	if (typeof update === 'string') return update;
	// Drafts get a unique slug too when one is typed in (wp_ajax_inline_save's "fake published" hack).
	if (update.post_name && ['draft', 'pending'].includes(post.post_status)) update.post_name = await wp_unique_post_slug(wp, sanitize_title(update.post_name), post.ID, 'publish', post.post_type);
	await wp_update_post(wp, post.ID, update);
	if (d.post_category !== undefined) await wp_set_post_terms(wp, post.ID, 'category', Object.values(d.post_category as Record<string, string>).map(Number).filter(Boolean));
	const tax = d.tax_input as Record<string, string> | undefined;
	if (tax?.post_tag !== undefined) await wp_set_post_terms(wp, post.ID, 'post_tag', String(tax.post_tag).split(','));
	await update_post_meta(wp, post.ID, '_edit_last', wp.user!.ID);
	if (post.post_type === 'post' && (await current_user_can(wp, 'edit_others_posts')) && (await current_user_can(wp, 'publish_posts'))) {
		if (d.sticky) await stick_post(wp, post.ID); else await unstick_post(wp, post.ID);
	}
	return null;
}

// @ports wp-admin/includes/post.php edit_post 7.2 (the post editor's form: the block editor's meta box form, posted by its meta
// box loader with the post's comment and ping status and author; the classic form's title, content, excerpt, slug, parent,
// order, template and password. Post formats, dates, custom fields and taxonomy boxes posted from a form are not ported yet)
// @ports wp-admin/includes/post.php _wp_get_allowed_postdata 7.2
export async function edit_post_form(wp: WP, d: Fields): Promise<number> {
	const id = Number(d.post_ID) || 0;
	const post = await get_post(wp, id);
	if (!post) throw new Error(`edit_post: no post ${id}.`);
	if (!(await can_post(wp, post, 'edit'))) throw new Error(post.post_type === 'page' ? 'Sorry, you are not allowed to edit this page.' : 'Sorry, you are not allowed to edit this post.');
	for (const k of ['post_format', 'meta', 'deletemeta', 'metakeyinput', 'metakeyselect', 'post_category', 'newcategory']) {
		// (add_meta: the Custom Fields box's key list left at "— Select —" adds nothing)
		if (k === 'metakeyselect' && String(d[k] ?? '').trim() === '#NONE#') continue;
		if (d[k] !== undefined && d[k] !== '' && d[k] !== null) throw new Error(`edit_post with ${k} from a form is not ported yet.`);
	}
	let status = d.post_status !== undefined && d.post_status !== '' ? String(d.post_status).toLowerCase().replace(/[^a-z0-9_-]/g, '') : undefined; // sanitize_key
	if (status === 'inherit') status = undefined;
	d = { ...d };
	// The Publish box's visibility.
	if (d.visibility === 'public') d.post_password = '';
	else if (d.visibility === 'password') delete d.sticky;
	else if (d.visibility === 'private') { status = 'private'; d.post_password = ''; delete d.sticky; }
	// The Publish box's date: edited when a field differs from the date the form was printed with.
	if (['aa', 'mm', 'jj', 'hh', 'mn'].some(u => str(d[`hidden_${u}`]) !== '' && str(d[`hidden_${u}`]) !== '0' && str(d[`hidden_${u}`]) !== str(d[u]))) d.edit_date = '1';
	if (d.edit_date && str(d.edit_date) !== '0') throw new Error("edit_post with a date changed in the Publish box is not ported yet (the site's time zone).");
	delete d.edit_date;
	// _wp_translate_postdata's buttons (the classic form's "Save Draft" and "Update" are named save: the status field decides),
	// then no status: the previous one (an auto-draft becomes a draft)
	if (d.saveasdraft !== undefined && d.saveasdraft !== '') status = 'draft';
	if (d.saveasprivate !== undefined && d.saveasprivate !== '') status = 'private';
	if (d.publish !== undefined && d.publish !== '' && status !== 'private') status = 'publish';
	if (d.advanced !== undefined && d.advanced !== '') status = 'draft';
	if (d.pending !== undefined && d.pending !== '') status = 'pending';
	const fields: Fields = { ...d, post_status: status ?? (post.post_status === 'auto-draft' ? 'draft' : post.post_status) };
	if (d.content !== undefined) fields.post_content = d.content;
	if (d.excerpt !== undefined) fields.post_excerpt = d.excerpt;
	if (d.parent_id !== undefined) fields.post_parent = Number(d.parent_id) || 0;
	if (d.post_author_override) fields.post_author = Number(d.post_author_override);
	const update = await translate_postdata(wp, post, fields);
	if (typeof update === 'string') throw new Error(update);
	// Convert taxonomy input to term IDs, to avoid ambiguity (each taxonomy's meta_box_sanitize_cb: a checkbox list's ids, a tag box's
	// names, as the ids of the terms that exist)
	// @ports wp-admin/includes/post.php edit_post 7.2 (tax_input)
	// @ports wp-admin/includes/meta-boxes.php taxonomy_meta_box_sanitize_cb_checkboxes 7.2
	// @ports wp-admin/includes/meta-boxes.php taxonomy_meta_box_sanitize_cb_input 7.2
	if (d.tax_input !== undefined && d.tax_input !== '' && d.tax_input !== null) {
		const { get_taxonomy, get_terms_query } = await import('../../wp-includes/taxonomy');
		update.tax_input = {};
		for (const [taxonomy, given] of Object.entries(d.tax_input as Record<string, PhpValue>)) {
			const tax = get_taxonomy(wp, taxonomy);
			const list = Array.isArray(given) ? given : given && typeof given === 'object' ? Object.values(given) : null;
			if (tax?.hierarchical) { update.tax_input[taxonomy] = (list ?? [given]).map(t => parseInt(String(t), 10) || 0); continue; }
			const names = list ? list.map(String) : String(given ?? '').replace(/^[ \n\t\r\0\x0B,]+|[ \n\t\r\0\x0B,]+$/g, '').split(',');
			const clean: (number | string)[] = [];
			for (const term of names) {
				if (!term || term === '0') continue; // empty()
				const found = await get_terms_query(wp, { taxonomy, name: term });
				clean.push(found.length ? found[0].term_id : term);
			}
			update.tax_input[taxonomy] = clean;
		}
	}
	if (fields.post_content !== undefined) update.post_content = str(fields.post_content);
	if (fields.post_excerpt !== undefined) update.post_excerpt = str(fields.post_excerpt);
	await update_post_meta(wp, id, '_edit_last', wp.user!.ID);
	// wp_insert_post's _thumbnail_id (the Featured Image box's field; -1: none): the post types here support thumbnails.
	if (d._thumbnail_id !== undefined && d._thumbnail_id !== '') {
		const thumbnail_id = Math.trunc(Number(d._thumbnail_id)) || 0;
		const { delete_post_meta, get_post_meta } = await import('../../wp-includes/post');
		if (thumbnail_id === -1) await delete_post_meta(wp, id, '_thumbnail_id');
		else if (thumbnail_id && String(await get_post_meta(wp, id, '_thumbnail_id')) !== String(thumbnail_id)) throw new Error('edit_post with a featured image set from the form (set_post_thumbnail) is not ported yet.');
	}
	await wp_update_post(wp, id, update);
	const { wp_set_post_lock } = await import('../../wp-includes/post');
	await wp_set_post_lock(wp, id);
	if ((await current_user_can(wp, 'edit_others_posts')) && (await current_user_can(wp, 'publish_posts'))) {
		if (d.sticky) await stick_post(wp, id); else await unstick_post(wp, id);
	}
	return id;
}

// @ports wp-admin/includes/post.php bulk_edit_posts 7.2 (author, template, comments, pings, status, sticky)
export async function bulk_edit_posts(wp: WP, d: Fields, ids: number[]): Promise<{ updated: number; skipped: number; locked: number }> {
	const shared: Fields = { ...d, post_status: str(d._status) === '-1' ? '' : d._status ?? '' };
	for (const f of ['post_author', 'post_status', 'post_password', 'page_template', 'comment_status', 'ping_status', 'sticky', 'post_parent']) {
		if (shared[f] === '' || shared[f] === '-1') delete shared[f];
	}
	let updated = 0, skipped = 0;
	for (const id of ids) {
		const post = await get_post(wp, id);
		if (!post || !(await can_post(wp, post, 'edit'))) { skipped++; continue; }
		const fields: Fields = { ...shared, post_status: shared.post_status || post.post_status };
		for (const f of ['comment_status', 'ping_status', 'post_author'] as const) if (fields[f] === undefined) fields[f] = post[f];
		const update = await translate_postdata(wp, post, fields);
		if (typeof update === 'string') { skipped++; continue; }
		if (['future', 'draft'].includes(post.post_status) && update.post_status === 'publish') { update.post_date = current_time_mysql(); update.post_date_gmt = update.post_date; }
		await wp_update_post(wp, id, update);
		await update_post_meta(wp, id, '_edit_last', wp.user!.ID);
		updated++;
		if (shared.sticky !== undefined && (await current_user_can(wp, 'edit_others_posts'))) {
			if (shared.sticky === 'sticky') await stick_post(wp, id); else await unstick_post(wp, id);
		}
	}
	return { updated, skipped, locked: 0 };
}

// @ports wp-admin/includes/post.php get_sample_permalink 7.2
// [permalink with %postname% left in, the slug it would get]; drafts are treated as published.
export async function get_sample_permalink(wp: WP, post: Post): Promise<[string, string]> {
	const sample = { ...post };
	if (['auto-draft', 'draft', 'pending', 'future'].includes(post.post_status)) {
		sample.post_status = 'publish';
		sample.post_name = sanitize_title(post.post_name || post.post_title) || String(post.ID);
	}
	sample.post_name = await wp_unique_post_slug(wp, sample.post_name, post.ID, sample.post_status, post.post_type);
	let permalink = get_permalink(wp, sample, true).replace(`%${post.post_type}%`, '%pagename%');
	// A page's sample permalink keeps its parents' path.
	if (post.post_type === 'page') {
		let uri = get_page_uri(wp, post).replace(/\/+$/, '');
		uri = uri.includes('/') ? uri.slice(0, uri.lastIndexOf('/') + 1).replace(/\/+$/, '') : '';
		permalink = permalink.replace('%pagename%', `${uri ? `${uri}/` : ''}%pagename%`);
	}
	return [permalink, sample.post_name];
}
