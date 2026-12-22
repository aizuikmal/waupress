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

const LOGO = '/wp-content/themes/Divi/images/logo.png';
const V = '_builder_version="4.27.6" _module_preset="default"';
const wrap = (module: string) => `[et_pb_section fb_built="1" ${V}][et_pb_row ${V}][et_pb_column type="4_4" ${V}]${module}[/et_pb_column][/et_pb_row][/et_pb_section]`;
// slug -> content
const CASES: Record<string, string> = {
	'bina-case-text-1': wrap(`[et_pb_text ${V}]<p>Hello <strong>BINA</strong> text.</p>[/et_pb_text]`),
	'bina-case-text-2': wrap(`[et_pb_text ${V}]<h2>Two paragraphs</h2><p>First, with a <a href="https://example.com/">link</a> and "quotes".</p><p>Second &amp; last.</p>[/et_pb_text][et_pb_text ${V}]<ul><li>One</li><li>Two</li></ul>[/et_pb_text]`),
	// Batch 1 (10f2): default settings and the main content attributes. One image per page (a second one above the fold
	// sets the page's lazy loading threshold, not ported yet).
	'bina-case-image-1': wrap(`[et_pb_image src="${LOGO}" alt="Divi logo" title_text="The logo" ${V}][/et_pb_image]`),
	'bina-case-image-2': wrap(`[et_pb_image src="${LOGO}" url="https://example.com/" url_new_window="on" align="center" ${V}][/et_pb_image]`),
	'bina-case-button-1': wrap(`[et_pb_button button_url="https://example.com/" button_text="Read more" ${V}][/et_pb_button]`),
	'bina-case-button-2': wrap(`[et_pb_button button_url="https://example.com/" button_text="Centered &amp; new" url_new_window="on" button_alignment="center" ${V}][/et_pb_button][et_pb_button button_url="#top" button_text="Right" button_alignment="right" ${V}][/et_pb_button]`),
	'bina-case-blurb-1': wrap(`[et_pb_blurb title="Rendered at the edge" use_icon="on" font_icon="&#xe00a;||divi||400" ${V}]<p>Pages come from the TypeScript engine.</p>[/et_pb_blurb][et_pb_blurb title="Same screens" use_icon="on" font_icon="&#xe035;||divi||400" icon_color="#0b1f3a" ${V}]<p>The builder they know.</p>[/et_pb_blurb]`),
	'bina-case-blurb-2': wrap(`[et_pb_blurb title="With an image" url="https://example.com/" url_new_window="on" image="${LOGO}" alt="Logo" ${V}]<p>A linked title and image.</p>[/et_pb_blurb]`),
	'bina-case-divider-1': wrap(`[et_pb_text ${V}]<p>Above.</p>[/et_pb_text][et_pb_divider ${V}][/et_pb_divider][et_pb_divider color="#e02b20" divider_weight="3px" divider_style="dashed" ${V}][/et_pb_divider][et_pb_divider show_divider="off" ${V}][/et_pb_divider][et_pb_text ${V}]<p>Below.</p>[/et_pb_text]`),
	'bina-case-code-1': wrap(`[et_pb_code ${V}]<div class="hello"><p>Line one &amp; "quoted"</p><!-- [et_pb_line_break_holder] --><p>Line two<br />with a break</p></div>[/et_pb_code]`),
	'bina-case-cta-1': wrap(`[et_pb_cta title="Ready for the next site" button_url="https://example.com/" button_text="Start" ${V}]<p>One call to action.</p>[/et_pb_cta]`),
	'bina-case-cta-2': wrap(`[et_pb_cta title="Our colour" button_url="https://example.com/" button_text="Go" url_new_window="on" background_color="#f5c542" ${V}]<p>No button without a URL below.</p>[/et_pb_cta][et_pb_cta title="Title only" button_text="Missing URL" ${V}][/et_pb_cta]`),
	'bina-case-toggle-1': wrap(`[et_pb_toggle title="Question one" ${V}]<p>Answer one.</p>[/et_pb_toggle][et_pb_toggle title="Question two" open="on" ${V}]<p>Answer two.</p>[/et_pb_toggle]`),
	'bina-case-accordion-1': wrap(`[et_pb_accordion ${V}][et_pb_accordion_item title="First" open="on" ${V}]<p>One.</p>[/et_pb_accordion_item][et_pb_accordion_item title="Second" open="off" ${V}]<p>Two.</p>[/et_pb_accordion_item][et_pb_accordion_item title="Third" ${V}]<p>Three.</p>[/et_pb_accordion_item][/et_pb_accordion]`),
	'bina-case-tabs-1': wrap(`[et_pb_tabs ${V}][et_pb_tab title="Tab one" ${V}]<p>One.</p>[/et_pb_tab][et_pb_tab title="Tab two" ${V}]<p>Two.</p>[/et_pb_tab][et_pb_tab ${V}]<p>Untitled.</p>[/et_pb_tab][/et_pb_tabs]`),
	'bina-case-testimonial-1': wrap(`[et_pb_testimonial author="Jane Doe" job_title="Editor" company_name="Example Inc" url="https://example.com/" portrait_url="${LOGO}" ${V}]<p>A builder that renders the same.</p>[/et_pb_testimonial]`),
	'bina-case-testimonial-2': wrap(`[et_pb_testimonial author="John Roe" url="https://example.com/" url_new_window="on" ${V}]<p>Only an author, linked.</p>[/et_pb_testimonial]`),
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

test('BINA pages: the structure elements and the batch-1 modules', async ({ browser }) => {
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
