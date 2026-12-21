// ← wp-content/themes/Divi/includes/social_icons.php
import { esc_html } from '../../../../html';
import type { WP } from '../../../../wp-settings';
import { esc_url } from '../../../../wp-includes/formatting';
import { et_get_option, php_empty, strval } from '../epanel/custom_functions';

// @ports wp-content/themes/Divi/includes/social_icons.php 4.27.6
export async function social_icons_php(wp: WP): Promise<string> {
	let out = '<ul class="et-social-icons">\n\n';
	const icon = (cls: string, label: string, url: string) => `\t<li class="et-social-icon et-social-${cls}">\n\t\t<a href="${esc_url(url)}" class="icon">\n\t\t\t<span>${esc_html(label)}</span>\n\t\t</a>\n\t</li>\n`;
	if ((await et_get_option(wp, 'divi_show_facebook_icon', 'on')) === 'on') out += icon('facebook', 'Facebook', strval(await et_get_option(wp, 'divi_facebook_url', '#')));
	if ((await et_get_option(wp, 'divi_show_twitter_icon', 'on')) === 'on') out += icon('twitter', 'X', strval(await et_get_option(wp, 'divi_twitter_url', '#')));
	// et_divi_is_fresh_install(): no logo set yet.
	const instagram_default = (await et_get_option(wp, 'divi_logo')) === false ? 'on' : 'false';
	if ((await et_get_option(wp, 'divi_show_instagram_icon', instagram_default)) === 'on') out += icon('instagram', 'Instagram', strval(await et_get_option(wp, 'divi_instagram_url', '#')));
	if ((await et_get_option(wp, 'divi_show_rss_icon', 'on')) === 'on') {
		const rss = await et_get_option(wp, 'divi_rss_url');
		out += icon('rss', 'RSS', php_empty(rss) ? `${wp.siteurl}/feed/` : strval(rss));
	}
	return out + '\n</ul>';
}
