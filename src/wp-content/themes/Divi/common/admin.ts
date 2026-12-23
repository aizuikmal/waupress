// ← wp-content/themes/Divi/common/admin.php: the data Divi's common apps read (et_common_data), printed in the admin head.
import type { WP } from '../../../../wp-settings';
import { current_user_can } from '../../../../wp-includes/capabilities';
import { get_option } from '../../../../wp-includes/option';
import { add_action } from '../../../../wp-includes/plugin';
import { fill_dumped } from '../core/dumped-assets';
import EPANEL_DUMP from '../epanel/epanel.json' with { type: 'json' };
import { THEME } from '../theme';

// @ports wp-content/themes/Divi/common/admin.php et_common_global_js_vars 4.27.6 (wp-admin's Theme Options page: the script as
// the reference prints it there, epanel.json, with this request's nonces, site domain and category rights; a domain token or
// layout categories and tags are not ported yet; the Theme Builder, the Divi Library and the backend builder come later)
add_action('admin_head', 'et_common_global_js_vars', async (wp: WP) => {
	const page = wp.url.searchParams.get('page');
	const is_divi_library = wp.url.pathname === '/wp-admin/edit.php' && wp.url.searchParams.get('post_type') === 'et_pb_layout';
	if (page === 'et_theme_builder' || is_divi_library) throw new Error("BINA's et_common_data on the Theme Builder and the Divi Library is not ported yet.");
	if (!(wp.url.pathname === '/wp-admin/admin.php' && page === 'et_divi_options')) return '';
	if (String(await get_option(wp, 'et_server_domain_token', '')) !== '') throw new Error("BINA's et_common_data with a Divi Cloud domain token is not ported yet.");
	const terms = await wp.db.prepare("SELECT COUNT(*) AS n FROM wp_term_taxonomy WHERE taxonomy IN ('layout_category', 'layout_tag')").first<{ n: number }>();
	if (terms?.n) throw new Error("BINA's et_common_data with layout categories or tags (et_theme_builder_get_terms) is not ported yet.");
	const host = new URL(wp.siteurl).hostname; // wp_parse_url( get_site_url() )['host']
	return fill_dumped(wp, EPANEL_DUMP.common_data.replaceAll('{{siteurl_json}}', wp.siteurl.replaceAll('/', '\\/')))
		.replace('"site_domain":"localhost"', `"site_domain":${JSON.stringify(host)}`)
		.replace('"localCategoriesEdit":"allowed"', `"localCategoriesEdit":"${(await current_user_can(wp, 'manage_categories')) ? 'allowed' : 'notAllowed'}"`);
}, 10, THEME);
