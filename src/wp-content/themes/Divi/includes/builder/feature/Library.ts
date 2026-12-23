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

// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::update_old_layouts 4.27.6 (admin_init; with
// no Library layouts there is nothing to update or delete: layouts to give a built-for type or a layout type, and the legacy
// predefined layouts to remove, are not ported yet and throw. The layout queries are read here as any et_pb_layout post)
export async function update_old_layouts(wp: WP) {
	// Dynamic imports: this file loads early, its static imports must not change which modules load first.
	const { get_theme_mod, set_theme_mod } = await import('../../../../../../wp-includes/class-wp-customize-manager');
	const { et_get_option, et_update_option } = await import('../../../epanel/custom_functions');
	const layouts = async (where = '') => Number((await wp.db.prepare(`SELECT COUNT(*) AS n FROM wp_posts p WHERE p.post_type = 'et_pb_layout'${where}`).first<{ n: number }>())?.n ?? 0);
	if ((await get_theme_mod(wp, 'et_updated_layouts_built_for_post_types', 'no')) !== 'yes') {
		if (await layouts(" AND NOT EXISTS (SELECT 1 FROM wp_postmeta m WHERE m.post_id = p.ID AND m.meta_key = '_et_pb_built_for_post_type')")) throw new Error("The Divi Library's update of old layouts (_et_pb_built_for_post_type) is not ported yet.");
		await set_theme_mod(wp, 'et_updated_layouts_built_for_post_types', 'yes');
	}
	if (!(await et_get_option(wp, 'et_pb_layouts_updated', false))) {
		if (await layouts()) throw new Error("The Divi Library's update of old layouts (their layout_type) is not ported yet.");
		await et_update_option(wp, 'et_pb_layouts_updated', true);
	}
	if (!(await et_get_option(wp, 'library_removed_legacy_layouts', false))) {
		if (await layouts(" AND EXISTS (SELECT 1 FROM wp_postmeta m WHERE m.post_id = p.ID AND m.meta_key = '_et_pb_predefined_layout')")) throw new Error("The Divi Library's removal of legacy layouts is not ported yet.");
		await et_update_option(wp, 'library_removed_legacy_layouts', true);
	}
}
