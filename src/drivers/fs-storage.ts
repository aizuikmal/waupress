// Storage driver: a folder on disk. Keys are paths (wp-content/uploads/2026/12/a.jpg) under the folder; each file's
// content type, custom metadata, upload time and etag sit in a JSON file under <folder>/.meta/, so a listing of the
// folder shows only the files. Answers in R2's shape (src/drivers/types.ts), including conditional and range reads.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import type { GetOptions, Listed, ListOptions, PutOptions, Storage, StorageObject, StorageObjectBody } from './types';

type Meta = { contentType?: string; customMetadata?: Record<string, string>; uploaded: string; etag: string; size: number };

async function bytes_of(body: string | ArrayBuffer | ArrayBufferView | ReadableStream | Blob): Promise<Buffer> {
	if (typeof body === 'string') return Buffer.from(body);
	if (body instanceof ArrayBuffer) return Buffer.from(body);
	if (ArrayBuffer.isView(body)) return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
	if (body instanceof Blob) return Buffer.from(await body.arrayBuffer());
	return Buffer.from(await new Response(body).arrayBuffer());
}

// "bytes=0-99", "bytes=100-", "bytes=-100" against a size; null when absent or not satisfiable.
function parse_range(header: string | null, size: number): { offset: number; length: number } | null {
	const m = header?.match(/^bytes=(\d*)-(\d*)$/);
	if (!m || (m[1] === '' && m[2] === '')) return null;
	let start: number, end: number;
	if (m[1] === '') { start = Math.max(0, size - Number(m[2])); end = size - 1; }
	else { start = Number(m[1]); end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
	return start <= end && start < size ? { offset: start, length: end - start + 1 } : null;
}

export class FsStorage implements Storage {
	constructor(private root: string) {}

	private file(key: string): string {
		const path = join(this.root, key);
		if (relative(this.root, path).startsWith('..') || key.startsWith('.meta/')) throw new Error(`Bad storage key: ${key}`);
		return path;
	}
	private meta_file(key: string): string {
		return join(this.root, '.meta', `${key}.json`);
	}

	private async meta(key: string): Promise<Meta | null> {
		try {
			return JSON.parse(await readFile(this.meta_file(key), 'utf8')) as Meta;
		} catch {
			try { // a file put in the folder by hand: no metadata yet
				const st = await stat(this.file(key));
				if (!st.isFile()) return null;
				const data = await readFile(this.file(key));
				return { uploaded: st.mtime.toISOString(), etag: createHash('md5').update(data).digest('hex'), size: st.size };
			} catch {
				return null;
			}
		}
	}

	private object(key: string, m: Meta): StorageObject {
		return {
			key, size: m.size, uploaded: new Date(m.uploaded), httpEtag: `"${m.etag}"`,
			httpMetadata: m.contentType ? { contentType: m.contentType } : {}, customMetadata: m.customMetadata ?? {},
			writeHttpMetadata(headers: Headers) { if (m.contentType) headers.set('content-type', m.contentType); },
		};
	}

	async put(key: string, body: string | ArrayBuffer | ArrayBufferView | ReadableStream | Blob, options?: PutOptions): Promise<StorageObject> {
		const data = await bytes_of(body);
		const m: Meta = {
			contentType: options?.httpMetadata?.contentType, customMetadata: options?.customMetadata,
			uploaded: new Date().toISOString(), etag: createHash('md5').update(data).digest('hex'), size: data.length,
		};
		await mkdir(dirname(this.file(key)), { recursive: true });
		await writeFile(this.file(key), data);
		await mkdir(dirname(this.meta_file(key)), { recursive: true });
		await writeFile(this.meta_file(key), JSON.stringify(m));
		return this.object(key, m);
	}

	async head(key: string): Promise<StorageObject | null> {
		const m = await this.meta(key);
		return m ? this.object(key, m) : null;
	}

	get(key: string): Promise<StorageObjectBody | null>;
	get(key: string, options: GetOptions): Promise<StorageObjectBody | StorageObject | null>;
	async get(key: string, options?: GetOptions): Promise<StorageObjectBody | StorageObject | null> {
		const m = await this.meta(key);
		if (!m) return null;
		const obj = this.object(key, m);
		const inm = options?.onlyIf?.get('if-none-match');
		const ims = options?.onlyIf?.get('if-modified-since');
		if ((inm && inm.split(/\s*,\s*/).some(t => t === obj.httpEtag || t === `W/${obj.httpEtag}` || t === '*'))
			|| (!inm && ims && new Date(ims).getTime() >= Math.floor(obj.uploaded.getTime() / 1000) * 1000)) return obj;
		let data: Buffer;
		try { data = await readFile(this.file(key)); } catch { return null; }
		const range = parse_range(options?.range?.get('range') ?? null, data.length);
		const part = range ? data.subarray(range.offset, range.offset + range.length) : data;
		const ab = () => part.buffer.slice(part.byteOffset, part.byteOffset + part.byteLength) as ArrayBuffer;
		return {
			...obj, range: range ?? undefined,
			get body() { return new Blob([ab()]).stream(); },
			text: async () => part.toString('utf8'),
			json: async <T>() => JSON.parse(part.toString('utf8')) as T,
			arrayBuffer: async () => ab(),
		};
	}

	async delete(keys: string | string[]): Promise<void> {
		for (const key of Array.isArray(keys) ? keys : [keys]) {
			await rm(this.file(key), { force: true });
			await rm(this.meta_file(key), { force: true });
		}
	}

	private async keys(dir = this.root): Promise<string[]> {
		let entries;
		try { entries = await readdir(dir, { withFileTypes: true }); } catch { return []; }
		const out: string[] = [];
		for (const e of entries) {
			const path = join(dir, e.name);
			if (e.isDirectory()) { if (!(dir === this.root && e.name === '.meta')) out.push(...await this.keys(path)); }
			else if (e.isFile()) out.push(relative(this.root, path).split(sep).join('/'));
		}
		return out;
	}

	// R2's listing: keys in order, after the cursor; with a delimiter, keys below the next delimiter fold into one prefix.
	async list(options: ListOptions = {}): Promise<Listed> {
		const { prefix = '', delimiter, cursor, limit = 1000 } = options;
		const all = (await this.keys()).filter(k => k.startsWith(prefix)).sort();
		const objects: StorageObject[] = [];
		const prefixes = new Set<string>();
		let last: string | undefined, count = 0, truncated = false;
		for (const key of all) {
			if (cursor !== undefined && key <= cursor) continue;
			const rest = key.slice(prefix.length);
			const cut = delimiter ? rest.indexOf(delimiter) : -1;
			if (cut >= 0) {
				const p = prefix + rest.slice(0, cut + delimiter!.length);
				if (prefixes.has(p)) { last = key; continue; }
				if (count === limit) { truncated = true; break; }
				prefixes.add(p);
			} else {
				if (count === limit) { truncated = true; break; }
				const m = await this.meta(key);
				if (m) objects.push(this.object(key, m));
			}
			count++;
			last = key;
		}
		return { objects, delimitedPrefixes: [...prefixes], truncated, cursor: truncated ? last : undefined };
	}
}
