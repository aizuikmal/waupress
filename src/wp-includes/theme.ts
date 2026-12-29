// ← wp-includes/theme.php and class-wp-theme.php: the installed themes and switching between them.
// The themes' headers come from src/wp-includes/themes.json (npm run upstream themes): Workers cannot list
// the asset folders.
import { add_action, do_action } from './plugin';
import { esc_html } from '../html';
import type { PhpValue } from '../php';
import type { WP } from '../wp-settings';
import { get_option, update_option } from './option';
import manifest from './themes.json' with { type: 'json' };
import { brand, brand_theme_on, brand_theme_text } from '../brand';

type Headers = Record<string, string>;
type Installed = { headers: Headers; screenshot: string; block_theme: boolean; wporg: boolean };
const THEMES = manifest.themes as Record<string, Installed>;
const FEATURES = manifest.features as Record<string, string>;

export type WP_Theme = { stylesheet: string; template: string; headers: Headers; screenshot: string; block_theme: boolean; wporg: boolean };

// A theme's headers as shown: with the theme's branding on (src/brand.ts), its name, description and maker read as ours,
// and the maker's links point to ours. The stored values (current_theme, mods_<Name>) keep the real name: switch_theme
// reads THEMES directly.
function shown(wp: WP | undefined, stylesheet: string, t: Installed): WP_Theme {
	let headers = t.headers;
	if (wp && brand_theme_on(wp) && /\bDivi\b|Elegant Themes/.test(JSON.stringify(headers))) {
		headers = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, /URI$/.test(k) && /elegantthemes\.com/.test(v) ? brand.url : brand_theme_text(v)]));
	}
	return { stylesheet, template: t.headers.Template || stylesheet, ...t, headers };
}

// @ports wp-includes/theme.php wp_get_themes 7.2 (sorted by name, like the Themes screen)
export const wp_get_themes = (wp?: WP): WP_Theme[] => Object.entries(THEMES)
	.map(([stylesheet, t]) => shown(wp, stylesheet, t))
	.sort((a, b) => a.headers.Name.localeCompare(b.headers.Name, 'en', { sensitivity: 'base' }));

// @ports wp-includes/theme.php wp_get_theme 7.2
export function wp_get_theme(wp: WP, stylesheet?: string): WP_Theme | null {
	const slug = stylesheet ?? wp.options.get('stylesheet') ?? '';
	const t = THEMES[slug];
	return t ? shown(wp, slug, t) : null;
}

// @ports wp-includes/class-wp-theme.php WP_Theme::display 7.2 (Tags: the feature names WordPress translates, the rest as written)
export const theme_tags = (theme: WP_Theme) => theme.headers.Tags.split(',').map(t => t.trim()).filter(Boolean).map(t => FEATURES[t] ?? t).join(', ');

// @ports wp-includes/class-wp-theme.php WP_Theme::markup_header 7.2 (Author with its URI)
export const theme_author_and_uri = (theme: WP_Theme) =>
	theme.headers.AuthorURI ? `<a href="${theme.headers.AuthorURI}">${esc_html(theme.headers.Author)}</a>` : esc_html(theme.headers.Author);

// @ports wp-includes/theme.php switch_theme 7.2 (the old theme keeps its widget layout and menu locations; a block theme
// remembers the classic sidebars)
export async function switch_theme(wp: WP, stylesheet: string): Promise<void> {
	const { registered_sidebars } = await import('./widgets');
	const { get_theme_mod, set_theme_mod } = await import('./class-wp-customize-manager');
	const theme = shown(undefined, stylesheet, THEMES[stylesheet]); // the real name: stored, not shown
	const old = String(await get_option(wp, 'stylesheet', ''));
	const old_template = String(await get_option(wp, 'template', ''));
	// global $sidebars_widgets: the layout the old theme had, kept in its theme mods.
	const sidebars = await get_option(wp, 'sidebars_widgets', false);
	if (sidebars && typeof sidebars === 'object') await set_theme_mod(wp, 'sidebars_widgets', { time: Math.floor(Date.now() / 1000), data: await wp_get_sidebars_widgets_raw(wp) });
	const nav_menu_locations = await get_theme_mod(wp, 'nav_menu_locations');
	await update_option(wp, 'theme_switch_menu_locations', nav_menu_locations);
	const classic_sidebars = registered_sidebars(wp);
	await update_option(wp, 'template', theme.template);
	await update_option(wp, 'stylesheet', stylesheet);
	await update_option(wp, 'current_theme', theme.headers.Name);
	// The theme's mods start from the old mods_{name} option (false the first time, as PHP's (array) false), with the
	// menu locations carried over.
	if ((await get_option(wp, `theme_mods_${stylesheet}`, false)) === false) {
		const legacy = await get_option(wp, `mods_${theme.headers.Name}`, false);
		const mods = (legacy === false ? [false] : legacy) as PhpValue;
		if (nav_menu_locations && typeof nav_menu_locations === 'object' && Object.keys(nav_menu_locations).length && Array.isArray(mods)) (mods as unknown as Record<string, PhpValue>).nav_menu_locations = nav_menu_locations;
		await update_option(wp, `theme_mods_${stylesheet}`, mods);
	}
	if (theme.block_theme) await set_theme_mod(wp, 'wp_classic_sidebars', classic_sidebars as unknown as PhpValue);
	await update_option(wp, 'theme_switched', old);
	// The request runs the old theme's code: its callbacks hear the switch.
	const was = wp.loaded_theme;
	wp.loaded_theme = old_template;
	try { await do_action(wp, 'switch_theme', theme.headers.Name, theme, old); } finally { wp.loaded_theme = was; }
}
// The sidebars_widgets option as stored (with array_version), as the global $sidebars_widgets holds it.
async function wp_get_sidebars_widgets_raw(wp: WP): Promise<PhpValue> {
	const v = await get_option(wp, 'sidebars_widgets', []);
	if (v && typeof v === 'object' && !Array.isArray(v)) { const { array_version: _, ...rest } = v as Record<string, PhpValue>; return rest; }
	return v;
}

// @ports wp-includes/theme.php check_theme_switched 7.2 (after_switch_theme: _wp_sidebars_changed, _wp_menus_changed, then the
// theme's callbacks; the old theme's WP_Theme is not passed)
// @ports wp-includes/default-filters.php 7.2 (add_action( 'init', 'check_theme_switched', 99 ): the request after a theme switch
// finishes it)
add_action('init', 'check_theme_switched', (wp: WP) => check_theme_switched(wp), 99);
export async function check_theme_switched(wp: WP): Promise<void> {
	const switched = wp.options.get('theme_switched');
	if (!switched || switched === '0') return;
	const { retrieve_widgets } = await import('./widgets');
	await retrieve_widgets(wp, true); // _wp_sidebars_changed
	// @ports wp-includes/nav-menu.php _wp_menus_changed 7.2 (wp_map_nav_menu_locations: a location of the same name only, not
	// its slug-group guesses yet)
	const { get_registered_nav_menus } = await import('./nav-menu');
	const { get_theme_mod, set_theme_mod } = await import('./class-wp-customize-manager');
	const old = await get_option(wp, 'theme_switch_menu_locations', []);
	const current = await get_theme_mod(wp, 'nav_menu_locations', []);
	const registered = get_registered_nav_menus(wp);
	const mapped: Record<string, PhpValue> = {};
	if (old && typeof old === 'object') for (const [loc, menu] of Object.entries(old)) if (loc in registered) mapped[loc] = menu;
	await set_theme_mod(wp, 'nav_menu_locations', (Object.keys(mapped).length ? { ...(current as object), ...mapped } : current) as PhpValue);
	const { delete_option } = await import('./option');
	await delete_option(wp, 'theme_switch_menu_locations');
	// The active theme's own after_switch_theme callbacks, after WordPress's two (added by default-filters.php, before it).
	const { do_action } = await import('./plugin');
	await do_action(wp, 'after_switch_theme', String(switched));
	await update_option(wp, 'theme_switched', false);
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

// add_theme_support( 'custom-background' )'s defaults, for get_theme_support( 'custom-background', $key ) (a theme here
// adds none of its own).
const CUSTOM_BACKGROUND_DEFAULTS: Record<string, string> = {
	'default-image': '', 'default-preset': 'default', 'default-position-x': 'left', 'default-position-y': 'top', 'default-size': 'auto',
	'default-repeat': 'repeat', 'default-attachment': 'scroll', 'default-color': '',
};

// @ports wp-includes/theme.php _custom_background_cb 7.2
export async function _custom_background_cb(wp: WP): Promise<string> {
	const { get_theme_mod } = await import('./class-wp-customize-manager');
	const { sanitize_url } = await import('./formatting');
	const { is_customize_preview } = await import('./customize-preview');
	const mod = async (name: string, key: string) => String(await get_theme_mod(wp, name, CUSTOM_BACKGROUND_DEFAULTS[key]));
	// get_background_image(), get_background_color()
	const background = await mod('background_image', 'default-image');
	let color: string | false = await mod('background_color', 'default-color');
	if (color === CUSTOM_BACKGROUND_DEFAULTS['default-color']) color = false;
	if (!background && !color) return is_customize_preview(wp) ? '<style id="custom-background-css"></style>' : '';
	// maybe_hash_hex_color()
	let style = color ? `background-color: ${/^([A-Fa-f0-9]{3}){1,2}$/.test(color) ? `#${color}` : color};` : '';
	if (background) {
		let x = await mod('background_position_x', 'default-position-x'), y = await mod('background_position_y', 'default-position-y');
		if (!['left', 'center', 'right'].includes(x)) x = 'left';
		if (!['top', 'center', 'bottom'].includes(y)) y = 'top';
		let size = await mod('background_size', 'default-size');
		if (!['auto', 'contain', 'cover'].includes(size)) size = 'auto';
		let repeat = await mod('background_repeat', 'default-repeat');
		if (!['repeat-x', 'repeat-y', 'repeat', 'no-repeat'].includes(repeat)) repeat = 'repeat';
		const attachment = (await mod('background_attachment', 'default-attachment')) === 'fixed' ? 'fixed' : 'scroll';
		style += ` background-image: url("${sanitize_url(background)}"); background-position: ${x} ${y}; background-size: ${size}; background-repeat: ${repeat}; background-attachment: ${attachment};`;
	}
	// WP_HTML_Tag_Processor::set_modifiable_text: the style's text as given (no "</style" in it here).
	return `<style id="custom-background-css">\nbody.custom-background { ${style.trim()} }\n</style>\n`;
}

// The active theme's PHP page templates (WP_Theme::get_post_templates: file => Template Name, for these post types), as a theme
// declares them.
const theme_page_templates = new Map<string, { file: string; name: string; post_types: string[] }[]>();
export function add_theme_page_templates(theme: string, templates: { file: string; name: string; post_types?: string[] }[]) {
	theme_page_templates.set(theme, templates.map(t => ({ ...t, post_types: t.post_types ?? ['page'] })));
}
// @ports wp-includes/class-wp-theme.php WP_Theme::get_page_templates 7.2 (a classic theme's; name order as page_template_dropdown sorts)
export function get_page_templates(wp: WP, post_type = 'page'): [string, string][] {
	return (theme_page_templates.get(wp.options.get('stylesheet') ?? '') ?? []).filter(t => t.post_types.includes(post_type))
		.map(t => [t.file, t.name] as [string, string]).sort((a, b) => a[1].localeCompare(b[1]));
}
