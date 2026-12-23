// ← wp-content/themes/Divi/includes/builder/class-et-builder-settings.php: ET_Builder_Settings, the builder's settings. Its
// ePanel tab (add_epanel_tab, add_epanel_tab_content) is in epanel.json's options list (npm run upstream epanel); here the
// callback it adds on et_epanel_update_option (_register_callbacks, in wp-admin with Divi's own ePanel).
import type { WP } from '../../../../../wp-settings';
import { current_user_can } from '../../../../../wp-includes/capabilities';
import { add_action, did_action } from '../../../../../wp-includes/plugin';
import { THEME } from '../../theme';

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-settings.php ET_Builder_Settings::update_option_cb 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-settings.php ET_Builder_Settings::_maybe_clear_cached_static_css_files 4.27.6
// @ports wp-content/themes/Divi/core/components/PageResource.php ET_Core_PageResource::remove_static_resources 4.27.6 ('all',
// 'all': the security check, then all of et-cache)
add_action('et_epanel_update_option', 'ET_Builder_Settings::update_option_cb', async (wp: WP, setting: string) => {
	if (did_action(wp, 'wp_ajax_et_fb_ajax_save')) return;
	if (!['et_pb_css_in_footer', 'et_pb_static_css_file'].includes(setting)) return;
	if (!(await current_user_can(wp, 'edit_posts'))) return; // et_core_security_check_passed( 'edit_posts' )
	const { remove_all_static_resources } = await import('../../core/components/PageResource'); // (here: a static import would load the page resources' modules earlier, changing the order Divi's front-end hooks are added in)
	await remove_all_static_resources(wp);
}, 10, THEME);
