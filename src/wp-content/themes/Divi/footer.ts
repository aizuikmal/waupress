// ← wp-content/themes/Divi/footer.php
import type { WP } from '../../../wp-settings';
import { has_nav_menu } from '../../../wp-includes/nav-menu';
import { wp_nav_menu } from '../../../wp-includes/nav-menu-template';
import { do_action } from '../../../wp-includes/plugin';
import { wp_footer } from '../../../wp-includes/template-canvas';
import { get_sidebar, get_template_part } from '..';
import { et_get_option, strval } from './epanel/custom_functions';
import { et_get_footer_credits } from './functions';

// @ports wp-content/themes/Divi/footer.php 4.27.6 (no Theme Builder layouts yet)
export async function footer_php(wp: WP): Promise<string> {
	let out = await do_action(wp, 'et_after_main_content');
	if ((await et_get_option(wp, 'divi_back_to_top', 'false')) === 'on') out += '\n\t<span class="et_pb_scroll_top et-pb-icon"></span>\n\n';
	if (wp.globals.classic_template !== 'page-template-blank.php') {
		out += '\n\t\t\t<footer id="main-footer">\n\t\t\t\t';
		out += await get_sidebar(wp, 'footer');
		out += '\n\n\t\t';
		if (await has_nav_menu(wp, 'footer-menu')) {
			out += '\n\t\t\t\t<div id="et-footer-nav">\n\t\t\t\t\t<div class="container">\n\t\t\t\t\t\t';
			out += strval(await wp_nav_menu(wp, { theme_location: 'footer-menu', depth: 1, menu_class: 'bottom-nav', container: '', fallback_cb: '' }));
			out += '\t\t\t\t\t</div>\n\t\t\t\t</div>\n\n\t\t\t';
		}
		out += '\n\t\t\t\t<div id="footer-bottom">\n\t\t\t\t\t<div class="container clearfix">\n\t\t\t\t';
		if ((await et_get_option(wp, 'show_footer_social_icons', true)) !== false) out += await get_template_part(wp, 'includes/social_icons', 'footer');
		out += await et_get_footer_credits(wp); // et_core_fix_unclosed_html_tags: the credits are well formed
		out += '\t\t\t\t\t</div>\n\t\t\t\t</div>\n\t\t\t</footer>\n\t\t</div>\n\n';
	}
	out += '\n\t</div>\n\n\t';
	out += await wp_footer(wp);
	return out + '</body>\n</html>\n';
}
