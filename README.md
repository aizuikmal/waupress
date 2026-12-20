# WauPress

A WordPress-compatible CMS written in TypeScript that runs on Cloudflare Workers with D1. No PHP.

Editors get the screens and interactions they already know: WauPress serves WordPress's own admin
CSS and JavaScript unchanged and replaces only the PHP server underneath. Each feature is checked
side by side against a real PHP WordPress of the same version.

**Status:** early. Built one feature at a time; see [PROGRESS.md](PROGRESS.md).

- Contributing (people and LLMs): [AGENTS.md](AGENTS.md)
- Upstream version followed: [upstream.lock](upstream.lock)

## Licence

GPL-2.0-or-later, see [LICENSE](LICENSE). WauPress ports logic from WordPress
(© the WordPress contributors, GPL-2.0-or-later) and serves WordPress's own static files under their
original licences. WauPress is not affiliated with or endorsed by the WordPress Foundation.
