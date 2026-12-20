// Worker entry. WordPress's static files (public/) are served before this runs; every
// request that reaches here is a "PHP" route, handled by the TS file of the same name.
import { Hono } from 'hono';
import type { Env } from './env';
import { dashboard } from './wp-admin';
import { admin_ajax } from './wp-admin/admin-ajax';
import { post_php } from './wp-admin/post';
import { auth_redirect } from './wp-includes/pluggable';
import { bootstrap } from './wp-settings';
import { wpLogin } from './wp-login';

const app = new Hono<{ Bindings: Env }>();

app.all('/wp-login.php', async c => wpLogin(c, await bootstrap(c.env, c.req.raw)));

app.get('/wp-admin', c => c.redirect('/wp-admin/', 301));
app.get('/wp-admin/', async c => {
	const wp = await bootstrap(c.env, c.req.raw);
	return auth_redirect(wp) ?? dashboard(wp);
});

app.all('/wp-admin/admin-ajax.php', async c => admin_ajax(c, await bootstrap(c.env, c.req.raw)));
app.all('/wp-admin/post.php', async c => {
	const wp = await bootstrap(c.env, c.req.raw);
	return auth_redirect(wp) ?? post_php(c, wp);
});

app.get('/', c => c.text('WauPress is running. Front end arrives in Feature 5.'));

app.notFound(c => c.text('Not Found', 404));

export default app;
