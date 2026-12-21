// ← wp-content/themes/Divi/sidebar.php and sidebar-footer.php
import type { WP } from '../../../wp-settings';
import { get_post_meta } from '../../../wp-includes/post';
import { dynamic_sidebar, is_active_sidebar } from '../../../wp-includes/widgets';
import { strval } from './epanel/custom_functions';
import { et_divi_footer_active_sidebars } from './functions';

// @ports wp-content/themes/Divi/sidebar.php 4.27.6
export async function sidebar_php(wp: WP): Promise<string> {
	const q = wp.globals.wp_query!;
	if ((q.is_single || q.is_page) && ['et_full_width_page', 'et_no_sidebar'].includes(strval(await get_post_meta(wp, q.queried_object_id, '_et_pb_page_layout')))) return '';
	if (!(await is_active_sidebar(wp, 'sidebar-1'))) return '';
	return `\t<div id="sidebar">\n\t\t${(await dynamic_sidebar(wp, 'sidebar-1')).html}\t</div>\n`;
}

// @ports wp-content/themes/Divi/sidebar-footer.php 4.27.6
export async function sidebar_footer_php(wp: WP): Promise<string> {
	const active = await et_divi_footer_active_sidebars(wp);
	if (active === false) return '';
	let out = '\n<div class="container">\n\t<div id="footer-widgets" class="clearfix">\n\t\t';
	for (const n of active) out += `<div class="footer-widget">${(await dynamic_sidebar(wp, n)).html}</div>`;
	return out + '\t</div>\n</div>\n';
}
