// Activate a theme on both local sites through their Themes screen, as an admin would (tests and diffs).
//   npx tsx tools/activate-theme.ts twentytwentyfive
export {};
const [slug] = process.argv.slice(2);
if (!slug) throw new Error('usage: activate-theme.ts <stylesheet>');
for (const base of [process.env.REF_URL ?? 'http://localhost:8081', process.env.OURS_URL ?? 'http://localhost:8084']) {
	const jar = new Map<string, string>();
	const send = async (url: string, init: RequestInit = {}) => {
		const res = await fetch(url, { ...init, redirect: 'manual', headers: { ...(init.headers ?? {}), cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
		for (const c of (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)); }
		return res;
	};
	await send(`${base}/wp-login.php`);
	await send(`${base}/wp-login.php`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ log: 'admin', pwd: 'admin', 'wp-submit': 'Log In', testcookie: '1' }).toString() });
	const html = await (await send(`${base}/wp-admin/themes.php`)).text();
	const href = html.match(new RegExp(`href="([^"]*action=activate&#038;stylesheet=${slug}&#038;_wpnonce=[0-9a-f]+)"`))?.[1]?.replaceAll('&#038;', '&');
	if (!href) { console.log(`${base}: ${slug} is active already (or missing)`); continue; }
	const res = await send(href);
	console.log(`${base}: ${res.status} ${res.headers.get('location')}`);
}
