// Node.js adapter: WauPress as a plain HTTP server. Static files under public/ are sent as Cloudflare's assets send
// them (a request that names a file gets the file, nothing else: no index.html for folders); every other request goes
// to the app (src/index.ts) with Node drivers in place of Cloudflare's bindings:
//   DATABASE_URL  file:./data/wp.db   the SQLite file (src/drivers/sqlite-file.ts)
//   UPLOADS_DIR   ./data/uploads      uploaded files and Divi's et-cache (src/drivers/fs-storage.ts)
//   AUTH_KEY      secret for cookies and nonces (required)
//   PORT          8084
// Run: npm run start:node (reads .env, as wrangler reads .dev.vars).
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { serve } from '@hono/node-server';
import app from '../index';
import type { Env } from '../env';
import type { Assets } from '../drivers/types';
import { SqliteFile } from '../drivers/sqlite-file';
import { FsStorage } from '../drivers/fs-storage';
import { SharpImages } from '../drivers/sharp-images';

const ROOT = resolve(import.meta.dirname, '../..');
const PUBLIC = join(ROOT, 'public');

const TYPES: Record<string, string> = {
	'.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
	'.json': 'application/json', '.map': 'application/json', '.html': 'text/html; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
	'.xml': 'application/xml', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
	'.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/vnd.microsoft.icon', '.woff': 'font/woff',
	'.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.eot': 'application/vnd.ms-fontobject', '.mp4': 'video/mp4',
	'.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm', '.pdf': 'application/pdf',
};

// A file under public/ for this request, or null.
async function static_file(req: Request): Promise<Response | null> {
	if (req.method !== 'GET' && req.method !== 'HEAD') return null;
	let path: string;
	try { path = decodeURIComponent(new URL(req.url).pathname); } catch { return null; }
	const file = normalize(join(PUBLIC, path));
	if (!file.startsWith(PUBLIC + '/')) return null;
	try {
		if (!(await stat(file)).isFile()) return null;
	} catch {
		return null;
	}
	const data = await readFile(file);
	const etag = `"${createHash('md5').update(data).digest('hex')}"`;
	const headers = new Headers({ 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', etag, 'cache-control': 'public, max-age=0, must-revalidate' });
	if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
	return new Response(req.method === 'HEAD' ? null : new Uint8Array(data), { headers });
}

const assets: Assets = { fetch: async req => (await static_file(req)) ?? new Response('Not Found', { status: 404 }) };

const db_url = process.env.DATABASE_URL ?? 'file:./data/wp.db';
if (!db_url.startsWith('file:')) throw new Error(`DATABASE_URL: only file: URLs on the Node adapter (got ${db_url})`);
if (!process.env.AUTH_KEY) throw new Error('AUTH_KEY is not set (openssl rand -hex 32 > put it in .env as AUTH_KEY=...)');

const env = {
	DB: new SqliteFile(resolve(ROOT, db_url.slice('file:'.length))),
	UPLOADS: new FsStorage(resolve(ROOT, process.env.UPLOADS_DIR ?? 'data/uploads')),
	IMAGES: new SharpImages(),
	ASSETS: assets,
	AUTH_KEY: process.env.AUTH_KEY,
	MAILPIT_URL: process.env.MAILPIT_URL,
	BRAND_THEME: process.env.BRAND_THEME,
} as Env;

const port = Number(process.env.PORT ?? 8084);
serve({ fetch: async req => (await static_file(req)) ?? app.fetch(req, env), port }, () => console.log(`WauPress on http://localhost:${port} (${db_url})`));
