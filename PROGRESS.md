WAUPRESS - PROGRESS                                     updated 2026-12-21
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
 6    Media                            [x]     [~]     [~]     23 screens 0.01-0.31%, uploads, image editor
 7    Pages, categories, tags          [ ]     [ ]     [ ]
 8    Users, Settings                  [ ]     [ ]     [ ]
 9    Menus, Customizer                [ ]     [ ]     [ ]
 10   Divi (BINA)                      [ ]     [ ]     [ ]     user's own Divi.zip

 NOW   Feature 6: 6a-6d done (screens, uploads, library actions, image editor); next 6e block editor + front end
 HEALTH front-end specs expect featured images now (fixtures); our render lands in 6e
 LATER Login: confirmaction (privacy), production email | Admin: notices, color scheme setting, command palette menu items | Front end: feeds, attachment pages, comment emails, wp_navigation menus | Editor: lock takeover dialog, schedule/private UI checks, featured image (F6), non-admin roles
 TODO  https://886f39xfhu.publish.my  (npm run todo:publish)
 TEST  npx playwright test resets both local sites first (SKIP_RESET=1 to skip)
 RUN   ours http://localhost:8084 (npm run dev) | ref http://localhost:8081 (npm run ref:up)
