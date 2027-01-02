// ← wp-content/themes/Divi/theme-before-wrappers.php, theme-after-header.php, theme-footer.php, theme-after-footer.php and
// theme-after-wrappers.php: the partials Divi prints around the Theme Builder's layouts (includes/theme-builder.ts), duplicating
// header.php's and footer.php's wrappers. No product tour (it needs the Visual Builder). theme-header.php (a template with the
// theme's own header and a Theme Builder body or footer): theme-header.ts.
import type { WP } from '../../../wp-settings';
import { do_action } from '../../../wp-includes/plugin';
import { main_footer } from './footer';

const blank = (wp: WP) => wp.globals.classic_template === 'page-template-blank.php'; // is_page_template( 'page-template-blank.php' )

// @ports wp-content/themes/Divi/theme-before-wrappers.php 4.27.6
export const theme_before_wrappers_php = async (_wp: WP) => '\n<div id="page-container">\n';

// @ports wp-content/themes/Divi/theme-after-header.php 4.27.6
export async function theme_after_header_php(wp: WP): Promise<string> {
	if (blank(wp)) return '';
	return '\n<div id="et-main-area">\n\t' + await do_action(wp, 'et_before_main_content');
}

// @ports wp-content/themes/Divi/theme-footer.php 4.27.6
export async function theme_footer_php(wp: WP): Promise<string> {
	// Note: This action always runs while et_before_main_content runs conditionally.
	let out = await do_action(wp, 'et_after_main_content');
	const { et_get_option } = await import('./epanel/custom_functions');
	if ((await et_get_option(wp, 'divi_back_to_top', 'false')) === 'on') out += '\n\t<span class="et_pb_scroll_top et-pb-icon"></span>\n';
	if (!blank(wp)) out += `\n\t<footer id="main-footer">\n\t\t${await main_footer(wp)}\t</footer>\n`;
	return out;
}

// @ports wp-content/themes/Divi/theme-after-footer.php 4.27.6
export const theme_after_footer_php = async (wp: WP) => (blank(wp) ? '' : '\n\t</div>\n');

// @ports wp-content/themes/Divi/theme-after-wrappers.php 4.27.6
export const theme_after_wrappers_php = async (_wp: WP) => '\n</div>\n';
