// ← wp-content/themes/Divi/includes/builder/functions.php: the builder's front-end helpers.
import type { WP } from '../../../../../wp-settings';
import { wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_override_extra, wp_register_script, wp_register_style } from '../../../../../wp-includes/class-wp-scripts';
import { admin_url, is_admin } from '../../../../../wp-settings';
import { add_action, add_filter, apply_filters } from '../../../../../wp-includes/plugin';
import { get_post_meta } from '../../../../../wp-includes/post';
import { esc_attr, esc_html } from '../../../../../html';
import { do_shortcode, shortcode_tag_names } from '../../../../../wp-includes/shortcodes';
import type { Post } from '../../../../../wp-includes/class-wp-query';
import { get_post_author, get_the_author } from '../../../../../wp-includes/author-template';
import { comments_open, get_comments_number } from '../../../../../wp-includes/comment-template';
import { number_format_i18n } from '../../../../../wp-includes/functions';
import { get_the_time } from '../../../../../wp-includes/general-template';
import { get_the_term_list } from '../../../../../wp-includes/taxonomy';
import type { WP_Admin_Bar } from '../../../../../wp-includes/admin-bar';
import { can_post } from '../../../../../wp-includes/capabilities';
import { esc_url } from '../../../../../wp-includes/formatting';
import { get_author_posts_url, get_permalink } from '../../../../../wp-includes/link-template';
import { wp_create_nonce } from '../../../../../wp-includes/pluggable';
import { et_pb_is_pagebuilder_used } from './core';
import { convert_smart_quotes_and_amp, module_slugs } from './class-et-builder-element';
import { et_get_option, et_update_option } from '../../epanel/custom_functions';
import { get_option, set_transient, update_option } from '../../../../../wp-includes/option';
import type { PhpValue } from '../../../../../php';
import { et_pb_prep_code_module_for_wpautop } from './core';
import { ET_CORE_VERSION, et_core_use_google_fonts } from '../../core/functions';
import { THEME } from '../../theme';
import { google_fonts_feature } from './class-et-builder-google-fonts-feature';

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_preconnect_google_fonts 4.27.6
add_action('wp_enqueue_scripts', 'et_builder_preconnect_google_fonts', async (wp: WP) => {
	const output_inline = await (await google_fonts_feature(wp)).is_option_enabled('google_fonts_inline');
	return output_inline && await et_core_use_google_fonts(wp) ? '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />' : '';
}, 9, THEME);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_add_admin_bar_link 4.27.6 (a singular post, page or
// project the user can edit; the Role Editor's permissions and the Theme Builder are not ported yet: allowed, unused)
add_action('admin_bar_menu', 'et_fb_add_admin_bar_link', async (wp: WP, bar: WP_Admin_Bar) => {
	const q = wp.globals.wp_query;
	const post = wp.globals.post;
	if (!q || !q.is_singular || !post || !['post', 'page', 'project'].includes(post.post_type)) return; // et_builder_fb_enabled_for_post()
	if (!(await can_post(wp, post, 'edit'))) return;
	const page_url = get_permalink(wp, post); // et_fb_get_page_url()
	const url = await et_pb_is_pagebuilder_used(wp, post.ID)
		? `${page_url}${page_url.includes('?') ? '&' : '?'}et_fb=1&PageSpeed=off` // et_fb_get_builder_url()
		: `${page_url}${page_url.includes('?') ? '&' : '?'}et_fb_activation_nonce=${wp_create_nonce(wp, `et_fb_activation_nonce_${post.ID}`)}`;
	bar.add_menu({ id: 'et-use-visual-builder', title: esc_html('Enable Visual Builder'), href: esc_url(url) });
}, 999, THEME);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_admin_scripts_styles 4.27.6 (the Divi menu's stylesheet,
// the widgets screen's widget area maker; no backend builder: the block editor is on). Added when the builder loads
// (et_setup_builder on init), so after the theme's after_setup_theme hooks.
export function et_pb_admin_hooks() {
	// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_register_assets 4.27.6 (on init, 11; wp-admin has no
	// init action yet, so there it runs as the first admin_enqueue_scripts callback, before anything can enqueue the picker.
	// WordPress 7.2 registers iris and wp-color-picker already, so those two registrations change nothing; wp_localize_script
	// sets the handle's data, written as its `data` field so a dumped screen's own value for it replaces it)
	const et_builder_register_assets = (wp: WP) => {
		wp_register_script(wp, 'wp-color-picker-alpha', `${wp.siteurl}/wp-content/themes/Divi/includes/builder/scripts/ext/wp-color-picker-alpha.min.js`, ['jquery', 'wp-color-picker'], ET_CORE_VERSION, true); // ET_BUILDER_URI, ET_BUILDER_VERSION
		const l10n = { clear: esc_html('Clear'), defaultString: esc_html('Default'), pick: esc_html('Select Color') };
		wp_override_extra(wp, 'scripts', 'wp-color-picker', { data: `var wpColorPickerL10n = ${JSON.stringify(l10n)};` });
	};
	add_action('init', 'et_builder_register_assets', et_builder_register_assets, 11, THEME);

	// @ports wp-content/themes/Divi/includes/builder/functions.php et_font_subset_force_check 4.27.6
	add_action('after_switch_theme', 'et_font_subset_force_check', async (wp: WP) => {
		if (!(await et_get_option(wp, 'divi_skip_font_subset_force', false))) await et_update_option(wp, 'divi_skip_font_subset_force', true);
	}, 10, THEME);
	// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_theme_or_plugin_updated_cb 4.27.6 (et_fb_delete_builder_assets:
	// the Visual Builder's cached definitions and helpers are not made here yet, so there is nothing to delete)
	add_action('after_switch_theme', 'et_builder_theme_or_plugin_updated_cb', async (wp: WP) => {
		await et_update_option(wp, 'et_pb_clear_templates_cache', true);
	}, 10, THEME);
	// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_prepare_bfb 4.27.6 (et_builder_toggle_bfb: the theme's
	// et_builder_action_toggle_bfb, et_update_option into the et_bfb_settings option)
	add_action('after_switch_theme', 'et_builder_prepare_bfb', async (wp: WP) => {
		const settings = await get_option(wp, 'et_bfb_settings', false);
		const bfb: Record<string, PhpValue> = settings && typeof settings === 'object' && !Array.isArray(settings) ? { ...(settings as Record<string, PhpValue>) } : {};
		if (bfb.enable_bfb === 'on' || bfb.toggle_bfb === 'on') return;
		// Enable BFB for all users, and set the flag to not force toggle BFB more than once.
		await update_option(wp, 'et_bfb_settings', { ...bfb, enable_bfb: 'on' });
		await update_option(wp, 'et_bfb_settings', { ...bfb, enable_bfb: 'on', toggle_bfb: 'on' });
		await set_transient(wp, 'et_builder_show_bfb_welcome_modal', true, 0);
	}, 10, THEME);
	add_action('admin_enqueue_scripts', 'et_builder_register_assets', et_builder_register_assets, -1e9, THEME);
	add_action('admin_enqueue_scripts', 'et_pb_admin_scripts_styles', async (wp: WP, hook: string) => {
		wp_register_style(wp, 'library-menu-styles', `${wp.siteurl}/wp-content/themes/Divi/includes/builder/styles/library_menu.css`, [], ET_CORE_VERSION); // ET_BUILDER_VERSION
		wp_enqueue_style(wp, 'library-menu-styles');
		if (hook === 'widgets.php') {
			const uri = `${wp.siteurl}/wp-content/themes/Divi/includes/builder`; // ET_BUILDER_URI
			wp_register_script(wp, 'et_pb_widgets_js', `${uri}/scripts/ext/widgets.js`, ['jquery'], ET_CORE_VERSION, true);
			wp_enqueue_script(wp, 'et_pb_widgets_js');
			const options = {
				ajaxurl: admin_url(wp, 'admin-ajax.php'),
				et_admin_load_nonce: wp_create_nonce(wp, 'et_admin_load_nonce'),
				widget_info: `<div id="et_pb_widget_area_create"><p>${esc_html('Here you can create new widget areas for use in the Sidebar module')}.</p><p>${esc_html('Note: Naming your widget area "sidebar 1", "sidebar 2", "sidebar 3", "sidebar 4" or "sidebar 5" will cause conflicts with this theme')}.</p><p><label>${esc_html('Widget Name')} <input id="et_pb_new_widget_area_name" value="" /></label><button class="button button-primary et_pb_create_widget_area">${esc_html('Create')}</button></p><p class="et_pb_widget_area_result"></p></div>`,
				delete_string: esc_html('Delete'),
			};
			wp_localize_script(wp, 'et_pb_widgets_js', 'et_pb_options', await apply_filters(wp, 'et_pb_options_admin', options));
			wp_register_style(wp, 'et_pb_widgets_css', `${uri}/styles/widgets.css`, [], ET_CORE_VERSION);
			wp_enqueue_style(wp, 'et_pb_widgets_css');
			return;
		}
		// The block editor is on (et_core_is_gutenberg_enabled): no backend builder assets.
	}, 10, THEME);
}

// ---- Builder content in the_content ----

// PCRE's \s (no /u): JavaScript's would also match Unicode spaces.
const S = ' \\t\\n\\x0B\\f\\r';

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_fix_shortcodes 4.27.6
// The line breaks and paragraphs wpautop() put around the builder's shortcodes, taken out.
export function et_pb_fix_shortcodes(content: string, is_raw_content = false): string {
	if (content.includes('data-et-target-link=')) content = content.replaceAll(' data-et-target-link=', ' target=');
	if (is_raw_content) content = convert_smart_quotes_and_amp(et_builder_replace_code_content_entities(content));
	const shortcode = `(\\[\\/?(${module_slugs.join('|')})[^\\]]*\\])`;
	content = content.replace(new RegExp(`${shortcode}[${S}*|\\n]*(<br[${S}]*\\/?>|<\\/p>|\\n)+`, 'g'), '$1');
	return content.replace(new RegExp(`(<br[${S}]*\\/?>|<p>|\\n)+[${S}*|\\n]*${shortcode}`, 'g'), '$2');
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_the_content_prep_code_module_for_wpautop 4.27.6
add_filter('the_content', 'et_pb_the_content_prep_code_module_for_wpautop', async (wp: WP, content: string) => {
	const post = wp.globals.post;
	if (post && (await get_post_meta(wp, post.ID, '_et_pb_use_builder')) === 'on') content = et_pb_prep_code_module_for_wpautop(content);
	return content;
}, 0, THEME);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_replace_code_content_entities 4.27.6
// The do_shortcode() replaces square brackers with html entities, convert them back to make sure js code works ok.
export const et_builder_replace_code_content_entities = (content: string) => content.replaceAll('&#091;', '[').replaceAll('&#093;', ']').replaceAll('&#215;', 'x');

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_convert_line_breaks 4.27.6
// We use placeholders to preserve the line-breaks, convert them back to "\n" (the <p> tags and new lines wpautop added go).
export function et_builder_convert_line_breaks(content: string, line_breaks_format = '\n'): string {
	content = content.replace(/\n/g, '').replace(/<p>/gi, '').replace(/<\/p>/gi, '');
	for (const holder of ['<!\u2013 [et_pb_line_break_holder] \u2013>', '<!-- [et_pb_line_break_holder] -->', '||et_pb_line_break_holder||']) content = content.replaceAll(holder, line_breaks_format);
	content = content.replaceAll('<!\u2013- [et_pb_br_holder] -\u2013>', '<br />');
	// convert the <pee tags back to <p (see et_pb_prep_code_module_for_wpautop()).
	return content.replaceAll('<pee', '<p').replaceAll('</pee>', '</p> ');
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_process_header_level 4.27.6
export const et_pb_process_header_level = (new_level: string, default_level: string) => (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(new_level) ? new_level : default_level);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_get_alignment 4.27.6 (left to right)
export const et_pb_get_alignment = (key: string) => (key === 'force_left' ? 'left' : key === 'justified' ? 'justify' : key);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_accent_color 4.27.6 (no et_builder_accent_color filters)
export const et_builder_accent_color = async (wp: WP, default_color = '#7EBEC5') => String(await et_get_option(wp, 'accent_color', default_color));

// floatval() of a string, printed as PHP prints a float.
const floatval_string = (value: string) => String(Number.parseFloat(value) || 0);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_sanitize_input_unit 4.27.6 (no !important, no default unit)
export function et_sanitize_input_unit(value: string): string {
	if (value.endsWith('!important')) throw new Error(`BINA's !important values ("${value}") are not ported yet.`);
	for (const units of [['deg', 'rem'], ['em', 'px', 'cm', 'mm', 'in', 'pt', 'pc', 'ex', 'vh', 'vw', 'ms'], ['%', 'x']]) {
		const unit = value.slice(-units[0].length);
		if (units.includes(unit)) return floatval_string(value) + unit;
	}
	return `${floatval_string(value)}px`;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_get_acceptable_css_string_values 4.27.6 (no filters)
const ACCEPTABLE_CSS_STRING_VALUES: Record<string, string[]> = {
	width: ['auto', 'inherit', 'initial', 'unset', ''], 'max-width': ['none', 'inherit', 'initial', 'unset'], margin: ['auto', 'inherit', 'initial', 'unset'],
	padding: ['inherit', 'initial', 'unset'], height: ['auto', 'inherit', 'initial', 'unset', ''], 'min-height': ['auto', 'inherit', 'initial', 'unset'],
	'max-height': ['none', 'inherit', 'initial', 'unset'], 'z-index': ['auto'], 'line-height': [''],
	'font-size': ['%', 'em', 'rem', 'px', 'cm', 'mm', 'in', 'pt', 'pc', 'ex', 'vh', 'vw'], 'background-size': ['auto', ''],
};

// A PHP float as a string (strval( floatval() )): whole numbers without a decimal point.
const php_float_string = (n: number) => (Number.isFinite(n) ? String(n) : '0');

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_process_range_value 4.27.6 (no
// et_builder_processed_range_value filters)
// @ports wp-content/themes/Divi/core/components/data/Utils.php ET_Core_Data_Utils::to_css_decimal 4.27.6
export function et_builder_process_range_value(range: string, option_type = ''): string {
	range = range.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
	// floatval(): the number the value starts with (0 without one).
	const range_digit = range !== 'none' ? php_float_string(Number.parseFloat(range) || 0) : '';
	// str_replace() with an empty search changes nothing.
	let range_string = range_digit === '' ? range : range.replaceAll(range_digit, '');
	if (option_type !== '' && (ACCEPTABLE_CSS_STRING_VALUES[option_type] ?? []).includes(range)) return range;
	if (range_string === '') range_string = option_type === 'line_height' && Number(range_digit) <= 3 ? 'em' : 'px';
	return range_digit + range_string;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_get_element_style_css 4.27.6
// A margin or padding value ("top|right|bottom|left|…") as its four declarations.
export function et_builder_get_element_style_css(value: string, property = 'margin', use_important = false): string {
	const values = value.split('|').map(v => v.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, ''));
	let element_style = '';
	['top', 'right', 'bottom', 'left'].forEach((position, i) => {
		if (values[i] === undefined || values[i] === '') return;
		element_style += `${esc_attr(property)}-${esc_attr(position)}: ${esc_attr(et_builder_process_range_value(values[i], property))}${use_important ? ' !important' : ''}; `;
	});
	return element_style.replace(/[ \t\n\r\0\x0B]+$/, '');
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_extract_items 4.27.6
// A Pricing Table's lines ("+ included", "- excluded"), as its pricing items.
export async function et_pb_extract_items(wp: WP, content: string): Promise<string> {
	let output = '';
	let first_character = '';
	// array_filter(): the empty lines (and "0") go.
	const lines = content.replaceAll('<p>', '\n').replaceAll('</p>', '\n').replaceAll('<br />', '\n').split('\n').filter(line => line !== '' && line !== '0');
	for (let line of lines) {
		line = line.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
		if (line.startsWith('&#8211;')) line = `-${line.slice(7)}`;
		if (line === '') continue;
		first_character = line[0];
		if (['-', '+'].includes(first_character)) line = line.slice(1).replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
		output += `[et_pb_pricing_item available="${first_character === '-' ? 'off' : 'on'}"]${line}[/et_pb_pricing_item]`;
	}
	return do_shortcode(wp, output);
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_fix_builder_shortcodes 4.27.6 (no Theme Builder layouts)
add_filter('the_content', 'et_pb_fix_builder_shortcodes', async (wp: WP, content: string) => {
	if (is_admin(wp)) return content;
	const post = wp.globals.post;
	const is_singular = !!wp.globals.wp_query?.is_singular && !!post && (await get_post_meta(wp, post.ID, '_et_pb_use_builder')) === 'on';
	return is_singular ? et_pb_fix_shortcodes(content) : content;
}, 10, THEME);

// ---- Post-based modules' helpers (Blog, Post Title) ----

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_get_the_author_posts_link 4.27.6 (global $authordata: the
// post's author; no the_author_posts_link filters)
export async function et_pb_get_the_author_posts_link(wp: WP, post: Post): Promise<string> {
	const authordata = await get_post_author(wp, post);
	// If $authordata is empty, don't continue.
	if (!authordata) return '';
	const author = await get_the_author(wp, post);
	return `<a href="${esc_url(get_author_posts_url(wp, authordata))}" title="${esc_attr(`Posts by ${author}`)}" rel="author">${author}</a>`;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_get_comments_popup_link 4.27.6 (no comments_number filters)
export function et_pb_get_comments_popup_link(wp: WP, post: Post, zero: string | false = false, one: string | false = false, more: string | false = false): string {
	const number = get_comments_number(post);
	if (number === 0 && !comments_open(wp, post) && post.ping_status !== 'open') return ''; // pings_open()
	let output: string;
	if (number > 1) output = (more === false ? '% Comments' : more).replaceAll('%', number_format_i18n(number));
	else if (number === 0) output = zero === false ? 'No Comments' : zero;
	else output = one === false ? '1 Comment' : one;
	return `<span class="comments-number"><a href="${esc_url(`${get_permalink(wp, post)}#respond`)}">${esc_html(output)}</a></span>`;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_postinfo_meta 4.27.6 (the categories of a post: not ported yet)
export async function et_pb_postinfo_meta(wp: WP, post: Post, postinfo: string[], date_format: string, comment_zero: string, comment_one: string, comment_more: string): Promise<string> {
	const postinfo_meta: string[] = [];
	if (postinfo.includes('author')) postinfo_meta.push(` ${esc_html('by')} <span class="author vcard">${await et_pb_get_the_author_posts_link(wp, post)}</span>`);
	if (postinfo.includes('date')) postinfo_meta.push(`<span class="published">${esc_html(get_the_time(wp, date_format, post))}</span>`);
	if (postinfo.includes('categories')) throw new Error("Divi's post info categories (get_the_category_list) are not ported yet.");
	if (postinfo.includes('comments')) postinfo_meta.push(et_pb_get_comments_popup_link(wp, post, comment_zero, comment_one, comment_more));
	return postinfo_meta.filter(Boolean).join(' | ');
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_get_category_taxonomy 4.27.6 (posts and pages)
const et_builder_get_category_taxonomy = (post_type: string): string | false => {
	if (post_type === 'page') return false;
	if (post_type === 'post') return 'category';
	throw new Error(`BINA's category taxonomy of the ${post_type} post type is not ported yet.`);
};

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_get_the_term_list 4.27.6
export async function et_builder_get_the_term_list(wp: WP, post: Post, separator = ''): Promise<string> {
	const taxonomy = et_builder_get_category_taxonomy(post.post_type);
	return taxonomy ? get_the_term_list(wp, post.ID, taxonomy, '', separator) : '';
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_delete_post_first_video 4.27.6 (not a video post: the content)
export async function et_delete_post_first_video(wp: WP, content: string): Promise<string> {
	if ((await et_pb_post_format(wp)) !== 'video') return content;
	throw new Error("Divi's video post format (et_get_first_video) is not ported yet.");
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_strip_shortcodes 4.27.6
// Strip builder shortcodes only, leaving default WordPress shortcodes intact.
export function et_strip_shortcodes(wp: WP, content: string, truncate_post_based_shortcodes_only = false): string {
	content = content.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, ''); // trim()
	const strip_content_shortcodes = truncate_post_based_shortcodes_only
		? ['et_pb_post_slider', 'et_pb_fullwidth_post_slider', 'et_pb_blog', 'et_pb_comments'] // list of post-based shortcodes.
		: ['et_pb_code', 'et_pb_fullwidth_code', 'et_pb_social_media_follow_network'];
	for (const name of strip_content_shortcodes) content = content.replace(new RegExp(`(\\[${name}[^\\]]*\\][^\\[]*\\[\\/${name}\\]|\\[${name}[^\\]]*\\])`, 'g'), '');
	// do not proceed if we need to truncate post-based shortcodes only.
	if (truncate_post_based_shortcodes_only) return content;
	const et_shortcodes = shortcode_tag_names(wp).filter(tag => tag.startsWith('et_pb_')).join('|');
	content = content.replace(new RegExp(`(\\[(${et_shortcodes})[^\\]]+\\])`, 'g'), '');
	content = content.replace(new RegExp(`(\\[\\/(${et_shortcodes})\\])`, 'g'), '');
	return content;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_post_format 4.27.6 (get_post_format: the post_format term)
export async function et_pb_post_format(wp: WP): Promise<string | false> {
	const post = wp.globals.post!;
	const format = await wp.db.prepare(`SELECT t.slug FROM wp_term_relationships r JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id JOIN wp_terms t ON t.term_id = tt.term_id
		WHERE r.object_id = ? AND tt.taxonomy = 'post_format' LIMIT 1`).bind(post.ID).first<{ slug: string }>();
	return format ? format.slug.replace(/^post-format-/, '') : false;
}
