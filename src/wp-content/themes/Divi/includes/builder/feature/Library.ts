// ← wp-content/themes/Divi/includes/builder/feature/Library.php: the Divi Library. Here the assets it adds to the admin
// pages that load the builder; the Library screens come with Divi's admin screens (Feature 10g).
import type { WP } from '../../../../../../wp-settings';
import { wp_enqueue_script, wp_enqueue_style, wp_register_script, wp_register_style } from '../../../../../../wp-includes/class-wp-scripts';
import { add_action } from '../../../../../../wp-includes/plugin';
import { ET_CORE_VERSION, et_core_load_main_fonts } from '../../../core/functions';
import { THEME } from '../../../theme';
import { et_builder_should_load_framework } from '../core';

const ET_BUILDER_URI = (wp: WP) => `${wp.siteurl}/wp-content/themes/Divi/includes/builder`;

// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::wp_hook_admin_enqueue_scripts 4.27.6
// (Library.php loads only where the builder framework does)
add_action('admin_enqueue_scripts', 'ET_Builder_Library::wp_hook_admin_enqueue_scripts', async (wp: WP, _hook: string, typenow = '') => {
	if (!(await et_builder_should_load_framework(wp))) return;
	et_core_load_main_fonts(wp);
	wp_register_style(wp, 'et-builder-notification-popup-styles', `${ET_BUILDER_URI(wp)}/styles/notification_popup_styles.css`, [], ET_CORE_VERSION);
	wp_enqueue_style(wp, 'et-builder-notification-popup-styles');
	if (typenow === 'et_pb_layout') throw new Error("The Divi Library's list screen assets are not ported yet.");
	wp_register_script(wp, 'et-builder-failure-notice', `${ET_BUILDER_URI(wp)}/scripts/failure_notice.js`, ['jquery'], ET_CORE_VERSION, false);
	wp_enqueue_script(wp, 'et-builder-failure-notice');
}, 4, THEME);
