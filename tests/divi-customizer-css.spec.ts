// Divi's Customizer CSS against Divi: each option set in tests/fixtures/divi/customizer-cases.json (defaults, every
// option changed, each header style, the fonts) through et_divi_add_customizer_css, as ET_Core_PageResource keeps it
// (npm run upstream divi-customizer-css).
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
// The app's own entry first: it loads the modules in the order the Worker does (Divi's PageResource on its own enters an
// import cycle through the theme functions).
import '../src/index';
import { maybe_serialize, type PhpValue } from '../src/php';
import { customizer_css_resource_data } from '../src/wp-content/themes/Divi/core/components/PageResource';
import type { WP } from '../src/wp-settings';

const dir = `${process.cwd()}/tests/fixtures/divi`;
const cases = JSON.parse(readFileSync(`${dir}/customizer-cases.json`, 'utf8')) as Record<string, PhpValue>[];
const expected = JSON.parse(readFileSync(`${dir}/customizer-css.json`, 'utf8')) as string[];
// The theme's served files (the fonts' list, core/json-data/google-fonts.json), as the Worker's assets give them.
// The other options the fonts read (uploaded fonts, Google API settings, the fonts' cache): not set.
const NO_ROWS = { prepare: () => ({ bind: () => ({ first: async () => null }) }) };
const ASSETS = { fetch: async (req: Request) => new Response(readFileSync(`${process.cwd()}/public${new URL(req.url).pathname}`)) };

test('Divi: the Customizer CSS, as Divi makes it', async () => {
	for (const [i, options] of cases.entries()) {
		const wp = { options: new Map([['et_divi', maybe_serialize(options)], ['template', 'Divi'], ['stylesheet', 'Divi']]), globals: {}, siteurl: 'http://localhost', env: { ASSETS }, db: NO_ROWS } as unknown as WP;
		expect(await customizer_css_resource_data(wp), `case ${i}: ${JSON.stringify(options).slice(0, 120)}`).toBe(expected[i]);
	}
});
