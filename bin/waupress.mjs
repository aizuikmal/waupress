#!/usr/bin/env node
// `npx waupress`: the installer's front door.
//   npx waupress [folder] [setup flags]   a new site: copies WauPress into ./folder (default: waupress), installs its
//                                         packages, then runs the setup (tools/setup.ts) there
//   npx waupress update                   inside a WauPress folder: the setup's update (newer files, schema, redeploy)
//   npx waupress setup [flags]            inside a WauPress folder: the setup again
// Plain JavaScript on purpose: it runs before the folder's own packages (tsx, wrangler) are installed.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const bold = s => (process.stdout.isTTY ? `\x1b[1m${s}\x1b[0m` : s);
const fail = msg => { console.error(`\n  ${msg}\n`); process.exit(1); };

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 5)) fail(`WauPress needs Node.js 22.5 or newer (this is ${process.versions.node}): https://nodejs.org`);

const run = (cmd, argv, cwd) => {
	// WAUPRESS_FROM: where the user ran npx, so the setup can say `cd my-site` instead of a long absolute path.
	const r = spawnSync(cmd, argv, { cwd, stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, WAUPRESS_FROM: process.cwd() } });
	if (r.status !== 0) process.exit(r.status ?? 1);
};
const is_waupress = dir => {
	try { return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).name === 'waupress' && existsSync(join(dir, 'tools/setup.ts')); } catch { return false; }
};

// Inside a WauPress folder: hand over to its own setup.
if (is_waupress(process.cwd()) && (args[0] === 'update' || args[0] === 'setup')) {
	run('npx', ['tsx', 'tools/setup.ts', ...(args[0] === 'setup' ? args.slice(1) : args)], process.cwd());
	process.exit(0);
}

// A new site: the folder name is the first argument that is not a flag (or a flag's value).
const VALUED = new Set(['--host', '--url', '--title', '--user', '--pass', '--email', '--port', '--data', '--worker', '--account', '--region', '--bucket', '--domain', '--answers']);
let folder = 'waupress';
const setup_args = [];
for (let i = 0; i < args.length; i++) {
	if (VALUED.has(args[i])) { setup_args.push(args[i], args[++i]); continue; }
	if (!args[i].startsWith('-') && folder === 'waupress' && !setup_args.length) { folder = args[i]; continue; }
	setup_args.push(args[i]);
}
const target = resolve(folder);
if (existsSync(target) && readdirSync(target).length) fail(`${target} already exists and is not empty: pick another name (npx waupress my-site)`);

console.log(`\n  ${bold('WauPress')}: making ${target}\n`);
mkdirSync(target, { recursive: true });
for (const name of readdirSync(PKG)) {
	if (name === 'node_modules' || name === 'bin') continue;
	cpSync(join(PKG, name), join(target, name), { recursive: true });
}
console.log('  Installing packages (a minute or two the first time)…');
run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], target);
run('npx', ['tsx', 'tools/setup.ts', ...setup_args], target);
