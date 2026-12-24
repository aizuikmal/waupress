// Side-by-side check: run the same steps on the reference PHP site and on ours,
// screenshot both, and count differing pixels. Diff images go to tests/out/<name>/.
import { type Browser, type Page, expect } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { SECRETS_FILE } from '../tools/local-site';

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
		const page = await context.newPage();
		await steps(page, base);
		await page.addStyleTag({ content: '*{animation:none!important;transition:none!important;caret-color:transparent!important}' });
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
