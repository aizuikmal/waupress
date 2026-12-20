// Follow upstream WordPress releases.
//
//   npm run upstream fetch 7.2.1        download + verify into .upstream/7.2.1/
//   npm run upstream assets             copy the non-PHP files of the locked version into public/
//   npm run upstream diff 7.2 7.2.1     write UPSTREAM-7.2.1.md: what changed and which of our files it touches
//   npm run upstream lock 7.2.1         make 7.2.1 the version we follow (upstream.lock)
//
// Our code marks what it ports with:  // @ports wp-includes/user.php wp_authenticate 7.2
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const UP = join(ROOT, '.upstream');
const LOCK = join(ROOT, 'upstream.lock');

type Lock = { wordpress: string; sha1: string };
const readLock = (): Lock => JSON.parse(readFileSync(LOCK, 'utf8'));

async function fetchRelease(version: string) {
	const dir = join(UP, version);
	if (existsSync(join(dir, 'wordpress'))) return console.log(`already have ${version}`);
	mkdirSync(dir, { recursive: true });
	const url = `https://wordpress.org/wordpress-${version}.zip`;
	const expected = (await (await fetch(`${url}.sha1`)).text()).trim();
	const zip = Buffer.from(await (await fetch(url)).arrayBuffer());
	const sha1 = createHash('sha1').update(zip).digest('hex');
	if (sha1 !== expected) throw new Error(`sha1 mismatch for ${version}: ${sha1} != ${expected}`);
	writeFileSync(join(dir, 'wordpress.zip'), zip);
	execFileSync('unzip', ['-q', 'wordpress.zip'], { cwd: dir });
	console.log(`fetched ${version} (sha1 ${sha1})`);
	return sha1;
}

// Every file under dir, as paths relative to dir.
export function walk(dir: string, base = dir, out: string[] = []): string[] {
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) walk(p, base, out);
		else out.push(relative(base, p));
	}
	return out;
}

function assets() {
	const { wordpress } = readLock();
	const src = join(UP, wordpress, 'wordpress');
	if (!existsSync(src)) throw new Error(`run: npm run upstream fetch ${wordpress}`);
	const pub = join(ROOT, 'public');
	rmSync(pub, { recursive: true, force: true });
	let n = 0;
	for (const top of ['wp-admin', 'wp-includes', 'wp-content']) {
		for (const f of walk(join(src, top))) {
			if (f.endsWith('.php')) continue;
			cpSync(join(src, top, f), join(pub, top, f));
			n++;
		}
	}
	console.log(`public/: ${n} files from WordPress ${wordpress}`);
}

// PHP functions and methods in one file: name -> source text (from its line to the next one).
// A plain scan, not a parser; good enough to see which functions changed.
export const FN = /^\s*(?:(?:public|private|protected|static|final|abstract)\s+)*function\s+&?\s*(\w+)\s*\(/;
export const CLASS = /^\s*(?:abstract\s+|final\s+)?(?:class|trait|interface)\s+(\w+)/;
export function phpFunctions(text: string): Map<string, string> {
	const out = new Map<string, string>();
	const lines = text.split('\n');
	let cls = '', name = '', start = 0;
	const close = (end: number) => { if (name) out.set(name, lines.slice(start, end).join('\n')); };
	lines.forEach((line, i) => {
		const c = line.match(CLASS);
		if (c) { close(i); name = ''; cls = c[1]; return; }
		if (line.startsWith('}')) cls = ''; // end of a class (methods close indented)
		const f = line.match(FN);
		if (!f) return;
		close(i);
		// Indented functions outside a class (pluggable.php's if-blocks) are still plain functions.
		name = cls && /^\s/.test(line) ? `${cls}::${f[1]}` : f[1];
		start = i;
	});
	close(lines.length);
	return out;
}

// "wp-includes/user.php wp_authenticate" -> ["src/wp-includes/user.ts", ...]
export function portsIndex(): Map<string, string[]> {
	const idx = new Map<string, string[]>();
	for (const f of walk(join(ROOT, 'src'))) {
		for (const m of readFileSync(join(ROOT, 'src', f), 'utf8').matchAll(/@ports\s+(\S+)\s+(\S+)/g)) {
			const key = `${m[1]} ${m[2]}`;
			idx.set(key, [...(idx.get(key) ?? []), `src/${f}`]);
		}
	}
	return idx;
}

function diff(from: string, to: string) {
	const a = join(UP, from, 'wordpress'), b = join(UP, to, 'wordpress');
	for (const d of [a, b]) if (!existsSync(d)) throw new Error(`missing ${d}: run fetch first`);
	const files = new Set([...walk(a), ...walk(b)]);
	const ports = portsIndex();
	const todo: string[] = [], skip: string[] = [], added: string[] = [], assetsChanged: string[] = [];
	for (const f of [...files].sort()) {
		const pa = join(a, f), pb = join(b, f);
		const ta = existsSync(pa) ? readFileSync(pa, 'utf8') : '', tb = existsSync(pb) ? readFileSync(pb, 'utf8') : '';
		if (ta === tb) continue;
		if (!f.endsWith('.php')) { assetsChanged.push(f); continue; }
		const fa = phpFunctions(ta), fb = phpFunctions(tb);
		for (const [fn, body] of fb) {
			if (!fa.has(fn)) { added.push(`${f} ${fn}`); continue; }
			if (fa.get(fn) === body) continue;
			const ours = ports.get(`${f} ${fn}`);
			(ours ? todo : skip).push(ours ? `- [ ] \`${f}\` **${fn}** → ${ours.join(', ')}` : `${f} ${fn}`);
		}
	}
	const md = [
		`# Upstream ${from} → ${to}`, '',
		`## Update our code (${todo.length})`, '', ...(todo.length ? todo : ['Nothing we port changed.']), '',
		`## Changed, not ported by us (${skip.length})`, '', ...skip.map(s => `- ${s}`), '',
		`## New functions (${added.length})`, '', ...added.map(s => `- ${s}`), '',
		`## Assets (${assetsChanged.length}, refreshed by \`npm run upstream assets\` after \`lock ${to}\`)`, '',
		...assetsChanged.map(s => `- ${s}`), '',
	].join('\n');
	writeFileSync(join(ROOT, `UPSTREAM-${to}.md`), md);
	console.log(`UPSTREAM-${to}.md: ${todo.length} to update, ${skip.length} not ported, ${added.length} new, ${assetsChanged.length} assets`);
}

async function lock(version: string) {
	const sha1 = (await (await fetch(`https://wordpress.org/wordpress-${version}.zip.sha1`)).text()).trim();
	writeFileSync(LOCK, JSON.stringify({ wordpress: version, sha1 }, null, 2) + '\n');
	console.log(`upstream.lock -> ${version}`);
}

// CLI only when run directly (tools/todo.ts imports the scan helpers above).
const [cmd, x, y] = process.argv.slice(2);
if (!process.argv[1]?.endsWith('upstream.ts')) { /* imported */ }
else if (cmd === 'fetch' && x) await fetchRelease(x);
else if (cmd === 'assets') assets();
else if (cmd === 'diff' && x && y) diff(x, y);
else if (cmd === 'lock' && x) await lock(x);
else console.log('usage: upstream fetch <ver> | assets | diff <from> <to> | lock <ver>');
