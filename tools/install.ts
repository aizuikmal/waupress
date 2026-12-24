// Create a fresh local site, as WordPress's installer does: WP tables, the default options and content
// of a fresh install (schema/defaults.json: Hello world!, Sample Page, …) and the administrator.
//   npm run install-site [-- --url http://localhost:8084 --user admin --pass admin --title "WauPress Dev"]
// --no-test-user leaves out "resetme" (the test suite's subscriber): use it for a real site.
// Refuses when the site is already installed; --reset empties the tables first.
// Writes .wrangler/install.sql, loads it into the local D1 (wrangler dev uses the same store),
// and creates .dev.vars with a random AUTH_KEY if there is none. Restart `npm run dev` afterwards.
// OURS_DRIVER=sqlite installs into the Node.js adapter's SQLite file instead (DATABASE_URL, default file:./data/wp.db),
// and the AUTH_KEY goes into .env (tools/local-site.ts).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { INSTALLED_CHECK, install_sql } from './install-site';
import { DRIVER, exec_file, query } from './local-site';

const ROOT = new URL('..', import.meta.url).pathname;
const { values: a } = parseArgs({
	options: {
		url: { type: 'string', default: process.env.OURS_URL ?? 'http://localhost:8084' },
		user: { type: 'string', default: 'admin' },
		pass: { type: 'string', default: 'admin' },
		email: { type: 'string', default: 'admin@example.com' },
		title: { type: 'string', default: 'WauPress Dev' },
		reset: { type: 'boolean', default: false },
		'no-test-user': { type: 'boolean', default: false },
	},
});

const installed = (() => { try { return query(INSTALLED_CHECK).length > 0; } catch { return false; } })();
if (installed && !a.reset) {
	console.log('Already installed. Run with --reset to empty the tables and install again.');
	process.exit(1);
}
const sql = await install_sql({ url: a.url!, title: a.title!, user: a.user!, pass: a.pass!, email: a.email!, test_user: !a['no-test-user'], reset: a.reset });

mkdirSync(join(ROOT, '.wrangler'), { recursive: true });
const file = join(ROOT, '.wrangler/install.sql');
writeFileSync(file, sql);
exec_file(file);
// Local secret for cookies and nonces (production: `wrangler secret put AUTH_KEY`). Node reads .env, wrangler .dev.vars.
const vars = join(ROOT, DRIVER === 'sqlite' ? '.env' : '.dev.vars');
if (!existsSync(vars)) writeFileSync(vars, `AUTH_KEY='${randomBytes(32).toString('hex')}'\n`);
// Local email goes to Mailpit (started with the reference site, http://localhost:8025).
if (!readFileSync(vars, 'utf8').includes('MAILPIT_URL')) writeFileSync(vars, readFileSync(vars, 'utf8') + `MAILPIT_URL='${process.env.MAILPIT_URL ?? 'http://localhost:8025'}'\n`);
console.log(`installed: ${a.url} as ${a.user}`);
