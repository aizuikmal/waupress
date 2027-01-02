// The Theme Options' tabs and options as our server lists them (et_load_core_options), with the theme's branding off and
// on (BRAND_THEME, src/brand.ts), for tests/divi-epanel.spec.ts: printed as JSON. The site's data is not read (an empty
// database: no pages, no categories, no saved options), only which tabs and options the list has.
//   npx tsx tests/epanel-tabs.ts
import '../src/index'; // (the Worker's modules in their order: options_divi.ts alone hits an import cycle)
const { et_load_core_options } = await import('../src/wp-content/themes/Divi/options_divi');
const statement = { bind: () => statement, all: async () => ({ results: [] }), first: async () => null, raw: async () => [], run: async () => ({}) };
const out: Record<string, { tabs: string[]; main_tabs: string[]; ids: string[] }> = {};
for (const BRAND_THEME of ['0', '1']) {
	const wp = { env: { BRAND_THEME }, db: { prepare: () => statement }, options: new Map(), globals: {}, siteurl: 'http://localhost',
		url: new URL('http://localhost/wp-admin/admin.php?page=et_divi_options') } as unknown as Parameters<typeof et_load_core_options>[0];
	const { options, tabs, main_tabs } = await et_load_core_options(wp);
	out[BRAND_THEME] = { tabs: tabs.map(([slug]) => slug), main_tabs, ids: options.flatMap(o => (o && typeof o === 'object' && 'id' in o ? [String(o.id)] : [])) };
}
console.log(JSON.stringify(out));
