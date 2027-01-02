// ← wp-content/themes/Divi/epanel/custom_functions.php: Divi's options (all in the one `et_divi` option), its fallback
// menus, the blog excerpts and the post thumbnails of its templates.
import { esc_attr, esc_html } from '../../../../html';
import { home_url, is_admin, site_url, type WP } from '../../../../wp-settings';
import { wp_list_categories, get_categories } from '../../../../wp-includes/category-template';
import { esc_url, wp_strip_all_tags, wptexturize } from '../../../../wp-includes/formatting';
import { wp_get_attachment_image_src } from '../../../../wp-includes/media';
import { get_option, update_option } from '../../../../wp-includes/option';
import { is_numeric, maybe_serialize, type PhpValue } from '../../../../php';
import { add_action, add_filter, apply_filters } from '../../../../wp-includes/plugin';
import { THEME } from '../theme';
import { wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style } from '../../../../wp-includes/class-wp-scripts';
import { brand_theme } from '../../../../brand';
import { add_post_type_support, get_post, get_post_meta } from '../../../../wp-includes/post';
import { apply_the_content, get_the_password_form, post_password_required, wp_list_pages } from '../../../../wp-includes/post-template';
import { get_queried_object, type WP_Query } from '../../../../wp-includes/class-wp-query';
import { get_term, type Term } from '../../../../wp-includes/taxonomy';
import type { WP_User } from '../../../../wp-includes/user';
import { get_the_archive_title } from '../../../../wp-includes/general-template';
import { get_permalink } from '../../../../wp-includes/link-template';
import { is_customize_preview } from '../../../../wp-includes/customize-preview';
import { et_strip_shortcodes } from '../includes/builder/functions';
import { do_shortcode } from '../../../../wp-includes/shortcodes';
import { wp_upload_dir } from '../../../../wp-includes/functions';
import { WP_Image_Editor, wp_getimagesize } from '../../../../wp-includes/class-wp-image-editor';
import { et_core_fix_unclosed_html_tags } from '../core/components/data/init';
import { et_image_add_srcset_and_sizes, et_is_responsive_images_enabled } from '../core/functions';

// add_post_type_support( 'page', 'excerpt' ), as this file loads
add_post_type_support(THEME, 'page', 'excerpt');

// add_filter( 'the_excerpt', 'do_shortcode' ), as this file loads
add_filter('the_excerpt', 'do_shortcode', (wp: WP, excerpt: string) => do_shortcode(wp, excerpt), 10, THEME);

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

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_sync_custom_css_options 4.27.6 (on init)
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

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_first_image 4.27.6
// The first image of the post's content, once the_content has run on it (its post-based shortcodes taken out first).
async function et_first_image(wp: WP): Promise<string> {
	const post = wp.globals.post;
	let img = '';
	if (!post?.ID) return img;
	// truncate Post based shortcodes if Divi Builder enabled to avoid infinite loops
	const unprocessed_content = et_strip_shortcodes(wp, post.post_content, true);
	// Check if content should be overridden with a custom value.
	const custom = await apply_filters(wp, 'et_first_image_use_custom_content', false as string | false, unprocessed_content, post);
	// apply the_content filter to execute all shortcodes and get the correct image from the processed content
	const processed_content = custom === false ? await apply_the_content(wp, unprocessed_content) : custom;
	const matches = /<img.+src=['"]([^'"]+)['"].*>/i.exec(processed_content);
	if (matches) img = matches[1];
	return img.trim();
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php get_thumbnail 4.27.6 (thumb and use_timthumb, and the featured image's
// fullpath when there is one ($fullpath false))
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
		if (out.thumb === '' && await et_grab_image_setting(wp)) out.thumb = esc_attr(await et_first_image(wp));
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

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_create_images_temp_folder 4.27.6 (an R2 folder: wp_mkdir_p always
// succeeds)
add_action('init', 'et_create_images_temp_folder', async (wp: WP) => {
	const et_images_temp_folder = await get_option(wp, 'et_images_temp_folder');
	//clean et_temp folder once per week
	const last_time = await get_option(wp, 'et_schedule_clean_images_last_time');
	if (last_time !== false) {
		const timeout = 86400 * 7;
		if (timeout < Math.floor(Date.now() / 1000) - (Number(last_time) || 0) && !php_empty(et_images_temp_folder)) await et_clean_temp_images(wp, strval(et_images_temp_folder));
	}
	if (et_images_temp_folder !== false) return;
	const uploads_dir = wp_upload_dir(wp);
	const destination_dir = `${uploads_dir.basedir}/et_temp`; // path_join()
	await update_option(wp, 'et_images_temp_folder', destination_dir.replace(/\/\//g, '/'));
	await update_option(wp, 'et_schedule_clean_images_last_time', Math.floor(Date.now() / 1000));
}, 10, THEME);

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_clean_temp_images 4.27.6 (the folder's files in R2, its subfolders'
// too)
async function et_clean_temp_images(wp: WP, directory: string) {
	for (let cursor: string | undefined, more = true; more;) {
		const page = await wp.env.UPLOADS.list({ prefix: `${directory.replace(/\/+$/, '')}/`, cursor });
		const keys = page.objects.map(o => o.key).filter(key => !key.slice(key.lastIndexOf('/') + 1).startsWith('.'));
		if (keys.length) await wp.env.UPLOADS.delete(keys);
		more = page.truncated; cursor = page.truncated ? page.cursor : undefined;
	}
	//set last time cleaning was performed
	await update_option(wp, 'et_schedule_clean_images_last_time', Math.floor(Date.now() / 1000));
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_path_reltoabs 4.27.6
function et_path_reltoabs(wp: WP, imageurl: string): string {
	if (imageurl.toLowerCase().includes('http://') || imageurl.toLowerCase().includes('https://')) return imageurl;
	if (imageurl.toLowerCase().includes(wp.url.host)) return imageurl; // $_SERVER['HTTP_HOST']
	return esc_url(`${site_url(wp)}/${imageurl}`); // (no et_path_relative_image filters)
}

// The R2 key of a local path ('' stands for ABSPATH: the keys start at the site's root).
const r2_key = (path: string) => path.replace(/\/\/+/g, '/').replace(/^\//, '');

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_resize_image 4.27.6 (ABSPATH is the root of the uploads bucket; not
// multisite; no et_resize_image_* or et_enable_uploads_detection filters; the image editor's realpath() of the temp folder: it
// exists once et_create_images_temp_folder has run)
async function et_resize_image(wp: WP, thumb: string, new_width: number, new_height: number, crop: boolean): Promise<string | null> {
	// Fixes the issue with x symbol between width and height values in the filename.
	thumb = thumb.replaceAll('&#215;', 'x'); // str_replace( '%26%23215%3B', 'x', rawurlencode( $thumb ) ), rawurldecode()
	if (wp.url.protocol === 'https:') thumb = thumb.replace(/^http:\/\//, 'https://');
	const base = thumb.slice(thumb.lastIndexOf('/') + 1);
	let ext = base.includes('.') ? base.slice(base.lastIndexOf('.') + 1) : ''; // pathinfo()
	let name = ext !== '' && base.endsWith(`.${ext}`) && base !== `.${ext}` ? base.slice(0, -ext.length - 1) : base; // wp_basename( $thumb, ".$ext" )
	let is_jpeg = false;
	let site_uri = site_url(wp);
	let site_dir = ''; // ABSPATH
	// If we're dealing with an external image ( might be the result of Grab the first image function ), return original image url
	if (!thumb.includes(site_uri)) return thumb;
	if (ext === 'jpeg') {
		ext = 'jpg';
		name = name.replace(/.jpeg$/, '');
		is_jpeg = true;
	}
	let suffix = `${new_width}x${new_height}`;
	const et_images_temp_folder = await get_option(wp, 'et_images_temp_folder');
	const destination_dir = !php_empty(et_images_temp_folder) ? strval(et_images_temp_folder).replace(/\/\//g, '/') : null;
	//get local name for use in file_exists() and get_imagesize() functions
	const localfile = thumb.replaceAll(site_uri, site_dir);
	const local = await wp.env.UPLOADS.get(r2_key(localfile));
	const bytes = local ? new Uint8Array(await local.arrayBuffer()) : null;
	let add_to_suffix = '';
	if (bytes) add_to_suffix = `${bytes.length}_`;
	//prepend image filesize to be able to use images with the same filename
	suffix = add_to_suffix + suffix;
	let destfilename_attributes = `-${suffix}.${ext.toLowerCase()}`;
	const dirname = localfile.slice(0, localfile.lastIndexOf('/'));
	const path_join = (dir: string, file: string) => `${dir.replace(/\/+$/, '')}/${file}`;
	let checkfilename = destination_dir ? path_join(destination_dir, name) : path_join(dirname, name);
	checkfilename += destfilename_attributes;
	if (is_jpeg) checkfilename = checkfilename.replace(/.jpg$/, '.jpeg');
	const uploads_dir = wp_upload_dir(wp);
	if (destination_dir) {
		site_dir = `${uploads_dir.basedir.replace(/\/\//g, '/').replace(/\/+$/, '')}/`;
		site_uri = `${uploads_dir.baseurl.replace(/\/+$/, '')}/`;
	}
	// str_replace( $site_dir, trailingslashit( $site_uri ), … ): ABSPATH is the start of the path
	const to_uri = (path: string) => (site_dir === '' ? `${site_uri.replace(/\/+$/, '')}/${r2_key(path)}` : path.replaceAll(site_dir, `${site_uri.replace(/\/+$/, '')}/`));
	//check if we have an image with specified width and height
	if (await wp.env.UPLOADS.head(r2_key(checkfilename))) return to_uri(checkfilename);
	const size = bytes ? await wp_getimagesize(wp, bytes) : null;
	if (!size) return null; // WP_Error( 'invalid_image_path' )
	const { width: orig_width, height: orig_height } = size;
	//check if we're resizing the image to smaller dimensions
	if (orig_width > new_width || orig_height > new_height) {
		if (orig_width < new_width || orig_height < new_height) {
			//don't resize image if new dimensions > than its original ones
			if (orig_width < new_width) new_width = orig_width;
			if (orig_height < new_height) new_height = orig_height;
			//regenerate suffix and appended attributes in case we changed new width or new height dimensions
			suffix = `${add_to_suffix}${new_width}x${new_height}`;
			destfilename_attributes = `-${suffix}.${ext}`;
			checkfilename = destination_dir ? path_join(destination_dir, name) : path_join(dirname, name);
			checkfilename += destfilename_attributes;
			//check if we have an image with new calculated width and height parameters
			if (await wp.env.UPLOADS.head(r2_key(checkfilename))) return to_uri(checkfilename);
		}
		//we didn't find the image in cache, resizing is done here
		const et_image_editor = await WP_Image_Editor.load(wp, r2_key(localfile), bytes!);
		if (!et_image_editor) return null;
		et_image_editor.resize(new_width, new_height, crop);
		// generate correct file name/path: generate_filename( $suffix, $destination_dir ), the editor's file's own name and extension
		const file = et_image_editor.file, file_base = file.slice(file.lastIndexOf('/') + 1);
		const file_ext = file_base.includes('.') ? file_base.slice(file_base.lastIndexOf('.') + 1) : '';
		const file_name = file_ext ? file_base.slice(0, -file_ext.length - 1) : file_base;
		const et_new_image_name = `${(destination_dir ?? file.slice(0, file.lastIndexOf('/'))).replace(/\/+$/, '')}/${file_name}${suffix ? `-${suffix}` : ''}.${file_ext.toLowerCase()}`;
		await et_image_editor.save(r2_key(et_new_image_name));
		// assign new image path, transformed into a URI
		const result = et_new_image_name.replaceAll('\\', '/').replaceAll('//', '/');
		return to_uri(result);
	}
	//returns unmodified image, for example in case if the user is trying to resize 800x600px to 1920x1080px image
	return thumb;
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php print_thumbnail 4.27.6 (the featured image, or a local image resized
// by et_resize_image; not multisite: et_multisite_thumbnail() gives the thumbnail back; $forstyle: the image's URL alone)
export async function print_thumbnail(wp: WP, thumbnail: string, alttext: string, width: number, height: number, forstyle = false): Promise<string> {
	const post = wp.globals.post!;
	const thumbnail_id = Number(await get_post_meta(wp, post.ID, '_thumbnail_id')) || 0;
	let thumb = '';
	let raw = false;
	if (thumbnail_id) {
		const attachment = await get_post(wp, thumbnail_id);
		const SIZES: Record<string, string> = { '400x250': 'et-pb-post-main-image', '1080x675': 'et-pb-post-main-image-fullwidth', '400x284': 'et-pb-portfolio-image', '510x382': 'et-pb-portfolio-module-image', '1080x9999': 'et-pb-portfolio-image-single', '400x516': 'et-pb-gallery-module-image-portrait', '2880x1800': 'et-pb-post-main-image-fullwidth-large' };
		const src = attachment ? await wp_get_attachment_image_src(wp, attachment, SIZES[`${width}x${height}`] ?? [width, height]) : null;
		thumb = src ? src[0] : '';
	} else if (thumbnail) {
		if (thumbnail.slice(0, 10) === 'data:image') {
			thumb = thumbnail;
			raw = true;
		} else {
			const et_crop = php_empty(await get_post_meta(wp, post.ID, 'et_nocrop'));
			thumb = (await et_resize_image(wp, et_path_reltoabs(wp, thumbnail), width, height, et_crop)) ?? ''; // (a WP_Error: '')
		}
	}
	// ($forstyle: the URL; not $resize, which no caller sets)
	if (forstyle) return thumb;
	const dims = ` width="${esc_attr(String(width))}" height="${esc_attr(String(height))}"`;
	const alt = esc_attr(alttext.replace(/<[^>]*>/g, ''));
	// A box narrower than 480px: the original image for phones (et_is_responsive_images_enabled).
	if (width < 480 && (await et_is_responsive_images_enabled(wp)) && !raw) {
		return `<img src="${esc_url(thumb)}" alt="${alt}" class="" srcset="${thumbnail} 479w, ${thumb} 480w " sizes="(max-width:479px) 479px, 100vw " ${dims} />`;
	}
	const output = `<img src="${raw ? thumb : esc_url(thumb)}" alt="${alt}" class=""${dims} />`;
	return raw ? output : et_image_add_srcset_and_sizes(wp, output);
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php head_addons 4.27.6
// (et_epanel_custom_colors_css, called when divi_custom_colors is on, is defined nowhere in Divi: PHP stops there with a
// fatal error, so that throws here)
add_action('wp_head', 'head_addons', async (wp: WP) => {
	let out = '';
	const color_scheme = await apply_filters(wp, 'et_get_additional_color_scheme', await et_get_option(wp, 'divi_color_scheme'));
	if (!php_empty(color_scheme) && color_scheme !== default_colorscheme) {
		out += `\t\t<link rel="stylesheet" href="${esc_url(`${wp.siteurl}/wp-content/themes/Divi/style-${strval(await et_get_option(wp, 'divi_color_scheme'))}.css`)}" type="text/css" media="screen" />\n\t`;
	}
	const child_cssurl = await et_get_option(wp, 'divi_child_cssurl');
	if ((await et_get_option(wp, 'divi_child_css')) === 'on' && !php_empty(child_cssurl)) { // Enable child stylesheet
		out += `\t\t<link rel="stylesheet" href="${esc_url(strval(child_cssurl))}" type="text/css" media="screen" />\n\t`;
	}
	// prints the theme name, version in meta tag
	out += brand_theme(wp, '<meta content="Divi v.4.27.6" name="generator"/>');
	if ((await et_get_option(wp, 'divi_custom_colors')) === 'on') throw new Error('Call to undefined function et_epanel_custom_colors_css() (Divi\'s ePanel custom colors: a fatal error on the reference too).');
	return out;
}, 7, THEME);

// Divi's $default_colorscheme (functions.php et_setup_theme).
const default_colorscheme = 'Default';
// @ports wp-content/themes/Divi/functions.php et_remove_additional_stylesheet 4.27.6
// (so the ePanel's divi_color_scheme never adds a stylesheet: Divi's colour schemes are the Customizer's color_schemes, a
// body class and its CSS)
add_filter('et_get_additional_color_scheme', 'et_remove_additional_stylesheet', () => default_colorscheme, 10, THEME);

// The Integration tab's code: in the head (wp_head 12), at the end of the body (wp_footer 12), above and below a single
// post's content (et_before_post 12, et_after_post 12; single.php fires them), each with its switch, none in Safe Mode.
// (et_core_is_safe_mode_active: SupportCenter.ts, imported when called so that its hooks keep their place)
const safe_mode = async (wp: WP) => (await import('../core/components/SupportCenter')).et_core_is_safe_mode_active(wp);
const integration_code = async (wp: WP, code_option: string, enable_option: string): Promise<string> => {
	/** @see ET_Core_SupportCenter::toggle_safe_mode */
	if (await safe_mode(wp)) return '';
	const code = await et_get_option(wp, code_option);
	if (php_empty(code) || (await et_get_option(wp, enable_option)) !== 'on') return '';
	return et_core_fix_unclosed_html_tags(strval(code)); // et_core_intentionally_unescaped
};
// @ports wp-content/themes/Divi/epanel/custom_functions.php integration_head 4.27.6
add_action('wp_head', 'integration_head', (wp: WP) => integration_code(wp, 'divi_integration_head', 'divi_integrate_header_enable'), 12, THEME);
// @ports wp-content/themes/Divi/epanel/custom_functions.php integration_body 4.27.6
add_action('wp_footer', 'integration_body', (wp: WP) => integration_code(wp, 'divi_integration_body', 'divi_integrate_body_enable'), 12, THEME);
// @ports wp-content/themes/Divi/epanel/custom_functions.php integration_single_top 4.27.6
add_action('et_before_post', 'integration_single_top', (wp: WP) => integration_code(wp, 'divi_integration_single_top', 'divi_integrate_singletop_enable'), 12, THEME);
// @ports wp-content/themes/Divi/epanel/custom_functions.php integration_single_bottom 4.27.6
add_action('et_after_post', 'integration_single_bottom', (wp: WP) => integration_code(wp, 'divi_integration_single_bottom', 'divi_integrate_singlebottom_enable'), 12, THEME);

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

// ---- ePanel's SEO tab: the document title and the head's description, keywords and canonical link ----

// @ports wp-content/themes/Divi/epanel/custom_functions.php elegant_is_blog_posts_page 4.27.6
// Returns true if static page is set in WP-Admin / Settings / Reading and Posts page is displayed.
const elegant_is_blog_posts_page = (wp: WP) => !!wp.globals.wp_query?.is_home && (Number.parseInt(strval(wp.options.get('page_for_posts') ?? '0'), 10) || 0) !== 0;

// PHP's (string) of get_bloginfo( 'name' / 'description' ): the raw options.
const bloginfo = (wp: WP, show: 'name' | 'description') => wp.options.get(show === 'name' ? 'blogname' : 'blogdescription') ?? '';
// strip_tags(): single_post_title, single_cat_title and single_tag_title's default filters (after wptexturize).
const strip_tags = (s: string) => s.replace(/<[^>]*>/g, '');

// @ports wp-content/themes/Divi/epanel/custom_functions.php elegant_titles_filter 4.27.6 (no post type archives)
// @ports wp-includes/general-template.php single_post_title 7.2 (returned)
// @ports wp-includes/general-template.php single_term_title 7.2 (returned)
// This function controls the meta titles display.
add_filter('pre_get_document_title', 'elegant_titles_filter', async (wp: WP): Promise<string> => {
	const q = wp.globals.wp_query!;
	let custom_title = '';
	const sitename = bloginfo(wp, 'name');
	const site_description = bloginfo(wp, 'description');
	const opt = async (name: string) => et_get_option(wp, `divi_${name}`);
	// if the title is being displayed on the homepage
	if ((q.is_home || q.is_front_page) && !elegant_is_blog_posts_page(wp)) {
		if ((await opt('seo_home_title')) === 'on') {
			custom_title = strval(await opt('seo_home_titletext'));
		} else {
			const seo_home_type = await opt('seo_home_type');
			const seo_home_separate = strval(await opt('seo_home_separate'));
			if (seo_home_type === 'BlogName | Blog description') custom_title = sitename + esc_html(seo_home_separate) + site_description;
			if (seo_home_type === 'Blog description | BlogName') custom_title = site_description + esc_html(seo_home_separate) + sitename;
			if (seo_home_type === 'BlogName only') custom_title = sitename;
		}
	}
	// if the title is being displayed on single posts/pages
	if (((q.is_single || q.is_page) && !q.is_front_page) || elegant_is_blog_posts_page(wp)) {
		const postid = elegant_is_blog_posts_page(wp) ? Number.parseInt(strval(wp.options.get('page_for_posts')), 10) || 0 : q.posts[0]?.ID ?? 0;
		const key = await opt('seo_single_field_title');
		const exists3 = !php_empty(key) ? strval(await get_post_meta(wp, postid, strval(key))) : '';
		if ((await opt('seo_single_title')) === 'on' && exists3 !== '') {
			custom_title = exists3;
		} else {
			const seo_single_type = await opt('seo_single_type');
			const seo_single_separate = strval(await opt('seo_single_separate'));
			const queried = await get_queried_object(wp, q);
			// single_post_title( '', false ): the queried post's title, with single_post_title's default filters (null: none)
			const page_title = queried && 'post_title' in queried ? strip_tags(wptexturize(queried.post_title)) : '';
			if (seo_single_type === 'BlogName | Post title') custom_title = sitename + esc_html(seo_single_separate) + page_title;
			if (seo_single_type === 'Post title | BlogName') custom_title = page_title + esc_html(seo_single_separate) + sitename;
			if (seo_single_type === 'Post title only') custom_title = page_title;
		}
	}
	// if the title is being displayed on index pages (categories/archives/search results)
	if (q.is_category || q.is_archive || q.is_search || q.is_404) {
		let page_title = '';
		const seo_index_type = await opt('seo_index_type');
		const seo_index_separate = strval(await opt('seo_index_separate'));
		if (q.is_category || q.is_tag || q.is_tax) {
			// single_term_title( '', false ): single_cat_title's and single_tag_title's default filters; a custom taxonomy's has none
			const term = (await get_queried_object(wp, q)) as Term | null;
			page_title = term ? (q.is_tax ? term.name : strip_tags(wptexturize(term.name))) : '';
		} else if (q.is_post_type_archive) {
			throw new Error("Divi's SEO title of a post type archive (post_type_archive_title) is not ported yet.");
		} else if (q.is_author) {
			const author = (await get_queried_object(wp, q)) as WP_User | null; // get_the_author_meta( 'display_name', get_query_var( 'author' ) )
			page_title = author?.display_name ?? '';
		} else if (q.is_date) {
			page_title = esc_html('Archives');
		} else if (q.is_search) {
			page_title = esc_html('Search results for "%s"').replace('%s', esc_attr(esc_attr(String(q.query_vars.s ?? '')))); // esc_attr( get_search_query() )
		} else if (q.is_404) {
			page_title = esc_html('404 Not Found');
		}
		if (seo_index_type === 'BlogName | Category name') custom_title = sitename + esc_html(seo_index_separate) + page_title;
		if (seo_index_type === 'Category name | BlogName') custom_title = page_title + esc_html(seo_index_separate) + sitename;
		if (seo_index_type === 'Category name only') custom_title = page_title;
	}
	custom_title = wp_strip_all_tags(custom_title);
	return custom_title;
}, 10, THEME);

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_is_seo_plugin_active 4.27.6 (no SEO plugins here)
const et_is_seo_plugin_active = () => false;

// The main query's post id the description, keywords and canonical link read ($postid: the posts page's, or $wp_query->post's).
const seo_post_id = (wp: WP) => (elegant_is_blog_posts_page(wp) ? Number.parseInt(strval(wp.options.get('page_for_posts')), 10) || 0 : wp.globals.wp_query?.posts[0]?.ID ?? 0);

// @ports wp-content/themes/Divi/epanel/custom_functions.php elegant_description 4.27.6
// This function controls the meta description display.
export async function elegant_description(wp: WP): Promise<string> {
	// Don't use ePanel SEO if a SEO plugin is active.
	if (et_is_seo_plugin_active()) return '';
	const q = wp.globals.wp_query!;
	let out = '';
	// homepage descriptions
	if ((await et_get_option(wp, 'divi_seo_home_description')) === 'on' && ((q.is_home || q.is_front_page) && !elegant_is_blog_posts_page(wp))) {
		out += `<meta name="description" content="${esc_attr(strval(await et_get_option(wp, 'divi_seo_home_descriptiontext')))}" />`;
	}
	// single page descriptions
	if ((await et_get_option(wp, 'divi_seo_single_description')) === 'on' && (q.is_single || q.is_page || elegant_is_blog_posts_page(wp))) {
		const postid = seo_post_id(wp);
		const key2 = await et_get_option(wp, 'divi_seo_single_field_description');
		const exists = postid && !php_empty(key2) ? strval(await get_post_meta(wp, postid, strval(key2))) : '';
		if (exists !== '') out += `<meta name="description" content="${esc_attr(exists)}" />`;
	}
	// index descriptions
	if ((await et_get_option(wp, 'divi_seo_index_description')) === 'on') {
		let description_added = false;
		if (q.is_category) {
			// remove_filter( 'term_description', 'wpautop' ); category_description( get_query_var( 'cat' ) )
			const queried = (await get_queried_object(wp, q)) as Term | null;
			const description = queried ? strval((await get_term(wp, queried.term_id))?.description) : '';
			const exists2 = description ? wptexturize(description) : ''; // (term_description's wptexturize, convert_chars)
			if (exists2 !== '') {
				if (/[&<>]/.test(description)) throw new Error("Divi's SEO description of a category description with markup (term_description's convert_chars) is not ported yet.");
				out += `<meta name="description" content="${esc_attr(exists2)}" />`;
				description_added = true;
			}
		}
		if (q.is_archive && !description_added) {
			out += `<meta name="description" content="${esc_attr(await get_the_archive_title(wp, q))}" />`;
			description_added = true;
		}
		if (q.is_search && !description_added) {
			out += `<meta name="description" content="${esc_attr(esc_html('Search Results for: %s').replace('%s', esc_attr(String(q.query_vars.s ?? ''))))}" />`;
			description_added = true;
		}
	}
	return out;
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php elegant_keywords 4.27.6
// This function controls the meta keywords display.
export async function elegant_keywords(wp: WP): Promise<string> {
	if (et_is_seo_plugin_active()) return '';
	const q = wp.globals.wp_query!;
	let out = '';
	// homepage keywords
	if ((await et_get_option(wp, 'divi_seo_home_keywords')) === 'on' && ((q.is_home || q.is_front_page) && !elegant_is_blog_posts_page(wp))) {
		out += `<meta name="keywords" content="${esc_attr(strval(await et_get_option(wp, 'divi_seo_home_keywordstext')))}" />`;
	}
	// single page keywords
	if ((await et_get_option(wp, 'divi_seo_single_keywords')) === 'on') {
		const postid = seo_post_id(wp);
		const key3 = await et_get_option(wp, 'divi_seo_single_field_keywords');
		const exists4 = postid && !php_empty(key3) ? strval(await get_post_meta(wp, postid, strval(key3))) : '';
		if (exists4 !== '' && (q.is_single || q.is_page || elegant_is_blog_posts_page(wp))) out += `<meta name="keywords" content="${esc_attr(exists4)}" />`;
	}
	return out;
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php elegant_canonical 4.27.6
// This function controls canonical urls.
export async function elegant_canonical(wp: WP): Promise<string> {
	const q = wp.globals.wp_query!;
	// Don't use ePanel SEO if 'rel_canonical' is registered for `wp_head` (default-filters.php adds it to embed_head).
	if (q.is_singular) return '';
	if (et_is_seo_plugin_active()) return '';
	let out = '';
	// homepage urls
	if ((await et_get_option(wp, 'divi_seo_home_canonical')) === 'on' && q.is_home && !elegant_is_blog_posts_page(wp)) {
		out += `<link rel="canonical" href="${esc_url(home_url(wp).replace(/\/$/, ''))}" />`;
	}
	// single page urls
	if ((await et_get_option(wp, 'divi_seo_single_canonical')) === 'on') {
		if ((q.is_single || q.is_page || elegant_is_blog_posts_page(wp)) && !q.is_front_page) {
			const post = await get_post(wp, seo_post_id(wp));
			out += `<link rel="canonical" href="${esc_url(post ? get_permalink(wp, post) : '')}" />`;
		}
	}
	// index page urls
	if ((await et_get_option(wp, 'divi_seo_index_canonical')) === 'on') {
		const current_page_url = `${wp.url.protocol === 'https:' ? 'https://' : 'http://'}${wp.req.headers.get('host') ?? wp.url.host}${wp.url.pathname}${wp.url.search}`;
		if (q.is_archive || q.is_category || q.is_search) out += `<link rel="canonical" href="${esc_url(current_page_url)}" />`;
	}
	return out;
}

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
