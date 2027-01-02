// WordPress (and PHP) functions whose answer is a value, compared with the reference's on the same input: strtotime() of a time
// of day alone (today's), wp_kses() with the special atomic elements a list allows (IFRAME, NOEMBED, NOFRAMES, XMP), and
// wp_filter_oembed_result() on an untrusted provider's HTML (the secret it draws is random on each site: compared as SECRET).
import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { wpcli } from './sites';

// Ours: a function of src/ run by tsx on the cases (JSON in, JSON out).
function ours(script: string, cases: unknown): unknown[] {
	return JSON.parse(execFileSync('npx', ['tsx', '-e', script], { encoding: 'utf8', env: { ...process.env, CASES: JSON.stringify(cases) } })) as unknown[];
}
const php = (code: string, cases: unknown): unknown[] => JSON.parse(wpcli('eval', `$cases = json_decode(base64_decode('${Buffer.from(JSON.stringify(cases)).toString('base64')}'), true); ${code}`)) as unknown[];

test('Core units: strtotime() of a time alone', async () => {
	const CASES = ['10:00', '23:59:30', '5pm', '7:15am', 't14:05', '2026-12-05', '2026-12-05 08:30'];
	// (gmdate( 'Y-m-d H:i:s' ) of each: today's date is the same on both sites unless the run crosses midnight UTC)
	const ref = php(`echo wp_json_encode(array_map(fn($t) => ($v = strtotime($t)) === false ? false : gmdate('Y-m-d H:i:s', $v), $cases));`, CASES);
	const got = ours(`import('./src/php.ts').then(p => { console.log(JSON.stringify(JSON.parse(process.env.CASES).map(t => { const v = p.strtotime(t); return v === false ? false : new Date(v * 1000).toISOString().slice(0, 19).replace('T', ' '); }))); })`, CASES);
	expect(got).toEqual(ref);
});

test('Core units: wp_kses() with IFRAME, NOEMBED, NOFRAMES and XMP allowed', async () => {
	const ALLOWED = { iframe: { src: {}, width: {}, title: {} }, xmp: {}, noembed: {}, noframes: { class: {} }, p: {} };
	const CASES = [
		'<iframe src="https://x.example/e" width="500" onload="x" title="T">inner <b>x</b></iframe><p>after</p>',
		'<xmp><b>raw</b> & <i>it</i></xmp><noembed>a<b>c</noembed><noframes class="n" id="x"><p>f</p></noframes>',
		'<IFRAME SRC=\'https://x.example/?a=1&amp;b=2\'></IFRAME><iframe src="javascript:alert(1)"></iframe>',
		'<p><xmp>unclosed <b>',
	];
	const ref = php(`echo wp_json_encode(array_map(fn($h) => wp_kses($h, $cases['allowed']), $cases['html']));`, { allowed: ALLOWED, html: CASES });
	const got = ours(`import('./src/wp-includes/kses.ts').then(k => { const c = JSON.parse(process.env.CASES); console.log(JSON.stringify(c.html.map(h => { try { return k.wp_kses(h, c.allowed); } catch (e) { return 'THROWS: ' + e.message; } }))); })`, { allowed: ALLOWED, html: CASES });
	expect(got).toEqual(ref);
});

test('Core units: wp_filter_oembed_result() on an untrusted provider\'s HTML', async () => {
	const URL = 'https://unknown-provider.example/item/1';
	const CASES: [string, string][] = [
		['rich', '<blockquote><a href="https://unknown-provider.example/item/1">Item</a></blockquote><script>x()</script><iframe src="https://unknown-provider.example/embed/1" width="600" height="338" onload="y" title="An item" frameborder="0"></iframe>'],
		['video', '<div><iframe src=\'https://unknown-provider.example/v/2?x=1\' width="640" height="360"></iframe></div>'],
		['rich', '<p>No iframe at all</p>'],
		['link', '<iframe src="https://unknown-provider.example/l"></iframe>'],
		['rich', '<IFRAME SRC="https://unknown-provider.example/u" title="Upper"></IFRAME>'],
	];
	const secret = (list: unknown[]) => list.map(v => (typeof v === 'string' ? v.replace(/secret=[A-Za-z0-9]{10}/g, 'secret=SECRET').replace(/data-secret=(["'])[A-Za-z0-9]{10}\1/g, 'data-secret=$1SECRET$1') : v));
	const ref = php(`echo wp_json_encode(array_map(fn($c) => wp_filter_oembed_result($c[1], (object) ['type' => $c[0]], '${URL}'), $cases));`, CASES);
	const got = ours(`import('./src/wp-includes/embed.ts').then(e => { const wp = { options: new Map([['home', 'http://localhost']]), siteurl: 'http://localhost', globals: {} }; console.log(JSON.stringify(JSON.parse(process.env.CASES).map(([type, html]) => e.wp_filter_oembed_result(wp, html, { type }, '${URL}')))); })`, CASES);
	expect(secret(got)).toEqual(secret(ref));
});
