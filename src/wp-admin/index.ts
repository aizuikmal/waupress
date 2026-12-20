// ← wp-admin/index.php (Dashboard). Placeholder until Feature 2 builds the admin shell.
import { html } from '../html';
import { wp_create_nonce } from '../wp-includes/pluggable';
import { nocache_headers, site_url, type WP } from '../wp-settings';

export function dashboard(wp: WP): Response {
	const logout = site_url(wp, `wp-login.php?action=logout&_wpnonce=${wp_create_nonce(wp, 'log-out')}`);
	const body = html`<!DOCTYPE html><html lang="en-US"><head><meta charset="UTF-8" /><title>Dashboard</title></head>
<body><p>Logged in as <strong>${wp.user!.display_name}</strong>. The dashboard arrives in Feature 2.</p>
<p><a id="logout" href="${logout}">Log Out</a></p></body></html>`;
	return new Response(body.value, { headers: { ...nocache_headers, 'Content-Type': 'text/html; charset=UTF-8' } });
}
