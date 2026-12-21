// ← wp-includes/rest-api/endpoints/class-wp-rest-attachments-controller.php: /wp/v2/media.
// Uploads from the block editor and from the browser's own image pipeline (WordPress 7.2 resizes images in the
// browser, then sideloads each size and finalizes), and the attachment fields of a media item.
import type { PhpValue } from '../../../php';
import type { WP } from '../../../wp-settings';
import { get_attachment_link } from '../../link-template';
import { _wp_handle_upload } from '../../../wp-admin/includes/file';
import { wp_generate_attachment_metadata, wp_get_missing_image_subsizes } from '../../../wp-admin/includes/image';
import { wp_getimagesize } from '../../class-wp-image-editor';
import { can_post, current_user_can } from '../../capabilities';
import type { Post } from '../../class-wp-query';
import { sanitize_title } from '../../formatting';
import { wp_attachment_is_image, wp_get_attachment_image_src, wp_get_registered_image_subsizes } from '../../media';
import {
	add_post_meta, get_attached_file, get_post, get_post_meta, update_attached_file, update_post_meta, wp_delete_attachment,
	wp_get_attachment_metadata, wp_get_attachment_url, wp_insert_attachment, wp_update_attachment_metadata, wp_update_post, type AttachmentMetadata,
} from '../../post';
import { prepend_attachment, wpautop } from '../../post-template';
import {
	CREATABLE, DELETABLE, EDITABLE, READABLE, collection_links, filter_response_by_context, get_item_schema, rest_authorization_required_code,
	rest_ensure_response, rest_error, rest_url, route, wp_parse_id_list, wp_parse_list, type WP_REST_Request, type WP_REST_Response,
} from '../../rest-api';
import { prepare_item_for_response as prepare_post } from './class-wp-rest-posts-controller';

const META_KEY_SIDELOAD_FILE_NAME = '_wp_sideloaded_file';
const str = (v: PhpValue | undefined) => (v === undefined || v === null || typeof v === 'object' ? '' : String(v));
const context = (req: WP_REST_Request) => str(req.params.context) || 'view';
const basename = (s: string) => s.slice(s.lastIndexOf('/') + 1);
const bool = (v: PhpValue | undefined, fallback: boolean) => (v === undefined ? fallback : !(v === false || v === 'false' || v === '0' || v === 0));

async function get_attachment(wp: WP, req: WP_REST_Request): Promise<Post | WP_REST_Response> {
	const id = Number(req.params.id);
	const post = id > 0 ? await get_post(wp, id) : null;
	return post && post.post_type === 'attachment' ? post : rest_error('rest_post_invalid_id', 'Invalid post ID.', 404);
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-attachments-controller.php WP_REST_Attachments_Controller::prepare_item_for_response 7.2
// @ports wp-includes/rest-api/endpoints/class-wp-rest-attachments-controller.php WP_REST_Attachments_Controller::prepare_links 7.2
export async function prepare_item_for_response(wp: WP, post: Post, ctx: string, fields: string[] = []): Promise<WP_REST_Response> {
	const res = await prepare_post(wp, post, ctx, fields);
	const d = res.data as Record<string, unknown>;
	const want = (f: string) => !fields.length || fields.includes(f);
	const meta = await wp_get_attachment_metadata(wp, post.ID);
	const is_image = wp_attachment_is_image(post);
	if (want('description')) {
		// the_content for the attachment (global $post is the item): wpautop, prepend_attachment, wp_filter_content_tags.
		const { wp_filter_content_tags } = await import('../../media');
		const was = wp.globals.doing_the_content;
		wp.globals.doing_the_content = true;
		try { d.description = { raw: post.post_content, rendered: await wp_filter_content_tags(wp, await prepend_attachment(wp, post, wpautop(post.post_content))) }; }
		finally { wp.globals.doing_the_content = was; }
	}
	if (want('caption')) d.caption = { raw: post.post_excerpt, rendered: post.post_excerpt ? wpautop(post.post_excerpt) : '' };
	if (want('alt_text')) d.alt_text = String(await get_post_meta(wp, post.ID, '_wp_attachment_image_alt'));
	if (want('media_type')) d.media_type = is_image ? 'image' : 'file';
	if (want('mime_type')) d.mime_type = post.post_mime_type;
	if (want('media_details')) {
		if (!meta || !Object.keys(meta).length) d.media_details = {};
		else if (meta.sizes && Object.keys(meta.sizes).length) {
			const sizes: Record<string, Record<string, unknown>> = {};
			for (const [name, s] of Object.entries(meta.sizes)) {
				const { 'mime-type': mime, ...rest } = s;
				const entry: Record<string, unknown> = { ...rest };
				if (mime !== undefined) entry.mime_type = mime;
				const src = await wp_get_attachment_image_src(wp, post, name);
				if (src) entry.source_url = src[0];
				sizes[name] = entry;
			}
			const full = await wp_get_attachment_image_src(wp, post, 'full');
			if (full) sizes.full = { file: basename(full[0]), width: full[1], height: full[2], mime_type: post.post_mime_type, source_url: full[0] };
			d.media_details = { ...meta, sizes };
		} else d.media_details = { ...meta, sizes: {} };
	}
	if (want('post')) d.post = post.post_parent || null;
	if (want('edit_root') && ctx === 'edit') d.edit_root = Number(await get_post_meta(wp, post.ID, '_wp_attachment_edit_root')) || 0;
	if (want('source_url')) d.source_url = await wp_get_attachment_url(wp, post);
	if (want('missing_image_sizes')) d.missing_image_sizes = await wp_get_missing_image_subsizes(wp, post.ID);
	if (want('filename')) d.filename = meta && meta.original_image ? meta.original_image : basename(await get_attached_file(wp, post.ID) || '') || null;
	if (want('filesize')) d.filesize = meta && Number(meta.filesize) > 0 ? Number(meta.filesize) : null;
	if (want('exif_orientation') && is_image) d.exif_orientation = Math.max(1, Number((meta && (meta.image_meta as Record<string, PhpValue> | undefined)?.orientation) || 0)) || 1;
	if (is_image) {
		if (want('image_output_format')) d.image_output_format = null;
		if (want('image_save_progressive')) d.image_save_progressive = false;
		if (want('image_quality')) d.image_quality = { default: ['image/webp', 'image/avif'].includes(post.post_mime_type) ? 86 : 82, sizes: [] };
	}
	filter_response_by_context(d, ctx, get_item_schema('/wp/v2/media'));
	if (res.links && post.post_parent) {
		const parent = await get_post(wp, post.post_parent);
		if (parent) res.links['https://api.w.org/attached-to'] = [{ href: rest_url(wp, `wp/v2/${parent.post_type === 'page' ? 'pages' : 'posts'}/${parent.ID}`), embeddable: true, post_type: parent.post_type, id: parent.ID }];
	}
	return res;
}

async function get_item(wp: WP, req: WP_REST_Request) {
	const post = await get_attachment(wp, req);
	if ('status' in post) return post;
	if (context(req) === 'edit' && !(await can_post(wp, post, 'edit'))) return rest_error('rest_forbidden_context', 'Sorry, you are not allowed to edit this post.', rest_authorization_required_code(wp));
	const res = await prepare_item_for_response(wp, post, context(req), wp_parse_list(req.params._fields));
	// WP_REST_Posts_Controller::get_item: the item's page, for a viewable type.
	res.headers.Link = `<${await get_attachment_link(wp, post)}>; rel="alternate"; type=text/html`;
	return res;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-attachments-controller.php WP_REST_Attachments_Controller::prepare_items_query 7.2 (media_type, mime_type, parent, search, include)
async function get_items(wp: WP, req: WP_REST_Request) {
	const p = req.params;
	const per_page = Math.min(100, Math.max(1, Number(p.per_page) || 10));
	const page = Math.max(1, Number(p.page) || 1);
	const where = ["post_type = 'attachment'", "post_status = 'inherit'"], args: (string | number)[] = [];
	const media_types = wp_parse_list(p.media_type);
	if (media_types.length) where.push(`(${media_types.map(t => { args.push(t === 'application' ? 'application/%' : `${t}/%`); return 'post_mime_type LIKE ?'; }).join(' OR ')})`);
	const mime_types = wp_parse_list(p.mime_type);
	if (mime_types.length) { where.push(`post_mime_type IN (${mime_types.map(() => '?').join(',')})`); args.push(...mime_types); }
	const parents = wp_parse_id_list(p.parent);
	if (p.parent !== undefined) { where.push(`post_parent IN (${parents.map(() => '?').join(',') || '0'})`); args.push(...parents); }
	const include = wp_parse_id_list(p.include);
	if (include.length) { where.push(`ID IN (${include.map(() => '?').join(',')})`); args.push(...include); }
	if (str(p.search)) { where.push('(post_title LIKE ? OR post_excerpt LIKE ? OR post_content LIKE ?)'); const s = `%${str(p.search)}%`; args.push(s, s, s); }
	const orderby = { date: 'post_date', id: 'ID', title: 'post_title', include: 'ID' }[str(p.orderby) || 'date'] ?? 'post_date';
	const order = str(p.order).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
	const total = (await wp.db.prepare(`SELECT COUNT(*) n FROM wp_posts WHERE ${where.join(' AND ')}`).bind(...args).first<{ n: number }>())!.n;
	const rows = (await wp.db.prepare(`SELECT * FROM wp_posts WHERE ${where.join(' AND ')} ORDER BY ${orderby} ${order}, ID ${order} LIMIT ? OFFSET ?`).bind(...args, per_page, (page - 1) * per_page).all<Post>()).results;
	const items = await Promise.all(rows.map(r => prepare_item_for_response(wp, r, context(req), wp_parse_list(p._fields))));
	const pages = Math.ceil(total / per_page);
	const link = collection_links(wp, 'wp/v2/media', req.query, page, pages);
	return rest_ensure_response(items, { 'X-WP-Total': total, 'X-WP-TotalPages': pages, ...(link ? { Link: link } : {}) });
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-attachments-controller.php WP_REST_Attachments_Controller::create_item_permissions_check 7.2
async function create_item_permissions_check(wp: WP, req: WP_REST_Request): Promise<true | WP_REST_Response> {
	if (!(await current_user_can(wp, 'edit_posts'))) return rest_error('rest_cannot_create', 'Sorry, you are not allowed to create posts as this user.', rest_authorization_required_code(wp));
	if (!(await current_user_can(wp, 'upload_files'))) return rest_error('rest_cannot_create', 'Sorry, you are not allowed to upload media on this site.', 400);
	const parent = Number(req.params.post) || 0;
	if (parent) {
		const post = await get_post(wp, parent);
		if (!post || !(await can_post(wp, post, 'edit'))) return rest_error('rest_cannot_edit', 'Sorry, you are not allowed to upload media to this post.', rest_authorization_required_code(wp));
	}
	return true;
}

// The uploaded file: a multipart "file", or the raw body named by Content-Disposition (upload_from_file / upload_from_data).
async function uploaded_file(req: WP_REST_Request): Promise<File | WP_REST_Response> {
	if (req.files?.file) return req.files.file;
	if (!req.body || !req.body.byteLength) return rest_error('rest_upload_no_data', 'No data supplied.', 400);
	const type = req.headers?.get('content-type');
	if (!type) return rest_error('rest_upload_no_content_type', 'No Content-Type supplied.', 400);
	const disposition = req.headers?.get('content-disposition');
	if (!disposition) return rest_error('rest_upload_no_content_disposition', 'No Content-Disposition supplied.', 400);
	// @ports wp-includes/rest-api/endpoints/class-wp-rest-attachments-controller.php WP_REST_Attachments_Controller::get_filename_from_disposition 7.2
	const m = /;\s*filename=\s*("?)([^";]+)\1/i.exec(disposition);
	if (!m) return rest_error('rest_upload_invalid_disposition', 'Invalid Content-Disposition supplied. Content-Disposition needs to be formatted as `attachment; filename="image.png"` or similar.', 400);
	return new File([req.body], m[2].trim(), { type });
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-attachments-controller.php WP_REST_Attachments_Controller::create_item 7.2
// @ports wp-includes/rest-api/endpoints/class-wp-rest-attachments-controller.php WP_REST_Attachments_Controller::insert_attachment 7.2
async function create_item(wp: WP, req: WP_REST_Request): Promise<WP_REST_Response> {
	const p = req.params;
	const parent_id = Number(p.post) || 0;
	const parent = parent_id ? await get_post(wp, parent_id) : null;
	if (parent && ['revision', 'attachment'].includes(parent.post_type)) return rest_error('rest_invalid_param', 'Invalid parent type.', 400);
	const file = await uploaded_file(req);
	if (!(file instanceof File)) return file;
	const time = parent && parent.post_type !== 'page' && Number(parent.post_date.slice(0, 4)) > 0 ? parent.post_date : null;
	const upload = await _wp_handle_upload(wp, file, time);
	if ('error' in upload) return rest_error(req.files?.file ? 'rest_upload_unknown_error' : 'rest_upload_sideload_error', upload.error, 500);
	const raw = (v: PhpValue | undefined) => (typeof v === 'string' ? v : v && typeof v === 'object' && 'raw' in v ? str((v as Record<string, PhpValue>).raw) : undefined);
	let title = raw(p.title) ?? '';
	if (!title) title = file.name.includes('.') ? file.name.slice(0, file.name.lastIndexOf('.')) : '';
	if (!title) title = basename(upload.file).replace(/\.[^.]+$/, '');
	const id = await wp_insert_attachment(wp, {
		post_title: title, post_content: raw(p.description) ?? '', post_excerpt: raw(p.caption) ?? '', post_parent: parent_id,
		post_mime_type: upload.type, guid: upload.url,
	}, upload.file);
	if (str(p.slug)) await wp_update_post(wp, id, { post_name: sanitize_title(str(p.slug)) });
	if (p.alt_text !== undefined) await update_post_meta(wp, id, '_wp_attachment_image_alt', str(p.alt_text).replace(/<[^>]*>/g, '').trim());
	const bytes = new Uint8Array(await file.arrayBuffer());
	await wp_update_attachment_metadata(wp, id, await wp_generate_attachment_metadata(wp, id, upload.file, bytes, bool(p.generate_sub_sizes, true)));
	const res = await prepare_item_for_response(wp, (await get_post(wp, id))!, 'edit', wp_parse_list(p._fields));
	res.status = 201;
	res.headers.Location = rest_url(wp, `wp/v2/media/${id}`);
	res.headers['X-WP-Upload-Attachment-ID'] = id;
	return res;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-attachments-controller.php WP_REST_Attachments_Controller::edit_media_item_permissions_check 7.2
async function edit_media_item_permissions_check(wp: WP, req: WP_REST_Request): Promise<true | WP_REST_Response> {
	if (!(await current_user_can(wp, 'upload_files'))) return rest_error('rest_cannot_edit_image', 'Sorry, you are not allowed to upload media on this site.', rest_authorization_required_code(wp));
	const post = await get_attachment(wp, req);
	if ('status' in post) return post;
	if (!(await can_post(wp, post, 'edit'))) return rest_error('rest_cannot_edit', 'Sorry, you are not allowed to edit this post.', rest_authorization_required_code(wp));
	return true;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-attachments-controller.php WP_REST_Attachments_Controller::update_item 7.2 (title, caption, description, alt text, slug, parent)
async function update_item(wp: WP, req: WP_REST_Request): Promise<WP_REST_Response> {
	const post = await get_attachment(wp, req);
	if ('status' in post) return post;
	const p = req.params;
	const raw = (v: PhpValue | undefined) => (typeof v === 'string' ? v : v && typeof v === 'object' && 'raw' in v ? str((v as Record<string, PhpValue>).raw) : undefined);
	const update: Record<string, string | number> = {};
	if (req.has('title')) update.post_title = raw(p.title) ?? '';
	if (req.has('caption')) update.post_excerpt = raw(p.caption) ?? '';
	if (req.has('description')) update.post_content = raw(p.description) ?? '';
	if (req.has('slug')) update.post_name = sanitize_title(str(p.slug));
	if (req.has('post')) update.post_parent = Number(p.post) || 0;
	if (Object.keys(update).length) await wp_update_post(wp, post.ID, update);
	if (req.has('alt_text')) await update_post_meta(wp, post.ID, '_wp_attachment_image_alt', str(p.alt_text).replace(/<[^>]*>/g, '').trim());
	return prepare_item_for_response(wp, (await get_post(wp, post.ID))!, 'edit');
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-attachments-controller.php WP_REST_Attachments_Controller::delete_item 7.2 (no trash for media)
async function delete_item(wp: WP, req: WP_REST_Request): Promise<WP_REST_Response> {
	const post = await get_attachment(wp, req);
	if ('status' in post) return post;
	if (!(await can_post(wp, post, 'delete'))) return rest_error('rest_cannot_delete', 'Sorry, you are not allowed to delete this post.', rest_authorization_required_code(wp));
	if (!req.params.force || req.params.force === 'false') return rest_error('rest_trash_not_supported', 'Attachments do not support trashing. Set \'force=true\' to delete.', 501);
	const previous = await prepare_item_for_response(wp, post, 'edit');
	await wp_delete_attachment(wp, post.ID);
	return rest_ensure_response({ deleted: true, previous: previous.data });
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-attachments-controller.php WP_REST_Attachments_Controller::sideload_item 7.2 (one size, or 'scaled'/'original')
async function sideload_item(wp: WP, req: WP_REST_Request): Promise<WP_REST_Response> {
	const post = await get_attachment(wp, req);
	if ('status' in post) return post;
	if (!wp_attachment_is_image(post) && post.post_mime_type !== 'application/pdf') return rest_error('rest_post_invalid_id', 'Invalid post ID. Only images and PDFs can be sideloaded.', 400);
	const attached = await get_attached_file(wp, post.ID);
	if (!attached) return rest_error('rest_sideload_attachment_not_in_uploads', 'The attachment is not stored in the uploads directory, so a file cannot be sideloaded for it.', 403);
	const dir = attached.slice(0, attached.lastIndexOf('/'));
	const file = await uploaded_file(req);
	if (!(file instanceof File)) return file;
	const upload = await _wp_handle_upload(wp, file, null, basename(attached), dir);
	if ('error' in upload) return rest_error(req.files?.file ? 'rest_upload_unknown_error' : 'rest_upload_sideload_error', upload.error, 500);
	const image_size = req.params.image_size;
	const size = await wp_getimagesize(wp, new Uint8Array(await file.arrayBuffer()));
	if (!size) {
		await wp.env.UPLOADS.delete(upload.file);
		return rest_error('rest_upload_invalid_image', 'Could not read image dimensions. The file may be corrupted or an unsupported format.', 400);
	}
	// @ports wp-includes/rest-api/endpoints/class-wp-rest-attachments-controller.php WP_REST_Attachments_Controller::validate_image_dimensions 7.2
	const registered = wp_get_registered_image_subsizes(wp);
	for (const name of Array.isArray(image_size) ? image_size.map(String) : [str(image_size)]) {
		if (['original', 'full', 'scaled'].includes(name)) continue;
		const s = registered[name];
		const error = !s ? 'Unknown image size.' : s.width > 0 && size.width > s.width + 1 ? `Uploaded image width (${size.width}) exceeds maximum for "${name}" size (${s.width}).`
			: s.height > 0 && size.height > s.height + 1 ? `Uploaded image height (${size.height}) exceeds maximum for "${name}" size (${s.height}).` : '';
		if (error) { await wp.env.UPLOADS.delete(upload.file); return rest_error(s ? 'rest_upload_dimension_mismatch' : 'rest_upload_unknown_size', error, 400); }
	}
	const data: Record<string, PhpValue> = { image_size: image_size as PhpValue };
	if (image_size === 'scaled' || image_size === 'original') {
		data.original_image = basename(attached);
		if (attached !== upload.file) await update_attached_file(wp, post.ID, upload.file);
		Object.assign(data, { width: size.width, height: size.height, filesize: file.size, file: upload.file.replace(/^wp-content\/uploads\//, '') });
	} else Object.assign(data, { width: size.width, height: size.height, file: basename(upload.file), mime_type: upload.type, filesize: file.size });
	for (const k of ['file', 'original_image']) if (typeof data[k] === 'string' && data[k]) await add_post_meta(wp, post.ID, META_KEY_SIDELOAD_FILE_NAME, data[k]);
	return rest_ensure_response(data);
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-attachments-controller.php WP_REST_Attachments_Controller::finalize_item 7.2
// @ports wp-includes/rest-api/endpoints/class-wp-rest-attachments-controller.php WP_REST_Attachments_Controller::validate_sub_size_provenance 7.2
async function finalize_item(wp: WP, req: WP_REST_Request): Promise<WP_REST_Response> {
	const post = await get_attachment(wp, req);
	if ('status' in post) return post;
	const sub_sizes = (Array.isArray(req.params.sub_sizes) ? req.params.sub_sizes : []) as Record<string, PhpValue>[];
	const sideloaded = (await wp.db.prepare('SELECT meta_value FROM wp_postmeta WHERE post_id = ? AND meta_key = ?').bind(post.ID, META_KEY_SIDELOAD_FILE_NAME).all<{ meta_value: string }>()).results.map(r => r.meta_value);
	const metadata: AttachmentMetadata = (await wp_get_attachment_metadata(wp, post.ID)) || {};
	const attached_file = String(await get_post_meta(wp, post.ID, '_wp_attached_file'));
	const allowed = new Set([...sideloaded, attached_file, basename(attached_file), metadata.file, metadata.original_image, ...Object.values(metadata.sizes ?? {}).map(s => s.file)].filter(Boolean) as string[]);
	for (const s of sub_sizes) for (const k of ['file', 'original_image']) {
		if (s[k] !== undefined && (typeof s[k] !== 'string' || !allowed.has(s[k] as string)))
			return rest_error('rest_invalid_sub_size_file', 'Invalid sub-size file name. File names must have been produced by a prior sideload for this attachment.', 400);
	}
	for (const s of sub_sizes) {
		if (!s.file) continue;
		const entry = { width: Number(s.width ?? 0), height: Number(s.height ?? 0), file: String(s.file), 'mime-type': String(s.mime_type ?? ''), filesize: Number(s.filesize ?? 0) };
		if (Array.isArray(s.image_size)) for (const name of s.image_size) (metadata.sizes ??= {})[String(name)] = entry;
		else if (s.image_size === 'original' || s.image_size === 'scaled') {
			if (s.original_image) metadata.original_image = String(s.original_image);
			Object.assign(metadata, { width: entry.width, height: entry.height, filesize: entry.filesize, file: entry.file });
		} else (metadata.sizes ??= {})[String(s.image_size)] = entry;
	}
	await wp_update_attachment_metadata(wp, post.ID, metadata);
	const consumed = new Set(sub_sizes.flatMap(s => ['file', 'original_image'].map(k => s[k]).filter(v => typeof v === 'string' && sideloaded.includes(v as string)) as string[]));
	for (const name of consumed) await wp.db.prepare('DELETE FROM wp_postmeta WHERE post_id = ? AND meta_key = ? AND meta_value = ?').bind(post.ID, META_KEY_SIDELOAD_FILE_NAME, name).run();
	return prepare_item_for_response(wp, (await get_post(wp, post.ID))!, 'edit', wp_parse_list(req.params._fields));
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-attachments-controller.php WP_REST_Attachments_Controller::post_process_item 7.2 (create-image-subsizes: the sizes still missing)
async function post_process_item(wp: WP, req: WP_REST_Request): Promise<WP_REST_Response> {
	const post = await get_attachment(wp, req);
	if ('status' in post) return post;
	const key = await get_attached_file(wp, post.ID);
	const metadata = await wp_get_attachment_metadata(wp, post.ID);
	if (key && metadata) {
		const { _wp_make_subsizes } = await import('../../../wp-admin/includes/image');
		const source = metadata.original_image ? key.replace(/[^/]*$/, metadata.original_image) : key;
		await _wp_make_subsizes(wp, wp_get_registered_image_subsizes(wp), source, metadata, post.ID);
	}
	return prepare_item_for_response(wp, (await get_post(wp, post.ID))!, 'edit');
}

export const routes = [
	route('/wp/v2/media',
		{ methods: READABLE, callback: get_items },
		{ methods: CREATABLE, callback: create_item, permission: create_item_permissions_check }),
	route('/wp/v2/media/(?P<id>[\\d]+)/post-process', { methods: CREATABLE, callback: post_process_item, permission: edit_media_item_permissions_check }),
	route('/wp/v2/media/(?P<id>[\\d]+)/sideload', { methods: CREATABLE, callback: sideload_item, permission: edit_media_item_permissions_check }),
	route('/wp/v2/media/(?P<id>[\\d]+)/finalize', { methods: CREATABLE, callback: finalize_item, permission: edit_media_item_permissions_check }),
	route('/wp/v2/media/(?P<id>[\\d]+)',
		{ methods: READABLE, callback: get_item },
		{ methods: EDITABLE, callback: update_item, permission: edit_media_item_permissions_check },
		{ methods: DELETABLE, callback: delete_item }),
];
