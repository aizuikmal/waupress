// ← wp-includes/class-wp-image-editor.php (and the GD/Imagick editors under it): resize, crop, rotate, flip and
// save an image in the uploads. The pixel work is Cloudflare Images (env.IMAGES); the size maths is WordPress's,
// so file names and metadata come out the same.
// Note: wrangler's local Images emulator only resizes and rotates; crop (trim) and flip need the real service.
import type { ImageOutputOptions, ImageTransform } from '../drivers/types';
import type { WP } from '../wp-settings';
import { wp_constrain_dimensions } from './media';

export type SavedImage = { path: string; file: string; width: number; height: number; 'mime-type': string; filesize: number };
export type SizeData = { width: number; height: number; crop: boolean | [string, string] };

const fuzzy = (a: number, b: number) => Math.abs(a - b) <= 1;

// @ports wp-includes/media.php image_resize_dimensions 7.2
// [dst_x, dst_y, src_x, src_y, dst_w, dst_h, src_w, src_h], or false when the image is not made bigger or stays the same.
export function image_resize_dimensions(orig_w: number, orig_h: number, dest_w: number, dest_h: number, crop: boolean | [string, string] = false): number[] | false {
	if (orig_w <= 0 || orig_h <= 0 || (dest_w <= 0 && dest_h <= 0)) return false;
	if (!dest_h) { if (orig_w < dest_w) return false; }
	else if (!dest_w) { if (orig_h < dest_h) return false; }
	else if (orig_w < dest_w && orig_h < dest_h) return false;
	let new_w: number, new_h: number, crop_w: number, crop_h: number, s_x: number, s_y: number;
	if (crop) {
		const aspect_ratio = orig_w / orig_h;
		new_w = Math.min(dest_w, orig_w);
		new_h = Math.min(dest_h, orig_h);
		if (!new_w) new_w = Math.round(new_h * aspect_ratio);
		if (!new_h) new_h = Math.round(new_w / aspect_ratio);
		const size_ratio = Math.max(new_w / orig_w, new_h / orig_h);
		crop_w = Math.round(new_w / size_ratio);
		crop_h = Math.round(new_h / size_ratio);
		const [x, y] = Array.isArray(crop) ? crop : ['center', 'center'];
		s_x = x === 'left' ? 0 : x === 'right' ? orig_w - crop_w : Math.floor((orig_w - crop_w) / 2);
		s_y = y === 'top' ? 0 : y === 'bottom' ? orig_h - crop_h : Math.floor((orig_h - crop_h) / 2);
	} else {
		crop_w = orig_w; crop_h = orig_h; s_x = 0; s_y = 0;
		[new_w, new_h] = wp_constrain_dimensions(orig_w, orig_h, dest_w, dest_h);
	}
	if (fuzzy(new_w, orig_w) && fuzzy(new_h, orig_h)) return false;
	return [0, 0, Math.trunc(s_x), Math.trunc(s_y), Math.trunc(new_w), Math.trunc(new_h), Math.trunc(crop_w), Math.trunc(crop_h)];
}

type Op = { trim?: { left: number; top: number; width: number; height: number }; width?: number; height?: number; fit?: ImageTransform['fit']; gravity?: ImageTransform['gravity']; rotate?: 0 | 90 | 180 | 270; flip?: 'h' | 'v' | 'hv' };

// @ports wp-includes/class-wp-image-editor.php WP_Image_Editor 7.2
export class WP_Image_Editor {
	size: { width: number; height: number };
	private ops: Op[] = [];
	quality = 82;

	private constructor(private wp: WP, private bytes: Uint8Array, public mime_type: string, public file: string, width: number, height: number) {
		this.size = { width, height };
	}

	// @ports wp-includes/media.php wp_get_image_editor 7.2 (an image in R2, by key)
	static async load(wp: WP, key: string, bytes?: Uint8Array): Promise<WP_Image_Editor | null> {
		if (!bytes) {
			const obj = await wp.env.UPLOADS.get(key);
			if (!obj) return null;
			bytes = new Uint8Array(await obj.arrayBuffer());
		}
		const info = await wp_getimagesize(wp, bytes);
		if (!info || !info.width) return null;
		const editor = new WP_Image_Editor(wp, bytes, info.mime, key, info.width, info.height);
		editor.set_quality();
		return editor;
	}

	// @ports wp-includes/class-wp-image-editor.php WP_Image_Editor::set_quality 7.2 (82; WebP and AVIF 86)
	set_quality() { this.quality = ['image/webp', 'image/avif'].includes(this.mime_type) ? 86 : 82; }

	// @ports wp-includes/class-wp-image-editor-imagick.php WP_Image_Editor_Imagick::resize 7.2
	resize(max_w: number, max_h: number, crop: boolean | [string, string] = false): boolean {
		if (this.size.width === max_w && this.size.height === max_h) return true;
		const dims = image_resize_dimensions(this.size.width, this.size.height, max_w, max_h, crop);
		if (!dims) return false;
		const [, , src_x, src_y, dst_w, dst_h, src_w, src_h] = dims;
		if (crop) return this.crop(src_x, src_y, src_w, src_h, dst_w, dst_h);
		this.ops.push({ width: dst_w, height: dst_h, fit: 'squeeze' });
		this.size = { width: dst_w, height: dst_h };
		return true;
	}

	// @ports wp-includes/class-wp-image-editor-imagick.php WP_Image_Editor_Imagick::crop 7.2
	crop(src_x: number, src_y: number, src_w: number, src_h: number, dst_w?: number, dst_h?: number): boolean {
		const { width, height } = this.size;
		// A centred crop to a new size is a cover fit (works in local dev too); any other is a trim, then a resize.
		const centred = src_x === Math.floor((width - src_w) / 2) && src_y === Math.floor((height - src_h) / 2) && dst_w && dst_h;
		if (centred) this.ops.push({ width: dst_w, height: dst_h, fit: 'cover', gravity: 'center' });
		else {
			this.ops.push({ trim: { left: src_x, top: src_y, width: src_w, height: src_h } });
			if (dst_w && dst_h) this.ops.push({ width: dst_w, height: dst_h, fit: 'squeeze' });
		}
		this.size = { width: dst_w || src_w, height: dst_h || src_h };
		return true;
	}

	// @ports wp-includes/class-wp-image-editor-imagick.php WP_Image_Editor_Imagick::rotate 7.2 (WordPress turns counter-clockwise; the service clockwise)
	rotate(angle: number): boolean {
		const cw = (((360 - angle) % 360) + 360) % 360 as 0 | 90 | 180 | 270;
		if (![0, 90, 180, 270].includes(cw)) return false;
		if (cw) this.ops.push({ rotate: cw });
		if (cw === 90 || cw === 270) this.size = { width: this.size.height, height: this.size.width };
		return true;
	}

	// @ports wp-includes/class-wp-image-editor-imagick.php WP_Image_Editor_Imagick::flip 7.2
	// WordPress's $horz flips across the horizontal axis (top to bottom, Imagick's flipImage), $vert across the vertical one.
	flip(horz: boolean, vert: boolean): boolean {
		if (horz || vert) this.ops.push({ flip: horz && vert ? 'hv' : horz ? 'v' : 'h' });
		return true;
	}

	// @ports wp-includes/class-wp-image-editor.php WP_Image_Editor::get_suffix 7.2
	get_suffix() { return `${this.size.width}x${this.size.height}`; }

	// @ports wp-includes/class-wp-image-editor.php WP_Image_Editor::generate_filename 7.2 (same folder; "{name}-{suffix}.{ext}")
	generate_filename(suffix: string | null = null, extension = ''): string {
		suffix ??= this.get_suffix();
		const dir = this.file.slice(0, this.file.lastIndexOf('/') + 1);
		const base = this.file.slice(this.file.lastIndexOf('/') + 1);
		const dot = base.lastIndexOf('.');
		const name = dot > 0 ? base.slice(0, dot) : base, ext = extension || (dot > 0 ? base.slice(dot + 1) : '');
		return `${dir}${name}${suffix ? `-${suffix}` : ''}.${ext}`;
	}

	// The image as it stands, encoded.
	async stream_bytes(mime = this.mime_type): Promise<Uint8Array> {
		const format = (['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif'].includes(mime) ? mime : 'image/jpeg') as ImageOutputOptions['format'];
		const images = this.wp.env.IMAGES;
		const run = async (bytes: Uint8Array, ops: Op[], out: ImageOutputOptions) => {
			let t = images.input(new Blob([bytes]).stream());
			for (const op of ops) t = t.transform(op);
			return new Uint8Array(await (await t.output(out)).response().arrayBuffer());
		};
		// wrangler's local Images emulator cannot trim or flip: in local dev (LOCAL_IMAGE_OPS) those steps run here,
		// on lossless PNG in between, and the service does the rest.
		if (this.wp.env.LOCAL_IMAGE_OPS && this.ops.some(op => op.trim || op.flip)) {
			const { decode, encode } = await import('fast-png');
			let png = await run(this.bytes, [], { format: 'image/png' });
			for (const op of this.ops) {
				if (op.trim || op.flip) {
					const img = decode(png);
					const ch = img.channels, src = img.data as Uint8Array;
					const { left = 0, top = 0, width = img.width, height = img.height } = op.trim ?? {};
					const out = new Uint8Array(width * height * ch);
					for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
						const sx = left + (op.flip?.includes('h') ? width - 1 - x : x), sy = top + (op.flip?.includes('v') ? height - 1 - y : y);
						out.set(src.subarray((sy * img.width + sx) * ch, (sy * img.width + sx) * ch + ch), (y * width + x) * ch);
					}
					png = new Uint8Array(encode({ width, height, data: out, channels: ch, depth: 8 }));
				} else png = await run(png, [op], { format: 'image/png' });
			}
			return run(png, [], { format, quality: this.quality });
		}
		return run(this.bytes, this.ops, { format, quality: this.quality });
	}

	private async _save(path: string, mime: string): Promise<SavedImage> {
		const bytes = await this.stream_bytes(mime);
		await this.wp.env.UPLOADS.put(path, bytes, { httpMetadata: { contentType: mime } });
		return { path, file: path.slice(path.lastIndexOf('/') + 1), width: this.size.width, height: this.size.height, 'mime-type': mime, filesize: bytes.length };
	}

	// @ports wp-includes/class-wp-image-editor-imagick.php WP_Image_Editor_Imagick::save 7.2 (into R2; later sizes are named after it)
	async save(destfilename: string | null = null, mime = this.mime_type): Promise<SavedImage> {
		const saved = await this._save(destfilename ?? this.generate_filename(), mime);
		this.file = saved.path;
		this.mime_type = mime;
		return saved;
	}

	// @ports wp-includes/class-wp-image-editor-imagick.php WP_Image_Editor_Imagick::make_subsize 7.2
	// The image as it stands (with any edits), resized; then back to how it was.
	async make_subsize(size: SizeData): Promise<Omit<SavedImage, 'path'> | null> {
		const saved = { ops: [...this.ops], size: this.size };
		try {
			if (this.size.width === size.width && this.size.height === size.height) return null;
			if (!this.resize(size.width, size.height, size.crop)) return null;
			const { path: _path, ...meta } = await this._save(this.generate_filename(), this.mime_type);
			return meta;
		} catch {
			return null; // the service cannot write this format (GIF in local dev): no such size, as a failed resize in WordPress
		} finally {
			this.ops = saved.ops;
			this.size = saved.size;
		}
	}
}

// @ports wp-includes/media.php wp_getimagesize 7.2 (width, height and the real type, from the bytes)
export async function wp_getimagesize(wp: WP, bytes: Uint8Array): Promise<{ width: number; height: number; mime: string } | null> {
	const mime = wp_get_image_mime(bytes);
	if (!mime) return null;
	try {
		const info = await wp.env.IMAGES.info(new Blob([bytes]).stream());
		return 'width' in info ? { width: info.width, height: info.height, mime } : null;
	} catch {
		return null;
	}
}

// @ports wp-includes/functions.php wp_get_image_mime 7.2 (by the file's first bytes)
export function wp_get_image_mime(b: Uint8Array): string | false {
	const hex = (n: number) => [...b.slice(0, n)].map(x => x.toString(16).padStart(2, '0')).join('');
	const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
	if (hex(3) === 'ffd8ff') return 'image/jpeg';
	if (hex(8) === '89504e470d0a1a0a') return 'image/png';
	if (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a') return 'image/gif';
	if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
	if (ascii(4, 8) === 'ftyp') {
		const brand = ascii(8, 12);
		if (brand === 'avif' || brand === 'avis') return 'image/avif';
		if (['heic', 'heix', 'hevc', 'heim', 'heis', 'hevm', 'hevs', 'mif1'].includes(brand)) return 'image/heic';
	}
	if (hex(2) === '424d') return 'image/bmp';
	if (hex(4) === '00000100') return 'image/x-icon';
	return false;
}
