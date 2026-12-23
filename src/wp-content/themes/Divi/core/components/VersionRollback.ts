// ← wp-content/themes/Divi/core/components/VersionRollback.php: the "roll back to the previous version" feature. Here
// its admin assets and its Theme Options box (the rollback itself needs Elegant Themes' update server, which WauPress
// never calls).
import type { WP } from '../../../../../wp-settings';
import { esc_html } from '../../../../../html';
import { et_get_option, et_update_option, php_empty, strval } from '../../epanel/custom_functions';
import { wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style } from '../../../../../wp-includes/class-wp-scripts';
import { add_action, do_action } from '../../../../../wp-includes/plugin';
import { sanitize_text_field } from '../../../../../wp-includes/formatting';
import { THEME } from '../../theme';
import { brand_theme } from '../../../../../brand';
import { ET_CORE_URL, ET_CORE_VERSION } from '../functions';

// @ports wp-content/themes/Divi/core/components/VersionRollback.php ET_Core_VersionRollback::enable 4.27.6 (et_setup_theme
// turns it on, on after_setup_theme)
export function et_divi_version_rollback_enable() {
	add_action('admin_enqueue_scripts', 'ET_Core_VersionRollback::assets', assets, 10, THEME);
	add_action('admin_init', 'ET_Core_VersionRollback::store_previous_version_number', store_previous_version_number, 10, THEME); // when the theme is replaced by hand
	add_action('after_switch_theme', 'ET_Core_VersionRollback::store_previous_version_number', store_previous_version_number, 10, THEME);
}

// @ports wp-content/themes/Divi/core/components/VersionRollback.php ET_Core_VersionRollback::store_previous_version_number 4.27.6
// (the versions kept in et_divi: divi_previous_installed_version, divi_latest_installed_version)
async function store_previous_version_number(wp: WP) {
	let previous_installed_version = strval(await et_get_option(wp, 'divi_previous_installed_version', ''));
	let latest_installed_version = strval(await et_get_option(wp, 'divi_latest_installed_version', ''));
	const theme_version = ET_CORE_VERSION; // et_get_theme_version()
	if (latest_installed_version === theme_version) return;
	if (latest_installed_version === '') latest_installed_version = theme_version;
	if (theme_version !== latest_installed_version) { previous_installed_version = latest_installed_version; latest_installed_version = theme_version; }
	await do_action(wp, 'et_store_before_new_version_update');
	await et_update_option(wp, 'divi_previous_installed_version', sanitize_text_field(previous_installed_version));
	await et_update_option(wp, 'divi_latest_installed_version', sanitize_text_field(latest_installed_version));
}

// @ports wp-content/themes/Divi/core/components/VersionRollback.php ET_Core_VersionRollback::assets 4.27.6
function assets(wp: WP) {
	wp_register_style(wp, 'et-core-version-rollback', `${ET_CORE_URL(wp)}admin/css/version-rollback.css`, ['et-core-admin'], ET_CORE_VERSION);
	wp_enqueue_style(wp, 'et-core-version-rollback');
	wp_register_script(wp, 'et-core-version-rollback', `${ET_CORE_URL(wp)}admin/js/version-rollback.js`, ['jquery', 'jquery-ui-tabs', 'jquery-form', 'et-core-admin'], ET_CORE_VERSION, true);
	wp_enqueue_script(wp, 'et-core-version-rollback');
	wp_localize_script(wp, 'et-core-version-rollback', 'etCoreVersionRollbackI18n', { unknownError: 'An unknown error has occurred. Please try again later.' });
}

// @ports wp-content/themes/Divi/core/components/VersionRollback.php ET_Core_VersionRollback::render_epanel_option 4.27.6
// (what it prints, and what the modal it adds to admin_footer prints: the page prints that in its footer; after an update
// there is a previous version, and the confirm / already-rolled-back modals are not ported yet)
export async function render_epanel_option(wp: WP): Promise<{ html: string; footer: string }> {
	const previous = await et_get_option(wp, 'divi_previous_installed_version', ''); // _get_previous_installed_version()
	if (!php_empty(previous)) throw new Error(`Divi's version rollback modals (a previous version, ${strval(previous)}) are not ported yet.`);
	const html = `\t\t<button type="button" class="et-button et-button--simple" data-et-core-modal=".et-core-version-rollback-modal">\n\t\t\t${esc_html('Rollback to the previous version')}\t\t</button>\n\t\t`;
	return { html, footer: render_epanel_no_previous_version_modal(wp) };
}

// @ports wp-content/themes/Divi/core/components/VersionRollback.php ET_Core_VersionRollback::render_epanel_no_previous_version_modal 4.27.6
const render_epanel_no_previous_version_modal = (wp: WP) => `		<div class="et-core-modal-overlay et-core-form et-core-version-rollback-modal et-core-modal-actionless">
			<div class="et-core-modal">
				<div class="et-core-modal-header">
					<h3 class="et-core-modal-title">
						${esc_html('Version Rollback')}					</h3>
					<a href="#" class="et-core-modal-close" data-et-core-modal="close"></a>
				</div>
				<div id="et-core-version-rollback-modal-content">
					<div class="et-core-modal-content">
						<p>
							${esc_html('The previously used version of %1$s does not support version rollback.').replace('%1$s', esc_html(brand_theme(wp, 'Divi')))}						</p>
					</div>
				</div>
			</div>
		</div>
		`;
