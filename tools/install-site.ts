// A fresh site's first install, as WordPress's installer makes it: WP tables, the default options and content of a fresh
// install (schema/defaults.json: Hello world!, Sample Page, …) and the administrator. Returns the SQL; the caller runs
// it on its database (tools/install.ts: the local D1 or SQLite file; tools/setup.ts: also a remote D1).
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { wp_hash_password } from '../src/wp-includes/pluggable';
import { new_user_meta } from '../src/wp-includes/user';

const ROOT = new URL('..', import.meta.url).pathname;
const TABLES = ['options', 'users', 'usermeta', 'posts', 'postmeta', 'comments', 'commentmeta', 'terms', 'termmeta', 'term_taxonomy', 'term_relationships', 'links'];

export type Site = {
	url: string; title: string; user: string; pass: string; email: string;
	test_user?: boolean; // "resetme", the test suite's subscriber (as in reference/install.sh)
	reset?: boolean; // empty the tables first
};

// Is a site already there? (The query answers rows for a SELECT.)
export const INSTALLED_CHECK = "SELECT option_value FROM wp_options WHERE option_name = 'siteurl'";

export async function install_sql(site: Site): Promise<string> {
	const q = (v: string | number) => (typeof v === 'number' ? String(v) : `'${v.replace(/'/g, "''")}'`);
	const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
	const defaults = JSON.parse(readFileSync(join(ROOT, 'schema/defaults.json'), 'utf8')
		.replaceAll('{{siteurl}}', site.url).replaceAll('{{now}}', now).replaceAll('{{now_gmt}}', now)) as Record<string, Record<string, string>[]>;

	// The site's own options on top of WordPress's defaults.
	const options: Record<string, string> = {
		...Object.fromEntries(defaults.options.map(o => [o.option_name, o.option_value])),
		siteurl: site.url, home: site.url, blogname: site.title, admin_email: site.email, user_count: site.test_user ? '2' : '1',
		admin_email_lifespan: String(Math.floor(Date.now() / 1000) + 6 * 30 * 86400), // next admin email check
		wp_random_base: randomBytes(16).toString('hex'),
	};
	const autoload = Object.fromEntries(defaults.options.map(o => [o.option_name, o.autoload]));
	const insert = (table: string, row: Record<string, string>) =>
		`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.values(row).map(v => q(v ?? '')).join(', ')});`;

	const users = [
		{ id: 1, login: site.user, pass: site.pass, email: site.email, role: 'administrator', extra: { dismissed_wp_pointers: '', show_welcome_panel: '1' } },
		{ id: 2, login: 'resetme', pass: 'resetme-Pass-1', email: 'resetme@example.com', role: 'subscriber', extra: {} },
	].filter(u => site.test_user || u.login !== 'resetme');

	return [
		readFileSync(join(ROOT, 'schema/wp.sql'), 'utf8'),
		...(site.reset ? TABLES.map(t => `DELETE FROM wp_${t};`) : []),
		...Object.entries(options).map(([k, v]) => insert('wp_options', { option_name: k, option_value: v, autoload: autoload[k] ?? 'auto' })),
		...['posts', 'postmeta', 'comments', 'terms', 'term_taxonomy', 'term_relationships'].flatMap(t => defaults[t].map(row => insert(`wp_${t}`, row))),
		...(await Promise.all(users.map(async u => [
			`INSERT INTO wp_users (ID, user_login, user_pass, user_nicename, user_email, user_registered, display_name)
			 VALUES (${u.id}, ${q(u.login)}, ${q(await wp_hash_password(u.pass))}, ${q(u.login)}, ${q(u.email)}, ${q(now)}, ${q(u.login)});`,
			...Object.entries({ ...new_user_meta(u.login, u.role), ...u.extra })
				.map(([k, v]) => `INSERT INTO wp_usermeta (user_id, meta_key, meta_value) VALUES (${u.id}, ${q(k)}, ${q(v)});`),
		]))).flat(),
	].join('\n');
}
