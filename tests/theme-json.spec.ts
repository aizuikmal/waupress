// The theme.json engine (WP_Theme_JSON, its resolver) against WordPress, for every installed theme: what each
// origin resolves to, the merged settings and styles, the global stylesheet and every block's CSS, with and
// without user styles on top (tests/fixtures/theme-json, npm run upstream theme-json).
import { expect, test } from '@playwright/test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WP_Theme_JSON } from '../src/wp-includes/class-wp-theme-json';
import { get_fonts_from_theme_json, wp_print_font_faces } from '../src/wp-includes/fonts';
import { get_block_data, get_core_data, get_merged_data, get_theme_data, get_user_data, resolve_theme_file_uris, theme_env, type ThemeSource } from '../src/wp-includes/class-wp-theme-json-resolver';

const ROOT = process.cwd();
const SITE = 'http://localhost:8081';
const fixtures = readdirSync(join(ROOT, 'tests/fixtures/theme-json')).filter(f => f.endsWith('.json')).map(f => f.replace(/\.json$/, ''));

function source(slug: string): ThemeSource {
	const dir = join(ROOT, 'public/wp-content/themes', slug);
	const style_files: Record<string, unknown> = {};
	if (existsSync(join(dir, 'styles'))) {
		for (const f of readdirSync(join(dir, 'styles'), { recursive: true }).map(String).filter(f => f.endsWith('.json'))) style_files[f] = JSON.parse(readFileSync(join(dir, 'styles', f), 'utf8'));
	}
	return { slug, siteurl: SITE, theme_json: JSON.parse(readFileSync(join(dir, 'theme.json'), 'utf8')), style_files };
}
// PHP's json_encode: an empty array is [] whether it was a list or not.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const php = (v: any): any => v === null || typeof v !== 'object' ? v : Array.isArray(v) ? v.map(php) : Object.keys(v).length ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, php(x)])) : [];
// The first place two values differ, for a readable failure.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function first_diff(a: any, b: any, path = ''): string | null {
	if (JSON.stringify(a) === JSON.stringify(b)) return null;
	if (a && b && typeof a === 'object' && typeof b === 'object') {
		const ka = Object.keys(a), kb = Object.keys(b);
		if (ka.join() !== kb.join()) return `${path}: keys ${JSON.stringify(ka).slice(0, 300)} vs ${JSON.stringify(kb).slice(0, 300)}`;
		for (const k of ka) { const d = first_diff(a[k], b[k], `${path}.${k}`); if (d) return d; }
	}
	return `${path}: ${JSON.stringify(a)?.slice(0, 300)} vs ${JSON.stringify(b)?.slice(0, 300)}`;
}
function css_diff(a: string, b: string) {
	if (a === b) return null;
	let i = 0;
	while (i < a.length && a[i] === b[i]) i++;
	return `at ${i}: ours …${a.slice(Math.max(0, i - 80), i + 120)}… vs WP …${b.slice(Math.max(0, i - 80), i + 120)}…`;
}

for (const slug of fixtures) {
	test(`theme.json: ${slug}`, () => {
		const expected = JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/theme-json', `${slug}.json`), 'utf8'));
		const src = source(slug);
		const env = theme_env(slug);
		const core = get_core_data(env), blocks = get_block_data(env), theme = get_theme_data(src, env);
		const problems: string[] = [];
		for (const [label, user] of [['plain', get_user_data(null, env)], ['user', (() => { const u = get_user_data(null, env); u.merge(new WP_Theme_JSON(expected.sample_user, 'custom', env)); return u; })()]] as const) {
			const e = expected[label];
			const origins = { core, blocks, theme, user };
			for (const [k, o] of Object.entries(origins)) { const d = first_diff(php(o.get_raw_data()), e.raw[k]); if (d) problems.push(`${label} raw.${k} ${d}`); }
			const merged = get_merged_data(origins, env);
			let d = first_diff(php(merged.get_raw_data()), e.raw.merged);
			if (d) problems.push(`${label} raw.merged ${d}`);
			d = first_diff(php(merged.get_settings()), e.settings); if (d) problems.push(`${label} settings ${d}`);
			d = first_diff(php(merged.get_raw_data().styles), e.styles); if (d) problems.push(`${label} styles ${d}`);
			// wp_get_global_stylesheet()
			const tree = resolve_theme_file_uris(merged, src, env);
			const origins_css = ['default', 'theme', 'custom'];
			for (const t of ['variables', 'presets', 'styles', 'base-layout-styles']) {
				const c = css_diff(tree.get_stylesheet([t], origins_css), e.by_type[t]);
				if (c) problems.push(`${label} stylesheet[${t}] ${c}`);
			}
			const c = css_diff(tree.get_stylesheet(['variables'], origins_css) + tree.get_stylesheet(['styles', 'presets'], origins_css), e.stylesheet);
			if (c) problems.push(`${label} stylesheet ${c}`);
			const fonts = css_diff(wp_print_font_faces(get_fonts_from_theme_json(merged.get_settings(), `${SITE}/wp-content/themes/${slug}`)), e.fonts);
			if (fonts) problems.push(`${label} fonts ${fonts}`);
			const nodes = tree.get_styles_block_nodes();
			const ours = nodes.map(m => [m.name ?? null, m.selector ?? null, tree.get_styles_for_block(m)]);
			if (ours.length !== e.block_css.length) problems.push(`${label} block_css: ${ours.length} nodes vs ${e.block_css.length}`);
			for (let i = 0; i < Math.min(ours.length, e.block_css.length); i++) {
				const x = css_diff(String(ours[i][2]), e.block_css[i][2]);
				if (x || ours[i][0] !== e.block_css[i][0] || ours[i][1] !== e.block_css[i][1]) problems.push(`${label} block_css[${i}] ${ours[i][0]} ${ours[i][1]} vs ${e.block_css[i][0]} ${e.block_css[i][1]}: ${x ?? ''}`);
			}
		}
		expect(problems.slice(0, 12).join('\n')).toBe('');
	});
}
