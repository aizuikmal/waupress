// The themes whose PHP is ported: each one's templates (header.php, index.php, … as functions that return the page),
// registered by its functions.ts when it loads, as its functions.php would on a request.
import type { WP } from '../../wp-settings';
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
