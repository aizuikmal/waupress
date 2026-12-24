// What WauPress needs from its host: a database, file storage, image work and its static files. Each host has a driver
// for each (src/drivers/), picked by its adapter (src/adapters/). The shapes are the parts of Cloudflare's D1, R2, Images
// and assets bindings that WauPress uses, so on Cloudflare the bindings are the drivers, unchanged.

// --- Database (D1's shape; SQLite's SQL on every driver) ---

export type Meta = { last_row_id: number; changes: number };
export type Result<T = Record<string, unknown>> = { results: T[]; success: boolean; meta: Meta };

export interface Statement {
	bind(...values: unknown[]): Statement;
	first<T = Record<string, unknown>>(): Promise<T | null>;
	first<T = unknown>(column: string): Promise<T | null>;
	all<T = Record<string, unknown>>(): Promise<Result<T>>;
	run<T = Record<string, unknown>>(): Promise<Result<T>>;
}

export interface Database {
	prepare(sql: string): Statement;
	batch<T = Record<string, unknown>>(statements: Statement[]): Promise<Result<T>[]>; // all or nothing
}

// --- Storage (R2's shape; keys are paths like wp-content/uploads/2026/12/a.jpg) ---

export type HttpMetadata = { contentType?: string };
export type PutOptions = { httpMetadata?: HttpMetadata; customMetadata?: Record<string, string> };

export interface StorageObject {
	key: string;
	size: number;
	uploaded: Date;
	httpEtag: string;
	httpMetadata?: HttpMetadata;
	customMetadata?: Record<string, string>;
	range?: { offset?: number; length?: number } | { suffix: number };
	writeHttpMetadata(headers: Headers): void;
}

export interface StorageObjectBody extends StorageObject {
	body: ReadableStream;
	text(): Promise<string>;
	json<T>(): Promise<T>;
	arrayBuffer(): Promise<ArrayBuffer>;
}

export type GetOptions = { onlyIf?: Headers; range?: Headers };
export type ListOptions = { prefix?: string; delimiter?: string; cursor?: string; limit?: number; include?: ('customMetadata' | 'httpMetadata')[] };
export type Listed = { objects: StorageObject[]; delimitedPrefixes: string[]; truncated: boolean; cursor?: string };

export interface Storage {
	put(key: string, body: string | ArrayBuffer | ArrayBufferView | ReadableStream | Blob, options?: PutOptions): Promise<StorageObject | null>;
	get(key: string): Promise<StorageObjectBody | null>; // null: no such key
	// With onlyIf: an object without a body when the conditions say the client's copy is current (send 304).
	get(key: string, options: GetOptions): Promise<StorageObjectBody | StorageObject | null>;
	head(key: string): Promise<StorageObject | null>;
	delete(keys: string | string[]): Promise<void>;
	list(options?: ListOptions): Promise<Listed>;
}

// --- Images (Cloudflare Images' shape, the operations class-wp-image-editor.ts sends) ---

export type ImageFormat = 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp' | 'image/avif';
export type ImageTransform = {
	trim?: { left: number; top: number; width: number; height: number };
	width?: number; height?: number;
	fit?: 'scale-down' | 'contain' | 'cover' | 'crop' | 'pad' | 'squeeze';
	gravity?: 'left' | 'right' | 'top' | 'bottom' | 'center' | 'auto';
	rotate?: 0 | 90 | 180 | 270;
	flip?: 'h' | 'v' | 'hv';
};
export type ImageOutputOptions = { format: ImageFormat; quality?: number };
export type ImageInfo = { width: number; height: number; format: string; fileSize?: number } | { format: 'image/svg+xml' };

export interface ImageTransformer {
	transform(op: ImageTransform): ImageTransformer;
	output(options: ImageOutputOptions): Promise<{ response(): Response }>;
}

export interface Images {
	info(stream: ReadableStream<Uint8Array>): Promise<ImageInfo>;
	input(stream: ReadableStream<Uint8Array>): ImageTransformer;
}

// --- Static files (public/: WordPress's CSS, JS, images, the themes' files) ---

export interface Assets {
	fetch(request: Request): Promise<Response>;
}
