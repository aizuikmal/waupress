// Feature 10f: BINA (Divi's builder) pages, side by side with the reference: each case a page built with the builder
// (`_et_pb_use_builder` on), made on both sites over REST, viewed logged out and logged in (the second view: Divi writes
// its page caches on the first), its screen compared and its HTML identical but for the new page's own id. The pages go
// again after (this test's own data).
import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { compare, OURS, REF } from './compare';
import { sql } from './sites';

test.setTimeout(900_000);
test.use({ actionTimeout: 30_000, navigationTimeout: 60_000 });

const V = '_builder_version="4.27.6" _module_preset="default"';
const wrap = (module: string) => `[et_pb_section fb_built="1" ${V}][et_pb_row ${V}][et_pb_column type="4_4" ${V}]${module}[/et_pb_column][/et_pb_row][/et_pb_section]`;
// slug -> content
const CASES: Record<string, string> = {
	'bina-case-text-1': wrap(`[et_pb_text ${V}]<p>Hello <strong>BINA</strong> text.</p>[/et_pb_text]`),
	'bina-case-text-2': wrap(`[et_pb_text ${V}]<h2>Two paragraphs</h2><p>First, with a <a href="https://example.com/">link</a> and "quotes".</p><p>Second &amp; last.</p>[/et_pb_text][et_pb_text ${V}]<ul><li>One</li><li>Two</li></ul>[/et_pb_text]`),
};

type Session = { cookie: string; nonce: string };
async function session(base: string): Promise<Session> {
	const login = () => fetch(`${base}/wp-login.php`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ log: 'admin', pwd: 'admin', testcookie: '1' }), headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	let res = await login();
	if (res.headers.get('location')?.includes('et_onboarding')) res = await login();
	const cookie = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
	await fetch(`${base}/wp-admin/themes.php?activated=true`, { headers: { cookie } }); // Divi's one-time migrations (see divi-customizer.spec)
	return { cookie, nonce: await (await fetch(`${base}/wp-admin/admin-ajax.php?action=rest-nonce`, { headers: { cookie } })).text() };
}

// The page's HTML on both sites (tools/htmldiff.ts), identical once the ids of the pages this test made are numbered
// in order on each site (the sites' own ids drift with what earlier specs made).
function html_identical(path: string, login: boolean, made: Record<string, Record<string, number>>) {
	const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path, '--all', ...(login ? ['--login'] : [])], { encoding: 'utf8' });
	if (out.startsWith('identical:')) return;
	const lines = (sign: string, base: string) => out.split('\n').filter(l => l.startsWith(sign) && !l.startsWith(sign.repeat(3))).map(l => {
		let line = l.slice(1);
		Object.values(made).forEach((ids, i) => { line = line.replace(new RegExp(`(?<![\\d])${ids[base]}(?![\\d])`, 'g'), `#${i + 1}`); });
		return line;
	});
	expect(lines('+', OURS), out).toEqual(lines('-', REF));
}

test('BINA pages: sections, rows, columns and Text modules', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const sessions = { [REF]: await session(REF), [OURS]: await session(OURS) };
	const made: Record<string, Record<string, number>> = {};
	try {
		for (const [slug, content] of Object.entries(CASES)) {
			made[slug] = {};
			for (const base of [REF, OURS]) {
				const s = sessions[base];
				const res = await fetch(`${base}/wp-json/wp/v2/pages`, {
					method: 'POST', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce, 'Content-Type': 'application/json' },
					body: JSON.stringify({ title: slug, slug, content, status: 'publish', date_gmt: '2026-12-01T10:00:00' }),
				});
				const id = ((await res.json()) as { id: number }).id;
				made[slug][base] = id;
				sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${id}, '_et_pb_use_builder', 'on')`);
			}
			for (const login of [false, true]) {
				await compare(browser, `${slug}${login ? '-in' : ''}`, async (page, base) => {
					if (login) {
						await page.goto(`${base}/wp-login.php`);
						await page.fill('#user_login', 'admin');
						await page.fill('#user_pass', 'admin');
						await page.click('#wp-submit');
						await page.waitForURL(/wp-admin/);
					}
					for (let i = 0; i < 2; i++) { await page.goto(`${base}/${slug}/`); await page.waitForLoadState('load'); }
					await page.evaluate('document.fonts.ready');
					await page.waitForTimeout(600);
				}, { mask: ['#wp-admin-bar-wp-logo'] });
				// (logged in, the toolbar carries WauPress's own brand: the screenshots mask it, the HTML is checked logged out)
				if (!login) html_identical(`/${slug}/`, false, made);
			}
		}
	} finally {
		for (const ids of Object.values(made)) {
			for (const [base, id] of Object.entries(ids)) {
				const s = sessions[base];
				await fetch(`${base}/wp-json/wp/v2/pages/${id}?force=true`, { method: 'DELETE', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce } });
			}
		}
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
