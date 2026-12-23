// Copy the reference WordPress's database into our local D1, so both sites hold the same rows
// (same IDs, dates, terms, users). Used by the tests; also a small "import a WordPress site" demo.
//   npx tsx tools/clone-ref.ts            (needs `npm run ref:up`; replaces our local tables)
// URLs of the reference (http://localhost:8081) become ours (http://localhost:8084).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const FROM = process.env.REF_URL ?? 'http://localhost:8081', TO = process.env.OURS_URL ?? 'http://localhost:8084';
// Content types of the files the reference stores in wp-content/uploads (Apache's, for the extensions the tests use).
const MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', pdf: 'application/pdf', mp3: 'audio/mpeg', mp4: 'video/mp4', txt: 'text/plain' };
const TABLES = ['options', 'users', 'usermeta', 'posts', 'postmeta', 'comments', 'commentmeta', 'terms', 'termmeta', 'term_taxonomy', 'term_relationships', 'links'];

const dump = execFileSync('docker', ['compose', '-f', join(ROOT, 'reference/compose.yml'), 'run', '--rm', '-T', 'cli', 'wp', 'eval',
	`global $wpdb; $o = []; foreach (${JSON.stringify(TABLES).replace(/"/g, "'")} as $t) $o[$t] = $wpdb->get_results("SELECT * FROM {$wpdb->prefix}$t", ARRAY_A);
	$o['_auto_increment'] = $wpdb->get_results("SELECT TABLE_NAME name, AUTO_INCREMENT n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()", ARRAY_A);
	echo json_encode($o);`],
	{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 });
const data = JSON.parse(dump.replaceAll(FROM.replaceAll('/', '\\/'), TO.replaceAll('/', '\\/'))) as Record<string, Record<string, string | null>[]>;

const q = (v: string | null) => (v === null ? 'NULL' : `'${v.replace(/'/g, "''")}'`);
const sql: string[] = [];
for (const t of TABLES) {
	sql.push(`DELETE FROM wp_${t};`);
	for (const row of data[t]) {
		const insert = `INSERT INTO wp_${t} (${Object.keys(row).join(', ')}) VALUES (${Object.values(row).map(q).join(', ')});`;
		// D1 refuses statements over 100 KB; the only rows that big are cached feeds and remote patterns.
		if (insert.length > 100_000) { console.log(`skipped ${t} row ${String(Object.values(row)[1]).slice(0, 60)} (${insert.length} bytes)`); continue; }
		sql.push(insert);
	}
}
// The next IDs too: MySQL's AUTO_INCREMENT counters become SQLite's sqlite_sequence, so rows created
// later (a new post, a comment) get the same IDs on both sites.
for (const { name, n } of data._auto_increment as unknown as { name: string; n: string | null }[]) {
	if (!n || !TABLES.some(t => `wp_${t}` === name)) continue;
	sql.push(`DELETE FROM sqlite_sequence WHERE name = '${name}';`, `INSERT INTO sqlite_sequence (name, seq) VALUES ('${name}', ${Number(n) - 1});`);
}
mkdirSync(join(ROOT, '.wrangler'), { recursive: true });
const file = join(ROOT, '.wrangler/clone.sql');
writeFileSync(file, sql.join('\n'));
execFileSync('npx', ['wrangler', 'd1', 'execute', 'waupress', '--local', '--file', file], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
console.log(`cloned ${TABLES.map(t => `${t} ${data[t].length}`).join(', ')}`);

// The uploaded files too: the reference's wp-content/uploads replaces what our local R2 holds
// (wrangler dev reads the same local state).
const tmp = mkdtempSync(join(tmpdir(), 'waupress-uploads-'));
execFileSync('docker', ['compose', '-f', join(ROOT, 'reference/compose.yml'), 'cp', 'wp:/var/www/html/wp-content/uploads', tmp], { stdio: 'ignore' });
const { getPlatformProxy } = await import('wrangler');
const proxy = await getPlatformProxy<{ UPLOADS: R2Bucket }>({ configPath: join(ROOT, 'wrangler.jsonc') });
const bucket = proxy.env.UPLOADS;
for (let cursor: string | undefined, more = true; more;) {
	const list = await bucket.list({ prefix: 'wp-content/uploads/', cursor });
	if (list.objects.length) await bucket.delete(list.objects.map(o => o.key));
	more = list.truncated; cursor = list.truncated ? list.cursor : undefined;
}
let files = 0;
for (const rel of readdirSync(join(tmp, 'uploads'), { recursive: true, encoding: 'utf8' })) {
	const path = join(tmp, 'uploads', rel);
	if (!statSync(path).isFile()) continue;
	await bucket.put(`wp-content/uploads/${rel}`, readFileSync(path), { httpMetadata: { contentType: MIME[extname(rel).slice(1).toLowerCase()] ?? 'application/octet-stream' } });
	files++;
}
await proxy.dispose();
console.log(`cloned ${files} uploaded files`);
