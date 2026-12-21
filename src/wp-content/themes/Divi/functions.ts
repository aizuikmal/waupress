// ← wp-content/themes/Divi/functions.php: what Divi sets up when it is the active theme (et_setup_theme, its widget
// areas, its menus) and the templates that print its pages. Divi itself is the user's own zip (vendor/Divi.zip); this
// is the port of its PHP.
import { register_theme_templates } from '..';
import type { WP } from '../../../wp-settings';
import { register_nav_menus } from '../../../wp-includes/nav-menu';
import { wp_nav_menu } from '../../../wp-includes/nav-menu-template';
import { post_password_required } from '../../../wp-includes/post-template';
import { add_theme_support } from '../../../wp-includes/theme';
import { is_active_sidebar } from '../../../wp-includes/widgets';
import { et_get_option, php_empty, strval } from './epanel/custom_functions';
import './includes/functions/sidebars';
import { footer_php } from './footer';
import { header_php } from './header';
import { navigation_php, no_results_php } from './includes/navigation';
import { social_icons_php } from './includes/social_icons';
import { index_php } from './index';
import { sidebar_footer_php, sidebar_php } from './sidebar';

export const THEME = 'Divi';

// @ports wp-content/themes/Divi/functions.php et_setup_theme 4.27.6 (menus and theme supports)
register_nav_menus(THEME, { 'primary-menu': 'Primary Menu', 'secondary-menu': 'Secondary Menu', 'footer-menu': 'Footer Menu' });
add_theme_support(THEME, 'title-tag');
add_theme_support(THEME, 'post-formats', ['video', 'audio', 'quote', 'gallery', 'link']);
for (const f of ['woocommerce', 'wc-product-gallery-zoom', 'wc-product-gallery-lightbox', 'wc-product-gallery-slider', 'customize-selective-refresh-widgets', 'wp-block-styles']) add_theme_support(THEME, f);

register_theme_templates(THEME, {
	'index.php': index_php, 'header.php': header_php, 'footer.php': footer_php, 'sidebar.php': sidebar_php, 'sidebar-footer.php': sidebar_footer_php,
	'includes/navigation.php': navigation_php, 'includes/no-results.php': no_results_php, 'includes/social_icons.php': social_icons_php,
});

// @ports wp-content/themes/Divi/functions.php et_divi_get_top_nav_items 4.27.6
export async function et_divi_get_top_nav_items(wp: WP) {
	const phone_number = strval(await et_get_option(wp, 'phone_number')).trim();
	const email = strval(await et_get_option(wp, 'header_email')).trim();
	const contact_info_defined = !!phone_number || !!email;
	const show_header_social_icons = await et_get_option(wp, 'show_header_social_icons', false);
	const secondary_nav = strval(await wp_nav_menu(wp, { theme_location: 'secondary-menu', container: '', fallback_cb: '', menu_id: 'et-secondary-nav', echo: false }));
	const top_info_defined = contact_info_defined || !!show_header_social_icons || !!secondary_nav;
	const two_info_panels = contact_info_defined && (!!show_header_social_icons || !!secondary_nav);
	return { phone_number, email, contact_info_defined, show_header_social_icons, secondary_nav, top_info_defined, two_info_panels };
}

// @ports wp-content/themes/Divi/functions.php et_divi_footer_active_sidebars 4.27.6
export async function et_divi_footer_active_sidebars(wp: WP): Promise<number[] | false> {
	let any = false;
	for (const n of [2, 3, 4, 5, 6, 7]) if (await is_active_sidebar(wp, n)) { any = true; break; }
	if (!any) return false;
	const columns = strval(await et_get_option(wp, 'footer_columns', '4'));
	if (['1', '2', '3', '4', '5', '6'].includes(columns)) return Array.from({ length: Number(columns) }, (_, i) => i + 2);
	if (['_1_4__3_4', '_3_4__1_4', '_1_3__2_3', '_2_3__1_3', '_3_5__2_5', '_2_5__3_5'].includes(columns)) return [2, 3];
	if (['_1_4__1_2', '_1_2__1_4', '_1_5__3_5', '_3_5__1_5', '_1_4_1_2_1_4', '_1_5_3_5_1_5'].includes(columns)) return [2, 3, 4];
	if (['_1_2__1_6', '_1_6__1_2'].includes(columns)) return [2, 3, 4, 5];
	return [2, 3, 4, 5, 6, 7];
}

// @ports wp-content/themes/Divi/functions.php et_get_footer_credits 4.27.6 (with et_get_safe_localization's allowed tags)
export async function et_get_footer_credits(wp: WP): Promise<string> {
	const original = 'Designed by <a href="https://www.elegantthemes.com" title="Premium WordPress Themes">Elegant Themes</a> | Powered by <a href="https://www.wordpress.org">WordPress</a>';
	if (!php_empty(await et_get_option(wp, 'disable_custom_footer_credits', false))) return '';
	const custom = strval(await et_get_option(wp, 'custom_footer_credits', ''));
	return custom.trim() === '' ? `<p id="footer-info">${original}</p>` : `<div id="footer-info">${custom}</div>`;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_post_format 4.27.6 (get_post_format: the post_format term)
export async function et_pb_post_format(wp: WP): Promise<string | false> {
	const post = wp.globals.post!;
	const format = await wp.db.prepare(`SELECT t.slug FROM wp_term_relationships r JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id JOIN wp_terms t ON t.term_id = tt.term_id
		WHERE r.object_id = ? AND tt.taxonomy = 'post_format' LIMIT 1`).bind(post.ID).first<{ slug: string }>();
	return format ? format.slug.replace(/^post-format-/, '') : false;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_divi_post_format_content 4.27.6 (standard posts: nothing;
// the audio, quote, link and gallery formats come later)
export async function et_divi_post_format_content(wp: WP): Promise<string> {
	const format = await et_pb_post_format(wp);
	if (post_password_required(wp, wp.globals.post!) || !format || !['audio', 'quote', 'link'].includes(format)) return '';
	throw new Error(`Divi's ${format} post format is not ported yet.`);
}

// @ports wp-content/themes/Divi/functions.php et_divi_post_meta 4.27.6 (the post info line: off by default)
export async function et_divi_post_meta(wp: WP): Promise<string> {
	const postinfo = await et_get_option(wp, wp.globals.wp_query?.is_single ? 'divi_postinfo2' : 'divi_postinfo1');
	if (!php_empty(postinfo)) throw new Error("Divi's post info line (et_pb_postinfo_meta) is not ported yet.");
	return '';
}
