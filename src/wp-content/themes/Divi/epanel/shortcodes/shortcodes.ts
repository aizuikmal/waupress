// ← wp-content/themes/Divi/epanel/shortcodes/shortcodes.php: Elegant Themes' old content shortcodes ([box], [tabs],
// [one_half], …), which Divi still registers on init. Registered here under their names (the editors list them);
// what they print is not ported yet, so content using one fails loudly instead of showing the raw tag.
import { add_shortcode } from '../../../../../wp-includes/shortcodes';
import type { WP } from '../../../../../wp-settings';
import { add_action } from '../../../../../wp-includes/plugin';
import { THEME } from '../../theme';

const TAGS = ['digg', 'stumble', 'facebook', 'twitter', 'feedburner', 'retweet', 'protected', 'box', 'tooltip', 'learn_more', 'button', 'slide', 'tabs',
	'tabcontainer', 'imagetabcontainer', 'imagetabtext', 'tabtext', 'tabcontent', 'tab', 'imagetab', 'author', 'author_image', 'author_info', 'pricing_table',
	'custom_list', 'pricing', 'feature', 'dropcap', 'testimonial', 'quote', 'one_half', 'one_half_last', 'one_third', 'one_third_last', 'one_fourth',
	'one_fourth_last', 'two_third', 'two_third_last', 'three_fourth', 'three_fourth_last'];

// @ports wp-content/themes/Divi/functions.php et_divi_activate_features 4.27.6 (the names; the callbacks are not ported)
for (const tag of TAGS) add_shortcode(tag, () => { throw new Error(`Divi's [${tag}] shortcode is not ported yet.`); }, THEME);

// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_init_shortcodes 4.27.6 (admin_head of the editing screens,
// the classic editor only; its TinyMCE buttons and plugin come with WordPress's Visual editor)
// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_add_simple_buttons 4.27.6 (wp_print_scripts( 'quicktags' ),
// then the quicktags buttons, as the reference prints them: classic-editor.json)
// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_advanced_buttons 4.27.6 (on edit_form_advanced / edit_page_form)
// (et_init_shortcodes' conditions; et_advanced_buttons asks them itself, as this port makes the page's body before its head)
async function shortcodes_on(wp: WP): Promise<boolean> {
	if (!['/wp-admin/post-new.php', '/wp-admin/page-new.php', '/wp-admin/post.php', '/wp-admin/page.php'].includes(wp.url.pathname)) return false;
	if (wp.globals.use_block_editor !== false) return false; // et_core_is_gutenberg_enabled()
	const { current_user_can } = await import('../../../../../wp-includes/capabilities');
	return (await current_user_can(wp, 'edit_posts')) && current_user_can(wp, 'edit_pages');
}
add_action('admin_head', 'et_init_shortcodes', async (wp: WP) => {
	if (!(await shortcodes_on(wp))) return '';
	const { default: CLASSIC } = await import('../../includes/builder/feature/classic-editor.json', { with: { type: 'json' } }); // (only here)
	if (!CLASSIC.version) throw new Error("BINA's classic screen is not dumped yet (npm run upstream divi-classic).");
	// wp_print_scripts() fires wp_print_scripts, so WordPress's just-in-time localizations are added again
	const { print_queue, wp_just_in_time_script_localization_again } = await import('../../../../../wp-includes/class-wp-scripts');
	wp_just_in_time_script_localization_again(wp);
	return print_queue(wp, 'scripts', 1, ['quicktags']) + CLASSIC.simple_buttons;
}, 10, THEME);
for (const hook of ['edit_form_advanced', 'edit_page_form']) {
	add_action(hook, 'et_advanced_buttons', async (wp: WP) => {
		if (!(await shortcodes_on(wp))) return '';
		const { default: CLASSIC } = await import('../../includes/builder/feature/classic-editor.json', { with: { type: 'json' } });
		return CLASSIC.advanced_buttons;
	}, 10, THEME);
}
