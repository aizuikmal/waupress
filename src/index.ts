// Worker entry. WordPress's static files (public/) are served before this runs; every
// request that reaches here is a "PHP" route, handled by the TS file of the same name.
import { Hono, type Context } from 'hono';
import type { Env } from './env';
import { dashboard } from './wp-admin';
import { admin_ajax } from './wp-admin/admin-ajax';
import { post_new_php, post_php } from './wp-admin/post';
import { edit_php } from './wp-admin/edit';
import { edit_tags_php } from './wp-admin/edit-tags';
import { term_php } from './wp-admin/term';
import { users_php } from './wp-admin/users';
import { themes_php } from './wp-admin/themes';
import { plugin_page } from './wp-admin/admin';
import { nav_menus_php } from './wp-admin/nav-menus';
import { widgets_php } from './wp-admin/widgets';
import { site_editor_php } from './wp-admin/site-editor';
import { customize_php } from './wp-admin/customize';
import { options_php } from './wp-admin/options';
import { options_general_php } from './wp-admin/options-general';
import { options_writing_php } from './wp-admin/options-writing';
import { options_reading_php } from './wp-admin/options-reading';
import { options_discussion_php } from './wp-admin/options-discussion';
import { options_media_php } from './wp-admin/options-media';
import { options_permalink_php } from './wp-admin/options-permalink';
import { options_privacy_php } from './wp-admin/options-privacy';
import { user_new_php } from './wp-admin/user-new';
import { user_edit_php } from './wp-admin/user-edit';
import { upload_php } from './wp-admin/upload';
import { media_new_php } from './wp-admin/media-new';
import { async_upload_php } from './wp-admin/async-upload';
import { auth_redirect } from './wp-includes/pluggable';
import { bootstrap, type WP } from './wp-settings';
import { wp_user_settings } from './wp-includes/option';
import { set_screen_options } from './wp-admin/includes/misc';
import { do_action } from './wp-includes/plugin';
import { parse_request } from './php';
import { wpLogin } from './wp-login';
import { template_canvas } from './wp-includes/template-canvas';
import { wp_comments_post } from './wp-comments-post';
import { serve_request } from './wp-includes/rest-api/class-wp-rest-server';
import './wp-includes/class-wp-embed'; // $GLOBALS['wp_embed'] = new WP_Embed(): its the_content filters and the [embed] placeholder

const app = new Hono<{ Bindings: Env }>();

app.all('/wp-comments-post.php', async c => wp_comments_post(c, await bootstrap(c.env, c.req.raw)));
app.all('/wp-login.php', async c => wpLogin(c, await bootstrap(c.env, c.req.raw)));

app.get('/wp-admin', c => c.redirect('/wp-admin/', 301));
// Admin pages: logged in, then admin_init (wp_user_settings(), then the theme's callbacks), then the page.
const admin = (page: (c: Context, wp: WP) => Promise<Response>) => async (c: Context) => {
	const wp = await bootstrap(c.env, c.req.raw);
	const login = auth_redirect(wp);
	if (login) return login;
	await wp_user_settings(wp);
	await do_action(wp, 'admin_init');
	if (wp.exit) return wp.exit;
	return (await set_screen_options(c, wp)) ?? page(c, wp);
};

app.get('/wp-admin/', admin((_c, wp) => dashboard(wp)));

app.all('/wp-admin/admin-ajax.php', async c => admin_ajax(c, await bootstrap(c.env, c.req.raw)));
app.all('/wp-admin/post.php', admin(post_php));
app.get('/wp-admin/post-new.php', admin((_c, wp) => post_new_php(wp)));

app.all('/wp-admin/edit.php', admin((_c, wp) => edit_php(wp)));
app.all('/wp-admin/upload.php', admin((_c, wp) => upload_php(wp)));
app.all('/wp-admin/edit-tags.php', admin(async (c, wp) => edit_tags_php(wp, c.req.method === 'POST' ? await c.req.formData() : null)));
app.get('/wp-admin/term.php', admin((_c, wp) => term_php(wp)));
app.all('/wp-admin/user-new.php', admin(async (c, wp) => user_new_php(wp, c.req.method === 'POST' ? await c.req.formData() : null)));
app.all('/wp-admin/profile.php', admin(async (c, wp) => user_edit_php(wp, c.req.method === 'POST' ? await c.req.formData() : null, true)));
app.all('/wp-admin/user-edit.php', admin(async (c, wp) => user_edit_php(wp, c.req.method === 'POST' ? await c.req.formData() : null, false)));
app.all('/wp-admin/options.php', admin(async (c, wp) => options_php(wp, c.req.method === 'POST' ? await c.req.formData() : null)));
app.get('/wp-admin/options-general.php', admin((_c, wp) => options_general_php(wp)));
app.get('/wp-admin/options-writing.php', admin((_c, wp) => options_writing_php(wp)));
app.get('/wp-admin/options-reading.php', admin((_c, wp) => options_reading_php(wp)));
app.get('/wp-admin/options-discussion.php', admin((_c, wp) => options_discussion_php(wp)));
app.get('/wp-admin/options-media.php', admin((_c, wp) => options_media_php(wp)));
app.all('/wp-admin/options-permalink.php', admin(async (c, wp) => options_permalink_php(wp, c.req.method === 'POST' ? await c.req.formData() : null)));
app.all('/wp-admin/options-privacy.php', admin(async (c, wp) => options_privacy_php(wp, c.req.method === 'POST' ? await c.req.formData() : null)));
app.get('/wp-admin/themes.php', admin((_c, wp) => (new URL(_c.req.url).searchParams.has('page') ? plugin_page(wp, 'themes.php') : themes_php(wp))));
app.all('/wp-admin/admin.php', admin(async (c, wp) => plugin_page(wp, 'admin.php', c.req.method === 'POST' ? parse_request(await c.req.parseBody({ all: true }) as Record<string, string>) : {})));
app.get('/wp-admin/widgets.php', admin(async (_c, wp) => widgets_php(wp)));
app.all('/wp-admin/nav-menus.php', admin(async (c, wp) => nav_menus_php(wp, c.req.method === 'POST' ? await c.req.formData() : null)));
app.get('/wp-admin/site-editor.php', admin((_c, wp) => site_editor_php(wp)));
app.get('/wp-admin/customize.php', admin((_c, wp) => customize_php(wp)));
app.all('/wp-admin/users.php', admin(async (c, wp) => users_php(wp, c.req.method === 'POST' ? await c.req.formData() : null)));
app.post('/wp-admin/async-upload.php', admin(async (c, wp) => async_upload_php(wp, await c.req.formData())));
app.all('/wp-admin/media-new.php', admin(async (c, wp) => media_new_php(wp, c.req.method === 'POST' ? await c.req.formData() : null)));

// The REST API: /wp-json/<route>, or ?rest_route=<route> on any URL (plain permalinks).
app.all('/wp-json', async c => serve_request(await bootstrap(c.env, c.req.raw), '/'));
app.all('/wp-json/*', async c => serve_request(await bootstrap(c.env, c.req.raw), decodeURIComponent(new URL(c.req.url).pathname.slice('/wp-json'.length)) || '/'));

// Uploaded files, and the CSS Divi keeps in wp-content/et-cache. In PHP WordPress the web server sends these straight
// from disk; here they live in R2.
const r2_file = async (c: Context<{ Bindings: Env }>) => {
	const key = decodeURIComponent(new URL(c.req.url).pathname.slice(1));
	const obj = await c.env.UPLOADS.get(key, { onlyIf: c.req.raw.headers, range: c.req.raw.headers });
	if (!obj) return template_canvas(await bootstrap(c.env, c.req.raw)); // no such file: WordPress's 404 page
	const headers = new Headers({ etag: obj.httpEtag, 'last-modified': obj.uploaded.toUTCString(), 'accept-ranges': 'bytes' });
	obj.writeHttpMetadata(headers);
	if (!('body' in obj)) return new Response(null, { status: 304, headers });
	if (c.req.header('range') && obj.range && 'offset' in obj.range) {
		const { offset = 0, length = obj.size - offset } = obj.range as { offset?: number; length?: number };
		headers.set('content-range', `bytes ${offset}-${offset + length - 1}/${obj.size}`);
		return new Response(obj.body, { status: 206, headers });
	}
	return new Response(obj.body, { headers });
};
app.get('/wp-content/uploads/*', r2_file);
app.get('/wp-content/et-cache/*', r2_file);

app.get('/', async c => {
	const rest_route = new URL(c.req.url).searchParams.get('rest_route');
	if (rest_route !== null) return serve_request(await bootstrap(c.env, c.req.raw), rest_route || '/');
	return template_canvas(await bootstrap(c.env, c.req.raw));
});

// A dev sweep's page (X-Wau-Not-Ported: list): the settings not ported yet listed at the end instead of stopping the page.
async function public_page(c: Context<{ Bindings: Env }>): Promise<Response> {
	const wp = await bootstrap(c.env, c.req.raw);
	if (!wp.not_ported) return template_canvas(wp);
	const res = await template_canvas(wp);
	const body = await res.text();
	return new Response(`${body}\n<!-- wau-not-ported ${JSON.stringify(wp.not_ported).replaceAll('--', '\\u002d\\u002d')} -->\n`, { status: res.status, headers: (h => (h.delete('content-length'), h))(new Headers(res.headers)) });
}

// Everything else is the public site (wp-blog-header.php): WP::main, then the template.
app.get('*', public_page);
// A POST to a page shows the page, as WordPress does (the Customizer's preview frame POSTs the settings being edited).
app.post('*', async c => template_canvas(await bootstrap(c.env, c.req.raw)));

app.notFound(c => c.text('Not Found', 404));
// An error that carries its answer (WP_Exit: PHP's exit after a redirect) answers with it, as Hono's own handler does; a dev
// sweep sees what stopped the page (the message only).
app.onError((err, c) => {
	if ('getResponse' in err && typeof err.getResponse === 'function') return err.getResponse() as Response;
	return c.req.header('x-wau-not-ported') === 'list' ? c.text(`wau-error: ${err.message}`, 500) : c.text('Internal Server Error', 500);
});

export default app;
