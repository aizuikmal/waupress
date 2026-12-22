// ← wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/admin.php: the Theme Builder's admin page.
// Here its menu item; the page comes with the Theme Builder (Feature 10h).
import type { WP } from '../../../../../../../wp-settings';
import { add_submenu_page } from '../../../../../../../wp-admin/includes/plugin';
import { current_user_can } from '../../../../../../../wp-includes/capabilities';
import { not_ported } from '../../../../theme';
import { et_pb_is_allowed } from '../../core';

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/admin.php et_theme_builder_add_admin_page 4.27.6
export async function et_theme_builder_add_admin_page(wp: WP, parent: string) {
	if (!(await et_pb_is_allowed(wp, 'theme_builder')) || !(await current_user_can(wp, 'edit_theme_options')) || !(await current_user_can(wp, 'edit_others_posts'))) return;
	await add_submenu_page(wp, parent, 'Theme Builder', 'Theme Builder', 'edit_others_posts', 'et_theme_builder', not_ported('Theme Builder'));
}
