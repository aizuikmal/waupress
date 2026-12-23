// ← wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/admin.php: the Theme Builder's admin page.
// Here its menu item and what it adds to Divi's Dashboard; the page comes with the Theme Builder (Feature 10h).
import type { WP } from '../../../../../../../wp-settings';
import { add_submenu_page } from '../../../../../../../wp-admin/includes/plugin';
import { current_user_can } from '../../../../../../../wp-includes/capabilities';
import { get_option } from '../../../../../../../wp-includes/option';
import { not_ported } from '../../../../theme';
import { et_pb_is_allowed } from '../../core';
import { et_get_option } from '../../../../epanel/custom_functions';
import { apply_dumped_assets, fill_values, localized_json } from '../../../../core/dumped-assets';
import { et_core_get_et_account } from '../../../../core/functions';
import { DASHBOARD, dashboard_dumped, et_builder_is_et_onboarding_page } from '../../../../onboarding/onboarding';

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/admin.php et_theme_builder_add_admin_page 4.27.6
export async function et_theme_builder_add_admin_page(wp: WP, parent: string) {
	if (!(await et_pb_is_allowed(wp, 'theme_builder')) || !(await current_user_can(wp, 'edit_theme_options')) || !(await current_user_can(wp, 'edit_others_posts'))) return;
	await add_submenu_page(wp, parent, 'Theme Builder', 'Theme Builder', 'edit_others_posts', 'et_theme_builder', not_ported('Theme Builder'));
}

// A value as wp_localize_script encodes a nested one.
const enc = localized_json;
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/admin.php et_theme_builder_enqueue_scripts 4.27.6
// (on the Dashboard; the Theme Builder page is Feature 10h. Its data as the reference has it for a site with no Theme
// Builder templates, layout categories or tags, Divi Cloud domain token or Role Editor settings and the AI app's defaults
// unset, from dashboard.json, with this site's name, tagline and Elegant Themes account; any other state throws)
export async function et_theme_builder_enqueue_scripts(wp: WP) {
	if (wp.url.searchParams.get('page') === 'et_theme_builder') throw new Error("BINA's Theme Builder page is not ported yet.");
	if (!et_builder_is_et_onboarding_page(wp)) return;
	dashboard_dumped();
	const tb = await wp.db.prepare("SELECT COUNT(*) AS n FROM wp_posts WHERE post_type IN ('et_template', 'et_theme_builder', 'et_header_layout', 'et_body_layout', 'et_footer_layout')").first<{ n: number }>();
	if (tb?.n) throw new Error("BINA's Divi Dashboard with Theme Builder templates is not ported yet.");
	const terms = await wp.db.prepare("SELECT COUNT(*) AS n FROM wp_term_taxonomy WHERE taxonomy IN ('layout_category', 'layout_tag')").first<{ n: number }>();
	if (terms?.n) throw new Error("BINA's Divi Dashboard with layout categories or tags is not ported yet.");
	if (String(await get_option(wp, 'et_server_domain_token', '')) !== '') throw new Error("BINA's Divi Dashboard with a Divi Cloud domain token is not ported yet.");
	const roles = await get_option(wp, 'et_pb_role_settings', []);
	if (roles && typeof roles === 'object' && Object.keys(roles).length) throw new Error("BINA's Divi Dashboard with Role Editor settings is not ported yet.");
	for (const [name, value] of Object.entries(DASHBOARD.theme_builder_inputs)) {
		if (JSON.stringify(await et_get_option(wp, name, '')) !== JSON.stringify(value)) throw new Error(`BINA's Divi Dashboard with the Divi option ${name} changed is not ported yet.`);
	}
	const tagline = wp.options.get('blogdescription') ?? '';
	const values: Record<string, string> = {
		blogname: enc(wp.options.get('blogname') ?? ''),
		site_description: enc(tagline !== 'Just another WordPress site' ? tagline : ''), // ET_AI_App: the tagline unless it is WordPress's sample one
		et_account: enc(await et_core_get_et_account(wp)),
		site_domain: enc(new URL(wp.siteurl).hostname), // wp_parse_url( get_site_url() )['host']
	};
	const filled = fill_values(wp, DASHBOARD.theme_builder, values);
	apply_dumped_assets(wp, filled);
}
