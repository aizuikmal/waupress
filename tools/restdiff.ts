// Dev aid: the same REST request on the reference and on ours, as the logged-in admin; shows where the JSON differs.
//   npx tsx tools/restdiff.ts '/wp/v2/templates?context=edit&per_page=-1' [--all] [--method=OPTIONS] [--visitor]
//   npx tsx tools/restdiff.ts '/wp/v2/template-parts/ipsum//footer' --method=POST --data='{"content":"…"}'  (a write on both sites)
// Hosts, nonces and widget instance hashes are normalised; the JSON is printed one value per line, in the order WordPress sends it.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const REF = process.env.REF_URL ?? 'http://localhost:8081';
const OURS = process.env.OURS_URL ?? 'http://localhost:8084';
const [path = '/', ...flags] = process.argv.slice(2);
const method = flags.find(f => f.startsWith('--method='))?.slice(9) ?? 'GET';
const data = flags.find(f => f.startsWith('--data='))?.slice(7);

async function session(base: string): Promise<Record<string, string>> {
	if (flags.includes('--visitor')) return {};
	const body = new URLSearchParams({ log: 'admin', pwd: 'admin', 'wp-submit': 'Log In', testcookie: '1' });
	const res = await fetch(`${base}/wp-login.php`, { method: 'POST', body, redirect: 'manual', headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	const cookie = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
	const nonce = await (await fetch(`${base}/wp-admin/admin-ajax.php?action=rest-nonce`, { headers: { cookie } })).text();
	return { cookie, 'X-WP-Nonce': nonce };
}

async function get(base: string): Promise<string> {
	const headers = await session(base);
	const [route, query = ''] = path.split('?');
	const res = await fetch(`${base}/wp-json${route}${query ? `?${query}` : ''}`, { method, headers: data ? { ...headers, 'Content-Type': 'application/json' } : headers, body: data });
	const keep = ['x-wp-total', 'x-wp-totalpages', 'allow', 'link'];
	const head = [...res.headers].filter(([k]) => keep.includes(k)).map(([k, v]) => `${k}: ${v}`).join('\n');
	let text = await res.text();
	try { text = JSON.stringify(JSON.parse(text), null, 1); } catch { /* not JSON */ }
	const host = base.replace(/^https?:\/\//, '');
	return `${res.status}\n${head}\n${text}`.replaceAll(base, 'SITE').replaceAll(base.replaceAll('/', '\\/'), 'SITE').replaceAll(host, 'HOST')
		.replace(/("?(?:nonce|_wpnonce)"?[:=]\s*"?)[0-9a-f]{10}/gi, '$1NONCE')
		.replace(/("hash":\s*")[0-9a-f]{32}"/g, '$1HASH"') // a widget instance's wp_hash: each site's own salt
		.replace(/"(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)"/g, data || method !== 'GET' ? '"DATE"' : '"$1"');
}

const dir = mkdtempSync(join(tmpdir(), 'restdiff-'));
const [a, b] = await Promise.all([get(REF), get(OURS)]);
writeFileSync(join(dir, 'ref.json'), a);
writeFileSync(join(dir, 'ours.json'), b);
let out = '';
try { execFileSync('diff', ['-u', join(dir, 'ref.json'), join(dir, 'ours.json')], { encoding: 'utf8' }); } catch (e) { out = (e as { stdout: string }).stdout; }
if (!out) console.log(`identical: ${method} ${path} (${a.length} bytes)`);
else {
	const lines = out.split('\n');
	console.log(flags.includes('--all') ? out : lines.slice(0, 80).join('\n') + (lines.length > 80 ? `\n… ${lines.length - 80} more lines (--all); files in ${dir}` : ''));
}
