// Worker entry. WordPress's static files (public/) are served before this runs; every
// request that reaches here is a "PHP" route, handled by the TS file of the same name.
import { Hono, type Context } from 'hono';
import type { Env } from './env';
import { dashboard } from './wp-admin';
import { admin_ajax } from './wp-admin/admin-ajax';
import { post_new_php, post_php } from './wp-admin/post';
import { edit_php } from './wp-admin/edit';
import { auth_redirect } from './wp-includes/pluggable';
import { bootstrap, type WP } from './wp-settings';
import { wp_user_settings } from './wp-includes/option';
import { set_screen_options } from './wp-admin/includes/misc';
import { wpLogin } from './wp-login';
import { template_canvas } from './wp-includes/template-canvas';
import { wp_comments_post } from './wp-comments-post';
import { serve_request } from './wp-includes/rest-api/class-wp-rest-server';

const app = new Hono<{ Bindings: Env }>();

app.all('/wp-comments-post.php', async c => wp_comments_post(c, await bootstrap(c.env, c.req.raw)));
app.all('/wp-login.php', async c => wpLogin(c, await bootstrap(c.env, c.req.raw)));

app.get('/wp-admin', c => c.redirect('/wp-admin/', 301));
// Admin pages: logged in, then admin_init's wp_user_settings(), then the page.
const admin = (page: (c: Context, wp: WP) => Promise<Response>) => async (c: Context) => {
	const wp = await bootstrap(c.env, c.req.raw);
	const login = auth_redirect(wp);
	if (login) return login;
	await wp_user_settings(wp);
	return (await set_screen_options(c, wp)) ?? page(c, wp);
};

app.get('/wp-admin/', admin((_c, wp) => dashboard(wp)));

app.all('/wp-admin/admin-ajax.php', async c => admin_ajax(c, await bootstrap(c.env, c.req.raw)));
app.all('/wp-admin/post.php', admin(post_php));
app.get('/wp-admin/post-new.php', admin((_c, wp) => post_new_php(wp)));

app.all('/wp-admin/edit.php', admin((_c, wp) => edit_php(wp)));

// The REST API: /wp-json/<route>, or ?rest_route=<route> on any URL (plain permalinks).
app.all('/wp-json', async c => serve_request(await bootstrap(c.env, c.req.raw), '/'));
app.all('/wp-json/*', async c => serve_request(await bootstrap(c.env, c.req.raw), decodeURIComponent(new URL(c.req.url).pathname.slice('/wp-json'.length)) || '/'));

app.get('/', async c => {
	const rest_route = new URL(c.req.url).searchParams.get('rest_route');
	if (rest_route !== null) return serve_request(await bootstrap(c.env, c.req.raw), rest_route || '/');
	return template_canvas(await bootstrap(c.env, c.req.raw));
});

// Everything else is the public site (wp-blog-header.php): WP::main, then the template.
app.get('*', async c => template_canvas(await bootstrap(c.env, c.req.raw)));

app.notFound(c => c.text('Not Found', 404));

export default app;
