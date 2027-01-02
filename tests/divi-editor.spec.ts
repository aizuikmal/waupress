// Feature 10h4 (draft, not run yet): the post editor with Divi active, side by side with the reference.
// (a) A post and a page not using the builder: the block editor as PHP prints it with Divi's BlockEditorIntegration (the
//     "Use Divi Builder" bundle and its data, the Cloud app; the backend builder being on after an activation, the AI and Code
//     Snippets apps and et_common_data) and its Divi Page Settings box.
// (b) A builder page (`_et_pb_use_builder` on) with the backend builder on (et_bfb_settings enable_bfb, as after an
//     activation): WordPress 7.2 still opens it in the block editor (Divi's classic editor switch is off), with Divi's
//     "This Layout Is Built With Divi" placeholder; Divi's builder framework is not loaded there.
// (c) The same page with Divi's classic editor switch on: WordPress's classic screen with "The Divi Builder" box (the frame
//     stopped). (d) The frame booted (?et_bfb=1, the Visual Builder: 10h1, in its backend builder shell) and a save from it
//     (the app's et_fb_ajax_save, then the classic form's post.php editpost).
// Each: the screen once the editor has mounted, and the HTML (htmldiff --login --brand --editor; this test's page numbered).
import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { compare, OURS, REF } from './compare';
import { login } from './login';
import { d1, sql, getOption, getRawOption, putRawOption, wpcli } from './sites';

test.setTimeout(1_200_000);
test.use({ actionTimeout: 30_000 });
const mask = ['#wp-admin-bar-wp-logo'];

// The editor, mounted: its layout and the post's title (in the canvas frame or on the page).
async function edit(page: Page, base: string, path: string) {
	await login(page, base);
	await page.goto(base + path);
	await page.waitForSelector('.edit-post-layout, .editor-editor-interface', { timeout: 30_000 });
	await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {}); // (the editor's heartbeat and autosave can keep the network busy)
	await page.mouse.move(0, 790);
	await page.waitForTimeout(1200);
}
type Session = { cookie: string; nonce: string };
async function session(base: string): Promise<Session> {
	const login = () => fetch(`${base}/wp-login.php`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ log: 'admin', pwd: 'admin', testcookie: '1' }), headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	let res = await login();
	if (res.headers.get('location')?.includes('et_onboarding')) res = await login(); // the first request after an activation
	const cookie = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
	return { cookie, nonce: await (await fetch(`${base}/wp-admin/admin-ajax.php?action=rest-nonce`, { headers: { cookie } })).text() };
}
// The page's HTML on both sites, identical once this test's page id is numbered on each side.
function html_identical(path: Record<string, string>, ids: Record<string, number>) {
	const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path[REF], '--login', '--brand', '--editor', '--all'], { encoding: 'utf8', env: { ...process.env, OURS_PATH: path[OURS] } });
	if (out.startsWith('identical:')) return;
	const lines = (sign: string, base: string) => out.split('\n').filter(l => l.startsWith(sign) && !l.startsWith(sign.repeat(3)))
		.map(l => l.slice(1).replace(new RegExp(`(?<!\\d|#[0-9a-fA-F]*|rgba?\\([\\d, ]*)${ids[base]}(?!\\d)`, 'g'), '#ID')); // (not a color's digits)
	expect(lines('+', OURS), out).toEqual(lines('-', REF));
}

// A post's meta as rows [key, value], in order, without the lock (its time is per request).
type MetaRow = [string, string];
function meta_rows(base: string, id: number): MetaRow[] {
	const q = `SELECT meta_key, meta_value FROM wp_postmeta WHERE post_id = ${id} AND meta_key <> '_edit_lock' ORDER BY meta_key, meta_id`;
	const rows = base === REF
		? JSON.parse(wpcli('eval', `global $wpdb; echo json_encode($wpdb->get_results("${q}", ARRAY_A));`)) as { meta_key: string; meta_value: string }[]
		: d1(q) as { meta_key: string; meta_value: string }[];
	return rows.map(r => [String(r.meta_key), String(r.meta_value)]);
}
// A post's meta put back as it was (its rows other than the lock replaced).
function put_meta_rows(base: string, id: number, rows: MetaRow[]) {
	sql(base, `DELETE FROM wp_postmeta WHERE post_id = ${id} AND meta_key <> '_edit_lock'`);
	for (const [k, v] of rows) sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${id}, '${k.replace(/'/g, "''")}', '${v.replace(/'/g, "''")}')`);
}

const BUILDER_PAGE = '[et_pb_section fb_built="1" _builder_version="4.27.6" _module_preset="default" global_colors_info="{}"][et_pb_row _builder_version="4.27.6" _module_preset="default" global_colors_info="{}"][et_pb_column type="4_4" _builder_version="4.27.6" _module_preset="default" global_colors_info="{}"][et_pb_text _builder_version="4.27.6" _module_preset="default" global_colors_info="{}"]<p>Editor case</p>[/et_pb_text][/et_pb_column][/et_pb_row][/et_pb_section]';

// The first post as global setup leaves it, on both sites: an earlier spec (block-editor's "move to trash") may have trashed it.
// Put back as wp_untrash_post would, with its status before the trash (published) rather than untrash's draft, and the same
// modified time on both sites.
function untrash_first_post() {
	for (const base of [REF, OURS]) {
		sql(base, `UPDATE wp_posts SET post_status = COALESCE((SELECT meta_value FROM wp_postmeta WHERE post_id = 1 AND meta_key = '_wp_trash_meta_status' LIMIT 1), 'publish'), post_name = REPLACE(post_name, '__trashed', '') WHERE ID = 1 AND post_status = 'trash'`);
		// Its comments back to the statuses the trash kept (wp_untrash_post_comments; 'post-trashed' ones unapproved): left
		// 'post-trashed', Divi counts none (et_comment_count) while the post says one.
		const kept = String((base === REF
			? JSON.parse(wpcli('eval', `global $wpdb; echo json_encode($wpdb->get_results("SELECT meta_value FROM wp_postmeta WHERE post_id = 1 AND meta_key = '_wp_trash_meta_comments_status'", ARRAY_A));`)) as { meta_value: string }[]
			: d1("SELECT meta_value FROM wp_postmeta WHERE post_id = 1 AND meta_key = '_wp_trash_meta_comments_status'") as { meta_value: string }[])[0]?.meta_value ?? '');
		for (const [, id, status] of kept.matchAll(/i:(\d+);s:\d+:"([^"]*)";/g)) sql(base, `UPDATE wp_comments SET comment_approved = '${status === 'post-trashed' ? '0' : status}' WHERE comment_ID = ${id}`);
		sql(base, `DELETE FROM wp_postmeta WHERE post_id = 1 AND meta_key IN ('_wp_trash_meta_status', '_wp_trash_meta_time', '_wp_desired_post_slug', '_wp_trash_meta_comments_status')`);
		// (its modified time is the trash's or the untrash's, a second apart on the two sites: put back to its date on both)
		sql(base, 'UPDATE wp_posts SET post_modified = post_date, post_modified_gmt = post_date_gmt WHERE ID = 1');
	}
}

test('Divi: the post editor (block editor integration, backend builder)', async ({ browser }) => {
	untrash_first_post();
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const sessions = { [REF]: await session(REF), [OURS]: await session(OURS) };
	const made: Record<string, number> = {};
	try {
		// (a) Not using the builder: the first post and the first page (the same ids on both sites).
		const first_page = Number(getOption(REF, 'page_on_front')) || 2; // the sample page unless a front page is set
		for (const [name, path] of [['post', '/wp-admin/post.php?post=1&action=edit'], ['page', `/wp-admin/post.php?post=${first_page}&action=edit`]]) {
			await compare(browser, `divi-editor-${name}`, (page, base) => edit(page, base, path), { mask });
			html_identical({ [REF]: path, [OURS]: path }, { [REF]: -1, [OURS]: -1 });
		}
		await compare(browser, 'divi-editor-new-page', (page, base) => edit(page, base, '/wp-admin/post-new.php?post_type=page'), { mask });

		// Saving: a Page Settings field changed on the first page (and on post 1), Save, the editor reloaded; the posts' meta the
		// same on both sites (the meta box loader's post.php save, Divi's et_divi_post_settings_save_details, PageResource's
		// save_post clean-up). The posts' meta is put back afterwards.
		const saved: Record<string, Record<number, MetaRow[]>> = { [REF]: {}, [OURS]: {} };
		for (const base of [REF, OURS]) for (const id of [1, first_page]) saved[base][id] = meta_rows(base, id);
		try {
			for (const [id, field, value] of [[first_page, '#et_pb_page_layout', 'et_left_sidebar'], [1, '#et_pb_post_hide_nav', 'on']] as [number, string, string][]) {
				for (const base of [REF, OURS]) {
					const context = await browser.newContext();
					const page = await context.newPage();
					await edit(page, base, `/wp-admin/post.php?post=${id}&action=edit`);
					await page.selectOption(field, value, { force: true });
					const [loader] = await Promise.all([
						page.waitForResponse(r => r.url().includes('meta-box-loader=1') && r.request().method() === 'POST', { timeout: 30_000 }),
						// Save (the editor's savePost: the Save button is off while only a meta box changed); after the REST save the editor
						// posts the meta boxes' form to its meta box loader.
						page.evaluate("wp.data.dispatch('core/editor').savePost()"),
					]);
					expect(loader.status(), `${base}: the meta box loader's save (${loader.url()})`).toBeLessThan(400);
					await page.waitForTimeout(1500);
					await page.reload();
					await page.waitForSelector('.edit-post-layout, .editor-editor-interface');
					await expect(page.locator(field), `${base}: saved`).toHaveValue(value);
					await context.close();
				}
				expect(meta_rows(OURS, id), `post ${id}'s meta after the save (reference first)`).toEqual(meta_rows(REF, id));
			}
		} finally {
			for (const base of [REF, OURS]) for (const id of [1, first_page]) put_meta_rows(base, id, saved[base][id]);
		}

		// (b) A builder page, the backend builder on (both sites' et_bfb_settings as an activation leaves them).
		for (const base of [REF, OURS]) {
			const s = sessions[base];
			const res = await fetch(`${base}/wp-json/wp/v2/pages`, {
				method: 'POST', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce, 'Content-Type': 'application/json' },
				body: JSON.stringify({ title: 'divi-editor-case', slug: 'divi-editor-case', content: BUILDER_PAGE, status: 'publish', date_gmt: '2026-12-01T10:00:00' }),
			});
			made[base] = ((await res.json()) as { id: number }).id;
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${made[base]}, '_et_pb_use_builder', 'on')`);
		}
		const builder_path = (base: string) => `/wp-admin/post.php?post=${made[base]}&action=edit`;
		await compare(browser, 'divi-editor-builder-page', (page, base) => edit(page, base, builder_path(base)), { mask });
		html_identical({ [REF]: builder_path(REF), [OURS]: builder_path(OURS) }, made);
	} finally {
		for (const base of [REF, OURS]) {
			if (made[base]) await fetch(`${base}/wp-json/wp/v2/pages/${made[base]}?force=true`, { method: 'DELETE', headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce } });
		}
		// The apps' language lists make the reference cache wordpress.org's translations list (as on Theme Options): removed.
		sql(REF, "DELETE FROM wp_options WHERE option_name IN ('_site_transient_available_translations', '_site_transient_timeout_available_translations')");
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});

// (c) Divi's classic editor switch on (here ?et_classic_editor, which Divi reads as the switch): a builder page in WordPress's
// classic screen with "The Divi Builder" box, the backend builder on. The box's frame (/<page>/?et_fb=1&et_bfb=1, the Visual
// Builder in the backend) is stopped on both sites: the screen is compared as it is before the builder boots.
const CLASSIC_PAGE = '[et_pb_section fb_built="1" _builder_version="4.27.6" _module_preset="default" global_colors_info="{}"][et_pb_row _builder_version="4.27.6" _module_preset="default" global_colors_info="{}"][et_pb_column type="4_4" _builder_version="4.27.6" _module_preset="default" global_colors_info="{}"][et_pb_text _builder_version="4.27.6" _module_preset="default" global_colors_info="{}"]<p>Classic case</p>[/et_pb_text][/et_pb_column][/et_pb_row][/et_pb_section]';
test('Divi: a builder page in the classic editor with the backend builder', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const sessions = { [REF]: await session(REF), [OURS]: await session(OURS) };
	const made: Record<string, number> = {};
	try {
		for (const base of [REF, OURS]) {
			const s = sessions[base];
			const res = await fetch(`${base}/wp-json/wp/v2/pages`, {
				method: 'POST', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce, 'Content-Type': 'application/json' },
				body: JSON.stringify({ title: 'divi-classic-case', slug: 'divi-classic-case', content: CLASSIC_PAGE, status: 'publish', date_gmt: '2026-12-01T10:00:00' }),
			});
			made[base] = ((await res.json()) as { id: number }).id;
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${made[base]}, '_et_pb_use_builder', 'on')`);
		}
		const classic_path = (base: string) => `/wp-admin/post.php?post=${made[base]}&action=edit&et_classic_editor=1`;
		await compare(browser, 'divi-editor-classic-bfb', async (page, base) => {
			await page.route(/[?&]et_bfb=1/, route => route.abort()); // (the backend builder's frame: not ported yet)
			await login(page, base);
			await page.goto(base + classic_path(base));
			await page.waitForSelector('#post #poststuff', { timeout: 30_000 });
			await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
			await page.mouse.move(0, 790);
			await page.waitForTimeout(1200);
		}, { mask });
		html_identical({ [REF]: classic_path(REF), [OURS]: classic_path(OURS) }, made);
	} finally {
		for (const base of [REF, OURS]) {
			if (made[base]) await fetch(`${base}/wp-json/wp/v2/pages/${made[base]}?force=true`, { method: 'DELETE', headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce } });
		}
		sql(REF, "DELETE FROM wp_options WHERE option_name IN ('_site_transient_available_translations', '_site_transient_timeout_available_translations')");
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});

// (d) The backend builder's frame booted in that screen (/<page>/?et_fb=1&et_bfb=1&PageSpeed=off: the Visual Builder app with
// is_BFB, bfb-template.php, the bundle loaded in the frame itself, limited mode) and a save from it: WordPress's Update button,
// which the app takes over (its et_fb_ajax_save with the page's builder data and settings), then clicks again for the classic
// form's post.php editpost (Divi's save_post callbacks; the editor's textarea is taken out of the form) and its redirect to the
// editor. The page as the builder leaves a page it made (_et_pb_show_page_creation off: no page creation choice); the frame's
// HTML identical (the per-request values normalised as in divi-visual-builder.spec), the screen once the app has mounted, the
// save's answer, the post's row and its meta identical. et_divi is put back (the frame turns the product tour off, as the VB).
const BFB_SLUG = 'divi-bfb-case';
const BFB_FRAME = `/${BFB_SLUG}/?et_fb=1&et_bfb=1&PageSpeed=off`;
// (divi-visual-builder.spec's normalise: each site's page id, nonces under the app's keys, the cached files' write times, the
// modules cache id, the page's last-modified time, the Countdown Timer's default, utils' time)
function normalise_vb(line: string, ids: number[]): string {
	return line.replace(/(\/et-cache\/[\w-]+\/(?:helpers|definitions)-[\w-]+-)\d+(\.js)/g, '$1TIME$2')
		.replace(/("[A-Za-z_]+":")[0-9a-f]{10}"/g, '$1NONCE"')
		.replace(/("module_cache_filename_id":")[^"]*"/g, '$1ID"')
		.replace(/("post_modified(?:_gmt)?":")[^"]*"/g, '$1TIME"')
		.replace(/("date_time":")\d{4}-\d\d-\d\d \d\d:\d\d"/g, '$1TIME"')
		.replace(/("time":")\d+"/g, '$1TIME"')
		.replace(new RegExp(`(?<![\\w.])(?:${ids.join('|')})(?![\\w]|\\.\\d)`, 'g'), 'PAGE_ID');
}
// The post's row as each site stored it (not its modified time: each site saved at its own moment).
function post_row(base: string, id: number): Record<string, string> {
	const q = `SELECT post_author, post_date, post_date_gmt, post_content, post_title, post_excerpt, post_status, comment_status, ping_status, post_password, post_name, post_parent, menu_order, post_type FROM wp_posts WHERE ID = ${id}`;
	const row = (base === REF ? JSON.parse(wpcli('eval', `global $wpdb; echo json_encode($wpdb->get_row("${q}", ARRAY_A));`)) : d1(q)[0]) as Record<string, unknown>;
	return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, String(v)]));
}
// The post's meta with its id numbered (_et_pb_ab_current_shortcode names it).
const meta_numbered = (base: string, id: number) => meta_rows(base, id).map(([k, v]) => [k, v.replaceAll(`id="${id}"`, 'id="#ID"')]);

test('Divi: the backend builder frame in the classic editor, booted, and a save from it', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const sessions = { [REF]: await session(REF), [OURS]: await session(OURS) };
	const et_divi = { [REF]: getRawOption(REF, 'et_divi'), [OURS]: getRawOption(OURS, 'et_divi') };
	const made: Record<string, number> = {};
	try {
		for (const base of [REF, OURS]) {
			const s = sessions[base];
			const res = await fetch(`${base}/wp-json/wp/v2/pages`, {
				method: 'POST', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce, 'Content-Type': 'application/json' },
				body: JSON.stringify({ title: BFB_SLUG, slug: BFB_SLUG, content: CLASSIC_PAGE, status: 'publish', date_gmt: '2026-12-01T10:00:00' }),
			});
			made[base] = ((await res.json()) as { id: number }).id;
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${made[base]}, '_et_pb_use_builder', 'on')`);
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${made[base]}, '_et_pb_show_page_creation', 'off')`);
			// The first view: Divi turns the product tour off for the user and writes its cached files (on GET).
			const first = await fetch(base + BFB_FRAME, { headers: { cookie: s.cookie } });
			expect(first.status, `${base}: the frame's first view`).toBe(200);
		}
		// The frame's HTML.
		const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', BFB_FRAME, '--login', '--brand', '--all'], { encoding: 'utf8', maxBuffer: 1 << 28 });
		if (!out.startsWith('identical:')) {
			const lines = (sign: string) => out.split('\n').filter(l => l.startsWith(sign) && !l.startsWith(sign.repeat(3))).map(l => normalise_vb(l.slice(1), Object.values(made)));
			expect(lines('+'), out.slice(0, 20_000)).toEqual(lines('-'));
		}
		// The classic screen with the frame booted (the app mounted in it, in its wireframe view).
		const classic_path = (base: string) => `/wp-admin/post.php?post=${made[base]}&action=edit&et_classic_editor=1`;
		const open = async (page: Page, base: string) => {
			await login(page, base);
			await page.goto(base + classic_path(base));
			await page.frameLocator('iframe#et-bfb-app-frame').locator('#et-fb-app .et_pb_section').first().waitFor({ timeout: 90_000 });
			await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
			await page.mouse.move(0, 790);
			await page.waitForTimeout(2000);
		};
		await compare(browser, 'divi-editor-classic-bfb-booted', open, { mask });
		// The save: Update, the app's ajax save, the form's post.php and its redirect to the editor.
		const answers: Record<string, unknown> = {};
		const locations: Record<string, string> = {};
		for (const base of [REF, OURS]) {
			const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
			const page = await context.newPage();
			await open(page, base);
			// (the app's save answer, read as it passes: the page navigates away right after it)
			let saved = '';
			await page.route(/\/wp-admin\/admin-ajax\.php/, async route => {
				if (!(route.request().postData() ?? '').includes('action=et_fb_ajax_save')) return route.continue();
				const response = await route.fetch();
				saved = await response.text();
				await route.fulfill({ response, body: saved });
			});
			const [editpost] = await Promise.all([
				page.waitForResponse(r => r.url().endsWith('/wp-admin/post.php') && r.request().method() === 'POST', { timeout: 90_000 }),
				page.click('#publish'),
			]);
			answers[base] = JSON.parse(saved || 'null');
			expect(editpost.status(), `${base}: post.php's editpost`).toBe(302);
			locations[base] = (editpost.headers().location ?? '').replace(base, '').replace(String(made[base]), '#ID');
			await page.waitForSelector('.edit-post-layout, .editor-editor-interface', { timeout: 60_000 }); // the block editor (the switch is off there)
			await context.close();
		}
		expect(answers[OURS], 'the app\'s save answer').toEqual(answers[REF]);
		expect((answers[REF] as { success: boolean }).success, 'the reference saved').toBe(true);
		expect(locations[OURS], 'the redirect').toBe(locations[REF]);
		expect(post_row(OURS, made[OURS]), 'the post\'s row (reference first)').toEqual(post_row(REF, made[REF]));
		expect(meta_numbered(OURS, made[OURS]), 'the post\'s meta (reference first)').toEqual(meta_numbered(REF, made[REF]));
	} finally {
		for (const base of [REF, OURS]) {
			if (made[base]) await fetch(`${base}/wp-json/wp/v2/pages/${made[base]}?force=true`, { method: 'DELETE', headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce } });
			if (et_divi[base] !== null) putRawOption(base, 'et_divi', et_divi[base]!);
		}
		sql(REF, "DELETE FROM wp_options WHERE option_name IN ('_site_transient_available_translations', '_site_transient_timeout_available_translations')");
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});

// (e) A page not using the builder in that classic screen, the backend builder on: no "The Divi Builder" box, the "Use The Divi
// Builder" button (et_bfb_enqueue_scripts' bfb_admin_script.js); its HTML and screen identical. Then the button: the script puts
// the page's content in a Text module, sets the builder on, keeps the old content and clicks Update (post.php's editpost: Divi's
// et_pb_metabox_settings_save_details); the redirect, the post's row and meta identical; then its frame, the builder on; then
// "Build On The Front End": the save's redirect to the Visual Builder; then "Return To Standard Editor": the post's row and meta.
const ACTIVATION_SLUG = 'divi-bfb-activation-case';
test('Divi: the backend builder turned on for a page from the classic editor', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const sessions = { [REF]: await session(REF), [OURS]: await session(OURS) };
	const et_divi = { [REF]: getRawOption(REF, 'et_divi'), [OURS]: getRawOption(OURS, 'et_divi') };
	const made: Record<string, number> = {};
	try {
		for (const base of [REF, OURS]) {
			const s = sessions[base];
			const res = await fetch(`${base}/wp-json/wp/v2/pages`, {
				method: 'POST', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce, 'Content-Type': 'application/json' },
				body: JSON.stringify({ title: ACTIVATION_SLUG, slug: ACTIVATION_SLUG, content: '<p>Activation case</p>', status: 'publish', date_gmt: '2026-12-01T10:00:00' }),
			});
			made[base] = ((await res.json()) as { id: number }).id;
		}
		const classic_path = (base: string) => `/wp-admin/post.php?post=${made[base]}&action=edit&et_classic_editor=1`;
		html_identical({ [REF]: classic_path(REF), [OURS]: classic_path(OURS) }, made);
		const open = async (page: Page, base: string) => {
			await login(page, base);
			await page.goto(base + classic_path(base));
			await page.waitForSelector('#et_pb_toggle_builder.et_pb_ready', { timeout: 30_000 }); // (bfb_admin_script.js on load)
			await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
			await page.mouse.move(0, 790);
			await page.waitForTimeout(1200);
		};
		await compare(browser, 'divi-editor-classic-bfb-unused', open, { mask });
		// "Use The Divi Builder": the script's save.
		const locations: Record<string, string> = {};
		for (const base of [REF, OURS]) {
			const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
			const page = await context.newPage();
			await open(page, base);
			const [editpost] = await Promise.all([
				page.waitForResponse(r => r.url().endsWith('/wp-admin/post.php') && r.request().method() === 'POST', { timeout: 60_000 }),
				page.click('#et_pb_toggle_builder'),
			]);
			expect(editpost.status(), `${base}: post.php's editpost`).toBe(302);
			locations[base] = (editpost.headers().location ?? '').replace(base, '').replace(String(made[base]), '#ID');
			await context.close();
		}
		expect(locations[OURS], 'the redirect').toBe(locations[REF]);
		expect(post_row(OURS, made[OURS]), 'the post\'s row (reference first)').toEqual(post_row(REF, made[REF]));
		expect(meta_numbered(OURS, made[OURS]), 'the post\'s meta (reference first)').toEqual(meta_numbered(REF, made[REF]));
		// Its backend builder's frame now (its first view: the product tour off for the user, the cached files written).
		const frame = `/${ACTIVATION_SLUG}/?et_fb=1&et_bfb=1&PageSpeed=off`;
		for (const base of [REF, OURS]) expect((await fetch(base + frame, { headers: { cookie: sessions[base].cookie } })).status, `${base}: the frame`).toBe(200);
		const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', frame, '--login', '--brand', '--all'], { encoding: 'utf8', maxBuffer: 1 << 28 });
		if (!out.startsWith('identical:')) {
			const lines = (sign: string) => out.split('\n').filter(l => l.startsWith(sign) && !l.startsWith(sign.repeat(3))).map(l => normalise_vb(l.slice(1), Object.values(made)));
			// (the builder's data compared as objects: the keys that differ)
			const dynamic = (sign: string) => lines(sign).filter(l => l.startsWith('var ETBuilderBackendDynamic = ')).map(l => JSON.parse(l.slice('var ETBuilderBackendDynamic = '.length, -1).replaceAll('PAGE_ID', '0')) as unknown);
			expect(dynamic('+'), 'the frame\'s ETBuilderBackendDynamic').toEqual(dynamic('-'));
			expect(lines('+'), out.slice(0, 20_000)).toEqual(lines('-'));
		}
		// "Build On The Front End" from there: the app's save, then post.php's, which redirects to the Visual Builder
		// (et_fb_redirect_post_location).
		const builder_locations: Record<string, string> = {};
		for (const base of [REF, OURS]) {
			const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
			const page = await context.newPage();
			await login(page, base);
			await page.goto(base + classic_path(base));
			await page.frameLocator('iframe#et-bfb-app-frame').locator('#et-fb-app .et_pb_section').first().waitFor({ timeout: 90_000 });
			await page.waitForTimeout(2000);
			const [editpost] = await Promise.all([
				page.waitForResponse(r => r.url().endsWith('/wp-admin/post.php') && r.request().method() === 'POST', { timeout: 90_000 }),
				// (the page creation choice the activated page opens with covers the screen: the button's click itself)
				page.locator('#et_pb_fb_cta').dispatchEvent('click'),
			]);
			expect(editpost.status(), `${base}: post.php's editpost`).toBe(302);
			builder_locations[base] = (editpost.headers().location ?? '').replace(base, '');
			await context.close();
		}
		expect(builder_locations[OURS], 'the redirect to the Visual Builder').toBe(builder_locations[REF]);
		// "Return To Standard Editor": the app's confirmation, then the script puts the old content back, sets the builder off and
		// clicks Update (the app's save, return_to_default_editor; then post.php's editpost): the post's row and meta.
		const back_locations: Record<string, string> = {};
		for (const base of [REF, OURS]) {
			const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
			const page = await context.newPage();
			await login(page, base);
			await page.goto(base + classic_path(base));
			await page.frameLocator('iframe#et-bfb-app-frame').locator('#et-fb-app .et_pb_section').first().waitFor({ timeout: 90_000 });
			await page.waitForTimeout(2000);
			await page.locator('#et_pb_toggle_builder').dispatchEvent('click');
			const restore = page.locator('.et-core-modal-action-restore').first(); // (the app's modal, in the top window)
			await restore.waitFor({ timeout: 30_000 });
			const [editpost] = await Promise.all([
				page.waitForResponse(r => r.url().endsWith('/wp-admin/post.php') && r.request().method() === 'POST', { timeout: 90_000 }),
				restore.dispatchEvent('click'),
			]);
			expect(editpost.status(), `${base}: post.php's editpost`).toBe(302);
			back_locations[base] = (editpost.headers().location ?? '').replace(base, '').replace(String(made[base]), '#ID');
			await context.close();
		}
		expect(back_locations[OURS], 'the redirect back').toBe(back_locations[REF]);
		expect(post_row(OURS, made[OURS]), 'the post\'s row back in the standard editor (reference first)').toEqual(post_row(REF, made[REF]));
		expect(meta_numbered(OURS, made[OURS]), 'the post\'s meta back in the standard editor (reference first)').toEqual(meta_numbered(REF, made[REF]));
	} finally {
		for (const base of [REF, OURS]) {
			if (made[base]) await fetch(`${base}/wp-json/wp/v2/pages/${made[base]}?force=true`, { method: 'DELETE', headers: { cookie: sessions[base].cookie, 'X-WP-Nonce': sessions[base].nonce } });
			if (et_divi[base] !== null) putRawOption(base, 'et_divi', et_divi[base]!);
		}
		sql(REF, "DELETE FROM wp_options WHERE option_name IN ('_site_transient_available_translations', '_site_transient_timeout_available_translations')");
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
