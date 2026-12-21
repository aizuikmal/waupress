// ← wp-content/themes/Divi/404.php
import type { WP } from '../../../wp-settings';
import { get_footer, get_header, get_sidebar, get_template_part } from '..';
import { post_class } from './post-class';

// @ports wp-content/themes/Divi/404.php 4.27.6
export async function _404_php(wp: WP): Promise<string> {
	let out = await get_header(wp);
	out += `\n<div id="main-content">\n\t<div class="container">\n\t\t<div id="content-area" class="clearfix">\n\t\t\t<div id="left-area">\n\t\t\t\t<article id="post-0" ${await post_class(wp, 'et_pb_post not_found')}>\n\t\t\t\t\t`;
	out += await get_template_part(wp, 'includes/no-results', '404');
	out += `\t\t\t\t</article>\n\t\t\t</div>\n\n\t\t\t${await get_sidebar(wp)}\t\t</div>\n\t</div>\n</div>\n\n`;
	out += await get_footer(wp);
	return out;
}
