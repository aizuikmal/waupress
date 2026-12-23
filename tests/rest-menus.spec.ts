// Feature 10d5: the classic menus REST API (/wp/v2/menus, /wp/v2/menu-items, /wp/v2/menu-locations) with Divi active, side by
// side with the reference: the same calls on both sites, each answer (status, paging headers, JSON) compared as
// tools/restdiff.ts shows it. A menu is made in a location, given items (a page, a custom link, a category, a sub-item),
// read in each context and embedded, changed, and deleted again. Each item gets its own menu_order: items that share one come
// back in whatever order MySQL's sort leaves them.
import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { OURS, REF } from './compare';

test.setTimeout(300_000);
type Session = Record<string, string>;
type Answer = { status: number; text: string; json: unknown };

// The reference sends the first request after Divi's activation to Divi's onboarding instead (once, no login): try again.
async function login(base: string, again = true): Promise<Session> {
	const body = new URLSearchParams({ log: 'admin', pwd: 'admin', 'wp-submit': 'Log In', testcookie: '1' });
	const res = await fetch(`${base}/wp-login.php`, { method: 'POST', body, redirect: 'manual', headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	if (again && res.headers.get('location')?.includes('et_onboarding')) return login(base, false);
	const cookie = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
	const nonce = await (await fetch(`${base}/wp-admin/admin-ajax.php?action=rest-nonce`, { headers: { cookie } })).text();
	return { cookie, 'X-WP-Nonce': nonce };
}

async function call(base: string, session: Session, method: string, path: string, data?: unknown): Promise<Answer> {
	const headers: Record<string, string> = { ...session, ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) };
	const res = await fetch(`${base}/wp-json${path}`, { method, headers, body: data === undefined ? undefined : JSON.stringify(data) });
	const keep = ['x-wp-total', 'x-wp-totalpages', 'allow', 'link', 'location'];
	const head = [...res.headers].filter(([k]) => keep.includes(k)).map(([k, v]) => `${k}: ${v}`).sort().join('\n');
	const raw = await res.text();
	let json: unknown = null, text = raw;
	try { json = JSON.parse(raw); text = JSON.stringify(json, null, 1); } catch { /* not JSON */ }
	const host = base.replace(/^https?:\/\//, '');
	text = `${res.status}\n${head}\n${text}`.replaceAll(base, 'SITE').replaceAll(host, 'HOST');
	// An embedded page's latest revision: the sites' revision ids drift with what earlier specs saved (not tested here).
	text = text.replace(/("predecessor-version": \[\s*\{\s*"id": )\d+/g, '$1REV').replace(/(\/revisions\/)\d+/g, '$1REV');
	return { status: res.status, text, json };
}

test('REST menus: menus, menu items and menu locations, read and written', async () => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const sessions = { [REF]: await login(REF), [OURS]: await login(OURS) };
	const out = 'tests/out/rest-menus';
	mkdirSync(out, { recursive: true });
	let n = 0;
	// One call on both sites, `path`/`data` made from each site's own answers so far; the two answers must match.
	async function both(name: string, method: string, path: (s: Record<string, number>) => string, data?: (s: Record<string, number>) => unknown, visitor = false) {
		const answers: Answer[] = [];
		for (const base of [REF, OURS]) answers.push(await call(base, visitor ? {} : sessions[base], method, path(ids[base]), data?.(ids[base])));
		// What a create made (201), numbered in order on each site; every id the spec made is compared as its number, so the
		// two sites' own auto-increment ids may differ.
		answers.forEach((a, i) => { const id = (a.json as { id?: number } | null)?.id; if (a.status === 201 && id) made[[REF, OURS][i]].push(id); });
		for (const [i, base] of [REF, OURS].entries()) {
			// (not on the first line: the HTTP status, which an id such as 201 would match)
			const nl = answers[i].text.indexOf('\n'), head = nl < 0 ? answers[i].text : answers[i].text.slice(0, nl);
			let rest = nl < 0 ? '' : answers[i].text.slice(nl);
			made[base].forEach((id, k) => { rest = rest.replace(new RegExp(`(?<![\\d.])${id}(?!\\d)`, 'g'), `#${k + 1}`); });
			answers[i].text = head + rest;
		}
		const [a, b] = answers, label = `${String(++n).padStart(2, '0')}-${name}`;
		if (a.text !== b.text) { writeFileSync(`${out}/${label}.ref.txt`, a.text); writeFileSync(`${out}/${label}.ours.txt`, b.text); }
		expect(b.text, `${label}: ${method} ${path(ids[REF])} (diff: ${out}/${label}.*.txt)`).toBe(a.text);
		return answers;
	}
	const ids: Record<string, Record<string, number>> = { [REF]: {}, [OURS]: {} };
	const made: Record<string, number[]> = { [REF]: [], [OURS]: [] };
	const keep = (key: string, answers: Answer[], pick = (j: unknown) => (j as { id: number }).id) => {
		ids[REF][key] = pick(answers[0].json);
		ids[OURS][key] = pick(answers[1].json);
	};
	try {
		await both('locations', 'GET', () => '/wp/v2/menu-locations');
		await both('menus-visitor', 'GET', () => '/wp/v2/menus', undefined, true);
		keep('page', await both('pages', 'GET', () => '/wp/v2/pages?per_page=1&orderby=id&order=asc&_fields=id'), j => (j as { id: number }[])[0].id);
		keep('menu', await both('menu-create', 'POST', () => '/wp/v2/menus', () => ({ name: 'REST Menu', description: 'Made over REST', locations: ['primary-menu'], auto_add: true })));
		await both('menu-exists', 'POST', () => '/wp/v2/menus', () => ({ name: 'rest menu' }));
		await both('menu-bad-location', 'POST', s => `/wp/v2/menus/${s.menu}`, () => ({ locations: ['nowhere'] }));
		keep('page_item', await both('item-page', 'POST', () => '/wp/v2/menu-items', s => ({ menus: s.menu, type: 'post_type', object: 'page', object_id: s.page, status: 'publish', menu_order: 1 })));
		keep('link_item', await both('item-custom', 'POST', () => '/wp/v2/menu-items', s => ({
			menus: s.menu, title: 'Docs', url: 'https://wordpress.org/documentation/', status: 'publish', target: '_blank', attr_title: 'Read the docs',
			description: 'The manual', classes: ['docs', 'external'], xfn: ['nofollow'], menu_order: 2,
		})));
		keep('cat_item', await both('item-category', 'POST', () => '/wp/v2/menu-items', s => ({ menus: s.menu, type: 'taxonomy', object_id: 1, status: 'publish', menu_order: 3 })));
		await both('item-child', 'POST', () => '/wp/v2/menu-items', s => ({ menus: s.menu, title: 'Child', url: 'https://example.com/child', parent: s.page_item, status: 'publish', menu_order: 4 }));
		await both('item-draft', 'POST', () => '/wp/v2/menu-items', s => ({ menus: s.menu, title: 'Draft link', url: 'https://example.com/draft', menu_order: 5 }));
		await both('item-no-url', 'POST', () => '/wp/v2/menu-items', s => ({ menus: s.menu, title: 'No URL' }));
		await both('item-bad-post', 'POST', () => '/wp/v2/menu-items', s => ({ menus: s.menu, type: 'post_type', object_id: 99999 }));
		await both('menus', 'GET', () => '/wp/v2/menus');
		await both('menus-edit', 'GET', () => '/wp/v2/menus?context=edit');
		await both('menu', 'GET', s => `/wp/v2/menus/${s.menu}`);
		await both('menu-embed', 'GET', s => `/wp/v2/menus/${s.menu}?_embed`);
		await both('menu-missing', 'GET', () => '/wp/v2/menus/99999');
		await both('location', 'GET', () => '/wp/v2/menu-locations/primary-menu?_embed');
		await both('location-missing', 'GET', () => '/wp/v2/menu-locations/nowhere');
		await both('items', 'GET', s => `/wp/v2/menu-items?menus=${s.menu}`);
		await both('items-edit', 'GET', s => `/wp/v2/menu-items?menus=${s.menu}&context=edit&per_page=2`);
		await both('items-any', 'GET', s => `/wp/v2/menu-items?menus=${s.menu}&status=publish,draft&orderby=id&order=desc`);
		await both('items-embed', 'GET', s => `/wp/v2/menu-items?menus=${s.menu}&_embed`);
		await both('item', 'GET', s => `/wp/v2/menu-items/${s.link_item}?context=edit`);
		await both('item-update', 'POST', s => `/wp/v2/menu-items/${s.link_item}`, () => ({ title: 'Documentation', menu_order: 9, classes: 'one two', target: '' }));
		await both('menu-update', 'POST', s => `/wp/v2/menus/${s.menu}`, () => ({ name: 'REST Menu Renamed', locations: ['footer-menu', 'secondary-menu'], auto_add: false }));
		await both('locations-after', 'GET', () => '/wp/v2/menu-locations');
		await both('item-trash', 'DELETE', s => `/wp/v2/menu-items/${s.cat_item}`);
		await both('item-delete', 'DELETE', s => `/wp/v2/menu-items/${s.cat_item}?force=true`);
		await both('menu-trash', 'DELETE', s => `/wp/v2/menus/${s.menu}`);
		await both('menu-delete', 'DELETE', s => `/wp/v2/menus/${s.menu}?force=true`);
		await both('menus-after', 'GET', () => '/wp/v2/menus');
	} finally {
		// The menu this test made goes again on both sites if a step failed half way (its own test data); ipsum back.
		for (const base of [REF, OURS]) if (ids[base].menu) await call(base, sessions[base], 'DELETE', `/wp/v2/menus/${ids[base].menu}?force=true`);
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
