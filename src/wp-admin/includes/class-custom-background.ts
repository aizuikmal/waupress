// ← wp-admin/includes/class-custom-background.php: the old Background screen (Appearance → Background,
// themes.php?page=custom-background) a theme with custom-background support gets. Here its menu item; the screen is
// not ported (the Customizer's Background control is the way in).
import type { WP } from '../../wp-settings';
import { add_action } from '../../wp-includes/plugin';
import { current_theme_supports } from '../../wp-includes/theme';
import { add_theme_page } from './plugin';

// @ports wp-admin/includes/class-custom-background.php Custom_Background::init 7.2 (admin_menu)
add_action('admin_menu', 'Custom_Background::init', async (wp: WP) => {
	if (!current_theme_supports(wp, 'custom-background')) return; // _custom_header_background_just_in_time
	await add_theme_page(wp, 'Background', 'Background', 'edit_theme_options', 'custom-background', () => {
		throw new Error("WordPress's Custom Background screen is not ported yet.");
	});
});
