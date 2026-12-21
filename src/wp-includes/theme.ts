// ← wp-includes/theme.php and class-wp-theme.php: the installed themes and switching between them.
// The themes' headers come from src/wp-includes/themes.json (npm run upstream themes): Workers cannot list
// the asset folders.
import { esc_html } from '../html';
import type { WP } from '../wp-settings';
import { get_option, update_option } from './option';
import manifest from './themes.json' with { type: 'json' };

type Headers = Record<string, string>;
type Installed = { headers: Headers; screenshot: string; block_theme: boolean; wporg: boolean };
const THEMES = manifest.themes as Record<string, Installed>;
const FEATURES = manifest.features as Record<string, string>;

export type WP_Theme = { stylesheet: string; template: string; headers: Headers; screenshot: string; block_theme: boolean; wporg: boolean };

// @ports wp-includes/theme.php wp_get_themes 7.2 (sorted by name, like the Themes screen)
export const wp_get_themes = (): WP_Theme[] => Object.entries(THEMES)
	.map(([stylesheet, t]) => ({ stylesheet, template: t.headers.Template || stylesheet, ...t }))
	.sort((a, b) => a.headers.Name.localeCompare(b.headers.Name, 'en', { sensitivity: 'base' }));

// @ports wp-includes/theme.php wp_get_theme 7.2
export function wp_get_theme(wp: WP, stylesheet?: string): WP_Theme | null {
	const slug = stylesheet ?? wp.options.get('stylesheet') ?? '';
	const t = THEMES[slug];
	return t ? { stylesheet: slug, template: t.headers.Template || slug, ...t } : null;
}

// @ports wp-includes/class-wp-theme.php WP_Theme::display 7.2 (Tags: the feature names WordPress translates, the rest as written)
export const theme_tags = (theme: WP_Theme) => theme.headers.Tags.split(',').map(t => t.trim()).filter(Boolean).map(t => FEATURES[t] ?? t).join(', ');

// @ports wp-includes/class-wp-theme.php WP_Theme::markup_header 7.2 (Author with its URI)
export const theme_author_and_uri = (theme: WP_Theme) =>
	theme.headers.AuthorURI ? `<a href="${theme.headers.AuthorURI}">${esc_html(theme.headers.Author)}</a>` : esc_html(theme.headers.Author);

// @ports wp-includes/theme.php switch_theme 7.2 (a block theme: no widget or menu locations to carry over)
export async function switch_theme(wp: WP, stylesheet: string): Promise<void> {
	const theme = wp_get_theme(wp, stylesheet)!;
	const old = String(await get_option(wp, 'stylesheet', ''));
	await update_option(wp, 'template', theme.template);
	await update_option(wp, 'stylesheet', stylesheet);
	await update_option(wp, 'current_theme', theme.headers.Name);
	// The theme's mods start from the old mods_{name} option (false the first time, as PHP's (array) false).
	if ((await get_option(wp, `theme_mods_${stylesheet}`, false)) === false) {
		const legacy = await get_option(wp, `mods_${theme.headers.Name}`, false);
		await update_option(wp, `theme_mods_${stylesheet}`, legacy === false ? [false] : legacy);
	}
	await update_option(wp, 'theme_switched', old);
}

// @ports wp-includes/theme.php check_theme_switched 7.2 (after_switch_theme ran: the flag is cleared)
export async function check_theme_switched(wp: WP): Promise<void> {
	if (wp.options.get('theme_switched') && wp.options.get('theme_switched') !== '0') await update_option(wp, 'theme_switched', false);
}

// $_wp_theme_features per theme: what each theme's functions.php declares with add_theme_support().
const theme_features = new Map<string, Map<string, unknown[] | true>>();
// @ports wp-includes/theme.php add_theme_support 7.2 (`theme`: the theme whose functions.php adds it)
export function add_theme_support(theme: string, feature: string, ...args: unknown[]) {
	if (!theme_features.has(theme)) theme_features.set(theme, new Map());
	theme_features.get(theme)!.set(feature, args.length ? args : true);
}
// @ports wp-includes/theme.php current_theme_supports 7.2
export const current_theme_supports = (wp: WP, feature: string) => theme_features.get(wp.options.get('template') ?? '')?.has(feature) ?? false;
// @ports wp-includes/theme.php get_theme_support 7.2
export const get_theme_support = (wp: WP, feature: string) => theme_features.get(wp.options.get('template') ?? '')?.get(feature) ?? false;
