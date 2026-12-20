WAUPRESS - PROGRESS                                     updated 2026-12-20
==========================================================================
 #    FEATURE                          SCREEN  MECH    CHECK   NOTE
 ---  -------------------------------  ------  ------  ------  -----------
 M0   Skeleton                         [x]     [x]     [x]     WP 7.2, D1, ref :8081
 1    Login                            [x]     [x]     [x]     7 screens 0.00% diff
 1b   Login part 2 (reset, register)   [x]     [x]     [ ]     mailpit :8025
 2    Admin shell (dashboard, menu)    [ ]     [ ]     [ ]
 3    Posts list                       [ ]     [ ]     [ ]
 4    Block editor save/publish        [ ]     [ ]     [ ]
 5    Public post                      [ ]     [ ]     [ ]
 6    Media                            [ ]     [ ]     [ ]
 7    Pages, categories, tags          [ ]     [ ]     [ ]
 8    Users, Settings                  [ ]     [ ]     [ ]
 9    Menus, Customizer                [ ]     [ ]     [ ]
 10   Divi (BINA)                      [ ]     [ ]     [ ]

 NOW   Feature 1b Login part 2: check (playwright)
 LATER Login: lost-password email (needs email sending), interim/reauth modal
 TODO  https://886f39xfhu.publish.my  (npm run todo:publish) 45/5452
 RUN   ours http://localhost:8084 (npm run dev) | ref http://localhost:8081 (npm run ref:up)
