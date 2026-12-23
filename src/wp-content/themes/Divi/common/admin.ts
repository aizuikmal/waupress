// ← wp-content/themes/Divi/common/admin.php: the data Divi's common apps read (et_common_data), printed in the admin head.
import type { WP } from '../../../../wp-settings';
import { current_user_can } from '../../../../wp-includes/capabilities';
import { get_option } from '../../../../wp-includes/option';
import { wp_json_encode } from '../../../../wp-includes/functions';
import { add_action } from '../../../../wp-includes/plugin';
import { fill_dumped } from '../core/dumped-assets';
import EPANEL_DUMP from '../epanel/epanel.json' with { type: 'json' };
import { THEME } from '../theme';

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/local-library.php et_theme_builder_get_terms 4.27.6
// (wp_json_encode of an array keyed by term id, in name order: an object, written by hand as JSON objects reorder integer keys)
async function et_theme_builder_get_terms(wp: WP, taxonomy: string): Promise<string> {
	const { results } = await wp.db.prepare(`SELECT t.term_id, t.name, t.slug, tt.count FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = ? ORDER BY t.name`)
		.bind(taxonomy).all<{ term_id: number; name: string; slug: string; count: number }>();
	if (!results.length) return '[]';
	return `{${results.map(t => `"${t.term_id}":${wp_json_encode({ id: t.term_id, name: t.name, slug: t.slug, count: t.count })}`).join(',')}}`;
}

// @ports wp-content/themes/Divi/common/admin.php et_common_global_js_vars 4.27.6 (wp-admin's Theme Options page, the Divi
// Library list, Divi's Dashboard and wherever the backend builder is on: the script as the reference prints it on Theme Options,
// epanel.json (the same on all of them), with this request's nonces, site domain, layout categories and tags and category
// rights; a domain token is not ported yet; the Theme Builder comes later)
add_action('admin_head', 'et_common_global_js_vars', async (wp: WP) => {
	const page = wp.url.searchParams.get('page');
	const is_divi_library = wp.url.pathname === '/wp-admin/edit.php' && wp.url.searchParams.get('post_type') === 'et_pb_layout';
	if (page === 'et_theme_builder') throw new Error("BINA's et_common_data on the Theme Builder is not ported yet.");
	// Theme Options, the Divi Library, Divi's Dashboard (et_builder_is_et_onboarding_page: any wp-admin page with
	// page=et_onboarding) and wherever the backend builder is on (et_builder_bfb_enabled: post.php, post-new.php)
	if (!(wp.url.pathname === '/wp-admin/admin.php' && page === 'et_divi_options') && !is_divi_library && page !== 'et_onboarding') {
		const { et_builder_bfb_enabled } = await import('../includes/builder/core'); // (a module with its own hooks)
		if (!(await et_builder_bfb_enabled(wp))) return '';
	}
	if (String(await get_option(wp, 'et_server_domain_token', '')) !== '') throw new Error("BINA's et_common_data with a Divi Cloud domain token is not ported yet.");
	const host = new URL(wp.siteurl).hostname; // wp_parse_url( get_site_url() )['host']
	return fill_dumped(wp, EPANEL_DUMP.common_data.replaceAll('{{siteurl_json}}', wp.siteurl.replaceAll('/', '\\/')))
		.replace('"site_domain":"localhost"', `"site_domain":${JSON.stringify(host)}`)
		.replace('"layoutCategories":[],"layoutTags":[]', `"layoutCategories":${await et_theme_builder_get_terms(wp, 'layout_category')},"layoutTags":${await et_theme_builder_get_terms(wp, 'layout_tag')}`)
		.replace('"localCategoriesEdit":"allowed"', `"localCategoriesEdit":"${(await current_user_can(wp, 'manage_categories')) ? 'allowed' : 'notAllowed'}"`);
}, 10, THEME);

// @ports wp-content/themes/Divi/common/admin.php et_common_global_js_vars 4.27.6 (wp_head: the public site in the Visual Builder,
// the script as the reference prints it there (the Visual Builder dump), with this request's nonces, site domain and category
// rights, layout categories and tags; a domain token is not ported yet)
// common/admin.php is loaded after functions.php (et_common's setup, after_setup_theme): its callback goes after the theme's
// own wp_head ones (functions.ts calls this at its end).
export function et_common_wp_head_hooks() {
add_action('wp_head', 'et_common_global_js_vars', async (wp: WP) => {
	// (imported here: frontend-builder/ loads after this file, so a static import would move other modules' callbacks)
	if (!(await (await import('../includes/builder/frontend-builder/init')).et_core_is_fb_enabled(wp))) return '';
	if (String(await get_option(wp, 'et_server_domain_token', '')) !== '') throw new Error("BINA's et_common_data with a Divi Cloud domain token is not ported yet.");
	const host = new URL(wp.siteurl).hostname; // wp_parse_url( get_site_url() )['host']
	const { vb_dump } = await import('../includes/builder/frontend-builder/dump');
	return fill_dumped(wp, vb_dump().common_data.replaceAll('{{siteurl_json}}', wp.siteurl.replaceAll('/', '\\/')))
		.replace('"site_domain":"localhost"', `"site_domain":${JSON.stringify(host)}`)
		.replace('"layoutCategories":[],"layoutTags":[]', `"layoutCategories":${await et_theme_builder_get_terms(wp, 'layout_category')},"layoutTags":${await et_theme_builder_get_terms(wp, 'layout_tag')}`)
		.replace('"localCategoriesEdit":"allowed"', `"localCategoriesEdit":"${(await current_user_can(wp, 'manage_categories')) ? 'allowed' : 'notAllowed'}"`);
}, 10, THEME);
}
