// ← wp-includes/media.php: image sizes, attachments for the media views, wp_enqueue_media(), the [audio], [video] and [gallery]
// shortcodes and the galleries of a post (get_post_galleries).
import { apply_filters, did_action } from './plugin';
import type { WP } from '../wp-settings';
import { admin_url } from '../wp-settings';
import { wp_post_mime_type_where, type Post } from './class-wp-query';
import { current_user_can } from './capabilities';
import { add_query_arg, mysql2date, remove_query_arg, size_format, wp_check_filetype, wp_get_mime_types, wp_upload_dir } from './functions';
import { esc_attr, esc_html } from '../html';
import { esc_url } from './formatting';
import { add_shortcode, do_shortcode_tag, get_shortcode_regex, has_shortcode, shortcode_atts, shortcode_parse_atts, shortcode_tag_names, type ShortcodeAtts } from './shortcodes';
import { is_admin } from '../wp-settings';
import { tag_escape, wptexturize } from './formatting';
import { wp_kses, wp_kses_allowed_post_tags } from './kses';
import { intval } from '../php';
import { current_theme_supports_html5 } from './general-template';
import { wp_unique_prefixed_id } from './functions';
import { sanitize_html_class } from './general-template';
import { get_attachment_link } from './link-template';
import { get_attached_file, get_attachments, get_post, get_post_meta, wp_get_attachment_metadata, wp_get_attachment_url, wp_mime_type_icon, type AttachmentMetadata } from './post';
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

// The audio and video file extensions WordPress lists, before the wp_audio_extensions and wp_video_extensions filters.
export const wp_get_audio_extension_list = ['mp3', 'ogg', 'flac', 'm4a', 'wav'];
export const wp_get_video_extension_list = ['mp4', 'm4v', 'webm', 'ogv', 'flv'];
// @ports wp-includes/media.php wp_get_audio_extensions 7.2
export const wp_get_audio_extensions = async (wp: WP) => apply_filters<string[]>(wp, 'wp_audio_extensions', [...wp_get_audio_extension_list]);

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

// ---- Captions (the [caption] shortcode) ----

// @ports wp-includes/media.php img_caption_shortcode 7.2 (no img_caption_shortcode or img_caption_shortcode_width filters)
// An image with its caption: a figure (a theme with html5 captions) or a div.
export async function img_caption_shortcode(wp: WP, attr: ShortcodeAtts, content = ''): Promise<string> {
	attr = new Map(attr);
	// New-style shortcode with the caption inside the shortcode with the link and image tags.
	if (!attr.has('caption')) {
		const m = /((?:<a [^>]+>\s*)?<img [^>]+>(?:\s*<\/a>)?)(.*)/is.exec(content);
		if (m) { content = m[1]; attr.set('caption', m[2].trim()); }
	} else if (attr.get('caption')!.includes('<')) attr.set('caption', wp_kses(attr.get('caption')!, 'post'));
	const atts = shortcode_atts({ id: '', caption_id: '', align: 'alignnone', width: '', caption: '', class: '' }, attr); // (no shortcode_atts_caption filters)
	const width_att = intval(atts.width);
	if (width_att < 1 || php_empty_string(atts.caption)) return content;
	let id = '', caption_id = '', describedby = '', unique_id_value = '', caption_id_value = '';
	if (atts.id) {
		atts.id = sanitize_html_class(atts.id);
		unique_id_value = wp_unique_prefixed_id(wp, `${atts.id}-`).replace(/-1$/, '');
		id = `id="${esc_attr(unique_id_value)}" `;
	}
	if (atts.caption_id) {
		// User explicitly provided a caption_id - make it unique.
		atts.caption_id = sanitize_html_class(atts.caption_id);
		caption_id_value = wp_unique_prefixed_id(wp, `${atts.caption_id}-`).replace(/-1$/, '');
	} else if (unique_id_value) {
		// Derive from the already-unique figure ID - guaranteed unique, no need for second call.
		caption_id_value = `caption-${unique_id_value.replaceAll('_', '-')}`;
	}
	if (caption_id_value) {
		caption_id = `id="${esc_attr(caption_id_value)}" `;
		describedby = `aria-describedby="${esc_attr(caption_id_value)}" `;
	}
	const klass = `wp-caption ${atts.align} ${atts.class}`.trim();
	const html5 = await current_theme_supports_html5(wp, 'caption');
	// HTML5 captions never added the extra 10px to the image width.
	const caption_width = html5 ? width_att : 10 + width_att;
	const style = caption_width ? `style="width: ${caption_width}px" ` : '';
	const { do_shortcode } = await import('./shortcodes');
	if (html5) return `<figure ${id}${describedby}${style}class="${esc_attr(klass)}">${await do_shortcode(wp, content)}<figcaption ${caption_id}class="wp-caption-text">${atts.caption}</figcaption></figure>`;
	return `<div ${id}${style}class="${esc_attr(klass)}">${(await do_shortcode(wp, content)).replaceAll('<img ', `<img ${describedby}`)}<p ${caption_id}class="wp-caption-text">${atts.caption}</p></div>`;
}
const php_empty_string = (s: string) => s === '' || s === '0';
add_shortcode('wp_caption', (wp, atts, content) => img_caption_shortcode(wp, atts, content ?? ''));
add_shortcode('caption', (wp, atts, content) => img_caption_shortcode(wp, atts, content ?? ''));

// ---- Video (the [video] shortcode) ----

// PHP's empty()
const empty = (v: unknown) => v === undefined || v === null || v === false || v === '' || v === 0 || v === '0' || (Array.isArray(v) && !v.length);

// @ports wp-includes/media.php wp_get_video_extensions 7.2
// The list of supported video formats.
export const wp_get_video_extensions = async (wp: WP) => apply_filters<string[]>(wp, 'wp_video_extensions', [...wp_get_video_extension_list]);

// static $instance: the video shortcodes of this request.
const video_instances = new WeakMap<WP, number>();

// @ports wp-includes/media.php wp_video_shortcode 7.2 (no shortcode_atts_video filters)
// Builds the Video shortcode output: a MediaElement player for a file, a YouTube or a Vimeo URL, or the post's own attached
// video when no source is given (null: none).
export async function wp_video_shortcode(wp: WP, attr: ShortcodeAtts, content = ''): Promise<string | null> {
	const cw = content_width(wp); // global $content_width
	const post_id = wp.globals.post ? wp.globals.post.ID : 0;
	const instance = (video_instances.get(wp) ?? 0) + 1;
	video_instances.set(wp, instance);
	// Filters the default video shortcode output.
	const override = await apply_filters(wp, 'wp_video_shortcode_override', '', attr, content, instance);
	if (override !== '') return override;
	let video: Post | null = null;
	const default_types = [...await wp_get_video_extensions(wp)];
	const defaults_atts: Record<string, string | number> = { src: '', poster: '', loop: '', autoplay: '', muted: 'false', preload: 'metadata', width: 640, height: 360, class: 'wp-video-shortcode' };
	for (const type of default_types) defaults_atts[type] = '';
	const atts: Record<string, string | number> = {};
	for (const [name, fallback] of Object.entries(defaults_atts)) atts[name] = attr.has(name) ? attr.get(name)! : fallback; // shortcode_atts()
	const str = (k: string) => String(atts[k]);
	const num = (v: string | number) => Number(v) || 0;
	if (is_admin(wp)) {
		// Shrink the video so it isn't huge in the admin.
		if (num(atts.width) > num(defaults_atts.width)) {
			atts.height = Math.round((num(atts.height) * num(defaults_atts.width)) / num(atts.width));
			atts.width = defaults_atts.width;
		}
	} else if (cw && num(atts.width) > cw) {
		// If the video is bigger than the theme.
		atts.height = Math.round((num(atts.height) * cw) / num(atts.width));
		atts.width = cw;
	}
	let is_vimeo = false;
	let is_youtube = false;
	const yt_pattern = /^https?:\/\/(?:www\.)?(?:youtube\.com\/watch|youtu\.be\/)/;
	const vimeo_pattern = /^https?:\/\/(.+\.)?vimeo\.com\/.*/;
	let primary = false;
	if (!empty(atts.src)) {
		is_vimeo = vimeo_pattern.test(str('src'));
		is_youtube = yt_pattern.test(str('src'));
		if (!is_youtube && !is_vimeo) {
			const type = wp_check_filetype(str('src'), wp_get_mime_types());
			if (!default_types.includes(String(type.ext || '').toLowerCase())) return `<a class="wp-embedded-video" href="${esc_url(str('src'))}">${esc_html(str('src'))}</a>`;
		}
		if (is_vimeo) wp_enqueue_script(wp, 'mediaelement-vimeo');
		primary = true;
		default_types.unshift('src');
	} else {
		for (const ext of default_types) {
			if (!empty(atts[ext])) {
				const type = wp_check_filetype(str(ext), wp_get_mime_types());
				if (String(type.ext || '').toLowerCase() === ext) primary = true;
			}
		}
	}
	if (!primary) {
		video = await get_attached_media_first(wp, 'video', post_id);
		if (!video) return null;
		atts.src = (await wp_get_attachment_url(wp, video)) || '';
		if (empty(atts.src)) return null;
		default_types.unshift('src');
	}
	// Filters the media library used for the video shortcode.
	const library = await apply_filters(wp, 'wp_video_shortcode_library', 'mediaelement');
	if (library === 'mediaelement' && did_action(wp, 'init')) {
		wp_enqueue_style(wp, 'wp-mediaelement');
		wp_enqueue_script(wp, 'wp-mediaelement');
		wp_enqueue_script(wp, 'mediaelement-vimeo');
	}
	// MediaElement.js has issues with some URL formats for Vimeo and YouTube, so update the URL to prevent the ME.js player
	// from breaking.
	if (library === 'mediaelement') {
		if (is_youtube) {
			// Remove `feature` query arg and force SSL - see #40866.
			atts.src = remove_query_arg(['feature'], str('src')).replace(/^\w+:\/\//, 'https://'); // set_url_scheme( …, 'https' )
		} else if (is_vimeo) {
			// Remove all query arguments and force SSL - see #40866.
			const parsed_vimeo_url = new URL(str('src'));
			const vimeo_src = `https://${parsed_vimeo_url.host}${parsed_vimeo_url.pathname}`;
			// Add loop param for mejs bug - see #40977, not needed after #39686.
			const loop = !empty(atts.loop) ? '1' : '0';
			atts.src = add_query_arg({ loop }, vimeo_src);
		}
	}
	// Filters the class attribute for the video shortcode output container.
	atts.class = await apply_filters(wp, 'wp_video_shortcode_class', str('class'), atts);
	const html_atts: Record<string, string | number | boolean> = {
		class: str('class'), id: `video-${post_id}-${instance}`, width: Math.abs(Math.trunc(num(atts.width))), height: Math.abs(Math.trunc(num(atts.height))),
		poster: esc_url(str('poster')), loop: wp_validate_boolean(str('loop')), autoplay: wp_validate_boolean(str('autoplay')),
		muted: wp_validate_boolean(str('muted')), preload: str('preload'),
	};
	// These ones should just be omitted altogether if they are blank.
	for (const a of ['poster', 'loop', 'autoplay', 'preload', 'muted']) if (empty(html_atts[a])) delete html_atts[a];
	const attr_strings: string[] = [];
	for (const [attribute_name, attribute_value] of Object.entries(html_atts)) {
		if (['loop', 'autoplay', 'muted'].includes(attribute_name) && attribute_value === true) {
			// Add boolean attributes without their value for true.
			attr_strings.push(esc_attr(attribute_name));
		} else if (attribute_name === 'preload' && !empty(attribute_value)) {
			// Handle the preload attribute with specific allowed values.
			if (['none', 'metadata', 'auto'].includes(String(attribute_value))) attr_strings.push(`${esc_attr(attribute_name)}="${esc_attr(String(attribute_value))}"`);
		} else if (!empty(attribute_value)) {
			// For non-boolean attributes, add them with their value.
			attr_strings.push(`${esc_attr(attribute_name)}="${esc_attr(attribute_value === true ? '1' : String(attribute_value))}"`);
		}
	}
	let html = `<video ${attr_strings.join(' ')} controls="controls">`;
	let fileurl = '';
	for (const fallback of default_types) {
		if (!empty(atts[fallback])) {
			if (fileurl === '') fileurl = str(fallback);
			let type: string | false;
			if (fallback === 'src' && is_youtube) type = 'video/youtube';
			else if (fallback === 'src' && is_vimeo) type = 'video/vimeo';
			else type = wp_check_filetype(str(fallback), wp_get_mime_types()).type;
			const url = add_query_arg({ _: instance }, str(fallback));
			html += `<source type="${type || ''}" src="${esc_url(url)}" />`;
		}
	}
	if (!empty(content)) {
		if (content.includes('\n')) content = content.replaceAll('\r\n', '').replaceAll('\n', '').replaceAll('\t', '');
		html += content.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, ''); // trim()
	}
	if (library === 'mediaelement') html += await wp_mediaelement_fallback(wp, fileurl);
	html += '</video>';
	let width_rule = '';
	if (!empty(atts.width)) width_rule = `width: ${Math.trunc(num(atts.width))}px;`;
	const output = `<div style="${width_rule}" class="wp-video">${html}</div>`;
	// Filters the output of the video shortcode.
	return apply_filters(wp, 'wp_video_shortcode', output, atts, video, post_id, library);
}
add_shortcode('video', async (wp, atts, content) => (await wp_video_shortcode(wp, atts, content ?? '')) ?? '');

// ---- Galleries (the [gallery] shortcode, get_post_galleries) ----

// static $instance: the galleries of this request.
const gallery_instances = new WeakMap<WP, number>();

// current_theme_supports( 'html5', 'gallery' ): a block theme's default supports (_add_default_theme_supports) include it.
async function supports_html5_gallery(wp: WP): Promise<boolean> {
	const { wp_is_block_theme } = await import('../wp-content/themes');
	if (wp_is_block_theme(wp)) return true;
	const { get_theme_support } = await import('./theme');
	const support = get_theme_support(wp, 'html5');
	return Array.isArray(support) && Array.isArray(support[0]) && (support[0] as string[]).includes('gallery');
}

// @ports wp-includes/media.php gallery_shortcode 7.2 (no shortcode_atts_gallery filters; not in a feed; left to right)
// Builds the Gallery shortcode output: the images attached to the post (or the ones it lists, `ids`), linked to their
// attachment pages or files.
export async function gallery_shortcode(wp: WP, raw: ShortcodeAtts): Promise<string> {
	const post = wp.globals.post;
	const instance = (gallery_instances.get(wp) ?? 0) + 1;
	gallery_instances.set(wp, instance);
	const attr = new Map(raw);
	if (!empty(attr.get('ids'))) {
		// 'ids' is explicitly ordered, unless you specify otherwise.
		if (empty(attr.get('orderby'))) attr.set('orderby', 'post__in');
		attr.set('include', attr.get('ids')!);
	}
	// Filters the default gallery shortcode output: a theme's own markup when it returns any.
	let output: string = await apply_filters(wp, 'post_gallery', '', attr, instance);
	if (!empty(output)) return output;
	const html5 = await supports_html5_gallery(wp);
	const atts = shortcode_atts({
		order: 'ASC', orderby: 'menu_order ID', id: String(post ? post.ID : 0), itemtag: html5 ? 'figure' : 'dl', icontag: html5 ? 'div' : 'dt',
		captiontag: html5 ? 'figcaption' : 'dd', columns: '3', size: 'thumbnail', include: '', exclude: '', link: '',
	}, attr);
	const id = Math.trunc(Number(atts.id)) || 0;
	let attachments: Post[];
	let post_parent_id = 0;
	if (!empty(atts.include)) {
		attachments = await get_attachments(wp, { include: atts.include, post_status: 'inherit', post_mime_type: 'image', order: atts.order, orderby: atts.orderby });
	} else {
		post_parent_id = id;
		attachments = await get_attachments(wp, { post_parent: id, exclude: atts.exclude, post_status: 'inherit', post_mime_type: 'image', order: atts.order, orderby: atts.orderby });
	}
	if (post_parent_id) {
		const post_parent = await get_post(wp, post_parent_id);
		const { is_post_publicly_viewable } = await import('./canonical');
		const { post_password_required } = await import('./post-template');
		// Terminate the shortcode execution if the user cannot read the post or it is password-protected.
		if (!post_parent) return ''; // ($post_parent->ID of null)
		if (!(await is_post_publicly_viewable(wp, post_parent))) {
			// (a visitor cannot read it; a logged-in user's read_post is not ported)
			if (!wp.user) return '';
			throw new Error("BINA's [gallery] of a post that is not public, for a logged-in user (current_user_can( 'read_post' )), is not ported yet.");
		}
		if (post_password_required(wp, post_parent)) return '';
	}
	if (!attachments.length) return '';
	const itemtag_ = tag_escape(atts.itemtag), captiontag_ = tag_escape(atts.captiontag), icontag_ = tag_escape(atts.icontag);
	const valid_tags = wp_kses_allowed_post_tags();
	const itemtag = valid_tags.has(itemtag_) ? itemtag_ : 'dl';
	const captiontag = valid_tags.has(captiontag_) ? captiontag_ : 'dd';
	const icontag = valid_tags.has(icontag_) ? icontag_ : 'dt';
	const columns = Math.trunc(parseFloat(atts.columns)) || 0;
	const itemwidth = columns > 0 ? Math.floor(100 / columns) : 100;
	const float = 'left'; // is_rtl() ? 'right' : 'left'
	const selector = `gallery-${instance}`;
	let gallery_style = '';
	// Filters whether to print default gallery styles.
	if (await apply_filters(wp, 'use_default_gallery_style', !html5)) {
		gallery_style = `
		<style>
			#${selector} {
				margin: auto;
			}
			#${selector} .gallery-item {
				float: ${float};
				margin-top: 10px;
				text-align: center;
				width: ${itemwidth}%;
			}
			#${selector} img {
				border: 2px solid #cfcfcf;
			}
			#${selector} .gallery-caption {
				margin-left: 0;
			}
			/* see gallery_shortcode() in wp-includes/media.php */
		</style>\n\t\t`;
	}
	const size_class = sanitize_html_class(atts.size);
	const gallery_div = `<div id='${selector}' class='gallery galleryid-${id} gallery-columns-${columns} gallery-size-${size_class}'>`;
	// Filters the gallery shortcode's default CSS styles and opening HTML div container.
	output = await apply_filters(wp, 'gallery_style', gallery_style + gallery_div);
	const { wp_get_attachment_link } = await import('./post-template');
	let i = 0;
	for (const attachment of attachments) {
		const att_id = attachment.ID;
		const excerpt = attachment.post_excerpt.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, ''); // trim()
		const image_attr: Record<string, string> = excerpt ? { 'aria-describedby': `${selector}-${att_id}` } : {};
		let image_output: string;
		if (!empty(atts.link) && atts.link === 'file') image_output = await wp_get_attachment_link(wp, att_id, atts.size, false, false, false, image_attr);
		else if (!empty(atts.link) && atts.link === 'none') image_output = await wp_get_attachment_image(wp, attachment, atts.size, false, image_attr);
		else image_output = await wp_get_attachment_link(wp, att_id, atts.size, true, false, false, image_attr);
		const image_meta = await wp_get_attachment_metadata(wp, att_id);
		let orientation = '';
		if (image_meta && image_meta.height !== undefined && image_meta.width !== undefined) orientation = image_meta.height > image_meta.width ? 'portrait' : 'landscape';
		output += `<${itemtag} class='gallery-item'>`;
		output += `
			<${icontag} class='gallery-icon ${orientation}'>
				${image_output}
			</${icontag}>`;
		if (captiontag && excerpt) {
			output += `
				<${captiontag} class='wp-caption-text gallery-caption' id='${selector}-${att_id}'>
				${wptexturize(attachment.post_excerpt, shortcode_tag_names(wp))}
				</${captiontag}>`;
		}
		output += `</${itemtag}>`;
		if (!html5 && columns > 0 && ++i % columns === 0) output += '<br style="clear: both" />';
	}
	if (!html5 && columns > 0 && i % columns !== 0) {
		output += `
			<br style='clear: both' />`;
	}
	output += `
		</div>\n`;
	return output;
}
add_shortcode('gallery', (wp, atts) => gallery_shortcode(wp, atts));

// What get_post_galleries() gives for a gallery with $html false: its shortcode's attributes, its image sources (`src`), and
// a block gallery's image IDs (`ids`).
export type PostGallery = Record<string, string | string[]>;

// @ports wp-includes/media.php get_post_galleries 7.2
// Retrieves galleries from the passed post's content: each one's HTML, or its attributes and image sources.
export async function get_post_galleries(wp: WP, post: Post | null, html: true): Promise<string[]>;
export async function get_post_galleries(wp: WP, post: Post | null, html: false): Promise<PostGallery[]>;
export async function get_post_galleries(wp: WP, post: Post | null, html: boolean): Promise<(string | PostGallery)[]> {
	if (!post) return [];
	const { has_block } = await import('./post-template');
	const { parse_blocks } = await import('./class-wp-block-parser');
	if (!has_shortcode(wp, post.post_content, 'gallery') && !has_block('gallery', post.post_content)) return [];
	const galleries: (string | PostGallery)[] = [];
	for (const m of post.post_content.matchAll(new RegExp(get_shortcode_regex(wp), 'gs'))) {
		const shortcode = [...m].map(v => v ?? '');
		if (shortcode[2] !== 'gallery') continue;
		const srcs: string[] = [];
		const shortcode_attrs = shortcode_parse_atts(shortcode[3]);
		// Specify the post ID of the gallery we're viewing if the shortcode doesn't reference another post already.
		if (!shortcode_attrs.has('id')) shortcode[3] += ` id="${Math.trunc(post.ID)}"`;
		const gallery = await do_shortcode_tag(wp, shortcode);
		if (html) galleries.push(gallery);
		else {
			for (const s of gallery.matchAll(/src=(['"])(.+?)\1/gis)) srcs.push(s[2]);
			galleries.push({ ...Object.fromEntries(shortcode_attrs), src: [...new Set(srcs)] }); // array_values( array_unique( $srcs ) )
		}
	}
	if (has_block('gallery', post.post_content)) {
		const post_blocks = parse_blocks(post.post_content);
		let block;
		while ((block = post_blocks.shift())) {
			const has_inner_blocks = block.innerBlocks.length > 0;
			// Skip blocks with no blockName and no innerHTML.
			if (!block.blockName) continue;
			// Skip non-Gallery blocks.
			if (block.blockName !== 'core/gallery') {
				// Move inner blocks into the root array before skipping.
				if (has_inner_blocks) post_blocks.push(...block.innerBlocks);
				continue;
			}
			// New Gallery block format as HTML.
			if (has_inner_blocks && html) {
				galleries.push(`<figure>${block.innerBlocks.map(b => b.innerHTML).join(' ')}</figure>`);
				continue;
			}
			const srcs: string[] = [];
			const add_src = async (id: unknown) => {
				const p = await get_post(wp, Number(id) || 0);
				const url = p ? await wp_get_attachment_url(wp, p) : false;
				if (typeof url === 'string' && !srcs.includes(url)) srcs.push(url);
			};
			// New Gallery block format as an array.
			if (has_inner_blocks) {
				const ids = block.innerBlocks.map(b => (b.attrs as Record<string, unknown> | null)?.id);
				for (const id of ids) await add_src(id);
				galleries.push({ ids: ids.map(v => (v === undefined || v === null ? '' : String(v))).join(','), src: srcs });
				continue;
			}
			// Old Gallery block format as HTML.
			if (html) {
				galleries.push(block.innerHTML);
				continue;
			}
			// Old Gallery block format as an array.
			const ids = ((block.attrs as Record<string, unknown> | null)?.ids ?? []) as unknown[];
			// If present, use the image IDs from the JSON blob as canonical.
			if (ids.length) {
				for (const id of ids) await add_src(id);
				galleries.push({ ids: ids.join(','), src: srcs });
				continue;
			}
			// Otherwise, extract srcs from the innerHTML.
			for (const src of block.innerHTML.matchAll(/src=(['"])(.+?)\1/gis)) if (!srcs.includes(src[2])) srcs.push(src[2]);
			galleries.push({ src: srcs });
		}
	}
	// Filters the list of all found galleries in the given post.
	return apply_filters(wp, 'get_post_galleries', galleries, post);
}

// @ports wp-includes/media.php get_post_gallery 7.2
// Checks a specified post's content for gallery and, if present, return the first (false: none).
export async function get_post_gallery(wp: WP, post: Post | null, html = true): Promise<string | PostGallery | false> {
	const galleries = html ? await get_post_galleries(wp, post, true) : await get_post_galleries(wp, post, false);
	const gallery = galleries.length ? galleries[0] : false; // reset( $galleries )
	// Filters the first-found post gallery.
	return apply_filters(wp, 'get_post_gallery', gallery, post, galleries);
}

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
