// Feature 10h4 (draft, not run yet): the post editor with Divi active, side by side with the reference.
// (a) A post and a page not using the builder: the block editor as PHP prints it with Divi's BlockEditorIntegration (the
//     "Use Divi Builder" bundle and its data, the Cloud app; the backend builder being on after an activation, the AI and Code
//     Snippets apps and et_common_data) and its Divi Page Settings box.
// (b) A builder page (`_et_pb_use_builder` on) with the backend builder on (et_bfb_settings enable_bfb, as after an
//     activation): WordPress 7.2 still opens it in the block editor (Divi's classic editor switch is off), with Divi's
//     "This Layout Is Built With Divi" placeholder; Divi's builder framework is not loaded there.
// (c) The same page with Divi's classic editor switch on: WordPress's classic screen with "The Divi Builder" box (the frame
//     stopped). (d) The frame booted (?et_bfb=1, the Visual Builder: 10h1) and a save from it: fixme.
// Each: the screen once the editor has mounted, and the HTML (htmldiff --login --brand --editor; this test's page numbered).
import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { compare, OURS, REF } from './compare';
import { d1, sql, getOption, wpcli } from './sites';

test.setTimeout(1_200_000);
test.use({ actionTimeout: 30_000 });
const mask = ['#wp-admin-bar-wp-logo'];

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.waitForLoadState('load');
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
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
		sql(base, `DELETE FROM wp_postmeta WHERE post_id = 1 AND meta_key IN ('_wp_trash_meta_status', '_wp_trash_meta_time', '_wp_desired_post_slug')`);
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
// is_BFB; bfb-template.php) and a save from it (the post's row and its _et_pb_* meta). Not ported yet: the frame is the
// Visual Builder (10h1-10h3, in main after this lane's base), and the classic form's save path (post.php's editpost with
// its message screen, the custom fields' addmeta) is not ported yet.
test.fixme('Divi: the backend builder frame in the classic editor, booted, and a save from it', async () => {});
