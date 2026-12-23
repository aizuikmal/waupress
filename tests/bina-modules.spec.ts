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
// A fullwidth module goes straight into a fullwidth section.
const wrap_fullwidth = (module: string) => `[et_pb_section fb_built="1" fullwidth="on" ${V}]${module}[/et_pb_section]`;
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
	// Batch 2 (10f3). A network as the Visual Builder saves it: its color as background_color, the module's link target and
	// follow button repeated on it.
	'bina-case-social-1': wrap(`[et_pb_social_media_follow ${V}][et_pb_social_media_follow_network social_network="facebook" url="https://www.facebook.com/" background_color="#3b5998" follow_button="off" url_new_window="on" ${V}]facebook[/et_pb_social_media_follow_network][et_pb_social_media_follow_network social_network="twitter" url="https://x.com/" background_color="#000000" follow_button="off" url_new_window="on" ${V}]twitter[/et_pb_social_media_follow_network][et_pb_social_media_follow_network social_network="github" url="https://github.com/" background_color="#333333" follow_button="off" url_new_window="on" ${V}]github[/et_pb_social_media_follow_network][/et_pb_social_media_follow]`),
	'bina-case-social-2': wrap(`[et_pb_social_media_follow url_new_window="off" follow_button="on" ${V}][et_pb_social_media_follow_network social_network="linkedin" url="https://www.linkedin.com/" background_color="#007bb6" follow_button="on" url_new_window="off" ${V}]linkedin[/et_pb_social_media_follow_network][et_pb_social_media_follow_network social_network="youtube" background_color="#a82400" follow_button="on" url_new_window="off" ${V}]youtube[/et_pb_social_media_follow_network][/et_pb_social_media_follow]`),
	'bina-case-fullwidth-header-1': wrap_fullwidth(`[et_pb_fullwidth_header title="Welcome to BINA" subhead="Fullwidth, from the edge" button_one_text="Start" button_one_url="https://example.com/" button_two_text="Learn more" button_two_url="#more" ${V}]<p>The header's own words.</p>[/et_pb_fullwidth_header]`),
	'bina-case-fullwidth-header-2': wrap_fullwidth(`[et_pb_fullwidth_header title="Centered" text_orientation="center" content_orientation="bottom" logo_image_url="${LOGO}" logo_alt_text="Divi logo" background_color="#0b1f3a" ${V}][/et_pb_fullwidth_header]`) + wrap(`[et_pb_text ${V}]<p>A regular section below.</p>[/et_pb_text]`),
	'bina-case-slider-1': wrap(`[et_pb_slider ${V}][et_pb_slide heading="First slide" button_text="Read more" button_link="https://example.com/" ${V}]<p>The first slide's words.</p>[/et_pb_slide][et_pb_slide heading="Second slide" background_color="#0b1f3a" ${V}]<p>A darker one.</p>[/et_pb_slide][/et_pb_slider]`),
	'bina-case-slider-2': wrap(`[et_pb_slider show_arrows="off" auto="on" auto_speed="5000" ${V}][et_pb_slide heading="With an image" image="${LOGO}" image_alt="Divi logo" alignment="bottom" background_layout="light" background_color="#f5c542" url_new_window="on" button_text="Go" button_link="https://example.com/" ${V}]<p>Light text on a light slide.</p>[/et_pb_slide][/et_pb_slider]`),
	// A contact form without its captcha (random numbers on each view); its nonce differs on each site (tools/htmldiff.ts).
	'bina-case-contact-form-1': wrap(`[et_pb_contact_form title="Write to us" email="admin@example.com" captcha="off" _unique_id="2c0a6f1e-6f1c-4b8e-9a51-0d3c2f1b7e10" ${V}][et_pb_contact_field field_id="Name" field_title="Name" ${V}][/et_pb_contact_field][et_pb_contact_field field_id="Email" field_title="Email Address" field_type="email" ${V}][/et_pb_contact_field][et_pb_contact_field field_id="Message" field_title="Message" field_type="text" fullwidth_field="on" ${V}][/et_pb_contact_field][/et_pb_contact_form]`),
	'bina-case-contact-form-2': wrap(`[et_pb_contact_form captcha="off" submit_button_text="Send it" ${V}][et_pb_contact_field field_id="Phone" field_title="Phone" allowed_symbols="numbers" min_length="7" max_length="15" required_mark="off" fullwidth_field="on" ${V}][/et_pb_contact_field][/et_pb_contact_form][et_pb_contact_form captcha="off" ${V}][et_pb_contact_field ${V}][/et_pb_contact_field][/et_pb_contact_form]`),
	// The site has no menus: the module shows Divi's fallback (the pages and categories), as the header does.
	'bina-case-menu-1': wrap(`[et_pb_menu ${V}][/et_pb_menu]`),
	'bina-case-menu-2': wrap(`[et_pb_menu menu_id="999" menu_style="centered" submenu_direction="upwards" ${V}][/et_pb_menu]`),
	// Batch 3 (10f4a). The Countdown Timers end in the past (their scripts show zeros: the screens do not tick).
	'bina-case-number-counter-1': wrap(`[et_pb_number_counter title="Sites served" number="75" ${V}][/et_pb_number_counter]`),
	'bina-case-number-counter-2': wrap(`[et_pb_number_counter title="Pages &amp; posts" number="1,250" percent_sign="off" ${V}][/et_pb_number_counter][et_pb_number_counter number="40%" ${V}][/et_pb_number_counter]`),
	'bina-case-circle-counter-1': wrap(`[et_pb_circle_counter title="Coverage" number="80" ${V}][/et_pb_circle_counter]`),
	'bina-case-circle-counter-2': wrap(`[et_pb_circle_counter number="35" percent_sign="off" ${V}][/et_pb_circle_counter][et_pb_circle_counter title="Done" number="100%" ${V}][/et_pb_circle_counter]`),
	'bina-case-bar-counters-1': wrap(`[et_pb_counters ${V}][et_pb_counter percent="80" ${V}]Design[/et_pb_counter][et_pb_counter percent="55%" ${V}]Code &amp; tests[/et_pb_counter][et_pb_counter ${V}]Empty[/et_pb_counter][/et_pb_counters]`),
	'bina-case-bar-counters-2': wrap(`[et_pb_counters use_percentages="off" ${V}][et_pb_counter percent="30" ${V}]Without the numbers[/et_pb_counter][/et_pb_counters]`),
	'bina-case-countdown-timer-1': wrap(`[et_pb_countdown_timer title="Launched" date_time="2025-01-01 00:00" ${V}][/et_pb_countdown_timer]`),
	'bina-case-countdown-timer-2': wrap(`[et_pb_countdown_timer date_time="2020-02-29 12:30" ${V}][/et_pb_countdown_timer]`),
	'bina-case-heading-1': wrap(`[et_pb_heading title="Built at the edge" ${V}][/et_pb_heading]`),
	'bina-case-heading-2': wrap(`[et_pb_heading title="A linked heading" title_level="h3" url="https://example.com/" url_new_window="on" ${V}][/et_pb_heading][et_pb_heading title="Plain h5" title_level="h5" ${V}][/et_pb_heading]`),
	'bina-case-icon-1': wrap(`[et_pb_icon ${V}][/et_pb_icon]`),
	'bina-case-icon-2': wrap(`[et_pb_icon font_icon="&#xe08e;||divi||400" icon_color="#0b1f3a" align="left" url="https://example.com/" url_new_window="on" title_text="Listen" ${V}][/et_pb_icon][et_pb_icon font_icon="&#xe035;||divi||400" align="right" ${V}][/et_pb_icon]`),
	'bina-case-search-1': wrap(`[et_pb_search ${V}][/et_pb_search]`),
	'bina-case-search-2': wrap(`[et_pb_search placeholder="Search the site" show_button="off" exclude_pages="on" ${V}][/et_pb_search]`),
	// The site's first widget area (the theme's sidebar) and an empty one.
	'bina-case-sidebar-1': wrap(`[et_pb_sidebar ${V}][/et_pb_sidebar]`),
	'bina-case-sidebar-2': wrap(`[et_pb_sidebar area="sidebar-2" orientation="right" show_border="off" ${V}][/et_pb_sidebar]`),
	'bina-case-team-member-1': wrap(`[et_pb_team_member name="Jane Doe" position="Editor" image_url="${LOGO}" facebook_url="https://www.facebook.com/" twitter_url="https://x.com/" linkedin_url="https://www.linkedin.com/" ${V}]<p>Writes the words.</p>[/et_pb_team_member]`),
	'bina-case-team-member-2': wrap(`[et_pb_team_member name="John Roe" ${V}][/et_pb_team_member]`),
	'bina-case-pricing-tables-1': wrap(`[et_pb_pricing_tables ${V}][et_pb_pricing_table title="Basic" subtitle="To start" currency="$" per="mo" sum="9" button_url="https://example.com/" button_text="Sign up" ${V}]+ One site\n+ Updates\n- Support[/et_pb_pricing_table][et_pb_pricing_table featured="on" title="Pro" currency="$" per="mo" sum="29" button_url="https://example.com/pro" button_text="Go pro" url_new_window="on" ${V}]+ Ten sites\n+ Updates\n+ Support[/et_pb_pricing_table][/et_pb_pricing_tables]`),
	'bina-case-pricing-tables-2': wrap(`[et_pb_pricing_tables show_bullet="off" show_featured_drop_shadow="off" ${V}][et_pb_pricing_table title="Only" sum="0" button_text="No URL" ${V}]+ Everything[/et_pb_pricing_table][et_pb_pricing_table title="Second" featured="on" ${V}][/et_pb_pricing_table][/et_pb_pricing_tables]`),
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

test('BINA pages: the structure elements and the batch-1, batch-2 and batch-3 modules', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const sessions = { [REF]: await session(REF), [OURS]: await session(OURS) };
	const made: Record<string, Record<string, number>> = {};
	try {
		// BINA_CASES=<regex>: only the cases whose slug matches (while working on a module).
		for (const [slug, content] of Object.entries(CASES).filter(([slug]) => new RegExp(process.env.BINA_CASES ?? '').test(slug))) {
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
