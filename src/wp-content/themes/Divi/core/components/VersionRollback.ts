// ← wp-content/themes/Divi/core/components/VersionRollback.php: the "roll back to the previous version" feature. Here
// only its admin assets (the rollback itself needs Elegant Themes' update server, which WauPress never calls).
import type { WP } from '../../../../../wp-settings';
import { wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style } from '../../../../../wp-includes/class-wp-scripts';
import { add_action } from '../../../../../wp-includes/plugin';
import { THEME } from '../../theme';
import { ET_CORE_URL, ET_CORE_VERSION } from '../functions';

// @ports wp-content/themes/Divi/core/components/VersionRollback.php ET_Core_VersionRollback::enable 4.27.6 (et_setup_theme
// turns it on, on after_setup_theme)
export function et_divi_version_rollback_enable() {
	add_action('admin_enqueue_scripts', 'ET_Core_VersionRollback::assets', assets, 10, THEME);
}

// @ports wp-content/themes/Divi/core/components/VersionRollback.php ET_Core_VersionRollback::assets 4.27.6
function assets(wp: WP) {
	wp_register_style(wp, 'et-core-version-rollback', `${ET_CORE_URL(wp)}admin/css/version-rollback.css`, ['et-core-admin'], ET_CORE_VERSION);
	wp_enqueue_style(wp, 'et-core-version-rollback');
	wp_register_script(wp, 'et-core-version-rollback', `${ET_CORE_URL(wp)}admin/js/version-rollback.js`, ['jquery', 'jquery-ui-tabs', 'jquery-form', 'et-core-admin'], ET_CORE_VERSION, true);
	wp_enqueue_script(wp, 'et-core-version-rollback');
	wp_localize_script(wp, 'et-core-version-rollback', 'etCoreVersionRollbackI18n', { unknownError: 'An unknown error has occurred. Please try again later.' });
}
