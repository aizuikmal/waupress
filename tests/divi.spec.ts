// Feature 10c: Divi's public site (no builder content yet), side by side with Divi on the reference: the blog, a post
// with its comments, a page, the archives, search, 404 and a protected post, logged out and in. Ipsum is put back.
// Feature 13h: what Theme Options (ePanel) changes on the public site, with posts of each format and posts and a page split
// into pages (<!--nextpage-->): the post info line, "grab the first post image", the single post banner and then its AdSense
// code, the Integration tab's code, the SEO tab's titles, descriptions, keywords and canonical links, the old colour scheme
// and child stylesheet options, the full-content blog style. Screens and HTML (tools/htmldiff.ts) identical; et_divi and the
// posts put back.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { compare, OURS, REF } from './compare';
import { d1, getRawOption, putRawOption, sql, wpcli } from './sites';
import { login } from './login';

test.setTimeout(900_000);
test.use({ actionTimeout: 30_000 });
// The toolbar logo (our brand).
const mask = ['#wp-admin-bar-wp-logo'];

// Activate a theme from the Themes screen on both sites, unless it is active (no screenshot).
async function activate(browser: Browser, slug: string) {
	for (const base of [REF, OURS]) {
		const context = await browser.newContext();
		const page = await context.newPage();
		await login(page, base);
		await page.goto(`${base}/wp-admin/themes.php`);
		const link = page.locator(`.theme:has(#${slug}-name) a.activate`);
		if (await link.count()) { // none when it is the active theme already
			await page.goto(await link.getAttribute('href') ?? '');
			// Divi sends the reference on to its onboarding screen (not ported: Feature 10 leaves onboarding out).
			await page.waitForURL(/themes\.php|page=et_onboarding/);
		}
		await context.close();
	}
}
async function view(page: Page, url: string) {
	await page.goto(url);
	await page.waitForLoadState('load');
	await page.waitForFunction('[...document.images].every(i => i.complete)', null, { timeout: 5_000 }).catch(() => {});
	await page.waitForTimeout(500);
}

const PAGES: [string, string][] = [
	['divi-home', '/'], ['divi-home-page-2', '/page/2/'], ['divi-single', '/2026/10/04/a-walk-in-the-park/'], ['divi-single-hello', '/2026/12/21/hello-world/'],
	['divi-protected', '/2026/12/14/members-only/'], ['divi-page', '/about/'], ['divi-child-page', '/about/team/'], ['divi-category', '/category/uncategorized/'],
	['divi-tag', '/tag/travel/'], ['divi-author', '/author/admin/'], ['divi-month', '/2026/11/'], ['divi-search', '/?s=coffee'], ['divi-search-none', '/?s=zzzz'],
	['divi-404', '/missing/'],
];

test('Divi: the public site, logged out and logged in', async ({ browser }) => {
	// Divi empties et-cache when another theme takes over, so both sites start from none; its first view after that
	// only makes the folder (it generates nothing), so each site is viewed once before the comparisons.
	try {
		await activate(browser, 'Divi');
		await activate(browser, 'ipsum');
		await activate(browser, 'Divi');
		for (const base of [REF, OURS]) await fetch(`${base}/`);
		for (const [name, path] of PAGES) await compare(browser, name, (page, base) => view(page, base + path));
		await compare(browser, 'divi-home-phone', (page, base) => view(page, `${base}/`), { width: 375 });
		await compare(browser, 'divi-single-phone', (page, base) => view(page, `${base}/2026/10/04/a-walk-in-the-park/`), { width: 375 });
		for (const [name, path] of [['divi-home-admin', '/'], ['divi-single-admin', '/2026/10/04/a-walk-in-the-park/'], ['divi-page-admin', '/about/']]) {
			await compare(browser, name, async (page, base) => { await login(page, base); await view(page, base + path); }, { mask });
		}
	} finally {
		await activate(browser, 'ipsum');
	}
});

// ---- 13h: Theme Options on the public site ----

// The posts this test adds on the reference (WordPress's own functions: set_post_format() makes the post-format terms), copied
// with their ids into ours: a post in three pages, posts of each format Divi shows (a link, a quote with its background colour,
// an audio block, a video and a gallery post without a video or gallery), a post with an image in its content and its SEO
// fields, a page in two pages.
const POSTS = `
$mk = function ($title, $content, $day, $format = '', $meta = [], $type = 'post') {
	$id = wp_insert_post(['post_type' => $type, 'post_title' => $title, 'post_content' => $content, 'post_status' => 'publish', 'post_date' => $day, 'post_date_gmt' => $day, 'post_author' => 1]);
	if ($format) set_post_format($id, $format);
	foreach ($meta as $k => $v) update_post_meta($id, $k, $v);
	return $id;
};
$p = fn($t) => "<!-- wp:paragraph --><p>$t</p><!-- /wp:paragraph -->";
$next = "\n\n<!-- wp:nextpage -->\n<!--nextpage-->\n<!-- /wp:nextpage -->\n\n";
$mk('Pages of a story', $p('The first page.') . $next . $p('The second page.') . $next . $p('The last page.'), '2026-12-22 08:00:00');
$mk('A link worth sharing', $p('Read <a href="https://example.com/read">this article</a> today.'), '2026-12-22 09:00:00', 'link');
$mk('Words to keep', "<!-- wp:quote -->\n<blockquote class=\\"wp-block-quote\\">" . $p('Less is more.') . "<cite>Mies</cite></blockquote>\n<!-- /wp:quote -->\n\n" . $p('After the quote.'), '2026-12-22 10:00:00', 'quote', ['_et_post_use_bg_color' => 'on', '_et_post_bg_color' => '#334455', '_et_post_bg_layout' => 'dark']);
$mk('Morning song', "<!-- wp:audio -->\n<figure class=\\"wp-block-audio\\"><audio controls src=\\"/wp-content/uploads/none.mp3\\"></audio></figure>\n<!-- /wp:audio -->\n\n" . $p('Listen in the morning.'), '2026-12-22 11:00:00', 'audio');
$mk('Picture day', "<!-- wp:image -->\n<figure class=\\"wp-block-image\\"><img src=\\"https://example.invalid/picture.jpg\\" alt=\\"\\"/></figure>\n<!-- /wp:image -->\n\n" . $p('A picture.') . "\n\n<!-- wp:more -->\n<!--more-->\n<!-- /wp:more -->\n\n" . $p('More about the picture.'), '2026-12-22 12:00:00', '', ['seo_description' => 'All about picture day', 'seo_keywords' => 'picture, day', 'seo_title' => 'Picture day, the SEO title']);
$mk('A video without a video', $p('No video here yet.'), '2026-12-22 13:00:00', 'video');
$mk('A gallery without a gallery', $p('No gallery here yet.'), '2026-12-22 14:00:00', 'gallery');
$mk('Handbook', $p('Handbook, part one.') . $next . $p('Handbook, part two.'), '2026-12-22 15:00:00', '', [], 'page');
`;
const maxPostId = (base: string) => Number(base === REF ? wpcli('eval', 'global $wpdb; echo (int) $wpdb->get_var("SELECT MAX(ID) FROM $wpdb->posts");') : d1('SELECT MAX(ID) AS id FROM wp_posts')[0]?.id ?? 0);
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
// et_divi's keys changed on the reference (null: removed), then its row copied onto ours.
function setTheme(keys: Record<string, unknown>) {
	wpcli('eval', `$o = get_option('et_divi'); foreach (json_decode(base64_decode('${Buffer.from(JSON.stringify(keys)).toString('base64')}'), true) as $k => $v) { if ($v === null) unset($o[$k]); else $o[$k] = $v; } update_option('et_divi', $o);`);
	putRawOption(OURS, 'et_divi', getRawOption(REF, 'et_divi')!);
}
// Divi's et-cache emptied on both sites (switching away and back, as the first test does), each page then viewed once: what
// Divi wrote for the pages before the options changed would otherwise stay (it reuses its files until something clears them).
async function freshCache(browser: Browser, paths: string[]) {
	await activate(browser, 'ipsum');
	await activate(browser, 'Divi');
	for (const base of [REF, OURS]) for (const path of paths) await fetch(base + path);
}
const htmldiff = (path: string) => {
	const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path], { encoding: 'utf8' });
	expect(out.startsWith('identical:'), out).toBe(true);
};

// What Theme Options sets for this test (the boxes as the ePanel saves them).
const OPTIONS: Record<string, unknown> = {
	divi_postinfo1: ['author', 'date', 'categories', 'comments'], divi_postinfo2: ['author', 'date', 'categories', 'comments'],
	divi_grab_image: 'on', divi_468_enable: 'on', divi_468_image: 'https://example.invalid/ad.png', divi_468_url: 'https://example.com/ad',
	divi_color_scheme: 'Red', divi_child_css: 'on', divi_child_cssurl: 'https://example.invalid/child.css',
	divi_integrate_header_enable: 'on', divi_integrate_body_enable: 'on', divi_integrate_singletop_enable: 'on', divi_integrate_singlebottom_enable: 'on',
	divi_integration_head: '<script>window.waupressHead = 1;</script>', divi_integration_body: '<script>window.waupressBody = 1;</script>',
	divi_integration_single_top: 'Thanks for stopping by.', divi_integration_single_bottom: '<script>window.waupressBottom = 1;</script>',
	divi_seo_home_type: 'Blog description | BlogName', divi_seo_home_separate: ' :: ', divi_seo_single_type: 'BlogName | Post title', divi_seo_single_separate: ' | ',
	divi_seo_single_title: 'on', divi_seo_single_field_title: 'seo_title', divi_seo_index_type: 'Category name only', divi_seo_index_separate: ' | ',
	divi_seo_home_description: 'on', divi_seo_home_descriptiontext: 'A site about "days" & things', divi_seo_home_keywords: 'on', divi_seo_home_keywordstext: 'days, things',
	divi_seo_single_description: 'on', divi_seo_single_field_description: 'seo_description', divi_seo_single_keywords: 'on', divi_seo_single_field_keywords: 'seo_keywords',
	divi_seo_index_description: 'on', divi_seo_home_canonical: 'on', divi_seo_single_canonical: 'on', divi_seo_index_canonical: 'on',
};
const SITE_PAGES: [string, string][] = [
	['divi-epanel-site-home', '/'], ['divi-epanel-site-story', '/2026/12/22/pages-of-a-story/'], ['divi-epanel-site-story-2', '/2026/12/22/pages-of-a-story/2/'],
	['divi-epanel-site-story-3', '/2026/12/22/pages-of-a-story/3/'], ['divi-epanel-site-link', '/2026/12/22/a-link-worth-sharing/'],
	['divi-epanel-site-quote', '/2026/12/22/words-to-keep/'], ['divi-epanel-site-audio', '/2026/12/22/morning-song/'],
	['divi-epanel-site-picture', '/2026/12/22/picture-day/'], ['divi-epanel-site-video', '/2026/12/22/a-video-without-a-video/'],
	['divi-epanel-site-gallery', '/2026/12/22/a-gallery-without-a-gallery/'], ['divi-epanel-site-handbook', '/handbook/'], ['divi-epanel-site-handbook-2', '/handbook/2/'],
	['divi-epanel-site-category', '/category/news/'], ['divi-epanel-site-search', '/?s=day'], ['divi-epanel-site-404', '/missing/'],
];

test('Divi: Theme Options on the public site (post formats, pages, post info, ads, integration, SEO)', async ({ browser }) => {
	// Each site's own rows, put back at the end whatever happens. (In a full run the sites may not hold the same posts by now:
	// a spec before this one can stop half-way on one side. The reference's next post id is raised above both sites' newest,
	// so the posts made here get the same ids on both.) Ipsum is put back whatever happens too: a spec left on Divi fails
	// every later one that shows ipsum or wp-admin's menu.
	const ourTerms = () => Object.fromEntries(TERM_TABLES.map(t => [t, d1(`SELECT * FROM wp_${t}`).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === null ? null : String(v)])))])) as Record<string, Record<string, string | null>[]>;
	let before: Record<string, { et_divi: string; max: number; terms: Record<string, Record<string, string | null>[]> }> | undefined;
	try {
		await activate(browser, 'Divi');
		before = {
			[REF]: { et_divi: getRawOption(REF, 'et_divi')!, max: maxPostId(REF), terms: refRows(Number.MAX_SAFE_INTEGER, false) },
			[OURS]: { et_divi: getRawOption(OURS, 'et_divi')!, max: maxPostId(OURS), terms: ourTerms() },
		};
		const after = Math.max(before[REF].max, before[OURS].max);
		wpcli('eval', `global $wpdb; $wpdb->query("ALTER TABLE $wpdb->posts AUTO_INCREMENT = ${after + 1}");`);
		wpcli('eval', POSTS);
		putOurRows(refRows(after));
		// The posts as Divi shows them with the options as they are (no post info line, …).
		await freshCache(browser, SITE_PAGES.map(([, path]) => path));
		for (const [name, path] of SITE_PAGES.slice(1, 12)) await compare(browser, `${name}-defaults`, (page, base) => view(page, base + path));
		for (const [, path] of SITE_PAGES.slice(0, 12)) htmldiff(path);

		// Theme Options changed: everything above, then the full-content blog style and the banner's AdSense code.
		setTheme(OPTIONS);
		await freshCache(browser, SITE_PAGES.map(([, path]) => path));
		for (const [name, path] of SITE_PAGES) await compare(browser, name, (page, base) => view(page, base + path));
		for (const [, path] of SITE_PAGES) htmldiff(path);
		setTheme({ divi_blog_style: 'on', divi_468_adsense: '<script async src="https://example.invalid/ads.js"></script>\r\n<ins class="adsbygoogle" data-ad-slot="1"></ins>\r\n<script>window.adsbygoogle = [];</script>' });
		await freshCache(browser, ['/', '/2026/12/22/picture-day/']);
		await compare(browser, 'divi-epanel-site-home-full', (page, base) => view(page, `${base}/`));
		await compare(browser, 'divi-epanel-site-picture-adsense', (page, base) => view(page, `${base}/2026/12/22/picture-day/`));
		for (const path of ['/', '/page/2/', '/2026/12/22/picture-day/']) htmldiff(path);
	} finally {
		try {
			if (before) {
				for (const base of [REF, OURS]) {
					putRawOption(base, 'et_divi', before[base].et_divi);
					sql(base, `DELETE FROM wp_term_relationships WHERE object_id > ${before[base].max}`);
					sql(base, `DELETE FROM wp_postmeta WHERE post_id > ${before[base].max}`);
					sql(base, `DELETE FROM wp_posts WHERE ID > ${before[base].max}`);
				}
				// The terms as they were (the post-format terms set_post_format() made go, the counts back).
				const terms = before[REF].terms;
				wpcli('eval', `global $wpdb; foreach (json_decode(base64_decode('${Buffer.from(JSON.stringify({ terms: terms.terms, term_taxonomy: terms.term_taxonomy })).toString('base64')}'), true) as $t => $rows) { $wpdb->query("DELETE FROM {$wpdb->prefix}$t"); foreach ($rows as $row) $wpdb->insert($wpdb->prefix . $t, $row); } wp_cache_flush();`);
				putOurRows(before[OURS].terms);
			}
		} finally {
			await activate(browser, 'ipsum');
		}
	}
});
