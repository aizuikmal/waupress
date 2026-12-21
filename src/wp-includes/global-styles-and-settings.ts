// ← wp-includes/global-styles-and-settings.php: the request's theme.json settings, styles and stylesheet.
// The request loads theme.json once at the start (bootstrap: wp.theme_json), so the block supports can read
// the settings while they render.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { WP } from '../wp-settings';
import { _wp_array_get } from './functions';
import { WP_Theme_JSON } from './class-wp-theme-json';
import { merged_data, resolve_theme_file_uris } from './class-wp-theme-json-resolver';

type Context = { block_name?: string; origin?: 'base'; transforms?: string[] };

// @ports wp-includes/global-styles-and-settings.php wp_get_global_settings 7.2
export function wp_get_global_settings(wp: WP, path: string[] = [], context: Context = {}): any {
	if (context.block_name) path = ['blocks', context.block_name, ...path];
	const settings = merged_data(wp.theme_json, context.origin === 'base' ? 'theme' : 'custom').get_settings();
	return path.length ? _wp_array_get(settings, path, settings) : settings;
}

// @ports wp-includes/global-styles-and-settings.php wp_get_global_styles 7.2
export function wp_get_global_styles(wp: WP, path: string[] = [], context: Context = {}): any {
	if (context.block_name) path = ['blocks', context.block_name, ...path];
	let merged = merged_data(wp.theme_json, context.origin === 'base' ? 'theme' : 'custom');
	if (context.transforms?.includes('resolve-variables')) merged = WP_Theme_JSON.resolve_variables(merged.clone());
	const styles = merged.get_raw_data().styles;
	return path.length ? _wp_array_get(styles, path, styles) : styles;
}

// The stylesheets made from a theme.json are the same until the theme or the user's styles change: kept per Worker.
const sheets = new Map<string, Map<string, unknown>>();
function memo<T>(wp: WP, key: string, make: () => T): T {
	const id = `${wp.siteurl}|${wp.theme_json.src.slug}|${wp.theme_json.user_content ?? ''}`;
	if (!sheets.has(id)) {
		if (sheets.size > 20) sheets.delete(sheets.keys().next().value!);
		sheets.set(id, new Map());
	}
	const m = sheets.get(id)!;
	if (!m.has(key)) m.set(key, make());
	return m.get(key) as T;
}
// The merged tree with the theme's file:./ URLs resolved.
const resolved_tree = (wp: WP) => {
	const merged = merged_data(wp.theme_json);
	return resolve_theme_file_uris(merged, wp.theme_json.src, wp.theme_json.env);
};

// @ports wp-includes/global-styles-and-settings.php wp_get_global_stylesheet 7.2
// skip_block_nodes: wp_filter_out_block_nodes is on, as wp_enqueue_global_styles leaves it on the public site.
export function wp_get_global_stylesheet(wp: WP, types: string[] = [], options: { skip_block_nodes?: boolean } = {}): string {
	return memo(wp, `sheet|${types.join(',')}|${options.skip_block_nodes ? 1 : 0}`, () => {
		const tree = resolved_tree(wp);
		if (!types.length) types = ['variables', 'styles', 'presets'];
		const origins = ['default', 'theme', 'custom'];
		let variables = '';
		if (types.includes('variables')) {
			variables = tree.get_stylesheet(['variables'], origins, options);
			types = types.filter(t => t !== 'variables');
		}
		return variables + (types.length ? tree.get_stylesheet(types, origins, options) : '');
	});
}

// Every block node's CSS (get_styles_for_block), with the block it belongs to.
export function wp_styles_for_blocks(wp: WP): { name: string | null; css: string }[] {
	return memo(wp, 'blocks', () => {
		const tree = resolved_tree(wp);
		return tree.get_styles_block_nodes().map(m => ({ name: m.name ?? wp_get_block_name_from_theme_json_path(m.path), css: tree.get_styles_for_block(m) }));
	});
}

// @ports wp-includes/global-styles-and-settings.php wp_get_block_name_from_theme_json_path 7.2
export function wp_get_block_name_from_theme_json_path(path: string[]): string {
	if (path.length >= 3 && path[0] === 'styles' && path[1] === 'blocks' && path[2].includes('/')) return path[2];
	return path.filter(p => p.includes('core/'))[0] ?? '';
}

// @ports wp-includes/global-styles-and-settings.php wp_get_theme_data_template_parts 7.2
export const wp_get_theme_data_template_parts = (wp: WP) => wp.theme_json.theme_only.get_template_parts();
// @ports wp-includes/global-styles-and-settings.php wp_get_theme_data_custom_templates 7.2
export const wp_get_theme_data_custom_templates = (wp: WP) => wp.theme_json.theme_only.get_custom_templates();
// @ports wp-includes/global-styles-and-settings.php wp_get_theme_directory_pattern_slugs 7.2
export const wp_get_theme_directory_pattern_slugs = (wp: WP) => wp.theme_json.theme_only.get_patterns();
// @ports wp-includes/global-styles-and-settings.php wp_theme_has_theme_json 7.2
export const wp_theme_has_theme_json = (wp: WP) => wp.theme_json.src.theme_json !== null;
