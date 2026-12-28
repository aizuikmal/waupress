// ← wp-includes/functions.php
import settings_dump from '../wp-admin/settings.json' with { type: 'json' };
import { brand } from '../brand';
import { esc_html, html, raw, type Html } from '../html';
import { nocache_headers, type WP } from '../wp-settings';
import { blake2b } from '@noble/hashes/blake2b';
import { createHash } from 'node:crypto';
import { wp_check_password, wp_create_nonce } from './pluggable';
import { esc_url } from './formatting';
import media_data from './media.json' with { type: 'json' };

// The stylesheet of WordPress's default error page, copied from _default_wp_die_handler.
const DIE_STYLE = `	<style>
		html {
			background: #f1f1f1;
		}
		body {
			background: #fff;
			border: 1px solid #ccd0d4;
			color: #444;
			font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen-Sans, Ubuntu, Cantarell, "Helvetica Neue", sans-serif;
			margin: 2em auto;
			padding: 1em 2em;
			max-width: 700px;
			-webkit-box-shadow: 0 1px 1px rgba(0, 0, 0, .04);
			box-shadow: 0 1px 1px rgba(0, 0, 0, .04);
		}
		h1 {
			border-bottom: 1px solid #dadada;
			clear: both;
			color: #666;
			font-size: 24px;
			margin: 30px 0 0 0;
			padding: 0;
			padding-bottom: 7px;
		}
		#error-page {
			margin-top: 50px;
		}
		#error-page p,
		#error-page .wp-die-message {
			font-size: 14px;
			line-height: 1.5;
			margin: 25px 0 20px;
		}
		#error-page code {
			font-family: Consolas, Monaco, monospace;
		}
		ul li {
			margin-bottom: 10px;
			font-size: 14px ;
		}
		a {
			color: #3858e9;
		}
		a:hover,
		a:active {
			color: #183ad6;
		}
		a:focus {
			color: #183ad6;
			box-shadow: 0 0 0 var(--wp-admin-border-width-focus, 1.5px) var(--wp-admin-theme-color, #3858e9);
			outline: 2px solid transparent;
		}
		.button {
			background: #f3f5f6;
			border: 1px solid #016087;
			color: #016087;
			display: inline-block;
			text-decoration: none;
			font-size: 13px;
			line-height: 2;
			height: 28px;
			margin: 0;
			padding: 0 10px 1px;
			cursor: pointer;
			-webkit-border-radius: 3px;
			-webkit-appearance: none;
			border-radius: 3px;
			white-space: nowrap;
			-webkit-box-sizing: border-box;
			-moz-box-sizing:    border-box;
			box-sizing:         border-box;

			vertical-align: top;
		}

		.button.button-large {
			line-height: 2.30769231;
			min-height: 32px;
			padding: 0 12px;
		}

		.button:hover,
		.button:focus {
			background: #f1f1f1;
		}

		.button:focus {
			background: #f3f5f6;
			border-color: #007cba;
			-webkit-box-shadow: 0 0 0 1px #007cba;
			box-shadow: 0 0 0 1px #007cba;
			color: #016087;
			outline: 2px solid transparent;
			outline-offset: 0;
		}

		.button:active {
			background: #f3f5f6;
			border-color: #7e8993;
			-webkit-box-shadow: none;
			box-shadow: none;
		}

			</style>`;

// PHP's exit once a hook has sent its answer (wp_safe_redirect(); exit;): thrown, it stops the request wherever it is, and Hono's
// error handler answers with the response (it asks an error for getResponse()), so nothing that called the hook goes on.
export class WP_Exit extends Error {
	constructor(readonly response: Response) { super('exit'); }
	getResponse() { return this.response; }
}

// @ports wp-includes/functions.php _default_wp_die_handler 7.2
// title '' = WordPress's default "WordPress › Error", with our brand.
export function wp_die(message: Html, title = '', status = 500, back_link = false): Response {
	title ||= `${brand.name} &rsaquo; Error`;
	const body = html`<!DOCTYPE html>
<html lang="en-US">
<head>
	<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
		<meta name='robots' content='max-image-preview:large, noindex, follow' />
	<title>${title}</title>
${raw(DIE_STYLE)}
</head>
<body id="error-page">
	<div class="wp-die-message">${message}</div>${back_link ? raw("\n<p><a href='javascript:history.back()'>&laquo; Back</a></p>") : ''}</body>
</html>
	`;
	return new Response(body.value, { status, headers: { ...nocache_headers, 'Content-Type': 'text/html; charset=UTF-8' } });
}

// @ports wp-includes/functions.php wp_nonce_ays 7.2
export function wp_nonce_ays(wp: WP, action: string): Response {
	const blogname = wp.options.get('blogname') ?? '';
	if (action === 'log-out') {
		const title = `You are attempting to log out of ${blogname}`;
		const url = `${wp.siteurl}/wp-login.php?action=logout&_wpnonce=${wp_create_nonce(wp, 'log-out')}`;
		return wp_die(html`${title}</p><p>Do you really want to <a href="${url}">log out</a>?`, title, 403);
	}
	const referer = wp_get_referer(wp);
	return wp_die(referer ? html`The link you followed has expired.</p><p><a href="${referer.replace(/[?&]updated=[^&]*/, '')}">Please try again.</a>` : html`The link you followed has expired.`, 'An error occurred.', 403);
}

// @ports wp-includes/functions.php wp_get_referer 7.2 (_wp_http_referer, else the Referer header; same site only, not this page)
export function wp_get_referer(wp: WP): string {
	const field = wp.url.searchParams.get('_wp_http_referer') ?? '';
	const ref = field || wp.req.headers.get('referer') || '';
	if (!ref) return '';
	try {
		const url = new URL(ref, wp.siteurl + '/');
		if (url.origin !== new URL(wp.siteurl).origin || url.href === wp.url.href) return '';
		return field && !/^https?:/.test(field) ? field : url.href;
	} catch { return ''; }
}

// @ports wp-includes/functions.php wp_fast_hash 7.2
// Keyed BLAKE2b like PHP's sodium_crypto_generichash, so keys made here verify in PHP and back.
export const wp_fast_hash = (message: string) =>
	'$generic$' + Buffer.from(blake2b(message, { key: 'wp_fast_hash_6.8+', dkLen: 30 })).toString('base64url');

// @ports wp-includes/functions.php wp_verify_fast_hash 7.2
export async function wp_verify_fast_hash(message: string, hash: string): Promise<boolean> {
	if (!hash.startsWith('$generic$')) return hash.startsWith('$P$') && wp_check_password(message, hash); // old phpass keys
	const mine = wp_fast_hash(message);
	return mine.length === hash.length && Buffer.from(mine).equals(Buffer.from(hash));
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad = (n: number) => String(n).padStart(2, '0');

// @ports wp-includes/functions.php date_i18n 7.2 (English; the date is already in site time)
// PHP date() format letters, for a "Y-m-d H:i:s" value from the database.
export function mysql2date(format: string, mysql: string): string {
	const [y, mo, d, h, mi, s] = mysql.split(/[- :]/).map(Number);
	const date = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
	const day = date.getUTCDay(), g = h % 12 || 12;
	const suffix = d % 10 === 1 && d !== 11 ? 'st' : d % 10 === 2 && d !== 12 ? 'nd' : d % 10 === 3 && d !== 13 ? 'rd' : 'th';
	const map: Record<string, string> = {
		d: pad(d), D: DAYS[day].slice(0, 3), j: String(d), l: DAYS[day], N: String(day || 7), S: suffix, w: String(day),
		F: MONTHS[mo - 1], m: pad(mo), M: MONTHS[mo - 1].slice(0, 3), n: String(mo), Y: String(y), y: String(y).slice(2),
		a: h < 12 ? 'am' : 'pm', A: h < 12 ? 'AM' : 'PM', g: String(g), G: String(h), h: pad(g), H: pad(h), i: pad(mi), s: pad(s),
		U: String(date.getTime() / 1000), c: `${y}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:${pad(s)}+00:00`,
		// (the site's UTC offset, +00:00 as c has it: wp_date() prints an offset-only zone's e and T as the offset)
		t: String(new Date(Date.UTC(y, mo, 0)).getUTCDate()), L: (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? '1' : '0',
		z: String(Math.round((Date.UTC(y, mo - 1, d) - Date.UTC(y, 0, 1)) / 86_400_000)), x: String(y), X: String(y),
		e: '+00:00', T: '+00:00', P: '+00:00', p: 'Z', O: '+0000', Z: '0', I: '0', u: '000000', v: '000',
	};
	let out = '';
	for (let i = 0; i < format.length; i++) {
		const ch = format[i];
		if (ch === '\\') { out += format[++i] ?? ''; continue; }
		out += map[ch] ?? ch;
	}
	return out;
}

// @ports wp-includes/functions.php current_time 7.2 (mysql format, site time = UTC + gmt_offset)
export const current_time_mysql = (gmt_offset = 0) => new Date(Date.now() + gmt_offset * 3600_000).toISOString().slice(0, 19).replace('T', ' ');

// @ports wp-includes/functions.php wp_removable_query_args 7.2
const REMOVABLE = ['activate', 'activated', 'admin_email_remind_later', 'approved', 'core-major-auto-updates-saved', 'deactivate', 'delete_count',
	'deleted', 'disabled', 'doing_wp_cron', 'enabled', 'error', 'hotkeys_highlight_first', 'hotkeys_highlight_last', 'ids', 'locked', 'message',
	'same', 'saved', 'settings-updated', 'skipped', 'spammed', 'trashed', 'unspammed', 'untrashed', 'update', 'updated', 'wp-post-new-reload'];
export const wp_removable_query_args = () => REMOVABLE;


// @ports wp-includes/functions.php add_query_arg 7.2 (new keys appended, existing ones replaced in place)
export function add_query_arg(args: Record<string, string | number>, url: string): string {
	const [base, query = ''] = url.split('?');
	const params = new URLSearchParams(query);
	for (const [k, v] of Object.entries(args)) params.set(k, String(v));
	const qs = params.toString();
	return qs ? `${base}?${qs}` : base;
}
// @ports wp-includes/functions.php wp_get_admin_notice 7.2 (no attributes)
export function wp_get_admin_notice(message: string, args: { type?: string; dismissible?: boolean; id?: string; additional_classes?: string[]; paragraph_wrap?: boolean } = {}): string {
	const classes = ['notice', ...(args.type?.trim() ? [`notice-${args.type.trim()}`] : []), ...(args.dismissible ? ['is-dismissible'] : []), ...(args.additional_classes ?? [])];
	const id = args.id?.trim() ? ` id="${esc_html(args.id.trim())}"` : '';
	const wrap = args.paragraph_wrap !== false;
	return `<div class="${[...new Set(classes)].join(' ')}"${id}>${wrap ? '<p>' : ''}${message}${wrap ? '</p>' : ''}</div>`;
}

// @ports wp-includes/functions.php wp_nonce_url 7.2
export const wp_nonce_url = (wp: WP, actionurl: string, action: string, name = '_wpnonce') =>
	esc_html(add_query_arg({ [name]: wp_create_nonce(wp, action) }, actionurl.replaceAll('&amp;', '&')));
// @ports wp-includes/functions.php remove_query_arg 7.2
export function remove_query_arg(keys: string[], url: string): string {
	const [base, query = ''] = url.split('?');
	const params = new URLSearchParams(query);
	for (const k of keys) params.delete(k);
	const qs = params.toString();
	return qs ? `${base}?${qs}` : base;
}

// @ports wp-includes/functions.php wp_json_encode 7.2
// PHP's json_encode: "/" escaped, non-ASCII as \u escapes, an empty array or object as [].
export function wp_json_encode(value: unknown, flags: { unescaped_slashes?: boolean; unescaped_unicode?: boolean; hex_tag?: boolean; hex_apos?: boolean; hex_quot?: boolean; hex_amp?: boolean } = {}): string {
	let out = JSON.stringify(value, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length ? [] : v)) ?? 'null';
	if (!flags.unescaped_slashes) out = out.replace(/\//g, '\\/');
	if (!flags.unescaped_unicode) out = out.replace(/[\u0080-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
	if (flags.hex_tag) out = out.replace(/</g, '\\u003C').replace(/>/g, '\\u003E');
	if (flags.hex_apos) out = out.replace(/'/g, '\\u0027');
	if (flags.hex_quot) out = out.replace(/\\"/g, '\\u0022');
	if (flags.hex_amp) out = out.replace(/&/g, '\\u0026');
	return out;
}

// @ports wp-includes/functions.php wp_unique_id 7.2
export const wp_unique_id = (wp: WP, prefix = '') => prefix + String(++wp.globals.id_counter);

// @ports wp-includes/functions.php wp_unique_prefixed_id 7.2
export function wp_unique_prefixed_id(wp: WP, prefix = ''): string {
	const n = (wp.globals.prefixed_ids.get(prefix) ?? 0) + 1;
	wp.globals.prefixed_ids.set(prefix, n);
	return prefix + String(n);
}

// @ports wp-includes/functions.php wp_unique_id_from_values 7.2
export const wp_unique_id_from_values = (data: unknown, prefix = '') =>
	prefix + createHash('md5').update(wp_json_encode(data)).digest('hex').slice(0, 8);

// @ports wp-includes/functions.php _wp_array_get 7.2
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function _wp_array_get(input: any, path: (string | number)[], default_value: any = null): any {
	let v = input;
	for (const key of path) {
		if (v === null || typeof v !== 'object' || !(key in v)) return default_value;
		v = v[key];
	}
	return v;
}
// @ports wp-includes/functions.php _wp_array_set 7.2
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function _wp_array_set(input: any, path: (string | number)[], value: unknown) {
	let v = input;
	path.slice(0, -1).forEach(key => { if (v[key] === null || typeof v[key] !== 'object') v[key] = {}; v = v[key]; });
	v[path[path.length - 1]] = value;
}

// @ports wp-includes/functions.php _wp_to_kebab_case 7.2 (ASCII words: "fontSize" -> "font-size", "accent5" -> "accent-5")
export const _wp_to_kebab_case = (s: string) =>
	(s.replace(/'/g, '').match(/[A-Z]?[a-z]+|[A-Z]+(?![a-z])|\d+/g) ?? []).join('-').toLowerCase();

// @ports wp-includes/functions.php wp_parse_args 7.2
export const wp_parse_args = <T extends object>(args: Partial<T> | undefined, defaults: T): T => ({ ...defaults, ...args });

// @ports wp-includes/functions.php wp_date 7.2 (the site's UTC offset; no named time zones yet)
export const wp_date = (wp: WP, format: string, timestamp: number) =>
	mysql2date(format, new Date(timestamp * 1000 + Number(wp.options.get('gmt_offset') ?? 0) * 3600_000).toISOString().slice(0, 19).replace('T', ' '));

// The local post date as a Unix timestamp (strtotime of get_the_date( 'c' )).
export const local_to_timestamp = (wp: WP, mysql: string) =>
	Date.parse(mysql.replace(' ', 'T') + 'Z') / 1000 - Number(wp.options.get('gmt_offset') ?? 0) * 3600;

// @ports wp-includes/formatting.php human_time_diff 7.2
export function human_time_diff(from: number, to = Math.floor(Date.now() / 1000)): string {
	const diff = Math.abs(to - from);
	const n = (value: number, one: string) => { const v = Math.max(1, Math.round(value)); return `${v} ${one}${v === 1 ? '' : 's'}`; };
	if (diff < 60) return n(diff, 'second');
	if (diff < 3600) return n(diff / 60, 'minute');
	if (diff < 86400) return n(diff / 3600, 'hour');
	if (diff < 604800) return n(diff / 86400, 'day');
	if (diff < 2592000) return n(diff / 604800, 'week');
	if (diff < 31536000) return n(diff / 2592000, 'month');
	return n(diff / 31536000, 'year');
}

// @ports wp-includes/functions.php number_format_i18n 7.2 (English: "," thousands, "." decimals)
export const number_format_i18n = (n: number, decimals = 0) =>
	n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: true });

// @ports wp-includes/functions.php size_format 7.2
export function size_format(bytes: number, decimals = 0): string | false {
	const quant: [string, number][] = [['TB', 1024 ** 4], ['GB', 1024 ** 3], ['MB', 1024 ** 2], ['KB', 1024], ['B', 1]];
	if (bytes === 0) return `${number_format_i18n(0, decimals)} B`;
	for (const [unit, mag] of quant) if (bytes >= mag) return `${number_format_i18n(bytes / mag, decimals)} ${unit}`;
	return false;
}

// What WordPress allows and how it names file types (src/wp-includes/media.json, npm run upstream media).
// @ports wp-includes/functions.php get_allowed_mime_types 7.2 (an administrator: unfiltered_html adds nothing for single sites)
export const get_allowed_mime_types = () => media_data.mime_types as Record<string, string>;
// @ports wp-includes/functions.php wp_get_mime_types 7.2
export const wp_get_mime_types = () => media_data.all_mime_types as Record<string, string>;

// @ports wp-includes/functions.php wp_ext2type 7.2
export function wp_ext2type(ext: string): string | undefined {
	ext = ext.toLowerCase();
	for (const [type, exts] of Object.entries(media_data.ext_types as Record<string, string[]>)) if (exts.includes(ext)) return type;
}

// @ports wp-includes/functions.php wp_check_filetype 7.2
export function wp_check_filetype(filename: string, mimes = get_allowed_mime_types()): { ext: string | false; type: string | false } {
	for (const [ext_preg, mime_match] of Object.entries(mimes)) {
		const m = new RegExp(`\\.(${ext_preg})$`, 'i').exec(filename);
		if (m) return { ext: m[1], type: mime_match };
	}
	return { ext: false, type: false };
}

export type UploadDir = { path: string; url: string; subdir: string; basedir: string; baseurl: string; error: false };
// @ports wp-includes/functions.php wp_upload_dir 7.2 (wp-content/uploads; "path" is the R2 key prefix)
// `time` is "Y-m-d H:i:s" (site time); the month folder comes from it, or from now.
export function wp_upload_dir(wp: WP, time: string | null = null): UploadDir {
	const basedir = 'wp-content/uploads', baseurl = `${wp.siteurl}/wp-content/uploads`;
	let subdir = '';
	if ((wp.options.get('uploads_use_yearmonth_folders') ?? '1') === '1') {
		const t = time ?? current_time_mysql(Number(wp.options.get('gmt_offset') ?? 0));
		subdir = `/${t.slice(0, 4)}/${t.slice(5, 7)}`;
	}
	return { path: basedir + subdir, url: baseurl + subdir, subdir, basedir, baseurl, error: false };
}

// The file names in an uploads folder (one level, as scandir() lists it).
async function list_folder(wp: WP, dir: string): Promise<string[]> {
	const names: string[] = [];
	for (let cursor: string | undefined, more = true; more;) {
		const page = await wp.env.UPLOADS.list({ prefix: `${dir}/`, delimiter: '/', cursor });
		for (const o of page.objects) names.push(o.key.slice(dir.length + 1));
		more = page.truncated; cursor = page.truncated ? page.cursor : undefined;
	}
	return names;
}

// @ports wp-includes/functions.php wp_unique_filename 7.2 (R2 folder; no alternate output formats)
// @ports wp-includes/functions.php _wp_check_existing_file_names 7.2
// `attachment_filename`: a sub-size sideloaded for this original keeps its plain name when it can
// (WP_REST_Attachments_Controller::filter_wp_unique_filename).
export async function wp_unique_filename(wp: WP, dir: string, filename: string, attachment_filename = ''): Promise<string> {
	const { sanitize_file_name } = await import('./formatting');
	filename = await sanitize_file_name(filename);
	const dot = filename.lastIndexOf('.');
	const ext = dot > 0 ? filename.slice(dot) : '';
	const fname = dot > 0 ? filename.slice(0, dot) : filename;
	let number: number | '' = '';
	if (fname && /-(?:\d+x\d+|scaled|rotated)$/.test(fname)) { number = 1; filename = `${fname}-1${ext}`; }
	const files = await list_folder(wp, dir);
	const exists = new Set(files);
	const lc_ext = ext.toLowerCase();
	let lc_filename = ext && lc_ext !== ext ? filename.replace(new RegExp(`${ext.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), lc_ext) : null;
	const bump = (name: string, e: string) => { const next = Number(number) + 1; const out = name.split(`-${number}${e}`).join(`-${next}${e}`); return out === name ? name.split(`${number}${e}`).join(`-${next}${e}`) : out; };
	while (exists.has(filename) || (lc_filename && exists.has(lc_filename))) {
		if (lc_filename) lc_filename = bump(lc_filename, lc_ext);
		filename = `${number}${ext}` === '' ? `${filename}-${Number(number) + 1}` : bump(filename, ext);
		number = Number(number) + 1;
	}
	if (lc_filename) filename = lc_filename;
	const taken_by_size = (name: string) => {
		const d = name.lastIndexOf('.');
		const f = d > 0 ? name.slice(0, d) : name, e = d > 0 ? name.slice(d) : '';
		if (!f) return false;
		const re = new RegExp(`^${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(?:\\d+x\\d+|scaled|rotated)${e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
		return files.some(x => re.test(x));
	};
	for (let i = 0; fname && ext && i <= files.length && taken_by_size(filename); i++) { filename = bump(filename, lc_ext); number = Number(number) + 1; }
	if (attachment_filename && typeof number === 'number') {
		const d = filename.lastIndexOf('.');
		const m = new RegExp(`(.*)-(\\d+x\\d+|scaled)-${number}$`).exec(filename.slice(0, d));
		const orig = attachment_filename.slice(0, attachment_filename.lastIndexOf('.'));
		if (m && m[1] === orig && !exists.has(`${m[1]}-${m[2]}${filename.slice(d)}`)) return `${m[1]}-${m[2]}${filename.slice(d)}`;
	}
	return filename;
}

// @ports wp-includes/functions.php wp_check_filetype_and_ext 7.2 (images by their bytes; a PDF must look like one)
export async function wp_check_filetype_and_ext(bytes: Uint8Array, filename: string): Promise<{ ext: string | false; type: string | false; proper_filename: string | false }> {
	const { wp_get_image_mime } = await import('./class-wp-image-editor');
	let { ext, type } = wp_check_filetype(filename);
	let proper_filename: string | false = false;
	let real_mime: string | false = false;
	if (type && type.startsWith('image/')) {
		real_mime = wp_get_image_mime(bytes);
		if (real_mime && (real_mime !== type || ['heif', 'heics', 'heifs'].includes(String(ext)))) {
			const mime_to_ext: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/bmp': 'bmp', 'image/tiff': 'tif', 'image/webp': 'webp', 'image/avif': 'avif', 'image/heic': 'heic', 'image/heif': 'heif', 'image/x-icon': 'ico' };
			if (mime_to_ext[real_mime]) {
				const parts = filename.split('.'); parts.pop(); parts.push(mime_to_ext[real_mime]);
				const renamed = parts.join('.');
				if (renamed !== filename) proper_filename = renamed;
				({ ext, type } = wp_check_filetype(renamed));
			} else { ext = false; type = false; }
		}
	}
	if (type === 'application/pdf' && String.fromCharCode(...bytes.slice(0, 5)) !== '%PDF-') { ext = false; type = false; }
	if (type && !Object.values(get_allowed_mime_types()).includes(type)) { ext = false; type = false; }
	return { ext, type, proper_filename };
}

// ---------------------------------------------------------------------------------------------
// Timezones: PHP's zone list (from the reference, src/wp-admin/settings.json) and offsets from Intl.

let zones: string[] | null = null;
// @ports wp-includes/functions.php timezone_identifiers_list 7.2 (DateTimeZone::ALL_WITH_BC as wp_timezone_choice lists it)
export const timezone_identifiers = () => (zones ??= [...settings_dump.timezones.matchAll(/<option value="([^"]+)"/g)].map(m => m[1]).filter(z => !z.startsWith('UTC') || z === 'UTC'));

// A zone's UTC offset in hours at a moment (DST included).
export function timezone_offset(zone: string, at = Date.now()): number {
	try {
		const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(new Date(at)).find(p => p.type === 'timeZoneName')?.value ?? 'GMT';
		const m = name.match(/GMT([+-])(\d{2}):(\d{2})/);
		return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) + Number(m[3]) / 60) : 0;
	} catch { return 0; }
}

// @ports wp-includes/functions.php wp_timezone_override_offset 7.2 (gmt_offset follows timezone_string)
export function wp_timezone_override_offset(options: Map<string, string>) {
	const zone = options.get('timezone_string');
	if (zone && timezone_identifiers().includes(zone)) options.set('gmt_offset', String(timezone_offset(zone)));
}

// @ports wp-includes/functions.php wp_nonce_field 7.2 (returned, not echoed)
// @ports wp-includes/functions.php wp_referer_field 7.2 (this request, as esc_url prints it)
export const wp_nonce_field = (wp: WP, action: string, name = '_wpnonce', referer = true) => `<input type="hidden" id="${name}" name="${name}" value="${wp_create_nonce(wp, action)}" />`
	+ (referer ? `<input type="hidden" name="_wp_http_referer" value="${esc_url(remove_query_arg(['_wp_http_referer'], wp.url.pathname + wp.url.search))}" />` : '');
