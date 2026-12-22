WAUPRESS - PROGRESS                                     updated 2026-12-22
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
 10   Divi -> BINA                     [~]     [~]     [~]     10a Divi in (Themes 0.01%) | 10b classic core: shortcodes, menus, widgets, lists, archive blocks (REST identical), classic template lookup | 10c public site: 19 screens 0.00-0.09%, 37 page types HTML-identical (in and out), Customizer CSS = PHP on 6 option sets | 10d1 wp-admin with Divi: 15 screens 0.00-0.02% | 10d2-3 Menus: 8 states 0.00-0.01%, HTML identical | 10d4 Widgets: 5 states 0.00%, page HTML identical, REST sidebars/widgets/widget-types identical, /batch/v1

 NOW   10d4 Widgets screen done and pushed (full suite 151/151); next: /loop next -> 10d5 REST menus (rules: LOOP.md) | plan: ~/.claude/plans/valiant-crafting-mccarthy.md
 NEXT  10d5 REST menus | 10e Customizer | 10f BINA modules | 10g Divi admin | 10h Visual/Theme Builder | 10i branding
 LATER Customizer: scheduled changesets, its own revisions, Site Logo width | Users: application passwords (the reference has them off without HTTPS), the new-password strength meter check | Settings: Policy Guide tab, language packs | Terms: term meta, custom taxonomies, Most Used tag cloud in the classic editor | Login: confirmaction (privacy), production email | Admin: notices, color scheme setting, command palette menu items | Front end: feeds, attachment pages (when enabled), comment emails, wp_navigation menus | Media: EXIF/IPTC metadata, PDF previews, audio/video players and playlists, galleries, client-side video, the 7.2 featured-image field's set/replace flow | Editor: lock takeover dialog, schedule/private UI checks, non-admin roles
 TODO  https://886f39xfhu.publish.my  (npm run todo:publish)
 TEST  npx playwright test resets both local sites first (SKIP_RESET=1 to skip)
 RUN   ours http://localhost:8084 (npm run dev) | ref http://localhost:8081 (npm run ref:up)
 ONLINE https://waupress-dev.aizu-ikmal.workers.dev (npx wrangler deploy --env dev; pinned to Singapore by the database: 2.7-3.7 s a page)
