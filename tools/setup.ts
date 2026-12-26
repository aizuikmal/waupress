// The installer. `npx waupress` runs it in a new folder (bin/waupress.mjs); `npm run setup` runs it in this one.
// It asks where the site runs and its settings (or takes them all as flags), downloads WordPress's static files and the
// themes, creates the database and the first install, and starts or deploys the site.
//   npm run setup                                              questions
//   npm run setup -- --host node --email me@example.com --yes  no questions: flags, defaults for the rest
//   npm run setup -- --answers answers.json                    the answers from a file (same names as the flags)
//   npm run setup -- update                                    a newer WauPress in this folder: files, schema, redeploy
//   --dry-run                                                  print what would be done, change nothing
// The answers (no secrets) are kept in waupress.site.json for `update`. Nothing is ever deleted: a database that already
// holds a site is left alone and setup stops.
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { createServer } from 'node:net';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { parseArgs } from 'node:util';
import { INSTALLED_CHECK, install_sql } from './install-site';
import { assets, BINA_BACKGROUNDS, fetchRelease, readLock } from './upstream';

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
// node:sqlite is still marked experimental in Node 22-24; its one-line warning would only confuse here.
const emit_warning = process.emitWarning;
process.emitWarning = ((w: string | Error, ...rest: unknown[]) => (String(w).includes('SQLite') ? undefined : (emit_warning as (...a: unknown[]) => void).call(process, w, ...rest))) as typeof process.emitWarning;
const SAVED = join(ROOT, 'waupress.site.json');
const STAMP = join(ROOT, 'public/.wordpress-version');
const THEME_DIR = join(ROOT, 'public/wp-content/themes/Divi');

const { values: flags, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		host: { type: 'string' }, // node | cloudflare
		url: { type: 'string' }, title: { type: 'string' }, user: { type: 'string' }, pass: { type: 'string' }, email: { type: 'string' },
		port: { type: 'string' }, data: { type: 'string' }, start: { type: 'boolean' }, service: { type: 'boolean' },
		worker: { type: 'string' }, account: { type: 'string' }, region: { type: 'string' }, bucket: { type: 'string' }, domain: { type: 'string' },
		answers: { type: 'string' }, yes: { type: 'boolean', short: 'y' }, 'dry-run': { type: 'boolean' },
	},
});
const DRY = !!flags['dry-run'];
const from_file: Record<string, string | boolean> = flags.answers ? JSON.parse(readFileSync(flags.answers, 'utf8')) : {};

// --- terminal ---

const COLOR = !!process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code: number) => (s: string) => (COLOR ? `\x1b[${code}m${s}\x1b[0m` : s);
const bold = paint(1), dim = paint(2), green = paint(32), red = paint(31);
const TTY = !!process.stdin.isTTY;
let muted = false;
const rl = TTY ? createInterface({
	input: process.stdin, terminal: true,
	output: new Writable({ write(chunk, enc, done) { if (!muted) process.stdout.write(chunk, enc); done(); } }),
}) : null;

class Stop extends Error {}
const stop = (msg: string): never => { throw new Stop(msg); };

type Q = { flag: keyof typeof flags; label: string; def?: string; required?: boolean; check?: (v: string) => string | null };
// A flag wins, then the answers file; with --yes or without a terminal the default; otherwise the question.
async function answer({ flag, label, def, required, check }: Q): Promise<string> {
	const given = flags[flag] ?? from_file[flag];
	let v = given === undefined ? undefined : String(given);
	if (v === undefined && (flags.yes || !rl)) {
		if (def === undefined && required) stop(`${label}: give it with --${flag}`);
		v = def ?? '';
	}
	for (;;) {
		if (v === undefined) v = (await rl!.question(`  ${label}${def ? dim(` [${def}]`) : ''}: `)).trim() || def || '';
		const err = required && !v ? 'required' : v ? check?.(v) ?? null : null;
		if (!err) return v;
		if (!rl || given !== undefined || flags.yes) stop(`${label}: ${err}`);
		console.log(`    ${red(err)}`);
		v = undefined;
	}
}
async function choose(flag: keyof typeof flags, label: string, options: { value: string; text: string; off?: string }[], def: string): Promise<string> {
	const given = flags[flag] ?? from_file[flag];
	if (given !== undefined || flags.yes || !rl) {
		const v = String(given ?? def), o = options.find(o => o.value === v);
		if (!o || o.off) stop(`--${flag}: one of ${options.filter(o => !o.off).map(o => o.value).join(', ')}`);
		return v;
	}
	console.log(`  ${label}`);
	options.forEach((o, i) => console.log(`    ${i + 1}) ${o.off ? dim(`${o.text} (${o.off})`) : o.text}`));
	for (;;) {
		const n = (await rl.question(`  Choose 1-${options.length}${dim(` [${options.findIndex(o => o.value === def) + 1}]`)}: `)).trim();
		const o = n ? options[Number(n) - 1] : options.find(o => o.value === def);
		if (o && !o.off) return o.value;
		console.log(`    ${red('pick one of the numbers shown')}`);
	}
}
async function confirm(label: string, def: boolean, flag?: keyof typeof flags): Promise<boolean> {
	const given = flag ? flags[flag] ?? from_file[flag] : undefined;
	if (given !== undefined) return given === true || given === 'true';
	if (flags.yes || !rl) return flag ? false : def; // flags left out: off; the final "go ahead": yes
	const a = (await rl.question(`  ${label} ${dim(def ? '[Y/n]' : '[y/N]')}: `)).trim().toLowerCase();
	return a ? a.startsWith('y') : def;
}
async function secret(label: string): Promise<string> {
	if (flags.pass ?? from_file.pass) return String(flags.pass ?? from_file.pass);
	if (flags.yes || !rl) return '';
	process.stdout.write(`  ${label} ${dim('[Enter: make a strong one]')}: `);
	muted = true;
	const v = await rl.question('');
	muted = false;
	process.stdout.write('\n');
	return v;
}

// One step: a ✓ or ✗ line. Its own output is held back (the tools it calls are chatty) and shown only if it fails.
async function step<T>(label: string, fn: () => T | Promise<T>, quiet = false): Promise<T> {
	if (process.stdout.isTTY) process.stdout.write(`  … ${label}`);
	const log = console.log, held: string[] = [];
	console.log = (...a: unknown[]) => { held.push(a.join(' ')); };
	try {
		const r = await fn();
		console.log = log;
		process.stdout.write(`${process.stdout.isTTY ? '\r\x1b[K' : ''}  ${green('✓')} ${label}${DRY ? dim(' (dry run)') : ''}\n`);
		if (DRY && held.length) console.log(held.join('\n'));
		return r;
	} catch (e) {
		console.log = log;
		process.stdout.write(`${process.stdout.isTTY ? '\r\x1b[K' : ''}  ${red('✗')} ${label}\n`);
		if (held.length && !quiet) console.log(dim(held.join('\n')));
		throw e;
	}
}
const skip = (label: string, why: string) => console.log(`  ${dim(`– ${label}: ${why}`)}`);

// --- shared parts ---

const strong_password = () => {
	const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
	return Array.from({ length: 20 }, () => chars[randomInt(chars.length)]).join('');
};
const email_check = (v: string) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : 'not an email address');
const url_check = (v: string) => { try { const u = new URL(v); return /^https?:$/.test(u.protocol) && !u.pathname.replace(/\/$/, '') ? null : 'a site address such as https://example.com'; } catch { return 'a site address such as https://example.com'; } };
const port_free = (port: number) => new Promise<boolean>(ok => {
	const s = createServer().once('error', () => ok(false)).once('listening', () => s.close(() => ok(true)));
	s.listen(port, '127.0.0.1');
});

// WordPress's own CSS, JS, images and fonts into public/, from the release zip on wordpress.org (sha1 checked).
async function wordpress_files() {
	const { wordpress } = readLock();
	if (existsSync(STAMP) && readFileSync(STAMP, 'utf8').trim() === wordpress) return skip(`Core files ${wordpress}`, 'already there');
	if (DRY) return skip(`Core files ${wordpress}`, 'would download from wordpress.org');
	await step(`Downloading core files ${wordpress}`, async () => {
		await fetchRelease(wordpress);
		assets();
		writeFileSync(STAMP, wordpress + '\n');
	});
}

// The extra theme, from the repo (themes/bina.zip: its served files, already branded; `npm run upstream theme-pack`).
// Unpacked again when the zip changes (a newer WauPress); .bina-zip in the theme's folder records which one is there.
async function themes() {
	const zip = join(ROOT, 'themes/bina.zip');
	if (!existsSync(zip)) return;
	const sum = createHash('sha256').update(readFileSync(zip)).digest('hex');
	const stamp = join(THEME_DIR, '.bina-zip');
	// Its background patterns' and masks' SVG data, from the repo (tools/upstream.ts BINA_BACKGROUNDS): copied every run, as it
	// can change without the zip.
	const backgrounds = join(THEME_DIR, 'includes/builder/feature/background-masks/styles.json');
	if (!DRY && existsSync(THEME_DIR)) { mkdirSync(dirname(backgrounds), { recursive: true }); cpSync(join(ROOT, BINA_BACKGROUNDS), backgrounds); }
	if (existsSync(stamp) && readFileSync(stamp, 'utf8').trim() === sum) return skip('Themes', 'already there');
	if (DRY) return skip('Themes', 'would unpack');
	await step('Installing themes', () => {
		execFileSync('unzip', ['-q', '-o', zip, '-d', join(ROOT, 'public/wp-content/themes')]);
		mkdirSync(dirname(backgrounds), { recursive: true });
		cpSync(join(ROOT, BINA_BACKGROUNDS), backgrounds);
		writeFileSync(stamp, sum + '\n');
	}, true);
}

function save(answers: Record<string, unknown>) {
	if (!DRY) writeFileSync(SAVED, JSON.stringify(answers, null, 2) + '\n');
}

// Setup's KEY=value lines in an env file: its keys take the new values, other lines stay, and an existing AUTH_KEY is
// kept (a new one would log everyone out).
function env_file(file: string, values: Record<string, string>) {
	const lines = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
	const key = (l: string) => l.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=/)?.[1];
	if (lines.some(l => key(l) === 'AUTH_KEY')) delete values.AUTH_KEY;
	const out = [...lines.filter(l => !(key(l)! in values)), ...Object.entries(values).map(([k, v]) => `${k}=${v}`)];
	if (!DRY) writeFileSync(file, out.join('\n') + '\n');
}

function done(lines: [string, string][], pass_shown: string) {
	console.log(`\n  ${bold(green(DRY ? 'Dry run finished: nothing was changed.' : 'WauPress is ready.'))}\n`);
	for (const [k, v] of lines) console.log(`  ${k.padEnd(10)} ${v}`);
	if (pass_shown) console.log(`  ${'Password'.padEnd(10)} ${bold(pass_shown)}   ${dim('(shown once: keep it somewhere safe)')}`);
	console.log('');
}

// --- Node.js server ---

async function node(site: Site) {
	const port = Number(await answer({ flag: 'port', label: 'Port', def: flags.url || from_file.url ? String(new URL(String(flags.url ?? from_file.url)).port || 8084) : '8084', check: v => (/^\d+$/.test(v) && +v > 0 && +v < 65536 ? null : 'a port number') }));
	const url = (await answer({ flag: 'url', label: 'Site address', def: `http://localhost:${port}`, check: url_check })).replace(/\/$/, '');
	const data = await answer({ flag: 'data', label: 'Data folder (database and uploads)', def: './data' });
	const db = resolve(ROOT, data, 'wp.db');
	const service = process.platform === 'linux' && await confirm('Write a systemd service file?', false, 'service');

	console.log(`\n  ${bold('Summary')}`);
	console.log(`  Node.js server on port ${port}, ${url}\n  Data in ${data}, admin ${site.user} <${site.email}>`);
	console.log('');
	if (!DRY && !(await confirm('Go ahead?', true))) stop('nothing changed');
	console.log('');
	if (!(await port_free(port))) console.log(`  ${dim(`note: port ${port} is in use now; stop that program before starting WauPress`)}`);

	await wordpress_files();
	await themes();
	const { DatabaseSync } = await import('node:sqlite');
	if (DRY) skip('Database', `would create ${db}`);
	else await step('Creating the database', async () => {
		mkdirSync(dirname(db), { recursive: true });
		const sqlite = new DatabaseSync(db);
		let installed = false;
		try { installed = sqlite.prepare(INSTALLED_CHECK).all().length > 0; } catch { /* no tables yet */ }
		if (installed) { sqlite.close(); stop(`${db} already holds a site; it was left as it is`); }
		sqlite.exec('PRAGMA journal_mode = WAL;');
		sqlite.exec(`BEGIN;\n${await install_sql({ ...site, url })}\nCOMMIT;`);
		sqlite.close();
	});
	env_file(join(ROOT, '.env'), {
		DATABASE_URL: `file:${join(data, 'wp.db')}`, UPLOADS_DIR: join(data, 'uploads'), PORT: String(port),
		AUTH_KEY: randomBytes(32).toString('hex'), BRAND_THEME: '1',
	});
	if (service && !DRY) {
		writeFileSync(join(ROOT, 'waupress.service'), `[Unit]\nDescription=WauPress\nAfter=network.target\n\n[Service]\nWorkingDirectory=${ROOT}\nExecStart=${process.execPath} ${join(ROOT, 'node_modules/.bin/tsx')} --env-file=.env src/adapters/node.ts\nRestart=on-failure\nUser=${process.env.USER ?? 'www-data'}\n\n[Install]\nWantedBy=multi-user.target\n`);
	}
	save({ host: 'node', url, port: String(port), data, title: site.title, user: site.user, email: site.email });
	done([['Site', url], ['Admin', `${url}/wp-admin/`], ['Username', site.user]], site.generated ? site.pass : '');
	if (service) console.log(`  To run it as a service:\n    sudo cp ${join(ROOT, 'waupress.service')} /etc/systemd/system/ && sudo systemctl enable --now waupress\n`);
	// From npx: the folder relative to where it was run (cd my-site); from npm run setup: this folder's path.
	const rel = process.env.WAUPRESS_FROM ? relative(process.env.WAUPRESS_FROM, ROOT) : null;
	console.log(`  Start it any time with ${rel ? bold(`cd ${rel} && npm run start:node`) : `${bold('npm run start:node')} in ${ROOT}`}\n`);
	if (!DRY && await confirm('Start it now?', true, 'start')) {
		rl?.close();
		spawn('npm', ['run', 'start:node'], { cwd: ROOT, stdio: 'inherit' }).on('exit', code => process.exit(code ?? 0));
		return true;
	}
	return false;
}

// --- Cloudflare Workers ---

// Wrangler, as `npx wrangler` from this folder (npm install brought it). Output captured unless `inherit`.
function wrangler(args: string[], opts: { input?: string; inherit?: boolean; account?: string } = {}): string {
	if (DRY && !['whoami', 'd1 list', 'r2 bucket list'].some(c => args.join(' ').startsWith(c))) {
		console.log(`    ${dim(`would run: wrangler ${args.join(' ')}`)}`);
		return '';
	}
	return execFileSync('npx', ['wrangler', ...args], {
		cwd: ROOT, encoding: 'utf8', input: opts.input, maxBuffer: 1 << 26,
		stdio: opts.inherit ? 'inherit' : ['pipe', 'pipe', 'pipe'],
		env: { ...process.env, ...(opts.account ? { CLOUDFLARE_ACCOUNT_ID: opts.account } : {}) },
	}) ?? '';
}

// D1 locations, and the region the Worker runs in next to each (a page makes many queries one after another).
const REGIONS: Record<string, { text: string; placement: Record<string, string> }> = {
	apac: { text: 'Asia-Pacific', placement: { mode: 'targeted', region: 'aws:ap-southeast-1' } },
	oc: { text: 'Oceania', placement: { mode: 'smart' } },
	weur: { text: 'Western Europe', placement: { mode: 'smart' } },
	eeur: { text: 'Eastern Europe', placement: { mode: 'smart' } },
	enam: { text: 'Eastern North America', placement: { mode: 'smart' } },
	wnam: { text: 'Western North America', placement: { mode: 'smart' } },
};
function region_guess(): string {
	const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
	if (/^(Australia|Pacific)\//.test(tz)) return 'oc';
	if (/^Europe\/(Athens|Bucharest|Helsinki|Kiev|Kyiv|Minsk|Moscow|Riga|Sofia|Tallinn|Vilnius|Warsaw)/.test(tz)) return 'eeur';
	if (/^(Europe|Africa|Atlantic)\//.test(tz)) return 'weur';
	if (/^America\/(Los_Angeles|Vancouver|Tijuana|Phoenix|Denver|Edmonton|Boise|Anchorage)/.test(tz)) return 'wnam';
	if (/^America\//.test(tz)) return 'enam';
	return 'apac';
}

// wrangler.jsonc without its comments (strings kept whole), for the top-level settings the site's config copies.
function read_jsonc(file: string): Record<string, unknown> {
	const src = readFileSync(file, 'utf8');
	let out = '', str = false;
	for (let i = 0; i < src.length; i++) {
		const c = src[i];
		if (str) { out += c; if (c === '\\') out += src[++i]; else if (c === '"') str = false; continue; }
		if (c === '"') { str = true; out += c; continue; }
		if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; out += '\n'; continue; }
		if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
		out += c;
	}
	return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

async function cloudflare(site: Site) {
	// Logged in? (wrangler login opens the browser once.)
	let who = wrangler(['whoami']);
	if (!/logged in/i.test(who) || /not authenticated/i.test(who)) {
		if (!rl) stop('Wrangler is not logged in: run `npx wrangler login` once, then setup again');
		console.log(`  ${dim('Opening the browser to log in to Cloudflare…')}`);
		wrangler(['login'], { inherit: true });
		who = wrangler(['whoami']);
	}
	const accounts = [...who.matchAll(/│\s*(.+?)\s*│\s*([0-9a-f]{32})\s*│/g)].map(m => ({ value: m[2], text: m[1] }));
	if (accounts.length > 1 && !(flags.account ?? from_file.account) && (flags.yes || !rl)) stop(`this login has ${accounts.length} Cloudflare accounts: pick one with --account <id> (${accounts.map(a => `${a.value} ${a.text}`).join(', ')})`);
	const account = accounts.length > 1 ? await choose('account', 'Which Cloudflare account?', accounts, accounts[0].value) : String(flags.account ?? from_file.account ?? accounts[0]?.value ?? '');
	if (!account) stop('no Cloudflare account found for this login');

	const worker = await answer({ flag: 'worker', label: 'Worker name', def: 'waupress', check: v => (/^[a-z0-9][a-z0-9-]{0,62}$/.test(v) ? null : 'lowercase letters, digits and dashes') });
	const region = await choose('region', 'Where are most of your editors? (the database lives there; it cannot move later)',
		Object.entries(REGIONS).map(([value, r]) => ({ value, text: r.text })), region_guess());
	const bucket = await answer({ flag: 'bucket', label: 'Uploads bucket name', def: `${worker}-uploads`, check: v => (/^[a-z0-9][a-z0-9-]{2,62}$/.test(v) ? null : 'lowercase letters, digits and dashes, 3-63') });
	const domain = (await answer({ flag: 'domain', label: `Custom domain ${dim('(optional, a domain on this Cloudflare account)')}`, def: '' })).replace(/^https?:\/\//, '').replace(/\/.*$/, '');

	console.log(`\n  ${bold('Summary')}`);
	console.log(`  Cloudflare account ${accounts.find(a => a.value === account)?.text ?? account}\n  Worker ${worker}, database ${worker} in ${REGIONS[region].text}, bucket ${bucket}${domain ? `, domain ${domain}` : ''}\n  Admin ${site.user} <${site.email}>`);
	console.log('');
	if (!DRY && !(await confirm('Go ahead?', true))) stop('nothing changed');
	console.log('');

	await wordpress_files();
	await themes();

	const database_id = await step(`Database ${worker}`, () => {
		const list = DRY ? '[]' : wrangler(['d1', 'list', '--json'], { account });
		const found = (JSON.parse(list || '[]') as { name: string; uuid: string }[]).find(d => d.name === worker);
		if (found) return found.uuid;
		const out = wrangler(['d1', 'create', worker, '--location', region], { account });
		return out.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/)?.[0] ?? (DRY ? '<new database id>' : stop('could not read the new database id'));
	});
	await step(`Uploads bucket ${bucket}`, () => {
		if (!DRY && wrangler(['r2', 'bucket', 'list'], { account }).split('\n').some(l => new RegExp(`name:\\s*${bucket}\\s*$`).test(l))) return;
		wrangler(['r2', 'bucket', 'create', bucket], { account });
	});

	// The site's own Wrangler config: WauPress's top-level settings plus this account's Worker, bindings and domain.
	const base = read_jsonc(join(ROOT, 'wrangler.jsonc'));
	const config = {
		name: worker, account_id: account,
		main: base.main, compatibility_date: base.compatibility_date, compatibility_flags: base.compatibility_flags, assets: base.assets,
		placement: REGIONS[region].placement,
		d1_databases: [{ binding: 'DB', database_name: worker, database_id }],
		r2_buckets: [{ binding: 'UPLOADS', bucket_name: bucket }],
		images: { binding: 'IMAGES' },
		vars: { BRAND_THEME: '1' },
		...(domain ? { routes: [{ pattern: domain, custom_domain: true }] } : {}),
	};
	const config_file = join(ROOT, 'wrangler.site.jsonc');
	if (DRY) console.log(dim(`    would write wrangler.site.jsonc:\n${JSON.stringify(config, null, 2).replace(/^/gm, '      ')}`));
	else writeFileSync(config_file, `// Written by setup (tools/setup.ts) for this site. \`npx wrangler deploy -c wrangler.site.jsonc\` deploys it.\n${JSON.stringify(config, null, 2)}\n`);

	const deployed = await step('Deploying the Worker', () => {
		try {
			return wrangler(['deploy', '-c', config_file], { account });
		} catch (e) {
			const msg = String((e as { stderr?: string }).stderr ?? e);
			if (/size|exceeds|too large/i.test(msg)) stop('Cloudflare refused the Worker: it needs the Workers Paid plan (the Worker is about 3.3 MB gzipped; the Free plan allows 3 MB)');
			throw new Error(msg.split('\n').filter(Boolean).slice(-5).join('\n'));
		}
	});
	const url = domain ? `https://${domain}` : deployed.match(/https:\/\/[^\s]+\.workers\.dev/)?.[0] ?? (DRY ? `https://${worker}.<your-subdomain>.workers.dev` : stop('deployed, but could not read the Worker address'));
	await step('Setting the login secret', () => wrangler(['secret', 'put', 'AUTH_KEY', '-c', config_file], { account, input: randomBytes(32).toString('hex') + '\n' }));
	await step('Creating the first install', async () => {
		if (DRY) return wrangler(['d1', 'execute', worker, '--remote', '-c', config_file, '--file', '<install.sql>'], { account });
		const rows = JSON.parse(wrangler(['d1', 'execute', worker, '--remote', '-c', config_file, '--json', '--command', "SELECT name FROM sqlite_master WHERE name = 'wp_options'"], { account }));
		if (rows[0]?.results?.length) {
			const site_rows = JSON.parse(wrangler(['d1', 'execute', worker, '--remote', '-c', config_file, '--json', '--command', INSTALLED_CHECK], { account }));
			if (site_rows[0]?.results?.length) stop(`the database ${worker} already holds a site; it was left as it is`);
		}
		const file = join(ROOT, '.wrangler/install-remote.sql');
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, await install_sql({ ...site, url }));
		wrangler(['d1', 'execute', worker, '--remote', '-c', config_file, '--file', file, '-y'], { account });
	});
	save({ host: 'cloudflare', url, title: site.title, user: site.user, email: site.email, account, worker, region, bucket, domain });
	done([['Site', url], ['Admin', `${url}/wp-admin/`], ['Username', site.user]], site.generated ? site.pass : '');
	if (domain) console.log(`  ${dim(`The domain can take a minute to answer the first time.`)}\n`);
	return false;
}

// --- update: a newer WauPress in this folder ---

async function update() {
	if (!existsSync(SAVED)) stop('no waupress.site.json here: run setup first (or copy it from the old folder)');
	const s = JSON.parse(readFileSync(SAVED, 'utf8'));
	console.log(`\n  ${bold('Updating')} ${s.url}\n`);
	await wordpress_files();
	await themes();
	if (s.host === 'node') {
		const db = resolve(ROOT, s.data, 'wp.db');
		if (!DRY) await step('Updating the database tables', async () => {
			const { DatabaseSync } = await import('node:sqlite');
			const sqlite = new DatabaseSync(db);
			sqlite.exec(readFileSync(join(ROOT, 'schema/wp.sql'), 'utf8')); // CREATE … IF NOT EXISTS: new tables and indexes only
			sqlite.close();
		});
		console.log(`\n  Done. Restart the server (${bold('npm run start:node')}, or your service).\n`);
	} else {
		const config_file = join(ROOT, 'wrangler.site.jsonc');
		if (!existsSync(config_file)) stop('wrangler.site.jsonc is missing: copy it from the old folder');
		await step('Updating the database tables', () => wrangler(['d1', 'execute', s.worker, '--remote', '-c', config_file, '--file', join(ROOT, 'schema/wp.sql'), '-y'], { account: s.account }));
		await step('Deploying the Worker', () => wrangler(['deploy', '-c', config_file], { account: s.account }));
		console.log(`\n  Done: ${s.url}\n`);
	}
}

// --- main ---

type Site = { url: string; title: string; user: string; pass: string; email: string; generated: boolean };

async function main() {
	const [major, minor] = process.versions.node.split('.').map(Number);
	if (major < 22 || (major === 22 && minor < 5)) stop(`WauPress needs Node.js 22.5 or newer (this is ${process.versions.node}): https://nodejs.org`);
	try { execFileSync('unzip', ['-v'], { stdio: 'ignore' }); } catch { stop('`unzip` is needed (macOS and Linux have it; on Windows use WSL)'); }
	if (positionals[0] === 'update') return update();

	console.log(`\n  ${bold('WauPress setup')}${DRY ? dim('  (dry run: nothing is changed)') : ''}\n`);
	const host = await choose('host', 'Where will it run?', [
		{ value: 'cloudflare', text: 'Cloudflare Workers (D1 database, R2 storage)' },
		{ value: 'node', text: 'A Node.js server (SQLite file, uploads folder)' },
		{ value: 'vercel', text: 'Vercel', off: 'coming soon' },
	], 'node');
	console.log('');
	const title = await answer({ flag: 'title', label: 'Site title', def: 'My WauPress' });
	const user = await answer({ flag: 'user', label: 'Admin username', def: 'admin', check: v => (/^[A-Za-z0-9_.@-]{1,60}$/.test(v) ? null : 'letters, digits and _ . @ - only') });
	const email = await answer({ flag: 'email', label: 'Admin email', required: true, check: email_check });
	let pass = await secret('Admin password');
	const generated = !pass;
	if (generated) pass = strong_password();
	else if (pass.length < 8) stop('the password needs at least 8 characters');
	const site: Site = { url: '', title, user, pass, email, generated };
	console.log('');
	return host === 'node' ? node(site) : cloudflare(site);
}

main().then(running => { if (!running) { rl?.close(); process.exit(0); } }).catch(e => {
	rl?.close();
	if (e instanceof Stop) console.error(`\n  ${red('Stopped:')} ${e.message}\n`);
	else console.error(`\n  ${red('Setup failed:')} ${(e as Error).message}\n  ${dim('Nothing was deleted. Fix the cause and run setup again: finished steps are skipped.')}\n`);
	process.exit(1);
});
