// Test helpers that reach behind the UI of either site: options, SQL, and the emails in Mailpit.
import { execFileSync } from 'node:child_process';
import { REF } from './compare';

const MAILPIT = process.env.MAILPIT_URL ?? 'http://localhost:8025';

// wp-cli on the reference site.
export const wpcli = (...args: string[]) => execFileSync('docker',
	['compose', '-f', 'reference/compose.yml', 'run', '--rm', '-T', 'cli', 'wp', ...args],
	{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

// SQL on our local D1.
export const d1 = (sql: string) => (JSON.parse(execFileSync('npx',
	['wrangler', 'd1', 'execute', 'waupress', '--local', '--json', '--command', sql],
	{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })) as { results: Record<string, unknown>[] }[])[0].results;

// Same SQL on either site (WordPress table names, so it reads the same).
export function sql(base: string, query: string): void {
	if (base === REF) wpcli('eval', `global $wpdb; $wpdb->query('${query.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}');`); // single-quoted: no $ expansion
	else d1(query);
}

export function setOption(base: string, name: string, value: string): void {
	if (base === REF) wpcli('option', 'update', name, value);
	else d1(`UPDATE wp_options SET option_value = '${value}' WHERE option_name = '${name}'`);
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
