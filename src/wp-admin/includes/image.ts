// ← wp-admin/includes/image.php: metadata and sub-sizes for an uploaded file (when the browser did not make them).
import type { PhpValue } from '../../php';
import type { WP } from '../../wp-settings';
import { WP_Image_Editor, wp_getimagesize } from '../../wp-includes/class-wp-image-editor';
import { wp_get_registered_image_subsizes } from '../../wp-includes/media';
import { get_post, update_attached_file, wp_update_attachment_metadata, type AttachmentMetadata } from '../../wp-includes/post';
import media_data from '../../wp-includes/media.json' with { type: 'json' };

// @ports wp-admin/includes/image.php wp_read_image_metadata 7.2 (no EXIF/IPTC reader yet: the empty set WordPress stores)
export const wp_read_image_metadata = (): Record<string, PhpValue> => ({
	aperture: '0', credit: '', camera: '', caption: '', created_timestamp: '0', copyright: '', focal_length: '0', iso: '0',
	shutter_speed: '0', title: '', orientation: '0', keywords: [], alt: '',
});

const relative = (key: string) => key.replace(/^wp-content\/uploads\//, '');

// @ports wp-admin/includes/image.php _wp_image_meta_replace_original 7.2
async function _wp_image_meta_replace_original(wp: WP, saved: { path: string; width: number; height: number; filesize: number }, original_file: string, image_meta: AttachmentMetadata, id: number) {
	await update_attached_file(wp, id, saved.path);
	image_meta.width = saved.width;
	image_meta.height = saved.height;
	image_meta.file = relative(saved.path);
	image_meta.filesize = saved.filesize;
	image_meta.original_image = original_file.slice(original_file.lastIndexOf('/') + 1);
	return image_meta;
}

// @ports wp-admin/includes/image.php wp_create_image_subsizes 7.2
// `generate` false: what REST does when the browser makes the sizes (generate_sub_sizes=false): no scaling, no sizes.
export async function wp_create_image_subsizes(wp: WP, file: string, id: number, bytes: Uint8Array, generate = true, sizes = wp_get_registered_image_subsizes(wp)): Promise<AttachmentMetadata> {
	const imagesize = await wp_getimagesize(wp, bytes);
	if (!imagesize) return {};
	let image_meta: AttachmentMetadata = { width: imagesize.width, height: imagesize.height, file: relative(file), filesize: bytes.length, sizes: {} };
	image_meta.image_meta = wp_read_image_metadata();
	if (!generate) { await wp_update_attachment_metadata(wp, id, image_meta); return image_meta; }
	const threshold = Number(media_data.big_image_size_threshold) || 0;
	if (threshold && (imagesize.width > threshold || imagesize.height > threshold)) {
		const editor = await WP_Image_Editor.load(wp, file, bytes);
		if (editor && editor.resize(threshold, threshold)) {
			try {
				const saved = await editor.save(editor.generate_filename('scaled'));
				image_meta = await _wp_image_meta_replace_original(wp, saved, file, image_meta, id);
			} catch { /* TODO: log, as WordPress does */ }
		}
	}
	await wp_update_attachment_metadata(wp, id, image_meta);
	return _wp_make_subsizes(wp, sizes, file, image_meta, id, bytes);
}

// @ports wp-admin/includes/image.php _wp_make_subsizes 7.2
export async function _wp_make_subsizes(wp: WP, new_sizes: Record<string, { width: number; height: number; crop: boolean | [string, string] }>, file: string, image_meta: AttachmentMetadata, id: number, bytes?: Uint8Array): Promise<AttachmentMetadata> {
	image_meta.sizes ??= {};
	const todo: Record<string, { width: number; height: number; crop: boolean | [string, string] }> = {};
	for (const name of ['medium', 'large', 'thumbnail', 'medium_large', ...Object.keys(new_sizes)]) {
		if (new_sizes[name] && !(name in image_meta.sizes) && !(name in todo)) todo[name] = new_sizes[name];
	}
	if (!Object.keys(todo).length) return image_meta;
	const editor = await WP_Image_Editor.load(wp, file, bytes);
	if (!editor) return image_meta;
	for (const [name, size] of Object.entries(todo)) {
		const meta = await editor.make_subsize(size);
		if (!meta) continue;
		image_meta.sizes[name] = { file: meta.file, width: meta.width, height: meta.height, 'mime-type': meta['mime-type'], filesize: meta.filesize };
	}
	await wp_update_attachment_metadata(wp, id, image_meta);
	return image_meta;
}

// @ports wp-admin/includes/image.php wp_generate_attachment_metadata 7.2 (images; other files get their size; PDFs no preview)
// `sizes`: the intermediate_image_sizes_advanced filter (the Site Icon's own sizes).
export async function wp_generate_attachment_metadata(wp: WP, id: number, file: string, bytes: Uint8Array, generate_sub_sizes = true, sizes?: Parameters<typeof _wp_make_subsizes>[1]): Promise<AttachmentMetadata> {
	const attachment = await get_post(wp, id);
	let metadata: AttachmentMetadata = {};
	if (attachment && /^image\//.test(attachment.post_mime_type) && attachment.post_mime_type !== 'image/svg+xml') {
		metadata = await wp_create_image_subsizes(wp, file, id, bytes, generate_sub_sizes, sizes);
	}
	if (metadata.filesize === undefined) metadata.filesize = bytes.length;
	return metadata;
}

// @ports wp-admin/includes/image.php wp_get_missing_image_subsizes 7.2
export async function wp_get_missing_image_subsizes(wp: WP, id: number): Promise<string[]> {
	const { wp_get_attachment_metadata } = await import('../../wp-includes/post');
	const attachment = await get_post(wp, id);
	if (!attachment || !attachment.post_mime_type.startsWith('image/')) return [];
	const meta = await wp_get_attachment_metadata(wp, id);
	if (!meta || !meta.width || !meta.height) return [];
	// The sizes come from the original when the image was scaled down.
	let [w, h] = [meta.width, meta.height];
	if (meta.original_image) {
		const original = await wp.env.UPLOADS.get(`wp-content/uploads/${String(meta.file).replace(/[^/]*$/, '')}${meta.original_image}`);
		const size = original ? await wp_getimagesize(wp, new Uint8Array(await original.arrayBuffer())) : null;
		if (size) [w, h] = [size.width, size.height];
	}
	const { image_resize_dimensions } = await import('../../wp-includes/class-wp-image-editor');
	return Object.entries(wp_get_registered_image_subsizes(wp))
		.filter(([name, s]) => !meta.sizes?.[name] && image_resize_dimensions(w, h, s.width, s.height, s.crop))
		.map(([name]) => name);
}

// @ports wp-admin/includes/image.php wp_crop_image 7.2 (an attachment: the crop is saved next to it as cropped-<name>)
export async function wp_crop_image(wp: WP, id: number, src_x: number, src_y: number, src_w: number, src_h: number, dst_w: number, dst_h: number): Promise<string | null> {
	const { get_attached_file } = await import('../../wp-includes/post');
	const { wp_unique_filename } = await import('../../wp-includes/functions');
	const file = await get_attached_file(wp, id);
	if (!file) return null;
	const editor = await WP_Image_Editor.load(wp, file);
	if (!editor || !editor.crop(src_x, src_y, src_w, src_h, dst_w, dst_h)) return null;
	const dir = file.slice(0, file.lastIndexOf('/'));
	const name = await wp_unique_filename(wp, dir, `cropped-${file.slice(file.lastIndexOf('/') + 1)}`);
	return (await editor.save(`${dir}/${name}`)).path;
}

// @ports wp-admin/includes/image.php wp_copy_parent_attachment_properties 7.2
export async function wp_copy_parent_attachment_properties(wp: WP, cropped: string, parent_id: number, context = '') {
	const { get_post_meta, wp_get_attachment_url } = await import('../../wp-includes/post');
	const { sanitize_file_name } = await import('../../wp-includes/formatting');
	const parent = (await get_post(wp, parent_id))!;
	const parent_url = (await wp_get_attachment_url(wp, parent)) || '';
	const parent_basename = parent_url.slice(parent_url.lastIndexOf('/') + 1);
	const cropped_basename = cropped.slice(cropped.lastIndexOf('/') + 1);
	const url = parent_url.replace(parent_basename, cropped_basename);
	const bytes = await wp.env.UPLOADS.get(cropped);
	const size = bytes ? await wp_getimagesize(wp, new Uint8Array(await bytes.arrayBuffer())) : null;
	const sanitized_title = await sanitize_file_name(parent.post_title);
	const use_original_title = parent.post_title.trim() !== '' && parent_basename !== sanitized_title && parent_basename.replace(/\.[^.]*$/, '') !== sanitized_title;
	const alt = String(await get_post_meta(wp, parent_id, '_wp_attachment_image_alt') ?? '');
	return {
		post_title: use_original_title ? parent.post_title : cropped_basename,
		post_content: parent.post_content.trim() !== '' ? parent.post_content : url,
		post_mime_type: size?.mime ?? 'image/jpeg',
		guid: url,
		context,
		...(parent.post_excerpt.trim() !== '' ? { post_excerpt: parent.post_excerpt } : {}),
		...(alt.trim() !== '' ? { alt } : {}),
		post_parent: parent_id,
	};
}
