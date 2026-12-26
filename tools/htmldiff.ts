// Dev aid: fetch the same URL from the reference and from ours and show where the HTML differs.
//   npx tsx tools/htmldiff.ts /2026/12/13/a-walk-in-the-park/ [--login] [--all] [--chrome] [--brand] [--server] [--editor] [--ids=<ref ids>:<our ids>]
// With the theme's branding on (BRAND_THEME=1, src/brand.ts; no flag needed: the public pages carry it too) both pages go
// through the same rename, so post content naming Divi stays alike; a rename ours missed is listed after the diff.
// --chrome sends a Chromium user agent (the media screens then set up in-browser image processing).
// --ids=12,13:40,41 numbers the posts a test made on each site (comma-separated, in the order made) as #1, #2, … in both pages,
// where each site's ids differ.
// Hosts and nonces are normalised; one tag per line so the diff points at the element.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brand_theme_text } from '../src/brand';
import { brand_theme_flag } from './upstream';

const REF = process.env.REF_URL ?? 'http://localhost:8081';
const OURS = process.env.OURS_URL ?? 'http://localhost:8084';
const main = import.meta.url === pathToFileURL(process.argv[1] ?? '').href;
const [path = '/', ...flags] = main ? process.argv.slice(2) : [];
const THEME_BRAND = brand_theme_flag();
const missed: string[] = [];
// Where ours still prints the theme's names (a call site without brand_theme(), or post content that names it).
const brand_misses = (html: string) => [...html.matchAll(/(?<![\w$.-]|\/)(?:Divi(?![\w-]|\\?\/)|Elegant Themes)/g)]
	.map(m => html.slice(Math.max(0, m.index - 40), m.index + 30).replace(/\s+/g, ' ')).filter(s => brand_theme_text(s) !== s);

async function cookie(base: string): Promise<string> {
	const body = new URLSearchParams({ log: 'admin', pwd: 'admin', 'wp-submit': 'Log In', testcookie: '1' });
	const res = await fetch(`${base}/wp-login.php`, { method: 'POST', body, redirect: 'manual', headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	return (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
}

async function page(base: string): Promise<string> {
	const headers: Record<string, string> = flags.includes('--login') ? { cookie: await cookie(base) } : {};
	if (flags.includes('--chrome')) headers['user-agent'] = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
	// OURS_PATH: another path on ours (a page whose id differs between the sites).
	const res = await fetch(base + (base === OURS && process.env.OURS_PATH ? process.env.OURS_PATH : path), { headers, redirect: 'manual' });
	const loc = res.headers.get('location');
	return normalise(`${res.status}${loc ? ` -> ${loc}` : ''}\n${await res.text()}`, base, flags);
}

// A page's text as both sides are compared: hosts, nonces and per-request values normalised (the flags above), one tag per line.
export function normalise(text: string, base: string, flags: string[]): string {
	const host = base.replace(/^https?:\/\//, '');
	// --brand: where WordPress names itself (logged in: the toolbar's logo and About items, the title, the footer) we print our
	// brand; both read as WordPress's.
	const branded = !flags.includes('--brand') ? text : text
		.replace(/(<li [^>]*id='wp-admin-bar-wp-logo'[\s\S]*?<span class="ab-icon[^"]*"[^>]*>)[\s\S]*?(<\/span>)/, '$1LOGO$2')
		.replaceAll('About WauPress', 'About WordPress').replace(/&#8212; WauPress<\/title>/, '&#8212; WordPress</title>')
		.replace(/(<span id="footer-thankyou">)[\s\S]*?(<\/span>)/, '$1THANKS$2');
	// The theme's branding on: Divi's names renamed on both pages (the same function), the default logo (Divi's PNG, BINA's
	// SVG) and our marks' stylesheet left out.
	if (THEME_BRAND && base === OURS) missed.push(...brand_misses(branded));
	const theme_branded = !THEME_BRAND ? branded : brand_theme_text(branded)
		.replace(/<style id="bina-brand-css">[\s\S]*?<\/style>\n?/, '')
		.replace(/(<img src=")[^"]*(" width="\d+" height="\d+" alt="[^"]*" id="logo")/, '$1LOGO$2');
	// --server: what Divi's Support Center reports about each server (its System Status rows for the server's PHP settings and
	// writable folders, in the summary and in the plain report, and the report's time) reads as SERVER / TIME on both sides.
	const served = !flags.includes('--server') ? theme_branded : theme_branded
		.replace(/(<div class="et-epanel-box et_system_status_row et_system_status_)\w+(">\s*<div class="et-box-title setting">\s*<h3>(?:Writable [^<]*|PHP: [^<]*)<\/h3>[\s\S]*?<span class="actual">)[^<]*(<\/span>\s*<span class="description">)[\s\S]*?(<\/span>)/g, '$1SERVER$2SERVER$3SERVER$4')
		.replace(/^[ !~?] ((?:Writable |PHP: )[^\n]*)\n {2}[^\n]*$/gm, 'S $1\n  SERVER')
		.replace(/(\n:: )\d{4}-\d\d-\d\d @ \d\d:\d\d:\d\d \w+/, '$1TIME');
	// --editor: the block editor's post lock (the time this request took it) reads as LOCK on both sides.
	// (and the classic editor's: the lock's hidden field, the Publish box's current date and time)
	const edited = !flags.includes('--editor') ? served : served.replace(/("activePostLock":")\d+:\d+"/g, '$1LOCK"')
		.replace(/(id="active_post_lock" value=")\d+:\d+"/g, '$1LOCK"')
		.replace(/(id="cur_(?:mm|jj|aa|hh|mn)" name="cur_(?:mm|jj|aa|hh|mn)" value=")\d+"/g, '$1NOW"');
	const ids = (flags.find(f => f.startsWith('--ids='))?.slice('--ids='.length).split(':')[base === REF ? 0 : 1] ?? '').split(',').filter(Boolean);
	// (numbered after the nonces are normalised: an id can stand inside one)
	const number_ids = (html: string) => ids.reduce((h, id, i) => h.replace(new RegExp(`(?<![0-9A-Za-z])${id}(?![0-9A-Za-z])`, 'g'), `#${i + 1}`), html);
	return number_ids(edited.replaceAll(base, 'SITE').replaceAll(encodeURIComponent(base), 'SITE').replaceAll(host, 'HOST').replaceAll(host.replace('/', '\\/'), 'HOST')
		.replace(/(nonce|_wpnonce)(["'=:\\]+)[0-9a-f]{10}/gi, '$1$2NONCE')
		.replace(/(name="(?:_wp_unfiltered_html_comment_disabled|_wp_unfiltered_html_comment|_ajax_linking_nonce|screenoptionnonce)" value=")[0-9a-f]{10}/g, '$1NONCE')
		.replace(/(name="_wpnonce-et-pb-contact-form-submitted-\d+" value=")[0-9a-f]{10}/g, '$1NONCE') // Divi's contact forms
		.replace(/(name="(?:_wpnonce(?:_reset|_add-tag)?|_inline_edit)" value=")[0-9a-f]{10}/g, '$1NONCE') // Divi's Theme Options form
		.replace(/(name="[\w-]*nonce" value=")[0-9a-f]{10}/g, '$1NONCE') // a form's other nonce fields (the editor's meta box forms)
		.replace(/(name="_ajax_nonce-[\w-]+" value=")[0-9a-f]{10}/g, '$1NONCE') // the classic editor's ajax nonces (custom fields, replies)
		.replace(/("(?:saveDomainToken|et_[a-z0-9_]+)":")[0-9a-f]{10}"/g, '$1NONCE"') // Divi's apps (their nonces under et_* keys)
		.replace(/("(?:sendToEditor|setAttachmentThumbnail|update|updates|delete|edit|import|export|cancel|presets|save|preview|switch_themes|dismiss_autosave_or_lock|override_lock|trash|update-widget|customize-menus)":")[0-9a-f]{10}"/g, '$1NONCE"')
		.replace(/(createNonceMiddleware\( ")[0-9a-f]{10}/g, '$1NONCE')
		.replace(/("(?:hash|instance_hash_key)":")[0-9a-f]{32}"/g, '$1HASH"') // a widget instance's wp_hash: each site's own salt
		.replace(/"([0-9a-f]{32})":\{/g, "\"HASH\":{").replace(/("args_hmac":"|nav_menu_instance\[)[0-9a-f]{32}/g, "$1HASH") // a menu's preview args: wp_hash too
		.replace(/pwbox-\d{6,}/g, 'pwbox-RAND') // a password form for a post with no ID: wp_rand()
		.replace(/(wp_block_styles_on_demand_placeholder:)[0-9a-f]+/g, '$1RAND') // uniqid()
		.replace(/(\/et-cache\/[^"'?]+\.css\?ver=)\d+/g, '$1TIME') // Divi's cache files: when each site wrote them
		.replace(/(var userSettings = \{[^}]*"time":")\d+/g, '$1TIME') // utils' userSettings: the second each page was made
		.replace(/("_modified":")\d{4}-\d\d-\d\dT[\d:.]+Z/g, '$1TIME') // the editor's saved preferences: when the browser saved them
		.replace(/>\s*</g, '>\n<'));
}

if (main) {
const dir = mkdtempSync(join(tmpdir(), 'htmldiff-'));
const [a, b] = await Promise.all([page(REF), page(OURS)]);
writeFileSync(join(dir, 'ref.html'), a);
writeFileSync(join(dir, 'ours.html'), b);
let out = '';
try { execFileSync('diff', ['-u', join(dir, 'ref.html'), join(dir, 'ours.html')], { encoding: 'utf8' }); } catch (e) { out = (e as { stdout: string }).stdout; }
if (!out) console.log(`identical: ${path} (${a.length} bytes)`);
else {
	const lines = out.split('\n');
	console.log(flags.includes('--all') ? out : lines.slice(0, 80).join('\n') + (lines.length > 80 ? `\n… ${lines.length - 80} more lines (--all); files in ${dir}` : ''));
}
if (missed.length) console.log(`(BRAND_THEME=1: ours still names the theme in ${missed.length} places)\n${missed.slice(0, 20).map(s => `  ${s}`).join('\n')}`);
}
