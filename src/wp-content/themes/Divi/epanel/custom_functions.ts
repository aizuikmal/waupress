// ← wp-content/themes/Divi/epanel/custom_functions.php: Divi's options (all in the one `et_divi` option), its fallback
// menus, the blog excerpts and the post thumbnails of its templates.
import { esc_attr, esc_html } from '../../../../html';
import { home_url, is_admin, type WP } from '../../../../wp-settings';
import { wp_list_categories, get_categories } from '../../../../wp-includes/category-template';
import { esc_url } from '../../../../wp-includes/formatting';
import { wp_get_attachment_image_src } from '../../../../wp-includes/media';
import { get_option, update_option } from '../../../../wp-includes/option';
import { is_numeric, maybe_serialize, type PhpValue } from '../../../../php';
import { add_action, add_filter, apply_filters } from '../../../../wp-includes/plugin';
import { THEME } from '../theme';
import { wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style } from '../../../../wp-includes/class-wp-scripts';
import { brand_theme } from '../../../../brand';
import { add_post_type_support, get_post, get_post_meta } from '../../../../wp-includes/post';
import { apply_the_content, get_the_password_form, post_password_required, wp_list_pages } from '../../../../wp-includes/post-template';
import type { WP_Query } from '../../../../wp-includes/class-wp-query';
import { is_customize_preview } from '../../../../wp-includes/customize-preview';
import { et_strip_shortcodes } from '../includes/builder/functions';
import { et_image_add_srcset_and_sizes, et_is_responsive_images_enabled } from '../core/functions';

// add_post_type_support( 'page', 'excerpt' ), as this file loads
add_post_type_support(THEME, 'page', 'excerpt');

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_show_hidden_metaboxes 4.27.6 (custom fields and excerpts shown
// by default on the editing screens)
add_filter('default_hidden_meta_boxes', 'et_show_hidden_metaboxes', (_wp: WP, hidden: string[], screen: { base: string }) =>
	(screen.base === 'post' || screen.base === 'page' ? ['slugdiv', 'trackbacksdiv', 'commentstatusdiv', 'commentsdiv', 'authordiv', 'revisionsdiv'] : hidden), 10, THEME);

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_comment_count 4.27.6
// modify the comment counts to only reflect the number of comments minus pings
add_filter('get_comments_number', 'et_comment_count', async (wp: WP, count: number, post_id: number) => {
	const is_doing_ajax = wp.url.pathname === '/wp-admin/admin-ajax.php';
	if (!is_admin(wp) || is_doing_ajax) {
		// (loaded here: this file loads early)
		const { get_comments } = await import('../../../../wp-includes/comment');
		const { separate_comments } = await import('../../../../wp-includes/class-walker-comment');
		const get_comments_list = (await get_comments(wp, { post_id, status: 'approve' })).comments;
		return separate_comments(get_comments_list).comment.length;
	}
	return count;
}, 0, THEME);

// PHP's empty() and (string) of an option value.
export const php_empty = (v: unknown) => v === undefined || v === null || v === false || v === '' || v === '0' || v === 0
	|| (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).length === 0);
export const strval = (v: unknown) => (v === null || v === undefined || v === false ? '' : v === true ? '1' : String(v));

// global $et_theme_options: the et_divi option, read once per request (every time in the Customizer's preview).
const theme_options = new WeakMap<WP, Record<string, PhpValue> | false>();
// is_customize_preview() as PHP answers it, for the reloads below: true wherever the Customizer's manager is made
// (_wp_customize_include: customize.php, a request with wp_customize=on or a changeset uuid, such as the pane's ajax save), not
// only in the preview frame. In customize.php it matters once the pane's settings preview et_divi (WP.previewed_options); in the
// ajax save, a write after the publish (customize_save_after) must read the published option, not what was cached before.
const customize_requests = new WeakMap<WP, boolean>();
const customize_previewing = (wp: WP) => is_customize_preview(wp) || !!wp.previewed_options?.has('et_divi') || customize_requests.get(wp) === true;
// Worked out first thing (Divi's earliest callback), while admin-ajax.php's posted form can still be read from a copy.
add_action('after_setup_theme', 'et_customize_request', async (wp: WP) => {
	const q = wp.url.searchParams;
	let on = wp.url.pathname === '/wp-admin/customize.php' || q.get('wp_customize') === 'on' || !!q.get('customize_changeset_uuid');
	if (!on && wp.req.method === 'POST' && wp.url.pathname === '/wp-admin/admin-ajax.php') {
		const form = await wp.req.clone().formData().catch(() => null);
		on = form?.get('wp_customize') === 'on' || !!form?.get('customize_changeset_uuid');
	}
	customize_requests.set(wp, on);
}, -2e9, THEME);

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_get_option 4.27.6 (options in one row, as Divi keeps them;
// no WPML ids)
export async function et_get_option(wp: WP, name: string, default_value: PhpValue = '', force_default = false): Promise<PhpValue> {
	if (!theme_options.has(wp) || customize_previewing(wp)) {
		const v = await get_option(wp, 'et_divi', false);
		theme_options.set(wp, v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, PhpValue> : false);
	}
	const options = theme_options.get(wp)!;
	const isset = !!options && options[name] !== undefined && options[name] !== null;
	let value: PhpValue = isset ? (options as Record<string, PhpValue>)[name] : false;
	if (!isset && (!php_empty(default_value) || force_default)) value = default_value;
	return apply_filters(wp, `et_get_option_et_divi_${name}`, value, `et_divi_${name}`);
}

// update_option(), as WordPress answers it: nothing is written when the value is the same (false), an option that is not
// there yet is added ('added': add_option's hooks, not update_option_<name>'s; autoload 'auto'), else 'updated'. `autoload`:
// 'off' as update_option( …, false ) sets it.
// (wp-includes/option.php update_option's unchanged check; the update_option_<name> callbacks Divi has are run by the caller.)
export async function update_option_if_changed(wp: WP, name: string, value: PhpValue, autoload?: 'off'): Promise<'added' | 'updated' | false> {
	const raw = wp.options.has(name) ? wp.options.get(name)! : (await wp.db.prepare('SELECT option_value FROM wp_options WHERE option_name = ?').bind(name).first<{ option_value: string }>())?.option_value ?? null;
	// The old value is get_option()'s: a Customizer preview's, where one filters the option (WP.previewed_options).
	const previewed = wp.previewed_options?.get(name);
	if (previewed !== undefined && previewed === maybe_serialize(value)) return false;
	if (previewed === undefined && raw !== null && raw === maybe_serialize(value)) return false;
	if (raw === null && value === false) return false; // get_option() is false already
	// (update_option: an option added gets 'auto', or the autoload value given)
	await update_option(wp, name, value, autoload ?? null);
	return raw === null ? 'added' : 'updated';
}

// A PHP array as an object (a list's keys are its indexes).
export const php_array = (v: PhpValue[] | Record<string, PhpValue>): Record<string, PhpValue> => (Array.isArray(v) ? Object.fromEntries(v.map((x, i) => [String(i), x])) : v);

// global $et_theme_options, as et_update_option() and et_delete_option() read it: the et_divi array, loaded once (for
// et_update_option, again in the Customizer's preview). A PHP array keeps its keys' order; a JavaScript object puts
// integer-like keys first, so an et_divi with one cannot be written back in PHP's order.
async function theme_options_for_write(wp: WP, shortname: string, reload_in_preview: boolean): Promise<Record<string, PhpValue> | false> {
	if (!theme_options.has(wp) || (reload_in_preview && customize_previewing(wp))) {
		const v = await get_option(wp, `et_${shortname}`, false);
		theme_options.set(wp, v && typeof v === 'object' ? php_array(v) : false);
	}
	const options = theme_options.get(wp)!;
	if (options && Object.keys(options).some(k => /^(0|-?[1-9]\d*)$/.test(k))) throw new Error(`et_${shortname} has integer keys, whose order in PHP's array is not kept here.`);
	return options;
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_update_option 4.27.6 (options in one row, or a global setting
// as a key of its own option; no product settings. `shortname`: global $shortname, which ePanel's temporary save changes,
// so the row it writes is another while $et_theme_options stays the one loaded. What update_option answered.)
export async function et_update_option(wp: WP, name: string, value: PhpValue, is_new_global_setting = false, global_setting_main_name = '', global_setting_sub_name = '', shortname = 'divi'): Promise<'added' | 'updated' | false> {
	if (is_new_global_setting && global_setting_main_name !== '' && global_setting_sub_name !== '') {
		const setting = await get_option(wp, global_setting_main_name, []);
		// $global_setting has to be array otherwise setting can't be saved so it needs to be treated as empty array
		const global_setting = setting && typeof setting === 'object' ? { ...php_array(setting) } : {};
		global_setting[global_setting_sub_name] = value;
		return update_option_if_changed(wp, global_setting_main_name, global_setting);
	}
	const options = { ...((await theme_options_for_write(wp, shortname, true)) || {}), [name]: value }; // false becomes an array, as PHP makes it
	theme_options.set(wp, options);
	return update_option_if_changed(wp, `et_${shortname}`, options);
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_delete_option 4.27.6 (options in one row; `shortname` as for
// et_update_option)
export async function et_delete_option(wp: WP, name: string, shortname = 'divi'): Promise<void> {
	const current = await theme_options_for_write(wp, shortname, false);
	if (!current) return; // unset() on false changes nothing, and update_option( …, false ) has nothing to write
	const options = { ...current };
	delete options[name];
	theme_options.set(wp, options);
	await update_option_if_changed(wp, `et_${shortname}`, options);
}

// et_get_option( $name, $default, '', $force_default, false, '', '', true ) and et_update_option( $name, $value, false, '', '',
// true ): a "product setting", kept in a row of its own (et_divi_<name>, not autoloaded) and read without a filter.
// @ports wp-content/themes/Divi/epanel/custom_functions.php et_get_option 4.27.6 ($is_product_setting)
export const et_get_product_setting = (wp: WP, name: string, default_value: PhpValue = '', force_default = false, shortname = 'divi') =>
	(force_default ? get_option(wp, `et_${shortname}_${name}`, default_value) : get_option(wp, `et_${shortname}_${name}`));
// @ports wp-content/themes/Divi/epanel/custom_functions.php et_update_option 4.27.6 ($is_product_setting: update_option( …, false ))
export const et_update_product_setting = (wp: WP, name: string, value: PhpValue, shortname = 'divi') =>
	update_option_if_changed(wp, `et_${shortname}_${name}`, value, 'off');

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_sync_custom_css_options 4.27.6 (on init: here the public
// site's, the only requests that fire init yet)
// @ports wp-content/themes/Divi/epanel/custom_functions.php et_back_sync_custom_css_options 4.27.6 (WordPress's custom CSS copied
// into ePanel's divi_custom_css whenever it is saved)
add_filter('update_custom_css_data', 'et_back_sync_custom_css_options', async (wp: WP, data: { css?: string }) => {
	if (data && data.css !== undefined) await et_update_option(wp, 'divi_custom_css', data.css);
	return data;
}, 10, THEME);

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_update_custom_css_data_cb 4.27.6 (ET_Core_PageResource::remove_static_resources(
// 'all', 'all' ): et-cache emptied whenever the custom CSS is saved, by a user who can edit posts)
add_filter('update_custom_css_data', 'et_update_custom_css_data_cb', async (wp: WP, data: unknown) => {
	// (imported here: the page resources' module adds hooks when it loads, a static import would change the order they are added in)
	const { remove_static_resources } = await import('../core/components/PageResource');
	await remove_static_resources(wp);
	return data;
}, 10, THEME);

add_action('init', 'et_sync_custom_css_options', async (wp: WP) => {
	// (imported here: a static import would load the Customizer's module earlier and change the order Divi's hooks are added in)
	const { get_theme_mod, set_theme_mod, wp_get_custom_css, wp_update_custom_css_post } = await import('../../../../wp-includes/class-wp-customize-manager');
	const legacy = await et_get_option(wp, 'divi_custom_css');
	const legacy_custom_css = typeof legacy === 'string' ? legacy.replace(/\\(.?)/gs, (_m, c: string) => (c === '0' ? '\0' : c)) : legacy; // wp_unslash
	// set_theme_mod(): update_option writes nothing when the value is the same
	const synced = async () => { if ((await get_theme_mod(wp, 'et_pb_css_synced', false)) !== 'yes') await set_theme_mod(wp, 'et_pb_css_synced', 'yes'); };
	// nothing to sync if no custom css saved in ePanel
	if (php_empty(legacy_custom_css)) return synced();
	const css = strval(legacy_custom_css);
	const css_synced = await get_theme_mod(wp, 'et_pb_css_synced', 'no');
	const wp_custom_css = await wp_get_custom_css(wp);
	// force sync if the current custom CSS is empty
	if (css_synced === 'yes' && wp_custom_css !== '') return;
	// ePanel is completely synced with Customizer
	if (wp_custom_css === css || wp_custom_css.includes(css)) return synced();
	// merge custom css from WP customizer with ePanel custom css
	await wp_update_custom_css_post(wp, `${css} ${wp_custom_css}`);
	await synced();
}, 10, THEME);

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

// @ports wp-content/themes/Divi/epanel/custom_functions.php get_thumbnail 4.27.6 (thumb and use_timthumb, and the featured image's
// fullpath when there is one ($fullpath false); no "grab the first image" yet)
export async function get_thumbnail(wp: WP, custom_field = ''): Promise<{ thumb: string; use_timthumb: boolean; fullpath?: string }> {
	const post = wp.globals.post!;
	const out: { thumb: string; use_timthumb: boolean; fullpath?: string } = { thumb: '', use_timthumb: true };
	const thumbnail_id = Number(await get_post_meta(wp, post.ID, '_thumbnail_id')) || 0;
	if (thumbnail_id || post.post_type === 'attachment') {
		out.use_timthumb = false;
		const attachment = post.post_type === 'attachment' ? post : await get_post(wp, thumbnail_id);
		const full = attachment ? await wp_get_attachment_image_src(wp, attachment, 'full') : false;
		if (full) { out.fullpath = full[0]; out.thumb = out.fullpath; }
	}
	if (!out.thumb) {
		const meta = async (key: string) => esc_attr(strval(await get_post_meta(wp, post.ID, key)));
		out.thumb = custom_field ? (await meta(custom_field)) || await meta('Thumbnail') : await meta('Thumbnail');
		if (out.thumb === '' && await et_grab_image_setting(wp)) throw new Error('get_thumbnail with "grab the first post image" is not ported yet.');
	}
	return out;
}

// A count setting passed on as it is (a Blog module's excerpt length), as PHP 8 compares an int with it: a number, or a numeric
// string, as numbers; any other string with the int as a string (strcmp).
type Amount = number | string;
const amount_cmp = (n: number, v: Amount): number => {
	if (typeof v === 'number' || is_numeric(v)) return Math.sign(n - Number(v));
	return String(n) < v ? -1 : String(n) > v ? 1 : 0;
};
// $amount + 1: a string's leading number (PHP warns, out of sight on these sites); a string without one stops with a TypeError.
function amount_plus_one(v: Amount): number {
	if (typeof v === 'number') return v + 1;
	const m = /^[ \t\n\r\v\f]*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(v);
	if (!m) throw new Error(`Divi's truncate_post() of an amount "${v}" (PHP stops: Unsupported operand types) is not ported yet.`);
	return Number(m[0].trim()) + 1;
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_wp_trim_words 4.27.6 (counts characters, as Divi does)
export function et_wp_trim_words(text: string, num_words: Amount = 55, more: string | null = null): string {
	more ??= esc_html('&hellip;');
	text = text.replace(/<span class="et-pb-icon .*<\/span>/, '');
	text = text.replace(/<(script|style)[^>]*?>.*?<\/\1>/gis, '').replace(/<[^>]*>/g, '').trim(); // wp_strip_all_tags
	text = text.replace(/[\n\r\t ]+/g, ' ').replace(/^ +| +$/g, '');
	// preg_match_all( '/./u' ), array_slice( …, 0, $num_words + 1 ): a fraction's integer part, a negative length from the end
	const words_array = [...text].slice(0, Math.trunc(amount_plus_one(num_words)));
	if (amount_cmp(words_array.length, num_words) > 0) {
		words_array.pop();
		return words_array.join('') + more;
	}
	return words_array.join('');
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php truncate_post 4.27.6 (the global post; the result returned, whether
// printed or not; characters, not words; no et_truncate_post_use_custom_content or et_truncate_post filters)
export async function truncate_post(wp: WP, amount: Amount, strip_shortcodes = false): Promise<string> {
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
	const ellipsis = amount_cmp(new TextEncoder().encode(truncate).length, amount) <= 0 ? '' : '...'; // strlen(): bytes
	truncate = et_wp_trim_words(truncate, amount, '').replace(/[ \t\n\r\0\x0B]+$/, '');
	if (ellipsis) {
		const words = truncate.split(' ');
		if (words.length > 1) words.pop();
		truncate = words.join(' ');
		if (truncate !== '') truncate += ellipsis;
	}
	return truncate;
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php print_thumbnail 4.27.6 (the featured image, a data: image, or a
// local image no larger than the box: et_resize_image's resizing is not ported yet; $forstyle: the image's URL alone)
export async function print_thumbnail(wp: WP, thumbnail: string, alttext: string, width: number, height: number, forstyle = false): Promise<string> {
	const post = wp.globals.post!;
	const thumbnail_id = Number(await get_post_meta(wp, post.ID, '_thumbnail_id')) || 0;
	let thumb = '', raw = false;
	if (thumbnail_id) {
		const attachment = await get_post(wp, thumbnail_id);
		const SIZES: Record<string, string> = { '400x250': 'et-pb-post-main-image', '1080x675': 'et-pb-post-main-image-fullwidth', '400x284': 'et-pb-portfolio-image', '510x382': 'et-pb-portfolio-module-image', '1080x9999': 'et-pb-portfolio-image-single', '400x516': 'et-pb-gallery-module-image-portrait', '2880x1800': 'et-pb-post-main-image-fullwidth-large' };
		const src = attachment ? await wp_get_attachment_image_src(wp, attachment, SIZES[`${width}x${height}`] ?? [width, height]) : null;
		thumb = src ? src[0] : '';
	} else if (thumbnail.startsWith('data:image')) {
		thumb = thumbnail;
		raw = true;
	} else if (thumbnail) thumb = thumbnail; // et_resize_image: an image no larger than the box comes back as it is
	if (forstyle) return thumb;
	const dims = ` width="${esc_attr(String(width))}" height="${esc_attr(String(height))}"`;
	const alt = esc_attr(alttext.replace(/<[^>]*>/g, ''));
	// A box narrower than 480px: the original image for phones (et_is_responsive_images_enabled).
	if (width < 480 && await et_is_responsive_images_enabled(wp) && !raw) {
		return `<img src="${esc_url(thumb)}" alt="${alt}" class="" srcset="${thumbnail} 479w, ${thumb} 480w " sizes="(max-width:479px) 479px, 100vw " ${dims} />`;
	}
	const output = `<img src="${raw ? thumb : esc_url(thumb)}" alt="${alt}" class=""${dims} />`;
	return raw ? output : et_image_add_srcset_and_sizes(wp, output);
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php head_addons 4.27.6 (no color scheme, child stylesheet or custom
// colors set: the generator meta)
add_action('wp_head', 'head_addons', async (wp: WP) => {
	const color_scheme = await apply_filters(wp, 'et_get_additional_color_scheme', await et_get_option(wp, 'divi_color_scheme'));
	if (!php_empty(color_scheme) && color_scheme !== 'Default') throw new Error("Divi's color schemes are not ported yet.");
	if ((await et_get_option(wp, 'divi_child_css')) === 'on' && !php_empty(await et_get_option(wp, 'divi_child_cssurl'))) throw new Error("Divi's child stylesheet option is not ported yet.");
	if ((await et_get_option(wp, 'divi_custom_colors')) === 'on') throw new Error("Divi's ePanel custom colors are not ported yet.");
	return brand_theme(wp, '<meta content="Divi v.4.27.6" name="generator"/>');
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

// ET_SHORTCODES_DIR, ET_SHORTCODES_VERSION (et_divi_activate_features defines it as the theme's version)
const et_shortcodes_dir = (wp: WP) => `${wp.siteurl}/wp-content/themes/Divi/epanel/shortcodes`;
// @ports wp-content/themes/Divi/epanel/custom_functions.php et_add_legacy_shortcode_css 4.27.6
export function et_add_legacy_shortcode_css(wp: WP) {
	wp_register_style(wp, 'et-shortcodes-css', `${et_shortcodes_dir(wp)}/css/shortcodes-legacy.css`, [], '4.27.6', 'all');
	wp_enqueue_style(wp, 'et-shortcodes-css');
	wp_register_style(wp, 'et-shortcodes-responsive-css', `${et_shortcodes_dir(wp)}/css/shortcodes_responsive.css`, [], '4.27.6', 'all');
	wp_enqueue_style(wp, 'et-shortcodes-responsive-css');
	return '';
}
// @ports wp-content/themes/Divi/epanel/custom_functions.php et_add_legacy_shortcode_js 4.27.6
export async function et_add_legacy_shortcode_js(wp: WP) {
	const shortcode_strings_handle = await apply_filters(wp, 'et_shortcodes_strings_handle', 'et-shortcodes-js');
	wp_register_script(wp, 'et-shortcodes-js', `${et_shortcodes_dir(wp)}/js/et_shortcodes_frontend.js`, ['jquery'], '4.27.6', false);
	wp_enqueue_script(wp, 'et-shortcodes-js');
	wp_localize_script(wp, String(shortcode_strings_handle), 'et_shortcodes_strings', { previous: esc_html('Previous'), next: esc_html('Next') });
	return '';
}
