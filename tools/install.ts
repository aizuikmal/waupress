// Create a fresh local site: WP tables + core options + one administrator.
//   npm run install-site [-- --url http://localhost:8084 --user admin --pass admin --title "WauPress Dev"]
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
		url: { type: 'string', default: 'http://localhost:8084' },
		user: { type: 'string', default: 'admin' },
		pass: { type: 'string', default: 'admin' },
		email: { type: 'string', default: 'admin@example.com' },
		title: { type: 'string', default: 'WauPress Dev' },
	},
});

const q = (v: string | number) => (typeof v === 'number' ? String(v) : `'${v.replace(/'/g, "''")}'`);
const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

// The options a fresh install needs so far. Features add theirs as they come.
const options: Record<string, string> = {
	siteurl: a.url!, home: a.url!, blogname: a.title!, blogdescription: '',
	admin_email: a.email!, users_can_register: '0', WPLANG: '', default_role: 'subscriber',
	date_format: 'F j, Y', time_format: 'g:i a', start_of_week: '1', timezone_string: '', gmt_offset: '0',
	permalink_structure: '/%year%/%monthnum%/%day%/%postname%/', blog_charset: 'UTF-8',
	template: 'twentytwentyfive', stylesheet: 'twentytwentyfive',
	admin_email_lifespan: String(Math.floor(Date.now() / 1000) + 6 * 30 * 86400), // next admin email check
};

// Users: the administrator, and "resetme" for the password-reset tests (as in reference/install.sh).
const users = [
	{ id: 1, login: a.user!, pass: a.pass!, email: a.email!, role: 'administrator', extra: { dismissed_wp_pointers: '', show_welcome_panel: '1' } },
	{ id: 2, login: 'resetme', pass: 'resetme-Pass-1', email: 'resetme@example.com', role: 'subscriber', extra: {} },
];

const sql = [
	readFileSync(join(ROOT, 'schema/wp.sql'), 'utf8'),
	'DELETE FROM wp_options; DELETE FROM wp_users; DELETE FROM wp_usermeta;',
	...Object.entries(options).map(([k, v]) => `INSERT INTO wp_options (option_name, option_value) VALUES (${q(k)}, ${q(v)});`),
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
execFileSync('npx', ['wrangler', 'd1', 'execute', 'waupress', '--local', '--file', file], { cwd: ROOT, stdio: 'inherit' });
// Local secret for cookies and nonces (production: `wrangler secret put AUTH_KEY`).
const vars = join(ROOT, '.dev.vars');
if (!existsSync(vars)) writeFileSync(vars, `AUTH_KEY='${randomBytes(32).toString('hex')}'\n`);
// Local email goes to Mailpit (started with the reference site, http://localhost:8025).
if (!readFileSync(vars, 'utf8').includes('MAILPIT_URL')) writeFileSync(vars, readFileSync(vars, 'utf8') + "MAILPIT_URL='http://localhost:8025'\n");
console.log(`installed: ${a.url} as ${a.user}`);
