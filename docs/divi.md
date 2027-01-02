# Divi → BINA: working notes

Feature 10 ports Divi 4.27.6 (the user's own zip, `vendor/Divi.zip`; `npm run upstream theme vendor/Divi.zip`).
Plan: steps 10a–10i in `PROGRESS.md`. These notes record what the reference does, for the port to match.

## Activating Divi (reference, 2026-12-21)

`wp theme activate Divi` writes:

- **WordPress's switch:**
  - `stylesheet`, `template` and `current_theme` = Divi, and `theme_switched`;
  - `theme_mods_Divi` = `{0: false, custom_css_post_id: -1, et_pb_css_synced: 'yes', nav_menu_locations: []}`;
  - `theme_mods_ipsum` gains the widgets it had (`sidebars_widgets` with a time);
  - `sidebars_widgets` keeps the widgets by sidebar id and adds Divi's empty areas:
    `{wp_inactive_widgets: [], sidebar-1: [block-2, block-3, block-4], sidebar-2: [block-5, block-6], sidebar-3..7: [], array_version: 3}`;
  - `rewrite_rules` is regenerated (Divi's project post type).
- **Divi's setup:**
  - `et_divi`: migration flags only; there are no display options, so every `et_get_option()` falls back to its default.
  - `et_core_version` (4.27.6), `et_bfb_settings`, `et_divi_builder_presets_history_meta`, `et_images_temp_folder`,
    `et_safe_mode_plugins_allowlist`, `et_schedule_clean_images_last_time`, `et_support_center_installed`,
    `et_core_page_resource_remove_all`.
  - `widget_aboutmewidget`, `widget_adsensewidget`, `widget_advwidget`: empty, Divi's three widgets.
  - Transients: `et_core_path`, `et_core_version`, `et_builder_show_bfb_welcome_modal`.

The first front-end view then writes (the reference writes on GET, so pages are compared on the second view):

- `_et_builder_da_feature_cache` and `_et_builder_gf_feature_cache` (Divi's per-page feature caches);
- `et_divi` gains keys (651 bytes);
- `et_pb_builder_options` and `et_divi_builder_global_presets_ng`;
- transients `et_check_mod_pagespeed` and `_et_builder_gf_feature_cache`.

## The public site's head (Divi active, no builder content)

In order:

1. `X-UA-Compatible` meta and the pingback link.
2. The `document.documentElement.className = 'js'` script.
3. `<title>`, printed by Divi.
4. The `fonts.gstatic.com` preconnect, and `et-divi-open-sans-inline-css` (Google Fonts CSS, inlined).
5. Feed links.
6. The `Divi v.4.27.6` generator meta.
7. Block library styles on demand.
8. `global-styles`.
9. `divi-style-inline-inline-css` (style.css inlined) and `divi-dynamic-critical-inline-css`.
10. The REST, RSD and WordPress generator links.
11. Divi's viewport meta.
12. `et-divi-customizer-global-cached-inline-styles`: a link to `wp-content/et-cache/global/et-divi-customizer-global.min.css?ver=<mtime>`.

There is no robots meta.

## Divi's fallback menu (no menu assigned)

`header.php` calls `wp_nav_menu( theme_location primary-menu, fallback_cb '' )`. When that returns nothing, it calls
`show_page_menu()`, which uses `wp_list_pages` with depth 1 and Divi's page options, and then `show_categories_menu()`
(`wp_list_categories` with Divi's options).

## Hooks with Divi active (reference, after the `wp` action)

What runs on the hooks that build a page, with priorities, in order. Core's callbacks are listed too, because the port
registers them at the same priorities so Divi's land between them as in WordPress.

- **wp_head:**
  - 0: wp_enqueue_img_auto_sizes_contain_css_fix
  - 1: _wp_render_title_tag, wp_enqueue_scripts, wp_preload_resources, wp_robots, wp_post_preview_js,
    wp_print_auto_sizes_contain_css_fix, wp_maybe_inline_styles, ET_Builder_JQuery_Body::add_jquery_sub
  - 2: wp_resource_hints, feed_links
  - 3: feed_links_extra
  - 4: wp_oembed_add_discovery_links
  - 7: head_addons
  - 8: wp_print_styles
  - 9: wp_print_head_scripts
  - 10: rest_output_link_wp_head, rsd_link, locale_stylesheet, wp_generator, rel_canonical, wp_shortlink_wp_head,
    _custom_logo_header_styles, wp_oembed_add_discovery_links, wp_oembed_add_host_js, et_add_viewport_meta,
    et_common_global_js_vars, add_favicon, _custom_background_cb
  - 12: integration_head
  - 50: wp_print_font_faces
  - 99: wp_site_icon, ET_Core_PageResource::head_output_cb
  - 100: et_add_custom_css
  - 101: wp_custom_css_cb
  - 103: ET_Core_PageResource::head_late_output_cb
- **wp_footer:**
  - 1: wp_enqueue_global_styles, wp_enqueue_stored_styles, wp_maybe_inline_styles
  - 10: wp_print_speculation_rules, the_block_template_skip_link, WP_Duotone::output_footer_assets,
    et_customizer_preview_footer_action, the script module printers (import map, modules, preloads, data),
    ET_GB_Block_Layout footer, ET_Builder_Library::render_session_expired_modal,
    ET_Dynamic_Assets (process_late_detection_and_output, enqueue_dynamic_scripts_late,
    maybe_inject_fallback_dynamic_assets), et_builder_get_modules_js_data, et_builder_print_font,
    ET_Core_SupportCenter safe mode indicator, _action_et_pb_box_shadow_overlay
  - 12: integration_body
  - 19: et_builder_maybe_ensure_heartbeat_script, ET_Builder_Element::set_advanced_styles,
    ET_Builder_Element::maybe_force_inline_styles
  - 20: wp_print_footer_scripts, print_a11y_script_module_html, ET_Core_PageResource::footer_output_cb
  - 21: print_script_module_translations
  - 1000: wp_admin_bar_render, ET_Builder_Module_Use_Detection::footer
- **wp_enqueue_scripts:**
  - 1: block style variation styles, block custom CSS
  - 9: WP_Duotone::output_block_styles, et_builder_preconnect_google_fonts
  - 10: core (emoji styles, block styles, classic theme styles, global styles, stored styles, admin bar), then
    et_divi_load_fonts, et_divi_load_scripts_styles, et_divi_enqueue_stylesheet, et_enqueue_smoothscroll,
    et_enqueue_magnific_popup, et_divi_customize_preview_js_context, et_divi_customizer_styles, the code snippets VB,
    ReCaptcha, ET_Builder_Library::enqueue_scripts, ET_Dynamic_Assets (enqueue_dynamic_assets,
    enqueue_dynamic_scripts_early), ET_Builder_JQuery_Body::remove_jquery_sub, et_builder_preprint_font,
    et_shortcodes_css_and_js
  - 11: WP_Duotone::output_global_styles, ET_Core_PageResource::head_early_output_cb,
    et_builder_load_global_functions_script, et_builder_load_modules_styles
  - 15: et_core_register_common_assets, ET_GB_Block_Layout preview styles
  - 100: et_dequeue_block_css
  - 1000: wp_localize_jquery_ui_datepicker
  - 99999998: et_divi_replace_parent_stylesheet, et_divi_print_stylesheet
  - 99999999: et_requeue_child_theme_styles
- **body_class:**
  - 9: et_theme_builder_frontend_add_body_classes
  - 10: et_customizer_color_scheme_class, et_customizer_button_class, et_add_wp_version, et_layout_body_class,
    et_divi_sidebar_class, et_divi_customize_preview_class, et_divi_theme_body_class, ET_GB_Block_Layout,
    et_builder_add_body_class, et_builder_body_classes, et_builder_wc_body_class
- **the_content:**
  - 0: et_pb_the_content_prep_code_module_for_wpautop
  - 1: ET_GB_Block_Layout::modify_layout_content_output
  - 8: block hooks, WP_Embed (run_shortcode, autoembed)
  - 9: do_blocks
  - 10: wptexturize, wpautop, shortcode_unautop, prepend_attachment, wp_replace_insecure_home_url,
    et_delete_post_gallery, et_builder_add_builder_content_wrapper, et_pb_fix_builder_shortcodes,
    et_remove_blockquote_from_content
  - 11: capital_P_dangit, do_shortcode
  - 12: wp_filter_content_tags, et_builder_filter_content_image_tags
  - 20: convert_smilies
  - 1500: et_pb_content_main_query
  - 9999: ET_Builder_Section::reset_element_indexes
- **Others:**
  - et_head_meta: et_force_edge_compatibility_mode
  - pre_get_document_title: elegant_titles_filter
  - post_class: et_layout_post_class, et_pb_post_class
  - wp_print_footer_scripts: et_builder_dequeue_minified_scripts (9), _wp_footer_scripts (10)

## The public site's assets (10c)

What prints where, and the port that prints it:

- **Head:** the Google Fonts CSS for Open Sans, fetched once per user agent (ttf, woff, woff2) and cached in
  `_et_builder_gf_feature_cache` (`includes/builder/class-et-builder-google-fonts-feature.ts`). `style.min.css` is
  printed inline as `divi-style-inline` (`functions.ts`). The critical CSS comes next (`class-dynamic-assets.ts`), then
  the Customizer CSS link (`core/components/PageResource.ts`, its CSS in `customizer-css.ts`).
- **jQuery moves to the footer** (`includes/builder/feature/JQueryBody.ts`). A stub in the head collects early calls,
  and jQuery's inline `after` script replays them.
- **Footer:** `divi-custom-script` carries `DIVI`, `et_builder_utils_params`, `et_frontend_scripts`, `et_pb_custom` and
  `et_pb_box_shadow_elements`, followed by fitvids and `et-core-common`.
- **Block styles on demand (WordPress 7.2, classic themes):** the blocks' styles and the global styles are captured
  in the footer and moved up into the head (`wp_hoist_late_printed_styles` in `template-canvas.ts`).

### et-cache (in R2: `wp-content/et-cache/...`)

- **Dynamic CSS:** one folder per page: the post id, `home`, `search`, `archive`, `notfound`, `author/<id>`,
  `taxonomy/<tax>/<id>`. The folder holds `et-divi-dynamic[-<id>]-critical.css` (printed inline),
  `et-divi-dynamic[-<id>].css` (linked) and an empty `-late` file.
- **When Divi splits the CSS:** with page content, Critical CSS splits it and everything is "above the fold", so it
  all goes inline. With no content (a 404, an empty search), nothing is split and the CSS is linked.
- **Reuse:** Divi reuses a folder's files until something clears them. So `search` keeps whatever the first search
  made, empty or not. The port keeps the same files with a stamp (widget, `et_divi` and `theme_mods_Divi` options,
  plus the post's or the site's last save) and treats a changed stamp as Divi's clearing.
- **Switching away from Divi empties et-cache** (`et_core_page_resource_auto_clear`, fired with the old theme's hooks).
- **Divi's first front-end view after et-cache was emptied generates nothing:** it only creates the directory. The
  port generates from the first view, so specs view each site once after activating Divi.
- **The Customizer CSS:** `et-cache/global/et-divi-customizer-global.min.css`, linked at `wp_head` 103. Previews and
  password-protected posts print it inline. The port makes it on every request and rewrites the file when it changes.
  `npm run upstream divi-customizer-css` dumps it for six option sets, for `tests/divi-customizer-css.spec.ts`.
- **Singular pages:** from their second view on, they also print an empty `<style id="et-critical-inline-css">`. That
  is the builder's unified styles; their 0-byte files exist after the first view.

### Not ported yet (each throws "not ported yet" when used)

- The Blog module with video or gallery posts (`et_get_first_video` with its overlay, `et_pb_gallery_images( 'slider' )`).
- Customizer fonts.
- ePanel custom colours (`divi_custom_colors`: Divi calls a function it never defines, a fatal error on the reference too).
- ePanel code boxes (AdSense, Integration) with HTML outside `<script>`s (`et_core_fix_unclosed_html_tags`' DOMDocument).
- Builder pages: unified styles and modules (10f).
- Trackbacks and pingbacks.
- Unlisted: the Visual Builder link points at a builder that comes in 10h.

## wp-admin with Divi active (10d1)

What Divi (and being a classic theme) changes on every admin screen, now matched:

- **Menus.** Appearance gets the classic-theme items: Design (Divi has a `theme.json`), Customize with
  `return=<this page>`, Widgets, Menus, Background twice (the Customizer link and the old
  `themes.php?page=custom-background` screen), Theme File Editor last. Projects (Divi's `project` post type) sits
  after Comments with its two taxonomies. Divi's own menu (`add_menu_page` in `admin_menu`) comes after Settings:
  Dashboard (with an "1" badge: no Elegant Themes account), Theme Options, Theme Builder, Theme Customizer,
  Role Editor, Divi Library, Support Center. Its pages answer "not ported yet" (10g, 10h); `admin.php?page=…`
  dispatches to the page callback like `wp-admin/admin.php`.
- **The admin menu API** (`src/wp-admin/includes/plugin.ts`): `add_menu_page`, `add_submenu_page`,
  `add_theme_page`, page hook names, `menu_page_url`. `menu.ts` builds `$menu`/`$submenu` into
  `wp.globals.admin_menu`, runs `admin_menu`, and renders page links as `menu-header.php` does. The command palette
  (`wp_enqueue_command_palette_assets`) is built from it too.
- **Assets, every screen.** `et-core-admin` (registered twice: `etCore` is printed twice, as on the reference),
  `et-core-version-rollback`, `library-menu-styles`, `et-core-common`, `et-support-center`. Hook order matters:
  core's file-level hook, then VersionRollback (after_setup_theme), the builder (init, lowest priority), the
  Support Center (init); `functions.ts` calls them in that order. `wp_enqueue_emoji_styles` runs after the theme's
  callbacks (admin-filters.php loads after the theme), `wp_auth_check_load` and the command palette before.
- **Builder pages** (`et_builder_should_load_framework`: themes.php, options-permalink.php, post editors, …): the
  Library's Open Sans and notification styles, the failure-notice script, and the layout import/export dialog
  (`ET_Core_Portability`, et_builder) with its assets. `postMaxSize` / `uploadMaxSize` are the reference PHP's 8 / 2.
- **Body classes** `et-wp-after-3_8 et-admin-page`, before the page's own (`admin_body_class`).
- **Posts lists:** the "Edit With Divi" row action (`post_row_actions` / `page_row_actions`, now real filters),
  the Divi entry of the Add New menu (`admin_print_scripts-edit.php`), `display_post_states`; Bulk Edit's Format
  select (Divi supports post formats).
- **Dashboard:** the classic theme's welcome panel columns. **Themes:** the active theme's buttons
  (`$current_theme_actions`) and the Customize link with `?theme=Divi`.
- `$content_width` = 1080 (media settings, `image_constrain_size_for_editor`).
- ePanel's old shortcodes (`[box]`, `[tabs]`, …) are registered by name (they show in `mceViewL10n`); using one
  throws "not ported yet".
- The reference's Divi now asks Elegant Themes for updates and gets 4.27.9: `reference/no-calls-home.php` drops
  that answer, since WauPress never calls home.

Not in 10d1: the Projects list and project taxonomy screens (custom post types in `edit.php`, with the Divi
Library in 10g), the post editor with Divi (10h), the Design screen for a classic theme (site-editor.php),
the old Custom Background screen.

## Menus (10d2, 10d3)

- **Write API** (`src/wp-includes/nav-menu.ts`): `wp_update_nav_menu_object`, `wp_update_nav_menu_item`,
  `wp_delete_nav_menu`, `wp_setup_nav_menu_item` for menu items, posts, terms and the screen's stand-ins (Home,
  post type archives), item types with post states in wp-admin, `wp_get_nav_menu_items` with `post_status`.
  Upkeep runs on hooks WordPress also uses, now fired by our code: `delete_post` (menu items of a deleted post go),
  `delete_term`, `transition_post_status` (auto-add new top-level pages). nav_menu term counts count published items.
- **The screen** (`src/wp-admin/nav-menus.ts`, `includes/nav-menu.ts`, the two walkers): every action of
  `nav-menus.php` (add, update through `nav-menu-data` JSON, delete, delete item, move up/down without JS,
  locations; bulk delete is not ported), the first-visit box and column defaults, Screen Options, help. Ajax:
  `add-menu-item`, `menu-get-metabox`, `menu-quick-search`, `menu-locations-save`. `nav-menu.js` is served as is.
- Byte-identical to the reference inside `.wrap` for the empty, populated and Manage Locations screens; the ajax
  answers are identical too. The page's quick search orders by `menu_order DESC, post_title DESC` (the page type's
  default query sets an orderby but no order). Lists over 50 items (paging) and the no-JS search are "not ported yet".
- **Divi's et-cache:** a theme mod set from the Menus screen clears nothing on the reference, so `theme_mods_Divi`
  left the stamp; the Customizer's save clears everything (`customize_save_after`). The empty
  `et-critical-inline-css` style of singular pages now prints only from a page's second view (an empty
  `et-core-unified-<id>.min.css` marker in R2, keyed to the post's last save), as Divi does.
- `tests/nav-menus.spec.ts`: 8 states 0.00–0.01% (empty, created, items added by ajax, sub-item, locations,
  removed, Divi's header and phone menu). `KEEP_MENUS=1` keeps the menu for `tools/htmldiff.ts`.

## Widgets (10d4)

- **The screen** (`src/wp-admin/widgets.ts`): `widgets.php` with the block widgets editor (`widgets-form-blocks.php`).
  What WordPress builds in PHP for the theme is dumped by `npm run upstream widgets` into `src/wp-admin/widgets.json`:
  the editor settings, the block definitions that differ from the post editor's (`divi/layout`, …) and their
  registration order, the categories, what the page and `enqueue_block_editor_assets` queue, what the classic widgets
  (media, text, custom HTML) queue on `admin_print_scripts-widgets.php`, their templates (`admin_footer-widgets.php`)
  and the Custom HTML help tab. The REST preload is made per request. HTML identical to the reference (branding aside).
- **Found on the way:** `admin_notices` now fires on every admin page (Divi's one-time "Welcome to Divi" notice,
  `et_theme_epanel_reminder`, which writes `et_divi`); core's `wp_common_block_scripts_and_styles` runs on block editor
  screens (`wp-block-library-theme`, `enqueue_block_assets`: Divi's `divi-block-editor-style`); admin `wp_resource_hints`
  (`dns-prefetch` for other hosts, here Google Fonts); `[et_pb_split_track]` and the builder's module shortcode names
  (`et_pb_*`, fail-loud until 10f) are registered, so `mceViewL10n` lists them; `get_the_title` leaves off
  "Protected:"/"Private:" in wp-admin; the JSON in the page escapes non-ASCII as WordPress does.
- **Widgets API** (`src/wp-includes/widgets.ts`): the widget types from `src/wp-includes/widget-types.json` (WordPress's
  and Divi's, in registration order), `$wp_registered_widgets` (one per saved instance, or `<type>-1`),
  `retrieve_widgets` saving as WordPress does, `wp_set_sidebars_widgets`, `wp_assign_widget_to_sidebar`,
  `wp_find_widgets_sidebar`, `wp_render_widget`, `wp_render_widget_control`, `next_widget_id_number`; the block
  widget's `form` and `update`. Other types' `widget`/`form`/`update` throw "not ported yet".
- **REST:** `/wp/v2/sidebars` (list, item, update), `/wp/v2/widgets` (list, item, create, update, delete with
  `force`), `/wp/v2/widget-types` (list, item, `encode`; `render` is not ported), and `/batch/v1` (what the editor
  saves through; posts, terms, users and widgets allow it). Identical to the reference; `instance.hash` is each
  site's own `wp_hash`, normalised by `tools/restdiff.ts` / `tools/htmldiff.ts`. The theme's media schema
  (`OPTIONS /wp/v2/media` with Divi's post meta) is a per-theme REST response in `themes.json`.
- `tests/widgets.spec.ts`: the Welcome Guide, the editor, a Paragraph and a Search block added and saved, the reload,
  Divi's Sidebar on a post. `KEEP_WIDGETS=1` keeps the new widgets.

## REST menus (10d5)

- **Endpoints** (`src/wp-includes/rest-api/endpoints/`): `/wp/v2/menus` (the nav_menu terms: list, item, create,
  update, delete with `force`; `locations` and `auto_add` read and written), `/wp/v2/menu-items` (the nav_menu_item
  posts as `wp_setup_nav_menu_item` reads them, saved through `wp_update_nav_menu_item`; delete with `force`) and
  `/wp/v2/menu-locations` (list keyed by location, item). Menus and menu items allow `/batch/v1`.
- **As WordPress does:** a new item gets the schema's defaults (`type` custom, `status` publish, `menu_order` 1), so
  items made without a `menu_order` all share 1; updating a menu without `description` empties it
  (`wp_update_nav_menu_object`); `menu_exists` carries the other menu's id twice (`additional_data`); paging links
  write array params as `menus[0]=…` (`collection_links(…, arrays)`); with Divi active a menu item's `meta` has
  Divi's three post meta (the per-theme `OPTIONS /wp/v2/menu-items` in `themes.json`, read by
  `get_theme_item_schema`).
- `tests/rest-menus.spec.ts`: 33 calls on both sites with Divi active (make a menu in a location, add a page, a
  custom link, a category, a sub-item, list in each context and embedded, change, the 501s and 400s, delete), each
  answer compared whole. Items get distinct `menu_order`s: MySQL returns ties in no fixed order.
- **Known gap:** the reference sends the first request after Divi's activation to Divi's onboarding
  (`page=et_onboarding`, once); onboarding is outside Feature 10, so ours does not. The spec logs in again.

## Customizer pane (10e1)

- **The dump** (`npm run upstream customize`) now covers Divi: 9 panels, 35 sections, 167 controls, 201 settings. It
  runs as customize.php really runs: `IFRAME_REQUEST`, `PHP_SELF` = customize.php so `_wp_customize_include()` makes
  the manager at `plugins_loaded` (before the theme, so Divi's `customize_register` finds core's settings and its
  `admin_init` code sees `is_customize_preview()`), `WP_Customize_Control` loaded before the theme (Divi declares its
  controls only if it exists), the themes templates hooked before `admin_init`. The other user is an administrator
  from the start (Divi's permissions follow the role). The registry is kept as the difference from
  `script-loader.json`; update counts as after a site reset.
- **Where the queue prints:** with widgets support, `WP_Customize_Widgets` fires `admin_print_styles` /
  `admin_print_scripts` / `admin_print_footer_scripts`, so the queue prints there; each marker carries the queue as it
  was then (`<!--WAU:STYLES:a,b-->`, `print_queue`), what is queued later prints at the next. The resource hints are
  made per request.
- **Settings:** `et_divi[...]` and other multidimensional ids read their key path, with the setting's default from the
  dump; Divi's colour-alpha settings print lower-cased. Divi's controls (range, select, font style, checkbox, icon
  picker) have their values filled into the dumped markup. The page adds `admin_body_class` (Divi's), the
  `update-widget` nonce, the editor preferences and the client-side media flag.
- **Preview:** WordPress's own preview scripts are queued on a classic theme; the widget areas and widgets the page
  renders are tallied (`is_active_sidebar`, `dynamic_sidebar`) for `_wpWidgetCustomizerPreviewSettings` and the
  sidebar sections' active state, so the Widgets panel lists them. `isBlockTheme` follows the theme. Divi's own
  preview (its `customize_preview_init` scripts, partial markers, nav menu args) is 10e2.
- `tests/divi-customizer.spec.ts`: the pane, Divi's six panels, Menus, Widgets, four Divi sections and the Sidebar's
  block editor: 14 states at 0.00%. `customize.php` is HTML-identical (the changeset uuid aside).

## Customizer preview and save (10e2)

- **Hook order:** WordPress adds some callbacks after the theme's `functions.php` (at `wp_loaded`, or in
  `customize_preview_init`): `add_late_action` runs them after the theme's at the same priority. The preview's head
  (loading style, frameless redirect), `_custom_background_cb` (new: an empty `custom-background-css` style in the
  preview), the widgets' highlight style (`wp_print_styles`, now fired by `wp_print_styles`), the menus' and settings'
  footer data. `wp_custom_css_cb` is hooked on a classic theme (block themes keep it unhooked).
- **Divi's preview:** `customize_preview_init` is fired; Divi queues `divi-customizer` with `et_main_customizer_data`
  (websafe + Google Fonts, read from the theme's `core/json-data/google-fonts.json` through the assets, sorted as PHP's
  `ksort`), `et_theme_builder_customizer_data`, `divi-customizer-styles`, the hidden social icons and
  `et-customizer-preview-load`. Dynamic assets' late request adds motion effects and sticky elements (no dynamic JS
  in the preview). A classic theme's own handles no longer come from the preview dump.
- **Option previews:** an `et_divi[key]` setting previews into the `et_divi` option: the posted value (sanitized), or
  the setting's default where the option has no such key. So in the preview `get_option('et_divi')` holds every
  setting (Divi's preview CSS then prints more rules, and `et_pb_custom.accent_color` is `#2ea3f2`).
- **Save:** a publish writes only the changeset's keys into the saved option, in the settings' order (checked on the
  reference: no defaults are added). Each setting is sanitized by its `sanitize_callback`, now in the dump (5th
  element): WordPress's (`absint`, `wp_validate_boolean`, `sanitize_hex_color[_no_hash]`, `sanitize_email`) and
  Divi's `sanitization.php` with its choices. Not ported: `et_sanitize_font_icon`, `et_sanitize_html_input_text`
  (throw when those settings change). `customize_save_after`: et-cache cleared, `et_pb_clear_templates_cache` set.
- **Per-request parts:** widget partial markers (`<!--dynamic_sidebar_before/after-->`, `data-customize-partial-*`),
  menus' instance args (`wp_nav_menu_args` / `wp_nav_menu` filters, `args_hmac` = `wp_hash` of the serialized args),
  the registered widgets' numbers (from the site's instances), the widgets' settings, sections and controls last
  (registered at `wp` on the front end). A page with cached builder styles links both et-cache files in the preview
  (Critical CSS is off there); linked files print before inline styles.
- **The pane's first load writes:** a widget type whose option is empty (`a:0:{}`) is converted to
  `{1: [], _multiwidget: 1}` (the preview of `widget_text[1]` makes it old-format; `get_settings` saves it in
  wp-admin), and a missing one is saved as `{_multiwidget: 1}`. The template widgets' numbers are -1 before that, 1
  after. The dump loads the pane once first, so both users see the same state.
- `tests/divi-customizer.spec.ts` (second test): header background and body font size changed, previewed, published,
  the home page and a post: 4 screens at 0.00%, both pages' HTML identical, Divi's Customizer CSS file identical.
  The preview page is HTML-identical on 5 page types; `htmldiff` now normalises the preview nonces, menu arg hashes,
  et-cache `?ver=` and random password-box ids.

## Customizer menus: items to add and search (10e3a)

- `load-available-menu-items-customizer` and `search-available-menu-items-customizer` (`src/wp-includes/class-wp-customize-nav-menus.ts`,
  wired in `admin-ajax.ts`): the Menus panel's lists of pages (the Home link or front/posts/privacy pages first), posts,
  terms by count, a post type's archive link, paged by 10; the search over the types and taxonomies shown in menus (20 a
  page, relevance), the Home link when it matches. They answer only with `wp_customize=on` (WordPress registers them
  when the Customizer is loaded), else `0` with 400.
- Search order ties (same date) come back in ID order, as MySQL's table scan returns them: now in our post searches too.
- `tests/customize-menus.spec.ts`: 20 calls compared whole.

## Customizer menus: menus made, previewed and saved (10e3b)

- **Save** (`src/wp-includes/customize/class-wp-customize-nav-menu-setting.ts`): `nav_menu[<id>]` and `nav_menu_item[<id>]`
  are recognised in `customize_save` (a negative id: made in the panel), sanitized, stored in the changeset with their
  type, and published: the menu first when an item needs it (`wp_update_nav_menu_object`, "Name (2)" on a clash,
  `auto_add`), the item (`wp_update_nav_menu_item`), a location given the placeholder id re-saved with the new one. The
  response carries `nav_menu_updates`, `widget_nav_menu_updates` and `nav_menu_item_updates` (placeholder → real id). A
  key of a theme mod (`nav_menu_locations[primary-menu]`) is saved into its theme mod.
- **Pane** (`customize_register_nav_menus`): each existing menu gets its section (before "New Menu"), its setting, its
  items' settings and controls; the location selects list the menus; the panel's `allMenus` and the Navigation Menu
  widget's form list them; what is registered after is renumbered (`instanceNumber`, the control templates' too).
  Menus and items the request posts are registered first, before the locations (`add_dynamic_settings`).
- **Preview:** `wp_get_nav_menus`, `wp_get_nav_menu_object` and `wp_get_nav_menu_items` are filtered with the posted
  menus and items (a new menu as a term with its placeholder id); theme mods preview (the menu locations among them).
  A posted item prints sanitized, with its type label and original title.
- The Customizer's preview no longer writes Divi's page style files (no dynamic assets there).
- `tests/customize-menus.spec.ts` (second test): "Main" made in the panel, put in Primary, given the Sample Page,
  previewed, published, the pane again with it, Divi's home on desktop and with the phone menu open: 5 screens at
  0.00%; the menus REST routes and the sample page's HTML identical.

## Customizer widgets (10e4)

- **Settings made from the site** (`src/wp-includes/class-wp-customize-widgets.ts`): one per registered widget
  (`widget_<base>[<n>]`, the instance as JS gets it: `encoded_serialized_instance`, `instance_hash_key` = `wp_hash`, so
  per site and normalised in compares, `raw_instance` for REST-shown types) and one per area (`sidebars_widgets[<id>]`),
  in place of the dump's. Posted ones come first (`register_settings`, widgets_init). The pane's
  `_wpCustomizeWidgetsSettings` (registered widgets, each type's next `multi_number`) and its widget templates follow
  the site's widgets.
- **Preview:** posted instances and areas apply before the widgets register (a new widget registers and renders);
  `wp_customize_render_partials` requests answer JSON (`contents` per partial and placement, `setting_validities`): a
  widget partial renders its widget alone in its area, with the placement's instance number and no area comments.
- **Save:** `sanitize_widget_instance` (the raw instance of a REST-shown type, `wp_kses_post` without unfiltered_html;
  else the encoded one checked against its hash), `sanitize_sidebar_widgets`; each written into its option's key.
- `tests/customize-widgets.spec.ts`: the Sidebar's block editor in the panel, a Paragraph added (the preview re-renders
  it), published, the panel again, Divi's post with it: 5 screens 0.00%; `/wp/v2/sidebars`, `/wp/v2/widgets` and the
  post's HTML identical.

## BINA pages: the renderer, sections, rows, columns, Text (10f1)

- `includes/builder/class-et-builder-element.ts` (`_render` for default settings: order classes like `et_pb_text_0`
  per request, the column state, `module_classname`), `main-structure-elements.ts` (section, row, column `render`),
  `module/Text.ts`, `feature/CriticalCSS.ts` (the above-the-fold split). A builder page (`_et_pb_use_builder` on) is
  wrapped in `.et-l.et-l--post > .et_builder_inner_content.et_pb_gutters3`; its module CSS comes from dynamic assets
  and its unified style files are written to et-cache (first view: the Customizer CSS inline; later views:
  `et-critical-inline-css`).
- Any attribute outside the default slice (`_builder_version`, `_module_preset="default"`, `global_colors_info="{}"`,
  `hover_enabled="0"`, `sticky_enabled="0"`, `fb_built`, `column_structure`, `type`) throws "not ported yet", as do
  presets, A/B testing, dynamic content, other modules, inner rows, builder pages without Critical CSS.
- WordPress core: `the_content` runs as real filters at their priorities (a theme's callbacks among them), and
  `wptexturize` leaves registered shortcode tags alone (`_get_wptexturize_split_regex`), as WordPress does.
- `tests/bina-modules.spec.ts`: builder pages made on both sites, viewed logged out and in (second view): screens at
  0.00%, HTML identical but for the page's own id. The porting was drafted by a helper agent in the worktree and checked
  here against the live sites.

## BINA modules, batch 1 (10f2)

- `module/{Image,Button,Blurb,Divider,Code,CTA,Toggle,Accordion,Tabs,TabsItem,Testimonial}.ts`, with their default settings
  and main content attributes; any other attribute throws "not ported yet" (the allowed lists are in each shortcode).
  The Accordion's items render with the Toggle's render (`et_pb_accordion_item`, slug `et_pb_toggle`).
- **Module styles** (`class-et-builder-element.ts`: `set_style`, `get_style`, `generate_styles`): kept per request,
  marked critical while an above-the-fold section renders (`CriticalCSS.ts` on WordPress's new `pre_do_shortcode_tag` /
  `do_shortcode_tag` filters, the sections counted by `extract`). First view: the footer writes both unified files
  (Customizer CSS + critical styles; deferred styles) and prints the builder's parts inline under `…-cached-inline-styles-2`;
  later views: `et-critical-inline-css`, and the deferred file preloaded when it has content.
- Defaults that print: the Button's transition, the Image's alignment, the Blurb icon's color (accent) and font, the
  Divider's color (accent; its style, weight and position are global settings, cleared from the props), the Call To
  Action's and Testimonial's background color (process_advanced_background_options; the Testimonial sets it twice).
- Helpers: `module/helpers/{MultiViewOptions,ResponsiveOptions,BackgroundLayout,Background,StyleProcessor}.ts` (desktop
  values only), `feature/icon-manager/ExtendedFontIcons.ts` (the theme's `full_icons_list.json`), images by URL in
  `core/functions.ts` (a media library image throws). Dynamic assets: the modules' CSS files (the CTA's `buttons.css` is
  read under Divi's key 0, printed after the CSS group); more than one image above the fold throws (loading threshold).
- `tests/bina-modules.spec.ts`: one or two cases per module.

## BINA modules, batch 2 (10f3)

- `module/{SocialMediaFollow,SocialMediaFollowItem,FullwidthHeader,Slider,SliderItem,ContactForm,ContactFormItem,Menu}.ts` with their
  default settings and main content attributes (the allowed lists are in each shortcode); fullwidth sections
  (`fullwidth="on"`: `et_pb_fullwidth_section`).
- Defaults that print: a social network's color (its `background_color`, saved by the Visual Builder, on `a.icon` with
  `!important`), the Fullwidth Header's accent background, the Slider's `overflow-x/-y: hidden` (its overflow default
  differs from the overflow fields' own), a slide's accent background twice (`.et_pb_slider %%order_class%%` from its
  background fields, `%%order_class%%` from its render; a child module keeps it: `default_on_child`), the Menu's white
  background (module, dropdowns, mobile menu), its logo area's sizes (`width: auto; max-width: 100%`, `height: auto;
  max-height: none`) and the three icons' accent color. Range values now go through `et_builder_process_range_value`.
- A child module's advanced-field defaults are cleared (`default_on_child` keeps one): a contact field has no background
  toggle on, so no `has-background`.
- Slides inherit the Slider's settings (`maybe_inherit_values`: with default settings, the background color toggle).
- Contact Form: the page viewed (a submitted form throws); the nonce field (`wp_nonce_field`, now in
  `wp-includes/functions.ts`) and the captcha's numbers are made per request (`tools/htmldiff.ts` normalises the nonce;
  the spec's cases turn the captcha off); the spam-protection base render writes its `et_pb_contact_form_<md5>` option
  as Divi does; a form without fields gets Divi's default ones, which carry no builder version (settings migrations:
  throws).
- Menu: a menu that is not found (the site has none) prints Divi's fallback (`show_page_menu`, `show_categories_menu`);
  a real menu throws (the module's `wp_setup_nav_menu_item` filter is not ported yet).
- Not ported (each throws with what it needs): Blog (its post loop, thumbnails, meta, excerpts, pagination and the
  wp-mediaelement assets), Gallery (Divi's gallery image sizes for media library attachments), Video (oEmbed).
- Dynamic assets: the modules' CSS files, the social icons (`icons_base_social`) and Font Awesome (`icons_fa_all`, a
  network with an FA icon); the Slider's scripts (jquery-mobile, fitvids) were already listed.
- `tests/bina-modules.spec.ts`: two cases each for Social Media Follow, Fullwidth Header, Slider, Contact Form and Menu.

## BINA modules, batch 3a (10f4a)

- `module/{NumberCounter,CircleCounter,BarCounters,BarCountersItem,CountdownTimer,Heading,Icon,Search,Sidebar,TeamMember,PricingTables,PricingTablesItem}.ts`
  with their default settings and main content attributes (the allowed lists are in each shortcode); the Pricing Tables'
  additional shortcode `et_pb_pricing_item` (a table's `+` / `-` lines, `et_pb_extract_items` in `functions.ts`).
- New shared parts in `class-et-builder-element.ts`, for advanced fields whose defaults print: `process_advanced_fonts_options`
  (a font group's default text color: the Number Counter's number, accent, `!important`), `process_advanced_custom_margin_options`
  (the Circle Counter's `0px|auto|30px|auto` margin, the Search field's `0.715em` padding), `process_overflow_options` (the
  Search's hidden overflow); `et_builder_get_element_style_css` in `functions.ts`.
- Defaults that print: the Icon's alignment on every device (desktop `text-align`; tablet and phone have no alignment of
  their own, so `margin-left: auto; margin-right: auto` in both media queries), its font, accent color and 96px size; the
  bars' accent color (each bar's amount and overlay); the Countdown Timer's accent background; the Search field's
  `height: auto; min-height: 0` (its 1em line height). The Heading has no background layout setting: `et_pb_bg_layout_`.
- Countdown Timer: `data-end-timestamp` is the date (as the date picker saves it, `YYYY-MM-DD HH:MM`) in the site's
  `gmt_offset`, not the time of the run; other date formats throw. Icon: Font Awesome icons and a title taken from the
  page's featured image throw. Sidebar: the widget area's widgets (`dynamic_sidebar`), the first registered area by default.
- Dynamic assets: the modules' CSS files, the gutters' grid items files with a Sidebar (`get_gutters_asset_list`), the
  animations file with a Circle Counter. Critical CSS: a pricing table's lines count as its items (`extract`).
- `tests/bina-modules.spec.ts`: two cases each (the Countdown Timers end in the past, so the screens do not tick).

## BINA modules, batch 3b (10f4b)

- `module/{Blog,PostTitle,PostsNavigation,Comments,Login,FullwidthCode,FullwidthImage,PostContent,Map,Portfolio}.ts`, and the
  Fullwidth Menu in `Menu.ts` (its `fullwidth-menu-nav` / `fullwidth-menu` classes: each class's own `$menu_slug`).
  `comments_template.ts` (the builder's comments template), `src/wp-includes/author-template.ts`.
- Blog: list and grid, post count, categories, offset, meta, excerpts, read more and the pagination links (`?et_blog`); the
  main query's page. Throws: full post content, manual excerpts, video and gallery posts, the overlay, the current category,
  pages after the first. Post Title (both): the title is `et_builder_get_current_title()`, i.e. the global post's title on
  any page (singular or not) outside a Theme Builder layout; a featured image throws. Post Navigation: `in_same_term`
  throws. Comments: closed comments only (Divi's comment form throws). Login: logged out and in (the cases set `module_id`,
  else the field ids are random). Portfolio (both): the no-projects output only.
- Still throwing: Audio (`[audio]`), Gallery (library images), Video and Video Slider (oEmbed), Signup (email providers),
  Post Slider (both), Fullwidth Portfolio.
- A REST save renders the content with no main query: `empty_wp_query()` (`class-wp-query.ts`) is the `$wp_query` PHP has
  then (`new WP_Query()`: every flag false), used by Blog, Portfolio and `comments_template`.
- `et_get_safe_localization` (wp_kses): 7.2 runs the HTML API sanitizer by default (`wp_kses_force_legacy_parser` is
  `__return_false` in default-filters.php), which rebuilds each tag with its attributes sorted (the tag processor orders
  updates at one place by their text): `<a href rel title>`, as `wp_kses_post` already did.
- Scripts: a src is `esc_url()`'d, then each attribute `esc_attr()`'d (`do_item`, `wp_sanitize_script_attributes`): the
  Google Maps src's `&` prints as `&#038;`.
- `tests/bina-modules.spec.ts`: the screenshots mask `.et_pb_map` (Google's live tiles load at their own pace; the markup
  is in the HTML check).

## BINA modules, batch 4

- `module/{Audio,Video,VideoSlider,Gallery,PostSlider,FullwidthPortfolio}.ts` (VideoSlider.ts has its items, PostSlider.ts both Post
  Sliders), `module/helpers/Overlay.ts`; the oEmbed checks in `functions.ts` (`et_pb_check_oembed_provider` on WordPress's
  provider list, `src/wp-includes/class-wp-oembed.ts`, no discovery). WordPress: the `[audio]` shortcode (`wp_audio_shortcode`
  in `media.ts`, now registered) and `get_the_category_list` (`category-template.ts`).
- Audio: a file URL (WordPress's player) or none (the post's attached audio); the accent background with `!important`.
  Video and Video Slider: Divi's own `<video controls>` for a file; any oEmbed provider's or YouTube URL throws (fetching the
  embed). Gallery: the grid of library images given (`gallery_ids`, thumbnails by `wp_get_attachment_image_src` at 400x284 or
  400x516, the full image as the phone srcset); the slider layout throws (et_image_add_srcset_and_sizes). Post Sliders:
  excerpts; a post with a featured image while images are shown throws (the slide background is
  `reapply_module_background_on_slide`, Background.php's image styles). Fullwidth Portfolio: no projects only.
- `tests/bina-modules.spec.ts`: two cases each; the audio and video files are local URLs that are not there. A module with two
  images or videos above the fold (the lazy loading threshold) sits after a ten-module filler section.

## BINA featured and library images

- `core/functions.ts`: images in the media library by URL (`et_get_attachment_id_by_url` with its `-scaled.` and
  `_wp_attached_file` fallbacks, `et_get_attachment_size_by_url`, `et_get_image_srcset_sizes`, `et_image_add_srcset_and_sizes`; the
  et-cache file of found IDs is not kept). So an Image, Fullwidth Image or any module's library image gets its `wp-image-<id>`
  class and srcset. WordPress (`media.ts`): `wp_get_attachment_image_srcset`, `wp_get_attachment_image_sizes`,
  `wp_image_add_srcset_and_sizes`.
- `module/helpers/Background.ts`: `get_background_style` with a background image (desktop; size, position, repeat and blend at
  their defaults print nothing, other values throw) and `reapply_module_background_on_slide`. Fullwidth Header and slides take
  `background_image`; Post Title's featured image as the background (`featured_image_background`).
- Post Sliders: featured images as the slide background (the inline style and the reapplied module background) or
  `the_post_thumbnail()` left, right, top or bottom. Post Title (both): the featured image above or below (`full`, the fullwidth
  module `large`). Gallery: the slider layout.
- Divi's `wp_calculate_image_srcset` / `_sizes` filters add its responsive sizes (`et-pb-image--responsive--*`), which images
  uploaded before Divi was active do not have: not ported (the fixture's give WordPress's srcset).

## Theme Options, the page (10g1)

- `epanel/core_functions.ts` (ePanel: `et_build_epanel`, its scripts and styles, the page callback on Divi's top-level menu)
  and `options_divi.ts` (`et_load_core_options`). The options list, the tab names and what Divi's prebuilt bundles on the
  page register come from a reference dump: `npm run upstream epanel` → `epanel/epanel.json`.
- The dump runs `admin.php` under wp-cli: wp-cli's admin context loads `wp-admin/admin.php`, which renders a plugin page and
  exits if `$_GET['page']` is set before it reads it, so `page` is set in the first `admin_init` callback. It records each
  bundle step's new handles, the handles it registers again with another file (`et_fb_enqueue_react` swaps WordPress's
  React 18 for Divi's React 16 on this page), and its changes to extra fields. `core/dumped-assets.ts` applies a step.
- On the page, as the reference prints it: the Code Snippets app (`et_code_snippets_admin_enqueue_scripts`, in
  `core/functions.ts` right after `et_core_register_admin_assets`), `et_common_data` in the admin head (`common/admin.ts`;
  its languages are the install's cached wordpress.org translations list, dumped), and the color picker's
  `wpColorPickerL10n` (`et_builder_register_assets`: on init outside wp-admin, as the first `admin_enqueue_scripts`
  callback in wp-admin, which has no init action yet).
- WordPress: `admin-header.ts` fires `admin_head` (after the render-blocking link, before `_wpColorScheme`: the theme's
  callbacks come after default-filters.php's and before admin-filters.php's), and `wp_enqueue_emoji_styles` is a late
  `admin_enqueue_scripts` action (admin-filters.php adds it after the theme), so ePanel's `et_epanel_admin_scripts`,
  added on the page's `load-` hook, runs after it.
- The builder's shortcodes (its modules, `[et_pb_split_track]`) exist only when Divi loads its framework
  (`et_builder_load_framework`): `add_shortcode_condition` in `shortcodes.ts`; in wp-admin decided by
  `et_builder_should_load_framework` as the first `admin_enqueue_scripts` callback. Theme Options does not load it, so its
  `mceViewL10n` lists ePanel's shortcodes only.
- `after_switch_theme`: `check_theme_switched` now runs the theme's callbacks after WordPress's two. Divi's:
  `store_previous_version_number` (VersionRollback), `et_font_subset_force_check`, `et_builder_theme_or_plugin_updated_cb`
  (its cached definitions are not made here yet) and `et_builder_prepare_bfb` (`et_bfb_settings` on, the welcome-modal
  transient), which is why the page's "Enable The Latest Divi Builder Experience" switch is on.
- The page's own scripts stop on both sites: WordPress's command palette needs `createRoot`, which Divi's React 16 lacks
  (`#epanel` keeps its `et-onload` class); the yes/no switches and tabs are built before that.
- `tools/htmldiff.ts --brand`: where WordPress names itself logged in (the toolbar's logo and About items, the title, the
  footer's thanks), both sides read as WordPress's. Divi's nonces under `et_*` keys are normalised.
- Viewing the page makes the reference cache wordpress.org's translations list (`_site_transient_available_translations`),
  which General Settings' language list then shows: the dump and `tests/divi-epanel.spec.ts` remove it again.
- Still throwing: version rollback with a previous version, the "support" box and taxonomy-term checkboxes, the memory-limit callback; the Code Snippets app and
  `et_common_data` on the Divi Library (its step; the Theme Builder's: 10h6).
- `tests/divi-epanel.spec.ts`: the page, every main tab and sub tab, the reset and import/export dialogs (19 screens
  ≤0.01%), and its HTML identical (`--login --brand`).

## Theme Options, save and reset (10g2)

- `epanel/core_functions.ts` `epanel_save_data`: the ajax save (`save_epanel`, `epanel_nonce`; `save_epanel_temp`,
  `et_core_save_theme_options`, which writes `et_divi_<user id>`: PHP appends the user id to `$shortname` while
  `$et_theme_options` stays the et_divi array it loaded), the no-JavaScript save and the reset (et_add_divi_menu's, on
  admin_menu: here first thing on the page, which now gets the posted form, `PageCallback(wp, post)`). Answers as PHP dies:
  `1` (ajax), a 302 to `?page=et_divi_options&saved=true` / `&reset=true` with body `1`, `-1` 403 for a bad ajax nonce.
- Each box type sanitised as there; posted values are unslashed here, so where PHP uses `$_POST` still slashed
  (`sanitize_option( 'date_format' )`, the apikey's `sanitize_text_field`, the custom CSS's `wp_strip_all_tags`) the value
  is slashed again first. `wp_filter_nohtml_kses` = `wp_kses( …, 'strip' )` (kses.ts; named entities are all kept).
- `et_update_option` / `et_delete_option` (custom_functions.ts) keep PHP's key order: an existing key stays where it is, a
  new one goes last, a deleted-then-added one (the reset) moves last. An et_divi with integer-like keys throws (a JavaScript
  object would reorder them). Writes are skipped when the value is the same (update_option's check), which also tells
  whether `update_option_<name>` would fire: `et_automatic_updates_options` changed in an ajax request runs
  `ET_Core_Updates::force_update_requests` (the update site transients go); `et_google_api_settings`'s
  `et_fb_delete_builder_assets` has nothing to delete yet. update_site_option sets autoload `off`.
- `et_epanel_update_option`: `ET_Builder_Settings::update_option_cb` (includes/builder/class-et-builder-settings.ts) clears
  all of et-cache on every save (the two static-CSS switches always have a value); the rewrite flush on the post type
  integration has nothing to flush here.
- Every save sends the Custom CSS box through `wp_update_custom_css_post` (the theme's custom_css post is made on the first
  one). The reset sets `et_pb_css_synced` to `no`; `et_sync_custom_css_options` (init) sets it back, here only on the
  public site's requests (wp-admin has no init action yet), so after a reset theme_mods_Divi differs until a public page.
- `tests/divi-epanel.spec.ts`, second test: switches (one a global setting), a select, a number, the color palette, a
  no-HTML text, a code box, saved; the reloaded General / SEO / Integration screens; `et_divi`, `et_google_api_settings`,
  `et_bfb_settings`, `et_automatic_updates_options` byte-identical and the posts it made the same; then the reset dialog,
  the same checks. Options, transients, theme mods and posts are put back.
- Checked here on both sites; on top of the draft:
  - The no-JavaScript save and reset run in `admin_menu`, before `current_screen`, so `et_builder_settings_init` has not added
    the Builder tab to their list (`without_builder_tab`); the ajax save has it (`wp_doing_ajax`).
  - WordPress's `wp_update_custom_css_post` applies `update_custom_css_data`; Divi's `et_back_sync_custom_css_options` copies the
    CSS into `divi_custom_css` there (so a save or reset writes it, as on the reference).
  - `src/php.ts` reads and writes PHP objects (`O:…`, e.g. the `stdClass` Divi's migrations keep in `et_divi`): a plain object
    with its class under a hidden key (`PHP_CLASS`), so `et_divi` round-trips byte for byte.
  - The spec loads the reference's `themes.php?activated=true` first (Divi's one-time migrations, which write `et_divi`, run
    there and are not ported yet), then copies its rows onto ours; on failure it names the keys that differ.

## Role Editor, the page and its save (10g3)

*Verified on a test lane (screens, HTML, the saved rows identical). The page throws "not dumped yet" until `npm run upstream
theme-builder` has written `includes/builder/frontend-builder/theme-builder/theme-builder.json`. `et_theme_builder_enqueue_scripts`
serves both this page and Divi's Dashboard (10g6). The spec copies the reference's `et_account_status` into ours: the reference's
Divi sets it from Elegant Themes' answer to its update check where that call is not blocked.*

- The page (`admin.php?page=et_divi_role_editor`, hook `divi_page_et_divi_role_editor`): Divi's menu adds it with
  `et_divi_role_editor_page` (includes/builder/functions.ts): `et_pb_display_role_editor`, `et_pb_generate_roles_tab`,
  `et_pb_generate_capabilities_output` ported; the list they walk, `et_pb_all_role_options()`, is dumped as the page makes it
  (every builder module by name, the settings tabs and types, the Support Center's and Dashboard's
  `add_et_builder_role_options`, the theme-only options, one option per registered portability). The role lists
  `et_core_get_roles_by_capabilities` makes are markers in the dump (`%roles:edit_theme_options%`, put in by a filter on that
  function's hook), worked out from the site's roles (core/functions.ts). The dump is made with no saved role settings; the
  Code Snippets' and Theme Builder's portabilities are left out for a user not allowed the Divi Library / the Theme Builder
  (they are registered only then). A user without edit_theme_options or edit_posts throws (fewer portabilities).
- The roles: `et_pb_get_all_roles_list` (editable roles with edit_posts, not ET Support); each switch's value is
  `et_pb_is_allowed( $cap, $role )` (core.ts: now takes a role; `! empty()` as PHP's).
- Assets: `et_pb_load_roles_admin` (after `et_pb_admin_scripts_styles`, as in builder/functions.php): roles_style.css,
  roles_admin.js, `et_pb_roles_options`. The page loads the builder framework, so `et_builder`'s import/export assets and
  dialog are there too; the Role Editor's own portability (`et_pb_roles`, Portability.ts) comes first (registered first in
  `et_pb_register_builder_portabilities`), so etCorePortability is localized twice, as on the reference.
- The save: ajax `et_pb_save_role_settings` (core.ts): `et_roles_nonce`, `manage_options` (each failing answers `die( -1 )`:
  an empty 200); `et_pb_options_all` sanitised slashed (`sanitize_text_field`, then every backslash out), `json_decode`, each
  role's string through `parse_str` (a role with no pairs gets no key); `et_pb_role_settings` added with autoload `auto` or
  updated when it changed; `et_pb_clear_templates_cache` in et_divi; `et_fb_delete_builder_assets` (the ajax cache transient:
  nothing in et-cache to unlink yet); `{"success":true}` as JSON (ThemeAjaxRequest's `died.json`).
- Import and export: see "Import and export (13f)" below (the Role Editor's `et_pb_roles` context is one of the options ones).
- `tests/divi-role-editor.spec.ts`: the page, each role tab, the reset and import/export dialogs, the HTML identical; then
  switches of Editor and Author flipped (one by a section's toggle-all), saved, reloaded: screens, `et_pb_role_settings` and
  `et_divi` byte-identical, the HTML identical. Rows put back.
## BINA branding (10i, drafted, off by default)

Divi's own names (Divi, Elegant Themes, its logo and glyphs) become ours (BINA, WauPress, BINA's marks) behind one switch,
so the side-by-side proofs keep comparing against the reference's "Divi" until it is turned on.

- **The switch:** `BRAND_THEME=1`. The Worker reads it from its env (`.dev.vars` locally; a var or secret when deployed);
  `npm run upstream theme|assets`, `tools/htmldiff.ts` and `tests/compare.ts` read their own environment, else `.dev.vars`,
  so one line in `.dev.vars` switches all four. After switching, re-run `npm run upstream theme vendor/Divi.zip` (the
  branded JS/CSS is written then) and restart `npm run dev`.
- **The table** is `brand.theme` in `src/brand.ts`: `name` (for Divi), `author` (for Elegant Themes as the maker's credit),
  `logo` / `mark` / `mark_white` (v1's `bina-*.svg`, our own drawings, inlined as data URIs: nothing of the vendor's in the repo).
- **One function:** `brand_theme_text()` renames "Divi" as a whole word (not Divider, DiviCloud, et_divi, x.Divi, nor a
  path segment such as `themes/Divi/` or `themes\/Divi\/`), the footer credits' link, and "Elegant Themes". **KEEP**
  (`THEME_KEEP`): the theme's slug as data (`"stylesheet":"Divi"`, `theme=Divi`, `custom_css[Divi]`, a `"Divi":` key),
  the vendor's `utm_*` tags, and the account the user holds with the vendor ("Elegant Themes account / subscription /
  Username / API Key"). `brand_theme(wp, s)` is that function when the switch is on, else `s`; `brand_theme_value()`
  does it over a JSON dump (cached).
- **Where our server prints it:** the admin menu ("Divi", "Divi Library"), the Theme Options title and its saved/reset
  notices, `ePanelSettings.currentTheme`, the ePanel options' labels and descriptions (`et_load_core_options`), the
  dumped bundles' localized data (`fill_dumped`: the Library/Cloud apps' i18n, `et_common_data`), the Customizer dump
  (`customize_dump`: its portability dialog, the Themes section title), the portability dialogs (`modal`), the rollback
  modal, the posts lists' "Divi" post state, "Edit With Divi" and the Add New entry, the welcome notice, the generator meta,
  the footer credits (and the Customizer's copy of them), the public site's default logo (`header.ts`), and BINA's marks
  over Divi's glyphs (admin menu icon, Theme Options and Theme Builder headers: `brand_theme_admin_css` on admin_head).
- **What it hides:** the Divi Dashboard (onboarding) and Support Center menus, and the Theme Options' "Updates" tab (the vendor
  account's username and API key, Divi 5 updates, version rollback: `et_load_core_options` leaves the tab out, so those options
  are neither shown nor saved; checked by `tests/divi-epanel.spec.ts`, which lists the tabs both ways through `tests/epanel-tabs.ts`).
- **Divi's own JS/CSS/JSON:** `theme_assets` writes them through the same function into `public/` (the zip and
  `vendor/themes/` stay original). Same function on both sides matters: the apps look phrases up in the localized data
  (`i18n["Log In To Divi Cloud"]`) and compare labels (`menu_fix.js`: `"Divi" === first submenu item`), so both get
  renamed alike. About 69 files change (26 JS, all still parse; the translations JSON).
- **Proofs with it on:** `tests/compare.ts` adds `BRAND_THEME_MASK` (menu label and icon, Divi Library, `#epanel-title`,
  saved notice, `#logo`, `#footer-info`, post states, the row action, the Customizer's Themes section) to every
  comparison; `tools/htmldiff.ts` puts both pages through `brand_theme_text()` (post content naming Divi stays alike), drops
  `#bina-brand-css`, normalises the logo's `src`, and lists where ours still names the theme.
- **Not yet:** theme headers on themes.php / the themes REST / the Customizer's "Active theme" (core code reading
  `themes.json`; the Name is also data: `current_theme`, `mods_Divi`), Divi's PHP-side strings in modules and the builder
  (Feature 10h's screens), the meta boxes and Role Editor / Library screens when ported, the Theme Builder header CSS
  (drafted), images (`images/logo.png` is still served; only our default-logo `src` changes), and "Powered by WordPress"
  in the footer credits (the CMS brand, not the theme's).
  - The spec loads `themes.php?activated=true` on both sites first (Divi's one-time migrations, which write `et_divi`, run
    there), checks `et_divi` softly, then copies the reference's rows onto ours; on failure it names the keys that differ.

## Theme Options on the public site, the Updates tab with branding (13h)

What the ePanel's settings change on the public site, and the templates that read them (single.php, index.php, page.php):

- **Post formats** (`includes/builder/functions.ts`, as builder/functions.php has them): `et_pb_post_format` (now WordPress's
  `get_post_format`, `wp-includes/post-formats.ts`, through the `et_pb_post_format` filter: a builder post has none),
  `et_divi_post_format_content`, `et_pb_get_audio_player` (the first `[audio]` or audio block; `et_delete_post_audio` then takes it
  out of the content), `et_get_blockquote_in_content` / `et_remove_blockquote_from_content`, `et_get_link_url` (`_format_link_url`,
  else the content's first link: `get_url_in_content`), `et_divi_get_post_text_color`, `et_divi_get_post_bg_inline_style`,
  `et_get_first_video`, `et_delete_post_video`, `et_delete_post_first_video`, `et_pb_gallery_images`. Filters Divi adds while a page
  is made (`et_delete_post_audio`, `et_delete_post_video`) are added once at the end of the_content's priority 10 and switched on
  for the request. `format-<x>` / `single-format-<x>` classes and the `post_format-post-format-<x>` term class.
  Video and gallery posts with a video or a gallery: see 13i.
- **`<!--nextpage-->`:** `wp_link_pages` / `_wp_link_page` (post-template.ts) with Divi's `page-links` arguments; Divi's templates
  pass `generate_postdata()`'s pages to `the_content` (so a single post's `<!--more-->` gives its `more-<id>` span, as WordPress);
  the canonical link of page 2+ (`wp_get_canonical_url`). A preview of a post in pages throws.
- **Post info line** (`divi_postinfo1` / `divi_postinfo2`, on once Theme Options is saved): `et_divi_post_meta`, with the categories
  (`get_the_category_list`, empty for a page).
- **Full-content blog style** (`divi_blog_style`): `the_content` in the loop, with the more link.
- **Grab the first post image** (`divi_grab_image`): `et_first_image`.
- **Ads** (`divi_468_*`): the banner, or the AdSense code through `et_core_fix_unclosed_html_tags` (core/components/data/init.ts:
  its scripts swapped out and back; what is left must be plain text, else it throws: DOMDocument is not ported).
- **Integration** (`divi_integration_*` with their switches, not in Safe Mode): `integration_head` (wp_head 12), `integration_body`
  (wp_footer 12), `integration_single_top` / `_bottom` (et_before_post / et_after_post 12), the same function.
- **SEO tab:** `elegant_titles_filter` on `pre_get_document_title` (now applied by `wp_get_document_title`; on a fresh install the
  options are not stored and the title is WordPress's), `elegant_description`, `elegant_keywords`, `elegant_canonical`. A post type
  archive's title and a category description with markup throw.
- **Colour scheme and child stylesheet** (`head_addons`): Divi's own `et_remove_additional_stylesheet` always answers "Default",
  so `divi_color_scheme` adds nothing; the child stylesheet's link. The colour schemes are the Customizer's `color_schemes`
  (body class, its CSS: 10e).
- **The Updates tab with branding on:** `brand_theme_epanel_layout` (src/brand.ts), applied by `et_load_core_options`: the tab
  (the vendor account's Username, API Key, the Divi 5 switch, the rollback) goes from the page and from what a save or a reset
  walks, so `et_automatic_updates_options` is left as it is. As the Dashboard and Support Center (10i).
- `tests/divi.spec.ts`, second test: posts of each format, a post and a page in pages (made on the reference, copied with their
  ids), viewed with the options as they are, then with the settings above, then with the full-content style and the AdSense code:
  screens and HTML identical; et_divi, posts and terms put back. Each state empties et-cache first (Divi keeps a page's CSS until
  something clears it, and a row written behind its back clears nothing). `tests/divi-epanel.spec.ts`, third test: the branded list
  (and, in a run with `BRAND_THEME=1`, the page on both sites).

## Divi's one-time migrations

What Divi writes on its first requests after an activation (or a new core version), in PHP's order, and where the port runs it.
Our bootstrap now fires `after_setup_theme` (after the user is known), then finishes a theme switch, then fires `wp_loaded`;
the admin pages fire `admin_init` after `wp_user_settings` (admin-ajax.php before its action), the public site fires `wp` after
`WP::main`. Divi's init callbacks that run before `check_theme_switched` (init 99) run at the end of `after_setup_theme`, at
`ET_INIT(<init priority>)` (`core/functions.ts`), since our init comes later or not at all.

1. **after_setup_theme:** on `themes.php?activated`, `et_pb_cache_notice` = `{4.27.6: ignore}`; `et_core_version` (4.27.6, which
   makes the request "core updated"); `et_core_init`: `et_core_page_resource_remove_all` = 1, and for a user who can edit posts
   all of et-cache is removed and the flag deleted (a visitor leaves it for the next editor's request).
2. **init PHP_INT_MIN (framework.php loading):** core updated: `static_css_custom_css_safety_check_done` (and `et_pb_css_in_footer`
   = on if the theme has custom CSS); Settings.php: `presets_storage_migrated_flag`; History.php: `builder_global_presets_history_migrated`,
   then `et_divi_builder_presets_history_meta` = `{index: -1, size: 0}` (autoload off).
3. **init 1** (on `themes.php?activated`): `shop_catalog_image_size`, `shop_single_image_size`, `shop_thumbnail_image_size`.
4. **init 9:** `2_5_flush_rewrite_rules` = done, `et_flush_rewrite_rules_library` = 4.27.6 (the flush itself has nothing to do here).
5. **init 99:** `check_theme_switched` (after_switch_theme: the version numbers, `divi_skip_font_subset_force`,
   `et_pb_clear_templates_cache`, `et_bfb_settings`).
6. **wp_loaded (wp-admin) / wp (public), where the framework loads:** at 9, the Module Customizer's migration: `builder_custom_defaults`
   = an empty stdClass, `customizer_settings_migrated_flag`, `builder_custom_defaults_unmigrated` = false; at 10, the modules load with
   all their data, so the Email Optin module migrates email accounts: `et_pb_clear_templates_cache`, `et_pb_builder_options` =
   `{0: false, email_provider_credentials_migrated: true}` (PHP's `(array) false`), `divi_email_provider_credentials_migrated`; then
   et_builder_ready 100: `et_divi_builder_global_presets_ng` = an empty stdClass (autoload off), `custom_defaults_migrated_flag`.
7. **admin_init:** `divi_1_3_images` = checked (with the three WooCommerce sizes again); where the framework loads, the Library's
   `update_old_layouts`: theme mod `et_updated_layouts_built_for_post_types` = yes, `et_pb_layouts_updated`, `library_removed_legacy_layouts`.
8. **admin_notices:** `divi_2_4_documentation_message` (10d4).

Two things decide which request writes what (checked against the reference's key order in lane 2):

- **The onboarding redirect.** Divi's first after_switch_theme callback (`et_onboarding_trigger_redirect`, added as functions.php
  loads) sends the request that finishes the activation to `admin.php?page=et_onboarding&content=disabled` and exits, whatever the
  request (themes.php?activated, a login, a public page): steps 1-4 have run, the rest of after_switch_theme and of
  `check_theme_switched` has not, so `theme_switched` stays and the next request finishes the switch. It sets the transient
  `et_onboarding_redirect_done`, which reads back as '1' and so is deleted by that next request (switch_theme deletes it too).
  Ported (`onboarding/onboarding.ts`; `WP_Exit` in wp-includes/functions.ts, answered by Hono's error handler); the Dashboard
  it lands on is below (10g6).
- **Ajax requests.** framework.php returns early on an admin-ajax.php request outside the Customizer that is none of the
  builder's actions (a heartbeat without `data[et]`): et_builder_load_framework() never runs, so neither do step 4 nor step 6,
  while the Library (loaded by core.php before) still runs at admin_init. So the Dashboard's widget ajax writes the Library's
  flags before the first page that loads the builder writes step 6 (`et_builder_framework_returns_early`, includes/builder/core.ts).

A Customizer request (customize.php, `wp_customize=on` as in the ajax save, a changeset uuid) re-reads `et_divi` on each
`et_get_option` / `et_update_option`, as `is_customize_preview()` is true there: the save's `customize_save_after` write
(`et_pb_clear_templates_cache`) keeps what was just published.

Not ported (each throws): legacy presets or presets history to move, a Module Customizer setting saved in `et_divi` (a key with
`-`), Custom Defaults with settings, saved MailChimp/AWeber credentials, any Divi Library layout to update or delete. Not written:
`rewrite_rules` (made per request), the `et_core_path` / `et_core_version` transients (a server path), et-cache's DONOTCACHEPAGE
file, the onboarding.

**When customize.php is the first builder page.** WordPress makes the Customizer's manager on customize.php too, and at
`wp_loaded` 10 (before Divi's callbacks there) previews every `et_divi[…]` setting with no saved value: from then on
`get_option( 'et_divi' )` answers the option as it was when the settings registered, with each missing setting's default added
in registration order, whatever is written meanwhile (`_multidimensional_preview_filter` returns its root value), and
`is_customize_preview()` is true, so `et_get_option` / `et_update_option` re-read it each time. Each later migration then writes
that root plus its own key: the email accounts', `custom_defaults_migrated_flag`, `divi_1_3_images` (if missing),
`et_pb_layouts_updated` and `library_removed_legacy_layouts` each replace the one before, and `et_divi` ends as the root, every
default (147 keys) and `library_removed_legacy_layouts`; the lost flags are written again by the next request, their
migrations running again. Ported: `WP_Customize_Manager::wp_loaded` (class-wp-customize-manager.ts) and the preview frame
(customize-preview.ts) put the previewed root in `WP.previewed_options`, which `get_option()` answers first; Divi's
`et_get_option` re-reads there and its unchanged-value check compares with it.

## Divi Dashboard and Support Center, reduced (10g6)

- `onboarding/onboarding.ts`: the Dashboard (`admin.php?page=et_onboarding`, the Divi menu's first item): `<div id="et-onboarding">`
  and the onboarding app, `ET_Onboarding::load_js` run as the page's load- hook (`admin_page`'s new `load`, after common and
  admin-bar are queued, as wp-admin/admin.php runs it), `et_onboarding_data` made here; the app's strings and Divi's React swap
  come from a reference dump (`npm run upstream divi-dashboard` -> `onboarding/dashboard.json`; the page throws until it runs).
- On the Dashboard the Theme Builder's `et_theme_builder_enqueue_scripts` (theme-builder/admin.ts) adds the Theme Builder,
  Library, Cloud and AI apps' data: one dumped step, with the site's name, tagline, host and Elegant Themes account filled in,
  and (13h) the Theme Builder's templates, their conditions' children and the library's categories and tags in place of the
  dump's none; a Divi Cloud token, Role Editor settings or the AI app's defaults set throw.
  `et_common_data` prints there too (the same as on Theme Options).
- Its load-time ajax: `et_onboarding_get_overview_status` (published counts), `et_onboarding_get_result_list` (the pages the
  onboarding made), `et_onboarding_get_account_status` (the cached account data, else `wp_send_json_error()`: the reference's
  answer when Elegant Themes cannot be reached; never asked here). Theme ajax can now end as `wp_send_json` does.
- The landing after an activation: see "The onboarding redirect" above.
- `core/components/SupportCenter.ts`: the Support Center page (System Status, the hosting card, Remote Access, documentation,
  Safe Mode, logs) and its assets. Server values (`SERVER`) are this environment's as PHP would report them (no PHP: memory
  128M, 30 s, upload 2M / post 8M as WauPress takes them, no must-use plugins, so Safe Mode shows its permissions error);
  with an Elegant Themes account the cards that would ask them show what the reference shows when it cannot. Ajax: Remote
  Access's on-load `deactivate` check, the hosting card's dismissal.
- `tests/divi-dashboard.spec.ts`: the landing, the two pages' screens (the Support Center's server values and YouTube player
  masked), their load-time ajax answers, and their HTML (`htmldiff --login --brand`, `--server` on the Support Center).

## The post editor with Divi (10h4)

- Found in the source: with WordPress 7.2 a builder page still opens in the block editor (Divi's "Edit With The Divi Builder"
  placeholder); the backend builder's classic screen and its `?et_bfb=1` frame only come with Divi's "Enable Classic Editor"
  switch (`ET_Builder_Classic_Editor`: `use_block_editor_for_post_type` false). `et_bfb_settings` on still matters on post.php:
  `et_builder_bfb_enabled()` brings the Code Snippets and AI apps and `et_common_data`, and keeps the builder framework from
  loading for a builder page.
- WordPress: `edit-form-blocks.ts` fires `enqueue_block_editor_assets` (a theme's styles placed after wp-edit-post) and the meta
  box actions, renders the boxes (`add_meta_box` / `remove_meta_box` / `do_block_editor_meta_boxes` in includes/template.ts),
  and reads the editor's data per theme and post type (`npm run upstream editor-theme <slug>` -> `block-editor-themes.json`).
  post.php / post-new.php ask `use_block_editor_for_post`; the classic screen and the meta box loader (saving boxes) throw.
- Divi: the Page Settings box (functions.ts, swapped for `et_settings_meta_box_gutenberg` by BlockEditorIntegration.ts), the
  integration's bundle, Cloud app, AI app and init-time library from `npm run upstream divi-editor` (feature/block-editor-integration.json,
  the post's values filled in), page-settings-metabox.js, admin_post_settings.js, `et_core_load_main_styles`.
- The backend builder's frame (`/<page>/?et_fb=1&et_bfb=1&PageSpeed=off`, the iframe in the classic screen's Divi Builder box):
  `bfb-template.php` (frontend-builder/bfb-template.ts, on `template_include` 99: no header, footer or toolbar; `show_admin_bar(
  false)` after wp_head, so the toolbar's style and header styles stay) around the Visual Builder of 10h1 with its BFB branches:
  `is_BFB` in the preboot, body class `et-bfb`, builder type `bfb` (all scroll locations "top"), no Maps callback, no
  fb-top-window.css, `bundle.js` loaded in the frame itself (no boot.js split, no `et_fb_app_src`, no `boot` key), no autosave,
  limited mode (`et_builder_is_limited_mode`: `conditionalTags`, the `limited_` app preferences; the view mode's default is the
  wireframe). ETBuilderBackendDynamic now computes `et_fb_app_preferences` from the theme options, `show_page_creation` from the
  post's meta, and the permalink / logout redirect / Customizer URL from the request.
- Saving from the frame: WordPress's Update button is taken over by the app (`et_fb_ajax_save` with the builder data, the page
  settings and preferences; `return_to_default_editor` when the page was left as the page creation flow made it), then clicked
  again for post.php's `editpost` (the editor's textarea moved out of the form). Ported for it: `et_builder_update_settings`'s
  A/B testing fields (off), textareas (`sanitize_textarea_field`) and terms of other post types; `edit_post`'s visibility, the
  Publish box's date fields (a changed date throws), the "Save Draft"/"Update" buttons (named `save`: the status field decides),
  `_thumbnail_id` -1; `wp_insert_post`'s `page_template` ('default' written); Divi's `et_pb_metabox_settings_save_details` (BFB:
  the builder switch, the page creation flow, `et_save_post`, the old content) and `et_pb_set_et_saved_cookie`.
- Saving (10h4, draft): post.php's `editpost` for posts and pages (`edit_post_form`: the block editor's meta box loader with its
  `meta-box-loader-nonce`, and the classic form's fields; `redirect_post`'s 302), `$_POST` kept for save_post callbacks
  (`wp.globals.post_data`); `wp_insert_post` / `wp_update_post` now fire `save_post_{type}`, `save_post`, `wp_insert_post`. Divi:
  `et_divi_post_settings_save_details` (the Page Settings fields written or deleted) and `ET_Core_PageResource::save_post_cb`
  (the post's et-cache files from R2, its four meta caches, DONOTCACHEPAGE) on every save, REST ones included.
## Fidelity fixes after the 10g/10f4c review

- `wp_kses()` is 7.2's default, the HTML API sanitizer (`wp_sanitize_html_kses`; `wp_kses_force_legacy_parser` is
  `__return_false` in default-filters.php), for the 'strip' context (`wp_filter_nohtml_kses`: ePanel's nohtml and date-format
  boxes) and the 'post' context (`wp_kses_post`): text and attribute values keep their character references (an invalid one's
  `&` escaped, numeric ones rebuilt, a named one's missing semicolon added: `src/wp-includes/html-api/class-wp-html-decoder.ts`
  with the WHATWG names), no entity normalisation; disallowed tags go (a script's or style's contents with them); allowed ones
  are rebuilt from `$allowedposttags` (`kses-allowed-post-tags.json`) with their allowed attributes, URI attributes through
  `wp_kses_bad_protocol`, `download` valueless only. What the sanitizer here does not read throws "not ported yet": svg, math,
  template, noscript, plaintext, an allowed textarea or title, a pre/listing followed by a newline, DOCTYPEs, CDATA, bogus and
  funky comments, block delimiter comments, unclosed tags.
- `esc_url()` / `esc_url_raw()` (shared): 7.2's whole function: characters a URL cannot hold dropped, %0a/%0d removed (not in
  mailto:), `http://` added to a URL without a scheme (`vimeo.com/1` is a Vimeo oEmbed URL again: the Video modules throw, as
  they should), `$allowedentitynames`-only entity normalisation, brackets after the host encoded, a disallowed protocol giving
  ''. No clean_url filters.
- `update_option()` (shared): a new option gets 7.2's autoload ('auto', 'auto-off' over 150000 bytes; an explicit value
  'on'/'off'), and an automatically set autoload is worked out again on update (`wp_determine_option_autoload_value`).
- Divi: the logo's size is `core/functions.ts`'s `et_get_attachment_size_by_url` (sub-size file names, guid and `-scaled.`);
  `et_update_custom_css_data_cb` (et-cache emptied when the custom CSS is saved); `et_pb_get_current_user_role` (the first
  registered role among the user's capabilities, else `et_pb_determine_current_user_role`); ePanel checkbox lists compare as
  `in_array()` does (loosely).
- Left as they are (notes):
  - `php.ts`: arrays are JavaScript objects, so integer-like keys come first (a reordered 0..n set even reads as a list); only
    `et_divi`'s top-level keys are guarded (a throw). Floats print as JavaScript does (`d:1e-7`, PHP `d:1.0E-7`) and integers past
    2^53 lose precision. Re-saving such an option writes another key order (same data).
  - Hook order: `epanel/core_functions.ts` imports `class-et-builder-settings` statically, so `ET_Builder_Settings::update_option_cb`
    is added at load (and on every request), before `et_epanel_flush_rewrite_rules_on_post_type_integration`; PHP adds it later,
    in wp-admin only. No visible difference (our flush has nothing to do).
  - `sanitize_option( 'date_format' )` strips tags with a regex, not PHP's `strip_tags` (an unclosed `<b` stays and then makes
    the ePanel save's `wp_kses` throw); the HTML API's own `decode_attribute` in `class-wp-html-tag-processor.ts` still knows
    the common named references only.
## Theme Builder, the page and its save (10h6)

*Drafted from source, not run yet: the page throws "not dumped yet" until `npm run upstream theme-builder` has written
`includes/builder/frontend-builder/theme-builder/theme-builder.json`.*

- The page (`admin.php?page=et_theme_builder`, hook `divi_page_et_theme_builder`; `theme-builder/admin.ts`): the app's mount point,
  `et_theme_builder_enqueue_scripts` (its first lines ported: Open Sans, the bundle's stylesheet, `wp_enqueue_media`, the builder's
  media library script; the rest, `et_builder_enqueue_assets_main`, theme-builder.js, React 16, the Library, Cloud and AI apps, as the
  dump's `bundle` step), the `et_theme_builder` import/export dialog (registered after the builder's), the Code Snippets app
  (`core/functions.ts`) and `et_common_data` (`common/admin.ts`) from the same dump. The dump runs the page's admin_enqueue_scripts
  callbacks one by one, so each step starts from the page's own state.
- The data blob `et_theme_builder_bundle` is dumped with markers for what is per request: `%templates%` (live and draft, `hasDraft`),
  `%preloaded%`, `%capabilities%` (the role's `et_pb_role_settings`), `%etAccount%`; filled from D1 (`theme-builder/theme-builder.ts`).
  `%preloaded%`: the conditions' child options (`et_theme_builder_get_template_setting_child_options` for the ids the templates
  use: posts of a post type, terms of a taxonomy; 13h). `localLibrary` (13h): the library's categories and tags
  (`et_theme_builder_get_terms`), the item editor's interim Theme Builder post and title. Throws: a domain token, the builder's
  animations off, the AI app's options set. The conditions on specific authors and author roles (13h): their children are users
  (by login; a search without wildcards is the exact term, as WP_User_Query's) and the roles (`wp_roles()->get_names()`); "Specific
  Author Page By Role" checks the request's id as a user's roles, a super admin (a user who may delete users) matching
  "administrator" whatever the request.
- Ajax (`theme-builder/api.ts`, loaded when an action runs): `et_theme_builder_api_create_layout` (the layout post, its `layout_type`
  term "layout", `_et_pb_use_builder` / `_et_pb_show_page_creation`), `_get_layout_url`, `_save` (the Theme Builder post made on the
  first save, `et_theme_builder_store_template`'s posts and meta, `_et_template` on the Theme Builder post, the backup option made and
  removed, on a live save `et_theme_builder_trash_draft_and_unused_posts`, then `remove_static_resources( 'all', 'all', false,
  'dynamic' )`: the dynamic et-cache files, the Google Fonts and dynamic assets feature caches, the builder's post meta caches),
  `_drop_autosave`, `_get_terms`; since 13h `_duplicate_layout` (the copy through `et_theme_builder_insert_layout` with the
  layout's status, title and content, then its builder meta), `_get_template_settings` (a GET: a page of 30 of a condition's
  children, searched as WP_Query / WP_Term_Query search; users by login, roles), `_reset` (the live Theme Builder post trashed,
  every et-cache file removed, the drafts and unused posts trashed) and the library's actions (below). Export and import (the
  portability) and Divi Cloud's (`_library_get_item`'s exported content, `_library_toggle_cloud_status`, a cloud item's temporary
  layouts or duplicate) throw. Answers as `wp_send_json` prints them (`php_json`: a Map keeps a PHP array's integer keys in order);
  a failed `et_builder_security_check` answers `{"success":false,"data":{"error":"Configuration Error"}}`.
- WordPress on insert, for these post types (not registered here): the layouts take the site's comment status (they support
  comments), the others closed; the guid is `get_post_permalink()`: `/<post type>/<slug>/` when published with pretty permalinks,
  else `?post_type=<type>&p=<id>`; a published post with no slug gets its id. A trashed auto-draft (the draft Theme Builder post) is
  dated then, as `wp_update_post` does.
- `tests/divi-theme-builder.spec.ts`: the empty page (screen, HTML); then through the app's ajax with its nonces (jQuery.post): a
  header layout, its URL, two templates saved live (default, and all pages with the header), the library's terms: answers, posts,
  meta, terms numbered and identical, the feature caches gone on both; the page again (screen, HTML with the new
  posts' ids numbered: `htmldiff --ids=<ref ids>:<our ids>`). Rows put back.

## Theme Builder templates on the site (10h7a)

- `theme-builder/theme-builder.ts`: `et_theme_builder_get_template_layouts` (the request's template, cached per request and per
  request asked for: `ET_Theme_Builder_Request::from_current`, `::from_post`), `et_theme_builder_overrides_layout`. The template
  is chosen by its conditions (13h): `ET_Theme_Builder_Request::get_template` (an enabled template not excluded from the request
  and used on it, the highest priority setting winning: `_get_higher_priority_template_setting` with its ties by the settings'
  order, a page's / a term's ancestors, then the ids; else the first default template, when enabled). The flat settings
  (`et_theme_builder_get_flat_template_settings_options`) are the dump's `setting_ids` in the reference's order, each with the
  priority and validation its function gives its shape; the validations are `template-setting-validations.ts` (singular by post
  type, a specific post or its children, posts with a term, the homepage, the blog, archives by taxonomy / term (and its
  children), author, an author's role (13h), date, search, 404). Throws: a post type archive.
- `theme-builder/frontend.ts` (frontend.php, hooks added where theme-builder.php loads): the body classes (9), `template_include`
  (98, a new WordPress filter in `template-canvas.ts`): with a header or footer layout the theme's header.php / footer.php still run
  with `wp_head` / `wp_footer` taken out whole (`unset_hook`, plugin.ts) and their output dropped (header.php's head kept:
  `et_theme_builder_extract_head`), then frontend-header/footer-template.php print the head, the toolbar's `wp_body_open` callback
  removed (WordPress prints it at `wp_footer` 1000 then: `template-canvas.ts`), one `#et-boc` around the layouts, each rendered with
  `et_builder_render_layout` (core.ts: the_content's filters without do_blocks, the builder's wrapper as `<header class="et-l
  et-l--header">` / `et-l--footer`) inside a Theme Builder layout (class-et-builder-element.ts: its own module order group and the
  `_tb_header` / `_tb_footer` class suffix). Divi's wrappers: `includes/theme-builder.ts` and the theme-*.php partials
  (`theme-before-wrappers.ts`); footer.php returns early while the Theme Builder replaces a partial. With a body or footer layout
  but the theme's own header (13h), theme-header.php prints it (`theme-header.ts`: header.php's top bar, slide-in menu and main
  header, one tab less indented; nothing while the Visual Builder's product tour shows: its status kept per request, as its
  static). A layout's dynamic content on a taxonomy archive throws.
- A layout's module styles are wrapped (`.et-db #et-boc .et-l …`) as `et_builder_maybe_wrap_css_selectors` decides it once per layout
  (frontend.ts `decide_wrap_selectors`, before it renders; class-et-builder-element.ts `_set_style`): when the main post (or,
  without one, the 404, the layout itself) is a custom post type's builder content.
- A body layout (13h): `template_include` gives frontend-body-template.php (get_header(), `et_theme_builder_frontend_render_body`:
  Divi's `#main-content` around the layout, get_footer()), the layout rendered as the header's are (`et-l--body`, `_tb_body`
  classes). Its Post Content modules (`module/PostContent.ts`) print `et_theme_builder_frontend_render_post_content`: on a singular
  page the main post's the_content (loop_start / loop_end around it), as the global post, in its own (default) module order group;
  elsewhere, or outside a body layout, nothing.
- A layout's styles (13h): its modules' styles are kept under the layout's id (`ET_Builder_Element::get_style_key`, set_style), and
  after it renders (`et_theme_builder_frontend_render_layout`'s style output) go, with its custom CSS (`et_pb_get_page_custom_css`:
  `_et_pb_custom_css`; the other page settings that print CSS throw), to a styles manager (`setup_advanced_styles_manager`,
  `core/components/PageResource.ts`): on a singular page the page's own (`et-core-unified-tb-<header>-tb-<body>-tb-<footer>-<post>`,
  which also takes the page's styles at wp_footer: `set_advanced_styles`), elsewhere the layout's own (`et-core-unified-cpt-<id>`,
  made at template_include). Critical CSS splits them: the styles set while an above-the-fold section renders (with the custom
  CSS) in the manager, the others in its deferred part. A manager's files that are not there are written in the footer (the
  last manager the Critical CSS feature saw even empty: `force_resource_write`) and their data printed inline
  (`<id>-cached-inline-styles-2`); from the next view the files print in the head: the feature's manager inline
  (`et-critical-inline-css`) with its deferred part preloaded when not empty (`builder_style_tag`), any other manager's files
  linked. The above-the-fold sections come from the dynamic assets' page content, which is the current post's (the global post's)
  template layouts (`get_entire_page_content` with `from_post`): on an archive, the first post's template, not the page's.
- While a layout renders, `et_pb_content_main_query` marks the page's comments `et-pb-non-builder-comment` (`comment_class`, now
  applied by `get_comment_class`).
- Dynamic assets: the page's content is the layouts' and the post's (none without a global post: the 404), the files are named
  `et-divi-dynamic-tb-<id>…`, the header / footer / social icons / sidebar CSS follow the layouts; the late detection is ported for
  modules that render outside the page's content (the layouts on the 404): the late file is written once, injected by script on
  that view and linked (`divi-dynamic-late`) from the next one; late attributes and late global assets throw.
- The styles managers: on a singular page `et-core-unified-tb-<id>-<post>`, off one each layout's `et-core-unified-cpt-<id>` (their
  contents: 13h above).
- `tests/divi-theme-builder-site.spec.ts`: a global header with a Text module made through the API on both sites, then the home page,
  a post with a comment, a page, a category and the 404, logged out and in (each opened twice): screens, HTML identical (layout ids
  numbered). The template is saved again without its header (clearing the dynamic files) and the test's rows put back.
- The Visual Builder inside the Theme Builder: 10h7b below.

## The Visual Builder inside the Theme Builder (10h7b, a header layout)

- The layout post types are registered (`et_theme_builder_register_entities`, theme-builder.ts): their permastructs give rewrite
  rules (`class-wp-rewrite.ts`: a theme's post types with a rewrite, `post_type=<type>&name=`; no post type archive rules), and
  `WP::parse_request` keeps a theme's `post_type` only when it is publicly queryable for the request (the templates and layouts:
  `?et_fb=1` for a Visual Builder user, `publicly_queryable_on`); a theme's post type query vars (Divi's `project`) are read too.
  Without `?et_fb=1` a layout's URL is a 404, as in PHP. Also from the registration: no shortlink, oEmbed or REST links for a
  type that is not public / not in REST (general-template.ts).
- `et_theme_builder_get_template_layouts` for a layout being edited: that layout enabled, the other areas overridden and off.
  `template_include` gives frontend-body-template.php (a theme template registered under its path): get_header() (the header
  override), `et_theme_builder_frontend_render_body` (no body layout: Divi's main-content wrappers only), get_footer();
  frontend-footer-template.php hides wp_footer in `.et-tb-fb-footer`. The header layout renders empty content in the builder
  (`et_fb_app_boot` on `et_builder_render_layout`: the app's mount point); the builder's helpers/definitions files are made at
  template_include (a layout's are the pages': `et_theme_builder_cache_post_type`). `show_admin_bar` is a filter now
  (`is_admin_bar_showing`), false in the Theme Builder's builder. `et_builder_render_layout`'s wrapper runs after wpautop (as
  core.php adds them).
- Custom post type pieces it needs: the Customizer CSS with wrapped selectors (`et_builder_maybe_wrap_css_selector`'s wrapping, in
  customizer-css.ts, decided by `et_builder_should_wrap_css_selectors` in core.ts), its resource `et-core-unified-cpt-vb-tb-for-<main>-<id>`
  (PageResource.ts), `style-static-cpt.min.css`, the cpt-modules-wrapper script (framework.ts), builder type "tb" (scroll
  locations, no Maps callback).
- Dump vs compute (body and footer layouts too since 13h, below): `npm run upstream visual-builder-tb` -> `frontend-builder/visual-builder-tb.json`: the assets_main step (no top
  window stylesheet) and the enqueue_assets step (bundle.js itself, no boot.js / app frame split; et_ai_data) of a header layout,
  and its ETBuilderBackendDynamic (post type, conditional tags, Theme Builder areas, the Comments module's preview with its fake
  comments, i18n), the layout's values as placeholders (helpers.ts fills them as for a page; `show_page_creation` and `postStatus`
  are now the post's own). The page's own dump is unchanged.
- Saving: `et_fb_ajax_save` for a layout (no app preferences saved, as PHP).
- `tests/divi-theme-builder-vb.spec.ts`: a Default Website Template with a header layout made through the Theme Builder's ajax on
  both sites, the layout's builder URL from `et_theme_builder_api_get_layout_url` identical, its page's HTML identical (normalised
  as the Visual Builder spec does), the screen of the layout opened from the Theme Builder's Edit button (its modal and app frame),
  and a save through `et_fb_ajax_save` (answer and post_content identical). Rows put back. `KEEP=1` leaves the rows for htmldiff;
  the next run puts them back first (`CLEANUP=1` only that).
- `tests/divi-theme-builder-body.spec.ts` (13h; its posts' ids from 7800000, `bump_post_ids`): the Default Website Template with a header, a body (a Post Content module, a Text
  module with a background and padding, custom CSS) and a footer layout, and a second template used on the News category and all
  posts, excluded from one post, with its own header (a Text module with a background), made through the Theme Builder's ajax on
  both sites; the home page, a post, the excluded post, a page, the News category, another category and the 404, logged out and
  in, each opened twice: screens, HTML identical (layout ids numbered), the first view's HTML too. Rows put back; `KEEP=1` /
  `CLEANUP=1` as the Visual Builder spec. Second test: the same templates with static CSS files off, then the styles in the
  footer, and the Sample Page password protected: a post, the page, the News category and the 404 logged out (HTML identical),
  a post's screen. Third test: a footer layout only (theme-header.php): the home page, a post, a page, a category and the 404,
  logged out and in (screens, HTML).
- Body and footer layouts in the builder, and the Visual Builder on a page with Theme Builder layouts (13h): below.
- Ported since (13h): a layout's styles in the Visual Builder, the Theme Builder's template preview, the library item editor
  (below), the builder's styles forced inline (next). Not yet: the builder's styles in WordPress's post previews (Critical CSS
  turns itself off there midway, `enable_builder`): they throw.
- The builder's styles forced inline (13h, PageResource.ts `setup_advanced_styles_manager`): with "Output Styles Inline" (styles in
  the footer), "Static CSS File Generation" off, off a singular page (post 0), on the builder's preview page, the manager is the
  module design resource (`et-builder-module-design[-tb-…][-preview]-<post>`, the post the request's resources are for:
  et_core_page_resource_get_the_ID(), the head's global post) and on a password protected post its unified resource, forced
  inline: no files; its data (and with Critical CSS its deferred part's) printed in the footer under its own ids: the Theme
  Builder layouts' styles, then the page's (set_advanced_styles, with the page's custom CSS on a builder page).

## Body and footer layouts in the Theme Builder's Visual Builder; the Visual Builder on a page with templates (13h)

- Dump: `npm run upstream visual-builder-tb` runs once per layout post type (`/<type>/<slug>/?et_fb=1&PageSpeed=off&et_tb=1`);
  the header layout's steps and ETBuilderBackendDynamic stay at the top level, the body and footer layouts' are stored as what
  differs from them (`types`: the leaves that differ, objects walked; post type, request type, permalink and the URLs carrying it,
  the Comments module's preview links, Theme Builder areas, the page settings modal's labels, `et_ai_data`'s post type).
  `vb_tb_dump(post_type)` (dump.ts) merges them back. Helpers, assets: the dump of the layout's own post type.
- A body layout renders through frontend-body-template.php with its content (the app's mount point, `et_fb_app_boot` on
  `et_builder_render_layout`), a footer layout as the header one (empty content, the app boots there; wp_footer hidden).
- ETBuilderBackendDynamic, computed now: `themeBuilder.themeBuilderAreas` (`et_theme_builder_get_template_layouts`, its layouts
  with the A/B subjects `et_pb_ab_get_subjects` adds and, from a template, its `global` flag) and `hasValidBodyLayout`
  (`et_theme_builder_layout_has_post_content`); `wooCommerce.themeBuilderCheckoutTemplatePageId`
  (`module/helpers/WoocommerceModules.ts`: a template with the post as its body layout; as in PHP its loop calls the global
  `the_post()`, so the value is the main query's next post, the layout itself in the builder). On a page with templates (not the
  Theme Builder's builder): `pageSettingsValues` per active area (`ET_Builder_Settings::get_settings_values`: the dump's page
  values with the layout's id and title and (13h) its custom CSS; a layout with other settings of its own throws; the post's own custom CSS too), the page settings modal's titles per area
  (`get_title`), and the shortcode object of the areas (`et_fb_get_builder_shortcode_object`: header, body with the page's content
  in its Post Content module (`et_fb_generate_post_content_module_selector`, `et_fb_generate_tb_body_area_with_post_content`:
  a regular column's; a fullwidth or inner column's throws), or the body and the page's content as `initial_post_content`, or the
  page alone without a body layout, then footer; each area's top elements carry `theme_builder_area`).
- The page with a body layout in the Visual Builder: `template_include` keeps page.php (`et_theme_builder_frontend_override_template`).
  Its Customizer CSS resource is `et-core-unified-vb-tb-<header>-tb-<body>-tb-<footer>-<page>`
  (`et_theme_builder_decorate_page_resource_slug`, now a function of its own, also used by `setup_advanced_styles_manager`).
  On the site (13h), a builder page with Theme Builder layouts: et_divi_add_customizer_css's unified resource is the page's
  styles manager (`et-core-unified-tb-<header>-tb-<body>-tb-<footer>-<page>`, PageResource.ts `unified_tb_styles_output`): when
  its file exists it prints as any manager's (the critical file inline, the deferred one preloaded); on the first view the
  Customizer's CSS prints inline under the resource's id and the footer writes the files with it first (priority 10), then the
  layouts' styles and the page's (set_advanced_styles, with the page's custom CSS) as for a page without a builder.
- A layout's own styles in the Visual Builder (13h): its styles manager (`unified-cpt-tb-for-<main>-<layout>`) is made after the
  head printed its resources and is not moved to the footer: nothing of it is written or printed (frontend.ts).
- `tests/divi-theme-builder-vb.spec.ts`, second test: the Default Website Template with a header, a body (Text and Post Content
  modules) and a footer layout made through the Theme Builder's ajax on both sites; the body and footer layouts: builder URL,
  HTML identical (normalised as for the header), the screen opened from each one's Edit button, the save (answer and post_content
  identical); then a builder page under the template (`/<page>/?et_fb=1`, the body's Post Content module put back first): HTML
  identical, the screen (the three areas and the page in the app), the save. The body layout has custom CSS of its own; the
  builder page is also viewed on the site logged out (the first view writes its unified files, the next prints them): HTML
  identical both times, the screen. Rows put back; `KEEP=1` / `CLEANUP=1` as before.
  While porting, a diff that is not identical is written whole to `tests/out/divi-tb-vb-<path>.diff`.

## The Theme Builder's local library, its item editor and the template preview (13h)

- The library's items are `et_tb_item` posts (TBItemLibrary.ts: the post type and its `et_tb_item_type` taxonomy, registered with
  the Theme Builder's; the Divi Library's `layout_category` / `layout_tag` take the type as an object type, so their counts include
  published items): a template saved to the library (its layouts' content and builder meta as JSON in post_content, its settings
  in the template's meta keys, `_et_*_layout_global` for the default template's layouts) or a set (`_et_template_id` for each of its
  templates, which are items too, marked `_et_set_template`; `_et_default_template_id`, `_et_has_default_template`,
  `_et_has_global_layouts`).
- Saving (local-library.ts): `et_theme_builder_save_template_to_library` (the app's formatted template and the Save modal's
  preferences: picked and new categories and tags, `feature/local-library.ts`), `et_theme_builder_save_preset_to_library`. PHP's
  slashing kept: where PHP unslashes posted data and then a WordPress function unslashes it again (wp_insert_post, update_post_meta)
  the port unslashes once (`wp_unslash`, formatting.ts); a layout's saved content and meta are unslashed when made again.
- The library modal (`theme-builder-library-local/ThemeBuilderLibraryLocal.ts`, `core/item-library-local/ItemLibraryLocal.ts`,
  theme-builder-library.ts): `_library_get_items_data` (templates or sets, published or trashed, not a set's own templates; by
  post_name, descending; each item's conditions as its description, the labels from the dumped settings), `_library_get_set_items`,
  `_get_preset_default_template_id`, `_library_update_terms`, `_library_update_item` (the common updates: rename, favorite,
  restore, categories and tags; the Theme Builder's own: trash (a set with its templates), delete for good, duplicate (a template,
  or a set with copies of its templates)), `_library_clear_temp_data`, `_library_get_cloud_token`, the temporary layouts of an
  export (`_library_save_temp_layout` / `_remove_temp_layout`: a local item's).
- Using an item (LocalLibraryItem.ts, `_api_use_library_item`): a template's layouts made again (`et_theme_builder_insert_layout`
  with its content, then its builder meta; a serialized meta value throws: update_post_meta serializes it again) with its settings;
  a set asks first about its global layouts (the error code `require_incoming_layout_duplicate_decision`), then relinks (the
  default template's global layouts as `use_global`) or duplicates them.
- The item editor (`?tb_template=<item>` / `?tb_set=<item>`, LocalLibraryItemEditor.ts): on admin_init a new interim Theme Builder
  post (`_et_library_theme_builder`, so not the live one) with templates made from the item (`_et_library_item_id`; a set's other
  templates reuse its default template's global layouts), every time the page opens; the page's data blob then has those
  templates (live and draft), `hasDraft` false, `localLibrary.themeBuilderId` and `libraryItemTitle` ("Edit Template: …",
  "Edit Set: …"), the body class `et-library-item-editor`. Its save (`_api_save` with `library_theme_builder_id` /
  `library_item_id`) stores the templates on the interim post and then into the item (`et_theme_builder_update_library_item`:
  a set's removed templates trashed); `et_theme_builder_trash_theme_builder` trashes the interim posts when the app leaves.
- Unused Theme Builder posts marked in one second are marked in ID order (the order MySQL reads them for its sort).
- The template preview (the app's iframe: `/?et_pb_preview=true&et_pb_preview_nonce=…&item_id=<item>`): `includes/builder/template-preview.ts`
  (template-preview.php, through `et_pb_register_preview_page` on template_include 10, no toolbar), its nonce checked (a failure,
  et_core_die's wp_die() page, throws); `et_theme_builder_render_library_template_preview` renders the saved layouts in their
  wrappers with no layout id (the global post's module group: default order classes, the 'post' styles key), the builder's outer
  wrapper echoed once and never closed, Post Content modules printing the placeholder content
  (`et_theme_builder_get_post_content_placeholder`). The preview page turns dynamic assets and Critical CSS off
  (`et_pb_preview_page_disables_dynamic_assets`, dynamic-assets.ts: the static stylesheet, every module's scripts); its styles go
  to the module design resource forced inline (`et-builder-module-design-preview-<global post>`, PageResource.ts): each layout's
  custom CSS (its saved page settings, `et_theme_builder_get_preview_custom_css`) and the styles so far, then the page's again at
  wp_footer 19, printed in the footer. The Visual Builder's own preview (posted content) throws; without an item the page waits
  ("Loading preview...").
- `tests/divi-theme-builder-library.spec.ts`: a header and a body layout (content and a custom CSS row written directly) in three
  templates saved live (the default, all pages, an author and the administrators' role), then through the app's ajax with its
  nonces every library step above (save a template with new terms, a set into a category, the lists, a set's templates and
  default, each use, rename, favorite, categories, duplicates, trash, restore, delete, terms added / renamed / removed, the
  temporary data and cloud token), a layout duplicated, conditions' children (pages, a search, a category list, a second page, an
  invalid parent, users, a user search, roles): answers, posts, meta (the unused marks in their posts' order), terms and term
  relationships identical, ids numbered; the Theme Builder page with the library's terms (screen, HTML), Divi's Dashboard (HTML);
  the reset (its answer, posts and meta after it). Second test: a saved template and set; the item editor of each (screen, HTML
  with the interim posts the load made numbered), the item saved from its editor and its interim posts trashed (answers and
  rows), an author's archive under the authors' template (HTML), the template preview (HTML and screen). The test's posts get ids
  from 7700000 on both sites (`bump_post_ids`, tests/sites.ts: numbered in pages, smaller ids could be other numbers there);
  everything put back.

## The Visual Builder on a page of many settings (13)

- The shortcode object (`render_as_builder_data`, with the part of `_render` it reads in the Visual Builder): `$this->props` from
  module-fields.json's `default_props` (`get_default_props()`: a composite field's controls flattened: transforms, scroll
  effects, borders), compared with the fields as `_render` rebuilt them (`_maybe_rebuild_option_template`: the dump's fields
  with module-fields.json's, so box and text shadows' defaults drop out); the double quotes decoded (dynamic values left as they
  are), global defaults removed, the settings migrations (content an older Divi saved: its migrated values and version, then the
  settings check on them) and the content migrations; the element address from `generate_element_address` (the module item
  index read from it). `et_fb_process_shortcode` decodes responsive / hover content attributes; `et_fb_add_additional_attrs`
  gives a hover value with a global color its color (and `font_icon__hover` its extended value).
  Not run in the Visual Builder: a module item's `maybe_inherit_values()` (its parent's `before_render()` is not run there).
- ETBuilderBackendDynamic: `globalPresets` computed (`ET_Builder_Element::get_global_presets`: `_normalize_global_presets`'s
  objects, global colors back as their ids, migrated presets with their new version).
- The app's calls: `et_pb_process_computed_property` (its checks and sanitising ported; the computed callbacks in
  `COMPUTED_CALLBACKS`: the video background, `ET_Builder_Module_Helper_ResponsiveOptions::get_video_background`; another one
  throws), `et_builder_resolve_post_content` (feature/post-content.ts: the dynamic content the builder shows, through
  `et_builder_resolve_dynamic_post_content_field`).
- `et_fb_ajax_render_shortcode`: no presets merged and no animation data in admin-ajax.php, as PHP (`_maybe_add_global_presets_settings`
  returns early where the backend builder is on, which it is in admin-ajax.php once activated; the animation needs
  `! wp_doing_ajax()`). `et_fb_process_to_shortcode`: dynamic content values saved (their backslashes as %92).
- Front-end fixes the saved page needed: with any preset on the site Divi's `check_if_attribute_exits` counts an attribute only
  when a preset has it too (`get_preset_attributes`), so the animations and sticky styles go to the late file: the late
  detection is ported for it (`get_late_attributes` from the attribute values the modules log, `ET_Builder_Module_Use_Detection`'s,
  with the presets' settings; `get_late_global_assets_list`; the late file deferred with the rest when there is critical CSS);
  presets' icons and custom gutter in the early lists; `et_builder_get_modules_js_data` after the dynamic assets' footer
  callbacks (framework.php's order); the settings check knows the background's own toggles (`background__hover_enabled`, …).
- `tests/divi-visual-builder.spec.ts`, fourth test: a page of fonts, tablet / phone spacing, borders, box shadows, a gradient with a
  global color, a parallax image, a video background, filters, a transform, sticky, scroll effects, an animation, a preset,
  dynamic content, a module saved by Divi 4.15 (its gradient migrated), hover values (one a global color): the shortcode object
  and the rest of ETBuilderBackendDynamic, the page's HTML, the computed video background and the resolved dynamic content,
  every module rendered through `et_fb_ajax_render_shortcode` as the app posts it (jQuery's form encoding), the screen once the
  app has mounted, the save of its builder data with a change (answer, post_content, post meta) and the saved page on the site
  (screen, HTML). Rows put back (the pages removed in the database: a REST delete renders them). While porting, a part that
  differs is written whole to `tests/out/divi-vb-settings-<part>.json`.
- Not yet: a column's own background color on the front end (PHP prints none for it on this page; ours does: left out of the
  test page), the cached `_et_dynamic_cached_attributes` / `_shortcodes` meta (the late detection reads what this request
  rendered), other computed callbacks (blog posts, menus, galleries, …).


## WordPress's embeds, videos and galleries; Divi's video and gallery posts (13i)

WordPress (`src/wp-includes`):

- **Auto-embeds** (`class-wp-embed.ts`, WP_Embed): `run_shortcode` (the `[embed]` shortcode, alone in `$shortcode_tags` for one
  `do_shortcode()`: `with_shortcode_tags` in `shortcodes.ts`) and `autoembed` (a URL on a line or in a paragraph of its own) on
  `the_content` and `widget_block_content` at 8; `shortcode` with its cache (the `_oembed_<md5>` / `_oembed_time_<md5>` post meta
  WordPress writes, `{{unknown}}` for a failure; without a post, an `oembed_cache` post), `maybe_make_link`, the `[embed]`
  placeholder for `strip_shortcodes`. Not ported: `cache_oembed` / `delete_oembed_caches` when a post is saved (the edit
  screen's Ajax caching, `wp_ajax_oembed_cache`, throws on a post with embeds). `embed.ts`: the embed handlers (`wp_embed_register_handler`: a YouTube embed URL, an audio or video file
  as an `[audio]` / `[video]` shortcode), `wp_maybe_enqueue_oembed_host_js`; `class-wp-oembed.ts`: discovery (`discover`: the
  page's oEmbed link tags, for a URL no sanctioned provider matches). A file under wp-content/ of this site is no post
  (`url_to_postid` 0); this site's own posts (`get_oembed_response_data`), an untrusted provider's HTML and XML answers throw.
- **`[video]`** (`wp_video_shortcode`, `media.ts`): MediaElement's markup for a file, a YouTube or a Vimeo URL, or the post's
  attached video; the theme's content width.
- **The video block** (`blocks/video.ts`, `render_block_core_video`): an autoplaying video stops for reduced motion (the
  `core/video` interactivity attributes and view module); a video attachment's width, height and aspect ratio from its metadata.
- **`[gallery]`** (`gallery_shortcode`): the images of the post or of `ids`, linked to their attachment pages or files
  (`wp_get_attachment_link`, `post-template.ts`), html5 for a block theme (else the default gallery `<style>`), the `post_gallery`
  filter first; `get_attachments` (`post.ts`: `get_posts` / `get_children` for attachments). `get_post_galleries` /
  `get_post_gallery` (shortcodes and gallery blocks). A gallery of a post that is not public throws for a logged-in user
  (`read_post`); `orderby="rand"` throws.
- The post template block's posts get the format classes (`format-<x>`, `post_format-post-format-<x>`).
- `wpautop` put back by `_restore_wpautop_hook` runs last at priority 10, after `shortcode_unautop` (WordPress re-adds it with
  `add_filter`): after a post with blocks, a later classic post's `[gallery]` / `[video]` keeps the `<p>` around it (ipsum's blog).

Divi:

- **Video posts** (`includes/builder/functions.ts`): `et_get_first_video` (the first URL on its own line through
  `wp_oembed_get`, asked on each view as PHP does; else the first `[video]` or video block, through `do_shortcode`) and
  `et_delete_post_video`; `functions.ts`: `et_video_embed_html` on `embed_oembed_html` from `et_before_content` (an embed in its
  `et_post_video` wrapper; the first one of a single video post hidden: it shows at the top).
- **Gallery posts**: `et_delete_post_gallery` (the content's first gallery out), `et_pb_gallery_images` (the first gallery in
  Divi's layout, `et_gallery_layout` on `post_gallery` 1000 with `et_gallery_layout_turn_on`: a list on a single post, a slider on
  the blog; `'slider'`: the gallery's `ids` as slides), `et_get_gallery_attachments`, `et_divi_gallery_layout_enable` (the ePanel's
  `divi_gallery_layout_enable` for every `[gallery]`); the block editor integration's old-style gallery filters
  (`gb_galleries_to_shortcodes`, `get_post_gallery`, `et_delete_post_gallery`).
- `[embed]` in a module or in dynamic content: `et_maybe_enable_embed_shortcode` runs `WP_Embed::run_shortcode`.
- Dynamic assets: `[gallery]` is one of the detected shortcodes (`wp_gallery`, `magnific_popup`, `overlay`), logged as it
  renders (`ET_Builder_Module_Use_Detection::log_slug_used`), so a gallery on the blog is detected late: the late file and the
  late scripts (`enqueue_dynamic_scripts` for the missed shortcodes: Magnific Popup). The detection cache Divi keeps,
  `_et_dynamic_cached_shortcodes` (`metadata_get` / `metadata_set`: the post's meta on a singular page, else the
  `_et_builder_da_feature_cache` option by folder), is read before the content and gets the late shortcodes, so from the
  second view they are early ones. `enqueue_dynamic_assets` as Divi orders it: the critical CSS inline first, then the page's
  and the late file, both deferred (`defer_head_style`: preloaded) and with the last file's time as their version.
- `tests/wp-embeds.spec.ts`: posts with a YouTube URL on its own line and in `[embed]`, a `[video]` of a local mp4
  (`tests/fixtures/clip.mp4`, VP9, put in both sites' uploads), an autoplaying video block, a `[gallery]` of the fixture images, and video and gallery posts
  (one each with a YouTube URL, a `[video]`, a `[gallery]`), with Divi and with ipsum; screens (iframes masked) and HTML, and both
  sites' oEmbed cache rows.

## Import and export (13f)

`core/components/Portability.ts` is Portability.php: the dialogs (as before) and `ET_Core_Portability`'s import and export for
every context, as functions of the context's registration (`et_core_portability_load`: what admin_init registered for the
user: `et_pb_roles`, `et_builder`, `et_builder_layouts`, `epanel`, `epanel_temp`, `et_divi_mods`, `et_theme_builder`;
`et_code_snippets` throws).

- **PHP values.** The export file is `wp_json_encode()`'s: PHP arrays are `Map`s (their key order: post ids, term ids and image
  URLs are keys), objects `PhpObject`s (`{}` even when empty: WP_Post objects, presets), `json_decode()` keeps the file's order
  (`json_decode` in php.ts, `php_value` / `php_of` to and from what WordPress code here takes). A whole float prints as an
  integer (no JSON_PRESERVE_ZERO_FRACTION). `unserialize` keeps integer keys past 2^53 (the timestamps, hrtime's nanoseconds,
  key the temporary files) as their digits.
- **Temporary files** are R2 objects: `wp_tempnam()` (wp-admin/includes/file.ts) makes `tmp/<name>-<6 chars>.tmp` (nothing is
  served from `tmp/`); the uploaded JSON goes to the uploads (`wp_handle_upload` with `test_type`/`test_size` off) and is
  deleted after the import, as in PHP (the Theme Builder's stays, as in PHP). `_et_core_portability_temp_files` registers them
  as in PHP (the paths differ: R2 keys).
- **The ajax actions**: `et_core_portability_export` (return or the temporary file; `et_core_portability_export` on admin_init 20
  sends the download in place of the page: `wp.exit`), `_import` (`$_FILES`: admin-ajax.ts now passes the uploaded files;
  a repeated form name keeps its last value, as PHP), `_cancel` (its nonce is looked for under `et_core_portability_cancel_nonce`,
  which the dialog does not send: it dies, as on the reference). `wp_send_json()` half way through (a page of images) is thrown
  (`PortabilityExit`) and sent by the action. `et_core_portability_import_default_presets` (the onboarding's) throws.
- **Options** (Theme Options, Customizer, Role Editor): the option with `wp_custom_css`, restricted by `include` / `exclude`
  (`apply_query`), the Google API settings for the Theme Options (without the key; on import the site's key kept); import
  merges into what the restriction leaves, writes Additional CSS (`wp_update_custom_css_post`, Divi's sync filter) and sets
  `et_pb_css_synced` to `no`. The Role Editor's export carries `wp_custom_css` too (no restriction), as PHP's does.
- **A builder layout** (`et_builder`): the posted content and the VB's posted presets and colors (`_filter_post_data`: tags in
  them throw); import answers the content (presets ids rewritten or the imported presets' ids for the onboarding), the field
  name changes that rendering it records (`settings_migrated`: Migration.ts now records `maybe_override_processed_fields`'s
  `field_name_changes`, each module type once in document order as do_shortcode() processes it; a layout saved by a builder
  older than 4.22.2 throws, its name and value changes are not recorded), and with `replace` the post's content updated.
- **The Divi Library** (`et_builder_layouts`): published layouts (not predefined ones), newest first, or the selection; each as
  WP_Post's properties with its raw meta and its terms (parents first, each with its parents' slugs); the presets and global
  colors its modules use. A featured image is exported only on a paginated export's later pages (the first request's meta is an
  array, as in PHP). Import: per post, presets applied or rewritten, the content through `et_fb_process_shortcode` /
  `et_fb_process_to_shortcode`, the featured image uploaded; `import_posts`: an existing layout of that title and slug published
  instead, else `wp_insert_post` (now: `import_id`, the post's own dates, password, mime type, to_ping/pinged,
  content_filtered), terms (`restore_parent_categories`), meta (`wp_kses_post`; a serialized string is serialized again,
  maybe_serialize's double serialization), `set_post_thumbnail`.
- **Images**: `get_data_images` (attributes, gallery ids, image URLs that pass `wp_http_validate_url`: a host name is not
  resolved here, PHP rejects one that does not resolve), five per request (`chunk_images`, the earlier chunks in a temporary
  file), each encoded from its attachment (by guid, a size suffix dropped) or fetched (`wp_remote_get`: any URL, 2 s, 2
  redirects, an image only; `HttpResponse.bytes` now keeps the body as it came). Upload: an attachment whose file has the
  same bytes is reused (`_wp_attached_file` LIKE the name), else `media_handle_sideload` (new in wp-admin/includes/media.ts);
  the URLs (and a gallery's ids) replaced in the data.
- **Presets** (`feature/global-presets/Settings.ts` now has `get_global_presets`: `_normalize_global_presets`, the per-request
  object import changes in place, `get_module_preset(_id)`, `maybe_set_global_colors`; History.ts `add_global_history_record`):
  `import_global_presets`, `prepare_to_import_layout_presets` (UUIDs), `rewrite_module_preset_ids`, `_apply_global_presets`,
  `get_used_global_presets`, global colors (`_get_used_global_colors`, `_inject_gcid`, `import_global_colors`). A module type
  the site has no presets for yet (`generate_module_initial_presets_structure`: the modules' names are not dumped) throws.
- **The Theme Builder** (api.ts): `et_theme_builder_api_export_theme_builder` (steps: each template with its description
  (`et_theme_builder_library_get_item_description(_from_payload)`, the conditions' labels from the page's dumped
  templateSettings), its layouts, the presets), `_step` (`serialize_theme_builder` / `serialize_layout`, chunked by images),
  `_download`; `et_theme_builder_api_import_theme_builder` (the layouts to make in temporary files, their images one file
  each; global layouts relinked or duplicated as asked) and `_step` (`import_theme_builder` / `import_layout`:
  `et_theme_builder_insert_layout` now takes the post's fields), then the templates with the new ids and the template settings
  their conditions name (`flat_template_settings`: the dump's settings with their `validate`). Importing into the Library
  (`library_template_import`) throws.
- `tests/divi-portability.spec.ts` (three tests, rows put back after each; both sites' next post and term ids aligned first):
  the Theme Builder (a fixture with a global header and footer imported in steps, saved as the app saves it, the layouts' rows
  and the home page; the templates exported in steps and downloaded); options (the Customizer's, the Theme Options' and the
  Role Editor's imports, with an image the Media Library has, Google API settings and Additional CSS: answers, et_divi and
  the rows, the home page; then the Role Editor's, Theme Options', temporary Theme Options' and Customizer's exports, and each
  site's own Customizer settings imported back, which empties et-cache); layouts (a builder
  layout with an image, a preset and a global color imported into the Contact page with replace: the page; a layout exported
  from posted content; the Divi Library: two layouts, terms with a parent, meta, a featured image, a gallery by ids, seven
  images in two pages: answers and rows, then the Library exported (paginated) and one layout by selection). Every answer and
  file identical once hosts and timestamps are put aside. Attachments' `_wp_attachment_metadata` is left out of the rows
  compared (the image libraries write the sizes' file sizes differently).


## The Divi Library item editor (a layout, section, row or module, global ones)

- post.php for an `et_pb_layout` post: the Library's post type is not in REST, so WordPress's classic screen
  (`edit-form-advanced.ts`, now for a page or a theme's post type: its labels, no help tabs, no permalink box for a type that is
  not viewable, the messages after a save, a post's for a type without its own) with `register_and_do_post_meta_boxes` as WordPress
  has it (each show_ui taxonomy's box: `post_categories_meta_box` / `post_tags_meta_box` in includes/meta-boxes.ts, the Publish box's
  Preview only for a viewable type, comments boxes only where the type has comments, the Revisions box and the Publish box's
  revisions row past one revision: `post_revisions_meta_box`), `WP_Embed::maybe_run_ajax_cache` after a save (and
  `wp_ajax_oembed_cache`, content without embeds), and Divi's: `wp_hook_add_meta_boxes` (the
  excerpt as the side's "Description"), "The Divi Builder" box (`et_builder_enabled_for_post`: a Library item always uses the
  builder), `et_pb_before_main_editor`'s always-on builder (the toggle hidden, `et-first-child`), `et_pb_builder_settings_hidden_inputs`
  (the framework loads there: the page settings fields of the Visual Builder's dump, the four A/B testing fields not autoloaded) and
  `et_pb_builder_global_library_inputs` (a global module's unsynced options). The toolbar's View link only for a public type shown in
  it; the media settings' featured image id where the type supports thumbnails; the editor dump's init and AI steps are the same for
  every post type.
- Saving: the app's `et_fb_ajax_save` (the item's layout type: `et_fb_process_to_shortcode` takes the wrapper of a row or a module
  off; a global module's `unsyncedGlobalSettings` written to `_et_pb_excluded_global_options`), then post.php's `editpost` for the
  layout: `edit_post`'s `tax_input` (each taxonomy's `meta_box_sanitize_cb`) and `wp_insert_post`'s (`wp_set_post_terms` where the user
  may assign them, a theme's taxonomies; `PostUpdate.tax_input`).
- The frame (`/et_pb_layout/<slug>/?et_fb=1&et_bfb=1&PageSpeed=off`; the Library's post type publicly queryable for `?et_fb=1`,
  `ET_Builder_Post_Type_Layout::is_publicly_queryable`; `?et_pb_preview` throws): `et_fb_get_builder_shortcode_object` with the item's
  layout type (a module in a row and a section, a row in a section; `et_fb_maybe_get_bfb_initial_content`), the settings migrations
  in the Visual Builder's data (the wrappers have no `_builder_version`: `maybe_override_shortcode_attributes` on the props, as on the
  front end, the changed values handed to `render_as_builder_data`), a global module's data (`render_as_builder_data`'s global module
  part: `unsyncedGlobalSettings` by the legacy method for the structure elements, by the saved list for the module, in the props'
  order of `get_default_props()` from module-fields.json; `libraryModuleScope`), the body classes `et_pb_library_page-<type>` /
  `-<scope>` (`et_builder_body_classes`), `et_pb_pagebuilder_layout` (`et_pb_is_pagebuilder_used`), the sidebar class with the Visual
  Builder on (`et_divi_sidebar_class`), the post classes of the post's public taxonomies and `et_pb_post` (`et_layout_post_class`), the
  Customizer's global styles in place of the unified ones (`et_core_is_builder_used_on_current_request`: `_et_pb_use_builder`, which an
  item made in the list does not have), a builder post's comment class outside the Theme Builder.
- Dump vs compute: `npm run upstream visual-builder-library` -> `frontend-builder/visual-builder-library.json`: ETBuilderBackendDynamic
  of a section item (the item's values as the page's placeholders; `{{layout:type}}`, `{{layout:scope}}`, `{{layout:built_for}}`). The run
  checks that the item's et-cache files, font icon fields and asset steps are the page's (`visual-builder.json`), but for et_ai_data
  (site name and tagline only for a page, the post type: assets.ts makes it), and keeps only the dynamic helpers.
- `tests/divi-library-editor.spec.ts`: six items made with the list's "Add New Layout" ajax on both sites (layout, section, row, module,
  global section, global module; a section with a Text module as content); post.php's HTML and each frame's HTML identical, the screens
  of the layout, the row and the global module with the frame booted, a save of the section, the module and the global module (the
  Description changed, Update: the app's answer, the redirect, the item's row, meta, terms and revisions, and the screen the redirect
  opens). Rows put back.
- Not yet: a Library item's own previews (`?et_pb_preview`), Divi Cloud items (`?cloudItem`), a module item of a module type
  (`_et_pb_module_type` read by the Library app's list), featured images on items, categories with children in the box (the Theme Builder's
  library item editor, `?tb_template` / `?tb_set`, is the Theme Builder app's own library: 13h above).

## The backend builder turned on from the classic screen

- A page not using the builder in the classic screen with the backend builder on: no "The Divi Builder" box, the "Use The Divi Builder"
  button; `et_pb_admin_scripts_styles` queues `et_bb_bfb_common` and `et_bfb_enqueue_scripts` only (classic-editor.json's `bfb_unused`)
  and so no `wp_enqueue_editor()`: the classic screen's editor footer without the default editor scripts (`rich_unused`: editor_js
  alone, TinyMCE's scripts and the link dialog in it; `EDITOR_FOOTER`'s order without rich editing).
- The button (bfb_admin_script.js): the content in a Text module, `et_pb_use_builder` on, the old content kept, then Update: post.php's
  editpost and Divi's `et_pb_metabox_settings_save_details`. "Build On The Front End" there: the app's save, then post.php's
  editpost, redirected to the Visual Builder by `et_fb_redirect_post_location` (init.php's filter, on every request).
  "Return To Standard Editor" from the frame: the app's confirmation (`et_fb_disabling_bfb_confirmed`), the old content back, the
  builder off, Update (the app's save, then post.php's editpost).
  `tests/divi-editor.spec.ts` (e): the screen and its HTML, the save's redirect, row and meta, then the page's frame, then the
  Visual Builder button's redirect, then the way back to the standard editor (redirect, row, meta).
- Not yet: the button on an auto-draft (`et_builder_activate_bfb_auto_draft`; post-new.php's classic screen), a post (not a page) in
  the classic screen or the frame (its own Publish box, formats, its Visual Builder dump), the backend builder off (the classic builder,
  `et_pb_add_builder_page_js_css`), the Code Snippets app in wp-admin's ajax, a Divi Cloud item in the frame (`?cloudItem`).

## The Visual Builder's computed settings, module items' inherited values, a column's style priority (13c)

- `et_pb_process_computed_property` (builder/functions.ts): its checks and sanitising (the conditional tags and current page narrowed
  to the keys of `et_fb_conditional_tag_params()` / `et_fb_current_page_params()`: the dump's `conditionalTags` / `currentPage`),
  the array and single forms, and the computed callbacks of `COMPUTED_CALLBACKS`, each the port of the module's own function:
  - Blog `__posts` / `__page` (`ET_Builder_Module_Blog::get_blog_posts`: the articles as Blog.php's template prints them in the
    builder (`<article id="">`, the post meta, the excerpt or content, read more, the grid wrapper, Divi's navigation), or the
    "No Results" template; video / gallery posts, manual excerpts and posts with builder modules shown whole throw);
  - Post Slider / Fullwidth Post Slider `__posts` (`get_blog_posts`, now one port for the site and the builder: the slides read
    each post's `post_content`), Portfolio `__projects` / `__page`, Fullwidth Portfolio `__projects`, Filterable Portfolio
    `__projects` and `__project_terms`: the WP_Query object as `json_encode()` prints it (`wp_query_json()` in
    class-wp-query.ts: the query vars as `parse_query()` / `get_posts()` leave them, the request (the split query of IDs under
    500 posts), the flags (`is_admin`, a post type archive, `et_is_home`), the queried object only where the loop ran with the
    query as `$wp_query`, each post as `WP_Post` (`wp_post_json()`) with what the module adds, the Portfolio's links); without
    posts the "No Results" array (`is_processing_computed_prop()`). A module limited to project categories (its `tax_query`, main's) throws in the WP_Query object;
  - Menu / Fullwidth Menu `__menu` (`get_fullwidth_menu`, the class's own slug), Gallery `__gallery` (attachments as WP_Post
    with alt text and image sources), Post Navigation `__posts_navigation` (now the full port: the current page's post, the
    adjacent posts, in the same term), Sidebar `__sidebars` (`get_sidebar`), Audio `__audio`, Video `__video` /
    `__video_cover_src` (a dynamic image resolved), a slide's `__video_embed` (oEmbed; a video file's player,
    `wp_video_shortcode()`, throws), a Video Slider item's `__oembed_thumbnail` / `__is_oembed` / `__get_oembed`, a specialty
    section's and a row's column videos (`get_column_video_background`). The video background (`ResponsiveOptions`) is 13's.
  - What they needed elsewhere: `ET_BUILDER_LOAD_ON_AJAX` (core.ts `et_builder_load_on_ajax`: view.php's hooks run on the
    builder's ajax actions) with view.php's `et_fb_dynamic_sidebar_ob_start` / `..._after_ob_get_clean` (each widget's output
    through `force_balance_tags()`, widgets.ts `add_sidebar_buffer`); `wp_doing_ajax()`; `get_post_class()` in wp-admin (no
    bare post type class, `status-sticky`); `get_pagenum_link()` in wp-admin (the plain form); `_wp_menu_item_classes_by_context()`
    without a main query (admin-ajax.php's empty one); WP_Query's found posts ignore the offset (FOUND_ROWS()); oEmbed discovery
    (`WP_oEmbed::discover`; a provider found as XML only throws).
- A module item's `maybe_inherit_values()` in the builder data (`render_as_builder_data`): run as `_render()` runs it, with the
  `before_render()` of the modules whose items read it (Slider, Pricing Tables; `VB_BEFORE_RENDER`); SliderItem's is the full
  port (the front end only part, the pre-3.2 background in the builder and wp-admin, the overlay / text / arrow / dot colors'
  responsive and sticky values, the sticky transition), PricingTablesItem's takes the Pricing Tables' sticky transition,
  BarCountersItem's runs on the front end only (`! is_admin() && ! et_fb_is_enabled()`).
- Front end: `ET_Builder_Column` is a child element (`type` child): its styles have the child priority (11), so a column's own
  background (and padding, custom CSS) prints after the other styles of its media query, as PHP sorts them
  (`compare_by_priority`). That was the "column background" gap of 13: PHP prints it, later in the list.
- `tests/divi-visual-builder.spec.ts`, the computed settings test: a builder page with a Slider and Pricing Tables (its builder
  data compared), projects and a menu made on both sites; 25 calls as the app posts them (jQuery's form encoding: the page's
  conditional tags and current page, the settings each field depends on), answers identical (ids numbered, the hosts, post dates
  and a password form's random id normalised; a part that differs is written to `tests/out/divi-vb-computed-<n>.json`).
  `tests/bina-modules.spec.ts`: `bina-case-column-background-1`.
- Not yet: the WP_Query object of a query with project categories (`tax_query`), the current category, the Blog's video / gallery posts and manual
  excerpts, the Post Slider's post content (content_source on / both), a slide's video file, the Woo modules' computed fields.
