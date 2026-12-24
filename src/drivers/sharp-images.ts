// Image driver: sharp (libvips) on Node, in Cloudflare Images' shape. Each transform() is its own pass, applied in the
// order given, as Cloudflare applies them (sharp alone reorders operations inside one pipeline).
import type { ImageFormat, ImageInfo, ImageOutputOptions, Images, ImageTransform, ImageTransformer } from './types';

type Sharp = typeof import('sharp').default;
let sharp_module: Promise<Sharp> | null = null;
const load = () => (sharp_module ??= import('sharp').then(m => (m as unknown as { default: Sharp }).default ?? m));

const bytes = async (stream: ReadableStream<Uint8Array>) => Buffer.from(await new Response(stream).arrayBuffer());

const FORMATS: Record<string, ImageFormat> = { jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', heif: 'image/avif' };

async function apply(input: Buffer, op: ImageTransform): Promise<Buffer> {
	const sharp = await load();
	if (op.trim) return sharp(input).extract(op.trim).toBuffer();
	if (op.rotate) return sharp(input).rotate(op.rotate).toBuffer();
	if (op.flip) {
		let img = sharp(input);
		if (op.flip.includes('h')) img = img.flop(); // mirror left to right
		if (op.flip.includes('v')) img = img.flip(); // upside down
		return img.toBuffer();
	}
	if (op.width || op.height) {
		const fit = op.fit ?? 'scale-down';
		const options: import('sharp').ResizeOptions = {
			width: op.width, height: op.height,
			fit: fit === 'squeeze' ? 'fill' : fit === 'cover' || fit === 'crop' ? 'cover' : fit === 'pad' ? 'contain' : 'inside',
			withoutEnlargement: fit === 'scale-down' || fit === 'crop',
			position: op.gravity && op.gravity !== 'auto' ? op.gravity : 'centre',
		};
		return sharp(input).resize(options).toBuffer();
	}
	return input;
}

class SharpTransformer implements ImageTransformer {
	constructor(private input: Promise<Buffer>, private ops: ImageTransform[] = []) {}

	transform(op: ImageTransform): ImageTransformer {
		return new SharpTransformer(this.input, [...this.ops, op]);
	}

	async output({ format, quality }: ImageOutputOptions): Promise<{ response(): Response }> {
		const sharp = await load();
		let buf = await this.input;
		for (const op of this.ops) buf = await apply(buf, op);
		const kind = format.slice('image/'.length) as 'jpeg' | 'png' | 'gif' | 'webp' | 'avif';
		const out = await sharp(buf).toFormat(kind, quality ? { quality } : {}).toBuffer();
		return { response: () => new Response(new Uint8Array(out), { headers: { 'content-type': format } }) };
	}
}

export class SharpImages implements Images {
	async info(stream: ReadableStream<Uint8Array>): Promise<ImageInfo> {
		const sharp = await load();
		const data = await bytes(stream);
		const m = await sharp(data).metadata();
		if (m.format === 'svg') return { format: 'image/svg+xml' };
		return { width: m.width ?? 0, height: m.height ?? 0, format: FORMATS[m.format ?? ''] ?? `image/${m.format}`, fileSize: data.length };
	}

	input(stream: ReadableStream<Uint8Array>): ImageTransformer {
		return new SharpTransformer(bytes(stream));
	}
}
