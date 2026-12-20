// Worker entry. WordPress's static files (public/) are served before this runs; every
// request that reaches here is a "PHP" route, mapped to the TS file of the same name.
import { Hono } from 'hono';
import type { Env } from './env';

const app = new Hono<{ Bindings: Env }>();

app.get('/', c => c.text('WauPress is running. Front end arrives in Feature 5.'));

app.notFound(c => c.text('Not Found', 404));

export default app;
