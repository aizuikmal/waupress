// Feature 10h1: Divi → the Visual Builder opened on a builder page (/<page>/?et_fb=1&PageSpeed=off, as the toolbar's "Enable
// Visual Builder" link opens it), side by side with the reference: the page's HTML identical (tools/htmldiff.ts --login --brand,
// and what is per request normalised below), the et-cache helper and definition files it links identical, and the screen once
// the app has booted. The page is this test's own (made on both sites over REST, removed after); et_divi is put back (the first
// view turns the product tour off for the user, as Divi does on GET). Ipsum is put back.
// Feature 10h2: the Text module's content edited and saved as the app saves it (et_fb_ajax_save with the builder data), the answer,
// the page's post_content and the page (logged out, second view: screen and HTML) identical on both sites.
// Feature 10h3: the Visual Builder on a page of several module types (cases from tests/bina-modules.spec.ts: child modules, icons,
// a fullwidth section): its HTML (the shortcode object in ETBuilderBackendDynamic) and the screen once the app has mounted.
// Feature 13: the Visual Builder on a page of many settings, its modules rendered and the page saved (see the last test).
import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { compare, OURS, REF } from './compare';
import { login } from './login';
import { d1, getRawOption, putRawOption, sql, wpcli } from './sites';

test.setTimeout(600_000);
test.use({ actionTimeout: 30_000, navigationTimeout: 90_000 });

const SLUG = 'bina-vb-text-1';
const V = '_builder_version="4.27.6" _module_preset="default"';
const CONTENT = `[et_pb_section fb_built="1" ${V}][et_pb_row ${V}][et_pb_column type="4_4" ${V}][et_pb_text ${V}]<p>Hello <strong>BINA</strong> builder.</p>[/et_pb_text][/et_pb_column][/et_pb_row][/et_pb_section]`;
const PATH = `/${SLUG}/?et_fb=1&PageSpeed=off`;

type Session = { cookie: string; nonce: string };
async function session(base: string): Promise<Session> {
	const login = () => fetch(`${base}/wp-login.php`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ log: 'admin', pwd: 'admin', testcookie: '1' }), headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	let res = await login();
	if (res.headers.get('location')?.includes('et_onboarding')) res = await login();
	const cookie = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
	await fetch(`${base}/wp-admin/themes.php?activated=true`, { headers: { cookie } }); // Divi's one-time migrations (see divi-customizer.spec)
	return { cookie, nonce: await (await fetch(`${base}/wp-admin/admin-ajax.php?action=rest-nonce`, { headers: { cookie } })).text() };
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
	const html = await (await fetch(base + PATH, { headers: { cookie: s.cookie } })).text();
	const out: Record<string, string> = {};
	for (const prefix of ['helpers', 'definitions']) {
		const src = html.match(new RegExp(`src="([^"]*/wp-content/et-cache/[\\w-]+/${prefix}-page-\\d+\\.js)`))?.[1];
		expect(src, `${base}: the ${prefix} file`).toBeTruthy();
		const host = base.replace(/^https?:\/\//, '');
		out[prefix] = (await (await fetch(src!.replaceAll('&#038;', '&'))).text()).replaceAll(`\\/\\/${host}`, 'HOST');
	}
	return out;
}

async function open(page: Page, base: string, path = PATH) {
	await login(page, base);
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
			const res = await fetch(`${base}/wp-json/wp/v2/pages`, {
				method: 'POST', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce, 'Content-Type': 'application/json' },
				body: JSON.stringify({ title: SLUG, slug: SLUG, content: CONTENT, status: 'publish', date_gmt: '2026-12-01T10:00:00' }),
			});
			ids[base] = ((await res.json()) as { id: number }).id;
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${ids[base]}, '_et_pb_use_builder', 'on')`);
			// The first view: Divi turns the product tour off for the user and writes its cached files (on GET).
			const first = await fetch(base + PATH, { headers: { cookie: s.cookie } });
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
			if (ids[base]) await fetch(`${base}/wp-json/wp/v2/pages/${ids[base]}?force=true`, { method: 'DELETE', headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce } });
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
			const res = await fetch(`${base}/wp-json/wp/v2/pages`, {
				method: 'POST', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce, 'Content-Type': 'application/json' },
				body: JSON.stringify({ title: SAVE_SLUG, slug: SAVE_SLUG, content: CONTENT, status: 'publish', date_gmt: '2026-12-01T10:00:00' }),
			});
			ids[base] = ((await res.json()) as { id: number }).id;
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${ids[base]}, '_et_pb_use_builder', 'on')`);
			// The app's save nonce, from the page it opens on (ETBuilderBackendDynamic.nonces.renderSave).
			const html = await (await fetch(base + SAVE_PATH, { headers: { cookie: s.cookie } })).text();
			const nonce = html.match(/"renderSave":"([0-9a-f]{10})"/)?.[1];
			expect(nonce, `${base}: the save nonce`).toBeTruthy();
			const body = new URLSearchParams({ action: 'et_fb_ajax_save', et_fb_save_nonce: nonce!, post_id: String(ids[base]), 'options[status]': 'publish', modules: JSON.stringify(EDITED), layout_type: '' });
			const saved = await fetch(`${base}/wp-admin/admin-ajax.php`, { method: 'POST', body, headers: { cookie: s.cookie } });
			answers[base] = await saved.json();
		}
		expect(answers[OURS], 'the save answer').toEqual(answers[REF]);
		expect((answers[REF] as { success: boolean }).success, 'the reference saved').toBe(true);
		expect(post_content(OURS, ids[OURS]), 'the saved post_content').toBe(post_content(REF, ids[REF]));
		// The page on the site: viewed once (Divi's caches), then compared.
		for (const base of [REF, OURS]) await fetch(`${base}/${SAVE_SLUG}/`);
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
			if (ids[base]) await fetch(`${base}/wp-json/wp/v2/pages/${ids[base]}?force=true`, { method: 'DELETE', headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce } });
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
			const res = await fetch(`${base}/wp-json/wp/v2/pages`, {
				method: 'POST', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce, 'Content-Type': 'application/json' },
				body: JSON.stringify({ title: MANY_SLUG, slug: MANY_SLUG, content: MANY, status: 'publish', date_gmt: '2026-12-01T10:00:00' }),
			});
			ids[base] = ((await res.json()) as { id: number }).id;
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${ids[base]}, '_et_pb_use_builder', 'on')`);
			const first = await fetch(base + MANY_PATH, { headers: { cookie: s.cookie } });
			expect(first.status, `${base}: the first view`).toBe(200);
		}
		html_identical(ids, MANY_PATH);
		await compare(browser, 'divi-visual-builder-modules', (page, base) => open(page, base, MANY_PATH), { mask: ['#wp-admin-bar-wp-logo'] });
	} finally {
		for (const base of [REF, OURS]) {
			if (ids[base]) await fetch(`${base}/wp-json/wp/v2/pages/${ids[base]}?force=true`, { method: 'DELETE', headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce } });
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
	// (limited to categories: News, with its child Updates; Reviews less Updates)
	['et_pb_post_slider', ['__posts'], { ...POST_SLIDER, posts_number: '2', include_categories: '2' }],
	['et_pb_fullwidth_post_slider', ['__posts'], { ...POST_SLIDER, posts_number: '3', include_categories: '3,-4', orderby: 'date_asc' }],
	['et_pb_portfolio', ['__projects'], { posts_number: '10', include_categories: '{{project_category}}', fullwidth: 'on', __page: '' }],
	['et_pb_fullwidth_portfolio', ['__projects'], { posts_number: '', include_categories: '{{project_category}}' }],
	['et_pb_filterable_portfolio', ['__project_terms', '__projects'], { show_pagination: 'on', posts_number: '10', include_categories: '{{project_category}}', fullwidth: 'on' }],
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

// ---- 13: the Visual Builder on a page of many settings ----
// A page of non-default settings (fonts, tablet / phone spacing, borders, box shadows, a gradient with a global color, a
// parallax image, a video background, filters, a transform, sticky, scroll effects, an animation, a preset, dynamic content,
// a module saved by an older Divi that is migrated, hover values, one with a global color): (1) the Visual Builder on it, its
// HTML (the shortcode object) and the screen once the app has mounted; (2) each module rendered through
// et_fb_ajax_render_shortcode as the app sends it (its builder data as jQuery posts it): the answers; (3) the page saved through
// et_fb_ajax_save from its builder data with a change: the answer, post_content, the post's meta, then the page on the site
// (screen and HTML). The Button preset of tests/bina-modules.spec.ts is the sites' for the test (put back after).

const SETTINGS_SLUG = 'bina-vb-settings-1';
const SETTINGS_PATH = `/${SETTINGS_SLUG}/?et_fb=1&PageSpeed=off`;
// global_colors_info as the builder saves it: the settings holding Divi's own primary color (the Customizer's: no saved colors).
const GCI = (...names: string[]) => `global_colors_info="{%22gcid-primary-color%22:%91${names.map(n => `%22${n}%22`).join(',')}%93}"`;
// (a path no site has: the video element is there, with nothing to play)
const VIDEO = '/wp-content/uploads/bina-vb-settings.mp4';
// post_title and site_tagline, as @ET-DC@ values (base64 JSON)
const DC_TITLE = '@ET-DC@eyJkeW5hbWljIjp0cnVlLCJjb250ZW50IjoicG9zdF90aXRsZSIsInNldHRpbmdzIjp7ImJlZm9yZSI6IlRpdGxlOiAiLCJhZnRlciI6IiJ9fQ==@';
const DC_TAGLINE = '@ET-DC@eyJkeW5hbWljIjp0cnVlLCJjb250ZW50Ijoic2l0ZV90YWdsaW5lIiwic2V0dGluZ3MiOnt9fQ==@';
const SETTINGS = [
	`[et_pb_section fb_built="1" use_background_color_gradient="on" background_color_gradient_stops="gcid-primary-color 0%|#29c4a9 100%" background_color_gradient_direction="135deg" custom_padding="60px||60px||true|false" custom_padding_tablet="40px||40px||true|false" custom_padding_phone="20px||20px||true|false" custom_padding_last_edited="on|phone" ${GCI('background_color_gradient_stops')} ${V}]`,
	`[et_pb_row use_custom_gutter="on" gutter_width="2" box_shadow_style="preset2" box_shadow_color="rgba(0,0,0,0.4)" background_color="#ffffff" width="90%" width_tablet="95%" width_phone="100%" width_last_edited="on|phone" ${V}]`,
	`[et_pb_column type="1_2" ${V}]`,
	`[et_pb_text text_font="Roboto|700|||||||" text_font_size="18px" text_font_size_tablet="16px" text_font_size_phone="14px" text_font_size_last_edited="on|phone" text_text_color="gcid-primary-color" text_text_color__hover="#e02b20" text_text_color__hover_enabled="on|hover" header_font="Georgia||||||||" header_text_color="#0b1f3a" border_radii="on|10px|10px|10px|10px" border_width_all="2px" border_color_all="#0b1f3a" border_color_all__hover="gcid-primary-color" border_color_all__hover_enabled="on|hover" filter_hue_rotate="30deg" filter_saturate="150%" transform_rotate="0deg|0deg|3deg" transform_scale="102%|102%" animation_style="fade" animation_duration="1200ms" custom_margin="||30px||false|false" ${GCI('text_text_color', 'border_color_all__hover')} ${V}]<h2>Many settings</h2><p>Fonts, borders, filters, a transform and an animation.</p>[/et_pb_text]`,
	`[et_pb_button button_url="https://example.com/" button_text="Preset and hover" custom_button="on" button_text_color="#ffffff" button_bg_color="#0b1f3a" button_bg_color__hover="gcid-primary-color" button_bg_color__hover_enabled="on|hover" button_border_radius="20px" button_text_size="18px" button_text_size_tablet="16px" button_text_size_last_edited="on|tablet" ${GCI('button_bg_color__hover')} _builder_version="4.27.6" _module_preset="bina-preset-1"][/et_pb_button]`,
	`[/et_pb_column][et_pb_column type="1_2" ${V}]`,
	`[et_pb_image src="${LOGO}" alt="Sticky logo" sticky_position="top" sticky_offset_top="40px" filter_saturate="50%" filter_saturate__sticky="100%" filter_saturate__sticky_enabled="on|sticky" box_shadow_style="preset1" ${V}][/et_pb_image]`,
	`[et_pb_blurb title="On scroll" use_icon="on" font_icon="&#xe00a;||divi||400" icon_color="#e02b20" background_color="#ffffff" background_color__hover="#ececec" background__hover_enabled="on|hover" scroll_vertical_motion_enable="on" scroll_vertical_motion="10|30|70|90|2||-2" scroll_fade_enable="on" ${V}]<p>Moves and fades as the page scrolls.</p>[/et_pb_blurb]`,
	`[et_pb_heading title="${DC_TITLE}" _dynamic_attributes="title" positioning="relative" vertical_offset="10px" horizontal_offset="5px" ${V}][/et_pb_heading]`,
	`[/et_pb_column][/et_pb_row][/et_pb_section]`,
	`[et_pb_section fb_built="1" background_image="${LOGO}" parallax="on" parallax_method="on" ${V}][et_pb_row ${V}][et_pb_column type="4_4" ${V}]`,
	`[et_pb_text background_video_mp4="${VIDEO}" background_video_width="640" background_video_height="360" ${V}]<p>A video background.</p>[/et_pb_text]`,
	`[et_pb_text ${V}]${DC_TAGLINE}[/et_pb_text]`,
	`[et_pb_text _builder_version="4.15" use_background_color_gradient="on" background_color_gradient_start="#2b87da" background_color_gradient_end="#29c4a9" _module_preset="default"]<p>Saved by Divi 4.15: its gradient is migrated.</p>[/et_pb_text]`,
	`[/et_pb_column][/et_pb_row][/et_pb_section]`,
].join('');

// The Button preset (tests/bina-modules.spec.ts's), as Divi stores it (PHP's serialize() of stdClass objects).
const SETTINGS_PRESETS = { et_pb_button: { default: '_initial', presets: { 'bina-preset-1': { name: 'BINA preset', created: 1766000000000, updated: 1766000000000, version: '4.27.6', settings: { button_alignment: 'right' } } } } };
const php_serialize = (v: unknown): string => {
	if (typeof v === 'number') return `i:${v};`;
	if (typeof v === 'string') return `s:${Buffer.byteLength(v)}:"${v}";`;
	const entries = Object.entries(v as Record<string, unknown>);
	return `O:8:"stdClass":${entries.length}:{${entries.map(([k, x]) => php_serialize(k) + php_serialize(x)).join('')}}`;
};
const PRESET_OPTION = 'et_divi_builder_global_presets_ng';
const set_option_row = (base: string, name: string, value: string | null) => {
	sql(base, `DELETE FROM wp_options WHERE option_name = '${name}'`);
	if (value !== null) sql(base, `INSERT INTO wp_options (option_name, option_value, autoload) VALUES ('${name}', '${value.replace(/'/g, "''")}', 'off')`);
};

// ETBuilderBackendDynamic as a page prints it (wp_localize_script).
type Dynamic = { shortcode_object: BuilderItem[]; nonces: Record<string, string>; conditionalTags: unknown; currentPage: unknown; postType: string };
type BuilderItem = { type: string; attrs: Record<string, unknown>; content: unknown; [key: string]: unknown };
async function backend_dynamic(base: string, s: Session, path: string): Promise<Dynamic> {
	const html = await (await fetch(base + path, { headers: { cookie: s.cookie } })).text();
	const json = html.match(/var ETBuilderBackendDynamic = (\{.*\});\n/)?.[1];
	expect(json, `${base}: ETBuilderBackendDynamic`).toBeTruthy();
	return JSON.parse(json!) as Dynamic;
}
// jQuery.param() of the app's ajax data (PHP reads it back as arrays): objects as [key], arrays as [index] (or [] for a plain
// value), booleans as true/false, null as ''.
function jq_param(data: Record<string, unknown>): URLSearchParams {
	const out = new URLSearchParams();
	const add = (prefix: string, v: unknown) => {
		if (Array.isArray(v)) v.forEach((x, i) => add(`${prefix}[${x !== null && typeof x === 'object' ? i : ''}]`, x));
		else if (v !== null && typeof v === 'object') for (const [k, x] of Object.entries(v)) add(`${prefix}[${k}]`, x);
		else out.append(prefix, v === null || v === undefined ? '' : String(v));
	};
	for (const [k, v] of Object.entries(data)) add(k, v);
	return out;
}
// The post's meta on a site, sorted (what differs per site taken out: the edit lock).
const post_meta = (base: string, id: number): [string, string][] => (base === REF
	? Object.entries(JSON.parse(wpcli('eval', `echo json_encode(get_post_meta(${id}));`)) as Record<string, string[]>).flatMap(([k, vs]) => vs.map(v => [k, v] as [string, string]))
	: d1(`SELECT meta_key, meta_value FROM wp_postmeta WHERE post_id = ${id}`).map(r => [String(r.meta_key), String(r.meta_value)] as [string, string]))
	.filter(([k]) => k !== '_edit_lock').sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1));
// The modules of each column of a shortcode object (what the app renders through et_fb_ajax_render_shortcode).
const modules_of = (items: BuilderItem[]): BuilderItem[] => items.flatMap(item => (item.type.includes('_section') || item.type.includes('_row') || item.type.includes('_column')
	? (Array.isArray(item.content) ? modules_of(item.content as BuilderItem[]) : []) : [item]));
// While porting: a part that differs, written whole (tests/out/divi-vb-settings-<name>.json, both sites).
function same(name: string, ours: unknown, ref: unknown, ids: number[]) {
	const n = (v: unknown) => normalise(JSON.stringify(v), ids);
	if (n(ours) !== n(ref)) writeFileSync(`tests/out/divi-vb-settings-${name}.json`, JSON.stringify({ ref, ours }, null, 1));
	expect(n(ours), name).toBe(n(ref));
}

// This test's pages, removed in the database (a REST delete renders the page first, for its `previous`): a page a run stopped
// part-way left behind too, before the test (its slug would be taken).
const remove_settings_pages = (base: string) => {
	const pages = `SELECT ID FROM (SELECT ID FROM wp_posts WHERE post_name LIKE '${SETTINGS_SLUG.slice(0, -1)}%' AND post_type = 'page') AS pages`;
	const posts = `SELECT ID FROM (SELECT ID FROM wp_posts WHERE ID IN (${pages}) OR post_parent IN (${pages})) AS posts`; // (its revisions too)
	for (const q of [`DELETE FROM wp_postmeta WHERE post_id IN (${posts})`, `DELETE FROM wp_posts WHERE post_parent IN (${pages})`, `DELETE FROM wp_posts WHERE ID IN (${pages})`]) sql(base, q);
};

test('Divi: the Visual Builder on a page of many settings (open, render, save)', async ({ browser }) => {
	for (const base of [REF, OURS]) remove_settings_pages(base);
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const sessions = { [REF]: await session(REF), [OURS]: await session(OURS) };
	const et_divi = { [REF]: getRawOption(REF, 'et_divi'), [OURS]: getRawOption(OURS, 'et_divi') };
	const presets = { [REF]: getRawOption(REF, PRESET_OPTION), [OURS]: getRawOption(OURS, PRESET_OPTION) };
	const ids: Record<string, number> = {};
	try {
		for (const base of [REF, OURS]) {
			set_option_row(base, PRESET_OPTION, php_serialize(SETTINGS_PRESETS));
			const s = sessions[base];
			// (made empty, its content written after: REST would render it for its answer before it is a builder page)
			const res = await fetch(`${base}/wp-json/wp/v2/pages`, {
				method: 'POST', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce, 'Content-Type': 'application/json' },
				body: JSON.stringify({ title: SETTINGS_SLUG, slug: SETTINGS_SLUG, content: '', status: 'publish', date_gmt: '2026-12-01T10:00:00' }),
			});
			ids[base] = ((await res.json()) as { id: number }).id;
			sql(base, `UPDATE wp_posts SET post_content = '${SETTINGS.replace(/'/g, "''")}' WHERE ID = ${ids[base]}`);
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${ids[base]}, '_et_pb_use_builder', 'on')`);
			const first = await fetch(base + SETTINGS_PATH, { headers: { cookie: s.cookie } });
			// (ours names what stops it when asked: src/index.ts)
			const why = first.status === 200 ? '' : (await (await fetch(base + SETTINGS_PATH, { headers: { cookie: s.cookie, 'x-wau-not-ported': 'list' } })).text()).replace(/^[\s\S]*<!-- wau-not-ported (.*) -->\s*$/, '$1').slice(0, 2000);
			expect(first.status, `${base}: the first view ${why}`).toBe(200);
		}
		const all_ids = Object.values(ids);
		// 1. The Visual Builder: the shortcode object, the page's HTML, the screen.
		const dynamic = { [REF]: await backend_dynamic(REF, sessions[REF], SETTINGS_PATH), [OURS]: await backend_dynamic(OURS, sessions[OURS], SETTINGS_PATH) };
		same('shortcode-object', dynamic[OURS].shortcode_object, dynamic[REF].shortcode_object, all_ids);
		// (the rest of ETBuilderBackendDynamic, each site's URL as SITE, the nonces in its URLs as NONCE)
		const rest = (base: string) => JSON.parse(JSON.stringify({ ...dynamic[base], shortcode_object: undefined }).replaceAll(base.replace(/^https?:\/\//, ''), 'SITE').replace(/(nonce=)[0-9a-f]{10}/g, '$1NONCE')) as unknown;
		same('dynamic', rest(OURS), rest(REF), all_ids);
		html_identical(ids, SETTINGS_PATH);
		// 2. Each module rendered as the app renders it (et_fb_ajax_render_shortcode): the answers.
		const answers: Record<string, unknown[]> = { [REF]: [], [OURS]: [] };
		for (const base of [REF, OURS]) {
			const d = dynamic[base];
			for (const module of modules_of(d.shortcode_object)) {
				const body = jq_param({
					action: 'et_fb_ajax_render_shortcode', et_pb_render_shortcode_nonce: d.nonces.renderShortcode, et_fb_module_index: 'default',
					options: { conditional_tags: d.conditionalTags, current_page: d.currentPage, post_type: d.postType },
					object: [{ type: module.type, content: module.content, attrs: module.attrs, raw_child_content: module.raw_child_content ?? '' }],
				});
				const res = await fetch(`${base}/wp-admin/admin-ajax.php`, { method: 'POST', body, headers: { cookie: sessions[base].cookie } });
				answers[base].push(await res.text());
			}
		}
		same('render', answers[OURS], answers[REF], all_ids);
		// The app's other calls on this page: the video background's markup (et_pb_process_computed_property) and the dynamic
		// content it shows (et_builder_resolve_post_content).
		const calls: Record<string, unknown[]> = { [REF]: [], [OURS]: [] };
		for (const base of [REF, OURS]) {
			const d = dynamic[base] as Dynamic & { requestType: string };
			const video = modules_of(d.shortcode_object).find(m => m.attrs.background_video_mp4)!;
			const bodies = [jq_param({
				action: 'et_pb_process_computed_property', et_pb_process_computed_property_nonce: d.nonces.computedProperty, conditional_tags: d.conditionalTags,
				current_page: d.currentPage, post_type: d.postType, request_type: d.requestType, computed_property: ['__video_background'], module_type: video.type,
				depends_on: Object.fromEntries(Object.entries(video.attrs).filter(([k]) => k.startsWith('background_video_'))),
			}), jq_param({
				action: 'et_builder_resolve_post_content', nonce: d.nonces.resolvePostContent, post_id: ids[base], groups: {
					'dynamic:a:1': { group: 'dynamic', field: 'post_title', settings: { before: 'Title: ', after: '' }, attribute: 'title' },
					'dynamic:b:2': { group: 'dynamic', field: 'site_tagline', settings: {}, attribute: 'content' },
				},
			})];
			for (const body of bodies) calls[base].push(await (await fetch(`${base}/wp-admin/admin-ajax.php`, { method: 'POST', body, headers: { cookie: sessions[base].cookie } })).text());
		}
		same('calls', calls[OURS], calls[REF], all_ids);
		// The screen once the app has mounted (it makes those calls itself).
		await compare(browser, 'divi-visual-builder-settings', (page, base) => open(page, base, SETTINGS_PATH), { mask: ['#wp-admin-bar-wp-logo'] });
		// 3. Saved from its builder data, the first Text module's content and its phone font size changed (et_fb_ajax_save).
		const saves: Record<string, unknown> = {};
		for (const base of [REF, OURS]) {
			const d = dynamic[base];
			const modules = JSON.parse(JSON.stringify(d.shortcode_object)) as BuilderItem[];
			const text = modules_of(modules).find(m => m.type === 'et_pb_text')!;
			text.content = '<h2>Saved</h2><p>Edited <em>in the Visual Builder</em>.</p>';
			text.attrs.text_font_size_phone = '13px';
			const body = jq_param({
				action: 'et_fb_ajax_save', et_fb_save_nonce: d.nonces.renderSave, post_id: ids[base], layout_type: '', et_post_type: d.postType,
				options: { conditional_tags: d.conditionalTags, current_page: d.currentPage, post_type: d.postType, status: 'publish', return_rendered_content: 'false' },
				modules: JSON.stringify(modules), unsyncedGlobalSettings: 'none', et_builder_version: 'VB|Divi|4.27.6',
			});
			const res = await fetch(`${base}/wp-admin/admin-ajax.php`, { method: 'POST', body, headers: { cookie: sessions[base].cookie } });
			saves[base] = await res.text();
		}
		same('save', saves[OURS], saves[REF], all_ids);
		expect(post_content(OURS, ids[OURS]), 'the saved post_content').toBe(post_content(REF, ids[REF]));
		same('meta', post_meta(OURS, ids[OURS]), post_meta(REF, ids[REF]), all_ids);
		// The saved page on the site: viewed once (Divi's caches), then compared.
		for (const base of [REF, OURS]) await fetch(`${base}/${SETTINGS_SLUG}/`);
		await compare(browser, 'divi-visual-builder-settings-saved', async (page, base) => {
			for (let i = 0; i < 2; i++) { await page.goto(`${base}/${SETTINGS_SLUG}/`); await page.waitForLoadState('load'); }
			await page.evaluate('document.fonts.ready');
			await page.waitForTimeout(600);
		});
		const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', `/${SETTINGS_SLUG}/`, '--all'], { encoding: 'utf8', maxBuffer: 1 << 28 });
		if (!out.startsWith('identical:')) {
			const lines = (sign: string) => out.split('\n').filter(l => l.startsWith(sign) && !l.startsWith(sign.repeat(3))).map(l => normalise(l.slice(1), all_ids));
			expect(lines('+'), out.slice(0, 20_000)).toEqual(lines('-'));
		}
	} finally {
		for (const base of [REF, OURS]) {
			remove_settings_pages(base);
			if (et_divi[base] !== null) putRawOption(base, 'et_divi', et_divi[base]!);
			set_option_row(base, PRESET_OPTION, presets[base]);
		}
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});

test('Divi: the modules\' computed settings in the Visual Builder (et_pb_process_computed_property)', async () => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const sessions = { [REF]: await session(REF), [OURS]: await session(OURS) };
	const et_divi = { [REF]: getRawOption(REF, 'et_divi'), [OURS]: getRawOption(OURS, 'et_divi') };
	const ids: Record<string, number> = {};
	const made: Record<string, { type: string; id: number }[]> = { [REF]: [], [OURS]: [] };
	const rest = async (base: string, method: string, path: string, data?: unknown) => ((await (await fetch(`${base}/wp-json${path}`, {
		method, headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce, ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) },
		body: data === undefined ? undefined : JSON.stringify(data),
	})).json()) as { id: number }).id;
	try {
		const menus: Record<string, number> = {};
		const project_categories: Record<string, number> = {};
		for (const base of [REF, OURS]) {
			// (the projects a run stopped part-way left behind: removed first)
			const left = (await (await fetch(`${base}/wp-json/wp/v2/project?status=any&per_page=100&_fields=id,title`, { headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce } })).json()) as { id: number; title: { rendered: string } }[];
			for (const project of Array.isArray(left) ? left.filter(p => COMPUTED_PROJECTS.includes(p.title.rendered)) : []) {
				await fetch(`${base}/wp-json/wp/v2/project/${project.id}?force=true`, { method: 'DELETE', headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce } });
			}
			// A project category the first two projects are in (the portfolios limited to it).
			project_categories[base] = await rest(base, 'POST', '/wp/v2/project_category', { name: `${COMPUTED_SLUG} projects` });
			made[base].push({ type: 'project_category', id: project_categories[base] });
			for (const [i, title] of COMPUTED_PROJECTS.entries()) {
				made[base].push({ type: 'project', id: await rest(base, 'POST', '/wp/v2/project', { title, content: `<p>${title}.</p>`, status: 'publish', date_gmt: `2026-11-0${i + 1}T10:00:00`, ...(i < 2 ? { project_category: [project_categories[base]] } : {}) }) });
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
			const first = await fetch(base + COMPUTED_PATH, { headers: { cookie: sessions[base].cookie } });
			expect(first.status, `${base}: the first view`).toBe(200);
		}
		// The page in the Visual Builder: its HTML (the builder data in ETBuilderBackendDynamic) identical.
		html_identical(ids, COMPUTED_PATH);
		const answers: Record<string, string[]> = { [REF]: [], [OURS]: [] };
		for (const base of [REF, OURS]) {
			const html = await (await fetch(base + COMPUTED_PATH, { headers: { cookie: sessions[base].cookie } })).text();
			const json = html.match(/var ETBuilderBackendDynamic = (\{.*\});\n/)?.[1];
			expect(json, `${base}: ETBuilderBackendDynamic`).toBeTruthy();
			const d = JSON.parse(json!) as { nonces: Record<string, string>; conditionalTags: unknown; currentPage: unknown; postType: string; requestType: string };
			for (const [module_type, computed_property, depends_on] of COMPUTED_CALLS) {
				const body = jq_param({
					action: 'et_pb_process_computed_property', et_pb_process_computed_property_nonce: d.nonces.computedProperty, conditional_tags: d.conditionalTags,
					current_page: d.currentPage, post_type: d.postType, request_type: d.requestType, computed_property, module_type,
					depends_on: Object.fromEntries(Object.entries(depends_on).map(([k, v]) => [k, v.replace('{{menu}}', String(menus[base])).replace('{{project_category}}', String(project_categories[base]))])),
				});
				// (ours names what stops it when asked: src/index.ts)
				const res = await fetch(`${base}/wp-admin/admin-ajax.php`, { method: 'POST', body, headers: { cookie: sessions[base].cookie, ...(base === OURS ? { 'x-wau-not-ported': 'list' } : {}) } });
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
			if (ids[base]) await fetch(`${base}/wp-json/wp/v2/pages/${ids[base]}?force=true`, { method: 'DELETE', headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce } });
			for (const m of made[base]) await fetch(`${base}/wp-json/wp/v2/${m.type}/${m.id}?force=true`, { method: 'DELETE', headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce } });
			if (et_divi[base] !== null) putRawOption(base, 'et_divi', et_divi[base]!);
		}
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
