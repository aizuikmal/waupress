# WauPress

**WordPress, rebuilt in TypeScript for Cloudflare Workers. Same screens, same clicks, no PHP.**

WauPress serves WordPress's own admin CSS and JavaScript unchanged and replaces only the PHP server
underneath with TypeScript running on Cloudflare Workers and D1. Editors get the screens they already
know; site owners get a serverless site with WordPress's data model, so a real WordPress database
imports by copying rows.

Every screen is checked side by side against a real PHP WordPress of the same version: the same steps
run on both, and the screenshots are compared pixel by pixel. Most screens match at **0.00%** difference.

| Log in | Dashboard |
|---|---|
| ![The login screen](docs/login.png) | ![The dashboard](docs/dashboard.png) |

![The block editor](docs/editor.png)

## Status

Early, and built one feature at a time. Tracking WordPress **7.2**.

| | Feature | |
|---|---|---|
| ✅ | Login: log in/out, lost and reset password, registration, admin email check, session-expired dialog | 26 screens at 0.00% |
| ✅ | Admin shell: toolbar, admin menu, Help, Screen Options, dashboard and its widgets, Quick Draft | 11 screens at 0.00–0.01% |
| ✅ | Posts list: views, search, filters, sorting, paging, Screen Options, trash/restore/delete, Undo, Quick Edit, Bulk Edit | 29 screens at 0.00–0.03% |
| ✅ | Block editor: new and existing posts, typing, inserter, save draft, publish, update, categories and tags, List View, preferences, code editor, move to trash; the REST API behind it | 20 screens at 0.00–0.03% |
| ✅ | Front end: the Ipsum block theme's home, posts, pages, archives, search, 404, password form, comments and the comment form, toolbar, draft preview, canonical redirects; HTML byte-identical on every page type | 21 screens at 0.00–0.08% |
| ✅ | Media: Library grid and list, uploads (in-browser resizing and server-side through Cloudflare Images), attachment details, Edit Media, the image editor, the editor's media modal and featured image, images on the public site | 31 screens at 0.00–0.31% |
| ✅ | Pages (the page tree, Quick and Bulk Edit of parent, order and template, the editor's parent), Categories and Tags (add without reload, Quick Edit, Edit Category/Tag, delete, bulk delete) | 42 screens at 0.00–0.10% |
| ✅ | Users (list, roles, delete with reassign, Add User, Profile, Edit User, email change confirmation) and Settings (General, Writing, Reading, Discussion, Media, Permalinks, Privacy, All Settings, Site Icon), with their effects on the site | 54 screens at 0.00–0.19% |
| ✅ | Site Editor, Themes, Customizer | Themes, theme.json engine, Site Editor, Customizer (block theme): 32 screens 0.00–0.05% |
| 🔄 | BINA, the page builder theme: its public site (blog, posts, pages, archives, search, 404, comments), fonts and CSS; wp-admin with BINA, Menus, Widgets and the Customizer (live preview and publish); the builder's modules on the site (sections, rows, specialty sections and 48 module files, responsive and hover values, presets); Theme Options, Role Editor, Projects, the Library and saved layouts; the Visual Builder (open, edit, save), the backend builder in the post editor and the classic editor, the Theme Builder (templates, header templates on the site, header layouts in the Visual Builder). Not yet: body/footer layouts and template conditions in the Theme Builder, the Email Optin (Signup) module, module settings outside the cases tested so far (they stop with "not ported yet" rather than render wrongly), WooCommerce | Pages and admin screens HTML-identical to the original theme 4.27.6, screens at 0.00–0.09% |

The full checklist (every WordPress page, interaction and function, ticked as they land):
**https://886f39xfhu.publish.my**. Live notes: [PROGRESS.md](PROGRESS.md).

## How it works

- **WordPress's front end, a new server.** The admin's CSS/JS/images come straight from the pinned
  WordPress release. Only the server is new: [Hono](https://hono.dev) on Workers, D1 for the database.
- **Same name, same place.** `wp-admin/edit.php` lives in `src/wp-admin/edit.ts`; ported functions keep
  their WordPress names and carry a `// @ports <file> <function> <version>` tag.
- **Follows upstream.** `npm run upstream diff 7.2 7.2.1` lists which of our functions a new WordPress
  release changed, so security fixes and features can be carried over.
- **WordPress's data.** D1 holds WordPress's own tables and columns; passwords, cookies, nonces, reset
  keys and serialized options are byte-compatible with PHP WordPress.

## Try it

```sh
npx waupress my-site
```

One command, Node.js 22.5 or newer. It asks where the site runs (a Node.js server, or Cloudflare Workers
with D1 and R2), the site's title and its administrator, then fetches the 7.2 core files, creates the
database and the first user, and prints where to log in. Every question is also a flag (`--yes` takes the
defaults). Step by step, with screenshots: **https://waupress.com/install**. The manual route, for a clone:
[docs/install.md](docs/install.md).

## Develop it

```sh
npm install
npm run upstream fetch 7.2 && npm run upstream assets   # WordPress's static files -> public/
unzip -q -o themes/bina.zip -d public/wp-content/themes  # the BINA theme's files
npm run install-site                                    # local D1 with a fresh install, admin / admin
npm run dev                                             # http://localhost:8084
npm run ref:up                                          # optional: PHP WordPress 7.2 on :8081 for the tests
npx playwright test                                     # side-by-side checks
```

**Online dev copy:** https://waupress-dev.aizu-ikmal.workers.dev (`npx wrangler deploy --env dev`, its own D1
`waupress-dev` and R2 `waupress-dev-uploads` on Aizu's account; the Worker is pinned to Singapore, next to the database).
Its content was copied once from the local site, with the site URL rewritten (serialized values included) and
random passwords.

Contributing, by people or LLMs: start with [AGENTS.md](AGENTS.md), the one-page rulebook.

## Author

Built by **[Aizu Ikmal Ahmad](https://github.com/aizuikmal)** · [aizu.my](https://aizu.my)

## Licence

GPL-2.0-or-later, see [LICENSE](LICENSE). WauPress ports logic from WordPress
(© the WordPress contributors, GPL-2.0-or-later) and serves WordPress's own static files under their
original licences. WauPress is not affiliated with or endorsed by the WordPress Foundation.
