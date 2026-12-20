// The TODO page: every module, page, interaction and function of WordPress, ticked when we have it,
// as two trees: module > pages / interactions / ajax / REST, and folder > file > class > method.
//
//   npm run todo                        writes todo/index.html
//   npm run todo -- --publish <site-id>  also uploads it to <site-id>.publish.my (key in ~/.publishmy)
//
// Hand-kept rows (modules, pages, UI interactions) live in tools/todo-list.txt.
// Listed from the locked WordPress source: functions, classes and methods (done = named by a
// // @ports tag) and admin-ajax actions. REST routes come from the reference site (cached per version).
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
type Row = { s: Status; c: string[] }; // status + cells, from todo-list.txt
type Leaf = { s: Status; text: string; detail?: string; mono?: boolean };
type Node = { label: string; detail?: string; mono?: boolean; s?: Status; kids: Tree[] };
type Tree = Leaf | Node;
const isNode = (t: Tree): t is Node => 'kids' in t;

// tools/todo-list.txt -> { modules, pages, interactions, auto }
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

// Which module an ajax action or REST route belongs to: first match wins, else the fallback.
const AJAX_MODULE: [RegExp, string][] = [
	[/comment/, 'Comments'], [/tag|category/, 'Categories and tags'], [/menu|link-ajax/, 'Menus'],
	[/widget/, 'Widgets'], [/plugin|auto-updates/, 'Plugins'], [/theme/, 'Themes'], [/privacy/, 'Privacy'],
	[/health-check/, 'Tools'], [/attachment|image|imgedit|media|embed|thumbnail/, 'Media'],
	[/user|password|sessions|color-scheme/, 'Users and profiles'], [/date_format|time_format/, 'Settings'],
	[/inline-save|post|page|permalink|meta(?!-box)|revision|find_posts/, 'Posts list'],
];
const REST_MODULE: [RegExp, string][] = [
	[/^\/wp\/v2\/pages/, 'Pages'], [/^\/wp\/v2\/media/, 'Media'], [/^\/wp\/v2\/(menus|menu-)/, 'Menus'],
	[/^\/wp\/v2\/(categories|tags|taxonomies)/, 'Categories and tags'], [/^\/wp\/v2\/comments/, 'Comments'],
	[/^\/wp\/v2\/users\/[^/]+\/application-passwords/, 'Application passwords'], [/^\/wp\/v2\/users/, 'Users and profiles'],
	[/^\/wp\/v2\/settings/, 'Settings'], [/^\/wp\/v2\/themes/, 'Themes'], [/^\/wp\/v2\/plugins/, 'Plugins'],
	[/^\/wp\/v2\/(sidebars|widget)/, 'Widgets'], [/^\/wp\/v2\/font/, 'Font library'], [/^\/wp-site-health/, 'Tools'],
	[/^\/wp\/v2\/(templates|template-parts|global-styles|navigation|wp_pattern_category)|navigation-fallback/, 'Site editor'],
	[/^\/wp\/v2\/(posts|blocks|block-|types|statuses|search|pattern-directory|entity-|icon|view-config)|^\/wp-block-editor/, 'Block editor'],
	[/^\/oembed/, 'oEmbed'], [/^\/wp-abilities/, 'Connectors'],
];
const moduleOf = (map: [RegExp, string][], key: string, fallback: string) => map.find(([re]) => re.test(key))?.[1] ?? fallback;

// admin-ajax.php's two core action lists.
const ajaxSrc = readFileSync(join(WP, 'wp-admin/admin-ajax.php'), 'utf8');
const ajax = [...ajaxSrc.matchAll(/\$core_actions_(get|post) = array\(([\s\S]*?)\);/g)].flatMap(m =>
	[...m[2].matchAll(/'([\w-]+)'/g)].map(a => ({ module: moduleOf(AJAX_MODULE, a[1], 'Admin shell'),
		leaf: { s: marked.get(`ajax ${a[1]}`) ?? '-', text: a[1], detail: m[1].toUpperCase(), mono: true } as Leaf })));

// REST routes x methods, from the reference site's /wp-json/ index.
async function restRoutes() {
	const cache = join(ROOT, '.upstream', VER, 'rest-routes.json');
	if (!existsSync(cache)) {
		const index = await fetch(`${REF}/wp-json/`).then(r => r.json()).catch(() => null) as { routes: Record<string, { endpoints: { methods: string[] }[] }> } | null;
		if (!index) { console.warn(`REST routes skipped: reference not reachable at ${REF}`); return []; }
		const routes = Object.entries(index.routes).map(([r, v]) => [r, [...new Set(v.endpoints.flatMap(e => e.methods))]]);
		writeFileSync(cache, JSON.stringify(routes));
	}
	const routes = JSON.parse(readFileSync(cache, 'utf8')) as [string, string[]][];
	return routes.flatMap(([r, ms]) => ms.map(m => ({ module: moduleOf(REST_MODULE, r, 'REST API'),
		leaf: { s: marked.get(`rest ${m} ${r}`) ?? '-', text: `${m} ${r.replace(/\(\?P<(\w+)>[^)]*\)/g, '{$1}')}`, mono: true } as Leaf })));
}

// Module > Pages / Interactions / admin-ajax / REST.
function modulesTree(rest: { module: string; leaf: Leaf }[]): Node[] {
	const mods = new Map(lists.modules.map(r => [r.c[1], { label: r.c[1], detail: `${r.c[0] === '-' ? 'later' : `feature ${r.c[0]}`} · ${r.c[2]}`, s: r.s, kids: [] } as Node]));
	const group = (module: string, name: string, leaf: Leaf) => {
		if (!mods.has(module)) { console.warn(`todo-list.txt: unknown module "${module}"`); mods.set(module, { label: module, s: '-', kids: [] }); }
		const m = mods.get(module)!;
		let g = m.kids.find(k => isNode(k) && k.label === name) as Node | undefined;
		if (!g) m.kids.push(g = { label: name, kids: [] });
		g.kids.push(leaf);
	};
	for (const r of lists.pages) group(r.c[0], 'Pages', { s: r.s, text: r.c[1], detail: r.c[2], mono: true });
	for (const r of lists.interactions) group(r.c[0], 'Interactions', { s: r.s, text: r.c[2], detail: r.c[1] });
	for (const a of ajax) group(a.module, 'admin-ajax actions', a.leaf);
	for (const r of rest) group(r.module, 'REST routes', r.leaf);
	return [...mods.values()];
}

// Folder > file > function / class > method, for WordPress itself (bundled libraries left out).
const VENDOR = /^wp-includes\/(ID3|IXR|PHPMailer|Requests|SimplePie|sodium_compat|Text|php-ai-client|php-compat|js)\//;
function functionsTree(): Node[] {
	const ports = portsIndex();
	const root: Node = { label: '', kids: [] };
	const folder = (path: string[]) => path.reduce((n, part) => {
		let k = n.kids.find(c => isNode(c) && c.label === `${part}/`) as Node | undefined;
		if (!k) n.kids.push(k = { label: `${part}/`, mono: true, kids: [] });
		return k;
	}, root);
	const files = [...walk(WP).filter(f => !f.includes('/')),
		...walk(join(WP, 'wp-admin')).map(f => `wp-admin/${f}`),
		...walk(join(WP, 'wp-includes')).map(f => `wp-includes/${f}`)]
		.filter(f => f.endsWith('.php') && !VENDOR.test(f)).sort();
	for (const file of files) {
		const text = readFileSync(join(WP, file), 'utf8');
		const fns = [...phpFunctions(text).keys()];
		const done = (name: string): Status => ports.has(`${file} ${name}`) ? 'x' : '-';
		const kids: Tree[] = fns.filter(n => !n.includes('::')).sort().map(n => ({ s: done(n), text: `${n}()`, mono: true }));
		for (const line of text.split('\n')) {
			const cls = line.match(CLASS)?.[1];
			if (!cls) continue;
			const kind = line.trim().split(/\s+/).find(w => /^(class|trait|interface)$/.test(w))!;
			const methods = fns.filter(n => n.startsWith(`${cls}::`));
			kids.push(methods.length
				? { label: `${kind} ${cls}`, mono: true, kids: methods.map(m => ({ s: done(m), text: `${m.split('::')[1]}()`, mono: true })) }
				: { s: '-', text: `${kind} ${cls}`, detail: 'no methods', mono: true });
		}
		if (!kids.length) continue; // templates and loaders with no functions
		const parts = file.split('/');
		folder(parts.slice(0, -1)).kids.push({ label: parts.at(-1)!, mono: true, kids });
	}
	return root.kids as Node[];
}

// ---- page ----
const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
type Count = { done: number; part: number; all: number };
const tally = (t: Tree): Count => isNode(t) && !t.kids.length ? tally({ s: t.s ?? '-', text: '' }) : isNode(t)
	? t.kids.map(tally).reduce((a, b) => ({ done: a.done + b.done, part: a.part + b.part, all: a.all + b.all }), { done: 0, part: 0, all: 0 })
	: { done: +(t.s === 'x'), part: +(t.s === '~'), all: 1 };
const sum = (ts: Tree[]) => tally({ label: '', kids: ts });
const pct = (n: Count) => (n.all ? (100 * (n.done + n.part / 2)) / n.all : 0).toFixed(1);
const box = (s: Status) => `<input type="checkbox" disabled${s === 'x' ? ' checked' : ''}${s === '~' ? ' data-part' : ''}>`;
const cls = (s: Status) => (s === 'x' ? 'sx' : s === '~' ? 'sp' : 'st');

function render(t: Tree): string {
	if (isNode(t) && !t.kids.length) return render({ s: t.s ?? '-', text: t.label, detail: t.detail, mono: t.mono }); // nothing to open
	if (!isNode(t)) return `<li class="L ${cls(t.s)}">${box(t.s)}<span class="t${t.mono ? ' m' : ''}">${esc(t.text)}</span>${t.detail ? `<span class="d">${esc(t.detail)}</span>` : ''}</li>`;
	const n = tally(t);
	const s: Status = t.s ?? (n.done === n.all ? 'x' : n.done || n.part ? '~' : '-');
	return `<li class="N ${cls(s)}"><details><summary>${box(s)}<span class="t${t.mono ? ' m' : ''}">${esc(t.label)}</span>${t.detail ? `<span class="d">${esc(t.detail)}</span>` : ''}<span class="ct">${n.done}/${n.all}</span><span class="mini"><i style="width:${pct(n)}%"></i></span></summary><ul>${t.kids.map(render).join('')}</ul></details></li>`;
}

function section_(id: string, title: string, intro: string, trees: Tree[]) {
	const n = sum(trees);
	return `<section id="${id}"><div class="sh"><h2>${title}</h2><span class="ct">${n.done} done${n.part ? ` · ${n.part} partly` : ''} · ${n.all} total</span></div>
<div class="bar"><i style="width:${pct(n)}%"></i></div><p class="intro">${intro}</p><ul class="tree">${trees.map(render).join('\n')}</ul></section>`;
}

const mods = modulesTree(await restRoutes());
const fns = functionsTree();
// Header counts per kind of leaf.
const groupCount = (name: string) => sum(mods.flatMap(m => m.kids.filter(k => isNode(k) && k.label === name)));
const kinds: [string, Count][] = [
	['modules', { done: lists.modules.filter(r => r.s === 'x').length, part: lists.modules.filter(r => r.s === '~').length, all: lists.modules.length }],
	['pages', groupCount('Pages')],
	['interactions', sum(mods.flatMap(m => m.kids.filter(k => isNode(k) && k.label !== 'Pages')))],
	['functions', sum(fns)],
];
const tot = kinds.reduce((a, [, b]) => ({ done: a.done + b.done, part: a.part + b.part, all: a.all + b.all }), { done: 0, part: 0, all: 0 });
const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>WauPress TODO</title>
<style>
:root{--bg:#f0f0f1;--card:#fff;--fg:#1d2327;--mute:#646970;--line:#dcdcde;--blue:#2271b1;--green:#00a32a;--amber:#dba617;--hover:#f6f7f7}
@media (prefers-color-scheme:dark){:root{--bg:#141618;--card:#1d2023;--fg:#e6e6e6;--mute:#9ba1a6;--line:#2f3337;--blue:#4f94d4;--green:#2fbf4f;--amber:#e0b030;--hover:#262a2e}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Oxygen-Sans,Ubuntu,Cantarell,"Helvetica Neue",sans-serif}
header{position:sticky;top:0;z-index:5;background:var(--card);border-bottom:1px solid var(--line);padding:12px 16px}
.top,.tools{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:baseline;max-width:1100px;margin:0 auto}.tools{gap:10px;align-items:center;margin-top:10px}
h1{font-size:20px;margin:0;font-weight:600}.sum{color:var(--mute)}.kinds{color:var(--mute);font-variant-numeric:tabular-nums}.kinds b{color:var(--fg);font-weight:600}
input[type=search]{flex:1;min-width:180px;max-width:380px;padding:6px 10px;border:1px solid var(--line);border-radius:4px;background:var(--bg);color:var(--fg);font:inherit}
select,button{padding:5px 10px;border:1px solid var(--line);border-radius:4px;background:var(--bg);color:var(--fg);font:inherit;cursor:pointer}button:hover{border-color:var(--blue);color:var(--blue)}
main{max-width:1100px;margin:0 auto;padding:8px 16px 60px}
section{margin-top:28px}.sh{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap}
h2{font-size:18px;margin:0;font-weight:600}.ct{color:var(--mute);font-variant-numeric:tabular-nums;white-space:nowrap}
.bar{height:6px;background:var(--line);border-radius:3px;margin:8px 0;overflow:hidden}.bar i,.mini i{display:block;height:100%;background:var(--green)}
.intro{color:var(--mute);margin:0 0 10px}
ul{list-style:none;margin:0;padding:0}.tree{background:var(--card);border:1px solid var(--line);border-radius:4px;padding:6px 0}
ul ul{margin-left:21px;border-left:1px solid var(--line)}
summary,li.L{display:flex;align-items:baseline;gap:8px;padding:3px 10px 3px 8px;min-width:0}
summary{cursor:pointer;list-style:none}summary::-webkit-details-marker{display:none}summary:hover,li.L:hover{background:var(--hover)}
summary::before{content:"";flex:none;width:0;height:0;border:5px solid transparent;border-left:6px solid var(--mute);margin:0 -2px 0 2px;transform:translateY(-1px);transition:transform .12s}
details[open]>summary::before{transform:translate(2px,1px) rotate(90deg)}
li.L{padding-left:27px}
.tree>li>details>summary,.tree>li.L{padding-top:6px;padding-bottom:6px}.tree>li>details>summary>.t,.tree>li.L>.t{font-weight:600}
input[type=checkbox]{accent-color:var(--green);width:14px;height:14px;margin:0;flex:none;transform:translateY(2px)}
.t{overflow-wrap:anywhere}.m{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px}
.d{color:var(--mute);font-weight:400;overflow-wrap:anywhere;flex:1;min-width:0}
summary .ct{margin-left:auto;font-weight:400;font-size:12.5px}
.mini{flex:none;width:60px;height:4px;background:var(--line);border-radius:2px;overflow:hidden;align-self:center}
.sx>.t,.sx>details>summary>.t{color:var(--mute)}li.sp>input,li.sp>details>summary>input{outline:2px solid var(--amber);outline-offset:1px;border-radius:2px}
.hide{display:none!important}
footer{color:var(--mute);text-align:center;padding:20px}
@media (max-width:640px){.mini{display:none}.t{flex:1 1 0}.d{flex-basis:100%;order:5;padding-left:22px}summary,li.L{flex-wrap:wrap;row-gap:0}ul ul{margin-left:12px}h1{font-size:18px}}
</style></head><body>
<header><div class="top"><h1>WauPress TODO</h1><span class="sum">${tot.done} of ${tot.all} done${tot.part ? `, ${tot.part} partly` : ''} · WordPress ${VER} · updated ${stamp} UTC</span>
<span class="kinds">${kinds.map(([k, c]) => `${k} <b>${c.done}</b>/${c.all}`).join(' · ')}</span></div>
<div class="tools"><input type="search" id="q" placeholder="Filter, e.g. wp_insert_post, edit.php, POST /wp/v2/posts"><select id="st"><option value="">All</option><option value="st">Not done</option><option value="sp">Partly done</option><option value="sx">Done</option></select>
<button id="open">Expand all</button><button id="close">Collapse all</button><span id="shown" class="sum"></span></div></header>
<main>${section_('modules', 'Modules', 'Each module opens into its pages, the interactions on them, and the admin-ajax actions and REST routes those screens call. Feature number = build order.', mods)}
${section_('functions', 'Functions', `Every function, class and method in WordPress ${VER} by folder and file (bundled libraries left out). Ticked when our code ports it (a // @ports tag).`, fns)}</main>
<footer>Generated by <code>npm run todo</code> from tools/todo-list.txt and the WordPress ${VER} source.</footer>
<script>
document.querySelectorAll('input[data-part]').forEach(i => i.indeterminate = true);
const leaves = [...document.querySelectorAll('li.L')].map(l => [l, l.textContent.toLowerCase()]);
const nodes = [...document.querySelectorAll('li.N')].reverse(); // children before parents
const q = document.getElementById('q'), st = document.getElementById('st'), shown = document.getElementById('shown');
const setAll = open => document.querySelectorAll('details').forEach(d => { if (!d.closest('.hide')) d.open = open; });
document.getElementById('open').onclick = () => setAll(true);
document.getElementById('close').onclick = () => setAll(false);
let t; function apply() {
	const words = q.value.toLowerCase().split(/\\s+/).filter(Boolean), s = st.value, on = words.length || s; let n = 0;
	for (const [l, text] of leaves) {
		// A leaf matches on its own text or on any folder/module above it.
		const path = on ? text + ' ' + [...ancestors(l)].join(' ') : '';
		const ok = !on || ((!s || l.classList.contains(s)) && words.every(w => path.includes(w)));
		l.classList.toggle('hide', !ok); n += ok;
	}
	for (const li of nodes) {
		const any = !on || li.querySelector('li.L:not(.hide)');
		li.classList.toggle('hide', !any);
		if (on) li.firstChild.open = !!any;
	}
	for (const tree of document.querySelectorAll('.tree')) tree.classList.toggle('hide', !!on && !tree.querySelector(':scope > li:not(.hide)'));
	if (!on) setAll(false);
	shown.textContent = on ? n + ' items shown' : '';
}
function* ancestors(l) { for (let d = l.parentElement.closest('details'); d; d = d.parentElement.closest('details')) yield d.dataset.lc ??= d.firstChild.textContent.toLowerCase(); }
q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(apply, 150); }); st.addEventListener('change', apply);
</script></body></html>`;

mkdirSync(join(ROOT, 'todo'), { recursive: true });
writeFileSync(join(ROOT, 'todo/index.html'), html);
console.log(`todo/index.html: ${tot.done}/${tot.all} done · ${kinds.map(([k, c]) => `${k} ${c.all}`).join(', ')}`);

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
