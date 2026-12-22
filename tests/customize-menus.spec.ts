// Feature 10e3a: the Customizer's Menus panel asks the server for the items it can add (pages, posts, terms, paged) and
// searches them, with Divi active: the same admin-ajax calls on both sites, each answer (status and JSON) compared.
import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { OURS, REF } from './compare';

test.setTimeout(300_000);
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
