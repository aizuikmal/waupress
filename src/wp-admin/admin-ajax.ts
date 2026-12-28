// ← wp-admin/admin-ajax.php and wp-admin/includes/ajax-actions.php: the ajax calls of the admin screens.
// Add an action by writing its handler below and listing it in ACTIONS.
import { ajax_load_available_items, search_available_items_query } from '../wp-includes/class-wp-customize-nav-menus';
import type { Context } from 'hono';
import { current_time_mysql, mysql2date, wp_json_encode } from '../wp-includes/functions';
import { sanitize_option, sanitize_text_field } from '../wp-includes/formatting';
import { esc_html } from '../html';
import { createHash } from 'node:crypto';
import { parse_request, type PhpValue } from '../php';
import { can_post, current_user_can } from '../wp-includes/capabilities';
import { get_post, get_post_meta, get_post_type_object, update_post_meta, wp_check_post_lock, wp_delete_attachment, wp_delete_post, wp_insert_attachment, wp_set_post_lock, wp_update_attachment_metadata, wp_update_post, type PostUpdate } from '../wp-includes/post';
import { get_avatar_url } from '../wp-includes/link-template';
import { edit_post } from './includes/post';
import { WP_Posts_List_Table } from './includes/class-wp-posts-list-table';
import { WP_Terms_List_Table } from './includes/class-wp-terms-list-table';
import { term_message } from './edit-tags';
import { current_user_can_term, get_taxonomy, get_term, wp_delete_term, wp_insert_term, wp_update_term } from '../wp-includes/taxonomy';
import { get_transient, set_transient } from '../wp-includes/option';
import { apply_filters, do_action, has_action } from '../wp-includes/plugin';
import { wp_create_nonce, wp_verify_nonce } from '../wp-includes/pluggable';
import { get_user_by, get_user_meta, retrieve_password, update_user_meta } from '../wp-includes/user';
import { WP_Session_Tokens } from '../wp-includes/class-wp-session-tokens';
import settings from './settings.json' with { type: 'json' };
import type { WP } from '../wp-settings';
import { wp_query, type Post, type QueryVars } from '../wp-includes/class-wp-query';
import { wp_get_registered_image_subsizes, wp_prepare_attachment_for_js } from '../wp-includes/media';
import { wp_copy_parent_attachment_properties, wp_crop_image, wp_generate_attachment_metadata } from './includes/image';
import { WP_Site_Icon } from './includes/class-wp-site-icon';
import { stream_preview_image, wp_image_editor, wp_restore_image, wp_save_image, type EditMessage } from './includes/image-edit';
import { client_ip, nocache_headers, home_url } from '../wp-settings';
import { customize_dismiss_autosave_or_lock, customize_save, set_theme_mod } from '../wp-includes/class-wp-customize-manager';
import { _wp_ajax_menu_quick_search, add_menu_item, menu_get_metabox } from './includes/nav-menu';

// `files`: $_FILES, the uploaded files by field name.
type Req = { post: Record<string, PhpValue>; get: URLSearchParams; files?: Record<string, File> };
// What a theme's wp_ajax_<action> callback is given: the request, and `died` to set when it ends the request (die(): 200;
// `json`: wp_send_json's, what it printed is JSON; `headers`: the headers it sent itself, a download's).
export type ThemeAjaxRequest = Req & { died: { status: number; json?: boolean; headers?: Record<string, string> } | null };
type Handler = (wp: WP, r: Req) => Promise<Response>;

const text = (body: string, status = 200) =>
	new Response(body, { status, headers: { ...nocache_headers, 'Content-Type': 'text/html; charset=UTF-8', 'X-Robots-Tag': 'noindex' } });
// @ports wp-includes/functions.php wp_send_json 7.2
const json = (data: unknown, status = 200) =>
	new Response(JSON.stringify(data), { status, headers: { ...nocache_headers, 'Content-Type': 'application/json; charset=UTF-8', 'X-Robots-Tag': 'noindex' } });
const str = (v: PhpValue | undefined) => (typeof v === 'string' ? v : '');
// PHP's empty(): '', '0', missing.
const empty = (v: PhpValue | undefined) => !v || v === '0';

// @ports wp-includes/pluggable.php check_ajax_referer 7.2 (the nonce under `field`, else _ajax_nonce or _wpnonce)
function check_ajax_referer(wp: WP, r: Req, action: string, field?: string): boolean {
	const nonce = field ? str(r.post[field]) || r.get.get(field) : str(r.post._ajax_nonce) || r.get.get('_ajax_nonce') || str(r.post._wpnonce) || r.get.get('_wpnonce');
	return !!wp_verify_nonce(wp, nonce || null, action);
}
const valid_page = (page: string) => page === page.toLowerCase().replace(/[^a-z0-9_-]/g, '');
const list = (v: PhpValue | undefined) => str(v).split(',').filter(Boolean);

type Data = Record<string, PhpValue>;
const post_id_of = (v: PhpValue | undefined) => Math.abs(parseInt(str((v as Data | undefined)?.post_id), 10) || 0);
async function can_edit_post(wp: WP, id: number) {
	const post = id ? await get_post(wp, id) : null;
	return !!post && can_post(wp, post, 'edit');
}

// On the wp_refresh_nonces filter: new nonces for a page whose nonces are getting old.
// @ports wp-admin/includes/misc.php wp_refresh_post_nonces 7.2
// @ports wp-admin/includes/misc.php wp_refresh_metabox_loader_nonces 7.2
// @ports wp-admin/includes/misc.php wp_refresh_heartbeat_nonces 7.2
async function wp_refresh_nonces(wp: WP, response: Data, data: Data) {
	if ('wp-refresh-post-nonces' in data) {
		const id = post_id_of(data['wp-refresh-post-nonces']);
		response['wp-refresh-post-nonces'] = id && (await can_edit_post(wp, id)) ? { replace: {
			getpermalinknonce: wp_create_nonce(wp, 'getpermalink'), samplepermalinknonce: wp_create_nonce(wp, 'samplepermalink'),
			closedpostboxesnonce: wp_create_nonce(wp, 'closedpostboxes'), _ajax_linking_nonce: wp_create_nonce(wp, 'internal-linking'),
			_wpnonce: wp_create_nonce(wp, `update-post_${id}`),
		} } : { check: 1 };
	}
	const loader = post_id_of(data['wp-refresh-metabox-loader-nonces']);
	if (loader && (await can_edit_post(wp, loader))) {
		response['wp-refresh-metabox-loader-nonces'] = { replace: { metabox_loader_nonce: wp_create_nonce(wp, 'meta-box-loader'), _wpnonce: wp_create_nonce(wp, `update-post_${loader}`) } };
	}
	response.rest_nonce = wp_create_nonce(wp, 'wp_rest');
	response.heartbeat_nonce = wp_create_nonce(wp, 'heartbeat-nonce');
}

// On the heartbeat_received filter: keep the editor's post lock, and tell lists which posts are locked.
// @ports wp-admin/includes/misc.php wp_refresh_post_lock 7.2
// @ports wp-admin/includes/misc.php wp_check_locked_posts 7.2
async function heartbeat_received(wp: WP, response: Data, data: Data) {
	if ('wp-refresh-post-lock' in data) {
		const id = post_id_of(data['wp-refresh-post-lock']);
		if (id && (await can_edit_post(wp, id))) {
			const holder = await wp_check_post_lock(wp, id);
			const user = holder ? await get_user_by(wp.db, 'id', holder) : null;
			if (user) {
				const error: Data = { name: user.display_name, text: `${user.display_name} has taken over and is currently editing.` };
				if (wp.options.get('show_avatars') === '1') { error.avatar_src = await get_avatar_url(wp, user.user_email, 64); error.avatar_src_2x = await get_avatar_url(wp, user.user_email, 128); }
				response['wp-refresh-post-lock'] = { lock_error: error };
			} else {
				const lock = await wp_set_post_lock(wp, id);
				response['wp-refresh-post-lock'] = lock ? { new_lock: lock.join(':') } : {};
			}
		}
	}
	const checked: Data = {};
	for (const key of Object.values((data['wp-check-locked-posts'] ?? {}) as Data).map(String)) {
		const id = Math.abs(parseInt(key.slice(5), 10) || 0);
		const holder = id ? await wp_check_post_lock(wp, id) : false;
		const user = holder ? await get_user_by(wp.db, 'id', holder) : null;
		if (!user || !(await can_edit_post(wp, id))) continue;
		const send: Data = { name: user.display_name, text: `${user.display_name} is currently editing` };
		if (wp.options.get('show_avatars') === '1') { send.avatar_src = await get_avatar_url(wp, user.user_email, 18); send.avatar_src_2x = await get_avatar_url(wp, user.user_email, 36); }
		checked[key] = send;
	}
	if (Object.keys(checked).length) response['wp-check-locked-posts'] = checked;
}

// @ports wp-admin/includes/ajax-actions.php wp_ajax_heartbeat 7.2
// @ports wp-includes/misc.php wp_auth_check 7.2 (on heartbeat_send and heartbeat_nopriv_send)
const heartbeat: Handler = async (wp, r) => {
	if (!r.post._nonce) return json({ success: false });
	const response: Data = {};
	const data = (r.post.data && typeof r.post.data === 'object' ? r.post.data : {}) as Data;
	const state = wp_verify_nonce(wp, str(r.post._nonce), 'heartbeat-nonce');
	if (state !== 1) {
		await wp_refresh_nonces(wp, response, data);
		if (state === false) return json({ ...response, nonces_expired: true });
	}
	if (Object.keys(data).length) {
		await heartbeat_received(wp, response, data);
		// The rest of the heartbeat_received filter: a theme's callbacks (Divi's Visual Builder autosave), after WordPress's
		// ($screen_id, then the request's fields, which PHP callbacks read from $_POST).
		Object.assign(response, await apply_filters(wp, 'heartbeat_received', response, data, str(r.post.screen_id), r.post));
	}
	response['wp-auth-check'] = true;
	response.server_time = Math.floor(Date.now() / 1000);
	return json(response);
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_nopriv_heartbeat 7.2
const nopriv_heartbeat: Handler = async () => {
	const response: Record<string, unknown> = { 'wp-auth-check': false }; // logged out: the session-expired dialog opens
	response.server_time = Math.floor(Date.now() / 1000);
	return json(response);
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_closed_postboxes 7.2
const closed_postboxes: Handler = async (wp, r) => {
	if (!check_ajax_referer(wp, r, 'closedpostboxes', 'closedpostboxesnonce')) return text('-1', 403);
	const page = str(r.post.page);
	if (!valid_page(page)) return text('0');
	await update_user_meta(wp.db, wp.user!.ID, `closedpostboxes_${page}`, list(r.post.closed));
	const hidden = list(r.post.hidden).filter(h => !['submitdiv', 'linksubmitdiv', 'manage-menu', 'create-menu'].includes(h));
	await update_user_meta(wp.db, wp.user!.ID, `metaboxhidden_${page}`, hidden);
	return text('1');
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_meta_box_order 7.2
const meta_box_order: Handler = async (wp, r) => {
	if (!check_ajax_referer(wp, r, 'meta-box-order')) return text('-1', 403);
	const page = str(r.post.page);
	if (!valid_page(page)) return text('0');
	const columns = str(r.post.page_columns) || 'auto';
	if (r.post.order) await update_user_meta(wp.db, wp.user!.ID, `meta-box-order_${page}`, r.post.order);
	if (columns !== 'auto' && Number(columns)) await update_user_meta(wp.db, wp.user!.ID, `screen_layout_${page}`, Number(columns));
	return json({ success: true });
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_hidden_columns 7.2
const hidden_columns: Handler = async (wp, r) => {
	if (!check_ajax_referer(wp, r, 'screen-options-nonce', 'screenoptionnonce')) return text('-1', 403);
	const page = str(r.post.page);
	if (!valid_page(page)) return text('0');
	await update_user_meta(wp.db, wp.user!.ID, `manage${page}columnshidden`, list(r.post.hidden));
	return text('1');
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_update_welcome_panel 7.2
const update_welcome_panel: Handler = async (wp, r) => {
	if (!check_ajax_referer(wp, r, 'welcome-panel-nonce', 'welcomepanelnonce')) return text('-1', 403);
	if (!(await current_user_can(wp, 'edit_theme_options'))) return text('-1');
	await update_user_meta(wp.db, wp.user!.ID, 'show_welcome_panel', empty(r.post.visible) ? 0 : 1);
	return text('1');
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_logged_in 7.2
const logged_in: Handler = async () => text('1');

// @ports wp-admin/includes/dashboard.php wp_dashboard_primary 7.2
// @ports wp-admin/includes/dashboard.php wp_dashboard_cached_rss_widget 7.2
// @ports wp-includes/widgets.php wp_widget_rss_output 7.2 (title links only, as the dashboard shows them)
const dashboard_widgets: Handler = async (wp, r) => {
	if (r.get.get('widget') !== 'dashboard_primary') return text('');
	const key = NEWS_CACHE_KEY;
	const cached = await get_transient(wp, key);
	if (cached !== false) return text(String(cached));
	const feeds: [string, number][] = [['https://wordpress.org/news/feed/', 2], ['https://planet.wordpress.org/feed/', 3]];
	let out = '';
	for (const [url, items] of feeds) {
		out += '<div class="rss-widget">';
		const xml = await fetch(url, { headers: { 'User-Agent': `WordPress/7.2; ${home_url(wp)}` } }).then(res => res.ok ? res.text() : '').catch(() => '');
		const entries = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, items).map(m => ({
			title: decode(tag(m[1], 'title')).replace(/<[^>]*>/g, '').trim(),
			link: decode(tag(m[1], 'link')).trim(),
		}));
		out += entries.length
			? `<ul>${entries.map(e => `<li><a class='rsswidget' href='${e.link.replace(/'/g, '%27')}'>${esc_title(e.title)}</a></li>`).join('')}</ul>`
			: `<ul><li><strong>RSS Error:</strong> WP HTTP Error: Could not fetch the feed.</li></ul>`;
		out += '</div>';
	}
	await set_transient(wp, key, out, 12 * 3600);
	return text(out);
};
const tag = (xml: string, name: string) => xml.match(new RegExp(`<${name}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${name}>`))?.[1] ?? '';
const decode = (s: string) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
	.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const esc_title = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
export const NEWS_CACHE_KEY = 'dash_v2_' + createHash('md5').update('dashboard_primary_en_US').digest('hex');

// @ports wp-admin/includes/ajax-actions.php wp_ajax_get_community_events 7.2
// @ports wp-admin/includes/class-wp-community-events.php WP_Community_Events::get_events 7.2
const get_community_events: Handler = async (wp, r) => {
	if (!check_ajax_referer(wp, r, 'community_events')) return text('-1', 403);
	const search = str(r.post.location), timezone = str(r.post.timezone);
	const saved = (await get_user_meta(wp.db, wp.user!.ID, 'community-events-location')) as Record<string, string> | '';
	const args = new URLSearchParams({ number: '5' });
	const ip = anonymize_ip(client_ip(wp));
	if (ip) args.set('ip', ip);
	if (!search && saved && saved.latitude && saved.longitude) { args.set('latitude', saved.latitude); args.set('longitude', saved.longitude); }
	else { args.set('locale', 'en_US'); if (timezone) args.set('timezone', timezone); if (search) args.set('location', search); }
	const res = await fetch(`https://api.wordpress.org/events/1.0/?${args}`, { headers: { 'User-Agent': `WordPress/7.2; ${home_url(wp)}` } }).catch(() => null);
	if (!res) return json({ success: false, data: { error: 'Unknown API error.' } });
	if (res.status !== 200) return json({ success: false, data: { error: `Invalid API response code (${res.status}).` } });
	const body = await res.json().catch(() => ({})) as { location?: Record<string, string>; events?: Record<string, unknown>[]; ttl?: number; error?: string };
	if (!body.location || !body.events) return json({ success: false, data: { error: body.error ?? 'Unknown API error.' } });
	delete body.ttl;
	if (body.location.ip) body.location.ip = ip;
	if (search || (body.location.ip && (!saved || saved.ip !== body.location.ip))) await update_user_meta(wp.db, wp.user!.ID, 'community-events-location', body.location);
	body.events = trim_events(body.events);
	return json({ success: true, data: body });
};

// @ports wp-admin/includes/class-wp-community-events.php WP_Community_Events::trim_events 7.2
function trim_events(events: Record<string, unknown>[]) {
	const now = Date.now() / 1000;
	const future = events.filter(e => now < Number(e.end_unix_timestamp)).map(e => ({ ...e, title: decode(String(e.title)) }) as Record<string, unknown>);
	const wordcamps = future.filter(e => e.type === 'wordcamp');
	const trimmed = future.slice(0, 3);
	if (wordcamps.length && !trimmed.some(e => e.type === 'wordcamp')) { trimmed.pop(); trimmed.push(wordcamps[0]); }
	return trimmed;
}

// @ports wp-includes/functions.php wp_privacy_anonymize_ip 7.2 (IPv4: last octet zeroed; IPv6: first 48 bits kept)
// '' when nothing is left (0.0.0.0 or ::), like WordPress's false: the API then locates by the request.
function anonymize_ip(ip: string): string {
	if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return ip === '0.0.0.0' ? '' : ip.replace(/\.\d+$/, '.0');
	if (!ip.includes(':')) return '';
	const [head, tail = ''] = ip.split('::');
	const full = [...head.split(':').filter(Boolean), ...Array(8 - head.split(':').filter(Boolean).length - tail.split(':').filter(Boolean).length).fill('0'), ...tail.split(':').filter(Boolean)];
	const kept = full.slice(0, 3).map(g => parseInt(g, 16).toString(16));
	while (kept.length && kept[kept.length - 1] === '0') kept.pop();
	return kept.length ? `${kept.join(':')}::` : '';
}

// @ports wp-admin/includes/ajax-actions.php wp_ajax_inline_save 7.2 (Quick Edit: save, then print the row again)
const inline_save: Handler = async (wp, r) => {
	if (!check_ajax_referer(wp, r, 'inlineeditnonce', '_inline_edit')) return text('-1', 403);
	const id = Number(r.post.post_ID) || 0;
	if (!id) return text('-1');
	const post = await get_post(wp, id);
	if (!post) return text('-1');
	if (!(await can_post(wp, post, 'edit'))) return text(post.post_type === 'page' ? 'Sorry, you are not allowed to edit this page.' : 'Sorry, you are not allowed to edit this post.');
	const error = await edit_post(wp, post, { ...r.post });
	if (error) return text(error);
	const table = new WP_Posts_List_Table(wp, post.post_type);
	const saved = (await get_post(wp, id))!;
	let level = 0;
	if (saved.post_type === 'page') for (let parent = saved.post_parent; parent > 0 && level < 100; level++) parent = (await get_post(wp, parent))?.post_parent ?? 0;
	return text(await table.row(saved, str(r.post.post_view), level));
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_wp_remove_post_lock 7.2 (leaving the editor frees the post)
const remove_post_lock: Handler = async (wp, r) => {
	const id = Number(r.post.post_ID) || 0;
	if (!id || !str(r.post.active_post_lock)) return text('0');
	const post = await get_post(wp, id);
	if (!post) return text('0');
	if (!check_ajax_referer(wp, r, `update-post_${id}`)) return text('-1', 403);
	if (!(await can_post(wp, post, 'edit'))) return text('-1');
	const [, user] = str(r.post.active_post_lock).split(':').map(v => Math.abs(parseInt(v, 10) || 0));
	if (user !== wp.user!.ID) return text('0');
	await update_post_meta(wp, id, '_edit_lock', `${Math.floor(Date.now() / 1000) - 150 + 5}:${user}`);
	return text('1');
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_query_attachments 7.2 (MEDIA_TRASH off)
const query_attachments: Handler = async (wp, r) => {
	if (!(await current_user_can(wp, 'upload_files'))) return json({ success: false });
	const query = (r.post.query ?? {}) as Data;
	const num = (k: string) => (query[k] !== undefined && query[k] !== '' ? parseInt(str(query[k]), 10) || 0 : undefined);
	const ids = (k: string) => (Array.isArray(query[k]) ? (query[k] as PhpValue[]) : query[k] ? Object.values(query[k] as Data) : []).map(v => parseInt(String(v), 10) || 0);
	const statuses = ['inherit'];
	if (await current_user_can(wp, 'read_private_posts')) statuses.push('private');
	const per_page = num('posts_per_page') ?? Number(wp.options.get('posts_per_page') ?? 10);
	const q: QueryVars = {
		post_type: 'attachment', post_statuses: statuses, s: str(query.s) || undefined, search_filename: query.s !== undefined,
		order: str(query.order) || undefined, orderby: str(query.orderby) || undefined, posts_per_page: per_page, paged: num('paged'),
		post_mime_type: str(query.post_mime_type) || undefined, post_parent: num('post_parent'), author: num('author'),
		post__in: query.post__in !== undefined ? ids('post__in') : undefined, post__not_in: ids('post__not_in'), year: num('year'), monthnum: num('monthnum'),
	};
	const { posts, found_posts } = await wp_query(wp, q);
	const out = (await Promise.all(posts.map(p => wp_prepare_attachment_for_js(wp, p)))).filter(Boolean);
	const max_pages = per_page > 0 ? Math.ceil(found_posts / per_page) : 0;
	const res = json({ success: true, data: out });
	res.headers.set('X-WP-Total', String(found_posts));
	res.headers.set('X-WP-TotalPages', String(max_pages));
	return res;
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_get_attachment 7.2
const get_attachment: Handler = async (wp, r) => {
	const id = Math.abs(parseInt(str(r.post.id) || r.get.get('id') || '', 10) || 0);
	const post = id ? await get_post(wp, id) : null;
	if (!post || post.post_type !== 'attachment' || !(await current_user_can(wp, 'upload_files'))) return json({ success: false });
	const data = await wp_prepare_attachment_for_js(wp, post);
	return json(data ? { success: true, data } : { success: false });
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_save_attachment 7.2 (MEDIA_TRASH off; no audio id3 fields)
const save_attachment: Handler = async (wp, r) => {
	const id = Math.abs(parseInt(str(r.post.id), 10) || 0);
	if (!id || r.post.changes === undefined) return json({ success: false });
	if (!check_ajax_referer(wp, r, `update-post_${id}`, 'nonce')) return text('-1', 403);
	const post = await get_post(wp, id);
	if (!post || !(await can_post(wp, post, 'edit')) || post.post_type !== 'attachment') return json({ success: false });
	const changes = (r.post.changes ?? {}) as Data;
	const update: PostUpdate = {};
	if (changes.parent !== undefined) update.post_parent = Number(changes.parent) || 0;
	if (changes.title !== undefined) update.post_title = str(changes.title);
	if (changes.caption !== undefined) update.post_excerpt = str(changes.caption);
	if (changes.description !== undefined) update.post_content = str(changes.description);
	if (changes.alt !== undefined) {
		const alt = str(changes.alt);
		if (String(await get_post_meta(wp, id, '_wp_attachment_image_alt')) !== alt) await update_post_meta(wp, id, '_wp_attachment_image_alt', alt.replace(/<[^>]*>/g, '').replace(/[\r\n\t ]+/g, ' ').trim());
	}
	await wp_update_post(wp, id, update);
	return json({ success: true });
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_save_attachment_compat 7.2 (no attachment fields or taxonomies to save)
const save_attachment_compat: Handler = async (wp, r) => {
	const id = Math.abs(parseInt(str(r.post.id), 10) || 0);
	const attachments = r.post.attachments as Data | undefined;
	if (!id || !attachments || !attachments[id]) return json({ success: false });
	if (!check_ajax_referer(wp, r, `update-post_${id}`, 'nonce')) return text('-1', 403);
	const post = await get_post(wp, id);
	if (!post || !(await can_post(wp, post, 'edit')) || post.post_type !== 'attachment') return json({ success: false });
	const data = await wp_prepare_attachment_for_js(wp, post);
	return json(data ? { success: true, data } : { success: false });
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_delete_post 7.2
// @ports wp-includes/post.php wp_delete_post 7.2 (an attachment goes through wp_delete_attachment)
const delete_post: Handler = async (wp, r) => {
	const id = parseInt(str(r.post.id), 10) || 0;
	if (!check_ajax_referer(wp, r, `delete-post_${id}`)) return text('-1', 403);
	const post = await get_post(wp, id);
	if (!post) return text('1');
	if (!(await can_post(wp, post, 'delete'))) return text('-1');
	const ok = post.post_type === 'attachment' ? await wp_delete_attachment(wp, id) : await wp_delete_post(wp, id);
	return text(ok ? '1' : '0');
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_find_posts 7.2 (posts and pages, 50 newest, by title search)
const find_posts: Handler = async (wp, r) => {
	if (!check_ajax_referer(wp, r, 'find-posts')) return text('-1', 403);
	const search = str(r.post.ps);
	const where = ["post_type IN ('post', 'page')", "post_status IN ('publish', 'future', 'draft', 'pending', 'private')"], args: string[] = [];
	if (search) for (const term of search.split(/\s+/).filter(Boolean)) { where.push('(post_title LIKE ? OR post_excerpt LIKE ? OR post_content LIKE ?)'); args.push(`%${term}%`, `%${term}%`, `%${term}%`); }
	const posts = (await wp.db.prepare(`SELECT * FROM wp_posts WHERE ${where.join(' AND ')} ORDER BY post_date DESC, ID DESC LIMIT 50`).bind(...args).all<Post>()).results;
	if (!posts.length) return json({ success: false, data: 'No items found.' });
	let html = '<table class="widefat"><thead><tr><th class="found-radio"><br /></th><th>Title</th><th class="no-break">Type</th><th class="no-break">Date</th><th class="no-break">Status</th></tr></thead><tbody>';
	let alternate = '', stat = '';
	for (const post of posts) {
		const title = post.post_title.trim() ? post.post_title : '(no title)';
		alternate = alternate === 'alternate' ? '' : 'alternate';
		stat = { publish: 'Published', private: 'Published', future: 'Scheduled', pending: 'Pending Review', draft: 'Draft' }[post.post_status] ?? stat;
		const time = post.post_date === '0000-00-00 00:00:00' ? '' : mysql2date('Y/m/d', post.post_date);
		html += `<tr class="${`found-posts ${alternate}`.trim()}"><td class="found-radio"><input type="radio" id="found-${post.ID}" name="found_post_id" value="${post.ID}"></td>`;
		html += `<td><label for="found-${post.ID}">${esc_html(title)}</label></td><td class="no-break">${post.post_type === 'page' ? 'Page' : 'Post'}</td><td class="no-break">${esc_html(time)}</td><td class="no-break">${esc_html(stat)} </td></tr>\n\n`;
	}
	return json({ success: true, data: `${html}</tbody></table>` });
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_image_editor 7.2
const image_editor: Handler = async (wp, r) => {
	const id = parseInt(str(r.post.postid), 10) || 0;
	const post = id ? await get_post(wp, id) : null;
	if (!post || !(await can_post(wp, post, 'edit'))) return text('-1');
	if (!check_ajax_referer(wp, r, `image_editor-${id}`)) return text('-1', 403);
	let message: EditMessage | false = false;
	switch (str(r.post.do)) {
		case 'save': message = await wp_save_image(wp, post, r.post); return json({ success: !message.error, data: message });
		case 'scale': message = await wp_save_image(wp, post, r.post); break;
		case 'restore': message = await wp_restore_image(wp, post); break;
	}
	const html = await wp_image_editor(wp, (await get_post(wp, id))!, message);
	return json({ success: !(message && message.error), data: { message, html } });
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_imgedit_preview 7.2
const imgedit_preview: Handler = async (wp, r) => {
	const id = parseInt(r.get.get('postid') ?? '', 10) || 0;
	const post = id ? await get_post(wp, id) : null;
	if (!post || !(await can_post(wp, post, 'edit'))) return text('-1');
	if (!check_ajax_referer(wp, r, `image_editor-${id}`)) return text('-1', 403);
	return (await stream_preview_image(wp, post, r.get.get('history'))) || text('-1');
};

// @ports wp-includes/class-wp-ajax-response.php WP_Ajax_Response 7.2
type AjaxResponse = { what: string; id?: number | string; position?: number | string; data?: string | { code: string; message: string }; supplemental?: Record<string, string | number> };
function ajax_xml(action: string, responses: AjaxResponse[]): Response {
	const body = responses.map(r => {
		const id = r.id ?? '0';
		const data = typeof r.data === 'object' ? `<wp_error code='${r.data.code}'><![CDATA[${r.data.message}]]></wp_error>` : `<response_data><![CDATA[${r.data ?? ''}]]></response_data>`;
		const supplemental = r.supplemental ? `<supplemental>${Object.entries(r.supplemental).map(([k, v]) => `<${k}><![CDATA[${v}]]></${k}>`).join('')}</supplemental>` : '<supplemental></supplemental>';
		return `<response action='${action}_${id}'><${r.what} id='${id}' position='${String(r.position ?? 1).replace(/[^a-z0-9:_-]/gi, '')}'>${data}${supplemental}</${r.what}></response>`;
	}).join('');
	return new Response(`<?xml version='1.0' encoding='UTF-8' standalone='yes'?><wp_ajax>${body}</wp_ajax>`, { headers: { ...nocache_headers, 'Content-Type': 'text/xml; charset=UTF-8', 'X-Robots-Tag': 'noindex' } });
}

// The edit-tags page a row's links return to (wp_get_referer in an ajax call).
const ajax_referer = (wp: WP) => {
	try { const u = new URL(wp.req.headers.get('referer') ?? ''); return u.pathname + u.search; } catch { return ''; }
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_add_tag 7.2
const add_tag: Handler = async (wp, r) => {
	if (!check_ajax_referer(wp, r, 'add-tag', '_wpnonce_add-tag')) return text('-1', 403);
	const taxonomy = str(r.post.taxonomy) || 'post_tag';
	if (!get_taxonomy(wp, taxonomy) || !(await current_user_can(wp, 'manage_categories'))) return text('-1');
	const ret = await wp_insert_term(wp, str(r.post['tag-name']), taxonomy, { slug: str(r.post.slug), parent: Number(str(r.post.parent)) || 0, description: str(r.post.description) });
	const tag = 'error' in ret ? null : await get_term(wp, ret.term_id, taxonomy);
	if (!tag) {
		const error = 'error' in ret ? { code: ret.error, message: ret.message } : { code: 'error', message: 'An error has occurred. Please reload the page and try again.' };
		return ajax_xml('add-tag', [{ what: 'taxonomy', data: error }]);
	}
	const table = new WP_Terms_List_Table(wp, taxonomy, get_post_type_object(wp, str(r.post.post_type)) ? str(r.post.post_type) : 'post');
	let level = 0;
	for (let p = tag.parent; p && level < 100; level++) p = (await get_term(wp, p, taxonomy))?.parent ?? 0;
	const uri = ajax_referer(wp);
	const no_parents = get_taxonomy(wp, taxonomy)!.hierarchical ? await table.row(tag, level, uri) : '';
	const parents = await table.row(tag, 0, uri);
	const message = term_message(taxonomy, 1);
	const { term_id, name, slug, term_group, term_taxonomy_id, description, parent, count } = tag;
	return ajax_xml('add-tag', [
		{ what: 'taxonomy', data: message, supplemental: { parents, noparents: no_parents, notice: message } },
		{ what: 'term', position: level, supplemental: { term_id, name, slug, term_group, term_taxonomy_id, taxonomy, description, parent, count, filter: 'raw' } },
	]);
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_delete_tag 7.2
const delete_tag: Handler = async (wp, r) => {
	const id = Number(str(r.post.tag_ID)) || 0;
	if (!check_ajax_referer(wp, r, `delete-tag_${id}`)) return text('-1', 403);
	const taxonomy = str(r.post.taxonomy) || 'post_tag';
	const tag = await get_term(wp, id, taxonomy);
	if (!tag) return text('1');
	if (!(await current_user_can_term(wp, 'delete_term', tag))) return text('-1');
	return text((await wp_delete_term(wp, id, taxonomy)) ? '1' : '0');
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_inline_save_tax 7.2
const inline_save_tax: Handler = async (wp, r) => {
	if (!check_ajax_referer(wp, r, 'taxinlineeditnonce', '_inline_edit')) return text('-1', 403);
	const taxonomy = str(r.post.taxonomy).toLowerCase().replace(/[^a-z0-9_-]/g, '');
	if (!get_taxonomy(wp, taxonomy)) return text('0');
	const id = Number(str(r.post.tax_ID)) || 0;
	if (!id) return text('-1');
	const tag = await get_term(wp, id, taxonomy);
	if (!tag || !(await current_user_can_term(wp, 'edit_term', tag))) return text('-1');
	const updated = await wp_update_term(wp, id, taxonomy, { name: str(r.post.name), slug: str(r.post.slug), parent: r.post.parent !== undefined ? Number(str(r.post.parent)) : undefined, description: tag.description });
	if ('error' in updated) return text(updated.message || 'Item not updated.');
	const saved = await get_term(wp, id, taxonomy);
	if (!saved) return text('Item not updated.');
	let level = 0;
	for (let p = saved.parent; p > 0 && level < 100; level++) p = (await get_term(wp, p, taxonomy))?.parent ?? 0;
	return text(await new WP_Terms_List_Table(wp, taxonomy, get_post_type_object(wp, str(r.post.post_type)) ? str(r.post.post_type) : 'post').row(saved, level, ajax_referer(wp)));
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_destroy_sessions 7.2
const destroy_sessions: Handler = async (wp, r) => {
	const user = await get_user_by(wp.db, 'id', Number(str(r.post.user_id)) || 0);
	const allowed = !!user && (user.ID === wp.user!.ID || (await current_user_can(wp, 'edit_users'))) && !!wp_verify_nonce(wp, str(r.post.nonce), `update-user_${user.ID}`);
	if (!user || !allowed) return json({ success: false, data: { message: 'Could not log out user sessions. Please try again.' } });
	const sessions = new WP_Session_Tokens(wp.db, user.ID);
	if (user.ID === wp.user!.ID) { await sessions.destroy_others(wp.token); return json({ success: true, data: { message: 'You are now logged out everywhere else.' } }); }
	await sessions.destroy_all();
	return json({ success: true, data: { message: `${user.display_name} has been logged out.` } });
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_send_password_reset 7.2
const send_password_reset: Handler = async (wp, r) => {
	const id = Number(str(r.post.user_id)) || 0;
	if (!check_ajax_referer(wp, r, `reset-password-for-${id}`, 'nonce')) return text('-1', 403);
	if (!(id === wp.user!.ID || (await current_user_can(wp, 'edit_users')))) return json({ success: false, data: 'Cannot send password reset, permission denied.' });
	const user = await get_user_by(wp.db, 'id', id);
	const errors = user ? await retrieve_password(wp, user.user_login) : [{ code: 'invalid', message: 'Invalid user ID.' }];
	return errors.length ? json({ success: false, data: errors[0].message }) : json({ success: true, data: `A password reset link was emailed to ${user!.display_name}.` });
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_save_user_color_scheme 7.2
const save_user_color_scheme: Handler = async (wp, r) => {
	if (!check_ajax_referer(wp, r, 'save-color-scheme', 'nonce')) return text('-1', 403);
	const scheme = str(r.post.color_scheme).toLowerCase().replace(/[^a-z0-9_-]/g, '');
	if (!(scheme in settings.admin_colors)) return json({ success: false });
	const previous = String(await get_user_meta(wp.db, wp.user!.ID, 'admin_color'));
	await update_user_meta(wp.db, wp.user!.ID, 'admin_color', scheme);
	return json({ success: true, data: { previousScheme: `admin-color-${previous}`, currentScheme: `admin-color-${scheme}` } });
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_date_format 7.2
// @ports wp-admin/includes/ajax-actions.php wp_ajax_time_format 7.2
// The preview next to a custom date or time format on General Settings.
const format_preview: Handler = async (wp, r) => {
	const format = sanitize_option('date_format', str(r.post.date), () => '', () => {});
	return text(mysql2date(format, current_time_mysql(Number(wp.options.get('gmt_offset') ?? 0))));
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_crop_image 7.2 (contexts: site-icon, and any other as a plain cropped copy)
const crop_image: Handler = async (wp, r) => {
	const id = Math.abs(parseInt(str(r.post.id), 10) || 0);
	if (!check_ajax_referer(wp, r, `image_editor-${id}`, 'nonce')) return text('-1', 403);
	const original = id ? await get_post(wp, id) : null;
	if (!original || !(await can_post(wp, original, 'edit'))) return json({ success: false });
	const context = str(r.post.context).replaceAll('_', '-');
	const details = (r.post.cropDetails ?? {}) as Record<string, PhpValue>;
	const n = (k: string) => Math.abs(parseInt(str(details[k]), 10) || 0);
	const cropped = await wp_crop_image(wp, id, n('x1'), n('y1'), n('width'), n('height'), n('dst_width'), n('dst_height'));
	if (!cropped) return json({ success: false, data: { message: 'Image could not be processed.' } });
	let attachment_id = id;
	let size_names: string[] | undefined;
	if (context === 'site-icon') {
		size_names = Object.keys(WP_Site_Icon.additional_sizes({}));
		if (String(await get_post_meta(wp, id, '_wp_attachment_context') ?? '') === context) {
			await wp.env.UPLOADS.delete(cropped); // already a Site Icon: the temporary crop is not needed
		} else {
			const attachment = await wp_copy_parent_attachment_properties(wp, cropped, id, context);
			attachment_id = await wp_insert_attachment(wp, attachment, cropped);
			const bytes = new Uint8Array(await (await wp.env.UPLOADS.get(cropped))!.arrayBuffer());
			await wp_update_attachment_metadata(wp, attachment_id, await wp_generate_attachment_metadata(wp, attachment_id, cropped, bytes, true, WP_Site_Icon.additional_sizes(wp_get_registered_image_subsizes(wp))));
		}
	} else {
		const attachment = await wp_copy_parent_attachment_properties(wp, cropped, id, context);
		attachment_id = await wp_insert_attachment(wp, attachment, cropped);
		const bytes = new Uint8Array(await (await wp.env.UPLOADS.get(cropped))!.arrayBuffer());
		await wp_update_attachment_metadata(wp, attachment_id, await wp_generate_attachment_metadata(wp, attachment_id, cropped, bytes));
	}
	return json({ success: true, data: await wp_prepare_attachment_for_js(wp, (await get_post(wp, attachment_id))!, size_names) });
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_rest_nonce 7.2
const rest_nonce: Handler = async wp => text(wp_create_nonce(wp, 'wp_rest'));

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::save 7.2 (the Customizer's Publish)
// @ports wp-includes/class-wp-customize-nav-menus.php WP_Customize_Nav_Menus::ajax_load_available_items 7.2 (the checks and
// the request's item types)
const load_available_menu_items: Handler = async (wp, r) => {
	if (str(r.post.wp_customize) !== 'on' && r.get.get('wp_customize') !== 'on') return text('0', 400); // only with the Customizer loaded
	if (!check_ajax_referer(wp, r, 'customize-menus', 'customize-menus-nonce')) return text('-1', 403);
	if (!(await current_user_can(wp, 'edit_theme_options'))) return text('-1');
	type ItemType = { type?: string; object?: string; page?: string };
	let types: ItemType[];
	if (r.post.item_types && typeof r.post.item_types === 'object') types = Object.values(r.post.item_types as Record<string, ItemType>);
	else if (r.post.type !== undefined && r.post.object !== undefined) types = [{ type: str(r.post.type), object: str(r.post.object), page: str(r.post.page) }]; // back compat
	else return json({ success: false, data: 'nav_menus_missing_type_or_object_parameter' });
	return json(await ajax_load_available_items(wp, types));
};

// @ports wp-includes/class-wp-customize-nav-menus.php WP_Customize_Nav_Menus::ajax_search_available_items 7.2
const search_available_menu_items: Handler = async (wp, r) => {
	if (str(r.post.wp_customize) !== 'on' && r.get.get('wp_customize') !== 'on') return text('0', 400); // only with the Customizer loaded
	if (!check_ajax_referer(wp, r, 'customize-menus', 'customize-menus-nonce')) return text('-1', 403);
	if (!(await current_user_can(wp, 'edit_theme_options'))) return text('-1');
	if (empty(r.post.search)) return json({ success: false, data: 'nav_menus_missing_search_parameter' });
	const pagenum = Math.max(1, Math.abs(parseInt(str(r.post.page), 10) || 0));
	const items = await search_available_items_query(wp, { pagenum, s: sanitize_text_field(str(r.post.search)) });
	return json(items.length ? { success: true, data: { items } } : { success: false, data: { message: 'No results found.' } });
};

const customize_save_action: Handler = async (wp, r) => {
	const res = await customize_save(wp, r.post);
	return json({ success: res.success, data: res.data }, res.status ?? 200);
};

// @ports wp-includes/class-wp-customize-manager.php WP_Customize_Manager::handle_dismiss_autosave_or_lock_request 7.2
const customize_dismiss_action: Handler = async (wp, r) => {
	const res = await customize_dismiss_autosave_or_lock(wp, r.post);
	return json({ success: res.success, data: res.data }, res.status ?? 200);
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_add_menu_item 7.2
const add_menu_item_action: Handler = async (wp, r) => {
	if (!check_ajax_referer(wp, r, 'add-menu_item', 'menu-settings-column-nonce')) return text('-1', 403);
	if (!(await current_user_can(wp, 'edit_theme_options'))) return text('-1');
	return text(await add_menu_item(wp, (r.post['menu-item'] && typeof r.post['menu-item'] === 'object' ? r.post['menu-item'] : {}) as Data));
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_menu_get_metabox 7.2
const menu_get_metabox_action: Handler = async (wp, r) => {
	if (!(await current_user_can(wp, 'edit_theme_options'))) return text('-1');
	const box = str(r.post['item-object']) ? await menu_get_metabox(wp, str(r.post['item-type']), str(r.post['item-object'])) : null;
	return text(box ? wp_json_encode(box) : '');
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_menu_quick_search 7.2
const menu_quick_search: Handler = async (wp, r) => {
	if (!(await current_user_can(wp, 'edit_theme_options'))) return text('-1');
	return text(await _wp_ajax_menu_quick_search(wp, Object.fromEntries(Object.entries(r.post).map(([k, v]) => [k, str(v)]))));
};

// @ports wp-admin/includes/ajax-actions.php wp_ajax_menu_locations_save 7.2
const menu_locations_save: Handler = async (wp, r) => {
	if (!(await current_user_can(wp, 'edit_theme_options'))) return text('-1');
	if (!check_ajax_referer(wp, r, 'add-menu_item', 'menu-settings-column-nonce')) return text('-1', 403);
	const locations = r.post['menu-locations'];
	if (!locations || typeof locations !== 'object') return text('0');
	await set_theme_mod(wp, 'nav_menu_locations', Object.fromEntries(Object.entries(locations as Data).map(([k, v]) => [k, Math.abs(Math.trunc(Number(str(v)))) || 0])));
	return text('1');
};

// action => [handler, method]; logged-out visitors only reach the nopriv ones.
// @ports wp-admin/includes/ajax-actions.php wp_ajax_oembed_cache 7.2
// @ports wp-includes/class-wp-embed.php WP_Embed::cache_oembed 7.2 (a post of a type with a screen; content with an [embed] or a
// URL on its own line, which would be fetched, throws)
const oembed_cache: Handler = async (wp, { get }) => {
	const { get_post, get_post_type_object } = await import('../wp-includes/post');
	const post = await get_post(wp, Number(get.get('post')) || 0);
	if (post && (['post', 'page'].includes(post.post_type) || get_post_type_object(wp, post.post_type)?.show_ui) && post.post_content) {
		if (post.post_content.includes('[embed') || /^\s*https?:\/\/[^\s"]+\s*$/im.test(post.post_content)) throw new Error("WP_Embed::cache_oembed of a post with embeds is not ported yet.");
	}
	return text('0');
};

const ACTIONS: Record<string, Handler> = {
	'heartbeat': heartbeat, 'oembed-cache': oembed_cache, 'closed-postboxes': closed_postboxes, 'meta-box-order': meta_box_order,
	'hidden-columns': hidden_columns, 'update-welcome-panel': update_welcome_panel, 'logged-in': logged_in,
	'dashboard-widgets': dashboard_widgets, 'get-community-events': get_community_events, 'inline-save': inline_save,
	'wp-remove-post-lock': remove_post_lock, 'query-attachments': query_attachments, 'get-attachment': get_attachment,
	'save-attachment': save_attachment, 'save-attachment-compat': save_attachment_compat, 'delete-post': delete_post, 'find_posts': find_posts,
	'image-editor': image_editor, 'imgedit-preview': imgedit_preview,
	'add-tag': add_tag, 'delete-tag': delete_tag, 'inline-save-tax': inline_save_tax,
	'crop-image': crop_image, 'date_format': format_preview, 'time_format': format_preview,
	'destroy-sessions': destroy_sessions, 'send-password-reset': send_password_reset, 'save-user-color-scheme': save_user_color_scheme,
	'rest-nonce': rest_nonce, 'customize_save': customize_save_action, 'customize_dismiss_autosave_or_lock': customize_dismiss_action,
	'load-available-menu-items-customizer': load_available_menu_items, 'search-available-menu-items-customizer': search_available_menu_items,
	'add-menu-item': add_menu_item_action, 'menu-get-metabox': menu_get_metabox_action, 'menu-quick-search': menu_quick_search, 'menu-locations-save': menu_locations_save,
};
const NOPRIV: Record<string, Handler> = { 'heartbeat': nopriv_heartbeat };

// @ports wp-admin/admin-ajax.php 7.2
export async function admin_ajax(c: Context, wp: WP): Promise<Response> {
	const body = c.req.method === 'POST' ? await c.req.parseBody({ all: true }) as Record<string, string | File | (string | File)[]> : {};
	const post = parse_request(body);
	const files: Record<string, File> = {};
	for (const [name, raw] of Object.entries(body)) {
		const file = [raw].flat().filter((v): v is File => typeof v !== 'string').pop();
		if (file) files[name] = file;
	}
	const get = wp.url.searchParams;
	const action = str(post.action) || get.get('action') || '';
	if (!action) return text('0', 400);
	await do_action(wp, 'admin_init'); // admin-ajax.php fires it before the action
	const handler = wp.user ? ACTIONS[action] : NOPRIV[action];
	// A theme's own actions (do_action( "wp_ajax_{$action}" )): what they print, then wp_die( '0' ), unless a callback ended
	// the request itself (die(), wp_die( '-1', 403 )): it sets `died`.
	if (!handler && wp.user && has_action(wp, `wp_ajax_${action}`)) {
		const r: ThemeAjaxRequest = { post, get, files, died: null };
		const out = await do_action(wp, `wp_ajax_${action}`, r);
		if (r.died?.headers) return new Response(out, { status: r.died.status, headers: r.died.headers });
		if (r.died?.json) return new Response(out, { status: r.died.status, headers: { ...nocache_headers, 'Content-Type': 'application/json; charset=UTF-8', 'X-Robots-Tag': 'noindex' } });
		return r.died ? text(out, r.died.status) : text(`${out}0`);
	}
	if (!handler) return text('0', 400);
	return handler(wp, { post, get });
}
