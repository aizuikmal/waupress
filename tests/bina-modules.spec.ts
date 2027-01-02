// Feature 10f: BINA (Divi's builder) pages, side by side with the reference: each case a page built with the builder
// (`_et_pb_use_builder` on), made on both sites over REST, viewed logged out and logged in (the second view: Divi writes
// its page caches on the first), its screen compared and its HTML identical but for the new page's own id. The pages go
// again after (this test's own data).
import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { compare, OURS, REF } from './compare';
import { login as log_in } from './login';
import { getRawOption, sql } from './sites';

test.setTimeout(2_400_000); // one test for every page: ~100 pages, logged out and in
test.use({ actionTimeout: 30_000, navigationTimeout: 60_000 });

const LOGO = '/wp-content/themes/Divi/images/logo.png';
const V = '_builder_version="4.27.6" _module_preset="default"';
// A fullwidth module goes straight into a fullwidth section.
const wrap_fullwidth = (module: string) => `[et_pb_section fb_built="1" fullwidth="on" ${V}]${module}[/et_pb_section]`;
const wrap = (module: string) => `[et_pb_section fb_built="1" ${V}][et_pb_row ${V}][et_pb_column type="4_4" ${V}]${module}[/et_pb_column][/et_pb_row][/et_pb_section]`;
// Ten modules: a section that reaches the fold (CriticalCSS: 100px a module, 1000px), so what follows is below it.
const FILLER = wrap(Array.from({ length: 10 }, (_, i) => `[et_pb_text ${V}]<p>Filler ${i + 1}.</p>[/et_pb_text]`).join(''));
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
	// Feature 13: the module's and a network's icon size and color, alignment and text color per device, hover and sticky.
	'bina-case-social-3': wrap(`[et_pb_social_media_follow use_icon_font_size="on" icon_font_size="24px" icon_font_size_tablet="20px" icon_font_size_last_edited="on|tablet" icon_color="#ffffff" icon_color__hover="#e02b20" icon_color__hover_enabled="on|hover" text_orientation="center" text_orientation_phone="left" text_orientation_last_edited="on|phone" background_layout="dark" background_layout__hover="light" background_layout__hover_enabled="on|hover" follow_button="on" ${V}][et_pb_social_media_follow_network social_network="facebook" url="https://www.facebook.com/" background_color="#3b5998" use_icon_font_size="on" icon_font_size="2em" icon_font_size__hover="3em" icon_font_size__hover_enabled="on|hover" ${V}]facebook[/et_pb_social_media_follow_network][et_pb_social_media_follow_network social_network="github" url="https://github.com/" background_color="#333333" ${V}]github[/et_pb_social_media_follow_network][/et_pb_social_media_follow]`),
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
	// A real menu ({{menu}}: made for the case on both sites, see make_menu): a page with a sub-menu item, a custom link.
	'bina-case-menu-3': wrap(`[et_pb_menu menu_id="{{menu}}" ${V}][/et_pb_menu]`),
	'bina-case-menu-4': wrap(`[et_pb_menu menu_id="{{menu}}" menu_style="inline_centered_logo" logo="${LOGO}" logo_alt="Logo" logo_url="https://example.com/" show_search_icon="on" show_cart_icon="on" active_link_color="#e02b20" dropdown_menu_bg_color="#f5f5f5" dropdown_menu_line_color="#2ea3f2" mobile_menu_bg_color="#eeeeee" search_icon_color="#e02b20" menu_text_color="#333333" menu_font_size="16px" dropdown_menu_animation="expand" ${V}][/et_pb_menu]`),
	// Batch 3 (10f4a). The Countdown Timers end in the past (their scripts show zeros: the screens do not tick).
	'bina-case-number-counter-1': wrap(`[et_pb_number_counter title="Sites served" number="75" ${V}][/et_pb_number_counter]`),
	'bina-case-number-counter-2': wrap(`[et_pb_number_counter title="Pages &amp; posts" number="1,250" percent_sign="off" ${V}][/et_pb_number_counter][et_pb_number_counter number="40%" ${V}][/et_pb_number_counter]`),
	'bina-case-circle-counter-1': wrap(`[et_pb_circle_counter title="Coverage" number="80" ${V}][/et_pb_circle_counter]`),
	'bina-case-circle-counter-2': wrap(`[et_pb_circle_counter number="35" percent_sign="off" ${V}][/et_pb_circle_counter][et_pb_circle_counter title="Done" number="100%" ${V}][/et_pb_circle_counter]`),
	'bina-case-bar-counters-1': wrap(`[et_pb_counters ${V}][et_pb_counter percent="80" ${V}]Design[/et_pb_counter][et_pb_counter percent="55%" ${V}]Code &amp; tests[/et_pb_counter][et_pb_counter ${V}]Empty[/et_pb_counter][/et_pb_counters]`),
	'bina-case-bar-counters-2': wrap(`[et_pb_counters use_percentages="off" ${V}][et_pb_counter percent="30" ${V}]Without the numbers[/et_pb_counter][/et_pb_counters]`),
	'bina-case-bar-counters-3': wrap(`[et_pb_counters bar_bg_color="#e02b20" bar_bg_color_tablet="#0c71c3" bar_bg_color_last_edited="on|tablet" bar_bg_color__hover="#29c4a9" bar_bg_color__hover_enabled="on|hover" text_orientation="right" text_orientation_tablet="center" text_orientation_last_edited="on|tablet" background_layout="dark" ${V}][et_pb_counter percent="60" text_orientation="justified" ${V}]Right aligned[/et_pb_counter][et_pb_counter percent="25" bar_background_color="#333333" ${V}]Own color[/et_pb_counter][/et_pb_counters]`),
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
	'bina-case-pricing-tables-3': wrap(`[et_pb_pricing_tables header_level="h3" featured_table_background_color="#0c71c3" featured_table_header_background_color="#29c4a9" featured_table_header_text_color="#ffffff" featured_table_text_color="#ffffff" featured_table_price_color="#ffffff" featured_table_bullet_color="#ffffff" header_background_color="#f4f4f4" header_background_color__hover="#e02b20" header_background_color__hover_enabled="on|hover" price_background_color="#eeeeee" bullet_color="#e02b20" text_orientation="center" show_featured_drop_shadow="on" show_featured_drop_shadow_phone="off" show_featured_drop_shadow_last_edited="on|phone" ${V}][et_pb_pricing_table title="Basic" sum="9" button_url="https://example.com/" button_text="Buy" header_level="h4" text_orientation="left" ${V}]+ One\n- Two[/et_pb_pricing_table][et_pb_pricing_table featured="on" title="Pro" sum="29" button_url="https://example.com/pro" button_text="Go" ${V}]+ All\n- None[/et_pb_pricing_table][/et_pb_pricing_tables]`),
	// Batch 3b (10f4b). The Blog lists the fixture posts (the sticky one first, the password-protected one with its form, the
	// private one for the logged-in view); category 2 is News (with its child Updates).
	'bina-case-blog-1': wrap(`[et_pb_blog posts_number="5" show_pagination="off" ${V}][/et_pb_blog]`),
	'bina-case-blog-2': wrap(`[et_pb_blog fullwidth="off" posts_number="6" include_categories="2" show_pagination="off" ${V}][/et_pb_blog]`),
	'bina-case-blog-3': wrap(`[et_pb_blog show_thumbnail="off" show_author="off" show_comments="on" meta_date="d/m/Y" excerpt_length="20" show_more="on" header_level="h3" ${V}][/et_pb_blog]`),
	// The page's own title and meta (its comments are closed: no count); it has no featured image (an empty, hidden one).
	'bina-case-post-title-1': wrap(`[et_pb_post_title ${V}][/et_pb_post_title]`),
	'bina-case-post-title-2': wrap(`[et_pb_post_title author="off" date_format="F j, Y" featured_placement="above" text_color="light" text_background="on" text_bg_color="#0b1f3a" title_level="h2" ${V}][/et_pb_post_title]`),
	'bina-case-fullwidth-post-title-1': wrap_fullwidth(`[et_pb_fullwidth_post_title ${V}][/et_pb_fullwidth_post_title]`),
	'bina-case-fullwidth-post-title-2': wrap_fullwidth(`[et_pb_fullwidth_post_title meta="off" featured_image="off" text_orientation="center" ${V}][/et_pb_fullwidth_post_title]`),
	// The previous and next pages (by date, then id: the pages this test made before, the install's Sample Page after).
	'bina-case-post-nav-1': wrap(`[et_pb_post_nav ${V}][/et_pb_post_nav]`),
	'bina-case-post-nav-2': wrap(`[et_pb_post_nav show_prev="off" next_text="Next: %title (%date)" ${V}][/et_pb_post_nav][et_pb_post_nav show_next="off" prev_text="&lt; %title" ${V}][/et_pb_post_nav]`),
	'bina-case-comments-1': wrap(`[et_pb_comments ${V}][/et_pb_comments]`),
	'bina-case-comments-2': wrap(`[et_pb_comments show_avatar="off" show_reply="off" show_count="off" show_meta="off" header_level="h3" ${V}][/et_pb_comments]`),
	// A module id, or the form's field ids are uniqid()s (different on each view). Logged in, the module says who is logged in.
	'bina-case-login-1': wrap(`[et_pb_login title="Members" module_id="login-one" ${V}]<p>Sign in to see more.</p>[/et_pb_login]`),
	'bina-case-login-2': wrap(`[et_pb_login current_page_redirect="on" use_background_color="off" background_layout="light" module_id="login-two" ${V}][/et_pb_login]`),
	'bina-case-fullwidth-code-1': wrap_fullwidth(`[et_pb_fullwidth_code ${V}]<div class="hello"><p>Wide &amp; "raw"</p><!-- [et_pb_line_break_holder] --><p>Second line</p></div>[/et_pb_fullwidth_code]`),
	'bina-case-fullwidth-image-1': wrap_fullwidth(`[et_pb_fullwidth_image src="${LOGO}" alt="Divi logo" title_text="The logo" ${V}][/et_pb_fullwidth_image]`),
	'bina-case-fullwidth-image-2': wrap_fullwidth(`[et_pb_fullwidth_image src="${LOGO}" url="https://example.com/" url_new_window="on" ${V}][/et_pb_fullwidth_image]`),
	// Outside a Theme Builder body layout the Post Content modules print an empty module.
	'bina-case-post-content-1': wrap(`[et_pb_post_content ${V}][/et_pb_post_content]`) + wrap_fullwidth(`[et_pb_fullwidth_post_content ${V}][/et_pb_fullwidth_post_content]`),
	// No Google Maps API key is set (Divi's default): the API script loads without one, as on the reference.
	'bina-case-map-1': wrap(`[et_pb_map address="Kuala Lumpur" address_lat="3.139003" address_lng="101.686855" ${V}][et_pb_map_pin title="KLCC" pin_address="KLCC" pin_address_lat="3.1578" pin_address_lng="101.7119" ${V}]<p>The towers.</p>[/et_pb_map_pin][/et_pb_map]`),
	'bina-case-fullwidth-map-1': wrap_fullwidth(`[et_pb_fullwidth_map address_lat="3.139003" address_lng="101.686855" zoom_level="12" mouse_wheel="off" use_grayscale_filter="on" grayscale_filter_amount="50" ${V}][/et_pb_fullwidth_map]`),
	// The site has no menus: Divi's fallback, as the Menu module's.
	'bina-case-fullwidth-menu-1': wrap_fullwidth(`[et_pb_fullwidth_menu ${V}][/et_pb_fullwidth_menu]`),
	'bina-case-fullwidth-menu-2': wrap_fullwidth(`[et_pb_fullwidth_menu menu_style="centered" fullwidth_menu="on" submenu_direction="upwards" ${V}][/et_pb_fullwidth_menu]`),
	'bina-case-fullwidth-menu-3': wrap_fullwidth(`[et_pb_fullwidth_menu menu_id="{{menu}}" ${V}][/et_pb_fullwidth_menu]`),
	'bina-case-fullwidth-menu-4': wrap_fullwidth(`[et_pb_fullwidth_menu menu_id="{{menu}}" menu_style="centered" fullwidth_menu="on" logo="${LOGO}" show_search_icon="on" background_color="#0c71c3" background_layout="dark" active_link_color="#ffffff" dropdown_menu_text_color="#333333" ${V}][/et_pb_fullwidth_menu]`),
	// The site has no projects: Divi's "No Results" template.
	'bina-case-portfolio-1': wrap(`[et_pb_portfolio ${V}][/et_pb_portfolio]`),
	'bina-case-portfolio-2': wrap(`[et_pb_portfolio fullwidth="off" posts_number="6" ${V}][/et_pb_portfolio]`),
	'bina-case-filterable-portfolio-1': wrap(`[et_pb_filterable_portfolio ${V}][/et_pb_filterable_portfolio]`),
	'bina-case-filterable-portfolio-2': wrap(`[et_pb_filterable_portfolio fullwidth="off" show_pagination="off" ${V}][/et_pb_filterable_portfolio]`),
	// Batch 4. The audio and video files are local URLs that are not there (both sites answer 404; the players show the same).
	// A module with two images or videos (src=, image_src=) goes below the fold, after a filler section of ten modules: two
	// above it set the page's lazy loading threshold, not ported yet.
	'bina-case-audio-1': wrap(`[et_pb_audio title="Morning tide" artist_name="The Harbour Band" album_name="Coastlines" audio="/wp-content/uploads/bina-sample.mp3" ${V}][/et_pb_audio]`),
	'bina-case-audio-2': wrap(`[et_pb_audio title="Cover only" image_url="${LOGO}" background_layout="light" ${V}][/et_pb_audio]`),
	'bina-case-video-1': wrap(`[et_pb_video src="/wp-content/uploads/bina-sample.mp4" ${V}][/et_pb_video]`),
	'bina-case-video-2': FILLER + wrap(`[et_pb_video src="/wp-content/uploads/bina-sample.mp4" src_webm="/wp-content/uploads/bina-sample.webm" image_src="${LOGO}" ${V}][/et_pb_video]`),
	'bina-case-video-slider-1': FILLER + wrap(`[et_pb_video_slider ${V}][et_pb_video_slider_item src="/wp-content/uploads/bina-one.mp4" ${V}][/et_pb_video_slider_item][et_pb_video_slider_item src="/wp-content/uploads/bina-two.mp4" image_src="${LOGO}" ${V}][/et_pb_video_slider_item][/et_pb_video_slider]`),
	'bina-case-video-3': wrap(`[et_pb_video src="https://www.youtube.com/watch?v=aqz-KE-bpKQ" ${V}][/et_pb_video]`),
	'bina-case-video-4': wrap(`[et_pb_video src="https://vimeo.com/76979871" image_src="${LOGO}" ${V}][/et_pb_video]`),
	'bina-case-video-slider-3': wrap(`[et_pb_video_slider ${V}][et_pb_video_slider_item src="https://www.youtube.com/watch?v=aqz-KE-bpKQ" ${V}][/et_pb_video_slider_item][et_pb_video_slider_item src="https://vimeo.com/76979871" ${V}][/et_pb_video_slider_item][/et_pb_video_slider]`),
	'bina-case-video-slider-2': wrap(`[et_pb_video_slider show_arrows="off" show_thumbnails="off" show_image_overlay="on" ${V}][et_pb_video_slider_item src="/wp-content/uploads/bina-one.mp4" ${V}][/et_pb_video_slider_item][/et_pb_video_slider]`),
	// The fixture's media (tests/global-setup.ts MEDIA): 32 is "Harbour at dusk" (alt text and caption), 36 the site logo.
	'bina-case-gallery-1': wrap(`[et_pb_gallery gallery_ids="32,36" ${V}][/et_pb_gallery]`),
	'bina-case-gallery-2': wrap(`[et_pb_gallery gallery_ids="36,32" orientation="portrait" show_title_and_caption="off" show_pagination="off" posts_number="1" ${V}][/et_pb_gallery]`),
	// Posts without a featured image (category 3 is Reviews), or the images hidden (the sticky post first, the password-protected
	// one with its form, the private one for the logged-in view).
	'bina-case-post-slider-1': wrap(`[et_pb_post_slider include_categories="3" posts_number="3" ${V}][/et_pb_post_slider]`),
	'bina-case-post-slider-2': wrap(`[et_pb_post_slider show_image="off" posts_number="3" show_meta="off" more_text="Continue" excerpt_length="12" show_arrows="off" header_level="h3" ${V}][/et_pb_post_slider]`),
	'bina-case-fullwidth-post-slider-1': wrap_fullwidth(`[et_pb_fullwidth_post_slider include_categories="3" posts_number="2" ${V}][/et_pb_fullwidth_post_slider]`),
	'bina-case-fullwidth-post-slider-2': wrap_fullwidth(`[et_pb_fullwidth_post_slider show_image="off" posts_number="4" show_pagination="off" auto="on" auto_speed="5000" ${V}][/et_pb_fullwidth_post_slider]`),
	// The site has no projects: Divi's "No Results" template.
	'bina-case-fullwidth-portfolio-1': wrap_fullwidth(`[et_pb_fullwidth_portfolio title="Our work" ${V}][/et_pb_fullwidth_portfolio]`),
	'bina-case-fullwidth-portfolio-2': wrap_fullwidth(`[et_pb_fullwidth_portfolio fullwidth="off" show_date="off" posts_number="4" ${V}][/et_pb_fullwidth_portfolio]`),
	// With the projects PROJECTS makes (carousel and grid), and a Comments module on a page with comments open (COMMENTS_OPEN).
	'bina-case-fullwidth-portfolio-3': wrap_fullwidth(`[et_pb_fullwidth_portfolio title="Our work" ${V}][/et_pb_fullwidth_portfolio]`),
	'bina-case-fullwidth-portfolio-4': wrap_fullwidth(`[et_pb_fullwidth_portfolio fullwidth="off" posts_number="2" ${V}][/et_pb_fullwidth_portfolio]`),
	'bina-case-comments-3': wrap(`[et_pb_comments ${V}][/et_pb_comments]`),
	// Featured and library images (the fixture's media: 32 "Harbour at dusk", 36 the site logo; posts "Harbour lights" (News)
	// and "Hill station" (Updates) have featured images). A page's own featured image: FEATURED below.
	'bina-case-post-slider-3': wrap(`[et_pb_post_slider posts_number="4" ${V}][/et_pb_post_slider]`),
	'bina-case-fullwidth-post-slider-3': wrap_fullwidth(`[et_pb_fullwidth_post_slider include_categories="2" posts_number="3" image_placement="left" ${V}][/et_pb_fullwidth_post_slider]`),
	'bina-case-post-slider-4': wrap(`[et_pb_post_slider include_categories="2" posts_number="3" image_placement="bottom" show_meta="off" ${V}][/et_pb_post_slider]`),
	'bina-case-post-title-3': wrap(`[et_pb_post_title ${V}][/et_pb_post_title]`),
	'bina-case-post-title-4': wrap(`[et_pb_post_title featured_placement="background" text_color="light" ${V}][/et_pb_post_title]`),
	'bina-case-fullwidth-post-title-3': wrap_fullwidth(`[et_pb_fullwidth_post_title featured_placement="above" ${V}][/et_pb_fullwidth_post_title]`),
	'bina-case-gallery-3': wrap(`[et_pb_gallery gallery_ids="32,36" fullwidth="on" auto="on" auto_speed="5000" ${V}][/et_pb_gallery]`),
	'bina-case-image-3': wrap(`[et_pb_image src="{{media:32:medium}}" alt="The harbour" ${V}][/et_pb_image]`),
	'bina-case-fullwidth-header-3': wrap_fullwidth(`[et_pb_fullwidth_header title="Over the harbour" background_image="{{media:32}}" ${V}][/et_pb_fullwidth_header]`),
	'bina-case-slider-3': wrap(`[et_pb_slider ${V}][et_pb_slide heading="On a photo" background_image="{{media:32}}" ${V}]<p>The slide's background image.</p>[/et_pb_slide][/et_pb_slider]`),
	// The slider family's overlays and navigation colors (passed to the slides, or the slide's own), the Fullwidth Slider, a Post
	// Slider showing the posts' content under a text overlay.
	'bina-case-slider-4': wrap(`[et_pb_slider use_bg_overlay="on" bg_overlay_color="rgba(11,31,58,0.4)" use_text_overlay="on" text_overlay_color="rgba(255,255,255,0.8)" text_border_radius="6px" arrows_custom_color="#e02b20" dot_nav_custom_color="#f5c542" header_level="h3" ${V}][et_pb_slide heading="Overlaid" button_text="More" button_link="https://example.com/" ${V}]<p>Over the slider's overlays.</p>[/et_pb_slide][et_pb_slide heading="Its own" use_text_overlay="on" text_overlay_color="#0b1f3a" background_layout="light" ${V}]<p>A slide's own text overlay.</p>[/et_pb_slide][/et_pb_slider]`),
	'bina-case-fullwidth-slider-1': wrap_fullwidth(`[et_pb_fullwidth_slider show_pagination="off" ${V}][et_pb_slide heading="Fullwidth" button_text="Go" button_link="https://example.com/" ${V}]<p>A fullwidth slide.</p>[/et_pb_slide][et_pb_slide heading="Second" background_color="#0b1f3a" ${V}]<p>Another one.</p>[/et_pb_slide][/et_pb_fullwidth_slider]`),
	'bina-case-post-slider-5': wrap(`[et_pb_post_slider posts_number="2" content_source="on" use_text_overlay="on" text_overlay_color="rgba(0,0,0,0.5)" show_image="off" ${V}][/et_pb_post_slider]`),
	// Widened for 10h3: a specialty section (its first column holds an inner row: one inner column, then two), tablet / phone and
	// hover values (the Icon's size and color), a global preset (PRESETS below: the button's alignment from its preset).
	'bina-case-specialty-1': `[et_pb_section fb_built="1" specialty="on" ${V}][et_pb_column type="1_2" specialty_columns="2" ${V}][et_pb_row_inner ${V}][et_pb_column_inner saved_specialty_column_type="1_2" ${V}][et_pb_text ${V}]<p>Inside the specialty column.</p>[/et_pb_text][/et_pb_column_inner][/et_pb_row_inner][/et_pb_column][et_pb_column type="1_2" ${V}][et_pb_text ${V}]<p>The plain column beside it.</p>[/et_pb_text][/et_pb_column][/et_pb_section]`,
	'bina-case-specialty-2': `[et_pb_section fb_built="1" specialty="on" ${V}][et_pb_column type="1_4" ${V}][et_pb_text ${V}]<p>A narrow column first.</p>[/et_pb_text][/et_pb_column][et_pb_column type="3_4" specialty_columns="3" ${V}][et_pb_row_inner column_structure="1_2,1_2" ${V}][et_pb_column_inner type="1_2" saved_specialty_column_type="3_4" ${V}][et_pb_text ${V}]<p>Inner one.</p>[/et_pb_text][/et_pb_column_inner][et_pb_column_inner type="1_2" saved_specialty_column_type="3_4" ${V}][et_pb_text ${V}]<p>Inner two.</p>[/et_pb_text][/et_pb_column_inner][/et_pb_row_inner][/et_pb_column][/et_pb_section]` + wrap(`[et_pb_text ${V}]<p>A regular section after.</p>[/et_pb_text]`),
	// Feature 13 (modules-c): a section's dividers per device, a specialty section's custom gutter; the Blurb's placement, widths and
	// filters; the Testimonial's and Person's icon sizes; the Fullwidth Header's scroll down icon; the Text module's list styles.
	'bina-case-section-divider-1': `[et_pb_section fb_built="1" background_color="#0b1f3a" top_divider_style="waves" top_divider_color="#f5c542" bottom_divider_style="slant" bottom_divider_height="60px" bottom_divider_flip="horizontal" bottom_divider_style_tablet="curve" bottom_divider_style_last_edited="on|tablet" ${V}][et_pb_row ${V}][et_pb_column type="4_4" ${V}][et_pb_text background_layout="dark" ${V}]<p>Between two dividers.</p>[/et_pb_text][/et_pb_column][/et_pb_row][/et_pb_section]`,
	'bina-case-blurb-3': wrap(`[et_pb_blurb title="On the left" image="${LOGO}" icon_placement="left" image_icon_width="40%" content_max_width="400px" icon_placement_tablet="top" icon_placement_last_edited="on|tablet" child_filter_saturate="20%" ${V}]<p>A narrow image beside the words.</p>[/et_pb_blurb][et_pb_blurb title="Aligned right" use_icon="on" font_icon="&#xe035;||divi||400" icon_alignment="right" image_icon_width="64px" border_radii_image="on|100%|100%|100%|100%" ${V}]<p>A big round icon.</p>[/et_pb_blurb]`),
	'bina-case-testimonial-3': wrap(`[et_pb_testimonial author="Jane Doe" portrait_url="${LOGO}" portrait_width="60px" portrait_height="60px" quote_icon_color="#e02b20" use_icon_font_size="on" icon_font_size="48px" background_color="#f5c542" background_color__hover="#ffffff" background_color__hover_enabled="on|hover" ${V}]<p>Bigger quotes.</p>[/et_pb_testimonial]`),
	'bina-case-fullwidth-header-4': wrap_fullwidth(`[et_pb_fullwidth_header title="Scroll on" header_scroll_down="on" scroll_down_icon="%%3%%" scroll_down_icon_color="#f5c542" scroll_down_icon_size="64px" background_overlay_color="rgba(0,0,0,0.3)" ${V}][/et_pb_fullwidth_header]`),
	'bina-case-text-3': wrap(`[et_pb_text ul_type="square" ul_position="inside" ul_item_indent="20px" ol_type="upper-roman" quote_border_weight="10px" quote_border_color="#e02b20" ${V}]<ul><li>One</li><li>Two</li></ul><ol><li>First</li></ol><blockquote><p>Quoted.</p></blockquote>[/et_pb_text]`),
	'bina-case-responsive-hover-1': wrap(`[et_pb_icon font_icon="&#xe08e;||divi||400" icon_color="#0b1f3a" icon_color__hover="#e02b20" icon_color__hover_enabled="on|hover" icon_width="64px" icon_width_tablet="48px" icon_width_phone="32px" icon_width_last_edited="on|phone" ${V}][/et_pb_icon]`),
	// Dynamic content (@ET-DC@: base64 JSON): the page's title and date, the site's title and tagline, the post link, author, current date, a custom field.
	'bina-case-dynamic-1': wrap(`[et_pb_text ${V}]@ET-DC@eyJkeW5hbWljIjp0cnVlLCJjb250ZW50IjoicG9zdF90aXRsZSIsInNldHRpbmdzIjp7ImJlZm9yZSI6IlRpdGxlOiAiLCJhZnRlciI6IiJ9fQ==@[/et_pb_text][et_pb_heading title="@ET-DC@eyJkeW5hbWljIjp0cnVlLCJjb250ZW50Ijoic2l0ZV90aXRsZSIsInNldHRpbmdzIjp7fX0=@" _dynamic_attributes="title" ${V}][/et_pb_heading]`),
	'bina-case-dynamic-2': wrap(`[et_pb_blurb title="@ET-DC@eyJkeW5hbWljIjp0cnVlLCJjb250ZW50IjoicG9zdF9kYXRlIiwic2V0dGluZ3MiOnsiZGF0ZV9mb3JtYXQiOiJjdXN0b20iLCJjdXN0b21fZGF0ZV9mb3JtYXQiOiJZLW0tZCJ9fQ==@" _dynamic_attributes="title" ${V}]@ET-DC@eyJkeW5hbWljIjp0cnVlLCJjb250ZW50Ijoic2l0ZV90YWdsaW5lIiwic2V0dGluZ3MiOnt9fQ==@[/et_pb_blurb][et_pb_button button_text="Read" button_url="@ET-DC@eyJkeW5hbWljIjp0cnVlLCJjb250ZW50IjoicG9zdF9saW5rX3VybCIsInNldHRpbmdzIjp7fX0=@" _dynamic_attributes="button_url" ${V}][/et_pb_button]`),
	'bina-case-dynamic-3': wrap(`[et_pb_text ${V}]@ET-DC@eyJkeW5hbWljIjp0cnVlLCJjb250ZW50IjoicG9zdF9hdXRob3IiLCJzZXR0aW5ncyI6eyJuYW1lX2Zvcm1hdCI6ImRpc3BsYXlfbmFtZSIsImxpbmsiOiJvbiIsImxpbmtfZGVzdGluYXRpb24iOiJhdXRob3JfYXJjaGl2ZSJ9fQ==@ @ET-DC@eyJkeW5hbWljIjp0cnVlLCJjb250ZW50IjoiY3VycmVudF9kYXRlIiwic2V0dGluZ3MiOnsiZGF0ZV9mb3JtYXQiOiJjdXN0b20iLCJjdXN0b21fZGF0ZV9mb3JtYXQiOiJZIn19@ @ET-DC@eyJkeW5hbWljIjp0cnVlLCJjb250ZW50IjoicG9zdF9tZXRhX2tleSIsInNldHRpbmdzIjp7Im1ldGFfa2V5IjoiX3dwX3BhZ2VfdGVtcGxhdGUifX0=@[/et_pb_text]`),
	// Settings typed by hand: Countdown Timer dates in other formats strtotime() reads (and a date given twice: false, the epoch);
	// counts that are not plain numbers, read as PHP's (int) casts them (a Blog's excerpt length as PHP compares and adds to it,
	// "12abc" as a string); an Audio
	// file with a double quote (saved as %22) that ends the [audio] shortcode's attribute early, and a bracket that ends the
	// module's own shortcode.
	'bina-case-countdown-timer-3': wrap(`[et_pb_countdown_timer title="American" date_time="01/31/2020 18:30" ${V}][/et_pb_countdown_timer][et_pb_countdown_timer title="Words" date_time="January 31, 2020 6:30 pm" ${V}][/et_pb_countdown_timer][et_pb_countdown_timer title="Dots" date_time="31.12.2019" ${V}][/et_pb_countdown_timer][et_pb_countdown_timer title="Rolled over" date_time="2020-02-30 24:00" ${V}][/et_pb_countdown_timer][et_pb_countdown_timer title="Twice" date_time="2020-01-31 2020-02-01" ${V}][/et_pb_countdown_timer]`),
	'bina-case-blog-4': wrap(`[et_pb_blog posts_number="3 posts" offset_number=" 1" excerpt_length="1e1" show_pagination="off" ${V}][/et_pb_blog]`),
	'bina-case-blog-5': wrap(`[et_pb_blog fullwidth="off" posts_number="0" excerpt_length="2.5" show_pagination="off" ${V}][/et_pb_blog]`),
	'bina-case-blog-6': wrap(`[et_pb_blog posts_number="4" excerpt_length="12abc" show_pagination="off" ${V}][/et_pb_blog]`),
	'bina-case-post-slider-6': wrap(`[et_pb_post_slider posts_number="2.9" offset_number="1abc" excerpt_length=" 30" ${V}][/et_pb_post_slider]`),
	'bina-case-portfolio-3': wrap(`[et_pb_portfolio posts_number="0" ${V}][/et_pb_portfolio][et_pb_filterable_portfolio posts_number="2 per page" ${V}][/et_pb_filterable_portfolio]`),
	'bina-case-gallery-4': wrap(`[et_pb_gallery gallery_ids="32,36" posts_number="1x" ${V}][/et_pb_gallery]`),
	'bina-case-audio-3': wrap(`[et_pb_audio title="A quote in the name" audio="/wp-content/uploads/a%22b.mp3" ${V}][/et_pb_audio][et_pb_audio title="Looped" audio="/wp-content/uploads/bina-sample.mp3%22 loop=%22on" ${V}][/et_pb_audio][et_pb_audio title="A bracket" audio="/wp-content/uploads/a]b.mp3" ${V}][/et_pb_audio]`),
	// A column's own background color in a row and a section with backgrounds, beside a styled module: a column is a child
	// element (ET_Builder_Column's type), its styles sort after the others of their media query (its style priority).
	'bina-case-column-background-1': `[et_pb_section fb_built="1" use_background_color_gradient="on" background_color_gradient_stops="#2b87da 0%|#29c4a9 100%" ${V}][et_pb_row background_color="#ffffff" ${V}][et_pb_column type="1_2" background_color="#f7f7f7" ${V}][et_pb_text text_text_color="#0b1f3a" ${V}]<p>On the column's own color.</p>[/et_pb_text][/et_pb_column][et_pb_column type="1_2" ${V}][et_pb_text ${V}]<p>On the row's.</p>[/et_pb_text][/et_pb_column][/et_pb_row][/et_pb_section]`,
	'bina-case-preset-1': wrap(`[et_pb_button button_url="https://example.com/" button_text="From a preset" _builder_version="4.27.6" _module_preset="bina-preset-1"][/et_pb_button][et_pb_button button_url="https://example.com/" button_text="Default preset" ${V}][/et_pb_button]`),
};

// The global presets the cases use (et_divi_builder_global_presets_ng on both sites, put back after): a Button preset.
// The project posts the portfolio cases list (made on both sites, removed after), and the cases whose page has comments open.
const PROJECTS = ['Harbour Lights', 'Paper Garden', 'Night Market'];
const COMMENTS_OPEN = new Set(['bina-case-comments-3']);
const PRESETS = { et_pb_button: { default: '_initial', presets: { 'bina-preset-1': { name: 'BINA preset', created: 1766000000000, updated: 1766000000000, version: '4.27.6', settings: { button_alignment: 'right' } } } } };
// PHP's serialize() of objects, strings and integers.
// (each object as a stdClass, as Divi stores the presets: json_decode()'s objects; Divi reads no preset out of an array)
const php_serialize = (v: unknown): string => {
	if (typeof v === 'number') return `i:${v};`;
	if (typeof v === 'string') return `s:${Buffer.byteLength(v)}:"${v}";`;
	const entries = Object.entries(v as Record<string, unknown>);
	return `O:8:"stdClass":${entries.length}:{${entries.map(([k, x]) => php_serialize(k) + php_serialize(x)).join('')}}`;
};
const PRESET_OPTION = 'et_divi_builder_global_presets_ng';
const set_option_row = (base: string, value: string | null) => {
	sql(base, `DELETE FROM wp_options WHERE option_name = '${PRESET_OPTION}'`);
	if (value !== null) sql(base, `INSERT INTO wp_options (option_name, option_value, autoload) VALUES ('${PRESET_OPTION}', '${value.replace(/'/g, "''")}', 'off')`);
};
// slug -> the page's featured image (featured_media)
const FEATURED: Record<string, number> = { 'bina-case-post-title-3': 32, 'bina-case-post-title-4': 32, 'bina-case-fullwidth-post-title-3': 36 };

type Session = { cookie: string; nonce: string };
// {{media:<id>}} and {{media:<id>:<size>}} in a case's content: that attachment's URL on the site (the full image, or a size).
async function media_urls(base: string, s: Session, content: string): Promise<string> {
	for (const [placeholder, id, size] of [...content.matchAll(/\{\{media:(\d+)(?::([\w-]+))?\}\}/g)]) {
		const media = (await (await fetch(`${base}/wp-json/wp/v2/media/${id}?context=edit&_fields=source_url,media_details`, { headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce } })).json()) as
			{ source_url: string; media_details: { sizes: Record<string, { source_url: string }> } };
		content = content.replaceAll(placeholder, size ? media.media_details.sizes[size].source_url : media.source_url);
	}
	return content;
}
// A menu for a case ({{menu}} in its content), made over REST on a site as tests/rest-menus.spec.ts makes one: a page, a
// sub-menu item under it and a custom link. Its ids (the page's and the items'), to number in the HTML, and the menu's id.
async function make_menu(base: string, s: Session, slug: string): Promise<{ menu: number; ids: Record<string, number> }> {
	const call = async (method: string, path: string, data?: unknown) => ((await (await fetch(`${base}/wp-json${path}`, {
		method, headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce, ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: data === undefined ? undefined : JSON.stringify(data),
	})).json()) as { id: number }).id;
	const page = await call('POST', '/wp/v2/pages', { title: `${slug} page`, slug: `${slug}-page`, content: '<p>A page in the menu.</p>', status: 'publish', date_gmt: '2026-12-01T10:00:00' });
	const menu = await call('POST', '/wp/v2/menus', { name: `${slug} menu` });
	const page_item = await call('POST', '/wp/v2/menu-items', { menus: menu, type: 'post_type', object: 'page', object_id: page, status: 'publish', menu_order: 1 });
	const sub_item = await call('POST', '/wp/v2/menu-items', { menus: menu, title: 'A sub link', url: 'https://example.com/sub', parent: page_item, status: 'publish', menu_order: 2 });
	const link_item = await call('POST', '/wp/v2/menu-items', { menus: menu, title: 'A link', url: 'https://example.com/', status: 'publish', menu_order: 3 });
	return { menu, ids: { page, page_item, sub_item, link_item } };
}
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
	// (in one pass: a number given to one id is not taken for another page's id, as a site's own ids reach the cases' count)
	const lines = (sign: string, base: string) => {
		const numbers = new Map(Object.values(made).map((ids, i) => [String(ids[base]), `#${i + 1}`]));
		const ids = new RegExp(`(?<![\\d])(${[...numbers.keys()].join('|')})(?![\\d]|%|px|em|rem|vw|vh|ms|s\\b)`, 'g'); // (not a CSS length or time: width: 100%, 300ms)
		return out.split('\n').filter(l => l.startsWith(sign) && !l.startsWith(sign.repeat(3))).map(l => l.slice(1).replace(ids, id => numbers.get(id) ?? id));
	};
	expect(lines('+', OURS), out).toEqual(lines('-', REF));
}

test('BINA pages: the structure elements and the batch-1 to batch-4 modules', async ({ browser }) => {
	// This test's pages are deleted while Divi is not the theme: a REST delete renders the page first (its `previous`), and on
	// the reference a Post Content module rendering its own page that way never returns, so the page would stay.
	const remove = async (base: string, s: Session, id: number, type = 'pages') => { await fetch(`${base}/wp-json/wp/v2/${type}/${id}?force=true`, { method: 'DELETE', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce } }); };
	// This test's own pages a run stopped part-way left behind (a page made on one site only is not in `made`): removed first.
	for (const base of [REF, OURS]) {
		const s = await session(base);
		const left = (await (await fetch(`${base}/wp-json/wp/v2/pages?search=bina-case&status=any&per_page=100&_fields=id,slug`, { headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce } })).json()) as { id: number; slug: string }[];
		for (const page of left.filter(page => page.slug.startsWith('bina-case-'))) await remove(base, s, page.id);
		const left_menus = (await (await fetch(`${base}/wp-json/wp/v2/menus?per_page=100&_fields=id,name`, { headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce } })).json()) as { id: number; name: string }[];
		for (const menu of left_menus.filter(menu => menu.name.startsWith('bina-case-'))) await fetch(`${base}/wp-json/wp/v2/menus/${menu.id}?force=true`, { method: 'DELETE', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce } });
	}
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const sessions = { [REF]: await session(REF), [OURS]: await session(OURS) };
	// The projects a run stopped part-way left behind (the project post type exists with Divi active): removed first.
	for (const base of [REF, OURS]) {
		const s = sessions[base];
		const left = (await (await fetch(`${base}/wp-json/wp/v2/project?status=any&per_page=100&_fields=id,title`, { headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce } })).json()) as { id: number; title: { rendered: string } }[];
		for (const project of Array.isArray(left) ? left.filter(p => PROJECTS.includes(p.title.rendered)) : []) await remove(base, s, project.id, 'project');
	}
	const made: Record<string, Record<string, number>> = {};
	// The menus the cases made ({{menu}}): their ids on each site, and their pages' and items' ids, numbered in the HTML as `made`'s.
	const menus: Record<string, Record<string, number>> = {};
	const menu_ids: Record<string, Record<string, number>> = {};
	const remove_menus = async () => {
		for (const [key, ids] of Object.entries(menus)) {
			for (const [base, id] of Object.entries(ids)) {
				const s = sessions[base];
				await fetch(`${base}/wp-json/wp/v2/menus/${id}?force=true`, { method: 'DELETE', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce } });
				await remove(base, s, menu_ids[`${key}:page`][base]);
			}
			delete menus[key];
		}
	};
	const presets_before = { [REF]: getRawOption(REF, PRESET_OPTION), [OURS]: getRawOption(OURS, PRESET_OPTION) };
	for (const base of [REF, OURS]) set_option_row(base, php_serialize(PRESETS));
	try {
		for (const [i, title] of PROJECTS.entries()) {
			for (const base of [REF, OURS]) {
				const s = sessions[base];
				const res = await fetch(`${base}/wp-json/wp/v2/project`, {
					method: 'POST', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce, 'Content-Type': 'application/json' },
					body: JSON.stringify({ title, content: `<p>${title}.</p>`, status: 'publish', date_gmt: `2026-11-0${i + 1}T10:00:00` }),
				});
				expect(res.status, `${base} project`).toBe(201);
				made[`project-${i}`] = { ...(made[`project-${i}`] ?? {}), [base]: ((await res.json()) as { id: number }).id };
			}
		}
		// BINA_CASES=<regex>: only the cases whose slug matches (while working on a module).
		for (const [slug, content] of Object.entries(CASES).filter(([slug]) => new RegExp(process.env.BINA_CASES ?? '').test(slug))) {
			made[slug] = {};
			for (const base of [REF, OURS]) {
				const s = sessions[base];
				let page_content = await media_urls(base, s, content);
				if (page_content.includes('{{menu}}')) {
					const { menu, ids } = await make_menu(base, s, slug);
					(menus[slug] ??= {})[base] = menu;
					for (const [name, id] of Object.entries(ids)) (menu_ids[`${slug}:${name}`] ??= {})[base] = id;
					page_content = page_content.replaceAll('{{menu}}', String(menu));
				}
				const res = await fetch(`${base}/wp-json/wp/v2/pages`, {
					method: 'POST', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce, 'Content-Type': 'application/json' },
					body: JSON.stringify({ title: slug, slug, content: page_content, status: 'publish', date_gmt: '2026-12-01T10:00:00', ...(FEATURED[slug] ? { featured_media: FEATURED[slug] } : {}), ...(COMMENTS_OPEN.has(slug) ? { comment_status: 'open' } : {}) }),
				});
				const id = ((await res.json()) as { id: number }).id;
				made[slug][base] = id;
				sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${id}, '_et_pb_use_builder', 'on')`);
			}
			for (const login of [false, true]) {
				await compare(browser, `${slug}${login ? '-in' : ''}`, async (page, base) => {
					if (login) {
						await log_in(page, base); // (tests/login.ts: past wp-login.php's wp_attempt_focus())
					}
					for (let i = 0; i < 2; i++) { await page.goto(`${base}/${slug}/`); await page.waitForLoadState('load'); }
					await page.evaluate('document.fonts.ready');
					await page.waitForTimeout(600);
				}, { mask: ['#wp-admin-bar-wp-logo', '.et_pb_map', '.fluid-width-video-wrapper iframe', '.et_pb_video_box iframe'] });
				// (logged in, the toolbar carries WauPress's own brand: the screenshots mask it, the HTML is checked logged out; a Map's
				// canvas is Google's live tiles, loaded from the network at their own pace: masked, its markup is in the HTML check; a
				// YouTube / Vimeo player likewise)
				if (!login) html_identical(`/${slug}/`, false, { ...made, ...menu_ids });
			}
			// (a case's menu goes again after it: the other cases show the site without menus)
			await remove_menus();
		}
	} finally {
		await remove_menus();
		for (const base of [REF, OURS]) set_option_row(base, presets_before[base]);
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
		for (const [key, ids] of Object.entries(made)) for (const [base, id] of Object.entries(ids)) await remove(base, sessions[base], id, key.startsWith('project-') ? 'project' : 'pages');
	}
});
