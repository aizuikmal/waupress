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
