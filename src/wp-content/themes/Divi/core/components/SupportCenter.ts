// ← wp-content/themes/Divi/core/components/SupportCenter.php: Divi's Support Center. Here what it adds to every admin
// screen (assets, body class, its menu item); the Support Center page itself comes with Divi's admin screens.
import type { WP } from '../../../../../wp-settings';
import { add_submenu_page } from '../../../../../wp-admin/includes/plugin';
import { wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script } from '../../../../../wp-includes/class-wp-scripts';
import { current_user_can } from '../../../../../wp-includes/capabilities';
import { wp_create_nonce } from '../../../../../wp-includes/pluggable';
import { add_action, add_filter } from '../../../../../wp-includes/plugin';
import { get_user_meta } from '../../../../../wp-includes/user';
import { admin_url } from '../../../../../wp-settings';
import { et_pb_is_allowed } from '../../includes/builder/core';
import { not_ported, THEME } from '../../theme';
import { ET_CORE_URL, ET_CORE_VERSION, et_core_register_admin_assets } from '../functions';

// @ports wp-content/themes/Divi/core/functions.php et_core_is_safe_mode_active 4.27.6 (no product)
const et_core_is_safe_mode_active = async (wp: WP) => !!wp.user && (await get_user_meta(wp.db, wp.user.ID, '_et_support_center_safe_mode')) === 'on';

// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::init 4.27.6 (et_add_divi_support_center,
// on init: after the builder has loaded)
export function et_add_divi_support_center() {
	// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::admin_enqueue_scripts_styles 4.27.6
	// (not on its own page: that comes with the page)
	add_action('admin_enqueue_scripts', 'ET_Core_SupportCenter::admin_enqueue_scripts_styles', (wp: WP) => {
		et_core_register_admin_assets(wp);
		wp_enqueue_style(wp, 'et-core-admin');
		wp_enqueue_script(wp, 'et-core-admin');
	}, 10, THEME);

	// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::enqueue_scripts_styles 4.27.6
	add_action('admin_enqueue_scripts', 'ET_Core_SupportCenter::enqueue_scripts_styles', (wp: WP) => {
		if (!wp.user) return;
		wp_register_script(wp, 'et-support-center', `${ET_CORE_URL(wp)}admin/js/support-center.js`, ['jquery', 'underscore'], ET_CORE_VERSION, true);
		wp_enqueue_script(wp, 'et-support-center');
		wp_localize_script(wp, 'et-support-center', 'etSupportCenter', {
			ajaxLoaderImg: `${ET_CORE_URL(wp)}admin/images/ajax-loader.gif`, ajaxURL: admin_url(wp, 'admin-ajax.php'), siteURL: wp.siteurl,
			supportCenterURL: admin_url(wp, 'admin.php?page=et_support_center#et_card_safe_mode'), nonce: wp_create_nonce(wp, 'support_center'),
		});
	}, 10, THEME);

	// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::add_admin_body_class_name 4.27.6
	add_filter('admin_body_class', 'ET_Core_SupportCenter::add_admin_body_class_name', async (wp: WP, admin_classes: string) => {
		const classes = [...admin_classes.split(' '), 'et-admin-page'];
		if (await et_core_is_safe_mode_active(wp)) classes.push('et-safe-mode-active');
		return classes.join(' ');
	}, 10, THEME);

	// @ports wp-content/themes/Divi/core/components/SupportCenter.php ET_Core_SupportCenter::add_admin_menu_item 4.27.6 (divi_theme)
	add_action('admin_menu', 'ET_Core_SupportCenter::add_admin_menu_item', async (wp: WP) => {
		if (!(await et_pb_is_allowed(wp, 'et_support_center'))) return; // $this->current_user_can(): et_pb_is_allowed with the builder in
		const capability = (await current_user_can(wp, 'manage_options')) ? 'manage_options' : 'edit_theme_options';
		if (!(await et_pb_is_allowed(wp, 'support_center'))) return;
		await add_submenu_page(wp, 'et_divi_options', 'Support Center', 'Support Center', capability, 'et_support_center_divi', not_ported('Support Center'));
	}, 10, THEME);
}
