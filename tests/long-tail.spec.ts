// Long-tail ports, side by side with the reference, Divi active: a page on the Blank Page template, a single project, the
// Portfolio modules limited to project categories, Divi's legacy shortcodes, a post made with the builder with comments,
// a post split into pages (<!--nextpage-->, with a more tag), Divi's post info line (author, date, categories, comments),
// a meta box the user moved in the block editor, and on Appearance → Menus: a box with more than 50 pages (its page
// links), a quick search for several words and a post type archive added to a menu. The data is made on the reference
// through WordPress's own functions and cloned into ours (tools/clone-ref.ts). The starting data and Ipsum are put back.
import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { compare, OURS, REF } from './compare';
import { getRawOption, putRawOption, setUserMeta, wpcli } from './sites';
import globalSetup from './global-setup';

test.setTimeout(900_000);
test.use({ actionTimeout: 30_000 });
const mask = ['#wp-admin-bar-wp-logo', '#footer-thankyou'];

const DATA = `
$page = fn($title, $extra = []) => wp_insert_post($extra + ['post_type' => 'page', 'post_title' => $title, 'post_status' => 'publish', 'post_author' => 1,
	'post_content' => "<!-- wp:paragraph --><p>About $title.</p><!-- /wp:paragraph -->", 'post_date' => '2026-12-01 09:00:00', 'post_date_gmt' => '2026-12-01 09:00:00']);
$page('Blank canvas', ['page_template' => 'page-template-blank.php']);
for ($i = 1; $i <= 52; $i++) $page(sprintf('Filler page %02d', $i));
$cat = wp_insert_term('Harbours', 'project_category')['term_id'];
$tag = wp_insert_term('Photography', 'project_tag')['term_id'];
foreach ([['Harbour project', '2026-12-02 09:00:00'], ['River project', '2026-12-03 09:00:00'], ['Hill project', '2026-12-04 09:00:00']] as [$title, $day]) {
	$id = wp_insert_post(['post_type' => 'project', 'post_title' => $title, 'post_status' => 'publish', 'post_author' => 1, 'post_date' => $day, 'post_date_gmt' => $day,
		'post_content' => "<!-- wp:paragraph --><p>About $title.</p><!-- /wp:paragraph -->"]);
	wp_set_object_terms($id, [$cat], 'project_category');
	wp_set_object_terms($id, [$tag], 'project_tag');
}
$rivers = wp_insert_term('Rivers', 'project_category')['term_id'];
wp_set_object_terms(get_page_by_path('river-project', OBJECT, 'project')->ID, [$cat, $rivers], 'project_category');
$v = '_builder_version="4.27.6" _module_preset="default"';
$portfolios = wp_insert_post(['post_type' => 'page', 'post_title' => 'Portfolios by category', 'post_status' => 'publish', 'post_author' => 1, 'post_date' => '2026-12-05 09:00:00', 'post_date_gmt' => '2026-12-05 09:00:00',
	'post_content' => "[et_pb_section fb_built=\\"1\\" $v][et_pb_row $v][et_pb_column type=\\"4_4\\" $v][et_pb_portfolio include_categories=\\"$rivers\\" $v][/et_pb_portfolio][et_pb_filterable_portfolio include_categories=\\"$cat,$rivers\\" $v][/et_pb_filterable_portfolio][/et_pb_column][/et_pb_row][/et_pb_section][et_pb_section fb_built=\\"1\\" fullwidth=\\"on\\" $v][et_pb_fullwidth_portfolio include_categories=\\"$rivers\\" $v][/et_pb_fullwidth_portfolio][/et_pb_section]"]);
update_post_meta($portfolios, '_et_pb_use_builder', 'on');
$built = wp_insert_post(['post_title' => 'Built post', 'post_status' => 'publish', 'post_author' => 1, 'post_date' => '2026-12-06 09:00:00', 'post_date_gmt' => '2026-12-06 09:00:00',
	'post_content' => "[et_pb_section fb_built=\\"1\\" $v][et_pb_row $v][et_pb_column type=\\"4_4\\" $v][et_pb_text $v]<p>Made with the builder.</p>[/et_pb_text][/et_pb_column][/et_pb_row][/et_pb_section]"]);
update_post_meta($built, '_et_pb_use_builder', 'on');
foreach ([['Dana', '2026-12-07 08:00:00'], ['Eli', '2026-12-07 09:00:00']] as [$who, $day]) wp_insert_comment(['comment_post_ID' => $built, 'comment_author' => $who,
	'comment_author_email' => strtolower($who) . '@example.com', 'comment_content' => "A comment from $who.", 'comment_approved' => '1', 'comment_date' => $day, 'comment_date_gmt' => $day]);
wp_insert_post(['post_title' => 'Split story', 'post_status' => 'publish', 'post_author' => 1, 'post_date' => '2026-12-20 10:00:00', 'post_date_gmt' => '2026-12-20 10:00:00',
	'post_category' => [get_cat_ID('News')],
	'post_content' => "<!-- wp:paragraph --><p>The first part.</p><!-- /wp:paragraph -->\\n\\n<!-- wp:more -->\\n<!--more-->\\n<!-- /wp:more -->\\n\\n<!-- wp:paragraph --><p>After the more tag.</p><!-- /wp:paragraph -->\\n\\n<!-- wp:nextpage -->\\n<!--nextpage-->\\n<!-- /wp:nextpage -->\\n\\n<!-- wp:paragraph --><p>The second part.</p><!-- /wp:paragraph -->\\n\\n<!-- wp:nextpage -->\\n<!--nextpage-->\\n<!-- /wp:nextpage -->\\n\\n<!-- wp:paragraph --><p>The third part.</p><!-- /wp:paragraph -->"]);
wp_insert_post(['post_title' => 'Legacy shortcodes', 'post_status' => 'publish', 'post_author' => 1, 'post_date' => '2026-01-04 09:00:00', 'post_date_gmt' => '2026-01-04 09:00:00',
	'post_content' => '[one_half]Left half[/one_half][one_half_last]Right half[/one_half_last]

[box type="info" class="mine"]A boxed note.[/box]

[button link="https://example.com/" color="green" newwindow="yes"]Go there[/button] [button type="icon" icon="info"]Info[/button]

[tabs slidertype="left tabs"][tabcontainer][tabtext]One[/tabtext][tabtext]Two[/tabtext][/tabcontainer][tabcontent][tab]First tab.[/tab][tab]Second tab.[/tab][/tabcontent][/tabs]

[learn_more caption="Read more" state="open"]Hidden text.[/learn_more] A [tooltip text="The tip"]hover word[/tooltip]. [dropcap]D[/dropcap]rop cap.

[pricing_table][pricing title="Pro" price="9.99" desc="Monthly"][feature]Feature one[/feature][feature checkmark="x"]Not this[/feature][/pricing][/pricing_table]

[testimonial author="Ann" company="Acme"]Great work.[/testimonial][quote type="center"]Quoted words.[/quote]

[custom_list type="arrow"]<ul><li>An item</li></ul>[/custom_list][author][author_info]A short bio.[/author_info][/author]

[protected]Members only text.[/protected][slide]A slide.[/slide] [retweet] [feedburner name="mine"]']);
wp_insert_post(['post_title' => 'A walk by the old park', 'post_status' => 'publish', 'post_author' => 1, 'post_date' => '2026-12-21 10:00:00', 'post_date_gmt' => '2026-12-21 10:00:00']);
wp_create_nav_menu('Main');
`;

// What a test made is taken away again: both sites back to the run's starting data (tests/global-setup.ts), Ipsum active.
function restore() {
	if (!process.env.SKIP_RESET) globalSetup();
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
}

// The page's HTML on both sites (hosts and nonces normalised by tools/htmldiff.ts), on its second view: Divi writes a page's
// Critical CSS file on the first (a file ours may still have from an earlier run, the reset not clearing its et-cache).
function sameHtml(path: string, ...flags: string[]) {
	execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path, ...flags], { encoding: 'utf8' });
	const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path, '--all', ...flags], { encoding: 'utf8' });
	expect(out.startsWith('identical:'), out).toBe(true);
}
const permalink = (slug: string, type = 'post') => new URL(wpcli('eval', `echo get_permalink(get_page_by_path('${slug}', OBJECT, '${type}'));`)).pathname;
const idOf = (slug: string, type: string) => wpcli('eval', `echo get_page_by_path('${slug}', OBJECT, '${type}')->ID;`);

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.waitForLoadState('load');
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
async function menus(page: Page, base: string, path = '') {
	await login(page, base);
	await page.goto(`${base}/wp-admin/nav-menus.php${path}`);
	await page.waitForLoadState('load');
	await page.mouse.move(0, 790);
	await page.waitForTimeout(600);
}

test('Long tail: Blank Page, projects, paged posts, post info, meta box order, Menus paging and search', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	try {
		wpcli('--user=admin', 'eval', DATA);
		execFileSync('npx', ['tsx', 'tools/clone-ref.ts'], { stdio: 'inherit' });

		// Divi's Blank Page template: no header or footer.
		const blank = permalink('blank-canvas', 'page');
		sameHtml(blank);
		await compare(browser, 'long-tail-blank-page', async (page, base) => { await page.goto(base + blank); await page.waitForLoadState('load'); });

		// A single project: its categories, the Skills / Posted on box, the previous and next projects.
		const project = permalink('river-project', 'project');
		sameHtml(project);
		await compare(browser, 'long-tail-project', async (page, base) => { await page.goto(base + project); await page.waitForLoadState('load'); });

		// The Portfolio, Filterable Portfolio and Fullwidth Portfolio modules limited to project categories.
		const portfolios = permalink('portfolios-by-category', 'page');
		sameHtml(portfolios);
		await compare(browser, 'long-tail-portfolio-categories', async (page, base) => { await page.goto(base + portfolios); await page.waitForLoadState('load'); });

		// Divi's legacy ePanel shortcodes in a post, with their CSS and JS (et_do_legacy_shortcode).
		sameHtml(permalink('legacy-shortcodes'));
		await compare(browser, 'long-tail-legacy-shortcodes', async (page, base) => { await page.goto(base + permalink('legacy-shortcodes')); await page.waitForLoadState('load'); });

		// A post made with the builder, with comments (et_pb_add_non_builder_comment_class). It is on the blog's first page too,
		// where it makes Divi's late dynamic assets file (linked, deferred, after the critical CSS).
		sameHtml(permalink('built-post'));
		await compare(browser, 'long-tail-builder-post', async (page, base) => { await page.goto(base + permalink('built-post')); await page.waitForLoadState('load'); });

		// A post in three pages, with a more tag on the first: each page and its page links.
		const split = permalink('split-story');
		for (const path of [split, `${split}2/`, `${split}3/`]) sameHtml(path);
		await compare(browser, 'long-tail-nextpage-2', async (page, base) => { await page.goto(`${base}${split}2/`); await page.waitForLoadState('load'); });

		// Divi's post info line on, for single posts and for the blog (Theme Options' defaults).
		wpcli('eval', `$o = get_option('et_divi'); $o['divi_postinfo2'] = ['author', 'date', 'categories', 'comments']; $o['divi_postinfo1'] = ['author', 'date', 'categories']; update_option('et_divi', $o);`);
		putRawOption(OURS, 'et_divi', getRawOption(REF, 'et_divi')!);
		sameHtml(split);
		sameHtml(permalink('a-walk-in-the-park'));
		sameHtml('/');
		await compare(browser, 'long-tail-post-info', async (page, base) => { await page.goto(base + permalink('a-walk-in-the-park')); await page.waitForLoadState('load'); });

		// The block editor with Divi's Page Settings box moved by the user (meta-box-order_page) into the main column.
		for (const base of [REF, OURS]) setUserMeta(base, 1, 'meta-box-order_page', { side: '', normal: 'et_settings_meta_box', advanced: '' });
		sameHtml(`/wp-admin/post.php?post=${idOf('about', 'page')}&action=edit`, '--login', '--editor', '--brand');

		// Menus: every box shown, the Pages box with 53 more pages than fit: its View All pages, the first and the second.
		for (const base of [REF, OURS]) setUserMeta(base, 1, 'metaboxhidden_nav-menus', []);
		sameHtml('/wp-admin/nav-menus.php', '--login', '--brand');
		sameHtml('/wp-admin/nav-menus.php?page-tab=all&paged=2', '--login', '--brand');
		await compare(browser, 'long-tail-menus-paged', async (page, base) => {
			await menus(page, base, '?page-tab=all&paged=2');
			await page.click('#add-post-type-page .accordion-section-title');
			await page.waitForTimeout(400);
		}, { mask });

		// The Posts box's quick search for two words (ajax), then the Projects archive added to the menu.
		await compare(browser, 'long-tail-menus-search', async (page, base) => {
			await menus(page, base);
			await page.click('#add-post-type-post .accordion-section-title');
			await page.click('#posttype-post-tabs a[data-type="tabs-panel-posttype-post-search"]');
			await page.fill('#quick-search-posttype-post', 'walk park');
			await page.waitForSelector('#post-search-checklist li');
			await page.waitForTimeout(800);
		}, { mask });
		await compare(browser, 'long-tail-menus-archive', async (page, base) => {
			await menus(page, base);
			await page.click('#add-post-type-project .accordion-section-title');
			await page.click('#posttype-project-tabs a[data-type="project-all"]');
			await page.locator('#projectchecklist > li:first-child input.menu-item-checkbox').check(); // the archive, first
			await page.click('#posttype-project .submit-add-to-menu');
			await page.waitForSelector('#menu-to-edit > li');
			await page.waitForTimeout(600);
		}, { mask });
	} finally {
		restore();
	}
});

// Classic widgets in Divi's sidebars, as a site imported from an older WordPress has them: WordPress's Search, Meta, Recent
// Posts, Recent Comments, Archives and Categories (as lists and dropdowns), Pages, Navigation Menu, Text (visual and legacy) and
// Custom HTML, Tag Cloud, Calendar, and Divi's About Me,
// Adsense and Advertisement. The pages that show them, and each widget's form and preview for the Legacy Widget block
// (widget-types/<id>/encode, with an instance and with its form posted).
const WIDGETS = `
$menu = wp_get_nav_menu_object('Main') ?: wp_get_nav_menu_object(wp_create_nav_menu('Main'));
wp_update_nav_menu_item($menu->term_id, 0, ['menu-item-title' => 'Example', 'menu-item-url' => 'https://example.com/', 'menu-item-status' => 'publish']);
$w = fn($base, $instances) => update_option("widget_$base", $instances + ['_multiwidget' => 1]);
$w('search', [2 => ['title' => 'Find & search']]);
$w('meta', [2 => ['title' => '']]);
$w('recent-posts', [2 => ['title' => 'Latest "news"', 'number' => 3, 'show_date' => true]]);
$w('recent-comments', [2 => ['title' => '', 'number' => 5]]);
$w('archives', [2 => ['title' => '', 'count' => 1, 'dropdown' => 0], 3 => ['title' => 'Months', 'count' => 0, 'dropdown' => 1]]);
$w('categories', [2 => ['title' => 'Topics', 'count' => 1, 'hierarchical' => 1, 'dropdown' => 0], 3 => ['title' => '', 'count' => 1, 'hierarchical' => 1, 'dropdown' => 1],
	4 => ['title' => 'Flat', 'count' => 0, 'hierarchical' => 0, 'dropdown' => 1]]);
$w('pages', [2 => ['title' => '', 'sortby' => 'post_title', 'exclude' => '']]);
$w('nav_menu', [2 => ['title' => 'Links', 'nav_menu' => $menu->term_id]]);
$w('aboutmewidget', [2 => ['title' => 'Me', 'imagePath' => '', 'aboutText' => '<p>Hello, <em>reader</em>.</p>']]);
$w('adsensewidget', [2 => ['title' => 'Ads', 'adsenseCode' => '<span class="ad">An ad</span>']]);
$ad = ['title' => '', 'use_relpath' => 0, 'new_window' => 1];
foreach (['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'] as $n) foreach (['Path', 'Url', 'Title', 'Alt'] as $f) $ad["banner$n$f"] = '';
$ad['bannerOnePath'] = 'https://example.com/banner.png'; $ad['bannerOneUrl'] = 'https://example.com/'; $ad['bannerTwoPath'] = 'https://example.com/second.png';
$w('advwidget', [2 => $ad]);
$w('text', [2 => ['title' => 'Visual', 'text' => "<p>Made in the <strong>visual</strong> editor.</p>", 'filter' => true, 'visual' => true],
	3 => ['title' => '', 'text' => "Legacy text\non two lines", 'filter' => true]]);
$w('custom_html', [2 => ['title' => 'HTML', 'content' => '<div class="mine">Custom <b>HTML</b></div>']]);
$w('calendar', [2 => ['title' => 'When']]);
$w('tag_cloud', [2 => ['title' => '', 'count' => 1, 'taxonomy' => 'post_tag'], 3 => ['title' => 'Topics cloud', 'count' => 0, 'taxonomy' => 'category']]);
$s = get_option('sidebars_widgets');
$s['sidebar-1'] = ['search-2', 'meta-2', 'recent-posts-2', 'recent-comments-2', 'archives-2', 'archives-3', 'categories-2', 'categories-3', 'categories-4', 'pages-2', 'nav_menu-2', 'text-2', 'text-3', 'custom_html-2', 'tag_cloud-2', 'tag_cloud-3', 'calendar-2'];
$s['sidebar-2'] = ['aboutmewidget-2', 'adsensewidget-2', 'advwidget-2'];
update_option('sidebars_widgets', $s);
// The Widgets screen's save clears Divi's et-cache files (widget_update_callback); update_option() does not, so a page file the
// reference kept from an earlier test (made with other widgets) would still be served: cleared as that save would. (Ours makes
// its files again when the widgets change.)
ET_Core_PageResource::remove_static_resources('all', 'all', true);
`;

// (each answer checked, the test failing at the end with every difference)
function sameRest(path: string, data: unknown) {
	const out = execFileSync('npx', ['tsx', 'tools/restdiff.ts', path, '--all', '--method=POST', `--data=${JSON.stringify(data)}`], { encoding: 'utf8' });
	expect.soft(out.startsWith('identical:'), out).toBe(true);
}

test('Long tail: classic widgets in Divi\'s sidebars, their forms and previews', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	try {
		wpcli('--user=admin', 'eval', WIDGETS);
		execFileSync('npx', ['tsx', 'tools/clone-ref.ts'], { stdio: 'inherit' });
		const post = permalink('a-walk-in-the-park');
		for (const path of ['/', post, '/2026/11/']) sameHtml(path);
		await compare(browser, 'long-tail-widgets', async (page, base) => { await page.goto(base + post); await page.waitForLoadState('load'); });
		const instances: Record<string, Record<string, unknown>> = {
			search: { title: 'Find' }, meta: {}, 'recent-posts': { title: '', number: 2, show_date: false }, 'recent-comments': { number: 2 },
			archives: { dropdown: 1, count: 1 }, categories: { count: 0 }, pages: { sortby: 'ID', exclude: '' }, nav_menu: {},
			aboutmewidget: { aboutText: 'Hi' }, adsensewidget: {}, advwidget: { bannerOnePath: 'https://example.com/b.png' },
			text: { title: 'T', text: '<p>Hi &amp; bye</p>', filter: true, visual: true }, custom_html: { content: '<i>x</i>' }, tag_cloud: { taxonomy: 'category', count: 1 }, calendar: { title: 'Cal' },
		};
		sameRest('/wp/v2/widget-types/text/encode', { instance: { raw: { text: 'a\nb', filter: false } }, number: 3 });
		for (const [id, raw] of Object.entries(instances)) {
			sameRest(`/wp/v2/widget-types/${id}/encode`, { instance: { raw }, number: 2 });
			sameRest(`/wp/v2/widget-types/${id}/encode`, { instance: {}, number: 2, form_data: `widget-${id}[2][title]=A+%26+B` });
		}
	} finally {
		restore();
	}
});

// wp_kses() for users without unfiltered_html (authors, contributors) on unusual HTML: block delimiters with attributes,
// foreign content, templates, NOSCRIPT and PLAINTEXT, PRE's leading newline, TEXTAREA, comments of every kind, incomplete input,
// attribute constraints and bindings; the post context and an explicit list. The reference's wp_kses() and ours on each.
const KSES_CASES: [string, string | Record<string, Record<string, unknown>>][] = [
	['<!-- wp:paragraph {"align":"center","className":"a<b> & c"} --><p class="has-text-align-center">Hi</p><!-- /wp:paragraph -->', 'post'],
	['<!-- wp:image {"id":5,"sizeSlug":"large","linkDestination":"none"} --><figure class="wp-block-image size-large"><img src="https://example.com/a.jpg" alt="" class="wp-image-5"/></figure><!-- /wp:image -->', 'post'],
	['<!-- wp:columns --><div class="wp-block-columns"><!-- wp:column {"width":"66.66%"} --><div class="wp-block-column"></div><!-- /wp:column --></div>', 'post'],
	['<!--wp:spacer /--><!-- wp:my-plugin/thing {"html":"<script>x</script>","list":[1,2,{"a":"--"}],"empty":{}} /--><!-- /wp:orphan -->', 'post'],
	['<p>A <svg><circle r="1"/></svg> and <math><mi>x</mi></math> b</p><svg><p>escape</p></svg>tail', 'post'],
	['<template><p>t</p></template><noscript><p>n</p></noscript>after', 'post'],
	['<plaintext><b>raw</b> & more', 'post'],
	['<pre>\nfirst line\n</pre><pre>&#10;second</pre><listing>\n</listing>', 'post'],
	['<textarea name="x">a <b> &amp; c\r\n</textarea><title>T &lt;</title>', 'post'],
	['<!-- ok --><!--> <!---> <!-- bad --!> <!x> <?php echo 1; ?> <?xml-stylesheet x?> </ funky> </> <!DOCTYPE html> <![CDATA[x]]>', 'post'],
	['<p>unclosed <a href="https://example.com/', 'post'],
	['<p>open comment <!-- never', 'post'],
	['<object data="https://example.com/a.pdf" type="application/pdf"></object><object data="x.swf"></object><a download="no" href="#">d</a><a download>d</a>', 'post'],
	['<div data-x="1" data-wp-bind--hidden="state.h" data-wp-bind--data-y="z" data-Bad="2">d</div><script>alert(1)</script><style>p{}</style>', 'post'],
	['<b>Bold</b> <span class="a" style="color:red;position:fixed" onclick="x">s</span> <a href="javascript:alert(1)" title="t &amp; u">a</a>', 'post'],
	['<strong>Join</strong> <a href="https://example.com/" target="_blank" rel="noopener">here</a> <em>now</em> <img src="x.png">', { a: { href: {}, title: {}, target: {}, rel: {} }, strong: {}, em: {}, span: { class: {}, maxlen: {} } }],
	['<span class="1234567890123">too long</span><span class="ok">ok</span><input type="5">', { span: { class: { maxlen: 10 } }, input: { type: { maxval: 4 } } }],
	['<p>Text & more &copy &#0039; &#X27; &unknown; <br/>line</p>', 'post'],
	// Block attributes that are floats (PHP prints them as serialize_precision -1 has them), big integers, integer-like keys in
	// their place, a lone surrogate (not JSON to PHP), too deep, INF.
	['<!-- wp:cover {"dimRatio":50,"focalPoint":{"x":0.5,"y":0.25},"minHeight":1.0,"scale":1e-5,"tiny":0.0001,"big":1e17,"bigger":12345678901234567890,"exact":9007199254740993,"neg":-0.0,"e":2.5E+3,"b":1,"2":"two","0":"zero"} --><div class="wp-block-cover"></div><!-- /wp:cover -->', 'post'],
	['<!-- wp:a {"x":[1.5,-3.75e-7,123456789012345678]} /--><!-- wp:b {"s":"\\ud800"} /--><!-- wp:c {"ok":"\\ud83d\\ude00"} /--><!-- wp:d {"inf":1e400} /-->', 'post'],
];
// et_get_allowed_localization_html_elements(): what et_get_safe_localization() lets through.
const LOCALIZATION = Object.fromEntries(Object.entries({ a: ['href', 'title', 'target', 'rel'], b: [], br: [], em: [], p: [], span: [], div: [], strong: [], code: [] })
	.map(([tag, attrs]) => [tag, Object.fromEntries([...attrs, 'id', 'class', 'style'].map(a => [a, {}]))]));
KSES_CASES.push(
	['Designed by <a title="Premium WordPress Themes" href="https://www.elegantthemes.com">Elegant Themes</a> | Powered by <a href="https://www.wordpress.org">WordPress</a>', LOCALIZATION],
	['<span style="color: red; behavior: url(x)" onclick="x">Red</span> & <A HREF=\'javascript:alert(1)\' target=_blank>x</A><br/><img src=x>', LOCALIZATION],
);

test('Long tail: wp_kses on unusual HTML (authors and contributors)', async () => {
	const php = JSON.parse(wpcli('eval', `$cases = json_decode(base64_decode('${Buffer.from(JSON.stringify(KSES_CASES)).toString('base64')}'), true); $out = []; foreach ($cases as [$html, $allowed]) $out[] = wp_kses($html, $allowed); echo wp_json_encode($out);`)) as string[];
	const ours = JSON.parse(execFileSync('npx', ['tsx', '-e', `import('./src/wp-includes/kses.ts').then(k => { k.wp_kses_set_site(process.env.OURS_URL ?? ''); const cases = JSON.parse(process.env.CASES); console.log(JSON.stringify(cases.map(([h, a]) => { try { return k.wp_kses(h, a); } catch (e) { return 'THROWS: ' + e.message; } }))); })`],
		{ encoding: 'utf8', env: { ...process.env, CASES: JSON.stringify(KSES_CASES) } })) as string[];
	KSES_CASES.forEach(([html], i) => expect.soft(ours[i], html).toBe(php[i].replaceAll(REF.replace(/^https?:\/\//, ''), OURS.replace(/^https?:\/\//, ''))));
});
