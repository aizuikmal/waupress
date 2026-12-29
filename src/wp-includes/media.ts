// ← wp-includes/media.php: image sizes, attachments for the media views, wp_enqueue_media() and the [audio] shortcode.
import { apply_filters, did_action } from './plugin';
import type { WP } from '../wp-settings';
import { admin_url } from '../wp-settings';
import { wp_post_mime_type_where, type Post } from './class-wp-query';
import { current_user_can } from './capabilities';
import { add_query_arg, mysql2date, size_format, wp_check_filetype, wp_get_mime_types, wp_upload_dir } from './functions';
import { esc_attr, esc_html } from '../html';
import { esc_url } from './formatting';
import { add_shortcode, shortcode_atts, type ShortcodeAtts } from './shortcodes';
import { get_attachment_link } from './link-template';
import { get_attached_file, get_post, get_post_meta, wp_get_attachment_metadata, wp_get_attachment_url, wp_mime_type_icon, type AttachmentMetadata } from './post';
import { can_post } from './capabilities';
import { wp_create_nonce } from './pluggable';
import { get_user_by } from './user';
import { extra_of, wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_add_inline_script, wp_override_extra } from './class-wp-scripts';
import media_data from './media.json' with { type: 'json' };
import editor_data from './block-editor.json' with { type: 'json' };

export type Size = { width: number; height: number; crop: boolean | [string, string] };

// @ports wp-includes/media.php wp_get_registered_image_subsizes 7.2 (the core sizes from the options, then the added ones)
// A theme's add_image_size() calls (its functions.php's, made as it loads: a function of the request, which can read options).
const theme_image_sizes = new Map<string, (wp: WP) => [string, Size][]>();
// @ports wp-includes/media.php add_image_size 7.2 (a theme's sizes, after WordPress's own additional ones)
export function add_theme_image_sizes(theme: string, sizes: (wp: WP) => [string, Size][]) { theme_image_sizes.set(theme, sizes); }
// The active theme's added sizes, in the order it added them.
export const theme_image_subsizes = (wp: WP): [string, Size][] => theme_image_sizes.get(wp.options.get('template') ?? '')?.(wp) ?? [];

export function wp_get_registered_image_subsizes(wp: WP): Record<string, Size> {
	const opt = (k: string) => Number(wp.options.get(k) ?? 0);
	const sizes: Record<string, Size> = {
		thumbnail: { width: opt('thumbnail_size_w'), height: opt('thumbnail_size_h'), crop: wp.options.get('thumbnail_crop') === '1' },
		medium: { width: opt('medium_size_w'), height: opt('medium_size_h'), crop: false },
		medium_large: { width: opt('medium_large_size_w'), height: opt('medium_large_size_h'), crop: false },
		large: { width: opt('large_size_w'), height: opt('large_size_h'), crop: false },
	};
	for (const [name, s] of Object.entries(media_data.additional_image_sizes as Record<string, Size>)) sizes[name] = { width: s.width, height: s.height, crop: s.crop };
	for (const [name, s] of theme_image_subsizes(wp)) sizes[name] = s;
	for (const [name, s] of Object.entries(sizes)) if (!s.width && !s.height) delete sizes[name];
	return sizes;
}

// @ports wp-includes/media.php wp_constrain_dimensions 7.2
export function wp_constrain_dimensions(current_width: number, current_height: number, max_width = 0, max_height = 0): [number, number] {
	if (!max_width && !max_height) return [current_width, current_height];
	let width_ratio = 1, height_ratio = 1, did_width = false, did_height = false;
	if (max_width > 0 && current_width > 0 && current_width > max_width) { width_ratio = max_width / current_width; did_width = true; }
	if (max_height > 0 && current_height > 0 && current_height > max_height) { height_ratio = max_height / current_height; did_height = true; }
	const smaller_ratio = Math.min(width_ratio, height_ratio), larger_ratio = Math.max(width_ratio, height_ratio);
	const ratio = Math.trunc(current_width * larger_ratio) > max_width || Math.trunc(current_height * larger_ratio) > max_height ? smaller_ratio : larger_ratio;
	let w = Math.max(1, Math.round(current_width * ratio)), h = Math.max(1, Math.round(current_height * ratio));
	// Rounding can leave one side a pixel too big for the box: trim it to the box (PHP's off-by-one fix).
	if (did_width && w === max_width - 1) w = max_width;
	if (did_height && h === max_height - 1) h = max_height;
	return [w, h];
}

// The theme's $content_width (set by its functions.php; a block theme has none).
const content_widths = new Map<string, number>();
export const set_content_width = (theme: string, width: number) => { content_widths.set(theme, width); };
export const content_width = (wp: WP) => content_widths.get(wp.options.get('template') ?? '') ?? 0;

// @ports wp-includes/media.php image_constrain_size_for_editor 7.2 (context: 'edit' in wp-admin, else 'display')
export function image_constrain_size_for_editor(wp: WP, width: number, height: number, size: string): [number, number] {
	const sizes = wp_get_registered_image_subsizes(wp);
	const max = size === 'thumb' || size === 'thumbnail' ? sizes.thumbnail : size === 'medium' ? sizes.medium : size === 'medium_large' ? sizes.medium_large
		: size === 'large' ? sizes.large : sizes[size];
	if (!max) return [width, height];
	let max_width = max.width;
	const cw = content_width(wp);
	const builtin = ['thumb', 'thumbnail', 'medium'].includes(size);
	if (cw > 0 && !builtin && (size === 'medium_large' || size === 'large' || wp.url.pathname.startsWith('/wp-admin/'))) max_width = Math.min(cw, max_width);
	return wp_constrain_dimensions(width, height, max_width, max.height);
}

export type SizeArg = string | [number, number];

// @ports wp-includes/media.php image_constrain_size_for_editor 7.2 (an array size is its own box)
const constrain = (wp: WP, w: number, h: number, size: SizeArg): [number, number] =>
	Array.isArray(size) ? wp_constrain_dimensions(w, h, size[0], size[1]) : image_constrain_size_for_editor(wp, w, h, size);

// @ports wp-includes/functions.php wp_fuzzy_number_match 7.2
const wp_fuzzy_number_match = (a: number, b: number, precision = 1) => Math.abs(a - b) <= precision;

// @ports wp-includes/media.php wp_image_matches_ratio 7.2
export function wp_image_matches_ratio(source_width: number, source_height: number, target_width: number, target_height: number): boolean {
	let constrained: [number, number], expected: [number, number];
	if (source_width > target_width) { constrained = wp_constrain_dimensions(source_width, source_height, target_width); expected = [target_width, target_height]; }
	else { constrained = wp_constrain_dimensions(target_width, target_height, source_width); expected = [source_width, source_height]; }
	return wp_fuzzy_number_match(constrained[0], expected[0]) && wp_fuzzy_number_match(constrained[1], expected[1]);
}

// @ports wp-includes/post.php wp_attachment_is_image 7.2
export function wp_attachment_is_image(post: Pick<Post, 'post_mime_type'>, file = ''): boolean {
	if (post.post_mime_type.startsWith('image/')) return true;
	return /\.(jpe?g|jpe|gif|png|webp|avif|heic)$/i.test(file);
}

type Intermediate = { file: string; width: number; height: number; 'mime-type'?: string; path?: string; url?: string };
// @ports wp-includes/media.php image_get_intermediate_size 7.2
export async function image_get_intermediate_size(wp: WP, post: Post, size: SizeArg, meta?: AttachmentMetadata | false): Promise<Intermediate | false> {
	const imagedata = meta ?? await wp_get_attachment_metadata(wp, post.ID);
	if (!size || !imagedata || !imagedata.sizes || !Object.keys(imagedata.sizes).length) return false;
	let data: Intermediate | undefined;
	if (Array.isArray(size)) {
		const candidates = new Map<number, Intermediate>();
		const full_w = imagedata.width ?? imagedata.sizes.full?.width ?? 0, full_h = imagedata.height ?? imagedata.sizes.full?.height ?? 0;
		for (const d of Object.values(imagedata.sizes)) {
			if (d.width === size[0] && d.height === size[1]) { candidates.set(d.width * d.height, d); break; }
			if (d.width >= size[0] && d.height >= size[1]) {
				const same = size[0] === 0 || size[1] === 0 ? wp_image_matches_ratio(d.width, d.height, full_w, full_h) : wp_image_matches_ratio(d.width, d.height, size[0], size[1]);
				if (same && !candidates.has(d.width * d.height)) candidates.set(d.width * d.height, d);
			}
		}
		const thumb = imagedata.sizes.thumbnail;
		if (candidates.size) data = { ...candidates.get(Math.min(...candidates.keys()))! };
		else if (thumb && size[0] <= thumb.width && size[1] <= thumb.width) data = { ...thumb };
		else return false;
		[data.width, data.height] = constrain(wp, data.width, data.height, size);
	} else if (imagedata.sizes[size]) data = { ...imagedata.sizes[size] };
	if (!data) return false;
	if (!data.path && data.file && imagedata.file) {
		const url = (await wp_get_attachment_url(wp, post)) || '';
		const dir = imagedata.file.includes('/') ? imagedata.file.slice(0, imagedata.file.lastIndexOf('/') + 1) : '';
		data.path = dir + data.file;
		data.url = url.slice(0, url.lastIndexOf('/') + 1) + data.file;
	}
	return data;
}

// @ports wp-includes/media.php image_downsize 7.2
export async function image_downsize(wp: WP, post: Post, size: SizeArg = 'medium'): Promise<[string, number, number, boolean] | false> {
	const meta = await wp_get_attachment_metadata(wp, post.ID);
	let img_url = (await wp_get_attachment_url(wp, post)) || '';
	let width = 0, height = 0, is_intermediate = false;
	let basename = img_url.slice(img_url.lastIndexOf('/') + 1);
	if (!wp_attachment_is_image(post)) {
		const full = meta && meta.sizes?.full;
		if (!full) return false;
		img_url = img_url.replace(basename, full.file); basename = full.file; width = full.width; height = full.height;
	}
	const intermediate = await image_get_intermediate_size(wp, post, size, meta);
	if (intermediate) { img_url = img_url.replace(basename, intermediate.file); width = intermediate.width; height = intermediate.height; is_intermediate = true; }
	if (!width && !height && meta && meta.width !== undefined && meta.height !== undefined) { width = meta.width; height = meta.height; }
	if (!img_url) return false;
	[width, height] = constrain(wp, width, height, size);
	return [img_url, width, height, is_intermediate];
}

// @ports wp-includes/media.php wp_get_attachment_image_src 7.2
export async function wp_get_attachment_image_src(wp: WP, post: Post, size: SizeArg = 'thumbnail', icon = false): Promise<[string, number, number, boolean] | false> {
	const image = await image_downsize(wp, post, size);
	if (image) return image;
	if (icon) return [await wp_mime_type_icon(wp, post, '.svg'), 48, 64, false]; // an .svg icon is 48 by 64
	return false;
}

// @ports wp-includes/media.php wp_get_attachment_image_url 7.2 (by the attachment's ID: false when it is not an attachment)
export async function wp_get_attachment_image_url(wp: WP, attachment_id: number, size: SizeArg = 'thumbnail', icon = false): Promise<string | false> {
	const post = attachment_id > 0 ? await get_post(wp, attachment_id) : null;
	const image = post && post.post_type === 'attachment' ? await wp_get_attachment_image_src(wp, post, size, icon) : false;
	return image ? image[0] : false;
}

// @ports wp-includes/media.php wp_calculate_image_srcset 7.2
export function wp_calculate_image_srcset(wp: WP, size_array: [number, number], image_src: string, image_meta: AttachmentMetadata): string | false {
	if (!image_meta.sizes || !Object.keys(image_meta.sizes).length || !image_meta.file || image_meta.file.length < 4) return false;
	const [image_width, image_height] = size_array;
	if (image_width < 1) return false;
	const image_basename = image_meta.file.slice(image_meta.file.lastIndexOf('/') + 1);
	const image_sizes: { file: string; width: number; height: number }[] = Object.values(image_meta.sizes);
	if (image_meta.sizes.thumbnail?.['mime-type'] !== 'image/gif') image_sizes.push({ width: image_meta.width ?? 0, height: image_meta.height ?? 0, file: image_basename });
	else if (image_src.includes(image_meta.file)) return false;
	// @ports wp-includes/media.php _wp_get_attachment_relative_path 7.2
	let dirname = image_meta.file.includes('/') ? image_meta.file.slice(0, image_meta.file.lastIndexOf('/')) : '';
	if (dirname) dirname += '/';
	const image_baseurl = `${wp.siteurl}/wp-content/uploads/${dirname}`;
	const edit_hash = /-e[0-9]{13}/.exec(image_src.slice(image_src.lastIndexOf('/') + 1))?.[0];
	const max_srcset_image_width = 2048;
	// Keyed by width in PHP's array order: a new width goes last, the src's own width goes first.
	let sources: [number, string][] = [];
	let src_matched = false;
	for (const image of image_sizes) {
		let is_src = false;
		if (!src_matched && image_src.includes(dirname + image.file)) { src_matched = true; is_src = true; }
		if (edit_hash && !image.file.includes(edit_hash)) continue;
		if (max_srcset_image_width && image.width > max_srcset_image_width && !is_src) continue;
		if (wp_image_matches_ratio(image_width, image_height, image.width, image.height)) {
			const url = image_baseurl + image.file;
			if (is_src) sources = [[image.width, url], ...sources.filter(([w]) => w !== image.width)];
			else { const at = sources.findIndex(([w]) => w === image.width); if (at >= 0) sources[at] = [image.width, url]; else sources.push([image.width, url]); }
		}
	}
	if (!src_matched || sources.length < 2) return false;
	return sources.map(([w, url]) => `${url.replace(/ /g, '%20')} ${w}w`).join(', ');
}

// @ports wp-includes/media.php wp_get_attachment_image_srcset 7.2 (no wp_calculate_image_srcset filters: Divi's adds its responsive
// sizes, et-pb-image--responsive--*, which the fixture's images do not have)
export async function wp_get_attachment_image_srcset(wp: WP, post: Post, size: SizeArg = 'medium', image_meta?: AttachmentMetadata | false): Promise<string | false> {
	const image = await wp_get_attachment_image_src(wp, post, size);
	if (!image) return false;
	const meta = image_meta ?? await wp_get_attachment_metadata(wp, post.ID);
	if (!meta) return false;
	return wp_calculate_image_srcset(wp, [Math.abs(Math.trunc(image[1])), Math.abs(Math.trunc(image[2]))], image[0], meta);
}

// @ports wp-includes/media.php wp_get_attachment_image_sizes 7.2 (no wp_calculate_image_sizes filters)
export async function wp_get_attachment_image_sizes(wp: WP, post: Post, size: SizeArg = 'medium'): Promise<string | false> {
	const image = await wp_get_attachment_image_src(wp, post, size);
	if (!image) return false;
	return wp_calculate_image_sizes([Math.abs(Math.trunc(image[1])), Math.abs(Math.trunc(image[2]))]);
}

// @ports wp-includes/media.php wp_image_add_srcset_and_sizes 7.2 (no wp_calculate_image_srcset or _sizes filters)
export function wp_image_add_srcset_and_sizes(wp: WP, image: string, image_meta: AttachmentMetadata): string {
	// Ensure the image meta exists.
	if (!image_meta.sizes || !Object.keys(image_meta.sizes).length) return image;
	const image_src = (/src="([^"]+)"/.exec(image)?.[1] ?? '').split('?')[0];
	// Return early if we couldn't get the image source.
	if (!image_src) return image;
	// Bail early if an image has been inserted and later edited.
	const edit_hash = image_meta.file ? /-e[0-9]{13}/.exec(image_meta.file)?.[0] : undefined;
	if (edit_hash && !image_src.slice(image_src.lastIndexOf('/') + 1).includes(edit_hash)) return image;
	const width = Number(/ width="([0-9]+)"/.exec(image)?.[1] ?? 0), height = Number(/ height="([0-9]+)"/.exec(image)?.[1] ?? 0);
	const size_array = width && height ? [width, height] as [number, number] : wp_image_src_get_dimensions(image_src, image_meta);
	if (!size_array) return image;
	const srcset = wp_calculate_image_srcset(wp, size_array, image_src, image_meta);
	// Check if there is already a 'sizes' attribute.
	const sizes = srcset ? (image.indexOf(' sizes=') > 0 ? true : wp_calculate_image_sizes(size_array)) : false;
	if (srcset && sizes) {
		const attr = ` srcset="${esc_attr(srcset)}"${typeof sizes === 'string' ? ` sizes="${esc_attr(sizes)}"` : ''}`;
		return image.replace(/<img ([^>]+?)[\/ ]*>/, (_m, attrs: string) => `<img ${attrs}${attr} />`);
	}
	return image;
}

// @ports wp-includes/media.php wp_calculate_image_sizes 7.2 (a [width, height] size)
export const wp_calculate_image_sizes = (size: [number, number]) => (size[0] ? `(max-width: ${size[0]}px) 100vw, ${size[0]}px` : false);

// @ports wp-includes/media.php wp_sizes_attribute_includes_valid_auto 7.2
const wp_sizes_attribute_includes_valid_auto = (sizes: string) => /^auto(?:\s*,|$)/i.test(sizes.trim());

// @ports wp-includes/media.php wp_get_attachment_image 7.2
// `post_thumbnail`: the wp_get_attachment_image_attributes filter get_the_post_thumbnail() adds (class "wp-post-image").
export async function wp_get_attachment_image(wp: WP, post: Post, size: SizeArg = 'thumbnail', icon = false, attr: Record<string, string> = {}, context = 'wp_get_attachment_image', post_thumbnail = false): Promise<string> {
	const image = await wp_get_attachment_image_src(wp, post, size, icon);
	if (!image) return '';
	let [src, width, height] = image;
	const size_class = Array.isArray(size) ? size.join('x') : size;
	const alt = String(await get_post_meta(wp, post.ID, '_wp_attachment_image_alt')).replace(/<[^>]*>/g, '').trim();
	const a: Record<string, string | number> = { src, class: `attachment-${size_class} size-${size_class}`, alt, ...attr };
	if (a.width === undefined || isNaN(Number(a.width))) a.width = width;
	if (a.height === undefined || isNaN(Number(a.height))) a.height = height;
	const opt_attr = (k: string) => (a[k] === undefined ? undefined : String(a[k]));
	Object.assign(a, wp_get_loading_optimization_attributes(wp, 'img', { width: Number(a.width), height: Number(a.height), loading: opt_attr('loading'), fetchpriority: opt_attr('fetchpriority'), decoding: opt_attr('decoding') }, context));
	if (!['async', 'sync', 'auto'].includes(String(a.decoding ?? ''))) delete a.decoding;
	if (!a.srcset) {
		const meta = await wp_get_attachment_metadata(wp, post.ID);
		if (meta) {
			const size_array: [number, number] = [Math.abs(width), Math.abs(height)];
			const srcset = wp_calculate_image_srcset(wp, size_array, src, meta);
			const sizes = wp_calculate_image_sizes(size_array);
			if (srcset && (sizes || a.sizes)) { a.srcset = srcset; if (!a.sizes) a.sizes = sizes as string; }
		}
	}
	if (a.loading === 'lazy' && a.sizes !== undefined && !wp_sizes_attribute_includes_valid_auto(String(a.sizes)) && await apply_filters(wp, 'wp_img_tag_add_auto_sizes', true)) a.sizes = `auto, ${a.sizes}`;
	// @ports wp-includes/media.php _wp_post_thumbnail_class_filter 7.2
	if (post_thumbnail) a.class = `${a.class} wp-post-image`;
	width = Math.abs(Number(a.width)); height = Math.abs(Number(a.height));
	delete a.width; delete a.height;
	// @ports wp-includes/media.php image_hwstring 7.2
	const hw = `${width ? `width="${width}" ` : ''}${height ? `height="${height}" ` : ''}`;
	return `<img ${hw}`.trimEnd() + Object.entries(a).map(([k, v]) => ` ${k}="${esc_attr(String(v))}"`).join('') + ' />';
}

const ORIENT = (w: number, h: number) => (h > w ? 'portrait' : 'landscape');

// @ports wp-includes/media.php wp_get_original_image_url 7.2
export async function wp_get_original_image_url(wp: WP, post: Post): Promise<string | false> {
	const meta = await wp_get_attachment_metadata(wp, post.ID);
	const url = await wp_get_attachment_url(wp, post);
	if (!meta || !url) return false;
	return meta.original_image ? url.slice(0, url.lastIndexOf('/') + 1) + meta.original_image : url;
}

// @ports wp-includes/media.php wp_prepare_attachment_for_js 7.2 (no audio/video id3 data yet)
// `size_names`: the image_size_names_choose filter (the Site Icon's crop answers with its own sizes).
export async function wp_prepare_attachment_for_js(wp: WP, attachment: Post, size_names = ['thumbnail', 'medium', 'large']): Promise<Record<string, unknown> | null> {
	if (attachment.post_type !== 'attachment') return null;
	const meta = await wp_get_attachment_metadata(wp, attachment.ID);
	const [type, subtype] = attachment.post_mime_type.includes('/') ? attachment.post_mime_type.split('/') : [attachment.post_mime_type, ''];
	const attachment_url = (await wp_get_attachment_url(wp, attachment)) || '';
	const base_url = attachment_url.slice(0, attachment_url.lastIndexOf('/') + 1);
	const file = await get_attached_file(wp, attachment.ID);
	const gmt = (s: string) => Date.parse(s.replace(' ', 'T') + 'Z');
	const response: Record<string, unknown> = {
		id: attachment.ID, title: attachment.post_title, filename: file ? file.slice(file.lastIndexOf('/') + 1) : '', url: attachment_url,
		link: await get_attachment_link(wp, attachment), alt: String(await get_post_meta(wp, attachment.ID, '_wp_attachment_image_alt')),
		author: String(attachment.post_author), description: attachment.post_content, caption: attachment.post_excerpt, name: attachment.post_name,
		status: attachment.post_status, uploadedTo: attachment.post_parent, date: gmt(attachment.post_date_gmt), modified: gmt(attachment.post_modified_gmt),
		menuOrder: attachment.menu_order, mime: attachment.post_mime_type, type, subtype, icon: await wp_mime_type_icon(wp, attachment, '.svg'),
		dateFormatted: mysql2date('F j, Y', attachment.post_date), nonces: { update: false as string | false, delete: false as string | false, edit: false as string | false }, editLink: false, meta: false,
	};
	const author = await get_user_by(wp.db, 'id', attachment.post_author);
	if (author) {
		response.authorName = author.display_name || author.user_nicename;
		response.authorLink = author.ID === wp.user?.ID ? admin_url(wp, 'profile.php') : admin_url(wp, `user-edit.php?user_id=${author.ID}`);
	} else response.authorName = '(no author)';
	if (attachment.post_parent) {
		const parent = await get_post(wp, attachment.post_parent);
		if (parent && (parent.post_status === 'publish' || (await can_post(wp, parent, 'edit')))) { // read_post
			response.uploadedToTitle = parent.post_title || '(no title)';
			response.uploadedToLink = admin_url(wp, `post.php?post=${parent.ID}&action=edit`);
		}
	}
	const bytes = meta && Number(meta.filesize) > 0 ? Number(meta.filesize) : file ? (await wp.env.UPLOADS.head(file))?.size ?? 0 : 0;
	if (bytes) { response.filesizeInBytes = bytes; response.filesizeHumanReadable = size_format(bytes); }
	const context = await get_post_meta(wp, attachment.ID, '_wp_attachment_context');
	response.context = context || '';
	const nonces = response.nonces as Record<string, string | false>;
	if (await can_post(wp, attachment, 'edit')) {
		nonces.update = wp_create_nonce(wp, `update-post_${attachment.ID}`);
		nonces.edit = wp_create_nonce(wp, `image_editor-${attachment.ID}`);
		response.editLink = admin_url(wp, `post.php?post=${attachment.ID}&action=edit`);
	}
	if (await can_post(wp, attachment, 'delete')) nonces.delete = wp_create_nonce(wp, `delete-post_${attachment.ID}`);
	if (meta && (type === 'image' || meta.sizes && Object.keys(meta.sizes).length)) {
		const sizes: Record<string, Record<string, unknown>> = {};
		for (const size of size_names) {
			const size_meta = meta.sizes?.[size];
			if (!size_meta) continue;
			const [width, height] = image_constrain_size_for_editor(wp, size_meta.width, size_meta.height, size);
			sizes[size] = { height, width, url: base_url + size_meta.file, orientation: ORIENT(width, height) };
		}
		if (type === 'image') {
			if (meta.original_image) {
				response.originalImageURL = await wp_get_original_image_url(wp, attachment) || '';
				response.originalImageName = meta.original_image;
			}
			sizes.full = { url: attachment_url };
			if (meta.height !== undefined && meta.width !== undefined) Object.assign(sizes.full, { height: meta.height, width: meta.width, orientation: ORIENT(meta.width, meta.height) });
			Object.assign(response, sizes.full);
		} else if (meta.sizes?.full?.file) {
			const f = meta.sizes.full;
			sizes.full = { url: base_url + f.file, height: f.height, width: f.width, orientation: ORIENT(f.width, f.height) };
		}
		response.sizes = sizes;
	}
	// @ports wp-admin/includes/media.php get_compat_media_markup 7.2 (attachments have no taxonomies or extra fields)
	response.compat = { item: '', meta: '' };
	return response;
}

// The months that have uploads, newest first (the Media Library's date filter).
async function months_with_files(wp: WP) {
	const rows = (await wp.db.prepare("SELECT DISTINCT CAST(strftime('%Y', post_date) AS INTEGER) year, CAST(strftime('%m', post_date) AS INTEGER) month FROM wp_posts WHERE post_type = 'attachment' ORDER BY post_date DESC").all<{ year: number; month: number }>()).results;
	const seen = new Set<string>();
	return rows.filter(r => !seen.has(`${r.year}-${r.month}`) && seen.add(`${r.year}-${r.month}`))
		.map(r => ({ year: String(r.year), month: String(r.month), text: `${mysql2date('F', `2000-${String(r.month).padStart(2, '0')}-01 00:00:00`)} ${r.year}` }));
}

// @ports wp-includes/media.php wp_is_client_side_media_processing_enabled 7.2
export const wp_is_client_side_media_processing_enabled = (wp: WP) => wp.url.protocol === 'https:' || wp.url.hostname === 'localhost' || wp.url.hostname.endsWith('.localhost');

// @ports wp-includes/media.php wp_is_document_isolation_policy_supported 7.2 (Chromium 137 or newer)
export function wp_is_document_isolation_policy_supported(wp: WP): boolean {
	const m = /Chrome\/(\d+)/.exec(wp.req.headers.get('user-agent') ?? '');
	return !!m && Number(m[1]) >= 137;
}

// @ports wp-includes/media.php wp_set_up_cross_origin_isolation 7.2 (the upload screens: the caller knows it is one)
// @ports wp-includes/media.php wp_send_document_isolation_policy_header 7.2
// True when the page is sent with Document-Isolation-Policy (the browser can then resize images itself).
export async function wp_set_up_cross_origin_isolation(wp: WP): Promise<boolean> {
	if (!wp_is_client_side_media_processing_enabled(wp) || !wp_is_document_isolation_policy_supported(wp)) return false;
	if (!(await current_user_can(wp, 'upload_files'))) return false;
	wp.globals.cross_origin_isolated = true;
	return true;
}

// @ports wp-includes/media.php _wp_enqueue_media_upload_pipeline_script 7.2
function _wp_enqueue_media_upload_pipeline_script(wp: WP, handle: string, is_block_editor = false) {
	// The block editor configures the upload-media store itself; the pipeline waits for it.
	if (!wp.globals.cross_origin_isolated) return;
	wp_enqueue_script(wp, handle);
	if (wp.globals.pipeline_settings_added) return;
	wp.globals.pipeline_settings_added = true;
	const settings = { ...media_data.pipeline, isBlockEditor: is_block_editor };
	wp_add_inline_script(wp, 'media-upload-pipeline', `( ( settings ) => {\n\twindow._wpMediaUploadPipelineSettings = settings;\n} )( ${JSON.stringify(settings).replace(/</g, '\\u003C').replace(/>/g, '\\u003E')} );`, 'before');
}
// @ports wp-includes/media.php wp_enqueue_media_frame_upload 7.2
export const wp_enqueue_media_frame_upload = (wp: WP, is_block_editor = false) => _wp_enqueue_media_upload_pipeline_script(wp, 'media-frame-upload', is_block_editor);
// @ports wp-includes/media.php wp_enqueue_media_new_upload 7.2
export const wp_enqueue_media_new_upload = (wp: WP) => _wp_enqueue_media_upload_pipeline_script(wp, 'media-new-upload');

// @ports wp-includes/media.php wp_plupload_default_settings 7.2 (pluploadL10n is registered; the settings carry a nonce)
export function wp_plupload_default_settings(wp: WP) {
	const settings = JSON.parse(JSON.stringify(media_data.plupload).replace(/\{\{nonce:([\w-]+)\}\}/g, (_, a: string) => wp_create_nonce(wp, a)));
	wp_override_extra(wp, 'scripts', 'wp-plupload', { data: `${extra_of(wp, 'scripts', 'wp-plupload').data}\nvar _wpPluploadSettings = ${JSON.stringify(settings)};` });
}

// @ports wp-includes/media.php wp_enqueue_media 7.2 (for the post being edited, or none)
export async function wp_enqueue_media(wp: WP, args: { post?: Post; is_block_editor?: boolean } = {}) {
	if (wp.globals.did_enqueue_media) return;
	wp.globals.did_enqueue_media = true;
	const s = media_data.settings as Record<string, unknown>;
	const fill = (v: unknown) => JSON.parse(JSON.stringify(v).replaceAll('{{siteurl}}', wp.siteurl));
	const settings: Record<string, unknown> = {
		tabs: s.tabs, tabUrl: fill(s.tabUrl), mimeTypes: s.mimeTypes, captions: s.captions,
		nonce: { sendToEditor: wp_create_nonce(wp, 'media-send-to-editor'), setAttachmentThumbnail: wp_create_nonce(wp, 'set-attachment-thumbnail') },
		post: { id: 0 } as Record<string, unknown>,
		defaultProps: { link: wp.options.get('image_default_link_type') ?? '', align: wp.options.get('image_default_align') ?? '', size: wp.options.get('image_default_size') ?? '' },
		attachmentCounts: s.attachmentCounts, oEmbedProxyUrl: fill(s.oEmbedProxyUrl), embedExts: s.embedExts, embedMimes: s.embedMimes, contentWidth: content_width(wp) || null,
		months: await months_with_files(wp), mediaTrash: s.mediaTrash,
		infiniteScrolling: (await get_user_option(wp, 'infinite_scrolling')) === 'false' ? 0 : 1,
	};
	if (args.post) {
		const post = settings.post as Record<string, unknown>;
		post.id = args.post.ID;
		post.nonce = wp_create_nonce(wp, `update-post_${args.post.ID}`);
		// (theme support for post thumbnails, and the type's: posts and pages as before, every theme here supporting them (a block
		// theme by _add_default_theme_supports, not ported in current_theme_supports); a theme's type by its supports)
		const { current_theme_supports } = await import('./theme');
		const { post_type_supports } = await import('./post');
		const thumbnails = ['post', 'page'].includes(args.post.post_type) || (current_theme_supports(wp, 'post-thumbnails') && post_type_supports(wp, args.post.post_type, 'thumbnail'));
		if (thumbnails) post.featuredImageId = String(await get_post_meta(wp, args.post.ID, '_thumbnail_id')) || -1; // the meta string, or -1
	}
	wp_enqueue_script(wp, 'media-editor');
	wp_enqueue_media_frame_upload(wp, args.is_block_editor);
	// The post type's labels (insert_into_item, uploaded_to_this_item): a page's.
	const labels = args.post?.post_type === 'page' ? { insertIntoPost: 'Insert into page', uploadedToThisPost: 'Uploaded to this page' } : {};
	wp_localize_script(wp, 'media-views', '_wpMediaViewsL10n', { ...media_data.strings, ...labels, settings });
	wp_enqueue_script(wp, 'media-audiovideo');
	wp_enqueue_style(wp, 'media-views');
	if (wp.url.pathname.startsWith('/wp-admin/')) wp_enqueue_script(wp, 'mce-view', 'image-edit'); // is_admin()
	wp_enqueue_style(wp, 'imgareaselect');
	wp_plupload_default_settings(wp);
}

const get_user_option = async (wp: WP, key: string) => {
	const { get_user_meta } = await import('./user');
	return wp.user ? get_user_meta(wp.db, wp.user.ID, key) : '';
};

// The templates wp_print_media_templates() prints in the admin footer (dumped with the editor's data).
export const wp_print_media_templates = (wp: WP) => editor_data.media_templates.replaceAll('{{siteurl}}', wp.siteurl);

type LoadingAttrs = { decoding?: string; loading?: string; fetchpriority?: string };

// @ports wp-includes/media.php wp_maybe_add_fetchpriority_high_attr 7.2
// @ports wp-includes/media.php wp_high_priority_element_flag 7.2 (once per page: wp.globals.high_priority_element)
function wp_maybe_add_fetchpriority_high_attr(wp: WP, out: LoadingAttrs, tag: string, attr: { width?: number; height?: number; fetchpriority?: string }) {
	if (tag !== 'img') return out;
	const existing = attr.fetchpriority;
	if (existing && existing !== 'auto') {
		if (existing === 'high') { out.fetchpriority = 'high'; wp.globals.high_priority_element = false; }
		return out;
	}
	if (out.loading === 'lazy' || !wp.globals.high_priority_element) return out;
	if (50000 <= Number(attr.width) * Number(attr.height)) { // wp_min_priority_img_pixels
		if (existing !== 'auto') out.fetchpriority = 'high';
		wp.globals.high_priority_element = false;
	}
	return out;
}

// @ports wp-includes/media.php wp_get_loading_optimization_attributes 7.2
// @ports wp-includes/media.php wp_increase_content_media_count 7.2 (wp.globals.media_count)
// @ports wp-includes/media.php wp_omit_loading_attr_threshold 7.2 (wp.globals.omit_loading_attr_threshold: 3 unless the theme filters it)
// In the main loop the first images (3 by default) load eagerly and the first big one gets fetchpriority="high"; later ones are lazy.
// Inside the_content (wp.globals.doing_the_content) only its own filter adds them.
export function wp_get_loading_optimization_attributes(wp: WP, tag: 'img' | 'iframe', attr: { width?: number; height?: number; loading?: string; fetchpriority?: string; decoding?: string }, context: string): LoadingAttrs {
	const g = wp.globals;
	if (context === 'template' || (context !== 'the_content' && g.doing_the_content)) return {};
	const out: LoadingAttrs = {};
	if (tag === 'img') out.decoding = attr.decoding ?? 'async';
	if (attr.width === undefined || attr.height === undefined) return out;
	let in_viewport: boolean | null = null, increase = false, maybe_increase = false;
	if (attr.loading) in_viewport = attr.loading !== 'lazy';
	const fp = attr.fetchpriority, low = fp === 'low';
	if (fp === 'high') { if (in_viewport === false) out.fetchpriority = 'high'; else in_viewport = true; }
	else if (low) { in_viewport = false; out.fetchpriority = 'low'; }
	else if (fp === 'auto') out.fetchpriority = 'auto';
	if (in_viewport === null) {
		if (context === 'template_part_header' || context === 'get_header_image_tag') { in_viewport = true; maybe_increase = true; }
		else if (!wp.url.pathname.startsWith('/wp-admin/') && g.in_the_loop) { increase = true; in_viewport = g.media_count < g.omit_loading_attr_threshold; }
		// The main query before its loop, inside a classic theme's header (get_header ran, get_footer not yet).
		else if (g.before_loop && did_action(wp, 'get_header') && !did_action(wp, 'get_footer')) { in_viewport = true; maybe_increase = true; }
	}
	if (in_viewport) wp_maybe_add_fetchpriority_high_attr(wp, out, tag, attr);
	else if (!low && wp.globals.lazy_loading_enabled) out.loading = 'lazy'; // wp_lazy_loading_enabled()
	if (fp !== 'auto') {
		if (increase) g.media_count++;
		else if (maybe_increase && 50000 <= attr.width * attr.height) g.media_count++;
	}
	return out;
}

// @ports wp-includes/media.php wp_image_src_get_dimensions 7.2
function wp_image_src_get_dimensions(image_src: string, meta: AttachmentMetadata): [number, number] | false {
	if (meta.file && image_src.includes(meta.file.slice(meta.file.lastIndexOf('/') + 1))) return [Number(meta.width), Number(meta.height)];
	const name = image_src.slice(image_src.lastIndexOf('/') + 1);
	for (const s of Object.values(meta.sizes ?? {})) if (s.file === name) return [Number(s.width), Number(s.height)];
	return false;
}

// @ports wp-includes/media.php wp_filter_content_tags 7.2 (no wp_content_img_tag filters)
// @ports wp-includes/media.php wp_img_tag_add_width_and_height_attr 7.2
// @ports wp-includes/media.php wp_img_tag_add_srcset_and_sizes_attr 7.2
// @ports wp-includes/media.php wp_image_add_srcset_and_sizes 7.2
// @ports wp-includes/media.php wp_img_tag_add_loading_optimization_attrs 7.2
// @ports wp-includes/media.php wp_img_tag_add_auto_sizes 7.2
// @ports wp-includes/media.php wp_iframe_tag_add_loading_attr 7.2 (no wp_iframe_tag_add_loading_attr filters)
export async function wp_filter_content_tags(wp: WP, content: string, context = 'the_content'): Promise<string> {
	const add_iframe_loading_attr = wp.globals.lazy_loading_enabled; // wp_lazy_loading_enabled( 'iframe', $context )
	const matches = [...content.matchAll(/<(img|iframe)\s[^>]+>/g)];
	// The unique img and iframe tags found in $content, each filtered once, in order of occurrence (as it is relevant for
	// whether or not to lazy-load).
	const images = new Set(matches.filter(m => m[1] === 'img').map(m => m[0]));
	const iframes = new Set(matches.filter(m => m[1] === 'iframe').map(m => m[0]));
	for (const [tag] of matches) {
		if (iframes.has(tag)) {
			iframes.delete(tag);
			let iframe = tag;
			if (add_iframe_loading_attr && !iframe.includes(' loading=')) {
				// The loading attribute value is got before the check below, so that even iframes that are ineligible for being
				// lazy-loaded are counted.
				const opt = wp_get_loading_optimization_attributes(wp, 'iframe', {
					width: iframe.includes(' width="') ? 100 : undefined, height: iframe.includes(' height="') ? 100 : undefined }, context);
				if (iframe.includes(' src="') && iframe.includes(' width="') && iframe.includes(' height="') && opt.loading) {
					iframe = iframe.replace('<iframe', `<iframe loading="${esc_attr(['lazy', 'eager'].includes(opt.loading) ? opt.loading : 'lazy')}"`);
				}
			}
			if (iframe !== tag) content = content.split(tag).join(iframe);
			continue;
		}
		if (!images.has(tag)) continue;
		images.delete(tag);
		let image = tag;
		const id = Number(/wp-image-([0-9]+)/i.exec(image)?.[1] ?? 0);
		const post = id ? await get_post(wp, id) : null;
		const meta = post ? await wp_get_attachment_metadata(wp, id) : false;
		const src = (/src="([^"]+)"/.exec(image)?.[1] ?? '').split('?')[0];
		if (meta && src && !image.includes(' width=') && !image.includes(' height=')) {
			const size = wp_image_src_get_dimensions(src, meta);
			if (size && size[0] && size[1]) {
				const style_width = Number(/style="width:\s*(\d+)px;"/.exec(image)?.[1] ?? 0);
				if (style_width) { size[1] = Math.round(size[1] * style_width / size[0]); size[0] = style_width; }
				image = image.replace('<img', `<img width="${size[0]}" height="${size[1]}"`);
			}
		}
		if (meta && src && !image.includes(' srcset=') && meta.sizes && Object.keys(meta.sizes).length) {
			const edit_hash = meta.file ? /-e[0-9]{13}/.exec(meta.file)?.[0] : undefined;
			if (!edit_hash || src.slice(src.lastIndexOf('/') + 1).includes(edit_hash)) {
				const w = Number(/ width="([0-9]+)"/.exec(image)?.[1] ?? 0), h = Number(/ height="([0-9]+)"/.exec(image)?.[1] ?? 0);
				const size_array = w && h ? [w, h] as [number, number] : wp_image_src_get_dimensions(src, meta);
				const srcset = size_array ? wp_calculate_image_srcset(wp, size_array, src, meta) : false;
				const sizes = srcset && size_array ? (image.indexOf(' sizes=') > 0 ? true : wp_calculate_image_sizes(size_array)) : false;
				if (srcset && sizes) image = image.replace(/<img ([^>]+?)[\/ ]*>/, (_m, attrs: string) => `<img ${attrs} srcset="${esc_attr(srcset)}"${typeof sizes === 'string' ? ` sizes="${esc_attr(sizes)}"` : ''} />`);
			}
		}
		// Loading optimization: decoding first, then loading, then fetchpriority, each put right after "<img".
		const width = /\swidth=["']([0-9]+)["']/.exec(image)?.[1], height = /\sheight=["']([0-9]+)["']/.exec(image)?.[1];
		const loading = / loading=["']([A-Za-z]+)["']/.exec(image)?.[1], fetchpriority = / fetchpriority=["']([A-Za-z]+)["']/.exec(image)?.[1], decoding = / decoding=["']([A-Za-z]+)["']/.exec(image)?.[1];
		const opt = wp_get_loading_optimization_attributes(wp, 'img', { width: width ? Number(width) : undefined, height: height ? Number(height) : undefined, loading, fetchpriority, decoding }, context);
		if (image.includes(' src="')) {
			if (!decoding && opt.decoding) image = image.replace('<img', `<img decoding="${opt.decoding}"`);
			if (image.includes(' width="') && image.includes(' height="')) {
				if (!loading && opt.loading) image = image.replace('<img', `<img loading="${opt.loading}"`);
			}
			if (!fetchpriority && opt.fetchpriority) image = image.replace('<img', `<img fetchpriority="${opt.fetchpriority}"`);
		}
		if (/ loading="lazy"/i.test(image) && / width="/.test(image) && await apply_filters(wp, 'wp_img_tag_add_auto_sizes', true)) {
			const sizes = / sizes="([^"]*)"/.exec(image)?.[1];
			if (sizes !== undefined && !/^auto(?:\s*,|$)/i.test(sizes.trim())) image = image.replace(` sizes="${sizes}"`, ` sizes="auto, ${sizes}"`);
		}
		if (image !== tag) content = content.split(tag).join(image);
	}
	return content;
}

// ---- Audio (the [audio] shortcode) ----

// @ports wp-includes/media.php wp_mediaelement_fallback 7.2
export const wp_mediaelement_fallback = async (wp: WP, url: string) =>
	apply_filters(wp, 'wp_mediaelement_fallback', `<a href="${esc_url(url)}">${esc_url(url)}</a>`, url);

// @ports wp-includes/media.php wp_get_audio_extensions 7.2
export const wp_get_audio_extensions = async (wp: WP) => apply_filters<string[]>(wp, 'wp_audio_extensions', ['mp3', 'ogg', 'flac', 'm4a', 'wav']);

// @ports wp-includes/media.php get_attached_media 7.2 (get_children(): the first one, as the audio shortcode takes it)
async function get_attached_media_first(wp: WP, type: string, post_id: number): Promise<Post | null> {
	if (!post_id) return null;
	const mt = wp_post_mime_type_where(type);
	return (await wp.db.prepare(`SELECT p.* FROM wp_posts p WHERE p.post_parent = ? AND p.post_type = 'attachment' AND ${mt.sql} ORDER BY p.menu_order ASC, p.ID ASC LIMIT 1`)
		.bind(post_id, ...mt.args).first<Post>()) ?? null;
}

// @ports wp-includes/functions.php wp_validate_boolean 7.2 (a string)
const wp_validate_boolean = (v: string) => (v.toLowerCase() === 'false' ? false : !(v === '' || v === '0'));

// static $instance: the audio shortcodes of this request.
const audio_instances = new WeakMap<WP, number>();

// @ports wp-includes/media.php wp_audio_shortcode 7.2 (an id3-less file; the post's own attached audio when no source is given)
export async function wp_audio_shortcode(wp: WP, attr: ShortcodeAtts, content = ''): Promise<string | null> {
	const post_id = wp.globals.post?.ID ?? 0;
	const instance = (audio_instances.get(wp) ?? 0) + 1;
	audio_instances.set(wp, instance);
	const override = await apply_filters(wp, 'wp_audio_shortcode_override', '', attr, content, instance);
	if (override !== '') return override;
	let audio: Post | null = null;
	const default_types = [...await wp_get_audio_extensions(wp)];
	const defaults_atts: Record<string, string> = { src: '', loop: '', autoplay: '', muted: 'false', preload: 'none', class: 'wp-audio-shortcode', style: 'width: 100%;' };
	for (const type of default_types) defaults_atts[type] = '';
	const atts = shortcode_atts(defaults_atts, attr); // (no shortcode_atts_audio filters)
	let primary = false;
	if (atts.src !== '' && atts.src !== '0') {
		const type = wp_check_filetype(atts.src, wp_get_mime_types());
		if (!default_types.includes(String(type.ext || '').toLowerCase())) return `<a class="wp-embedded-audio" href="${esc_url(atts.src)}">${esc_html(atts.src)}</a>`;
		primary = true;
		default_types.unshift('src');
	} else {
		for (const ext of default_types) {
			if (atts[ext] === '' || atts[ext] === '0') continue;
			const type = wp_check_filetype(atts[ext], wp_get_mime_types());
			if (String(type.ext || '').toLowerCase() === ext) primary = true;
		}
	}
	if (!primary) {
		audio = await get_attached_media_first(wp, 'audio', post_id);
		if (!audio) return null;
		atts.src = (await wp_get_attachment_url(wp, audio)) || '';
		if (!atts.src) return null;
		default_types.unshift('src');
	}
	const library = await apply_filters(wp, 'wp_audio_shortcode_library', 'mediaelement');
	if (library === 'mediaelement' && did_action(wp, 'init')) {
		wp_enqueue_style(wp, 'wp-mediaelement');
		wp_enqueue_script(wp, 'wp-mediaelement');
	}
	atts.class = await apply_filters(wp, 'wp_audio_shortcode_class', atts.class, atts);
	const html_atts: Record<string, string | boolean> = {
		class: atts.class, id: `audio-${post_id}-${instance}`, loop: wp_validate_boolean(atts.loop), autoplay: wp_validate_boolean(atts.autoplay),
		muted: wp_validate_boolean(atts.muted), preload: atts.preload, style: atts.style,
	};
	// These ones should just be omitted altogether if they are blank.
	for (const a of ['loop', 'autoplay', 'preload', 'muted']) if (!html_atts[a] || html_atts[a] === '0') delete html_atts[a];
	const attr_strings: string[] = [];
	for (const [name, value] of Object.entries(html_atts)) {
		if (['loop', 'autoplay', 'muted'].includes(name) && value === true) attr_strings.push(esc_attr(name)); // boolean attributes without a value
		else if (name === 'preload') { if (['none', 'metadata', 'auto'].includes(String(value))) attr_strings.push(`${esc_attr(name)}="${esc_attr(String(value))}"`); }
		else attr_strings.push(`${esc_attr(name)}="${esc_attr(value === true ? '1' : value === false ? '' : value)}"`);
	}
	let html = `<audio ${attr_strings.join(' ')} controls="controls">`;
	let fileurl = '';
	for (const fallback of default_types) {
		if (atts[fallback] === '' || atts[fallback] === '0') continue;
		if (fileurl === '') fileurl = atts[fallback];
		const type = wp_check_filetype(atts[fallback], wp_get_mime_types());
		const url = add_query_arg({ _: instance }, atts[fallback]);
		html += `<source type="${type.type || ''}" src="${esc_url(url)}" />`;
	}
	if (library === 'mediaelement') html += await wp_mediaelement_fallback(wp, fileurl);
	html += '</audio>';
	return apply_filters(wp, 'wp_audio_shortcode', html, atts, audio, post_id, library);
}
add_shortcode('audio', async (wp, atts, content) => (await wp_audio_shortcode(wp, atts, content ?? '')) ?? '');

// @ports wp-includes/media.php attachment_url_to_postid 7.2 (MySQL's case-insensitive match of the file: COLLATE NOCASE)
export async function attachment_url_to_postid(wp: WP, url: string): Promise<number> {
	const pre = await apply_filters<number | null>(wp, 'pre_attachment_url_to_postid', null, url);
	if (pre !== null) return Math.trunc(Number(pre)) || 0;
	const dir = wp_upload_dir(wp); // wp_get_upload_dir()
	let path = url;
	const scheme = (u: string) => /^([a-z][a-z0-9+.-]*):/i.exec(u)?.[1];
	const site_scheme = scheme(dir.url), image_scheme = scheme(path);
	// Force the protocols to match if needed.
	if (image_scheme !== undefined && image_scheme !== site_scheme) path = path.replaceAll(image_scheme, site_scheme ?? '');
	if (path.startsWith(`${dir.baseurl}/`)) path = path.slice(`${dir.baseurl}/`.length);
	const results = (await wp.db.prepare("SELECT post_id, meta_value FROM wp_postmeta WHERE meta_key = '_wp_attached_file' AND meta_value = ? COLLATE NOCASE")
		.bind(path).all<{ post_id: number; meta_value: string }>()).results;
	let post_id: number | null = null;
	if (results.length) {
		// Use the first available result, but prefer a case-sensitive match, if exists.
		post_id = results[0].post_id;
		if (results.length > 1) {
			for (const result of results) {
				if (path === result.meta_value) { post_id = result.post_id; break; }
			}
		}
	}
	return Math.trunc(Number(await apply_filters(wp, 'attachment_url_to_postid', post_id, url))) || 0;
}
