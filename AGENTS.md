# Working on WauPress

WauPress is a WordPress-compatible CMS in TypeScript for Cloudflare Workers + D1. The goal is the
**same user experience and interaction** as PHP WordPress, not the same code or bytes.
Read this page before changing anything. It is the whole rulebook.

## The rules

1. **Original front end, new server.** WordPress's own CSS, JS and images are served unchanged from
   the pinned release (`upstream.lock` → `public/`). Never edit or fork them. We only write the server.
2. **Same name, same place.** Code that replaces `wp-admin/edit.php` lives in `src/wp-admin/edit.ts`;
   `wp-includes/user.php` → `src/wp-includes/user.ts`. A ported function keeps its WordPress name
   (`wp_check_password`, not `checkPassword`) and carries a tag on the line above:
   `// @ports wp-includes/pluggable.php wp_check_password 7.2`
   That tag is how `npm run upstream diff` finds our code when WordPress changes.
3. **Port only what a feature needs.** No speculative ports, no hook system until a feature needs one.
4. **WordPress's data model.** D1 holds WP's own tables and columns (`schema/wp.sql`). Store data the
   way WordPress stores it (serialized options, `wp_usermeta`, …) so real sites import by copying rows.
5. **Boring code.** Plain functions, template literals, short files. No classes unless WP has one,
   no framework beyond Hono. A newcomer (or an LLM) should follow any file top to bottom.
6. **Proof = what the user sees.** Each feature has a Playwright spec in `tests/` that runs the same
   flow on the reference PHP site and on ours and compares screenshots (`tests/compare.ts`).
7. **Third-party files: only the one theme, branded, in one zip.** WordPress's own files come from
   wordpress.org at setup (`npm run upstream`). The theme behind BINA (Divi, GPL v2) ships as
   `themes/bina.zip`: its served files (no PHP), already branded, with its licence and credits kept
   as they are. Rebuild it with `npm run upstream theme-pack vendor/Divi.zip` only when the theme
   version changes. Its PHP, the porting reference, stays out of the repo (`vendor/`, gitignored).

## Building a feature

One feature at a time, in three commits:

1. **Screen**: the page renders like the reference (same markup, same WP CSS/JS), sample data allowed.
2. **Mechanism**: forms, REST and ajax calls work against D1.
3. **Check**: `tests/<feature>.spec.ts` passes against the reference.

Then tick it in `PROGRESS.md`, mark its rows in `tools/todo-list.txt` (x done, ~ partly) and run
`npm run todo`. The TODO page lists every module, page, interaction and function of WordPress;
functions tick themselves from the `@ports` tags.

## Running

```sh
npm install
npm run upstream fetch 7.2 && npm run upstream assets   # WordPress's static files -> public/
npm run upstream theme vendor/Divi.zip                  # your own Divi zip -> vendor/themes/Divi (the PHP reference) + public/
npm run install-site                                    # local D1: tables, options, admin/admin
npm run dev                                             # ours:      http://localhost:8084
# Email from both sites lands in Mailpit (http://localhost:8025, started by ref:up; ours via MAILPIT_URL in .dev.vars)
# Uploads live in local R2; image work uses the local Images emulator. Set LOCAL_IMAGE_OPS=1 in .dev.vars so crop and flip work locally
npm run ref:up                                          # reference: http://localhost:8081 (Docker)
npm test                                                # side-by-side specs
```

`npm test` first resets **both local** sites to the same data (tests/global-setup.ts: the reference is
reinstalled with fixture posts, then copied into our D1 by tools/clone-ref.ts). `SKIP_RESET=1` skips it.

## Following WordPress releases

```sh
npm run upstream fetch 7.2.1
npm run upstream diff 7.2 7.2.1    # writes UPSTREAM-7.2.1.md: our functions to update, new ones, assets
npm run upstream lock 7.2.1 && npm run upstream assets
```

Work through `UPSTREAM-<ver>.md`, bump the image tag in `reference/compose.yml`, then
`npm run upstream registry` (WordPress's registered scripts and styles → `src/wp-includes/script-loader.json`),
`npm run upstream editor` (the block editor's settings, block types, theme fonts and the REST responses that
come from registries and theme files → `src/wp-includes/block-editor.json`, `src/wp-includes/rest-api/registered.json`;
run it again after switching the reference's theme), `npm run upstream frontend` (the public site's theme-made styles,
block assets and global settings → `src/wp-includes/front-end.json`; also after a theme switch) and `npm test`.

The REST API (`src/wp-includes/rest-api/`) answers from the endpoint files first and falls back to
`registered.json`. A route WordPress has but we don't answer yet returns `waupress_not_implemented` (501).

Porting a public page: `npx tsx tools/htmldiff.ts <path> [--login]` shows where our HTML differs from the reference's.

Porting a wp-admin screen: with the cookie `waupress_queue=1`, reference pages end with an HTML comment
listing the scripts and styles they enqueue, in order (`reference/queue-dump.php`).

## Layout

| Path | What |
|---|---|
| `src/index.ts` | Worker entry and routes |
| `src/brand.ts` | Product name. Forks rename here. Never use "WordPress" as a product name |
| `src/wp-login.ts`, `src/wp-admin/`, `src/wp-includes/` | Ports, mirroring WordPress's files |
| `schema/wp.sql` | WP tables in SQLite form |
| `tools/upstream.ts`, `tools/install.ts` | Release sync, local install |
| `reference/` | Docker PHP WordPress used as the reference |
| `tests/` | Side-by-side specs; output in `tests/out/` |
