// ← wp-includes/functions.php
import { html, raw, type Html } from '../html';
import { nocache_headers, type WP } from '../wp-settings';
import { blake2b } from '@noble/hashes/blake2b';
import { wp_check_password, wp_create_nonce } from './pluggable';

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

// @ports wp-includes/functions.php _default_wp_die_handler 7.2
export function wp_die(message: Html, title: string, status = 500): Response {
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
	<div class="wp-die-message">${message}</div></body>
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
	return wp_die(html`The link you followed has expired.`, 'Something went wrong.', 403);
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
