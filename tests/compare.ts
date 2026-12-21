// Side-by-side check: run the same steps on the reference PHP site and on ours,
// screenshot both, and count differing pixels. Diff images go to tests/out/<name>/.
import { type Browser, type Page, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

export const REF = process.env.REF_URL ?? 'http://localhost:8081';
export const OURS = process.env.OURS_URL ?? 'http://localhost:8084';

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
		shots.push(await page.screenshot({ fullPage: true, mask: (opts.mask ?? []).map(s => page.locator(s)) }));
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
