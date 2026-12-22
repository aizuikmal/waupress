// Feature 10e3a: the Customizer's Menus panel asks the server for the items it can add (pages, posts, terms, paged) and
// searches them, with Divi active: the same admin-ajax calls on both sites, each answer (status and JSON) compared.
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { compare, OURS, REF } from './compare';

test.setTimeout(900_000);
test.use({ actionTimeout: 30_000, navigationTimeout: 60_000 });
type Session = { cookie: string; nonce: string };

// The reference sends the first request after Divi's activation to Divi's onboarding (once): log in again then.
async function session(base: string): Promise<Session> {
	const login = () => fetch(`${base}/wp-login.php`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ log: 'admin', pwd: 'admin', testcookie: '1' }), headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	let res = await login();
	if (res.headers.get('location')?.includes('et_onboarding')) res = await login();
	const cookie = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
	// themes.php first: the reference runs Divi's one-time migrations there (see divi-customizer.spec), not in customize.php.
	await fetch(`${base}/wp-admin/themes.php?activated=true`, { headers: { cookie } });
	const pane = await (await fetch(`${base}/wp-admin/customize.php`, { headers: { cookie } })).text();
	return { cookie, nonce: /"customize-menus":"([0-9a-f]{10})"/.exec(pane)?.[1] ?? '' };
}

async function ajax(base: string, s: Session, fields: Record<string, string>): Promise<string> {
	const res = await fetch(`${base}/wp-admin/admin-ajax.php`, { method: 'POST', body: new URLSearchParams({ 'customize-menus-nonce': s.nonce, ...fields }), headers: { cookie: s.cookie } });
	const raw = await res.text();
	let text = raw;
	// Posts other specs make get different ids on the two sites: a post is compared by its URL.
	const by_url = (_k: string, v: unknown) => {
		const item = v as { type?: string; url?: string; id?: string; object_id?: number } | null;
		return item && item.type === 'post_type' && item.url && item.id ? { ...item, id: 'post-#', object_id: '#' } : v;
	};
	try { text = JSON.stringify(JSON.parse(raw, by_url), null, 1); } catch { /* not JSON */ }
	return `${res.status}\n${text}`.replaceAll(base, 'SITE');
}

test('Customizer menus: the items to add and the search, as admin-ajax answers them', async () => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	try {
		const sessions = { [REF]: await session(REF), [OURS]: await session(OURS) };
		const out = 'tests/out/customize-menus';
		mkdirSync(out, { recursive: true });
		const calls: [string, Record<string, string>][] = [
			...['post_type:page:0', 'post_type:post:0', 'post_type:post:1', 'taxonomy:category:0', 'taxonomy:post_tag:0', 'post_type:project:0',
				'taxonomy:project_category:0', 'taxonomy:post_format:0', 'post_type:nope:0'].map(t => {
				const [type, object, page] = t.split(':');
				return [`load-${type}-${object}-${page}`, { wp_customize: 'on', action: 'load-available-menu-items-customizer', 'item_types[0][type]': type, 'item_types[0][object]': object, 'item_types[0][page]': page }] as [string, Record<string, string>];
			}),
			['load-two-types', { wp_customize: 'on', action: 'load-available-menu-items-customizer', 'item_types[0][type]': 'post_type', 'item_types[0][object]': 'page', 'item_types[0][page]': '0', 'item_types[1][type]': 'taxonomy', 'item_types[1][object]': 'category', 'item_types[1][page]': '0' }],
			['load-missing', { wp_customize: 'on', action: 'load-available-menu-items-customizer' }],
			['load-no-customizer', { action: 'load-available-menu-items-customizer', 'item_types[0][type]': 'post_type', 'item_types[0][object]': 'page' }],
			...['park:1', 'the:1', 'o:1', 'o:2', 'hom:1', 'uncat:1', 'zzz:1', ':1'].map(t => {
				const [search, page] = t.split(':');
				return [`search-${search || 'empty'}-${page}`, { wp_customize: 'on', action: 'search-available-menu-items-customizer', search, page }] as [string, Record<string, string>];
			}),
		];
		for (const [name, fields] of calls) {
			const [a, b] = [await ajax(REF, sessions[REF], fields), await ajax(OURS, sessions[OURS], fields)];
			if (a !== b) { writeFileSync(`${out}/${name}.ref.txt`, a); writeFileSync(`${out}/${name}.ours.txt`, b); }
			expect(b, `${name} (diff: ${out}/${name}.*.txt)`).toBe(a);
		}
	} finally {
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});

// Feature 10e3b: a menu made in the Menus panel (named, put in the Primary location, given a page), previewed, published,
// then the pane again with it, Divi's header with it (desktop, and the phone menu open) and the menus REST routes.
// Cleanup: the menu goes again over REST (this test's own data, as rest-menus.spec does).
async function login(page: Page, base: string) {
	for (let i = 0; i < 2; i++) {
		await page.goto(`${base}/wp-login.php`);
		await page.fill('#user_login', 'admin');
		await page.fill('#user_pass', 'admin');
		await page.click('#wp-submit');
		if (await page.waitForURL(/wp-admin/, { timeout: 20_000 }).then(() => true, () => false)) return;
	}
	throw new Error(`${base}: the login did not go through`);
}
async function customizer(page: Page, base: string) {
	await login(page, base);
	await page.goto(`${base}/wp-admin/themes.php?activated=true`);
	await page.goto(`${base}/wp-admin/customize.php`);
	await page.locator('#accordion-panel-nav_menus').waitFor({ timeout: 60_000 });
	await page.waitForFunction("wp.customize.previewer.preview && wp.customize.previewer.preview.deferred.active.state() === 'resolved'", null, { timeout: 60_000 }).catch(() => {});
	await page.evaluate('document.fonts.ready');
	await page.waitForTimeout(1500);
}
async function new_menu(page: Page) {
	await page.click('#accordion-panel-nav_menus > .accordion-section-title');
	await page.waitForTimeout(900);
	await page.click('.customize-add-menu-button');
	await page.waitForTimeout(900);
	await page.fill('#customize-control-add_menu-name input', 'Main');
	await page.check('#customize-control-add_menu-locations input[data-location-id="primary-menu"]');
	await page.click('#customize-new-menu-submit');
	await page.waitForTimeout(1500);
	await page.click('.add-new-menu-item');
	await page.waitForTimeout(1500);
	await page.click('#menu-item-tpl-post-2 .menu-item-handle, [data-menu-item-id="post-2"]');
	await page.waitForTimeout(3000); // the preview refreshes
}
async function publish(page: Page) {
	await page.click('#save');
	await page.waitForFunction("wp.customize.state('saved').get() && !wp.customize.state('processing').get()", null, { timeout: 60_000 });
	// The preview reloads with the next changeset: wait for it to be shown again.
	await page.waitForTimeout(1000);
	await page.waitForFunction(`(() => { const b = [...document.querySelectorAll('#customize-preview iframe')].pop()?.contentDocument?.body;
		return !!b && !b.classList.contains('wp-customizer-unloading') && document.querySelectorAll('#customize-preview iframe').length === 1; })()`, null, { timeout: 60_000 });
	await page.waitForTimeout(2000);
}
const mask = ['#wp-admin-bar-wp-logo'];

test('Customizer menus: a new menu in Primary, previewed, published, on the site', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	try {
		await compare(browser, 'customize-menus-new', async (page, base) => { await customizer(page, base); await new_menu(page); }, { mask });
		await compare(browser, 'customize-menus-published', async (page, base) => { await customizer(page, base); await new_menu(page); await publish(page); }, { mask });
		await compare(browser, 'customize-menus-pane', async (page, base) => {
			await customizer(page, base);
			await page.click('#accordion-panel-nav_menus > .accordion-section-title');
			await page.waitForTimeout(900);
			const section = await page.evaluate("Object.keys(wp.customize.settings.sections).find(id => id.startsWith('nav_menu['))") as string;
			await page.click(`[id="accordion-section-${section}"] > .accordion-section-title`);
			await page.waitForTimeout(1200);
		}, { mask });
		await compare(browser, 'customize-menus-site', async (page, base) => { await page.goto(`${base}/`); await page.waitForLoadState('load'); });
		await compare(browser, 'customize-menus-site-phone', async (page, base) => {
			await page.goto(`${base}/`);
			await page.waitForLoadState('load');
			await page.click('.mobile_menu_bar_toggle');
			await page.waitForTimeout(1000);
		}, { width: 375 });
		// The menus REST routes on both sites, with the ids this test made (the menu, its item: they drift between the sites
		// with what earlier specs made) numbered in order.
		const rest: string[] = [];
		for (const base of [REF, OURS]) {
			const s = await session(base);
			const headers = { cookie: s.cookie, 'X-WP-Nonce': await (await fetch(`${base}/wp-admin/admin-ajax.php?action=rest-nonce`, { headers: { cookie: s.cookie } })).text() };
			let text = '';
			for (const path of ['/wp/v2/menus', '/wp/v2/menu-items', '/wp/v2/menu-locations']) text += `${path}\n${JSON.stringify(await (await fetch(`${base}/wp-json${path}`, { headers })).json(), null, 1)}\n`;
			const made = [...new Set([...text.matchAll(/"id": (\d+)/g)].map(m => Number(m[1])))].filter(id => id > 2);
			made.forEach((id, i) => { text = text.replace(new RegExp(`(?<![\\d.])${id}(?!\\d)`, 'g'), `#${i + 1}`); });
			rest.push(text.replaceAll(base, 'SITE'));
		}
		expect(rest[1]).toBe(rest[0]);
		// The page's HTML: identical but for the menu item's id (it drifts as above).
		const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', '/sample-page/', '--all'], { encoding: 'utf8' });
		const changed = (sign: string) => out.split('\n').filter(l => l.startsWith(sign) && !l.startsWith(sign.repeat(3))).map(l => l.slice(1).replace(/menu-item-\d+/g, 'menu-item-#'));
		if (!out.startsWith('identical:')) expect(changed('+'), out).toEqual(changed('-'));
	} finally {
		for (const base of [REF, OURS]) {
			const s = await session(base);
			const nonce = await (await fetch(`${base}/wp-admin/admin-ajax.php?action=rest-nonce`, { headers: { cookie: s.cookie } })).text();
			const headers = { cookie: s.cookie, 'X-WP-Nonce': nonce };
			const menus = await (await fetch(`${base}/wp-json/wp/v2/menus?context=edit`, { headers })).json() as { id: number; name: string }[];
			for (const menu of menus.filter(m => m.name === 'Main')) await fetch(`${base}/wp-json/wp/v2/menus/${menu.id}?force=true`, { method: 'DELETE', headers });
		}
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
