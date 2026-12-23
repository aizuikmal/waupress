// ← wp-content/themes/Divi/epanel/custom_functions.php: Divi's options (all in the one `et_divi` option), its fallback
// menus, the blog excerpts and the post thumbnails of its templates.
import { esc_attr, esc_html } from '../../../../html';
import type { PhpValue } from '../../../../php';
import { home_url, type WP } from '../../../../wp-settings';
import { wp_list_categories, get_categories } from '../../../../wp-includes/category-template';
import { esc_url } from '../../../../wp-includes/formatting';
import { wp_get_attachment_image_src } from '../../../../wp-includes/media';
import { get_option, update_option } from '../../../../wp-includes/option';
import { add_action, apply_filters } from '../../../../wp-includes/plugin';
import { THEME } from '../theme';
import { get_post, get_post_meta } from '../../../../wp-includes/post';
import { apply_the_content, get_the_password_form, post_password_required, wp_list_pages } from '../../../../wp-includes/post-template';
import type { WP_Query } from '../../../../wp-includes/class-wp-query';
import { is_customize_preview } from '../../../../wp-includes/customize-preview';
import { et_strip_shortcodes } from '../includes/builder/functions';

// PHP's empty() and (string) of an option value.
export const php_empty = (v: unknown) => v === undefined || v === null || v === false || v === '' || v === '0' || v === 0
	|| (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).length === 0);
export const strval = (v: unknown) => (v === null || v === undefined || v === false ? '' : v === true ? '1' : String(v));

// global $et_theme_options: the et_divi option, read once per request (every time in the Customizer's preview).
const theme_options = new WeakMap<WP, Record<string, PhpValue> | false>();

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_get_option 4.27.6 (options in one row, as Divi keeps them;
// no WPML ids)
export async function et_get_option(wp: WP, name: string, default_value: PhpValue = '', force_default = false): Promise<PhpValue> {
	if (!theme_options.has(wp) || is_customize_preview(wp)) {
		const v = await get_option(wp, 'et_divi', false);
		theme_options.set(wp, v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, PhpValue> : false);
	}
	const options = theme_options.get(wp)!;
	const isset = !!options && options[name] !== undefined && options[name] !== null;
	let value: PhpValue = isset ? (options as Record<string, PhpValue>)[name] : false;
	if (!isset && (!php_empty(default_value) || force_default)) value = default_value;
	return apply_filters(wp, `et_get_option_et_divi_${name}`, value, `et_divi_${name}`);
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_update_option 4.27.6 (options in one row; no global or product settings)
export async function et_update_option(wp: WP, name: string, value: PhpValue): Promise<void> {
	if (!theme_options.has(wp) || is_customize_preview(wp)) {
		const v = await get_option(wp, 'et_divi', false);
		theme_options.set(wp, v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, PhpValue> : false);
	}
	const options = { ...(theme_options.get(wp) || {}), [name]: value }; // false becomes an array, as PHP makes it
	theme_options.set(wp, options);
	await update_option(wp, 'et_divi', options);
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php show_page_menu 4.27.6 (the list, as a string)
export async function show_page_menu(wp: WP, custom_class = 'nav clearfix', add_ul_container = true, add_home_link = true, is_footer = false): Promise<string> {
	const menupages = await et_get_option(wp, 'divi_menupages');
	const exclude = Array.isArray(menupages) ? menupages.map(Number) : menupages && typeof menupages === 'object' ? Object.values(menupages).map(Number) : [];
	// "depth=<tiers>" with dropdowns on (an empty value: every level), else "depth=1".
	let depth = (await et_get_option(wp, 'divi_enable_dropdowns')) === 'on' ? Number(await et_get_option(wp, 'divi_tiers_shown_pages')) || 0 : 1;
	if (is_footer) depth = 1;
	const page_menu = await wp_list_pages(wp, {
		sort_column: strval(await et_get_option(wp, 'divi_sort_pages')), sort_order: strval(await et_get_option(wp, 'divi_order_page')).toUpperCase() === 'DESC' ? 'DESC' : 'ASC',
		depth, exclude, title_li: '',
	});
	let out = add_ul_container ? `<ul class="${esc_attr(custom_class)}">` : '';
	if ((await et_get_option(wp, 'divi_home_link')) === 'on' && add_home_link) {
		const q = wp.globals.wp_query;
		out += `\t\t\t\t<li ${q?.is_front_page || q?.is_home ? 'class="current_page_item"' : ''}><a href="${esc_url(home_url(wp, ''))}">Home</a></li>\n\t\t\t`;
	}
	out += page_menu;
	if (add_ul_container) out += '</ul>';
	return out;
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php show_categories_menu 4.27.6 (the list, as a string)
export async function show_categories_menu(wp: WP, custom_class = 'nav clearfix', add_ul_container = true): Promise<string> {
	const menucats = await et_get_option(wp, 'divi_menucats');
	const exclude = Array.isArray(menucats) ? menucats.map(Number) : menucats && typeof menucats === 'object' ? Object.values(menucats).map(Number) : menucats ? [Number(menucats)] : [];
	const hide_empty = (await et_get_option(wp, 'divi_categories_empty')) === 'on';
	const depth = (await et_get_option(wp, 'divi_enable_dropdowns_categories')) === 'on' ? Number(await et_get_option(wp, 'divi_tiers_shown_categories')) || 0 : 1;
	// "orderby=<option>&order=<option>": unset options pass empty values (term ids, newest first).
	const orderby = strval(await et_get_option(wp, 'divi_sort_cat'));
	const order = strval(await et_get_option(wp, 'divi_order_cat'));
	// get_categories( … ): only when there are some does the list print.
	const categories = await get_categories(wp, { orderby, order, exclude, hide_empty });
	if (!categories.length) return '';
	const list = await wp_list_categories(wp, { orderby, order, depth, exclude, hide_empty, title_li: '' });
	return (add_ul_container ? `<ul class="${esc_attr(custom_class)}">` : '') + (list || '') + (add_ul_container ? '</ul>' : '');
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_grab_image_setting 4.27.6 (no BuddyPress)
const et_grab_image_setting = async (wp: WP) => apply_filters(wp, 'et_grab_image_setting', (await et_get_option(wp, 'divi_grab_image')) === 'on');

// @ports wp-content/themes/Divi/epanel/custom_functions.php get_thumbnail 4.27.6 (thumb and use_timthumb; no "grab the first image" yet)
export async function get_thumbnail(wp: WP, custom_field = ''): Promise<{ thumb: string; use_timthumb: boolean }> {
	const post = wp.globals.post!;
	const out = { thumb: '', use_timthumb: true };
	const thumbnail_id = Number(await get_post_meta(wp, post.ID, '_thumbnail_id')) || 0;
	if (thumbnail_id || post.post_type === 'attachment') {
		out.use_timthumb = false;
		const attachment = post.post_type === 'attachment' ? post : await get_post(wp, thumbnail_id);
		const full = attachment ? await wp_get_attachment_image_src(wp, attachment, 'full') : false;
		if (full) out.thumb = full[0];
	}
	if (!out.thumb) {
		const meta = async (key: string) => esc_attr(strval(await get_post_meta(wp, post.ID, key)));
		out.thumb = custom_field ? (await meta(custom_field)) || await meta('Thumbnail') : await meta('Thumbnail');
		if (out.thumb === '' && await et_grab_image_setting(wp)) throw new Error('get_thumbnail with "grab the first post image" is not ported yet.');
	}
	return out;
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_wp_trim_words 4.27.6 (counts characters, as Divi does)
export function et_wp_trim_words(text: string, num_words = 55, more: string | null = null): string {
	more ??= esc_html('&hellip;');
	text = text.replace(/<span class="et-pb-icon .*<\/span>/, '');
	text = text.replace(/<(script|style)[^>]*?>.*?<\/\1>/gis, '').replace(/<[^>]*>/g, '').trim(); // wp_strip_all_tags
	text = text.replace(/[\n\r\t ]+/g, ' ').replace(/^ +| +$/g, '');
	const chars = [...text];
	if (chars.length > num_words) return chars.slice(0, num_words).join('') + more;
	return chars.join('');
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php truncate_post 4.27.6 (the global post; the result returned, whether
// printed or not; characters, not words; no et_truncate_post_use_custom_content or et_truncate_post filters)
export async function truncate_post(wp: WP, amount: number, strip_shortcodes = false): Promise<string> {
	const post = wp.globals.post!;
	if (post_password_required(wp, post)) return get_the_password_form(wp, post); // the_password_form, Divi's own (et_password_form)
	const excerpt = post.post_excerpt; // the_excerpt filters
	if ((await et_get_option(wp, 'divi_use_excerpt')) === 'on' && !php_empty(excerpt)) return excerpt;
	let truncate = post.post_content;
	for (const tag of ['caption', 'et_pb_post_nav', 'audio', 'embed']) truncate = truncate.replace(new RegExp(`\\[${tag}[^\\]]*?\\].*?\\[\\/${tag}]`, 'gis'), '');
	truncate = truncate.replace(/<(script|style)[^>]*?>.*?<\/\1>/gis, '').replace(/<[^>]*>/g, '').trim(); // wp_strip_all_tags
	if (strip_shortcodes) {
		truncate = et_strip_shortcodes(wp, truncate);
		truncate = truncate.replace(/@ET-DC@(.*?)@/g, ''); // et_builder_strip_dynamic_content()
	} else truncate = await apply_the_content(wp, truncate);
	const ellipsis = truncate.length <= amount ? '' : '...';
	truncate = et_wp_trim_words(truncate, amount, '').replace(/[ \t\n\r\0\x0B]+$/, '');
	if (ellipsis) {
		const words = truncate.split(' ');
		if (words.length > 1) words.pop();
		truncate = words.join(' ');
		if (truncate !== '') truncate += ellipsis;
	}
	return truncate;
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php print_thumbnail 4.27.6 (the featured image, or a local image no
// larger than the box: et_resize_image's resizing is not ported yet)
export async function print_thumbnail(wp: WP, thumbnail: string, alttext: string, width: number, height: number): Promise<string> {
	const post = wp.globals.post!;
	const thumbnail_id = Number(await get_post_meta(wp, post.ID, '_thumbnail_id')) || 0;
	let thumb = '';
	if (thumbnail_id) {
		const attachment = await get_post(wp, thumbnail_id);
		const SIZES: Record<string, string> = { '400x250': 'et-pb-post-main-image', '1080x675': 'et-pb-post-main-image-fullwidth', '400x284': 'et-pb-portfolio-image', '510x382': 'et-pb-portfolio-module-image', '1080x9999': 'et-pb-portfolio-image-single', '400x516': 'et-pb-gallery-module-image-portrait', '2880x1800': 'et-pb-post-main-image-fullwidth-large' };
		const src = attachment ? await wp_get_attachment_image_src(wp, attachment, SIZES[`${width}x${height}`] ?? [width, height]) : null;
		thumb = src ? src[0] : '';
	} else if (thumbnail) thumb = thumbnail; // et_resize_image: an image no larger than the box comes back as it is
	const dims = ` width="${esc_attr(String(width))}" height="${esc_attr(String(height))}"`;
	const alt = esc_attr(alttext.replace(/<[^>]*>/g, ''));
	// A box narrower than 480px: the original image for phones (et_is_responsive_images_enabled).
	if (width < 480 && (await et_get_option(wp, 'divi_enable_responsive_images', 'on')) === 'on') {
		return `<img src="${esc_url(thumb)}" alt="${alt}" class="" srcset="${thumbnail} 479w, ${thumb} 480w " sizes="(max-width:479px) 479px, 100vw " ${dims} />`;
	}
	return `<img src="${esc_url(thumb)}" alt="${alt}" class=""${dims} />`;
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php head_addons 4.27.6 (no color scheme, child stylesheet or custom
// colors set: the generator meta)
add_action('wp_head', 'head_addons', async (wp: WP) => {
	const color_scheme = await apply_filters(wp, 'et_get_additional_color_scheme', await et_get_option(wp, 'divi_color_scheme'));
	if (!php_empty(color_scheme) && color_scheme !== 'Default') throw new Error("Divi's color schemes are not ported yet.");
	if ((await et_get_option(wp, 'divi_child_css')) === 'on' && !php_empty(await et_get_option(wp, 'divi_child_cssurl'))) throw new Error("Divi's child stylesheet option is not ported yet.");
	if ((await et_get_option(wp, 'divi_custom_colors')) === 'on') throw new Error("Divi's ePanel custom colors are not ported yet.");
	return '<meta content="Divi v.4.27.6" name="generator"/>';
}, 7, THEME);

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_custom_posts_per_page 4.27.6 (the main query of the public
// site: Divi's posts per page for categories, tags, searches and archives; its own search form's filters; no WooCommerce)
add_action('pre_get_posts', 'et_custom_posts_per_page', async (wp: WP, query: WP_Query) => {
	if (!query.main) return;
	const per_page = async (name: string) => { query.query_vars.posts_per_page = Number.parseInt(strval(await et_get_option(wp, name, '5')), 10) || 0; };
	if (query.is_category) await per_page('divi_catnum_posts');
	else if (query.is_tag) await per_page('divi_tagnum_posts');
	else if (query.is_search) {
		const get = wp.url.searchParams;
		if (get.has('et_searchform_submit')) {
			let types: string[] = [];
			if (!get.has('et-inc-posts') && !get.has('et-inc-pages')) types = ['post'];
			if (get.has('et-inc-pages')) types = ['page'];
			if (get.has('et-inc-posts')) types.push('post');
			query.query_vars.post_type = types;
			const month = get.get('et-month-choice');
			if (month !== null && month !== 'no-choice') {
				query.query_vars.year = Math.abs(Number.parseInt(month.slice(0, 4), 10) || 0);
				query.query_vars.monthnum = Math.abs(Number.parseInt(month.slice(4), 10) || 0);
			}
			const cat = get.get('et-cat');
			if (cat !== null && cat !== '0') query.query_vars.cat = Math.abs(Number.parseInt(cat, 10) || 0);
		}
		await per_page('divi_searchnum_posts');
	} else if (query.is_archive) await per_page('divi_archivenum_posts');
}, 10, THEME);
