WAUPRESS - PROGRESS                                     updated 2026-12-26
==========================================================================
 #    FEATURE                          SCREEN  MECH    CHECK   NOTE
 ---  -------------------------------  ------  ------  ------  -----------
 M0   Skeleton                         [x]     [x]     [x]     WP 7.2, D1, ref :8081
 1    Login                            [x]     [x]     [x]     7 screens 0.00% diff
 1b   Login part 2 (reset, register)   [x]     [x]     [x]     19 more screens 0.00%
 2    Admin shell (dashboard, menu)    [x]     [x]     [x]     11 screens 0.00-0.01%
 3    Posts list                       [x]     [x]     [x]     29 screens 0.00-0.03%
 4    Block editor save/publish        [x]     [x]     [x]     20 screens 0.00-0.03%
 5    Front end (public site)          [x]     [x]     [x]     21 screens 0.00-0.08%, HTML identical
 6    Media                            [x]     [x]     [x]     31 screens 0.00-0.31%, uploads, image editor
 7    Pages, categories, tags          [x]     [x]     [x]     42 screens 0.00-0.10%, HTML identical
 8    Users, Settings                  [x]     [x]     [x]     54 screens 0.00-0.19%, HTML identical
 9    Site Editor, Themes, Customizer  [x]     [x]     [x]     32 screens 0.00-0.05%, theme.json engine byte-identical, HTML identical
 10   Divi -> BINA                     [~]     [~]     [~]     10a Divi in (Themes 0.01%) | 10b classic core: shortcodes, menus, widgets, lists, archive blocks (REST identical), classic template lookup | 10c public site: 19 screens 0.00-0.09%, 37 page types HTML-identical (in and out), Customizer CSS = PHP on 6 option sets | 10d1 wp-admin with Divi: 15 screens 0.00-0.02% | 10d2-3 Menus: 8 states 0.00-0.01%, HTML identical | 10d4 Widgets: 5 states 0.00%, page HTML identical, REST sidebars/widgets/widget-types identical, /batch/v1 | 10d5 REST menus: menus, menu-items, menu-locations read+write, 33 calls identical | 10e1 Customizer pane with Divi: 14 states 0.00%, HTML identical | 10e2 Customizer preview + publish with Divi: preview HTML identical, publish 4 screens 0.00%, site HTML + Customizer CSS identical | 10e3a Customizer menus ajax (items to add, search): 20 calls identical | 10e3b Customizer menus made, previewed, published: 5 screens 0.00%, REST + HTML identical | 10e4 Customizer widgets: block added, previewed (selective refresh), published: 5 screens 0.00%, REST + HTML identical | 10f1 BINA renderer + Text: 2 pages, 4 screens 0.00%, HTML identical | 10f2 BINA batch 1 (Image, Button, Blurb, Divider, Code, CTA, Toggle, Accordion, Tabs, Testimonial): 17 pages, 34 screens 0.00%, HTML identical | 10f3 BINA batch 2 (Social Follow, Fullwidth Header, Slider, Contact Form, Menu; Blog, Gallery, Video throw): 10 pages, 20 screens 0.00%, HTML identical | 10f4a BINA batch 3 (counters, countdown, heading, icon, search, sidebar, team member, pricing tables): 20 pages, 40 screens <=0.09%, HTML identical
 11   Drivers (Node.js, Vercel)        [~]     [~]     [~]     11a interfaces + Cloudflare drivers: full suite 178/178 | 11b Node.js adapter (SQLite file, uploads folder, sharp): full suite on Node 176/178, the 2 = a test-order dependency also failing on Workers alone + a .dev.vars read (fixed) | 11c Vercel: not started
 12   Installer (npx waupress)         [x]     [x]     [~]     12a setup: Node.js path end to end; theme in repo as themes/bina.zip, no "Divi" on 18 screens | waupress 0.1.0 on npm: real npx install 28 s, site + login OK | waupress.com /install guide live | 12b Cloudflare real test deploy: not yet
 13   Finish BINA (all settings)       [~]     [~]     [~]     13a engine: module-fields.json dump (fields, advanced_fields, default props, global settings), settings check on real field lists, bina-sweep tool, fonts processor (full: web fonts, responsive, hover, sticky), ResponsiveOptions/Hover/Sticky helpers; bina-modules 206 screens 0.00% | 13b/13c (not bg) ported: text shadow, text, borders, filters, height, overflow, margin/padding, max width, box shadow, position, transform, transitions; sweep Text/Image/Button/Blurb/Divider: 708 identical, 0 differs, 639 not ported (bg, animation, disabled_on, module id/class, buttons); bina-modules 200 screens <=0.04% | 13c backgrounds: generic Background port (gradient, image, colour, pattern/mask SVGs from styles.json via ASSETS, responsive/hover), Section colour, CTA bg classes, Slider->slide inheritance; sweep bg 16 modules: 0 differs (video, parallax, sticky not ported); bina-modules 200 screens <=0.05% | 13d buttons/forms: process_advanced_button_options (styles, icons, responsive/hover), render_button data-icon + rel, Button responsive alignment/transitions, slide custom icons, MarginPadding field (button/form field margin+padding), process_advanced_form_field_options, placeholder selector split, Contact Form/Field radio + label colours; sweep buttons 13 modules with variants 1277 identical 0 differs, form fields 5 modules 0 differs (sticky + multi-view button text not ported); bina-modules green | 13e part 1: user id/classes, animations (et_animation_data, animations CSS), link options (et_link_options_data), disabled_on, custom CSS fields, Column id; sweep all modules with variants 1588 identical 0 differs (Gallery without images: 13g); bina-modules green | 13e global colours: gcid- in any colour setting, gradient stops, presets, backgrounds, pattern/mask SVGs, Slide; sweep (gcid samples) 8 modules 601 identical 0 differs; bina-modules green | 13e sticky: process_sticky (et_pb_sticky_elements), sticky CSS/script in dynamic assets, every setting's __sticky value; Row's own render (padding with tablet/phone, equal columns, custom gutter) and %%row_selector%% (et_pb_row_css_selector), Section positioning class (desktop), sticky filter hover class; full variants sweep on Section/Row/Column/Text/Button/Blurb 3553 identical 0 differs (multi-view positioning, Blurb content width, Blurb icon hover not ported); bina-modules 0.04% | 13e lazy-loading threshold (Divi's above-the-fold image count, wp_omit_loading_attr_threshold) + multi-view helper rewritten from PHP (all views, render_attrs, data-et-multi-view; no regressions: 785 identical); image modules sweep 118 identical, 53s instead of ~44 min | 13e multi-view per module: render_attrs wired in 27 modules (content, attrs, classes, visibility; Comments' custom button icons), MULTI_VIEW_FIELDS table in the settings check (content fields only); sweep all modules with tablet/phone/hover 264 identical 0 differs (not ported: Post Slider wrapper per-view show_image, Blog date/categories views, Testimonial quote_icon, Slide video_url, Video srcs, Tab/Accordion titles per device); bina-modules 200 screens 0.06% | 13e scroll effects: process_scroll_effects (et_pb_motion_elements: the 6 effects, triggers, grid motion with child inheritance), lazy loading off with scroll effects (wp_lazy_loading_enabled per request); sweep 9 modules with variants 72+72 identical, grid motion 3 identical; bina-modules 0.02% | test lanes: 5 (L2-L5 worktrees ~/projects/waupress-L{2..5}, refs :8091/:8101/:8111/:8121, ours :8094/:8104/:8114/:8124) | 13e dynamic content: @ET-DC@ in attributes and content resolved (post/site/author/date/link/featured image/custom fields/current date, before/after, legacy JSON), _dynamic_attributes in the settings check; Woo product fields, TB placeholders, dynamic background images throw; bina-modules + 3 dynamic cases 206 screens 0.05% (13e done) | 13c parallax + video backgrounds (sweep 273 identical; bina-modules 0.06%) | 13g Blog full (pagination fallback script, all PHP date letters) + Gallery without ids (the oldest image attachments; images filtered twice on the_content as Divi's remove_filter misses WordPress's priority 12, so loading=lazy past the threshold; image child_ filters): sweep Gallery 813 / Blog 1148 identical 0 differs; bina-modules 206 screens 0.05% | 13g Video and Video Slider with YouTube/Vimeo (oEmbed cached in post meta) + iframes in wp_filter_content_tags (loading=lazy in order with images): sweep Video 540 identical 0 differs; bina-modules + 3 cases 212 screens 0.01% | baseline gaps (sweep all modules with variants): accordion item hover order (child priority 11), bar counter backgrounds from the parent, the live $is_inside_sticky_module read after children (sticky selectors), $is_parent_sticky_module reset after a sticky module, generate_styles sticky branch, Slider sticky; borders' important 'plugin_only' (no !important for the theme); Circle Counter render complete (sticky id, background class, hover/sticky data); sweeps: 7 gap modules 4673 identical 0 differs, Slider 1074, Contact Field 455, borders on all modules 2880, Circle Counter 662, all 0 differs; bina-modules 212 screens 0.10% | 13f settings migrations: et_pb_module_shortcode_attributes migrations ported (content saved by older Divi versions migrated before the settings check, after dynamic content as in PHP; migration-added attributes that are not module fields skipped), Image tablet/phone alignment, Fullwidth Header content width, et_pb_generate_responsive_css; sweeps BINA_VERSION=3.0 2014 identical (22 differs: image filters, fixed with module gaps), 4.10 1231 identical 0 differs; bina-modules 0.10% | 13g module gaps: Signup render, Comments open, Fullwidth Portfolio/Portfolio/Filterable Portfolio listing projects, modules' image child_ filters (7 modules); REST routes for theme post types with show_in_rest (Divi's project, project_category, project_tag; dynamic routes per active theme); sweeps Signup 1294, Comments 1201, Portfolio 803, Filterable 846, filters 257 identical 0 differs; full suite 174/178 (footer flake + env) | main full suite fixed: et_pb_sticky_elements [] , language order in the Divi dumps, the Page Settings meta box hook order, divi-lists onboarding redirect | 13g Menu + Fullwidth Menu with a real menu (logo, search, icon/colour styles, wp_setup_nav_menu_item filter, per-request filters): sweeps 864/866 identical 0 differs | 13h Theme Builder on the site: body layouts, template conditions (use on / exclude from), a layout's own module styles and custom CSS; body/footer layouts in the TB's Visual Builder, the VB on a page with templates; specs divi-theme-builder-body/-vb pass | 2026-12-29 merged: library item editor, flakes (every image decoded before a shot), child modules' sticky, 13f portability (Divi import/export), long-tail-2 (not-ported inventory docs/not-ported.md + ports); main sharded suite 6 lanes 187/188 + portability rerun 6/6 | next: 13f portability/import (Divi 3.0 + 4.10 clean but the image filters, merging after module gaps), module gaps (Signup, Comments open, Fullwidth Portfolio, image filters in 6 modules), baseline gaps | 13f older content | 13g module gaps | 13h builder leftovers
 14   Plugins (gradually)              [ ]     [ ]     [ ]     plugin system, ~100 popular plugins over time, directory on waupress.com, convert-your-own pipeline
 15   Email drivers                    [ ]     [ ]     [ ]     Cloudflare Email, Resend, Gmail API, SMTP; keyed in by the site owner
 16   Driver ecosystem                 [ ]     [ ]     [ ]     Turso, S3, Vercel Blob, ...; WauHost DB/storage not started; test on our CF account + home52 Node container

 NOW   2027-01-02: origin/main 0b9662a (vb-settings, children-a, suite-stability, sliders+epanel-tail, modules-d, ajax-framework merged); helpers merging main into blog-gallery-2 (dc52 L14/15) and wp-embeds (ryzen0 L8/10) | plan: ~/.claude/plans/valiant-crafting-mccarthy.md (Feature 13)
 NEXT  13b-13h | then 14 plugins, 15 email drivers, 16 drivers (each its own plan) | 12b Cloudflare real test deploy (asks Aizu)
 LATER divi-lists.spec.ts only passes after an earlier spec made an auto-draft (fails alone, on Workers too) | Theme Options "Updates" tab asks for the vendor account (hide when branded) | Posts list: the reference prints the editor's prefetch links on edit.php?s=… with Divi (seen 10e3, not checked further) | Revisions: 3 the reference saves and ours doesn't in a full run (see decisions) | BINA modules still throwing: Audio, Gallery, Video, Video Slider, Signup, Post Slider, Fullwidth Portfolio (oEmbed, library images, [audio]) | Divi: its one-time migrations (Library, presets, email providers; they write et_divi) | Customizer: scheduled changesets, its own revisions, Site Logo width | Users: application passwords (the reference has them off without HTTPS), the new-password strength meter check | Settings: Policy Guide tab, language packs | Terms: term meta, custom taxonomies, Most Used tag cloud in the classic editor | Login: confirmaction (privacy), production email | Admin: notices, color scheme setting, command palette menu items | Front end: feeds, attachment pages (when enabled), comment emails, wp_navigation menus | Media: EXIF/IPTC metadata, PDF previews, audio/video players and playlists, galleries, client-side video, the 7.2 featured-image field's set/replace flow | Editor: lock takeover dialog, schedule/private UI checks, non-admin roles
 TODO  https://886f39xfhu.publish.my  (npm run todo:publish)
 TEST  npx playwright test resets both local sites first (SKIP_RESET=1 to skip)
 RUN   ours http://localhost:8084 (npm run dev) | ref http://localhost:8081 (npm run ref:up)
 ONLINE https://waupress-dev.aizu-ikmal.workers.dev (npx wrangler deploy --env dev; pinned to Singapore by the database: 2.7-3.7 s a page)

 DECISIONS MADE IN LOOP (low-risk, took the recommended option)
 2027-01-02 merge  Merged vb-settings, children-a, portability-tb-fix (pushed ef38e6f), then suite-stability, sliders,
                  modules-d, ajax-framework: sliders' get_comments_number filter (et_comment_count, as PHP) kept over
                  suite-stability's helper. wordpress.org reordered its translations list (pt_BR after pt_PT): 6 Divi
                  dumps edited for that one entry (a fresh dump off lane 1's ref picked up other state). TB VB body
                  12.25% = lane 7 only (scroll offset; passes on L6/L12/L13). Pushed 0b9662a.
 2026-12-29 merge  Merged flakes, child-sticky, portability, long-tail-2 (dynamic assets: main's copy kept, same logic);
                  full suite sharded over 6 lanes (37 min instead of 1.6 h): 187/188, the 1 a dropped socket, rerun 6/6.
 2026-12-26 road Aizu: users migrate their own sites (not us). Order: 13 finish BINA, then plugins (gradual, directory +
                  convert-your-own pipeline), email drivers (CF Email/Resend/Gmail/SMTP), drivers on market services
                  (Turso, S3, Blob). WauHost paid DB/storage not started.
 2026-12-25 11a   Drivers: src/drivers/types.ts (Database, Storage, Images, Assets in D1/R2/Images/assets' shape),
                  the Cloudflare bindings pass as they are (src/drivers/cloudflare.ts proves it). Full suite 178/178
                  (first run died on a full disk: ENOSPC; Aizu OK'd deleting 6 GB of old scratch snapshots).
 2026-12-25 11b+12a Node.js adapter (SQLite file, uploads folder, sharp) and the installer (npx waupress, tools/setup.ts)
                  merged from the drivers worktree; main full suite 177 + media detach rerun 1/1 (timed out in the full
                  run only). Theme branding for setup users: Themes screen, details, dashboard line, Role Editor, BINA
                  screenshot; Dashboard/Support Center hidden when branded (Aizu). themes/bina.zip committed (Aizu:
                  the theme lives in the codebase; AGENTS.md rule 7 rewritten).
 2026-12-24 10h4b Backend builder frame (?et_bfb=1, lane 4) merged: boots, saves; Update keeps a published post published;
                  Custom Fields "— Select —". tools/install.ts --no-test-user (real sites skip the test subscriber).
                  docs/install.md (local run + own Cloudflare account) and README "Try it". Main full suite 175 +
                  reruns 20/20. posts-list Quick Edit's reload step also opens on a search now.
 2026-12-24 10h7b Header layouts edited in the Visual Builder inside the Theme Builder (?et_tb=1): opened HTML identical,
                  screen 0.00%, saved through et_fb_ajax_save. Left (docs/divi.md): body/footer layouts in the VB, body
                  layouts rendered, template conditions, a layout's module styles, the VB on pages with TB templates.
                  Main full suite 171 + reruns 31/31. Known flake: bina-case-filterable-portfolio-1 (menu height,
                  6.7% once in three runs, then 0.00%).
 2026-12-24 10h7a Theme Builder templates on the site (lane 3) + the classic editor for builder pages (lane 4) merged;
                  main full suite 175 passed. Found: revisions are made after save_post (REST: after the meta), as 7.2;
                  no _edit_last on REST create; footnotes copied to revisions. posts-list Quick Edit now opens on a
                  search for its post (posts other specs leave behind pushed it off page 1 in full runs).
                  10h7b (VB inside the TB) sized, not started: needs body layouts, template conditions, layout styles.
 2026-12-24 10h6  Theme Builder page + API (lane 3) and the review fixes (lane 2) merged; main full suite 169 + reruns.
                  Review fixes: wp_kses on the HTML-API sanitizer, esc_url full port, autoload 'auto', header logo
                  size, et_update_custom_css_data_cb, user-role fallback, loose in_array (formatting.spec vs PHP).
                  Order bug found: the block editor's Divi typography styles now come from the site's et_divi
                  (ET_GB_Editor_Typography), not the dump. divi-theme-builder copies the reference's
                  et_account_status (written by an Elegant Themes answer before no-calls-home blocked requests).
 2026-12-24 10h   10h1-3 Visual Builder (lane 2) + 10g6 Dashboard/Support Center + 10h4 post editor/BFB (lane 4), each
                  full suite + reruns green in its lane, merged into main; main full suite 164 + reruns 34/34 green.
                  Found while merging: the theme's wp_theme term slug must go through sanitize_title (Divi -> divi);
                  REST excerpts are 101 words only on admin requests; rest-menus spec renumbering skips the status
                  line; divi-editor untrashes post 1 itself (block-editor's spec trashes it earlier in the run).
 2026-12-22 10d5  The check is REST-level (tests/rest-menus.spec.ts, 33 calls compared whole): no screen in reach
                  uses these routes yet (the Navigation block's classic-menu import is in the block editor, 10h).
 2026-12-22 10d5  Items in the spec get distinct menu_order: the reference returns ties in MySQL's own order.
 2026-12-22 10d5  Divi's one-time redirect to its onboarding after activation is not ported (onboarding is outside
                  Feature 10); the spec logs in again when it meets it.
 2026-12-22 10d5  themes.json: only the new OPTIONS /wp/v2/menu-items (Divi) was merged in, because a full
                  `npm run upstream theme-rest` also reorders the block patterns the reference lists (it varies).

 2026-12-22 10d5  Full suite 138/152: the block editor's Welcome Guide picture (from wordpress.org) differed 4.33%
                  once, the guide stayed open and blocked 11 later editor tests; rerun: all pass. rest-menus.spec
                  then met drifted ids, so it now compares the ids it made as #1, #2, …
 2026-12-22 10d5  admin-email.spec "admin email check screen" failed twice as the first test after a site reset,
                  then passed 5 runs in a row (also right after a reset). Not touched by 10d5; logged as flaky.
 2026-12-22 10e1  The Customizer dump now runs customize.php's real order (manager at plugins_loaded) instead of
                  re-ordering hooks by hand; block themes' dumps unchanged apart from setting defaults.
 2026-12-22 10e1  divi-customizer.spec logs in a second time when the reference's login form comes back empty
                  (the same intermittent reference behaviour as admin-email.spec; cause not found yet).
 2026-12-22 10e1  Full suite 140/153: the Welcome Guide picture cascade again (12 editor tests), and rest-menus.spec
                  met page 2's revision ids drifted by it (_embed predecessor-version); failed-only rerun: 13/13 pass.

 2026-12-22 10e2  A publish saves only the changeset's keys into et_divi (checked on the reference; the preview, by
                  contrast, fills every setting's default in). My first try saved all defaults on ours; corrected ours'
                  et_divi by hand to what the fixed publish saves (test data, no deletion).
 2026-12-22 10e2  The Customizer pane's first load converts empty widget options as WordPress does (a write); the dump
                  loads the pane once first so both users see the same state.
 2026-12-22 10e2  Divi's et_sanitize_font_icon and et_sanitize_html_input_text are not ported: changing those two
                  settings throws "not ported yet": the buttons' icon, the phone number and the custom footer credits.

 2026-12-22 10e2  Divi's one-time migrations (the Library's et_pb_layouts_updated, library_removed_legacy_layouts,
                  presets, email providers) are not ported. On the reference they run on the first wp-admin page that
                  loads the builder and rewrite et_divi via get_option(): if that page is the Customizer, every setting's
                  default is saved too. divi-customizer.spec opens themes.php?activated=true first (where WordPress
                  lands after activating), so the specs don't depend on which test runs first. Port: queued in LATER.

 2026-12-22 10e2  Full suite 152/154: divi-customizer's HTML check met a post id made by another spec (now checks
                  pages that list none), rest-menus met page 2's revision id (now normalised). Found while checking:
                  the reference saves 3 revisions ours doesn't during the earlier specs (posts 46 ~14:44, 44 and 25
                  ~15:10-15:12 in that run) - to investigate (LATER).

 2026-12-23 10e3a Full suite 154/155: customize-menus.spec met a post id another spec made (now compares post items
                  by URL); rerun: passes.

 2026-12-23 10e3b Full suite 154/156: customize-menus met drifted item ids (now numbered in order) and the reference's
                  search over every taxonomy (WordPress passes get_terms() 'taxonomies', not a real argument: ported);
                  rerun 2/2 and the search checked on a wp_theme term. Slip: that search fix went into src while the
                  suite was still running (against LOOP.md); the rest of that run used it. Not repeated.

 2026-12-23 10e4  Full suite 156/157: customize-menus' page HTML met a drifted menu item id (now ignored there). Its
                  first rerun timed out waiting for the Customizer to load (60 s), the second passed: logged as flaky.

 2026-12-23 10f1  The renderer port was drafted by a helper agent in the worktree (it reported a byte-identical page from
                  a copy of the local data); reviewed and checked here on the live sites before it went into main.

 2026-12-23 10f1  Full suite 157/158: bina-modules met another created page's drifted id in Divi's page menu (now every
                  page the test made is numbered); rerun passes.

 2026-12-23 10f2  Drafted by a helper agent in the worktree from source (the sites were busy with the suite); checked
                  here on both sites: two fixes on top (the Image module's width rule per mode, Divi's
                  disable_wptexturize filter for the Code module).

 2026-12-23 10f3  Drafted by a helper agent from source; checked here on both sites. Fixes on top: the YouTube network
                  label is "Youtube" in Divi; a contact form counts as submitted only when its own submit field is
                  posted (a REST save of the page rendered it and threw). Blog, Gallery and Video throw (post loop,
                  library image sizes, oEmbed not ported) - left for 10f4.

 2026-12-23 10f4a Drafted by a helper agent from source; checked here on both sites. Fix on top: Team Member's default
                  animation is "off" (Divi's default props, not its field list; read from the reference).

 2026-12-23 10f4b Drafted by a helper agent from source; checked here on both sites. Fixes on top: an empty main query on a
                  REST save (empty_wp_query), Post Title's title on any page, wp_kses's sorted attributes in
                  et_get_safe_localization, esc_url on script srcs, the Fullwidth Menu's classes. Map screenshots mask the
                  map canvas (Google's live tiles); its HTML is still compared. Audio, Gallery, Video, Signup, Post Slider
                  and Fullwidth Portfolio still throw "not ported yet" (to LATER). Full suite: 24 failures from a page
                  an interrupted filtered run left on the reference (+ the Welcome Guide's animation frame); the spec
                  now sweeps its own leftover bina-case-* pages first; the 24 reran green (32/32).

 2026-12-23 10g1 Theme Options page drafted by a helper agent (from v1's port); checked here. Added on top: the dump's
                  page/admin_init trick, React's re-registration in the dump, the Code Snippets app, et_common_data,
                  wpColorPickerL10n, an admin_head action, the late emoji action, the builder shortcodes only when Divi
                  loads its framework, Divi's four after_switch_theme callbacks (BFB on, as the reference), htmldiff
                  --brand. The dump and the spec remove the translations transient the page makes on the reference.
                  Full suite: 14 failures from bina-case-post-content-1 left on the reference (its REST delete, which
                  renders the page first, does not finish there while Divi is active): the BINA spec now deletes its
                  pages after switching back to ipsum; the 14 reran green (22/22).

 2026-12-23 10g2 Drafted by a helper agent; checked here. Fixes on top: the no-JS save/reset list has no Builder tab
                  (et_builder_settings_init runs on current_screen), update_custom_css_data + Divi's back-sync, PHP objects
                  in serialize (et_divi's stdClass), the spec runs Divi's migrations on the reference before copying rows.

 2026-12-23 10g2 Fix: new static imports moved Divi's front-end hooks (fitvids before divi-custom-script): imports that
                  pull in modules with top-level hooks are made inside callbacks (custom_functions, builder settings).
 2026-12-23 10g3 Role Editor drafted by a helper agent; dump run (npm run upstream role-editor); spec passed first run.
 2026-12-23 speed Aizu: "fast fast", holiday on the 25th: six helper agents draft in parallel worktrees
                  (~/projects/waupress-wt-*), checked and merged here one at a time.

 2026-12-23 suite Two lanes now (lane 2: ~/projects/waupress-lane2, reference :8091 waupress-ref2, ours :8094). Under load a
                  login timed out and left a tag on one site; the 24 failures it caused reran green from a reset. htmldiff
                  now normalises userSettings' time and the editor preferences' _modified (per-browser timestamps).

 2026-12-23 f4c BINA batch 4 (Audio, Video, Video Slider, Gallery, Post Slider x2, Fullwidth Portfolio) and featured
                  images (Background.php image styles, library image srcset) drafted by a helper agent, merged and checked
                  here (BINA spec 192 screens <=0.09%; timeout raised to 40 min; id renumbering skips CSS lengths).
 2026-12-23 10i   Branding layer (BRAND_THEME=1, off by default) drafted by a helper agent, merged; nothing changes while off.

 2026-12-23 review A helper agent reviewed 2fcf8ed and 94a903d against PHP: 9 findings (kses 'strip' on the old parser,
                  simplified wp_kses_post, new options' autoload 'yes' not 'auto', header logo size, esc_url without
                  http://, Divi's custom-CSS cache clear, user-role fallback, …): being fixed in ~/projects/waupress-fix1.

 2026-12-23 mig   Divi's one-time migrations (after_setup_theme/init/wp_loaded/admin_init hooks, onboarding redirect,
                  ajax early return, Customizer re-reads) and lane env (REF_URL/OURS_URL/REF_COMPOSE_PROJECT…): fixed in
                  lane 2 by a helper agent; et_divi after activation byte-identical; full suite 157 + 5 reruns green.

 2026-12-23 lists 10g4 Projects list + taxonomies, 10g5 Divi Library list, 10h5 Library layouts (helper agent, lane 3 green),
                  merged into main with one copy of each feature shared with the migrations (prefetch, post-type
                  supports). Fix: the et_onboarding page renders (empty), so Divi's welcome notice lands where PHP's does.

 QUEUED FOR AIZU (deletions are never done in loop mode)
 (none)
