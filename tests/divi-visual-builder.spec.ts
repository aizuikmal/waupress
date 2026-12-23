// Feature 10h1: Divi → the Visual Builder opened on a builder page (/<page>/?et_fb=1&PageSpeed=off, as the toolbar's "Enable
// Visual Builder" link opens it), side by side with the reference: the page's HTML identical (tools/htmldiff.ts --login --brand,
// and what is per request normalised below), the et-cache helper and definition files it links identical, and the screen once
// the app has booted. The page is this test's own (made on both sites over REST, removed after); et_divi is put back (the first
// view turns the product tour off for the user, as Divi does on GET). Ipsum is put back.
// Feature 10h2: the Text module's content edited and saved as the app saves it (et_fb_ajax_save with the builder data), the answer,
// the page's post_content and the page (logged out, second view: screen and HTML) identical on both sites.
// Feature 10h3: the Visual Builder on a page of several module types (cases from tests/bina-modules.spec.ts: child modules, icons,
// a fullwidth section): its HTML (the shortcode object in ETBuilderBackendDynamic) and the screen once the app has mounted.
import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { compare, OURS, REF } from './compare';
import { d1, getRawOption, putRawOption, sql, wpcli } from './sites';

test.setTimeout(600_000);
test.use({ actionTimeout: 30_000, navigationTimeout: 90_000 });

const SLUG = 'bina-vb-text-1';
const V = '_builder_version="4.27.6" _module_preset="default"';
const CONTENT = `[et_pb_section fb_built="1" ${V}][et_pb_row ${V}][et_pb_column type="4_4" ${V}][et_pb_text ${V}]<p>Hello <strong>BINA</strong> builder.</p>[/et_pb_text][/et_pb_column][/et_pb_row][/et_pb_section]`;
const PATH = `/${SLUG}/?et_fb=1&PageSpeed=off`;

// fetch(), once more when the connection drops (a loaded machine: the reference's keep-alive sockets close under it).
async function fetch_retry(url: string, init?: RequestInit): Promise<Response> {
	try { return await fetch(url, init); } catch { await new Promise(r => setTimeout(r, 2000)); return fetch(url, init); }
}

type Session = { cookie: string; nonce: string };
async function session(base: string): Promise<Session> {
	const login = () => fetch_retry(`${base}/wp-login.php`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ log: 'admin', pwd: 'admin', testcookie: '1' }), headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	let res = await login();
	if (res.headers.get('location')?.includes('et_onboarding')) res = await login();
	const cookie = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
	await fetch_retry(`${base}/wp-admin/themes.php?activated=true`, { headers: { cookie } }); // Divi's one-time migrations (see divi-customizer.spec)
	return { cookie, nonce: await (await fetch_retry(`${base}/wp-admin/admin-ajax.php?action=rest-nonce`, { headers: { cookie } })).text() };
}

// What differs between the two sites' pages and is not a difference: each site's page id, nonces under the app's own keys,
// when each site wrote its cached files (their names), Divi's modules cache id, the page's last-modified time (each site made
// it at its own moment), the Countdown Timer's default (now + 30 days, to the minute), utils' time.
// (the page's id last, as a whole word: a nonce or a color may hold its digits)
function normalise(line: string, ids: number[]): string {
	return line.replace(/(\/et-cache\/[\w-]+\/(?:helpers|definitions)-[\w-]+-)\d+(\.js)/g, '$1TIME$2')
		.replace(/("[A-Za-z_]+":")[0-9a-f]{10}"/g, '$1NONCE"')
		.replace(/("module_cache_filename_id":")[^"]*"/g, '$1ID"')
		.replace(/("post_modified(?:_gmt)?":")[^"]*"/g, '$1TIME"')
		.replace(/("date_time":")\d{4}-\d\d-\d\d \d\d:\d\d"/g, '$1TIME"')
		.replace(/("time":")\d+"/g, '$1TIME"')
		// (not inside a color, a hash or a number; either site's id on both sides: a value in the content, number="75", may be
		// one site's page id, and then reads the same on both)
		.replace(new RegExp(`(?<![\\w.])(?:${ids.join('|')})(?![\\w]|\\.\\d)`, 'g'), 'PAGE_ID');
}
function html_identical(ids: Record<string, number>, path = PATH) {
	const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path, '--login', '--brand', '--all'], { encoding: 'utf8', maxBuffer: 1 << 28 });
	if (out.startsWith('identical:')) return;
	const lines = (sign: string, base: string) => out.split('\n').filter(l => l.startsWith(sign) && !l.startsWith(sign.repeat(3))).map(l => normalise(l.slice(1), Object.values(ids)));
	expect(lines('+', OURS), out.slice(0, 20_000)).toEqual(lines('-', REF));
}

// The cached files the page links (et_fb_get_dynamic_asset), read back: the same on both sites but for the host.
async function cached_files(base: string, s: Session): Promise<Record<string, string>> {
	const html = await (await fetch_retry(base + PATH, { headers: { cookie: s.cookie } })).text();
	const out: Record<string, string> = {};
	for (const prefix of ['helpers', 'definitions']) {
		const src = html.match(new RegExp(`src="([^"]*/wp-content/et-cache/[\\w-]+/${prefix}-page-\\d+\\.js)`))?.[1];
		expect(src, `${base}: the ${prefix} file`).toBeTruthy();
		const host = base.replace(/^https?:\/\//, '');
		out[prefix] = (await (await fetch_retry(src!.replaceAll('&#038;', '&'))).text()).replaceAll(`\\/\\/${host}`, 'HOST');
	}
	return out;
}

async function open(page: Page, base: string, path = PATH) {
	await page.goto(`${base}/wp-login.php`);
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
	await page.goto(base + path);
	// boot.js makes the app's frame, moves the page into it and the app removes its preloader once it has mounted.
	await page.waitForSelector('iframe#et-fb-app-frame', { timeout: 90_000 });
	await page.frameLocator('iframe#et-fb-app-frame').locator('#et-fb-app:not(.et-fb-page-preloading)').waitFor({ timeout: 90_000 });
	await page.waitForLoadState('networkidle');
	await page.evaluate('document.fonts.ready');
	await page.waitForTimeout(1500);
}

test('Divi: the Visual Builder opens on a builder page', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const sessions = { [REF]: await session(REF), [OURS]: await session(OURS) };
	const et_divi = { [REF]: getRawOption(REF, 'et_divi'), [OURS]: getRawOption(OURS, 'et_divi') };
	const ids: Record<string, number> = {};
	try {
		for (const base of [REF, OURS]) {
			const s = sessions[base];
			const res = await fetch_retry(`${base}/wp-json/wp/v2/pages`, {
				method: 'POST', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce, 'Content-Type': 'application/json' },
				body: JSON.stringify({ title: SLUG, slug: SLUG, content: CONTENT, status: 'publish', date_gmt: '2026-12-01T10:00:00' }),
			});
			ids[base] = ((await res.json()) as { id: number }).id;
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${ids[base]}, '_et_pb_use_builder', 'on')`);
			// The first view: Divi turns the product tour off for the user and writes its cached files (on GET).
			const first = await fetch_retry(base + PATH, { headers: { cookie: s.cookie } });
			expect(first.status, `${base}: the first view`).toBe(200);
		}
		html_identical(ids);
		const [a, b] = [await cached_files(REF, sessions[REF]), await cached_files(OURS, sessions[OURS])];
		expect(b.helpers === a.helpers, 'the helpers file').toBe(true);
		expect(b.definitions === a.definitions, 'the definitions file').toBe(true);
		// The app booted (its ajax calls on load answered: et_fb_update_builder_assets, heartbeat).
		await compare(browser, 'divi-visual-builder', (page, base) => open(page, base), { mask: ['#wp-admin-bar-wp-logo'] });
	} finally {
		for (const base of [REF, OURS]) {
			if (ids[base]) await fetch_retry(`${base}/wp-json/wp/v2/pages/${ids[base]}?force=true`, { method: 'DELETE', headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce } });
			if (et_divi[base] !== null) putRawOption(base, 'et_divi', et_divi[base]!);
		}
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});

// ---- 10h2: saving from the Visual Builder ----

const SAVE_SLUG = 'bina-vb-save-1';
const SAVE_PATH = `/${SAVE_SLUG}/?et_fb=1&PageSpeed=off`;
const B = { _builder_version: '4.27.6', _module_preset: 'default' };
// The page's builder data as the app sends it back (et_fb_process_to_shortcode's input): the Text module's new content.
const EDITED = [{ type: 'et_pb_section', attrs: { ...B }, content: [{ type: 'et_pb_row', attrs: { ...B }, content: [
	{ type: 'et_pb_column', attrs: { ...B, type: '4_4' }, content: [{ type: 'et_pb_text', attrs: { ...B }, content: '<p>Edited <em>in the Visual Builder</em>, saved.</p>' }] },
] }] }];

// The post's content as each site stored it.
const post_content = (base: string, id: number) => (base === REF
	? JSON.parse(wpcli('eval', `echo json_encode(get_post_field('post_content', ${id}, 'raw'));`)) as string
	: String(d1(`SELECT post_content FROM wp_posts WHERE ID = ${id}`)[0]?.post_content ?? ''));

test('Divi: a Text module edited and saved from the Visual Builder', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const sessions = { [REF]: await session(REF), [OURS]: await session(OURS) };
	const et_divi = { [REF]: getRawOption(REF, 'et_divi'), [OURS]: getRawOption(OURS, 'et_divi') };
	const ids: Record<string, number> = {};
	const answers: Record<string, unknown> = {};
	try {
		for (const base of [REF, OURS]) {
			const s = sessions[base];
			const res = await fetch_retry(`${base}/wp-json/wp/v2/pages`, {
				method: 'POST', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce, 'Content-Type': 'application/json' },
				body: JSON.stringify({ title: SAVE_SLUG, slug: SAVE_SLUG, content: CONTENT, status: 'publish', date_gmt: '2026-12-01T10:00:00' }),
			});
			ids[base] = ((await res.json()) as { id: number }).id;
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${ids[base]}, '_et_pb_use_builder', 'on')`);
			// The app's save nonce, from the page it opens on (ETBuilderBackendDynamic.nonces.renderSave).
			const html = await (await fetch_retry(base + SAVE_PATH, { headers: { cookie: s.cookie } })).text();
			const nonce = html.match(/"renderSave":"([0-9a-f]{10})"/)?.[1];
			expect(nonce, `${base}: the save nonce`).toBeTruthy();
			const body = new URLSearchParams({ action: 'et_fb_ajax_save', et_fb_save_nonce: nonce!, post_id: String(ids[base]), 'options[status]': 'publish', modules: JSON.stringify(EDITED), layout_type: '' });
			const saved = await fetch_retry(`${base}/wp-admin/admin-ajax.php`, { method: 'POST', body, headers: { cookie: s.cookie } });
			answers[base] = await saved.json();
		}
		expect(answers[OURS], 'the save answer').toEqual(answers[REF]);
		expect((answers[REF] as { success: boolean }).success, 'the reference saved').toBe(true);
		expect(post_content(OURS, ids[OURS]), 'the saved post_content').toBe(post_content(REF, ids[REF]));
		// The page on the site: viewed once (Divi's caches), then compared.
		for (const base of [REF, OURS]) await fetch_retry(`${base}/${SAVE_SLUG}/`);
		await compare(browser, 'divi-visual-builder-saved', async (page, base) => {
			for (let i = 0; i < 2; i++) { await page.goto(`${base}/${SAVE_SLUG}/`); await page.waitForLoadState('load'); }
			await page.evaluate('document.fonts.ready');
			await page.waitForTimeout(600);
		});
		const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', `/${SAVE_SLUG}/`, '--all'], { encoding: 'utf8', maxBuffer: 1 << 28 });
		if (!out.startsWith('identical:')) {
			const lines = (sign: string, base: string) => out.split('\n').filter(l => l.startsWith(sign) && !l.startsWith(sign.repeat(3))).map(l => normalise(l.slice(1), Object.values(ids)));
			expect(lines('+', OURS), out.slice(0, 20_000)).toEqual(lines('-', REF));
		}
	} finally {
		for (const base of [REF, OURS]) {
			if (ids[base]) await fetch_retry(`${base}/wp-json/wp/v2/pages/${ids[base]}?force=true`, { method: 'DELETE', headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce } });
			if (et_divi[base] !== null) putRawOption(base, 'et_divi', et_divi[base]!);
		}
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});

// ---- 10h3: the builder data of the 10f modules ----

const MANY_SLUG = 'bina-vb-modules-1';
const MANY_PATH = `/${MANY_SLUG}/?et_fb=1&PageSpeed=off`;
const LOGO = '/wp-content/themes/Divi/images/logo.png';
const wrap = (module: string) => `[et_pb_section fb_built="1" ${V}][et_pb_row ${V}][et_pb_column type="4_4" ${V}]${module}[/et_pb_column][/et_pb_row][/et_pb_section]`;
const wrap_fullwidth = (module: string) => `[et_pb_section fb_built="1" fullwidth="on" ${V}]${module}[/et_pb_section]`;
// (the same cases as tests/bina-modules.spec.ts: one image above the fold, no captcha, the Countdown Timer in the past)
const MANY = [
	wrap_fullwidth(`[et_pb_fullwidth_header title="Welcome to BINA" subhead="Fullwidth, from the edge" button_one_text="Start" button_one_url="https://example.com/" ${V}]<p>The header's own words.</p>[/et_pb_fullwidth_header]`),
	wrap(`[et_pb_text ${V}]<h2>Two paragraphs</h2><p>First, with a <a href="https://example.com/">link</a> and "quotes".</p><p>Second &amp; last.</p>[/et_pb_text]`),
	wrap(`[et_pb_blurb title="Rendered at the edge" use_icon="on" font_icon="&#xe00a;||divi||400" ${V}]<p>Pages come from the TypeScript engine.</p>[/et_pb_blurb][et_pb_button button_url="https://example.com/" button_text="Read more" ${V}][/et_pb_button]`),
	wrap(`[et_pb_accordion ${V}][et_pb_accordion_item title="First" open="on" ${V}]<p>One.</p>[/et_pb_accordion_item][et_pb_accordion_item title="Second" open="off" ${V}]<p>Two.</p>[/et_pb_accordion_item][/et_pb_accordion]`),
	wrap(`[et_pb_tabs ${V}][et_pb_tab title="Tab one" ${V}]<p>One.</p>[/et_pb_tab][et_pb_tab title="Tab two" ${V}]<p>Two.</p>[/et_pb_tab][/et_pb_tabs][et_pb_toggle title="Question one" ${V}]<p>Answer one.</p>[/et_pb_toggle]`),
	wrap(`[et_pb_counters ${V}][et_pb_counter percent="80" ${V}]Design[/et_pb_counter][et_pb_counter percent="55%" ${V}]Code &amp; tests[/et_pb_counter][/et_pb_counters][et_pb_number_counter title="Sites served" number="75" ${V}][/et_pb_number_counter]`),
	wrap(`[et_pb_social_media_follow ${V}][et_pb_social_media_follow_network social_network="facebook" url="https://www.facebook.com/" background_color="#3b5998" follow_button="off" url_new_window="on" ${V}]facebook[/et_pb_social_media_follow_network][/et_pb_social_media_follow]`),
	wrap(`[et_pb_pricing_tables ${V}][et_pb_pricing_table title="Basic" currency="$" per="mo" sum="9" button_url="https://example.com/" button_text="Sign up" ${V}]+ One site\n- Support[/et_pb_pricing_table][/et_pb_pricing_tables]`),
	wrap(`[et_pb_divider ${V}][/et_pb_divider][et_pb_code ${V}]<div class="hello"><p>Line one &amp; "quoted"</p></div>[/et_pb_code][et_pb_image src="${LOGO}" alt="Divi logo" ${V}][/et_pb_image]`),
	wrap(`[et_pb_icon font_icon="&#xe08e;||divi||400" icon_color="#0b1f3a" ${V}][/et_pb_icon][et_pb_countdown_timer title="Launched" date_time="2025-01-01 00:00" ${V}][/et_pb_countdown_timer][et_pb_search ${V}][/et_pb_search]`),
].join('');

test('Divi: the Visual Builder on a page of several modules', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const sessions = { [REF]: await session(REF), [OURS]: await session(OURS) };
	const et_divi = { [REF]: getRawOption(REF, 'et_divi'), [OURS]: getRawOption(OURS, 'et_divi') };
	const ids: Record<string, number> = {};
	try {
		for (const base of [REF, OURS]) {
			const s = sessions[base];
			const res = await fetch_retry(`${base}/wp-json/wp/v2/pages`, {
				method: 'POST', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce, 'Content-Type': 'application/json' },
				body: JSON.stringify({ title: MANY_SLUG, slug: MANY_SLUG, content: MANY, status: 'publish', date_gmt: '2026-12-01T10:00:00' }),
			});
			ids[base] = ((await res.json()) as { id: number }).id;
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${ids[base]}, '_et_pb_use_builder', 'on')`);
			const first = await fetch_retry(base + MANY_PATH, { headers: { cookie: s.cookie } });
			expect(first.status, `${base}: the first view`).toBe(200);
		}
		html_identical(ids, MANY_PATH);
		await compare(browser, 'divi-visual-builder-modules', (page, base) => open(page, base, MANY_PATH), { mask: ['#wp-admin-bar-wp-logo'] });
	} finally {
		for (const base of [REF, OURS]) {
			if (ids[base]) await fetch_retry(`${base}/wp-json/wp/v2/pages/${ids[base]}?force=true`, { method: 'DELETE', headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce } });
			if (et_divi[base] !== null) putRawOption(base, 'et_divi', et_divi[base]!);
		}
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
