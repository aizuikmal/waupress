// The only place the product name and logo live. Forks rename here.
const logoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 84 84"><circle cx="42" cy="42" r="42" fill="#1e1e1e"/><text x="42" y="52" font-family="Georgia,serif" font-size="30" font-weight="bold" fill="#fff" text-anchor="middle">wau</text></svg>`;

// BINA's marks: our own drawings (v1's packages/brand/assets/bina-*.svg), not the vendor's.
const binaLogoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="134" height="86" viewBox="0 0 134 86"><title>BINA</title><rect x="6" y="25" width="36" height="36" rx="9" fill="none" stroke="#2ea3f2" stroke-width="3"/><path d="M18 34 L18 52 M18 34 L25 34 A4.5 4.5 0 0 1 25 43 L18 43 M18 43 L26 43 A4.5 4.5 0 0 1 26 52 L18 52" fill="none" stroke="#2ea3f2" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><g fill="none" stroke="#666" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M54 28 L54 60"/><circle cx="63" cy="51" r="9"/><path d="M80 42 L80 60"/><path d="M88 42 L88 60 M88 50 A8 8 0 0 1 104 50 L104 60"/><circle cx="120" cy="51" r="9"/><path d="M129 42 L129 60"/></g><g fill="#666"><circle cx="80" cy="33.5" r="2"/></g></svg>`;
const binaMarkGraySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 40 40"><title>BINA</title><rect x="3" y="3" width="34" height="34" rx="8.5" fill="none" stroke="#a7aaad" stroke-width="3.5"/><path d="M14.5 11 L14.5 29 M14.5 11 L21 11 A4.5 4.5 0 0 1 21 20 L14.5 20 M14.5 20 L22 20 A4.5 4.5 0 0 1 22 29 L14.5 29" fill="none" stroke="#a7aaad" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const binaMarkWhiteSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 40 40"><title>BINA</title><rect x="3" y="3" width="34" height="34" rx="17" fill="none" stroke="#ffffff" stroke-width="2.5"/><path d="M15 12 L15 28 M15 12 L21 12 A4 4 0 0 1 21 20 L15 20 M15 20 L22 20 A4 4 0 0 1 22 28 L15 28" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const svg = (s: string) => `data:image/svg+xml,${encodeURIComponent(s)}`;

export const brand = {
	name: 'WauPress',
	url: 'https://github.com/aizuikmal/waupress',
	// Shown where WordPress shows its logo (login screen). 84x84.
	logo: svg(logoSvg),
	// The theme (Divi 4.27.6, ported as BINA). Off by default: see brand_theme_on().
	theme: {
		name: 'BINA', // for "Divi"
		author: 'WauPress', // for "Elegant Themes" where it credits the theme's maker
		logo: svg(binaLogoSvg), // for images/logo.png: the public site's logo while none is set (134x86)
		mark: svg(binaMarkGraySvg), // for Divi's admin menu icon (a font glyph), 20x20
		mark_white: svg(binaMarkWhiteSvg), // for the glyph before the Theme Options title, 32x32
	},
};

// ---- The theme's branding ----
//
// Divi names itself in what our server prints (menu labels, screen titles, notices, post states, the generator meta,
// the footer credits, the dumps of the reference's localized data) and in its own JS/CSS (`npm run upstream theme`
// writes a branded copy into public/). Both go through brand_theme_text(), so a phrase the JS looks up in localized
// data (i18n["Log In To Divi Cloud"]) or compares with a label ("Divi" === menu item text) is renamed alike on both sides.
//
// The switch: BRAND_THEME=1, in .dev.vars for the Worker (a var or secret when deployed); the upstream tool, htmldiff
// and tests/compare.ts read .dev.vars too, or their own environment. Off, nothing changes: the side-by-side specs
// compare against the reference's "Divi".

// "Divi" as a whole word: not "Divider", "DiviCloud", "et_divi", "$Divi", "x.Divi", nor a path segment (themes/Divi/,
// themes\/Divi\/ in JSON).
const THEME_WORD = /(?<![\w$.-]|\/)Divi(?![\w-]|\\?\/)/g;
// Whole phrases first: the footer credits' link to the maker's site (et_get_original_footer_credits: raw, or escaped
// once or twice inside JSON), then the maker's name.
const THEME_PAIRS: [RegExp, string][] = [
	[/https?:(?:\\*\/){2}www\.elegantthemes\.com(\\*)" title=\1"Premium WordPress Themes\1"/g, `${brand.url}$1" title=$1"${brand.name}$1"`],
	[/Elegant Themes/g, brand.theme.author],
];
// KEEP: spans left as they are. The theme's slug as data (its directory, get_template(): settings, query args, keys),
// the vendor's campaign tags on links, and the account the user really holds with the vendor (licence and updates:
// those links still go there).
export const THEME_KEEP: RegExp[] = [
	/(\\*["']?)(?:theme|stylesheet|template|Template|textdomain|slug|parent)\1\s*(?::|=>?)\s*\\*["']Divi\\*["']/g,
	/\\*["']Divi\\*["']\s*:/g,
	/\[Divi\]/g, // a setting named after the theme (custom_css[Divi])
	/[?&;](?:theme|stylesheet|template)=Divi(?![\w-])/g,
	/utm_[a-z]+=[^&"'\s\\]*/g,
	/Elegant Themes (?:account|Account|subscription|Username|API Key|Members Area)/g,
];

// The theme's names in a piece of text (a label, a chunk of HTML, a JSON dump, a JS/CSS file), KEEP spans protected.
export function brand_theme_text(text: string): string {
	if (!text.includes('Divi') && !text.includes('Elegant Themes')) return text;
	const kept: string[] = [];
	let s = text;
	for (const re of THEME_KEEP) s = s.replace(re, m => `\u0000${kept.push(m) - 1}\u0000`);
	for (const [from, to] of THEME_PAIRS) s = s.replace(from, to);
	s = s.replace(THEME_WORD, brand.theme.name);
	return s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => kept[Number(i)]);
}

type HasEnv = { env: { BRAND_THEME?: string } };

// Whether the theme's branding is on for this request (the Worker's env).
export const brand_theme_on = (wp: HasEnv) => wp.env.BRAND_THEME === '1';

// The one function our Divi port's output goes through where Divi names itself; unchanged while branding is off.
export const brand_theme = (wp: HasEnv, text: string) => (brand_theme_on(wp) ? brand_theme_text(text) : text);

// A JSON-shaped dump (the reference's data for the Customizer, the ePanel's bundles) through brand_theme_text(), cached
// per object.
const branded_values = new WeakMap<object, unknown>();
export function brand_theme_value<T>(wp: HasEnv, v: T): T {
	if (!brand_theme_on(wp) || !v || typeof v !== 'object') return v;
	if (!branded_values.has(v)) branded_values.set(v, JSON.parse(brand_theme_text(JSON.stringify(v))));
	return branded_values.get(v) as T;
}

// CSS that puts BINA's marks where Divi draws its own glyphs (the admin menu icon, the Theme Options title, the Theme
// Builder header). Printed on admin_head while branding is on.
export const brand_theme_admin_css = () => `<style id="bina-brand-css">`
	+ `#adminmenu li.toplevel_page_et_divi_options div.wp-menu-image:before{content:"";}`
	+ `#adminmenu li.toplevel_page_et_divi_options div.wp-menu-image{background:url("${brand.theme.mark}") center/20px 20px no-repeat!important;}`
	+ `.toplevel_page_et_divi_options #epanel-title:before{content:"";width:32px;height:32px;background:url("${brand.theme.mark_white}") center/32px 32px no-repeat;}`
	+ `.et-tb-admin-container-header:before{content:"";width:32px;height:32px;background:url("${brand.theme.mark_white}") center/32px 32px no-repeat;}`
	+ `</style>\n`;

// Theme Options with the theme's branding on: the Updates tab is left out, as the Dashboard and the Support Center are. It
// holds the vendor account's Username and API Key (et_automatic_updates_options), the Divi 5 updates switch and the version
// rollback. Its main tab, its tab name and its boxes (wrap-updates, start to end) go; a save then leaves
// et_automatic_updates_options as it is (epanel_save_data writes only the boxes in the list). (et_load_core_options's list:
// options_divi.ts)
type EpanelLayout = { options: unknown[]; main_tabs: string[]; tabs: [string, string][] };
export function brand_theme_epanel_layout<T extends EpanelLayout>(layout: T): T {
	const is = (o: unknown, type: string) => !!o && typeof o === 'object' && (o as { type?: string }).type === type && (o as { name?: string }).name === 'wrap-updates';
	const start = layout.options.findIndex(o => is(o, 'contenttab-wrapstart')), end = layout.options.findIndex(o => is(o, 'contenttab-wrapend'));
	return {
		...layout,
		options: start < 0 || end < start ? layout.options : [...layout.options.slice(0, start), ...layout.options.slice(end + 1)],
		main_tabs: layout.main_tabs.filter(t => t !== 'updates'),
		tabs: layout.tabs.filter(([slug]) => slug !== 'updates'),
	};
}
