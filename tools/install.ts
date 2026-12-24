// Create a fresh local site, as WordPress's installer does: WP tables, the default options and content
// of a fresh install (schema/defaults.json: Hello world!, Sample Page, …) and the administrator.
//   npm run install-site [-- --url http://localhost:8084 --user admin --pass admin --title "WauPress Dev"]
// --no-test-user leaves out "resetme" (the test suite's subscriber): use it for a real site.
// Refuses when the site is already installed; --reset empties the tables first.
// Writes .wrangler/install.sql, loads it into the local D1 (wrangler dev uses the same store),
// and creates .dev.vars with a random AUTH_KEY if there is none. Restart `npm run dev` afterwards.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { wp_hash_password } from '../src/wp-includes/pluggable';
import { new_user_meta } from '../src/wp-includes/user';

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
// INSTALL_PERSIST_TO=<dir> installs into another local store (e.g. to try the installer).
const persist = process.env.INSTALL_PERSIST_TO ? ['--persist-to', process.env.INSTALL_PERSIST_TO] : [];
const d1 = (args: string[]) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'waupress', '--local', ...persist, ...args], { cwd: ROOT, encoding: 'utf8' });

const q = (v: string | number) => (typeof v === 'number' ? String(v) : `'${v.replace(/'/g, "''")}'`);
const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

const defaults = JSON.parse(readFileSync(join(ROOT, 'schema/defaults.json'), 'utf8')
	.replaceAll('{{siteurl}}', a.url!).replaceAll('{{now}}', now).replaceAll('{{now_gmt}}', now)) as Record<string, Record<string, string>[]>;

// The site's own options on top of WordPress's defaults.
const options: Record<string, string> = {
	...Object.fromEntries(defaults.options.map(o => [o.option_name, o.option_value])),
	siteurl: a.url!, home: a.url!, blogname: a.title!, admin_email: a.email!, user_count: a['no-test-user'] ? '1' : '2',
	admin_email_lifespan: String(Math.floor(Date.now() / 1000) + 6 * 30 * 86400), // next admin email check
	wp_random_base: randomBytes(16).toString('hex'),
};
const autoload = Object.fromEntries(defaults.options.map(o => [o.option_name, o.autoload]));
const insert = (table: string, row: Record<string, string>) =>
	`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.values(row).map(v => q(v ?? '')).join(', ')});`;

// Users: the administrator, and "resetme" for the password-reset tests (as in reference/install.sh) unless --no-test-user.
const users = [
	{ id: 1, login: a.user!, pass: a.pass!, email: a.email!, role: 'administrator', extra: { dismissed_wp_pointers: '', show_welcome_panel: '1' } },
	{ id: 2, login: 'resetme', pass: 'resetme-Pass-1', email: 'resetme@example.com', role: 'subscriber', extra: {} },
].filter(u => !(a['no-test-user'] && u.login === 'resetme'));

const installed = (() => { try { return d1(['--command', "SELECT option_value FROM wp_options WHERE option_name = 'siteurl'"]).includes('option_value'); } catch { return false; } })();
if (installed && !a.reset) {
	console.log('Already installed. Run with --reset to empty the tables and install again.');
	process.exit(1);
}
const TABLES = ['options', 'users', 'usermeta', 'posts', 'postmeta', 'comments', 'commentmeta', 'terms', 'termmeta', 'term_taxonomy', 'term_relationships', 'links'];

const sql = [
	readFileSync(join(ROOT, 'schema/wp.sql'), 'utf8'),
	...(a.reset ? TABLES.map(t => `DELETE FROM wp_${t};`) : []),
	...Object.entries(options).map(([k, v]) => insert('wp_options', { option_name: k, option_value: v, autoload: autoload[k] ?? 'auto' })),
	...['posts', 'postmeta', 'comments', 'terms', 'term_taxonomy', 'term_relationships'].flatMap(t => defaults[t].map(row => insert(`wp_${t}`, row))),
	...(await Promise.all(users.map(async u => [
		`INSERT INTO wp_users (ID, user_login, user_pass, user_nicename, user_email, user_registered, display_name)
		 VALUES (${u.id}, ${q(u.login)}, ${q(await wp_hash_password(u.pass))}, ${q(u.login)}, ${q(u.email)}, ${q(now)}, ${q(u.login)});`,
		...Object.entries({ ...new_user_meta(u.login, u.role), ...u.extra })
			.map(([k, v]) => `INSERT INTO wp_usermeta (user_id, meta_key, meta_value) VALUES (${u.id}, ${q(k)}, ${q(v)});`),
	]))).flat(),
].join('\n');

mkdirSync(join(ROOT, '.wrangler'), { recursive: true });
const file = join(ROOT, '.wrangler/install.sql');
writeFileSync(file, sql);
console.log(d1(['--file', file]).split('\n').slice(-3).join('\n'));
// Local secret for cookies and nonces (production: `wrangler secret put AUTH_KEY`).
const vars = join(ROOT, '.dev.vars');
if (!existsSync(vars)) writeFileSync(vars, `AUTH_KEY='${randomBytes(32).toString('hex')}'\n`);
// Local email goes to Mailpit (started with the reference site, http://localhost:8025).
if (!readFileSync(vars, 'utf8').includes('MAILPIT_URL')) writeFileSync(vars, readFileSync(vars, 'utf8') + `MAILPIT_URL='${process.env.MAILPIT_URL ?? 'http://localhost:8025'}'\n`);
console.log(`installed: ${a.url} as ${a.user}`);
