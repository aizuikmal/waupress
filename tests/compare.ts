// Side-by-side check: run the same steps on the reference PHP site and on ours,
// screenshot both, and count differing pixels. Diff images go to tests/out/<name>/.
import { type Browser, type Page, type Route, expect } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { SECRETS_FILE } from '../tools/local-site';
import './keep-alive'; // fetch() without kept-alive sockets (tests/keep-alive.ts)

export const REF = process.env.REF_URL ?? 'http://localhost:8081';
export const OURS = process.env.OURS_URL ?? 'http://localhost:8084';

// The theme's branding (src/brand.ts): on with BRAND_THEME=1 in this environment, else in the site's secrets file (what
// our server reads: .dev.vars, or .env on the Node.js adapter).
export const BRAND_THEME = process.env.BRAND_THEME !== undefined ? process.env.BRAND_THEME === '1'
	: existsSync(SECRETS_FILE) && /^BRAND_THEME\s*=\s*["']?1["']?\s*$/m.test(readFileSync(SECRETS_FILE, 'utf8'));
// Where ours then prints BINA and the reference Divi: masked on both sides of every comparison (none match while off, or
// with another theme active).
export const BRAND_THEME_MASK = [
	'#toplevel_page_et_divi_options > a .wp-menu-name', '#toplevel_page_et_divi_options > a .wp-menu-image', // admin menu label, icon
	'#toplevel_page_et_divi_options a[href$="post_type=et_pb_layout"]', // "Divi Library"
	'#epanel-title', '#message.updated strong', // Theme Options title and mark, "Divi settings saved."
	'#logo', '#footer-info', // the public site's default logo, the footer credits
	'span.post-state', '.row-actions .divi', // posts lists: the "Divi" state, "Edit With Divi"
	'#accordion-section-themes', // the Customizer's active theme
];

// A 1×1 grey PNG.
const GREY = PNG.sync.write(Object.assign(new PNG({ width: 1, height: 1 }), { data: Buffer.from([0xc3, 0xc4, 0xc7, 0xff]) }));

// Google Fonts are on the internet too, and pages ask for them in <link>s that block rendering and the scripts after them:
// Divi's Open Sans in wp-admin (et-core-main-fonts: the Customizer, the Dashboard), its theme fonts on the site and in the
// Customizer's preview. While Google does not answer, the Customizer's scripts never run (no panels: divi-customizer timed
// out waiting for Divi's panel), its preview never reports back (customize-widgets: "this particular page does not display
// them"), and a side that got no font is in the fallback face (divi-dashboard 4.78% off), all three in the same five minutes
// of one run. So each URL is fetched once (two tries, 15s each) and both sites get that same answer; when Google cannot be
// reached, both get an empty stylesheet (no font file), and the URL is tried again two minutes later.
type Answer = { status: number; headers: Record<string, string>; body: Buffer };
const FONTS = new Map<string, { at: number; answer: Promise<Answer> }>();
async function fetch_font(route: Route): Promise<Answer> {
	for (let i = 0; i < 2; i++) {
		try {
			const res = await route.fetch({ timeout: 15_000 });
			if (res.status() < 500) {
				// (the body comes decoded: without the encoding and length it was sent with)
				const headers = Object.fromEntries(Object.entries(res.headers()).filter(([k]) => !['content-encoding', 'content-length', 'transfer-encoding'].includes(k)));
				return { status: res.status(), headers, body: await res.body() };
			}
		} catch { /* once more */ }
		await new Promise(r => setTimeout(r, 1000));
	}
	const css = route.request().url().includes('fonts.googleapis.com');
	return { status: css ? 200 : 404, headers: { 'content-type': css ? 'text/css' : 'text/plain', 'access-control-allow-origin': '*', 'x-test': 'google-unreachable' }, body: Buffer.from(css ? '/* Google Fonts did not answer */' : '') };
}
export async function google_fonts(route: Route) {
	const url = route.request().url();
	const cached = FONTS.get(url);
	let entry = cached;
	if (!cached || ((await cached.answer).headers['x-test'] === 'google-unreachable' && Date.now() - cached.at > 120_000)) {
		entry = { at: Date.now(), answer: fetch_font(route) };
		FONTS.set(url, entry);
	}
	await route.fulfill(await entry!.answer).catch(() => {}); // (the page may have gone on meanwhile)
}

type Steps = (page: Page, base: string) => Promise<void>;
type Options = {
	mask?: string[];      // selectors to black out on both sides (logo, dates, …)
	maxRatio?: number;    // share of pixels allowed to differ (default 0.5%)
	width?: number;       // viewport width (default 1280; 375 for a phone)
};

export async function compare(browser: Browser, name: string, steps: Steps, opts: Options = {}) {
	const shots: Buffer[] = [];
	for (const base of [REF, OURS]) {
		const context = await browser.newContext({ viewport: { width: opts.width ?? 1280, height: 800 } });
		// Gravatar is on the internet and sometimes slow: both sites get the same local grey image instead.
		await context.route('https://secure.gravatar.com/**', route => route.fulfill({ contentType: 'image/png', body: GREY }));
		await context.route(/^https?:\/\/fonts\.(googleapis|gstatic)\.com\//, google_fonts);
		const page = await context.newPage();
		await steps(page, base);
		await page.addStyleTag({ content: '*{animation:none!important;transition:none!important;caret-color:transparent!important}' });
		// Every image of the page loaded and decoded before the shot. An image below the 800px viewport that is decoding="async"
		// (WordPress's default) or loading="lazy" is decoded only when the full-page shot resizes the viewport, and the capture
		// can land before it paints: a blank where it goes, on whichever side lost the race (site-editor-footer-reset and
		// front-home both 3.09% off, the home page's third featured image; bina-case-blog-1-in 17%). At most 10s.
		await page.evaluate(`Promise.race([
			Promise.all([...document.images].map(i => { if (i.loading === 'lazy') i.loading = 'eager'; i.decoding = 'sync'; return i.decode().catch(() => {}); })),
			new Promise(r => setTimeout(r, 10000)),
		])`).catch(() => {});
		const mask = [...(opts.mask ?? []), ...(BRAND_THEME ? BRAND_THEME_MASK : [])];
		shots.push(await page.screenshot({ fullPage: true, mask: mask.map(s => page.locator(s)) }));
		await context.close();
	}
	const [a, b] = shots.map(s => PNG.sync.read(s));
	const width = Math.max(a.width, b.width), height = Math.max(a.height, b.height);
	const [pa, pb] = [a, b].map(img => pad(img, width, height));
	const diff = new PNG({ width, height });
	const changed = pixelmatch(pa.data, pb.data, diff.data, width, height, { threshold: 0.1 });
	const ratio = changed / (width * height);

	const dir = `tests/out/${name}`;
	mkdirSync(dir, { recursive: true });
	writeFileSync(`${dir}/ref.png`, shots[0]);
	writeFileSync(`${dir}/ours.png`, shots[1]);
	writeFileSync(`${dir}/diff.png`, PNG.sync.write(diff));
	console.log(`${name}: ${(ratio * 100).toFixed(2)}% pixels differ (${a.width}x${a.height} vs ${b.width}x${b.height})`);
	expect(ratio, `${name}: see ${dir}/diff.png`).toBeLessThanOrEqual(opts.maxRatio ?? 0.005);
}

function pad(img: PNG, width: number, height: number): PNG {
	if (img.width === width && img.height === height) return img;
	const out = new PNG({ width, height, fill: true });
	PNG.bitblt(img, out, 0, 0, img.width, img.height, 0, 0);
	return out;
}
