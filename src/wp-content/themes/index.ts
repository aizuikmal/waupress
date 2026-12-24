// The themes whose PHP is ported: each one's templates (header.php, index.php, … as functions that return the page),
// registered by its functions.ts when it loads, as its functions.php would on a request.
import type { WP } from '../../wp-settings';
import { do_action } from '../../wp-includes/plugin';
import manifest from '../../wp-includes/themes.json' with { type: 'json' };

export type ThemeTemplate = (wp: WP) => Promise<string>;
const templates_by_theme = new Map<string, Record<string, ThemeTemplate>>();

export function register_theme_templates(theme: string, templates: Record<string, ThemeTemplate>) {
	templates_by_theme.set(theme, { ...templates_by_theme.get(theme), ...templates });
}
export const theme_template = (wp: WP, file: string): ThemeTemplate | undefined => templates_by_theme.get(wp.options.get('template') ?? '')?.[file];

const THEMES = manifest.themes as Record<string, { block_theme: boolean; php_templates?: string[] }>;
// @ports wp-includes/theme.php wp_is_block_theme 7.2
export const wp_is_block_theme = (wp: WP) => THEMES[wp.options.get('template') ?? '']?.block_theme ?? true;

// @ports wp-includes/template.php locate_template 7.2 (the first of the names the active theme has; no child themes yet)
export function locate_template(wp: WP, names: string[]): string {
	const have = THEMES[wp.options.get('template') ?? '']?.php_templates ?? [];
	return names.find(n => n && have.includes(n)) ?? '';
}

// The templates a page has already loaded once (require_once in load_template: header.php, footer.php, sidebar.php).
const loaded = new WeakMap<WP, Set<string>>();
// @ports wp-includes/template.php load_template 7.2 (a ported template; once per request when load_once)
async function load_template(wp: WP, file: string, load_once: boolean): Promise<string> {
	const template = theme_template(wp, file);
	if (!template) throw new Error(`The theme's ${file} is not ported yet.`);
	if (load_once) {
		const done = loaded.get(wp) ?? new Set<string>();
		loaded.set(wp, done);
		if (done.has(file)) return '';
		done.add(file);
	}
	return template(wp);
}
// locate_template( $names, true, $load_once ): the first template the theme has, printed; '' when it has none.
export async function locate_and_load(wp: WP, names: string[], load_once: boolean): Promise<string> {
	const have = THEMES[wp.options.get('template') ?? '']?.php_templates ?? [];
	for (const name of names) {
		if (theme_template(wp, name) || have.includes(name)) return load_template(wp, name, load_once);
	}
	return '';
}
// @ports wp-includes/general-template.php get_header 7.2
export const get_header = async (wp: WP, name = '') => (await do_action(wp, 'get_header', name)) + await locate_and_load(wp, [...(name ? [`header-${name}.php`] : []), 'header.php'], true);
// @ports wp-includes/general-template.php get_footer 7.2
export const get_footer = async (wp: WP, name = '') => (await do_action(wp, 'get_footer', name)) + await locate_and_load(wp, [...(name ? [`footer-${name}.php`] : []), 'footer.php'], true);
// @ports wp-includes/general-template.php get_sidebar 7.2
export const get_sidebar = (wp: WP, name = '') => locate_and_load(wp, [...(name ? [`sidebar-${name}.php`] : []), 'sidebar.php'], true);
// @ports wp-includes/general-template.php get_template_part 7.2
export const get_template_part = (wp: WP, slug: string, name = '') => locate_and_load(wp, [...(name ? [`${slug}-${name}.php`] : []), `${slug}.php`], false);
