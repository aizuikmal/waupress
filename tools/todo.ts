// The TODO page: every module, page, interaction and function of WordPress, ticked when we have it.
//
//   npm run todo                        writes todo/index.html
//   npm run todo -- --publish <site-id>  also uploads it to <site-id>.publish.my (key in ~/.publishmy)
//
// Hand-kept rows (modules, pages, UI interactions) live in tools/todo-list.txt.
// Listed from the locked WordPress source: functions and classes (done = named by a // @ports tag)
// and admin-ajax actions. REST routes come from the reference site (cached per version).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { CLASS, phpFunctions, portsIndex, walk } from './upstream';

const ROOT = new URL('..', import.meta.url).pathname;
const { wordpress: VER } = JSON.parse(readFileSync(join(ROOT, 'upstream.lock'), 'utf8'));
const WP = join(ROOT, '.upstream', VER, 'wordpress');
const REF = process.env.REF_URL ?? 'http://localhost:8081';
if (!existsSync(WP)) throw new Error(`run: npm run upstream fetch ${VER}`);

type Status = 'x' | '~' | '-';
type Row = { s: Status; c: string[] }; // status + cells

// tools/todo-list.txt -> { modules: Row[], pages: Row[], interactions: Row[], auto: Row[] }
const lists: Record<string, Row[]> = {};
let section = '';
for (const line of readFileSync(join(ROOT, 'tools/todo-list.txt'), 'utf8').split('\n')) {
	if (!line.trim() || line.startsWith('#')) continue;
	const h = line.match(/^\[(\w+)\]$/);
	if (h) { section = h[1]; lists[section] = []; continue; }
	const [s, ...c] = line.split('|').map(x => x.trim());
	lists[section].push({ s: s as Status, c });
}
const marked = new Map((lists.auto ?? []).map(r => [`${r.c[0]} ${r.c[1]}`, r.s]));

// admin-ajax.php's two core action lists.
const ajaxSrc = readFileSync(join(WP, 'wp-admin/admin-ajax.php'), 'utf8');
const ajax = [...ajaxSrc.matchAll(/\$core_actions_(get|post) = array\(([\s\S]*?)\);/g)]
	.flatMap(m => [...m[2].matchAll(/'([\w-]+)'/g)].map(a => ({ s: marked.get(`ajax ${a[1]}`) ?? '-', c: ['admin-ajax', m[1].toUpperCase(), a[1]] }) as Row));

// REST routes x methods, from the reference site's /wp-json/ index.
async function restRoutes(): Promise<Row[]> {
	const cache = join(ROOT, '.upstream', VER, 'rest-routes.json');
	if (!existsSync(cache)) {
		const index = await fetch(`${REF}/wp-json/`).then(r => r.json()).catch(() => null) as { routes: Record<string, { endpoints: { methods: string[] }[] }> } | null;
		if (!index) { console.warn(`REST routes skipped: reference not reachable at ${REF}`); return []; }
		const routes = Object.entries(index.routes).map(([r, v]) => [r, [...new Set(v.endpoints.flatMap(e => e.methods))]]);
		writeFileSync(cache, JSON.stringify(routes));
	}
	const routes = JSON.parse(readFileSync(cache, 'utf8')) as [string, string[]][];
	return routes.flatMap(([r, ms]) => ms.map(m => ({ s: marked.get(`rest ${m} ${r}`) ?? '-', c: ['REST API', m, r.replace(/\(\?P<(\w+)>[^)]*\)/g, '{$1}')] }) as Row));
}

// Functions and classes of WordPress itself (bundled third-party libraries left out).
const VENDOR = /^wp-includes\/(ID3|IXR|PHPMailer|Requests|SimplePie|sodium_compat|Text|php-ai-client|php-compat|js)\//;
function functions(): Row[] {
	const ports = portsIndex();
	const rows: Row[] = [];
	const files = [...walk(WP).filter(f => !f.includes('/') && f.endsWith('.php')),
		...walk(join(WP, 'wp-admin')).map(f => `wp-admin/${f}`),
		...walk(join(WP, 'wp-includes')).map(f => `wp-includes/${f}`)]
		.filter(f => f.endsWith('.php') && !VENDOR.test(f)).sort();
	for (const file of files) {
		const text = readFileSync(join(WP, file), 'utf8');
		const fns = [...phpFunctions(text).keys()];
		for (const name of fns.filter(n => !n.includes('::')).sort())
			rows.push({ s: ports.has(`${file} ${name}`) ? 'x' : '-', c: [file, 'function', name, ''] });
		for (const line of text.split('\n')) {
			const cls = line.match(CLASS)?.[1];
			if (!cls) continue;
			const methods = fns.filter(n => n.startsWith(`${cls}::`));
			const done = methods.filter(m => ports.has(`${file} ${m}`)).length;
			const s: Status = done === 0 ? '-' : done === methods.length ? 'x' : '~';
			rows.push({ s, c: [file, line.trim().split(/\s+/).find(w => /^(class|trait|interface)$/.test(w))!, cls, `${done}/${methods.length} methods`] });
		}
	}
	return rows;
}

// ---- page ----
const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const count = (rows: Row[]) => ({ done: rows.filter(r => r.s === 'x').length, part: rows.filter(r => r.s === '~').length, all: rows.length });

function table(id: string, title: string, intro: string, head: string[], rows: Row[]) {
	const n = count(rows);
	const pct = n.all ? (100 * (n.done + n.part / 2)) / n.all : 0;
	const body = rows.map((r, i) =>
		`<tr class="s${r.s === 'x' ? 'x' : r.s === '~' ? 'p' : 't'}"><td><input type="checkbox" disabled${r.s === 'x' ? ' checked' : ''}${r.s === '~' ? ' data-part' : ''}></td><td class="n">${i + 1}</td>${r.c.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('\n');
	return `<section id="${id}"><div class="sh"><h2>${title}</h2><span class="ct">${n.done} done${n.part ? ` · ${n.part} partly` : ''} · ${n.all} total</span></div>
<div class="bar"><i style="width:${pct.toFixed(2)}%"></i></div><p class="intro">${intro}</p>
<table><thead><tr><th></th><th class="n">#</th>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>
${body}
</tbody></table></section>`;
}

const rest = await restRoutes();
const fn = functions();
const sections = [
	['modules', 'Modules', 'Areas of WordPress. The feature number is the order we build them in; "-" means later.', ['Feature', 'Module', 'What it covers'], lists.modules],
	['pages', 'Pages', 'Every screen a user can reach: wp-admin, the login screens, the front end, and multisite.', ['Module', 'URL', 'Screen'], lists.pages],
	['interactions', 'Interactions', 'What a user does on those screens, then every admin-ajax action and REST route (method + path) the screens call.', ['Module', 'Where', 'Interaction'], [...lists.interactions, ...ajax, ...rest]],
	['functions', 'Functions', `Every function and class in WordPress ${VER} (bundled libraries left out). Ticked when our code ports it (// @ports tag); a class is partly done when some methods are.`, ['File', 'Kind', 'Name', 'Note'], fn],
] as const;
const all = sections.flatMap(s => s[4] as Row[]);
const tot = count(all);
const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>WauPress TODO</title>
<style>
:root{--bg:#f0f0f1;--card:#fff;--fg:#1d2327;--mute:#646970;--line:#dcdcde;--blue:#2271b1;--green:#00a32a;--amber:#dba617;--row:#f6f7f7}
@media (prefers-color-scheme:dark){:root{--bg:#141618;--card:#1d2023;--fg:#e6e6e6;--mute:#9ba1a6;--line:#2f3337;--blue:#4f94d4;--green:#2fbf4f;--amber:#e0b030;--row:#22262a}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Oxygen-Sans,Ubuntu,Cantarell,"Helvetica Neue",sans-serif}
header{position:sticky;top:0;z-index:5;background:var(--card);border-bottom:1px solid var(--line);padding:12px 16px}
.top{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:baseline;max-width:1200px;margin:0 auto}
h1{font-size:20px;margin:0;font-weight:600}.sum{color:var(--mute)}
nav{display:flex;gap:4px 14px;flex-wrap:wrap}nav a{color:var(--blue);text-decoration:none}nav a:hover{text-decoration:underline}
.tools{display:flex;gap:12px;flex-wrap:wrap;align-items:center;max-width:1200px;margin:10px auto 0}
input[type=search]{flex:1;min-width:200px;max-width:420px;padding:6px 10px;border:1px solid var(--line);border-radius:4px;background:var(--bg);color:var(--fg);font:inherit}
select{padding:5px 8px;border:1px solid var(--line);border-radius:4px;background:var(--bg);color:var(--fg);font:inherit}
main{max-width:1200px;margin:0 auto;padding:8px 16px 60px}
section{margin-top:28px}.sh{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap}
h2{font-size:18px;margin:0;font-weight:600}.ct{color:var(--mute);font-variant-numeric:tabular-nums}
.bar{height:6px;background:var(--line);border-radius:3px;margin:8px 0;overflow:hidden}.bar i{display:block;height:100%;background:var(--green)}
.intro{color:var(--mute);margin:0 0 10px}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line)}
th,td{text-align:left;padding:5px 8px;border-bottom:1px solid var(--line);vertical-align:top}
th{font-weight:600;background:var(--card);position:sticky;top:var(--hh,96px);z-index:2}
tbody tr:nth-child(even){background:var(--row)}td:first-child,th:first-child{width:28px;text-align:center}
.n{color:var(--mute);width:56px;white-space:nowrap;overflow-wrap:normal;font-variant-numeric:tabular-nums}
td{overflow-wrap:anywhere}#functions td:nth-child(4){white-space:nowrap}
#functions td:nth-child(3),#functions td:nth-child(5),#pages td:nth-child(4),#interactions td:nth-child(5){font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px}
tr.sx td:nth-child(n+3){color:var(--mute)}input[type=checkbox]{accent-color:var(--green);width:15px;height:15px;margin:0}
tr.sp td:first-child{box-shadow:inset 3px 0 var(--amber)}
.hide{display:none}.empty{color:var(--mute);padding:10px 0}
footer{color:var(--mute);text-align:center;padding:20px}
@media (max-width:640px){th,td{padding:4px 5px}.n{display:none}h1{font-size:18px}}
</style></head><body>
<header><div class="top"><h1>WauPress TODO</h1><span class="sum">${tot.done} of ${tot.all} done${tot.part ? `, ${tot.part} partly` : ''} · WordPress ${VER} · updated ${stamp} UTC</span>
<nav>${sections.map(s => `<a href="#${s[0]}">${s[1]} (${count(s[4] as Row[]).done}/${(s[4] as Row[]).length})</a>`).join('')}</nav></div>
<div class="tools"><input type="search" id="q" placeholder="Filter rows, e.g. wp_insert_post, edit.php, REST POST"><select id="st"><option value="">All</option><option value="t">Not done</option><option value="p">Partly done</option><option value="x">Done</option></select><span id="shown" class="sum"></span></div></header>
<main>${sections.map(s => table(s[0], s[1], s[2], [...s[3]], s[4] as Row[])).join('\n')}</main>
<footer>Generated by <code>npm run todo</code> from tools/todo-list.txt and the WordPress ${VER} source.</footer>
<script>
document.querySelectorAll('input[data-part]').forEach(i => i.indeterminate = true);
const hh = () => document.documentElement.style.setProperty('--hh', document.querySelector('header').offsetHeight + 'px'); hh(); addEventListener('resize', hh);
const rows = [...document.querySelectorAll('tbody tr')].map(r => [r, r.textContent.toLowerCase()]);
const q = document.getElementById('q'), st = document.getElementById('st'), shown = document.getElementById('shown');
let t; function apply() {
	const words = q.value.toLowerCase().split(/\\s+/).filter(Boolean), s = st.value; let n = 0;
	for (const [r, text] of rows) { const ok = (!s || r.classList.contains('s' + s)) && words.every(w => text.includes(w)); r.classList.toggle('hide', !ok); n += ok; }
	shown.textContent = words.length || s ? n + ' rows shown' : '';
}
q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(apply, 120); }); st.addEventListener('change', apply);
</script></body></html>`;

mkdirSync(join(ROOT, 'todo'), { recursive: true });
writeFileSync(join(ROOT, 'todo/index.html'), html);
console.log(`todo/index.html: ${tot.done}/${tot.all} done · ${sections.map(s => `${s[0]} ${(s[4] as Row[]).length}`).join(', ')}`);

const pub = process.argv.indexOf('--publish');
if (pub > 0) {
	const site = process.argv[pub + 1];
	execFileSync('tar', ['-czf', 'todo.tar.gz', 'index.html'], { cwd: join(ROOT, 'todo'), env: { ...process.env, COPYFILE_DISABLE: '1' } });
	const form = new FormData();
	form.set('project_id', site);
	form.set('site', new Blob([readFileSync(join(ROOT, 'todo/todo.tar.gz'))]), 'site.tar.gz');
	const key = readFileSync(join(homedir(), '.publishmy'), 'utf8').trim();
	const res = await fetch('https://api.publish.my/v1/deploy', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form });
	const out = await res.json() as { url?: string; status?: string; error?: string };
	console.log(res.ok ? `published ${out.url} (${out.status})` : `publish failed: ${res.status} ${JSON.stringify(out)}`);
}
