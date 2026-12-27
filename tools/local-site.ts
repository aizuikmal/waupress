// Our local site's database and uploads, for the tools and the tests. By default the local D1 and R2 that `npm run dev`
// (wrangler) uses; with OURS_DRIVER=sqlite the SQLite file and the uploads folder that `npm run start:node` uses:
//   DATABASE_URL  file:./data/wp.db
//   UPLOADS_DIR   ./data/uploads
// INSTALL_PERSIST_TO=<dir> points the D1 commands at another local store (to try the installer).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join, resolve } from 'node:path';
import type { Storage } from '../src/drivers/types';

const ROOT = new URL('..', import.meta.url).pathname;
export const DRIVER = process.env.OURS_DRIVER === 'sqlite' ? 'sqlite' : 'd1';

const persist = process.env.INSTALL_PERSIST_TO ? ['--persist-to', process.env.INSTALL_PERSIST_TO] : [];
// (retried: on a busy machine a local D1 command now and then dies with an internal error or a signal, before running its one
// statement or file)
function wrangler_d1(args: string[]): string {
	for (let attempt = 1; ; attempt++) {
		try {
			return execFileSync('npx', ['wrangler', 'd1', 'execute', 'waupress', '--local', ...persist, ...args],
				{ cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 28 });
		} catch (e) {
			if (attempt >= 3) throw e;
			Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000 * attempt);
		}
	}
}

let sqlite: DatabaseSync | null = null;
function db(): DatabaseSync {
	if (sqlite) return sqlite;
	const url = process.env.DATABASE_URL ?? 'file:./data/wp.db';
	if (!url.startsWith('file:')) throw new Error(`DATABASE_URL: only file: URLs here (got ${url})`);
	const path = resolve(ROOT, url.slice('file:'.length));
	mkdirSync(dirname(path), { recursive: true });
	sqlite = new DatabaseSync(path);
	sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
	return sqlite;
}

// The site's secrets file: wrangler dev reads .dev.vars, the Node.js adapter .env.
export const SECRETS_FILE = join(ROOT, DRIVER === 'sqlite' ? '.env' : '.dev.vars');

// One SQL statement; the rows it returns.
export function query(sql: string): Record<string, unknown>[] {
	if (DRIVER === 'd1') return (JSON.parse(wrangler_d1(['--json', '--command', sql])) as { results: Record<string, unknown>[] }[])[0].results;
	const stmt = db().prepare(sql);
	if (!stmt.columns().length) { stmt.run(); return []; }
	return stmt.all().map(row => ({ ...row }));
}

// A whole SQL file, in one go.
export function exec_file(file: string): void {
	if (DRIVER === 'd1') { wrangler_d1(['--file', file]); return; }
	db().exec(`BEGIN;\n${readFileSync(file, 'utf8')}\nCOMMIT;`);
}

// The uploads store, as the app sees it (env.UPLOADS); dispose() when done.
export async function storage(): Promise<{ storage: Storage; dispose(): Promise<void> }> {
	if (DRIVER === 'sqlite') {
		const { FsStorage } = await import('../src/drivers/fs-storage');
		return { storage: new FsStorage(resolve(ROOT, process.env.UPLOADS_DIR ?? 'data/uploads')), dispose: async () => {} };
	}
	const { getPlatformProxy } = await import('wrangler');
	const proxy = await getPlatformProxy<{ UPLOADS: R2Bucket }>({ configPath: join(ROOT, 'wrangler.jsonc') });
	return { storage: proxy.env.UPLOADS, dispose: () => proxy.dispose() };
}
