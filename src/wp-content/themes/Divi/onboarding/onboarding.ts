// ← wp-content/themes/Divi/onboarding/onboarding.php: Divi's Dashboard (onboarding) page. Here its menu item; the page
// itself is not in Feature 10 (no Elegant Themes account to connect).
import type { WP } from '../../../../wp-settings';
import { add_submenu_page } from '../../../../wp-admin/includes/plugin';
import { get_option } from '../../../../wp-includes/option';
import { not_ported } from '../theme';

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

// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::add_admin_submenu_item 4.27.6
export async function add_admin_submenu_item(wp: WP) {
	const bubbles = await show_onboarding_notice_bubbles(wp);
	return add_submenu_page(wp, 'et_divi_options', 'Dashboard', bubbles === 0 ? 'Dashboard' : `Dashboard <span class="awaiting-mod">${bubbles}</span>`,
		'manage_options', 'et_onboarding', not_ported('Dashboard (onboarding)'), 0);
}
