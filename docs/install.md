# Installing WauPress

Two ways to try it: **(A) on your own machine**, which needs no Cloudflare account, and **(B) as a Worker on your
own Cloudflare account**. Both start from the same source zip (a GitHub release's "Source code (zip)", or a clone).

WauPress is early. What works today is listed in the README's Status table and, in more detail, in
[PROGRESS.md](../PROGRESS.md) and the checklist at https://886f39xfhu.publish.my. Known gaps are at the end of this page.

## What you need

- **Node.js 20 or newer** (tested on 24) and npm. The repo has no `.nvmrc`; any current LTS works.
- **`unzip`** on your PATH (the tooling unpacks WordPress's release zip and the Divi zip with it). macOS and Linux
  have it; on Windows use WSL.
- **Internet access** for the first setup: WordPress 7.2 is downloaded from wordpress.org (checked against the sha1
  in `upstream.lock`).
- For (B) only: **a Cloudflare account on the Workers Paid plan** (see "Plan and limits" below) and Wrangler logged in
  (`npx wrangler login`, once). Wrangler comes with `npm install`; no global install is needed.

## The source zip, and what is not in it

The zip holds the TypeScript server, the schema and the tooling. Three things are deliberately **not** in it and are
made on your machine:

| Not in the zip | Made by |
|---|---|
| `node_modules/` | `npm install` |
| `public/` (WordPress's own CSS, JS, images, fonts) | `npm run upstream fetch 7.2 && npm run upstream assets` |
| `vendor/` (the Divi theme) | `npm run upstream theme <your Divi zip>`, only if you have a Divi licence |

**Divi is never in the repo or the zip.** Divi is a commercial theme by Elegant Themes. WauPress ports Divi's server
side ("BINA"), but Divi's own files (its JS, CSS, images and the PHP the port reads as reference) come only from your
own licensed copy of `Divi.zip` (Divi 4.27.6 is the version tracked). Without it everything else works with the
default Ipsum block theme; Divi simply is not available.

---

## A. Run it locally

```sh
unzip waupress-<tag>.zip && cd waupress-<tag>
npm install
npm run upstream fetch 7.2 && npm run upstream assets   # WordPress 7.2's static files -> public/ (about 2,400 files, 116 MB)
```

**Optional, Divi:** put your own Divi zip anywhere (`vendor/Divi.zip` is the conventional place; `vendor/` is
gitignored) and unpack it:

```sh
mkdir -p vendor && cp ~/Downloads/Divi.zip vendor/Divi.zip
npm run upstream theme vendor/Divi.zip                  # -> vendor/themes/Divi/ and public/wp-content/themes/Divi/
```

Then create the local site and start it:

```sh
npm run install-site                                    # local D1: tables, default content, user admin / admin
npm run dev                                             # http://localhost:8084
```

`install-site` does what WordPress's installer does: it creates WordPress's tables (`schema/wp.sql`) in the local D1
database, adds the default options and content (Hello world!, Sample Page, a comment) and the administrator, and
writes a `.dev.vars` file with a random `AUTH_KEY` (the secret that signs login cookies and nonces). Everything is
stored under `.wrangler/` in the project folder; no Cloudflare account is touched. There is no web installer: this
command is the installer.

Open **http://localhost:8084/wp-login.php** and log in as **admin / admin**. The front page is
http://localhost:8084/ and the admin is http://localhost:8084/wp-admin/.

**On another port**, give the same URL to both commands (the site URL is stored in the database, as in WordPress):

```sh
npm run install-site -- --url http://localhost:8131
npx wrangler dev --port 8131
```

Other `install-site` options: `--user`, `--pass`, `--email`, `--title`, and `--reset` (empties the tables and installs
again; without it, a second run refuses with "Already installed").

**Trying Divi:** Appearance → Themes → Divi → Activate. Divi's onboarding page opens; the public site then renders
with Divi, and new posts and pages offer "Use Divi Builder".

Notes for local use:

- Email (lost password, new user, admin email change) is not sent anywhere unless a Mailpit is running on
  http://localhost:8025 (`install-site` points `MAILPIT_URL` in `.dev.vars` there). Without it those screens show
  WordPress's "the email could not be sent" message. Everything else is unaffected.
- Uploads go to a local R2 emulation, and server-side image work to wrangler's local Images emulation. That emulation
  cannot crop or flip; add `LOCAL_IMAGE_OPS=1` to `.dev.vars` and restart to have the image editor do those steps in JS.
- `npm run ref:up` and `npx playwright test` are for development (they need Docker and a PHP WordPress reference
  site); you do not need them to try WauPress.

---

## B. Host it on your own Cloudflare account

This is not a one-click deploy yet: you create the database and bucket, point `wrangler.jsonc` at them, deploy, set
one secret and load the first install into the database. About ten minutes.

Do steps A up to and including the asset step first (`npm install`, `upstream fetch`/`assets`, and Divi if you want
it): the deploy uploads `public/` as the Worker's static assets. You do not need the local site for (B).

### 1. Log in and create the database and the uploads bucket

```sh
npx wrangler login
npx wrangler d1 create waupress --location apac         # pick the region nearest your editors (see "Latency")
npx wrangler r2 bucket create waupress-uploads
```

`d1 create` prints the new database's `database_id` (a UUID). Copy it. If Wrangler offers to add the binding to
your config for you, say no and do step 2 by hand: the binding must go inside your own `env` block.

### 2. Add your own environment to `wrangler.jsonc`

`wrangler.jsonc` ships with Aizu's online copy as `env.dev` (the author's account id and database). Leave it alone and add
your own environment next to it, here called `mine`. Bindings are not inherited by environments in Wrangler, so the
block repeats all of them:

```jsonc
  "env": {
    "mine": {
      "name": "waupress",
      // "account_id": "<your account id>",   // only needed if your login has several accounts
      "placement": { "mode": "targeted", "region": "aws:ap-southeast-1" },  // next to an APAC database; see "Latency"
      "d1_databases": [
        { "binding": "DB", "database_name": "waupress", "database_id": "<the id from d1 create>" }
      ],
      "r2_buckets": [
        { "binding": "UPLOADS", "bucket_name": "waupress-uploads" }
      ],
      "images": { "binding": "IMAGES" }
    },
    "dev": {
      ...                                     // Aizu's, unchanged
    }
  }
```

Keep the binding names (`DB`, `UPLOADS`, `IMAGES`) exactly as shown; the code reads them by those names. The
database and bucket names are yours to choose, as long as they match what you created. `assets`, `main`,
`compatibility_date` and `compatibility_flags` come from the top level and need no copy.

Check it without uploading anything:

```sh
npx wrangler deploy --dry-run --env mine
```

It should list `env.DB`, `env.UPLOADS`, `env.IMAGES` and `env.ASSETS` and about 3,400 asset files.

### 3. Deploy and set the secret

```sh
npx wrangler deploy --env mine
openssl rand -hex 32 | npx wrangler secret put AUTH_KEY --env mine
```

The deploy prints the Worker's address, `https://waupress.<your-subdomain>.workers.dev`. Note it for the next step.
`AUTH_KEY` is the only required secret: it signs login cookies, nonces and reset keys, and logins fail without it.
Keep it stable; changing it logs everyone out. No other secrets or vars are needed in production (`MAILPIT_URL`,
`LOCAL_IMAGE_OPS` and `BRAND_THEME` are local-development switches).

### 4. Load the first install into the remote database

`npm run install-site` only writes to the local database, but it leaves the SQL it ran in `.wrangler/install.sql`.
Generate that file for your Worker's address (into a throwaway local store, so your local site is not touched), then
run it against the remote database:

```sh
INSTALL_PERSIST_TO=.wrangler/remote-seed npm run install-site -- \
  --url https://waupress.<your-subdomain>.workers.dev \
  --user admin --pass '<a strong password>' --email you@example.com --title "My WauPress" --no-test-user

npx wrangler d1 execute waupress --remote --env mine --file .wrangler/install.sql
```

The file creates WordPress's tables (`schema/wp.sql`, all `IF NOT EXISTS`), the default options and content, and the
users. Run it **once** on an empty database; a second run fails on duplicate rows.

`--no-test-user` leaves out the subscriber `resetme` (known password `resetme-Pass-1`) that the test suite uses;
without it, delete that user under Users before the site is public.

### 5. Log in

Open `https://waupress.<your-subdomain>.workers.dev/wp-login.php` and log in with the user and password you gave in
step 4. If you set up Divi, activate it under Appearance → Themes.

A custom domain: add it to the Worker in the Cloudflare dashboard (Workers → your Worker → Settings → Domains), then
change Settings → General → "WordPress Address" and "Site Address" to the new URL (or seed with that URL in step 4).

### Cloudflare Images

`images` binds Cloudflare Images, which WauPress uses for server-side image work: sub-sizes for uploads the browser
did not resize, and the image editor (crop, rotate, flip, scale). The binding needs Images to be available on your
account (Dashboard → Images); check its free allowance and pricing there. Uploading itself does not depend on it: the
media screens resize most images in the browser and store the files in R2. Without Images, the image editor and
server-side sub-sizes fail.

### Plan and limits

- **Workers Paid plan.** The Worker bundle is about 21.6 MB, 3.3 MB gzipped (WordPress's registries and Divi's port
  ship as JSON inside it). The Free plan's limit is 3 MB gzipped, so the deploy is refused there; Paid allows 10 MB.
  A WordPress page also uses more CPU per request than the Free plan's 10 ms.
- Static assets: about 3,400 files with Divi (2,400 without), well within the 20,000-file limit; no file is over 25 MB.
- D1: one database, up to 10 GB on Paid.

### Latency and placement

A WordPress page makes many database queries one after another, so the distance between the Worker and the D1
database matters more than the distance to the visitor.

- Create the database near your editors with `--location` (`wnam`, `enam`, `weur`, `eeur`, `apac`, `oc`). The
  location cannot be changed later.
- Run the Worker next to it. The example above pins it to Singapore (`aws:ap-southeast-1`) for an `apac` database,
  as Aizu's online copy does. For a database elsewhere pick a matching region, or use
  `"placement": { "mode": "smart" }` and let Cloudflare move it after it has seen some traffic.
  Without placement a page runs at whichever edge the visitor lands on and every query crosses the world.
- Even placed well, pages take a few seconds today (2.7 to 3.7 s on the online dev copy). There is no page cache yet.

### Updating later

1. Download the new zip and unzip it to a new folder.
2. Copy your `env.mine` block into its `wrangler.jsonc` (and `vendor/Divi.zip` if you use Divi).
3. In the new folder:

   ```sh
   npm install
   npm run upstream fetch 7.2 && npm run upstream assets   # use the version in upstream.lock if it changed
   npm run upstream theme vendor/Divi.zip                  # if you use Divi
   npx wrangler d1 execute waupress --remote --env mine --file schema/wp.sql   # new tables/indexes, if any; safe to re-run
   npx wrangler deploy --env mine
   ```

Your content stays in D1 and R2; the secret stays on the Worker. Check the release notes for anything beyond this.

---

## Known gaps

- **No production email.** Mail goes only to a local Mailpit. On Cloudflare, lost-password, new-user and
  notification emails are not sent and their screens say so. Reset a password with Users → Edit User instead.
- **No web installer**: the site is created by `npm run install-site` (step A, or step 4 above).
- Plugins are not supported; themes are the bundled block themes and Divi from your zip.
- Divi is in progress: the public site, its admin screens, Menus, Widgets, the Customizer, most BINA modules, the
  Visual Builder, the backend builder and Theme Builder header/footer templates work. Not yet: a few modules (Audio,
  Gallery, Video, Video Slider, Signup, Post Slider, Fullwidth Portfolio), body layouts and template conditions in
  the Theme Builder, and module settings outside the tested cases (these stop with "not ported yet" rather than
  render wrongly). Details in [PROGRESS.md](../PROGRESS.md).
- Not yet: feeds, application passwords, EXIF metadata, audio/video players, scheduled Customizer changesets.
  The LATER line of [PROGRESS.md](../PROGRESS.md) has the full list.
