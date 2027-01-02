// Divi's public site with what earlier features left out: trackbacks and pingbacks under a post's comments (comments.php's list,
// et_list_pings) and under a builder page's Comments module (the builder's comments_template.php), and the fonts set in the
// Customizer (et_divi's heading_font, body_font, …: the Google Fonts request in the footer and the CSS that sets them). Screens
// and HTML (tools/htmldiff.ts) identical; the rows made and et_divi put back, Ipsum active again.
import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { compare, OURS, REF } from './compare';
import { d1, getRawOption, putRawOption, sql, wpcli } from './sites';

test.setTimeout(900_000);
test.use({ actionTimeout: 30_000 });

const activate = (slug: string) => execFileSync('npx', ['tsx', 'tools/activate-theme.ts', slug], { stdio: 'inherit' });
const htmldiff = (path: string) => {
	const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path], { encoding: 'utf8' });
	expect(out.startsWith('identical:'), out).toBe(true);
};
const view = async (page: import('@playwright/test').Page, url: string) => {
	await page.goto(url);
	await page.waitForLoadState('load');
	await page.evaluate('document.fonts.ready');
	await page.waitForTimeout(600);
};
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64');
const maxId = (base: string, table: string, id: string) => Number(base === REF
	? wpcli('eval', `global $wpdb; echo (int) $wpdb->get_var("SELECT MAX(${id}) FROM $wpdb->${table}");`)
	: d1(`SELECT MAX(${id}) AS id FROM wp_${table}`)[0]?.id ?? 0);

// ---- Trackbacks and pingbacks ----

// Made on the reference with WordPress's own functions (ids above both sites' newest), then copied into ours: a builder page
// with a Comments module (comments open), and on it and on the fixture's "A walk in the park" a pingback and a trackback
// (markup, an ampersand and more than twenty words: the excerpt's cut), with an ordinary comment on the page.
const PINGS = (page_content: string) => `
$walk = get_page_by_path('a-walk-in-the-park', OBJECT, 'post');
$page = wp_insert_post(['post_type' => 'page', 'post_title' => 'Pinged page', 'post_name' => 'pinged-page', 'post_content' => base64_decode('${Buffer.from(page_content).toString('base64')}'),
	'post_status' => 'publish', 'comment_status' => 'open', 'post_date' => '2026-12-20 10:00:00', 'post_date_gmt' => '2026-12-20 10:00:00', 'post_author' => 1]);
update_post_meta($page, '_et_pb_use_builder', 'on');
foreach ([$walk->ID, $page] as $n => $id) {
	wp_insert_comment(['comment_post_ID' => $id, 'comment_type' => 'pingback', 'comment_author' => 'Another Blog &amp; Friends', 'comment_author_url' => 'https://example.org/2026/12/a-reply/',
		'comment_content' => '[&#8230;] <strong>We wrote</strong> about this walk & the park in our own post, one of many words that go on for longer than twenty words in all, as pings do [&#8230;]',
		'comment_approved' => 1, 'comment_date' => '2026-12-21 08:00:00', 'comment_date_gmt' => '2026-12-21 08:00:00']);
	wp_insert_comment(['comment_post_ID' => $id, 'comment_type' => 'trackback', 'comment_author' => 'A Trackback', 'comment_author_url' => 'https://example.net/tb',
		'comment_content' => "<strong>Short</strong>\\ntrackback", 'comment_approved' => 1, 'comment_date' => '2026-12-21 09:00:00', 'comment_date_gmt' => '2026-12-21 09:00:00']);
	if ($n) wp_insert_comment(['comment_post_ID' => $id, 'comment_author' => 'Reader', 'comment_author_email' => 'reader@example.com', 'comment_content' => 'A comment beside the pings.',
		'comment_approved' => 1, 'comment_date' => '2026-12-21 10:00:00', 'comment_date_gmt' => '2026-12-21 10:00:00']);
}`;
const V = '_builder_version="4.27.6" _module_preset="default"';
const COMMENTS_PAGE = `[et_pb_section fb_built="1" ${V}][et_pb_row ${V}][et_pb_column type="4_4" ${V}][et_pb_comments ${V}][/et_pb_comments][/et_pb_column][/et_pb_row][/et_pb_section]`;

test('Divi: trackbacks and pingbacks under a post and a Comments module', async ({ browser }) => {
	activate('Divi');
	const before = { post: Math.max(maxId(REF, 'posts', 'ID'), maxId(OURS, 'posts', 'ID')), comment: Math.max(maxId(REF, 'comments', 'comment_ID'), maxId(OURS, 'comments', 'comment_ID')) };
	const walk = Number(wpcli('eval', "echo get_page_by_path('a-walk-in-the-park', OBJECT, 'post')->ID;"));
	const count = (base: string) => (base === REF ? wpcli('eval', `echo get_post(${walk})->comment_count;`) : String(d1(`SELECT comment_count FROM wp_posts WHERE ID = ${walk}`)[0].comment_count));
	const walk_count = { [REF]: count(REF), [OURS]: count(OURS) };
	try {
		wpcli('eval', `global $wpdb; $wpdb->query("ALTER TABLE $wpdb->posts AUTO_INCREMENT = ${before.post + 1}"); $wpdb->query("ALTER TABLE $wpdb->comments AUTO_INCREMENT = ${before.comment + 1}");`);
		wpcli('eval', PINGS(COMMENTS_PAGE));
		// The reference's new rows (its URLs as ours), into ours; the walk's comment count as the reference has it now.
		const rows = JSON.parse(wpcli('eval', `global $wpdb; echo json_encode([
			'posts' => $wpdb->get_results("SELECT * FROM $wpdb->posts WHERE ID > ${before.post}", ARRAY_A),
			'postmeta' => $wpdb->get_results("SELECT * FROM $wpdb->postmeta WHERE post_id > ${before.post}", ARRAY_A),
			'comments' => $wpdb->get_results("SELECT * FROM $wpdb->comments WHERE comment_ID > ${before.comment}", ARRAY_A),
		]);`).replaceAll(REF.replaceAll('/', '\\/'), OURS.replaceAll('/', '\\/'))) as Record<string, Record<string, string | null>[]>;
		const q = (v: string | null) => (v === null ? 'NULL' : `'${v.replace(/'/g, "''")}'`);
		for (const [t, list] of Object.entries(rows)) for (const row of list) d1(`INSERT INTO wp_${t} (${Object.keys(row).join(', ')}) VALUES (${Object.values(row).map(q).join(', ')})`);
		d1(`UPDATE wp_posts SET comment_count = ${count(REF)} WHERE ID = ${walk}`);
		const paths: [string, string][] = [['divi-pings-post', '/2026/10/04/a-walk-in-the-park/'], ['divi-pings-module', '/pinged-page/']];
		for (const base of [REF, OURS]) for (const [, path] of paths) await fetch(base + path); // (Divi writes its page caches on the first view)
		for (const [name, path] of paths) {
			await compare(browser, name, (page, base) => view(page, base + path));
			htmldiff(path);
		}
	} finally {
		for (const base of [REF, OURS]) {
			sql(base, `DELETE FROM wp_comments WHERE comment_ID > ${before.comment}`);
			sql(base, `DELETE FROM wp_postmeta WHERE post_id > ${before.post}`);
			sql(base, `DELETE FROM wp_posts WHERE ID > ${before.post}`);
			sql(base, `UPDATE wp_posts SET comment_count = ${walk_count[base]} WHERE ID = ${walk}`);
		}
		activate('ipsum');
	}
});

// ---- The Customizer's fonts ----

// A heading font that was renamed (Roboto Light: Roboto at 100), Google fonts for the body and the secondary menu, websafe ones
// for the buttons (Trebuchet, with its MS name) and the main menu, and a font Divi does not know for the slide-in menu.
const FONTS = { heading_font: 'Roboto Light', body_font: 'Open Sans', all_buttons_font: 'Trebuchet', primary_nav_font: 'Georgia', secondary_nav_font: 'Lato', slide_nav_font: 'A Font Nobody Has' };

test("Divi: the Customizer's fonts on the site", async ({ browser }) => {
	activate('Divi');
	const et_divi = { [REF]: getRawOption(REF, 'et_divi')!, [OURS]: getRawOption(OURS, 'et_divi')! };
	try {
		wpcli('eval', `$o = get_option('et_divi'); foreach (json_decode(base64_decode('${b64(FONTS)}'), true) as $k => $v) $o[$k] = $v; update_option('et_divi', $o);`);
		putRawOption(OURS, 'et_divi', getRawOption(REF, 'et_divi')!);
		// Divi's et-cache emptied (switching away and back), each page then viewed once: its Customizer CSS file is written again.
		activate('ipsum');
		activate('Divi');
		const paths: [string, string][] = [['divi-fonts-home', '/'], ['divi-fonts-post', '/2026/10/04/a-walk-in-the-park/']];
		for (const base of [REF, OURS]) for (const [, path] of paths) await fetch(base + path);
		for (const [name, path] of paths) {
			await compare(browser, name, (page, base) => view(page, base + path));
			htmldiff(path);
		}
		// The Customizer CSS, from its et-cache file.
		const css: string[] = [];
		for (const base of [REF, OURS]) {
			const href = /id="et-divi-customizer-global-cached-inline-styles" href="([^"]+)"/.exec(await (await fetch(`${base}/`)).text())?.[1];
			expect(href, `${base}: the Customizer CSS link`).toBeTruthy();
			css.push(await (await fetch(href!)).text());
		}
		expect(css[1]).toBe(css[0]);
		expect(css[0]).toContain("font-family:'Roboto'");
	} finally {
		for (const base of [REF, OURS]) putRawOption(base, 'et_divi', et_divi[base]);
		activate('ipsum');
	}
});
