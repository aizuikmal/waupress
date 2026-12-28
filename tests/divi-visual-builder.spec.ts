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
import { writeFileSync } from 'node:fs';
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

// ---- 13c: the modules' computed settings (et_pb_process_computed_property) ----
// What the app asks admin-ajax.php for while it shows a module whose markup is made on the server: each module's computed
// settings (the Blog's posts, the menus, the gallery, the post sliders' and portfolios' queries, the post navigation, the
// sidebar, the audio and video players, a slide's video, a video slider item's oEmbed, a specialty section's and a row's column
// videos), posted as the app posts them (jQuery's form encoding: the page's conditional tags and current page, the module's
// settings the field depends on), the answers identical. The page they are asked from is a builder page of this test's own
// (its nonce and current page; its builder data, with module items that inherit from their module, compared first); projects
// and a menu are made for the portfolios and the menus (removed after).

const COMPUTED_SLUG = 'bina-vb-computed-1';
const COMPUTED_PATH = `/${COMPUTED_SLUG}/?et_fb=1&PageSpeed=off`;
const COMPUTED_PROJECTS = ['Harbour Lights', 'Paper Garden', 'Night Market'];
// The page: a Text module, a Slider and Pricing Tables (their items take values from their module in the builder data too:
// maybe_inherit_values()), its builder data compared first.
const COMPUTED_CONTENT = [
	wrap(`[et_pb_text ${V}]<p>The computed settings' page.</p>[/et_pb_text]`),
	wrap(`[et_pb_slider ${V}][et_pb_slide heading="First slide" button_text="Read more" button_link="https://example.com/" ${V}]<p>One.</p>[/et_pb_slide][et_pb_slide heading="Second slide" ${V}]<p>Two.</p>[/et_pb_slide][/et_pb_slider]`),
	wrap(`[et_pb_pricing_tables ${V}][et_pb_pricing_table title="Basic" currency="$" per="mo" sum="9" ${V}]+ One site[/et_pb_pricing_table][et_pb_pricing_table title="Pro" currency="$" per="mo" sum="19" featured="on" ${V}]+ Ten sites[/et_pb_pricing_table][/et_pb_pricing_tables]`),
].join('');
// (a path no site has: the players are there, with nothing to play; a host that never resolves: no oEmbed provider is found
// in its page, the same on both sites)
const COMPUTED_VIDEO = '/wp-content/uploads/bina-vb-computed.mp4';
const COMPUTED_REMOTE = 'https://videos.example.invalid/clip';
const COMPUTED_AUDIO = '/wp-content/uploads/bina-vb-computed.mp3';
// The Blog's settings its computed posts depend on, as the app fills them in (its defaults, then the module's own).
const BLOG = {
	use_current_loop: 'off', post_type: 'post', fullwidth: 'on', posts_number: '10', include_categories: '', meta_date: 'M j, Y', show_thumbnail: 'on', show_content: 'off',
	show_more: 'off', show_author: 'on', show_date: 'on', show_categories: 'on', show_comments: 'off', show_excerpt: 'on', use_manual_excerpt: 'on', excerpt_length: '',
	show_pagination: 'on', offset_number: '0', use_overlay: 'off', hover_icon: '', hover_icon_tablet: '', hover_icon_phone: '', header_level: 'h2', __page: '',
};
const POST_SLIDER = { use_current_loop: 'off', posts_number: '', include_categories: '', orderby: 'date_desc', content_source: 'off', use_manual_excerpt: 'on', excerpt_length: '270', offset_number: '0' };
// [module, computed properties (an array, or one as a string), the settings they depend on]
const COMPUTED_CALLS: [string, string[] | string, Record<string, string>][] = [
	['et_pb_blog', ['__posts'], BLOG],
	['et_pb_blog', ['__posts'], { ...BLOG, fullwidth: 'off', posts_number: '2', show_content: 'on', show_comments: 'on', use_overlay: 'on', header_level: 'h3', __page: '2' }],
	['et_pb_blog', '__posts', { ...BLOG, posts_number: '1', offset_number: '1', show_thumbnail: 'off', show_excerpt: 'off', show_more: 'on', show_pagination: 'off', meta_date: 'Y-m-d' }],
	['et_pb_menu', ['__menu'], { menu_id: '{{menu}}', submenu_direction: 'downwards' }],
	['et_pb_menu', ['__menu'], { menu_id: '', submenu_direction: 'upwards' }],
	['et_pb_fullwidth_menu', ['__menu'], { menu_id: '{{menu}}', submenu_direction: 'downwards' }],
	['et_pb_gallery', ['__gallery'], { gallery_ids: '32,36', gallery_orderby: '', gallery_captions: '', fullwidth: 'off', orientation: 'landscape', show_pagination: 'on' }],
	['et_pb_gallery', ['__gallery'], { gallery_ids: '36,32', gallery_orderby: '', gallery_captions: '', fullwidth: 'on', orientation: 'portrait', show_pagination: 'on' }],
	['et_pb_post_slider', ['__posts'], { ...POST_SLIDER, posts_number: '3' }],
	['et_pb_fullwidth_post_slider', ['__posts'], { ...POST_SLIDER, posts_number: '2', orderby: 'title_asc', offset_number: '1' }],
	['et_pb_portfolio', ['__projects'], { posts_number: '10', include_categories: '', fullwidth: 'on', __page: '' }],
	['et_pb_portfolio', ['__projects'], { posts_number: '2', include_categories: '', fullwidth: 'off', __page: '2' }],
	['et_pb_fullwidth_portfolio', ['__projects'], { posts_number: '', include_categories: '' }],
	['et_pb_filterable_portfolio', ['__project_terms', '__projects'], { show_pagination: 'on', posts_number: '10', include_categories: '', fullwidth: 'on' }],
	['et_pb_post_nav', ['__posts_navigation'], { in_same_term: 'off', taxonomy_name: '', prev_text: '', next_text: '' }],
	['et_pb_post_nav', ['__posts_navigation'], { in_same_term: 'off', taxonomy_name: '', prev_text: '%title (%date)', next_text: 'Next: %title' }],
	['et_pb_sidebar', ['__sidebars'], { area: '' }],
	['et_pb_sidebar', ['__sidebars'], { area: 'sidebar-2' }],
	['et_pb_audio', ['__audio'], { audio: COMPUTED_AUDIO }],
	['et_pb_video', ['__video', '__video_cover_src'], { src: COMPUTED_VIDEO, src_webm: '', image_src: LOGO }],
	['et_pb_slide', ['__video_embed'], { video_url: COMPUTED_REMOTE }],
	['et_pb_video_slider_item', ['__oembed_thumbnail', '__is_oembed', '__get_oembed'], { src: `${COMPUTED_REMOTE}.mp4`, image_src: LOGO }],
	['et_pb_section', ['__video_background_1'], { background_video_mp4_1: COMPUTED_VIDEO, background_video_webm_1: '', background_video_width_1: '640', background_video_height_1: '360' }],
	['et_pb_row', ['__video_background_2'], { background_video_mp4_2: COMPUTED_VIDEO, background_video_webm_2: '', background_video_width_2: '', background_video_height_2: '' }],
	// (nothing to compute: no such field, or a field the module does not have)
	['et_pb_text', ['__posts'], {}],
];

// jQuery.param() of the app's ajax data (PHP reads it back as arrays): objects as [key], arrays as [index] (or [] for a plain
// value), booleans as true/false, null as ''.
function computed_param(data: Record<string, unknown>): URLSearchParams {
	const out = new URLSearchParams();
	const add = (prefix: string, v: unknown) => {
		if (Array.isArray(v)) v.forEach((x, i) => add(`${prefix}[${x !== null && typeof x === 'object' ? i : ''}]`, x));
		else if (v !== null && typeof v === 'object') for (const [k, x] of Object.entries(v)) add(`${prefix}[${k}]`, x);
		else out.append(prefix, v === null || v === undefined ? '' : String(v));
	};
	for (const [k, v] of Object.entries(data)) add(k, v);
	return out;
}

test('Divi: the modules\' computed settings in the Visual Builder (et_pb_process_computed_property)', async () => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const sessions = { [REF]: await session(REF), [OURS]: await session(OURS) };
	const et_divi = { [REF]: getRawOption(REF, 'et_divi'), [OURS]: getRawOption(OURS, 'et_divi') };
	const ids: Record<string, number> = {};
	const made: Record<string, { type: string; id: number }[]> = { [REF]: [], [OURS]: [] };
	const rest = async (base: string, method: string, path: string, data?: unknown) => ((await (await fetch_retry(`${base}/wp-json${path}`, {
		method, headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce, ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) },
		body: data === undefined ? undefined : JSON.stringify(data),
	})).json()) as { id: number }).id;
	try {
		const menus: Record<string, number> = {};
		for (const base of [REF, OURS]) {
			// (the projects a run stopped part-way left behind: removed first)
			const left = (await (await fetch_retry(`${base}/wp-json/wp/v2/project?status=any&per_page=100&_fields=id,title`, { headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce } })).json()) as { id: number; title: { rendered: string } }[];
			for (const project of Array.isArray(left) ? left.filter(p => COMPUTED_PROJECTS.includes(p.title.rendered)) : []) {
				await fetch_retry(`${base}/wp-json/wp/v2/project/${project.id}?force=true`, { method: 'DELETE', headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce } });
			}
			for (const [i, title] of COMPUTED_PROJECTS.entries()) {
				made[base].push({ type: 'project', id: await rest(base, 'POST', '/wp/v2/project', { title, content: `<p>${title}.</p>`, status: 'publish', date_gmt: `2026-11-0${i + 1}T10:00:00` }) });
			}
			menus[base] = await rest(base, 'POST', '/wp/v2/menus', { name: `${COMPUTED_SLUG} menu` });
			made[base].push({ type: 'menus', id: menus[base] });
			const item = await rest(base, 'POST', '/wp/v2/menu-items', { menus: menus[base], title: 'A link', url: 'https://example.com/', status: 'publish', menu_order: 1 });
			made[base].push({ type: 'menu-items', id: item });
			made[base].push({ type: 'menu-items', id: await rest(base, 'POST', '/wp/v2/menu-items', { menus: menus[base], title: 'A sub link', url: 'https://example.com/sub', parent: item, status: 'publish', menu_order: 2 }) });
			// (made empty, its content written after: REST would render it for its answer before it is a builder page)
			ids[base] = await rest(base, 'POST', '/wp/v2/pages', { title: COMPUTED_SLUG, slug: COMPUTED_SLUG, content: '', status: 'publish', date_gmt: '2026-12-01T10:00:00' });
			sql(base, `UPDATE wp_posts SET post_content = '${COMPUTED_CONTENT.replace(/'/g, "''")}' WHERE ID = ${ids[base]}`);
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${ids[base]}, '_et_pb_use_builder', 'on')`);
			const first = await fetch_retry(base + COMPUTED_PATH, { headers: { cookie: sessions[base].cookie } });
			expect(first.status, `${base}: the first view`).toBe(200);
		}
		// The page in the Visual Builder: its HTML (the builder data in ETBuilderBackendDynamic) identical.
		html_identical(ids, COMPUTED_PATH);
		const answers: Record<string, string[]> = { [REF]: [], [OURS]: [] };
		for (const base of [REF, OURS]) {
			const html = await (await fetch_retry(base + COMPUTED_PATH, { headers: { cookie: sessions[base].cookie } })).text();
			const json = html.match(/var ETBuilderBackendDynamic = (\{.*\});\n/)?.[1];
			expect(json, `${base}: ETBuilderBackendDynamic`).toBeTruthy();
			const d = JSON.parse(json!) as { nonces: Record<string, string>; conditionalTags: unknown; currentPage: unknown; postType: string; requestType: string };
			for (const [module_type, computed_property, depends_on] of COMPUTED_CALLS) {
				const body = computed_param({
					action: 'et_pb_process_computed_property', et_pb_process_computed_property_nonce: d.nonces.computedProperty, conditional_tags: d.conditionalTags,
					current_page: d.currentPage, post_type: d.postType, request_type: d.requestType, computed_property, module_type,
					depends_on: Object.fromEntries(Object.entries(depends_on).map(([k, v]) => [k, v.replace('{{menu}}', String(menus[base]))])),
				});
				// (ours names what stops it when asked: src/index.ts)
				const res = await fetch_retry(`${base}/wp-admin/admin-ajax.php`, { method: 'POST', body, headers: { cookie: sessions[base].cookie, ...(base === OURS ? { 'x-wau-not-ported': 'list' } : {}) } });
				answers[base].push(`${res.status} ${await res.text()}`);
			}
		}
		// What differs per site and is not a difference: the hosts, the ids this test made (numbered), the page's id, the posts'
		// dates and last-modified times (other specs edit posts on each site at their own moment), a password form's random id.
		const n = (base: string) => answers[base].map(a => {
			let out = a.replace(/("post_(?:date|modified)(?:_gmt)?":")[^"]*"/g, '$1TIME"').replace(/pwbox-\d+/g, 'pwbox-N').replaceAll(base.replace(/^https?:\/\//, ''), 'SITE').replaceAll(JSON.stringify(base.replace(/^https?:\/\//, '')).slice(1, -1).replaceAll('/', '\\/'), 'SITE');
			// (not the menu's term id, which the answers do not show)
			for (const [i, m] of [{ type: 'page', id: ids[base] }, ...made[base].filter(m => m.type !== 'menus')].entries()) out = out.replace(new RegExp(`(?<![\\w.])${m.id}(?![\\w]|\\.\\d)`, 'g'), `#${i}`);
			return out;
		});
		const [ours, ref] = [n(OURS), n(REF)];
		for (const [i, [module_type, computed_property]] of COMPUTED_CALLS.entries()) {
			if (ours[i] !== ref[i]) writeFileSync(`tests/out/divi-vb-computed-${i}.json`, JSON.stringify({ module_type, computed_property, ref: ref[i], ours: ours[i] }, null, 1));
		}
		expect(ours.map((a, i) => `${COMPUTED_CALLS[i][0]} ${COMPUTED_CALLS[i][1]}: ${a}`)).toEqual(ref.map((a, i) => `${COMPUTED_CALLS[i][0]} ${COMPUTED_CALLS[i][1]}: ${a}`));
	} finally {
		for (const base of [REF, OURS]) {
			if (ids[base]) await fetch_retry(`${base}/wp-json/wp/v2/pages/${ids[base]}?force=true`, { method: 'DELETE', headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce } });
			for (const m of made[base]) await fetch_retry(`${base}/wp-json/wp/v2/${m.type}/${m.id}?force=true`, { method: 'DELETE', headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce } });
			if (et_divi[base] !== null) putRawOption(base, 'et_divi', et_divi[base]!);
		}
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
