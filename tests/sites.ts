// Test helpers that reach behind the UI of either site: options, SQL, and the emails in Mailpit.
import { execFileSync } from 'node:child_process';
import { REF } from './compare';
import { query } from '../tools/local-site';
import './keep-alive'; // fetch() without kept-alive sockets (tests/keep-alive.ts)

const MAILPIT = process.env.MAILPIT_URL ?? 'http://localhost:8025';

// wp-cli on the reference site.
export const wpcli = (...args: string[]) => execFileSync('docker',
	['compose', '-f', 'reference/compose.yml', 'run', '--rm', '-T', 'cli', 'wp', ...args],
	{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

// SQL on our local database (D1, or the SQLite file with OURS_DRIVER=sqlite).
export const d1 = (sql: string) => query(sql);

// Same SQL on either site (WordPress table names, so it reads the same).
export function sql(base: string, query: string): void {
	if (base === REF) wpcli('eval', `global $wpdb; $wpdb->query('${query.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}');`); // single-quoted: no $ expansion
	else d1(query);
}

// A test's posts numbered in pages (htmldiff --ids) are better given ids no other number there has (a size, a colour's
// channel): the next post id moved to `first` on a site, and put back afterwards (once the test's posts after `max` are gone).
// Returns what restore_post_ids needs: the next id as it was (the reference's AUTO_INCREMENT, MariaDB's information_schema;
// ours' sequence), so both sites keep giving the same ids afterwards.
export function bump_post_ids(base: string, first: number): number {
	const seq = base === REF
		? Number(wpcli('eval', `global $wpdb; echo (int) $wpdb->get_var("SELECT AUTO_INCREMENT FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '{$wpdb->posts}'");`))
		: Number(d1("SELECT seq FROM sqlite_sequence WHERE name = 'wp_posts'")[0]?.seq ?? 0);
	sql(base, base === REF ? `ALTER TABLE wp_posts AUTO_INCREMENT = ${first}` : `UPDATE sqlite_sequence SET seq = ${first - 1} WHERE name = 'wp_posts'`);
	return seq;
}
export function restore_post_ids(base: string, max: number, seq: number): void {
	sql(base, base === REF ? `ALTER TABLE wp_posts AUTO_INCREMENT = ${Math.max(seq, max + 1)}` : `UPDATE sqlite_sequence SET seq = ${seq} WHERE name = 'wp_posts'`);
}

export function setOption(base: string, name: string, value: string): void {
	if (base === REF) wpcli('option', 'update', name, value);
	else d1(`UPDATE wp_options SET option_value = '${value}' WHERE option_name = '${name}'`);
}

// An option's stored value as it is (serialized), to put back later with putRawOption; null when there is none.
export function getRawOption(base: string, name: string): string | null {
	if (base === REF) {
		const out = wpcli('eval', `global $wpdb; $v = $wpdb->get_var($wpdb->prepare("SELECT option_value FROM $wpdb->options WHERE option_name = %s", '${name}')); echo json_encode($v);`);
		return JSON.parse(out) as string | null;
	}
	const row = d1(`SELECT option_value FROM wp_options WHERE option_name = '${name}'`)[0];
	return row ? String(row.option_value) : null;
}
export function putRawOption(base: string, name: string, raw: string): void {
	if (base === REF) {
		wpcli('eval', `global $wpdb; $wpdb->update($wpdb->options, ['option_value' => base64_decode('${Buffer.from(raw).toString('base64')}')], ['option_name' => '${name}']); wp_cache_flush();`);
		return;
	}
	d1(`UPDATE wp_options SET option_value = '${raw.replace(/'/g, "''")}' WHERE option_name = '${name}'`);
}

export function getOption(base: string, name: string): string {
	if (base === REF) return wpcli('option', 'get', name);
	return String(d1(`SELECT option_value FROM wp_options WHERE option_name = '${name}'`)[0]?.option_value ?? '');
}

type Mail = { Subject: string; Text: string; To: { Address: string }[] };

// The newest email to `to`, sent after `since`, whose text contains `has` (a site URL or a username).
// Waits up to 5 s for it to arrive.
export async function lastMail(to: string, has: string, since: Date): Promise<Mail> {
	for (let i = 0; i < 25; i++) {
		const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}&limit=20`)).json() as { messages: { ID: string; Created: string }[] };
		for (const m of list.messages.filter(m => new Date(m.Created).getTime() >= since.getTime() - 1000)) {
			const mail = await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json() as Mail;
			if (mail.Text.includes(has)) return mail;
		}
		await new Promise(r => setTimeout(r, 200));
	}
	throw new Error(`no mail to ${to} containing ${has}`);
}

export const mailLink = (mail: Mail) => mail.Text.match(/http\S+action=rp\S*/)![0];

// An email as the user reads it, with what differs per site taken out (host, key, IP, trailing newlines).
export const normalizeMail = (m: Mail, base: string) => ({
	subject: m.Subject,
	text: m.Text.replaceAll(base, 'SITE').replace(/key=\w+/g, 'key=KEY').replace(/IP address [\d.:a-f]+\./, 'IP address IP.').trimEnd(),
});

// Set a usermeta value on either site. `json` is the value as JSON (arrays/objects stored the WordPress way).
export function setUserMeta(base: string, user_id: number, key: string, json: unknown): void {
	if (base === REF) { wpcli('eval', `update_user_meta(${user_id}, '${key}', json_decode('${JSON.stringify(json).replace(/'/g, "\\'")}', true));`); return; }
	const value = typeof json === 'string' || typeof json === 'number' ? String(json) : phpSerialize(json);
	d1(`INSERT INTO wp_usermeta (user_id, meta_key, meta_value) SELECT ${user_id}, '${key}', '' WHERE NOT EXISTS (SELECT 1 FROM wp_usermeta WHERE user_id = ${user_id} AND meta_key = '${key}')`);
	d1(`UPDATE wp_usermeta SET meta_value = '${value.replace(/'/g, "''")}' WHERE user_id = ${user_id} AND meta_key = '${key}'`);
}
const phpSerialize = (v: unknown): string => Array.isArray(v)
	? `a:${v.length}:{${v.map((x, i) => `i:${i};${phpSerialize(x)}`).join('')}}`
	: typeof v === 'object' && v ? `a:${Object.keys(v).length}:{${Object.entries(v).map(([k, x]) => `s:${Buffer.byteLength(k)}:"${k}";${phpSerialize(x)}`).join('')}}`
		: typeof v === 'number' ? `i:${v};` : typeof v === 'boolean' ? `b:${v ? 1 : 0};` : `s:${Buffer.byteLength(String(v))}:"${v}";`;

// The admin's dashboard as on a fresh install: no closed, hidden or moved boxes, Welcome shown, menu open.
export function resetDashboard(base: string): void {
	setUserMeta(base, 1, 'closedpostboxes_dashboard', []);
	setUserMeta(base, 1, 'metaboxhidden_dashboard', []);
	setUserMeta(base, 1, 'meta-box-order_dashboard', { normal: 'dashboard_site_health,dashboard_right_now,dashboard_activity', side: 'dashboard_quick_press,dashboard_primary', column3: '', column4: '' });
	setUserMeta(base, 1, 'show_welcome_panel', 1);
	setUserMeta(base, 1, 'wp_user-settings', '');
}
