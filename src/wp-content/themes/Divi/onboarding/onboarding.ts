// ← wp-content/themes/Divi/onboarding/onboarding.php: Divi's Dashboard (onboarding) page. Here its menu item; the page
// itself is not in Feature 10 (no Elegant Themes account to connect).
import type { WP } from '../../../../wp-settings';
import { add_submenu_page } from '../../../../wp-admin/includes/plugin';
import { delete_transient, get_option, get_transient, set_transient } from '../../../../wp-includes/option';
import { add_action } from '../../../../wp-includes/plugin';
import { admin_url } from '../../../../wp-settings';
import { not_ported, THEME } from '../theme';

// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::show_onboarding_notice_bubbles 4.27.6
export async function show_onboarding_notice_bubbles(wp: WP): Promise<number> {
	const api_key_status = await get_option(wp, 'et_account_api_key_status', false);
	const account_status = await get_option(wp, 'et_account_status', 'not_active');
	const options = (await get_option(wp, 'et_automatic_updates_options', [])) as Record<string, string> | [];
	if (!options || (Array.isArray(options) ? !options.length : !Object.keys(options).length) || (options as Record<string, string>).username === '') return 1;
	if (['expired', 'not_found'].includes(String(account_status))) return 1;
	if (api_key_status && ['not_active', 'deactivated', 'invalid'].includes(String(api_key_status))) return 1;
	return 0;
}

// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::onboarding_page 4.27.6 (its markup in the admin page, so the
// screen's hooks run as on the reference: admin_notices prints Divi's one-time welcome notice here, where an activation lands.
// The onboarding app (its scripts and styles) is not in Feature 10: the page stays empty)
async function onboarding_page(wp: WP): Promise<Response> {
	const { admin_page } = await import('../../../../wp-admin/admin-header'); // (dynamic: this file loads early)
	return admin_page(wp, {
		title: 'Dashboard', hook_suffix: 'divi_page_et_onboarding', screen_id: 'divi_page_et_onboarding', parent_file: 'et_divi_options', submenu_file: 'et_onboarding',
		screen: { help_tabs: [], help_sidebar: '', nonce: '' }, body: '\t\t<div id="et-onboarding"></div>\n\t\t',
	});
}

// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::add_admin_submenu_item 4.27.6
export async function add_admin_submenu_item(wp: WP) {
	const bubbles = await show_onboarding_notice_bubbles(wp);
	return add_submenu_page(wp, 'et_divi_options', 'Dashboard', bubbles === 0 ? 'Dashboard' : `Dashboard <span class="awaiting-mod">${bubbles}</span>`,
		'manage_options', 'et_onboarding', onboarding_page, 0);
}

// @ports wp-content/themes/Divi/onboarding/functions.php et_onboarding_trigger_redirect 4.27.6 (after_switch_theme; functions.php adds it
// as it loads, so it is the first of Divi's callbacks there)
// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::redirect_to_onboarding_page 4.27.6
// The request that finishes an activation goes on to Divi's Dashboard and exits: the after_switch_theme callbacks after it, the
// rest of check_theme_switched (theme_switched stays set) and of the request do not run, so the next request finishes the switch.
// The transient is stored as '1', which reads back as a string (no object cache): that next request deletes it.
add_action('after_switch_theme', 'et_onboarding_trigger_redirect', async (wp: WP) => {
	if (wp.options.get('stylesheet') !== 'Divi') return;
	const redirected = await get_transient(wp, 'et_onboarding_redirect_done');
	if (typeof redirected !== 'boolean') await delete_transient(wp, 'et_onboarding_redirect_done');
	if (redirected) return;
	await set_transient(wp, 'et_onboarding_redirect_done', true, 86400); // DAY_IN_SECONDS
	const { WP_Exit } = await import('../../../../wp-includes/functions'); // (dynamic: this file loads early)
	throw new WP_Exit(new Response(null, { status: 302, headers: { 'X-Redirect-By': 'WordPress', Location: admin_url(wp, 'admin.php?page=et_onboarding&content=disabled') } }));
}, 10, THEME);

// @ports wp-content/themes/Divi/onboarding/functions.php et_onboarding_remove_transients 4.27.6 (switch_theme, with Divi's code)
// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::remove_transients 4.27.6
add_action('switch_theme', 'et_onboarding_remove_transients', (wp: WP) => delete_transient(wp, 'et_onboarding_redirect_done'), 10, THEME);
