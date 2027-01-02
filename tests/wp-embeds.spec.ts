// Feature 13i: WordPress's embeds in post content, side by side with the reference: a YouTube URL on a line of its own and in
// an [embed] shortcode (WP_Embed's auto-embeds and oEmbed, cached in the post's meta), a [video] of a local mp4 (MediaElement's
// player), an autoplaying video block (render_block_core_video), a [gallery] of the fixture images; then Divi's video and
// gallery post formats (the first video at the top of the post and out of its content, et_video_embed_html; the gallery's
// images in Divi's layout, on the blog as a slider). With Divi active and with ipsum (a block theme). Screens (the YouTube
// iframes and the playing video masked) and HTML (tools/htmldiff.ts) identical; the posts, their meta and terms put back,
// ipsum active again. WP_EMBEDS_THEMES=ipsum runs one theme; WP_EMBEDS_KEEP=1 leaves the posts and the last theme in place, to
// look at them with tools/htmldiff.ts (a reset, npm test without SKIP_RESET, puts the sites back).
import { expect, test, type Browser, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { compare, OURS, REF } from './compare';
import { d1, sql, wpcli } from './sites';
import { storage } from '../tools/local-site';

test.setTimeout(900_000);
test.use({ actionTimeout: 30_000 });
// An oEmbed iframe's content is YouTube's player, loaded from the network at its own pace; the video block's clip plays
// (autoplay).
const mask = ['iframe', '.wp-block-video video'];

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.waitForLoadState('load');
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
// Activate a theme from the Themes screen on both sites, unless it is active (no screenshot).
async function activate(browser: Browser, slug: string) {
	for (const base of [REF, OURS]) {
		const context = await browser.newContext();
		const page = await context.newPage();
		await login(page, base);
		await page.goto(`${base}/wp-admin/themes.php`);
		const link = page.locator(`.theme:has(#${slug}-name) a.activate`);
		if (await link.count()) {
			await page.goto(await link.getAttribute('href') ?? '');
			await page.waitForURL(/themes\.php|page=et_onboarding/);
		}
		await context.close();
	}
}
async function view(page: Page, url: string) {
	await page.goto(url);
	await page.waitForLoadState('load');
	await page.waitForFunction('[...document.images].every(i => i.complete)', null, { timeout: 5_000 }).catch(() => {});
	// MediaElement's player: built, and its video's first frame loaded.
	await page.waitForFunction('[...document.querySelectorAll("video")].every(v => v.readyState >= 2)', null, { timeout: 10_000 }).catch(() => {});
	await page.waitForTimeout(1_000);
}

// The clip the [video] plays, in both sites' uploads (tests/fixtures/clip.mp4: VP9, which Playwright's Chromium plays).
const CLIP = 'wp-content/uploads/2026/12/clip.mp4';
async function putClip() {
	execFileSync('docker', ['compose', '-f', 'reference/compose.yml', 'exec', '-T', 'wp', 'mkdir', '-p', '/var/www/html/wp-content/uploads/2026/12']);
	execFileSync('docker', ['compose', '-f', 'reference/compose.yml', 'cp', 'tests/fixtures/clip.mp4', `wp:/var/www/html/${CLIP}`]);
	const { storage: bucket, dispose } = await storage();
	await bucket.put(CLIP, readFileSync('tests/fixtures/clip.mp4'), { httpMetadata: { contentType: 'video/mp4' } });
	await dispose();
}

// The posts this test adds on the reference (set_post_format() makes the post-format terms), copied with their ids into ours.
const YOUTUBE = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';
const POSTS = `
$mk = function ($title, $content, $day, $format = '') {
	$id = wp_insert_post(['post_title' => $title, 'post_content' => $content, 'post_status' => 'publish', 'post_date' => $day, 'post_date_gmt' => $day, 'post_author' => 1]);
	if ($format) set_post_format($id, $format);
	return $id;
};
// The first three images no test has edited (an edited image's file name carries the time each site saved it: -e<ms>).
$ids = implode(',', array_slice(get_posts(['post_type' => 'attachment', 'post_mime_type' => 'image', 'post_status' => 'inherit', 'orderby' => 'ID', 'order' => 'ASC', 'fields' => 'ids', 'posts_per_page' => -1,
	'meta_query' => [['key' => '_wp_attachment_backup_sizes', 'compare' => 'NOT EXISTS']]]), 0, 3));
$clip = content_url('uploads/2026/12/clip.mp4');
$mk('A video block', "<!-- wp:paragraph -->\\n<p>A video block that plays by itself.</p>\\n<!-- /wp:paragraph -->\\n\\n<!-- wp:video -->\\n<figure class=\\"wp-block-video\\"><video autoplay controls loop muted src=\\"$clip\\"></video></figure>\\n<!-- /wp:video -->", '2026-12-23 07:00:00');
$mk('An embedded video', "Before the video.\\n\\n${YOUTUBE}\\n\\nThe same video, in an embed shortcode:\\n\\n[embed width=\\"400\\"]${YOUTUBE}[/embed]\\n\\nAfter the videos.", '2026-12-23 08:00:00');
$mk('A local video', "A clip of our own.\\n\\n[video width=\\"640\\" height=\\"360\\" mp4=\\"$clip\\"][/video]\\n\\nAfter the clip.", '2026-12-23 09:00:00');
$mk('A gallery of photos', "Some photos.\\n\\n[gallery ids=\\"$ids\\"]\\n\\nAfter the photos.", '2026-12-23 10:00:00');
$mk('A video post', "Watch this.\\n\\n${YOUTUBE}\\n\\nThanks for watching.", '2026-12-23 11:00:00', 'video');
$mk('A local video post', "[video width=\\"640\\" height=\\"360\\" mp4=\\"$clip\\"][/video]\\n\\nOur own clip.", '2026-12-23 12:00:00', 'video');
$mk('A gallery post', "[gallery ids=\\"$ids\\" columns=\\"2\\"]\\n\\nA few photos.", '2026-12-23 13:00:00', 'gallery');
`;
const maxPostId = (base: string) => Number(base === REF ? wpcli('eval', 'global $wpdb; echo (int) $wpdb->get_var("SELECT MAX(ID) FROM $wpdb->posts");') : d1('SELECT MAX(ID) AS id FROM wp_posts')[0]?.id ?? 0);
const maxMetaId = (base: string) => Number(base === REF ? wpcli('eval', 'global $wpdb; echo (int) $wpdb->get_var("SELECT MAX(meta_id) FROM $wpdb->postmeta");') : d1('SELECT MAX(meta_id) AS id FROM wp_postmeta')[0]?.id ?? 0);
const TERM_TABLES = ['terms', 'term_taxonomy'];
// The reference's rows: the posts after `after`, their meta and term relationships, and all terms (the post-format terms and
// the counts); written into ours as they are (its URLs as ours), the terms tables replaced.
function refRows(after: number, as_ours = true): Record<string, Record<string, string | null>[]> {
	const json = wpcli('eval', `global $wpdb; echo json_encode([
		'posts' => $wpdb->get_results("SELECT * FROM $wpdb->posts WHERE ID > ${after}", ARRAY_A),
		'postmeta' => $wpdb->get_results("SELECT * FROM $wpdb->postmeta WHERE post_id > ${after}", ARRAY_A),
		'term_relationships' => $wpdb->get_results("SELECT * FROM $wpdb->term_relationships WHERE object_id > ${after}", ARRAY_A),
		'terms' => $wpdb->get_results("SELECT * FROM $wpdb->terms", ARRAY_A),
		'term_taxonomy' => $wpdb->get_results("SELECT * FROM $wpdb->term_taxonomy", ARRAY_A),
	]);`);
	return JSON.parse(as_ours ? json.replaceAll(REF.replaceAll('/', '\\/'), OURS.replaceAll('/', '\\/')) : json);
}
function putOurRows(rows: Record<string, Record<string, string | null>[]>) {
	const q = (v: string | null) => (v === null ? 'NULL' : `'${v.replace(/'/g, "''")}'`);
	for (const t of TERM_TABLES) if (rows[t]) d1(`DELETE FROM wp_${t}`);
	for (const [t, list] of Object.entries(rows)) for (const row of list) d1(`INSERT INTO wp_${t} (${Object.keys(row).join(', ')}) VALUES (${Object.values(row).map(q).join(', ')})`);
}
// Each site's oEmbed caches of the pages viewed so far (the _oembed_ meta WP_Embed wrote): what the other site wrote is not
// compared, only what each shows.
const oembedRows = (base: string) => (base === REF
	? JSON.parse(wpcli('eval', `global $wpdb; echo json_encode($wpdb->get_results("SELECT post_id, meta_key FROM $wpdb->postmeta WHERE meta_key LIKE '\\\\_oembed\\\\_%' ORDER BY post_id, meta_key", ARRAY_A));`))
	: d1("SELECT post_id, meta_key FROM wp_postmeta WHERE meta_key LIKE '\\_oembed\\_%' ESCAPE '\\' ORDER BY post_id, meta_key")) as { post_id: string | number; meta_key: string }[];
const htmldiff = (path: string) => {
	const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path], { encoding: 'utf8' });
	expect(out.startsWith('identical:'), out).toBe(true);
};

const PAGES: [string, string][] = [
	['embeds-home', '/'], ['embeds-video-block', '/2026/12/23/a-video-block/'], ['embeds-youtube', '/2026/12/23/an-embedded-video/'], ['embeds-local-video', '/2026/12/23/a-local-video/'],
	['embeds-gallery', '/2026/12/23/a-gallery-of-photos/'], ['embeds-video-post', '/2026/12/23/a-video-post/'],
	['embeds-local-video-post', '/2026/12/23/a-local-video-post/'], ['embeds-gallery-post', '/2026/12/23/a-gallery-post/'],
];

test('WordPress embeds, videos and galleries, with Divi and with a block theme', async ({ browser }) => {
	// Each site's own rows, put back at the end whatever happens. (In a full run the sites may not hold the same posts by now:
	// a spec before this one can stop half-way on one side. The reference's next post id is raised above both sites' newest,
	// so the posts made here get the same ids on both.)
	const ourTerms = () => Object.fromEntries(TERM_TABLES.map(t => [t, d1(`SELECT * FROM wp_${t}`).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === null ? null : String(v)])))])) as Record<string, Record<string, string | null>[]>;
	const before = {
		[REF]: { max: maxPostId(REF), meta: maxMetaId(REF), terms: refRows(Number.MAX_SAFE_INTEGER, false) },
		[OURS]: { max: maxPostId(OURS), meta: maxMetaId(OURS), terms: ourTerms() },
	};
	const after = Math.max(before[REF].max, before[OURS].max);
	try {
		await putClip();
		wpcli('eval', `global $wpdb; $wpdb->query("ALTER TABLE $wpdb->posts AUTO_INCREMENT = ${after + 1}");`);
		wpcli('eval', POSTS);
		putOurRows(refRows(after));
		for (const theme of (process.env.WP_EMBEDS_THEMES ?? 'Divi,ipsum').split(',')) {
			await activate(browser, theme);
			// Each page once on each site first: Divi writes its et-cache files on a first view, and both sites cache the oEmbed answers.
			for (const base of [REF, OURS]) for (const [, path] of PAGES) await fetch(base + path);
			for (const [name, path] of PAGES) await compare(browser, `${name}-${theme.toLowerCase()}`, (page, base) => view(page, base + path), { mask });
			await compare(browser, `embeds-video-post-phone-${theme.toLowerCase()}`, (page, base) => view(page, `${base}/2026/12/23/a-video-post/`), { mask, width: 375 });
			for (const [, path] of PAGES) htmldiff(path);
		}
		// Both sites cached the same oEmbed answers, under the same keys, in the same posts.
		const keys = (base: string) => oembedRows(base).map(r => `${r.post_id} ${r.meta_key}`);
		expect(keys(OURS)).toEqual(keys(REF));
	} finally {
		if (process.env.WP_EMBEDS_KEEP) return; // eslint-disable-line no-unsafe-finally
		try {
			for (const base of [REF, OURS]) {
				sql(base, `DELETE FROM wp_term_relationships WHERE object_id > ${before[base].max}`);
				sql(base, `DELETE FROM wp_postmeta WHERE post_id > ${before[base].max} OR meta_id > ${before[base].meta}`);
				sql(base, `DELETE FROM wp_posts WHERE ID > ${before[base].max}`);
			}
			// The terms as they were (the post-format terms set_post_format() made go, the counts back).
			const terms = before[REF].terms;
			wpcli('eval', `global $wpdb; foreach (json_decode(base64_decode('${Buffer.from(JSON.stringify({ terms: terms.terms, term_taxonomy: terms.term_taxonomy })).toString('base64')}'), true) as $t => $rows) { $wpdb->query("DELETE FROM {$wpdb->prefix}$t"); foreach ($rows as $row) $wpdb->insert($wpdb->prefix . $t, $row); } wp_cache_flush();`);
			putOurRows(before[OURS].terms);
		} finally {
			await activate(browser, 'ipsum');
		}
	}
});
