// ← wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php: ET_Dynamic_Assets loads
// Divi's CSS and scripts by what the page uses (its modules, its attributes, the theme's header, sidebar, widgets…).
// Of the builder's modules, the structure elements and the batch-1 modules are ported.
//
// Divi writes the CSS it puts together to et-cache files and reuses them until something clears the cache; here they
// are kept in R2 (wp-content/et-cache/…) the same way. Divi's per-page cache of the shortcodes it detected
// (_et_dynamic_cached_shortcodes: a post's meta, or the dynamic assets feature cache for other pages) is kept as Divi keeps it:
// the content's, then with those detected late (a [gallery] of a post on the blog); the attributes' (_attributes) is not: the
// late detection reads the modules that rendered and the attribute values they logged (ET_Builder_Module_Use_Detection,
// class-et-builder-element.ts) with the site's presets' settings, as on a first view.
import type { StorageObject } from '../../../../../../../drivers/types';
import type { WP } from '../../../../../../../wp-settings';
import {
	wp_add_inline_style, wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style,
} from '../../../../../../../wp-includes/class-wp-scripts';
import { add_action, add_filter } from '../../../../../../../wp-includes/plugin';
import { delete_post_meta, get_post, get_post_meta, update_post_meta } from '../../../../../../../wp-includes/post';
import { registered_sidebars, wp_get_sidebars_widgets } from '../../../../../../../wp-includes/widgets';
import { get_option } from '../../../../../../../wp-includes/option';
import { parse_blocks } from '../../../../../../../wp-includes/class-wp-block-parser';
import { et_core_is_inline_stylesheet_enabled } from '../../../../core/functions';
import { et_divi_get_top_nav_items } from '../../../../functions';
import { et_get_option, et_get_product_setting, php_empty, strval } from '../../../../epanel/custom_functions';
import { comments_open } from '../../../../../../../wp-includes/comment-template';
import { THEME } from '../../../../theme';
import { ET_Builder_Global_Feature_Base } from '../../class-et-builder-global-feature-base';
import type { PhpValue } from '../../../../../../../php';
import { ET_CORE_VERSION } from '../../../../core/functions';
import { et_pb_is_pagebuilder_used } from '../../core';
import { et_builder_is_critical_enabled } from '../../framework';
import { extract, type FoldContent } from '../CriticalCSS';
import { et_pb_get_social_net_divi_icons, et_pb_get_social_net_fa_icons } from '../../module/SocialMediaFollowItem';
import { et_pb_get_font_icon_field_names, et_pb_get_font_icon_modules, et_pb_maybe_divi_font_icon, et_pb_maybe_fa_font_icon } from '../icon-manager/ExtendedFontIcons';
import { GLOBAL_PRESETS_OPTION, std_class } from '../global-presets/Settings';
import {
	et_disable_js_on_demand, et_get_dynamic_assets_path, et_is_media_embedded_in_content, et_should_generate_dynamic_assets, et_use_dynamic_css,
} from './dynamic-assets';

// ET_Dynamic_Assets::init_hooks(): the class is loaded by the builder's framework.php (et_setup_builder, after_setup_theme), so
// its callbacks come after those the theme's functions.php added at the same priority. Added when functions.ts calls
// et_dynamic_assets_hooks() at that point, not when this module is imported (the import order would decide otherwise).
const registrations: (() => void)[] = [];
const later_hook = <A extends unknown[]>(add: (...args: A) => void, ...args: A) => { registrations.push(() => add(...args)); };
export function et_dynamic_assets_hooks() { for (const register of registrations.splice(0)) register(); }

type State = {
	all_content: string; page_builder_used: boolean; early_shortcodes: string[]; tb_template_ids: number[];
	missed_shortcodes?: string[];  // $_missed_shortcodes: get_late_shortcodes(), at wp_footer
	processed_files: Set<string>;  // $_processed_files: the files the early generation read for its (non-critical) file on this request
	early_global_assets: string[]; // $_early_global_asset_list's keys
	presets_attributes: Record<string, PhpValue>; // $_presets_attributes: get_preset_attributes()
	default_gutters: number[];     // $_default_gutters (set by get_global_assets_list(): the page's and the Customizer's)
};
const states = new WeakMap<WP, State>();

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::initial_setup 4.27.6
// (what the scripts need: the page's content with its Theme Builder layouts', whether the builder made it, the layouts in use)
// @ports wp-content/themes/Divi/includes/builder/feature/content-retriever/retrievers/PageContentRetriever.php ET_Builder_Page_Content_Retriever::get_entire_page_content 4.27.6
// (the current post (ET_Builder_Element::get_current_post_id(): the global post), passed: the header, body, the post's content and
// footer of the layouts that are on for that post (ET_Theme_Builder_Request::from_post), which on an archive need not be the
// page's own; no current post, as on the 404: '')
// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::get_theme_builder_template_ids 4.27.6
// (the current request's layouts)
async function state(wp: WP): Promise<State> {
	if (!states.has(wp)) {
		const q = wp.globals.wp_query!;
		const post = wp.globals.post;
		const { et_theme_builder_get_template_layouts, et_theme_builder_request_from_post } = await import('../../frontend-builder/theme-builder/theme-builder');
		const enabled = (layouts: Awaited<ReturnType<typeof et_theme_builder_get_template_layouts>>, key: 'et_header_layout' | 'et_body_layout' | 'et_footer_layout') =>
			(layouts?.[key].override && layouts[key].enabled ? layouts[key].id : 0);
		const layouts = await et_theme_builder_get_template_layouts(wp);
		const tb_template_ids = (['et_header_layout', 'et_body_layout', 'et_footer_layout'] as const).map(key => enabled(layouts, key)).filter(id => id);
		let all_content = '';
		if (post) {
			const post_layouts = await et_theme_builder_get_template_layouts(wp, et_theme_builder_request_from_post(wp, post));
			for (const key of ['et_header_layout', 'et_body_layout', 'content', 'et_footer_layout'] as const) {
				if (key === 'content') { all_content += post.post_content; continue; }
				const id = enabled(post_layouts, key);
				if (id) all_content += (await get_post(wp, id))?.post_content ?? '';
			}
		}
		// If cached shortcodes exist, grab them from the post meta; if there are none, parse the content to retrieve used
		// shortcodes, and cache the found shortcodes.
		// (initial_setup() stops before this where the request is not cachable, is_cachable_request(): the Visual Builder and the
		// backend builder's frame among them; no shortcodes then, and nothing cached)
		const cachable = await et_should_generate_dynamic_assets(wp) && await et_use_dynamic_css(wp) && !!(await folder_name(wp));
		let early_shortcodes: string[] = [];
		if (cachable) {
			await clear_stale_metadata(wp);
			early_shortcodes = await metadata_get(wp, '_et_dynamic_cached_shortcodes') ?? [];
			if (!early_shortcodes.length) {
				early_shortcodes = get_early_shortcodes(all_content);
				await metadata_set(wp, '_et_dynamic_cached_shortcodes', early_shortcodes);
			}
		}
		states.set(wp, {
			all_content,
			page_builder_used: q.is_singular && !!post && await et_pb_is_pagebuilder_used(wp, post.ID),
			early_shortcodes,
			tb_template_ids, processed_files: new Set(), early_global_assets: [], presets_attributes: await get_preset_attributes(wp), default_gutters: [],
		});
	}
	return states.get(wp)!;
}

// ET_Builder_Dynamic_Assets_Feature::instance(), primed, for this request.
const features = new WeakMap<WP, Promise<ET_Builder_Global_Feature_Base>>();
const da_feature = (wp: WP) => {
	if (!features.has(wp)) features.set(wp, (async () => {
		const feature = new ET_Builder_Global_Feature_Base(wp, '_et_builder_da_feature_cache');
		await feature.cache_prime();
		return feature;
	})());
	return features.get(wp)!;
};
// The post a singular page's metadata goes with ($this->_post_id).
const metadata_post_id = (wp: WP) => wp.globals.post?.ID ?? -1;

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::metadata_exists 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::metadata_get 4.27.6
// A detection cache (a list of shortcodes): the post's meta on a singular page, else the feature cache's, by the page's folder;
// null when there is none.
async function metadata_get(wp: WP, key: string): Promise<string[] | null> {
	let value: PhpValue | null;
	if (wp.globals.wp_query!.is_singular) {
		const exists = await wp.db.prepare('SELECT 1 FROM wp_postmeta WHERE post_id = ? AND meta_key = ? LIMIT 1').bind(metadata_post_id(wp), key).first();
		value = exists ? await get_post_meta(wp, metadata_post_id(wp), key) : null;
	} else {
		value = (await da_feature(wp)).cache_get(key, (await folder_name(wp)) ?? '');
	}
	if (value === null || value === '' || typeof value !== 'object') return null;
	return Object.values(value as Record<string, PhpValue>).map(strval);
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::metadata_set 4.27.6
async function metadata_set(wp: WP, key: string, value: string[]) {
	if (wp.globals.wp_query!.is_singular) await update_post_meta(wp, metadata_post_id(wp), key, value);
	else await (await da_feature(wp)).cache_set(key, value, (await folder_name(wp)) ?? '');
}

// A singular page's files made before the post changed (cache_stamp: Divi clears a post's files when it is saved,
// et_core_page_resource_auto_clear's save_post, and with them its post meta caches): its cached shortcodes go too, before they
// are read. (Other pages' cache is the feature cache, which a post's save leaves.)
async function clear_stale_metadata(wp: WP) {
	if (!wp.globals.wp_query!.is_singular) return;
	const folder = await folder_name(wp);
	if (!folder) return;
	const prefix = `wp-content/et-cache/${folder}/`;
	const listed = (await wp.env.UPLOADS.list({ prefix, include: ['customMetadata'] })).objects
		.filter(o => !o.key.slice(prefix.length).includes('/') && /^et.*-dynamic/.test(o.key.slice(prefix.length)));
	if (!listed.length) return;
	const stamp = await cache_stamp(wp);
	if (listed.some(o => o.customMetadata?.stamp === stamp)) return;
	await delete_post_meta(wp, metadata_post_id(wp), '_et_dynamic_cached_shortcodes');
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::get_late_shortcodes 4.27.6
// The shortcodes the early detection missed (logged as they rendered), once per request: with any, the cache lists them too.
async function get_late_shortcodes(wp: WP): Promise<string[]> {
	const s = await state(wp);
	if (!s.missed_shortcodes) {
		const { builder_state } = await import('../../class-et-builder-element'); // (loaded late: this module loads early)
		s.missed_shortcodes = [...builder_state(wp).modules_used].filter(tag => !s.early_shortcodes.includes(tag));
		if (s.missed_shortcodes.length) await metadata_set(wp, '_et_dynamic_cached_shortcodes', [...s.missed_shortcodes, ...s.early_shortcodes]);
	}
	return s.missed_shortcodes;
}

// get_shortcode_assets_list()'s modules, in its order: ET_Dynamic_Assets::get_early_shortcodes() lists the content's in this order.
const SHORTCODE_ASSETS = ('et_pb_section et_pb_row et_pb_column et_pb_row_inner et_pb_accordion et_pb_audio et_pb_counter et_pb_blog et_pb_blurb '
	+ 'et_pb_icon et_pb_button et_pb_circle_counter et_pb_code et_pb_comments et_pb_contact_form et_pb_countdown_timer et_pb_cta et_pb_divider '
	+ 'et_pb_filterable_portfolio et_pb_fullwidth_code et_pb_fullwidth_header et_pb_fullwidth_image et_pb_fullwidth_map et_pb_fullwidth_menu '
	+ 'et_pb_fullwidth_portfolio et_pb_fullwidth_post_slider et_pb_fullwidth_post_title et_pb_fullwidth_slider et_pb_gallery gallery et_pb_heading et_pb_image '
	+ 'et_pb_login et_pb_map et_pb_menu et_pb_number_counter et_pb_portfolio et_pb_post_slider et_pb_post_nav et_pb_post_title et_pb_pricing_tables '
	+ 'et_pb_search et_pb_shop et_pb_sidebar et_pb_signup et_pb_slider et_pb_social_media_follow et_pb_tabs et_pb_team_member et_pb_testimonial '
	+ 'et_pb_text et_pb_toggle et_pb_video et_pb_video_slider et_pb_wc_additional_info et_pb_wc_add_to_cart et_pb_wc_breadcrumb et_pb_wc_cart_notice '
	+ 'et_pb_wc_description et_pb_wc_gallery et_pb_wc_images et_pb_wc_meta et_pb_wc_price et_pb_wc_rating et_pb_wc_related_products et_pb_wc_upsells '
	+ 'et_pb_wc_reviews et_pb_wc_stock et_pb_wc_tabs et_pb_wc_title et_pb_wc_cart_totals et_pb_wc_cart_products et_pb_wc_cross_sells '
	+ 'et_pb_wc_checkout_billing et_pb_wc_checkout_shipping et_pb_wc_checkout_additional_info et_pb_wc_checkout_order_details '
	+ 'et_pb_wc_checkout_payment_info').split(' ');

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/dynamic-assets.php et_check_if_particular_value_is_on 4.27.6
// (of the content's specialty="…" attributes)
const et_check_if_particular_value_is_on = (content: string) => [...content.matchAll(/specialty="\w+"/g)].some(m => [...m[0].matchAll(/"([^"]+)"/g)].some(v => v[1] === 'on'));

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::get_early_shortcodes 4.27.6
// (no global modules: their attribute is not ported)
function get_early_shortcodes(content: string): string[] {
	const used = new Set([...content.matchAll(/\[([^<>&/[\]\x00-\x20=]+)/g)].map(m => m[1]));
	return SHORTCODE_ASSETS.filter(s => used.has(s));
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::get_shortcode_assets_list 4.27.6
// (the used modules' files: the structure elements and the ported modules; no et_required_module_assets filters)
function get_shortcode_assets_list(wp: WP, processed_shortcodes: string[], specialty_used = false): Assets {
	const file = (f: string) => `${et_get_dynamic_assets_path(wp)}/css/${f}.css`;
	const specialty_suffix = specialty_used ? '_specialty' : '';
	const css = (...files: string[]) => ({ css: files.map(file) });
	const assets_list: Record<string, Asset> = {
		et_pb_section: css('section', 'row'), // Some fullwidth section modules use the et_pb_row class.
		et_pb_row: css('row'),
		et_pb_column: { css: [] },
		et_pb_row_inner: css('row'),
		et_pb_accordion: css('accordion', 'toggle'),
		et_pb_audio: css('audio', 'audio_player'),
		et_pb_blog: css('blog', 'posts', 'post_formats', 'overlay', 'audio_player', 'video_player', 'slider_base', 'slider_controls', 'wp_gallery'),
		et_pb_blurb: css('blurb', 'legacy_animations'),
		et_pb_button: css('button', 'buttons'),
		et_pb_code: css('code'),
		// Divi lists buttons.css under the key 0, not 'css': read (and so not read again for this part) but not printed.
		// forms.css twice: the second is forms{specialty suffix}.css (the same file without specialty sections).
		et_pb_contact_form: css('contact_form', 'forms', `forms${specialty_suffix}`, 'fields', 'buttons'),
		et_pb_comments: css('comments', 'comments_shared', 'buttons'),
		et_pb_cta: { ...css('cta'), other: [file('buttons')] },
		et_pb_divider: css('divider'),
		et_pb_filterable_portfolio: css('filterable_portfolio', 'portfolio', 'grid_items', 'overlay'),
		et_pb_fullwidth_code: css('fullwidth_code'),
		et_pb_fullwidth_header: { ...css('fullwidth_header'), other: [file('buttons')] }, // buttons.css under the key 0, as the CTA's
		et_pb_fullwidth_image: css('fullwidth_image', 'overlay'),
		et_pb_fullwidth_map: css('map', 'fullwidth_map'),
		et_pb_fullwidth_menu: css('menus', 'fullwidth_menu', 'header_animations', 'header_shared'),
		et_pb_fullwidth_portfolio: css('fullwidth_portfolio', 'grid_items', 'overlay', 'slider_controls'),
		et_pb_fullwidth_post_slider: css('post_slider', 'fullwidth_post_slider', 'slider_modules', 'slider_base', 'slider_controls', 'posts', 'buttons'),
		et_pb_fullwidth_post_title: css('post_title', 'fullwidth_post_title', 'buttons'),
		et_pb_fullwidth_slider: css('fullwidth_slider', 'slider_modules', 'slider_base', 'slider_controls', 'buttons'),
		et_pb_gallery: css('gallery', 'overlay', 'grid_items', 'slider_base', 'slider_controls', 'magnific_popup'),
		gallery: css('wp_gallery', 'magnific_popup', 'overlay'), // WordPress's [gallery]
		et_pb_image: css('image', 'overlay'),
		// forms.css twice, as the Contact Form's.
		et_pb_login: css('login', 'forms', `forms${specialty_suffix}`, 'fields', 'buttons'),
		et_pb_map: css('map'),
		et_pb_menu: css('menus', 'menu', 'header_animations', 'header_shared'),
		et_pb_portfolio: css('portfolio', 'grid_items', 'overlay'),
		et_pb_post_slider: css('post_slider', 'posts', 'slider_modules', 'slider_base', 'slider_controls', 'buttons'),
		et_pb_post_nav: css('post_nav'),
		et_pb_post_title: css('post_title', 'buttons'),
		et_pb_slider: css('slider', 'slider_modules', 'slider_base', 'slider_controls', 'buttons'),
		et_pb_social_media_follow: css('social_media_follow'),
		et_pb_tabs: css('tabs'),
		et_pb_testimonial: css('testimonial'),
		et_pb_counter: css('counter'),
		et_pb_icon: css('icon'),
		et_pb_circle_counter: css('circle_counter'),
		et_pb_countdown_timer: css('countdown_timer'),
		et_pb_heading: css('heading'),
		et_pb_number_counter: css('number_counter'),
		et_pb_pricing_tables: css('pricing_tables', 'buttons'),
		et_pb_search: css('search'),
		et_pb_sidebar: css('sidebar', 'widgets_shared'),
		// forms.css twice, as the Contact Form's.
		et_pb_signup: css('signup', 'forms', `forms${specialty_suffix}`, 'fields', 'buttons'),
		et_pb_team_member: css('team_member', 'legacy_animations'),
		et_pb_text: css('text'),
		et_pb_toggle: css('toggle'),
		et_pb_video: css('video', 'video_player'),
		et_pb_video_slider: css('video_slider', 'video_player', 'slider_base', 'slider_controls'),
	};
	const list: Assets = new Map();
	for (const asset of SHORTCODE_ASSETS) {
		if (!processed_shortcodes.includes(asset)) continue;
		if (!assets_list[asset]) throw new Error(`BINA's [${asset}] module is not ported yet.`);
		list.set(asset, assets_list[asset]);
	}
	return list;
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::enqueue_dynamic_scripts 4.27.6
// (the early request: motion effects and sticky elements are only looked at late)
async function enqueue_dynamic_scripts(wp: WP, shortcodes: string[]) {
	const s = await state(wp);
	const q = wp.globals.wp_query!;
	const has = (needles: string[]) => needles.some(n => shortcodes.includes(n));
	const disable_js = await et_disable_js_on_demand(wp);
	const js = (file: string) => `${et_get_dynamic_assets_path(wp)}/js/${file}`;
	let fitvids = has(['et_pb_blog', 'et_pb_slider', 'et_pb_video', 'et_pb_video_slider', 'et_pb_slide_video', 'et_pb_code', 'et_pb_fullwidth_code', 'et_pb_portfolio', 'et_pb_filterable_portfolio']);
	if ((q.is_single && !s.page_builder_used) || (q.is_home && !q.is_front_page) || !q.is_singular) fitvids = true;
	if (fitvids || disable_js || et_is_media_embedded_in_content(s.all_content)) {
		wp_register_script(wp, 'fitvids', js('jquery.fitvids.js'), ['jquery'], ET_CORE_VERSION, true);
		wp_enqueue_script(wp, 'fitvids');
	}
	const comments = has(['et_pb_comments']) || !(await et_use_dynamic_css(wp));
	if ((comments && wp.globals.post && comments_open(wp, wp.globals.post)) || disable_js) wp_enqueue_script(wp, 'comment-reply');
	// (magnific popup also for a show_in_lightbox attribute in the content, whatever its value)
	const show_in_lightbox = check_if_attribute_exits('show_in_lightbox', s.all_content, s.presets_attributes);
	const scripts: [string, string[], string[]][] = [
		['jquery-mobile', ['et_pb_portfolio', 'et_pb_slider', 'et_pb_post_slider', 'et_pb_fullwidth_slider', 'et_pb_fullwidth_post_slider', 'et_pb_video_slider', 'et_slide', 'et_tabs'], ['jquery']],
		['magnific-popup', ['et_pb_gallery', 'gallery', 'et_pb_wc_gallery'], ['jquery']],
		['easypiechart', ['et_pb_blog', 'et_pb_circle_counter', 'et_pb_number_counter'], ['jquery']],
		['salvattore', ['et_pb_blog', 'et_pb_portfolio', 'et_pb_fullwidth_portfolio', 'et_pb_filterable_portfolio', 'et_pb_gallery'], []],
	];
	const files: Record<string, string> = { 'jquery-mobile': 'jquery.mobile.js', 'magnific-popup': 'magnific-popup.js', easypiechart: 'easypiechart.js', salvattore: 'salvattore.js' };
	for (const [handle, needles, deps] of scripts) {
		if (!has(needles) && !(handle === 'magnific-popup' && show_in_lightbox) && !disable_js) continue;
		wp_register_script(wp, handle, js(files[handle]), deps, ET_CORE_VERSION, true);
		wp_enqueue_script(wp, handle);
	}
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::enqueue_dynamic_scripts_early 4.27.6
later_hook(add_action, 'wp_enqueue_scripts', 'ET_Dynamic_Assets::enqueue_dynamic_scripts_early', async (wp: WP) => {
	await enqueue_dynamic_scripts(wp, (await state(wp)).early_shortcodes);
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::get_preset_attributes 4.27.6
// Every global preset's settings, merged (a later preset's value of a setting replaces an earlier one's).
async function get_preset_attributes(wp: WP): Promise<Record<string, PhpValue>> {
	const all_builder_presets = await et_get_product_setting(wp, GLOBAL_PRESETS_OPTION, std_class(), true);
	const presets_attributes: Record<string, PhpValue> = {};
	for (const module_presets of Object.values((all_builder_presets && typeof all_builder_presets === 'object' ? all_builder_presets : {}) as Record<string, PhpValue>)) {
		if (!module_presets || typeof module_presets !== 'object') continue;
		const presets = (module_presets as Record<string, PhpValue>).presets;
		for (const value of Object.values((presets && typeof presets === 'object' ? presets : {}) as Record<string, PhpValue>)) {
			const settings = value && typeof value === 'object' ? (value as Record<string, PhpValue>).settings : undefined;
			if (php_empty(settings ?? '')) continue;
			Object.assign(presets_attributes, settings as Record<string, PhpValue>);
		}
	}
	return presets_attributes;
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::check_if_attribute_exits 4.27.6
// (with presets, only an attribute that one of them sets as well)
const check_if_attribute_exits = (attribute: string, content: string, presets_attributes: Record<string, PhpValue>) =>
	new RegExp(`${attribute}=".+"`).test(content) && (!Object.keys(presets_attributes).length || Object.hasOwn(presets_attributes, attribute));

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::process_late_detection_and_output 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::get_late_shortcodes 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::maybe_inject_late_dynamic_assets 4.27.6
// The late file: the modules that rendered but were not in the page's content (a Theme Builder layout's on a page with no
// global post: the 404), their CSS less the files the early file read on this request. Written once; with CSS in it, a script
// puts it in the head on every view (late generation runs each time: the late attributes are always looked at), and it is
// linked from the next view on. Of the late attributes and the late global assets: the icons, the lightbox's magnific popup,
// animations, sticky elements and the gutters (gutters' grid items: modules that would need them throw).
later_hook(add_action, 'wp_footer', 'ET_Dynamic_Assets::process_late_detection_and_output', async (wp: WP) => {
	if (!(await et_use_dynamic_css(wp)) || !(await et_should_generate_dynamic_assets(wp))) return '';
	const missed = await get_late_shortcodes(wp);
	const folder = await folder_name(wp);
	if (!folder) return '';
	const s = await state(wp);
	const late = (await dynamic_assets_files(wp, folder)).find(f => f.key.includes('-late'));
	if (!late) return '';
	let size = late.size;
	if (late.customMetadata?.late !== '1') {
		const needs_globals = ['et_pb_filterable_portfolio', 'et_pb_fullwidth_portfolio', 'et_pb_portfolio', 'et_pb_gallery', 'et_pb_blog', 'et_pb_sidebar', 'et_pb_circle_counter', 'et_pb_social_media_follow', 'et_pb_team_member'];
		if (missed.some(tag => needs_globals.includes(tag))) throw new Error(`BINA's late detected assets of ${missed.join(', ')} (the late global assets) are not ported yet.`);
		// The late global assets the early list does not have (get_new_array_values()).
		const late_global = new Map([...(await get_late_global_assets_list(wp, await get_late_attributes(wp), missed))].filter(([key]) => !s.early_global_assets.includes(key)));
		const css = missed.length || late_global.size ? await assets_css(wp, new Map([...late_global, ...get_shortcode_assets_list(wp, missed, false)]), s.processed_files) : '';
		size = (await wp.env.UPLOADS.put(late.key, css, { httpMetadata: { contentType: 'text/css' }, customMetadata: { ...late.customMetadata, late: '1' } }))!.size;
	}
	// et_dynamic_late_assets_generated: on every view (the late attributes always ask for late generation; the file, once
	// written, is kept), the script for a late file with CSS in it.
	if (!size) return '';
	const handle = `${await style_css_handle(wp)}${await et_core_is_inline_stylesheet_enabled(wp) ? '-inline' : ''}-css`;
	const file = JSON.stringify([`${wp.siteurl}/${late.key}`]).replace(/\//g, '\\/');
	return `		<script type="application/javascript">\n\t\t\t(function() {\n\t\t\t\tvar file     = ${file};\n\t\t\t\tvar handle   = document.getElementById('${handle}');\n`
		+ "\t\t\t\tvar location = handle.parentNode;\n\n\t\t\t\tif (0===document.querySelectorAll('link[href=\"' + file + '\"]').length) {\n\t\t\t\t\tvar link  = document.createElement('link');\n"
		+ "\t\t\t\t\tlink.rel  = 'stylesheet';\n\t\t\t\t\tlink.id   = 'et-dynamic-late-css';\n\t\t\t\t\tlink.href = file;\n\n\t\t\t\t\tlocation.insertBefore(link, handle.nextSibling);\n\t\t\t\t}\n\t\t\t})();\n\t\t</script>\n\t\t";
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::get_late_attributes 4.27.6
// (no cached attributes: the modules' attribute values logged as they rendered, with the presets', looked at once in the footer;
// not written to _et_dynamic_cached_attributes)
type LateFlags = { fa_icon: boolean; custom_icon: boolean; social_icon: boolean; animation_style: boolean; use_sticky: boolean; show_in_lightbox: boolean; use_motion_effect: boolean;
	gutter_width: number[]; custom_gutters: string[]; use_specialty: boolean; is_fullwidth: boolean; show_content: boolean };
const late_flags = new WeakMap<WP, Promise<LateFlags>>();
function get_late_attributes(wp: WP): Promise<LateFlags> {
	if (!late_flags.has(wp)) late_flags.set(wp, (async () => {
		const { builder_state } = await import('../../class-et-builder-element'); // (loaded late: this module loads early)
		const s = await state(wp);
		// (a password protected post's content is not run again here, as Divi does: the early detection read that content)
		const attributes: Record<string, PhpValue> = { ...Object.fromEntries([...builder_state(wp).module_attr_values_used].map(([k, v]) => [k, [...v]])), ...s.presets_attributes };
		const late: LateFlags = { fa_icon: false, custom_icon: false, social_icon: false, animation_style: false, use_sticky: false, show_in_lightbox: false, use_motion_effect: false,
			gutter_width: [], custom_gutters: [], use_specialty: false, is_fullwidth: false, show_content: false };
		for (const [attribute, raw] of Object.entries(attributes)) {
			const value = (Array.isArray(raw) ? raw : [raw]).map(v => strval(v));
			// Determine whether we need to load the FA resources for the font icon options.
			if (et_pb_get_font_icon_field_names().includes(attribute)) {
				if (value.some(font_icon_value => et_pb_maybe_fa_font_icon(font_icon_value))) late.fa_icon = true;
				for (const font_icon_value of value) if (await et_pb_maybe_divi_font_icon(wp, font_icon_value)) { late.custom_icon = true; break; }
			}
			switch (attribute) {
				case 'gutter_width': late.gutter_width = value.map(v => Number.parseInt(v, 10) || 0); break;
				case 'specialty': late.use_specialty = value.includes('on'); break;
				case 'use_custom_gutter': late.custom_gutters = value; break;
				case 'fullwidth': late.is_fullwidth = value.includes('on'); break;
				case 'show_content': late.show_content = value.includes('on'); break;
				case 'animation_style': late.animation_style = value.length > 0; break;
				case 'sticky_position': late.use_sticky = value.length > 0; break;
				case 'show_in_lightbox': late.show_in_lightbox = value.length > 0 && value.includes('on'); break;
				case 'social_network':
					if (value.some(v => et_pb_get_social_net_fa_icons().includes(v))) late.fa_icon = true;
					if (value.some(v => et_pb_get_social_net_divi_icons().includes(v))) late.social_icon = true;
					break;
				case 'scroll_vertical_motion_enable': case 'scroll_horizontal_motion_enable': case 'scroll_fade_enable': case 'scroll_scaling_enable':
				case 'scroll_rotating_enable': case 'scroll_blur_enable':
					late.use_motion_effect = value.length > 0; break;
			}
		}
		return late;
	})());
	return late_flags.get(wp)!;
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::get_late_global_assets_list 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::get_unique_array_values 4.27.6
// (the icons, the gutters, the lightbox, animations and sticky elements; no et_late_global_assets_list filters)
async function get_late_global_assets_list(wp: WP, late: LateFlags, processed_shortcodes: string[]): Promise<Assets> {
	const s = await state(wp);
	const assets_prefix = et_get_dynamic_assets_path(wp);
	const list: Assets = new Map();
	if (late.custom_icon) list.set('et_icons_all', { css: [`${assets_prefix}/css/icons_all.css`] });
	else if (late.social_icon) list.set('et_icons_social', { css: [`${assets_prefix}/css/icons_base_social.css`] });
	if (late.fa_icon) list.set('et_icons_fa', { css: [`${assets_prefix}/css/icons_fa_all.css`] });
	const gutter_widths = [...new Set([...late.gutter_width, ...s.default_gutters])];
	const grid_items_used = ['et_pb_filterable_portfolio', 'et_pb_fullwidth_portfolio', 'et_pb_portfolio', 'et_pb_gallery', 'et_pb_wc_gallery', 'et_pb_blog', 'et_pb_sidebar', 'et_pb_shop']
		.some(d => processed_shortcodes.includes(d));
	if (gutter_widths.length) for (const [key, asset] of get_gutters_asset_list(wp, gutter_widths, late.use_specialty, grid_items_used)) list.set(key, asset);
	if (late.show_in_lightbox) list.set('et_jquery_magnific_popup', { css: [`${assets_prefix}/css/magnific_popup.css`] });
	if (late.animation_style) list.set('animations', { css: [`${assets_prefix}/css/animations.css`] });
	if (late.use_sticky) list.set('sticky', { css: [`${assets_prefix}/css/sticky_elements.css`] });
	return list;
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::enqueue_dynamic_scripts_late 4.27.6
// The late request (wp_footer): motion effects and sticky elements, with what the modules collected (ET_Builder_Element's
// $_scroll_effects_fields and $sticky_elements: none until the modules render, 10f), after the scripts of the shortcodes the
// early request missed (get_late_shortcodes: the ones logged as they rendered, a [gallery] of a post on the blog), and magnific
// popup for a lightbox (_late_show_in_lightbox).
later_hook(add_action, 'wp_footer', 'ET_Dynamic_Assets::enqueue_dynamic_scripts_late', async (wp: WP) => {
	const s = await state(wp);
	await enqueue_dynamic_scripts(wp, await get_late_shortcodes(wp));
	const disable_js = await et_disable_js_on_demand(wp);
	const js = (file: string) => `${et_get_dynamic_assets_path(wp)}/js/${file}`;
	if ((await get_late_attributes(wp)).show_in_lightbox) {
		wp_register_script(wp, 'magnific-popup', js('magnific-popup.js'), ['jquery'], ET_CORE_VERSION, true);
		wp_enqueue_script(wp, 'magnific-popup');
	}
	const motion = ['scroll_vertical_motion_enable', 'scroll_horizontal_motion_enable', 'scroll_fade_enable', 'scroll_scaling_enable', 'scroll_rotating_enable', 'scroll_blur_enable']
		.some(dep => check_if_attribute_exits(dep, s.all_content, s.presets_attributes)) || (await get_late_attributes(wp)).use_motion_effect;
	if (motion || disable_js) {
		wp_register_script(wp, 'et-builder-modules-script-motion', js('motion-effects.js'), ['jquery'], ET_CORE_VERSION, true);
		wp_enqueue_script(wp, 'et-builder-modules-script-motion');
		const { scroll_effects_fields } = await import('../../class-et-builder-element'); // (loaded late: this module loads early)
		wp_localize_script(wp, 'et-builder-modules-script-motion', 'et_pb_motion_elements', scroll_effects_fields(wp));
	}
	if (check_if_attribute_exits('sticky_position', s.all_content, s.presets_attributes) || (await get_late_attributes(wp)).use_sticky || disable_js) {
		wp_register_script(wp, 'et-builder-modules-script-sticky', js('sticky-elements.js'), ['jquery'], ET_CORE_VERSION, true);
		wp_enqueue_script(wp, 'et-builder-modules-script-sticky');
		const { sticky_elements } = await import('../../class-et-builder-element'); // (loaded late: this module loads early)
		const all = sticky_elements(wp);
		// ET_Builder_Element::$sticky_elements is a PHP array: with no sticky module it encodes as [].
		wp_localize_script(wp, 'et-builder-modules-script-sticky', 'et_pb_sticky_elements', Object.keys(all).length ? all : []);
	}
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::maybe_inject_fallback_dynamic_assets 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::is_cachable_request 4.27.6
// A Blog module showing full post contents: its ajax pagination may bring any module in, so a script adds the fallback CSS on a
// pagination click. (No late attributes: _late_show_content is the content's.)
later_hook(add_action, 'wp_footer', 'ET_Dynamic_Assets::maybe_inject_fallback_dynamic_assets', async (wp: WP) => {
	if (!(await et_should_generate_dynamic_assets(wp)) || !(await et_use_dynamic_css(wp)) || !(await folder_name(wp))) return '';
	const s = await state(wp);
	// et_check_if_particular_value_is_on( show_content="…" values )
	const show_content = [...s.all_content.matchAll(/show_content="\w+"/g)].some(m => [...m[0].matchAll(/"([^"]+)"/g)].some(v => v[1] === 'on'));
	if (!s.early_shortcodes.includes('et_pb_blog') || !show_content) return '';
	const fallback_file = JSON.stringify(`${et_get_dynamic_assets_path(wp)}/css/_fallback.css`).replace(/\//g, '\\/'); // wp_json_encode(); no CPT or RTL suffix
	return "\t\t<script type=\"application/javascript\">\n\t\t\t(function() {\n\t\t\t\tvar fallback_styles = " + fallback_file + ";\n\t\t\t\tvar pagination_link = document.querySelector('.et_pb_ajax_pagination_container .wp-pagenavi a,.et_pb_ajax_pagination_container .pagination a');\n\n\t\t\t\tif (pagination_link && fallback_styles.length) {\n\t\t\t\t\tpagination_link.addEventListener('click', function (event) {\n\t\t\t\t\t\tif (0===document.querySelectorAll('link[href=\"' + fallback_styles + '\"]').length) {\n\t\t\t\t\t\t\tvar link  = document.createElement('link');\n\t\t\t\t\t\t\tlink.rel  = \"stylesheet\";\n\t\t\t\t\t\t\tlink.id   = 'et-dynamic-fallback-css';\n\t\t\t\t\t\t\tlink.href = fallback_styles;\n\n\t\t\t\t\t\t\tdocument.getElementsByTagName('head')[0].appendChild(link);\n\t\t\t\t\t\t}\n\t\t\t\t\t});\n\t\t\t\t}\n\t\t\t})();\n\t\t</script>\n\t\t\t";
}, 10, THEME);

// ---- The CSS ----

// An asset's files, in order (a PHP array): its CSS, and other files read but not printed.
type Asset = { css: string[]; other?: string[]; maybe_defer?: boolean };
type Assets = Map<string, Asset>; // asset key -> its files

const theme_uri = (wp: WP) => `${wp.siteurl}/wp-content/themes/Divi`;

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::get_folder_name 4.27.6
async function folder_name(wp: WP): Promise<string | null> {
	const q = wp.globals.wp_query!;
	const term = q.queried_object as { term_id?: number; taxonomy?: string } | null;
	if (q.is_tax || q.is_category || q.is_tag) return `taxonomy/${term?.taxonomy ?? ''}/${term?.term_id ?? 0}`;
	if (q.is_search) return 'search';
	if (q.is_author) return `author/${q.queried_object_id}`;
	if (q.is_archive) return 'archive';
	if (q.is_home) return 'home';
	if (q.is_404) return 'notfound';
	// The object: the singular post (a page with no post is a virtual page: -1).
	if (q.is_singular) return q.is_page && !wp.globals.post ? '-1' : String(wp.globals.post?.ID ?? 0);
	return null;
}

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_check_if_post_contains_divi_font_icon 4.27.6
const FONT_ICON_FIELDS = et_pb_get_font_icon_field_names()
	.flatMap(n => [n, `${n}_tablet`, `${n}_phone`, `${n}__hover`, `${n}__sticky`]).join('|');
const contains_divi_font_icon = (content: string) => /="([^"]*)\|\|(divi)\|\|(400|900)"/mi.test(content) || /="%%([^"]*)%%"/mi.test(content)
	|| new RegExp(`(${FONT_ICON_FIELDS})="[\\s\\S]"`, 'miu').test(content);

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_check_if_post_contains_fa_font_icon 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_font_icon_names_regex 4.27.6 (any field)
const et_pb_check_if_post_contains_fa_font_icon = (content: string) => /="([^"]*)\|\|(fa)\|\|(400|900)"/mi.test(content);

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_check_if_post_contains_network_with_fa_icon 4.27.6
const et_pb_check_if_post_contains_network_with_fa_icon = (content: string) => new RegExp(`social_network="(${et_pb_get_social_net_fa_icons().join('|')})"`, 'mi').test(content);

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/dynamic-assets.php et_get_active_block_widgets 4.27.6
async function active_block_widgets(wp: WP): Promise<string[]> {
	const settings = await get_option(wp, 'widget_block', {});
	const names: string[] = [];
	for (const [n, setting] of Object.entries((settings ?? {}) as Record<string, { content?: string }>)) {
		if (n === '_multiwidget' || !setting || typeof setting !== 'object') continue;
		const name = parse_blocks(String(setting.content ?? ''))[0]?.blockName ?? null;
		if (!names.includes(name as string)) names.push(name as string);
	}
	return names;
}

// @ports wp-includes/widgets.php is_active_widget 7.2 (by id base, in the active sidebars)
async function is_active_widget(wp: WP, id_base: string): Promise<boolean> {
	const sidebars = await wp_get_sidebars_widgets(wp);
	return Object.entries(sidebars).some(([id, widgets]) => id !== 'wp_inactive_widgets' && !id.startsWith('orphaned_widgets') && Array.isArray(widgets)
		&& widgets.some(w => w.replace(/-\d+$/, '') === id_base));
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/dynamic-assets.php et_pb_are_widgets_used 4.27.6
async function et_pb_are_widgets_used(wp: WP): Promise<boolean> {
	const sidebars = await wp_get_sidebars_widgets(wp);
	return registered_sidebars(wp).some(s => (sidebars[s.id]?.length ?? 0) > 0);
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::get_global_assets_list 4.27.6
// (no WooCommerce or PageNavi: the icons, the post formats, the posts, the gutters
// (with grid items, the specialty files when a section of the page is one), the lightbox's magnific popup, the Circle Counter's animations)
async function get_global_assets_list(wp: WP, content: string): Promise<Assets> {
	const q = wp.globals.wp_query!;
	const post = wp.globals.post;
	const prefix = et_get_dynamic_assets_path(wp);
	const list: Assets = new Map();
	const css = (...files: string[]) => ({ css: files.map(f => `${prefix}/css/${f}.css`) });
	const dynamic_icons = strval(await et_get_option(wp, 'divi_dynamic_icons', 'on')); // et_use_dynamic_icons()
	const s = await state(wp);
	// Check for icons existence in presets.
	const icon_fields_in_presets = et_pb_get_font_icon_field_names().filter(name => Object.hasOwn(s.presets_attributes, name));
	let maybe_presets_contain_divi_icon = false, maybe_presets_contain_fa_icon = false;
	for (const icon_field_in_presets of icon_fields_in_presets) {
		const value = strval(s.presets_attributes[icon_field_in_presets]);
		if (await et_pb_maybe_divi_font_icon(wp, value)) {
			maybe_presets_contain_divi_icon = true;
			if (maybe_presets_contain_fa_icon) break;
			continue;
		}
		if (et_pb_maybe_fa_font_icon(value)) {
			maybe_presets_contain_fa_icon = true;
			if (maybe_presets_contain_divi_icon) break;
		}
	}
	// Load the icon font needed based on the icons being used.
	const use_divi_icons = dynamic_icons !== 'on' || maybe_presets_contain_divi_icon || contains_divi_font_icon(content) || /class=".*et-pb-icon/.test(content);
	// The social icons and Font Awesome icons: Divi keeps them once found (its first call looks at the whole page), so the
	// page's shortcodes and content decide.
	const use_social_icons = ['et_pb_social_media_follow', 'et_pb_team_member'].some(d => s.early_shortcodes.includes(d));
	// Font Awesome in a preset, or in the icon settings of a module with one (et_pb_get_font_icon_modules()), as the Divi icons:
	// by the content looked at; else a social network with a Font Awesome icon.
	let use_fa_icons = maybe_presets_contain_fa_icon || ((et_pb_get_font_icon_modules() ?? []).some(d => s.early_shortcodes.includes(d)) && et_pb_check_if_post_contains_fa_font_icon(content));
	if (use_social_icons && !use_fa_icons) use_fa_icons = et_pb_check_if_post_contains_network_with_fa_icon(s.all_content);
	if (use_divi_icons) list.set('et_icons_all', css('icons_all'));
	else if (use_social_icons) list.set('et_icons_social', css('icons_base_social'));
	else list.set('et_icons_base', css('icons_base'));
	if (use_fa_icons) list.set('et_icons_fa', css('icons_fa_all'));
	const page_builder_used = s.page_builder_used;
	if ((q.is_single && !page_builder_used) || (q.is_home && !q.is_front_page) || !q.is_singular) {
		list.set('et_post_formats', css('post_formats', 'slider_base', 'slider_controls', 'overlay', 'audio_player', 'video_player', 'wp_gallery'));
	}
	if (!q.is_page) list.set('et_posts', css('posts'));
	// The gutters: the content's, the page's own and the Customizer's (intval: an unset page gutter is 0).
	const page_gutter = q.is_singular && post ? [Number.parseInt(strval(await get_post_meta(wp, post.ID, '_et_pb_gutter_width')), 10) || 0] : [];
	// Add custom gutters in TB templates.
	for (const template_id of s.tb_template_ids) page_gutter.push(Number.parseInt(strval(await get_post_meta(wp, template_id, '_et_pb_gutter_width')), 10) || 0);
	const defaults = [...page_gutter, Number.parseInt(strval(await et_get_option(wp, 'gutter_width', '3')), 10) || 0];
	s.default_gutters = defaults;
	const content_gutters = [...content.matchAll(/gutter_width="(\w+)"/g)].map(m => Number.parseInt(m[1], 10) || 0);
	if (content.split('use_custom_gutter').length - 1 > content_gutters.length && !content_gutters.includes(3)) content_gutters.push(3);
	// (a preset's custom gutter)
	const p = s.presets_attributes;
	const preset_gutter_val = !php_empty(p.use_custom_gutter ?? '') && p.use_custom_gutter === 'on' && !php_empty(p.gutter_width ?? '') ? [strval(p.gutter_width)] : [];
	const widths = [...new Set([...content_gutters, ...defaults, ...preset_gutter_val].map(String))];
	// get_gutters_asset_list(): with grid items (a Sidebar module), each gutter's grid items file after it; specialty sections
	// anywhere on the page (et_check_if_particular_value_is_on) use the _specialty files.
	const grid_items_used = ['et_pb_filterable_portfolio', 'et_pb_fullwidth_portfolio', 'et_pb_portfolio', 'et_pb_gallery', 'et_pb_wc_gallery', 'et_pb_blog', 'et_pb_sidebar', 'et_pb_shop']
		.some(d => s.early_shortcodes.includes(d));
	for (const [key, asset] of get_gutters_asset_list(wp, widths, et_check_if_particular_value_is_on(s.all_content), grid_items_used)) list.set(key, asset);
	// (of the content asked about: get_custom_global_assets_list() gives the part above the fold as _all_content)
	if (check_if_attribute_exits('show_in_lightbox', content, s.presets_attributes)) list.set('et_jquery_magnific_popup', css('magnific_popup'));
	// Load animation assets if any module uses animations.
	if (check_if_attribute_exits('animation_style', s.all_content, s.presets_attributes) || s.early_shortcodes.includes('et_pb_circle_counter')) list.set('animations', css('animations'));
	if (check_if_attribute_exits('sticky_position', s.all_content, s.presets_attributes)) list.set('sticky', css('sticky_elements'));
	return et_divi_get_global_assets_list(wp, list);
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::get_gutters_asset_list 4.27.6
// Each gutter width's file and its _specialty one (the same key and file again without specialty sections), with grid items
// each one's grid items files; the default gutter 3 first, a width of 0 as 1 (str_replace( 0, 1, … )).
function get_gutters_asset_list(wp: WP, gutter_widths: (number | string)[], specialty: boolean, grid_items: boolean): Assets {
	const prefix = et_get_dynamic_assets_path(wp);
	const css = (file: string) => ({ css: [`${prefix}/css/${file}.css`] });
	const sp = specialty ? '_specialty' : '';
	let widths = gutter_widths.map(String);
	if (widths.includes('3')) widths = ['3', ...widths.filter(w => w !== '3')];
	const list: Assets = new Map();
	for (const w of widths.map(w => w.replaceAll('0', '1'))) {
		list.set(`et_divi_gutters${w}`, css(`gutters${w}`));
		list.set(`et_divi_gutters${w}${sp}`, css(`gutters${w}${sp}`));
		if (grid_items) {
			list.set(`et_divi_gutters${w}_grid_items`, css(`gutters${w}_grid_items`));
			list.set(`et_divi_gutters${w}${sp}_grid_items`, css(`gutters${w}${sp}_grid_items`));
		}
	}
	return list;
}

// @ports wp-content/themes/Divi/includes/functions/dynamic-assets.php et_divi_get_global_assets_list 4.27.6 (the
// et_global_assets_list filter)
// @ports wp-content/themes/Divi/includes/builder/feature/CriticalCSS.php ET_Builder_Critical_CSS::maybe_defer_global_asset 4.27.6
async function et_divi_get_global_assets_list(wp: WP, list: Assets): Promise<Assets> {
	const q = wp.globals.wp_query!;
	const post = wp.globals.post;
	const post_id = post?.ID ?? 0;
	const theme = (...files: string[]) => ({ css: files.map(f => f.startsWith('shared:') ? `${et_get_dynamic_assets_path(wp)}/css/${f.slice(7)}.css` : `${theme_uri(wp)}/css/dynamic-assets/${f}.css`) });
	const opt = async (name: string, fallback: string | false = false) => strval(await et_get_option(wp, name, fallback));
	const page_builder_used = (await state(wp)).page_builder_used;
	const page_template = post_id ? strval(await get_post_meta(wp, post_id, '_wp_page_template')) : '';
	const blank_page = q.is_page && page_template === 'page-template-blank.php';
	const header_style = await opt('header_style', 'left');
	const slide_header = header_style === 'slide' || header_style === 'fullscreen';
	const page_gutter = post_id ? strval(await get_post_meta(wp, post_id, '_et_pb_gutter_width')) : '';
	const gutter_width = page_gutter || await opt('gutter_width', '3');
	const page_layout = post_id ? strval(await get_post_meta(wp, post_id, '_et_pb_page_layout')) : '';
	const side_nav = post_id ? strval(await get_post_meta(wp, post_id, '_et_pb_side_nav')) : '';
	const color_scheme = await opt('color_schemes', 'none');
	const block_widgets = await active_block_widgets(wp);
	const widget = async (id_base: string, block: string) => await is_active_widget(wp, id_base) || block_widgets.includes(block);
	const { et_theme_builder_get_template_layouts } = await import('../../frontend-builder/theme-builder/theme-builder');
	const layouts = await et_theme_builder_get_template_layouts(wp);
	const has_tb_header = !!layouts?.et_header_layout.override, has_tb_body = !!layouts?.et_body_layout.override, has_tb_footer = !!layouts?.et_footer_layout.override;
	const assets: Assets = new Map();
	if ((await opt('all_buttons_selected_icon', '5')) !== '5') assets.set('et_icons', theme('shared:icons_all'));
	if (!has_tb_header && !blank_page) {
		assets.set('et_divi_header', theme('header', 'shared:header_animations', 'shared:header_shared'));
		if ((await opt('primary_nav_bg', '#ffffff')).startsWith('rgba')) assets.set('et_divi_transparent_nav', theme('transparent_nav'));
		if ((await et_divi_get_top_nav_items(wp)).top_info_defined && !slide_header) assets.set('et_divi_secondary_nav', theme('secondary_nav'));
		const headers: Record<string, [string, string[]]> = {
			slide: ['et_divi_header_slide_in', ['slide_in_menu']], fullscreen: ['et_divi_header_fullscreen', ['slide_in_menu', 'fullscreen_header']],
			centered: ['et_divi_header_centered', ['centered_header']], split: ['et_divi_header_split', ['centered_header', 'split_header']],
		};
		if (headers[header_style]) assets.set(headers[header_style][0], theme(...headers[header_style][1]));
		if (await et_get_option(wp, 'vertical_nav', false)) assets.set('et_divi_vertical_nav', theme('vertical_nav'));
	}
	if (!has_tb_footer && !blank_page) {
		assets.set('et_divi_footer', { ...theme('footer'), maybe_defer: true });
		assets.set('et_divi_gutters_footer', { ...theme(`gutters${gutter_width}_footer`), maybe_defer: true });
	}
	if ((!has_tb_header || !has_tb_footer) && !blank_page) assets.set('et_divi_social_icons', theme('social_icons'));
	if ((await et_get_option(wp, 'boxed_layout', false)) === true) assets.set('et_divi_boxed_layout', theme('boxed_layout'));
	if (q.is_singular && post?.post_type === 'project') assets.set('et_divi_project', theme('project'));
	if (page_builder_used && q.is_single) assets.set('et_divi_pagebuilder_posts', theme('pagebuilder_posts'));
	const full_width = ['et_full_width_page', 'et_no_sidebar'].includes(page_layout);
	if (q.is_home || (!q.is_singular && !has_tb_body) || (q.is_single && !has_tb_body && !full_width) || ((q.is_page || q.is_front_page) && !has_tb_body && !page_builder_used && !full_width)) {
		assets.set('et_divi_sidebar', theme('sidebar'));
	}
	if ((q.is_single || q.is_page || q.is_home) && post && comments_open(wp, post)) assets.set('et_divi_comments', { ...theme('comments', 'shared:comments_shared'), maybe_defer: true });
	if (await et_pb_are_widgets_used(wp)) assets.set('et_divi_widgets_shared', theme('shared:widgets_shared'));
	if (await widget('calendar', 'core/calendar')) assets.set('et_divi_widget_calendar', theme('widget_calendar'));
	if (await widget('search', 'core/search')) assets.set('et_divi_widget_search', theme('widget_search'));
	if (await widget('tag_cloud', 'core/tag-cloud')) assets.set('et_divi_widget_tag_cloud', theme('widget_tag_cloud'));
	if (await widget('media_gallery', 'core/gallery')) assets.set('et_divi_widget_gallery', theme('shared:wp_gallery', 'shared:magnific_popup'));
	if (await is_active_widget(wp, 'aboutmewidget')) assets.set('et_divi_widget_about', theme('widget_about'));
	if ((q.is_singular || q.is_home || q.is_front_page) && side_nav === 'on' && page_builder_used) assets.set('et_divi_side_nav', theme('side_nav'));
	if ((await opt('divi_back_to_top', 'false')) === 'on') assets.set('et_divi_back_to_top', theme('back_to_top'));
	if (color_scheme !== 'none') assets.set('et_color_scheme', theme(`color_scheme_${color_scheme}`)); // not in the Customizer's preview (no dynamic CSS there)
	for (const [key, value] of assets) list.set(key, value); // array_merge(): string keys
	return list;
}

// The asset files, read once per Worker.
const files = new Map<string, Promise<string>>();
const read = (wp: WP, url: string) => {
	if (!files.has(url)) files.set(url, wp.env.ASSETS.fetch(new Request(url)).then(r => (r.ok ? r.text() : '')));
	return files.get(url)!;
};

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::get_assets_data 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::generate_dynamic_assets_files 4.27.6
// The files' contents, each trimmed, the icon fonts' URLs pointed at the theme, grouped by their key in the asset ('css',
// or another one: the Call To Action's buttons.css), each group's distinct contents joined by new lines, the groups
// one after the other. (Divi remembers the files read only once the call ends: within one, a file listed twice is
// read twice, and the groups' contents are made distinct.)
async function assets_css(wp: WP, assets: Assets, processed: Set<string>): Promise<string> {
	const groups = new Map<string, string[]>();
	const product_dir = theme_uri(wp).replace(/https?:/g, '');
	const newly_processed: string[] = [];
	for (const { css, other } of assets.values()) {
		for (const [type, files] of [['css', css], ['0', other ?? []]] as const) {
			for (const file of files) {
				if (processed.has(file)) continue;
				newly_processed.push(file);
				let content = await read(wp, file);
				const base = file.slice(file.lastIndexOf('/') + 1).replace(/\.css$/, '');
				if (['signup', 'icons_base', 'icons_base_social', 'icons_all', 'icons_fa_all'].includes(base)) content = content.replace(/#dynamic-product-dir/gi, product_dir);
				content = content.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
				if (content === '' || content === '0') continue;
				if (!groups.has(type)) groups.set(type, []);
				groups.get(type)!.push(content);
			}
		}
	}
	for (const file of newly_processed) processed.add(file);
	return [...groups.values()].map(contents => [...new Set(contents)].join('\n')).join('');
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::split_global_assets_data 4.27.6
// (the required assets count as above the fold: et_dynamic_assets_atf_includes_required; no et_dynamic_assets_atf_omit_image_attributes
// filters)
// The global assets used above the fold (their CSS goes in the critical part) and the rest.
async function split_global_assets_data(wp: WP, content: FoldContent, all: Assets): Promise<{ atf: Assets; btf: Assets }> {
	// The images above the fold: more than one is saved as the page's lazy loading threshold (wp_omit_loading_attr_threshold).
	if ((wp.globals.post?.ID ?? 0) > 0) {
		const skip_images = (content.atf.match(/(src=)|(image_url=)|(image=)|(logo_image_url=)|(header_image_url=)|(logo=)|(portrait_url=)|(image_src=)/g) ?? []).length;
		if (skip_images > 1) {
			await update_post_meta(wp, wp.globals.post!.ID, '_et_builder_dynamic_assets_loading_attr_threshold', skip_images);
			// (WordPress reads the threshold at its first image, after this: the page's first view uses it already)
			if (wp.globals.media_count === 0) wp.globals.omit_loading_attr_threshold = skip_images;
		}
	}
	let atf = [...(await get_global_assets_list(wp, content.atf)).keys()];
	const has_btf = content.btf !== '';
	// The icon set is the page's (the first of these in the list): the content above the fold uses that one.
	const icons_sets = ['et_icons_base', 'et_icons_social', 'et_icons_all'];
	const icon_set = icons_sets.find(set => all.has(set));
	if (icon_set) atf = [...new Set(atf.map(v => (icons_sets.includes(v) ? icon_set : v)))];
	const atf_assets: Assets = new Map(), btf_assets: Assets = new Map();
	for (const [key, asset] of all) {
		const force_defer = has_btf && !!asset.maybe_defer;
		// A CSS asset used above the fold, not one to defer when there is content below it.
		if (asset.css && atf.includes(key) && !force_defer) {
			atf_assets.set(key, { css: asset.css });
			if (asset.maybe_defer) btf_assets.set(key, { css: [], maybe_defer: true }); // what is left of it (no CSS)
			continue;
		}
		btf_assets.set(key, asset);
	}
	return { atf: atf_assets, btf: btf_assets };
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::generate_dynamic_assets 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/CriticalCSS.php ET_Builder_Critical_CSS::dynamic_assets_modules_atf 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/CriticalCSS.php ET_Builder_Critical_CSS::dynamic_assets_content 4.27.6
// The page's CSS: above the fold (critical, inline) and the rest (a file). With content and Critical CSS on, the content
// is split at the fold (et_dynamic_assets_content): the global assets used above it and the modules met before it are
// critical. Content without shortcodes has nothing below the fold. Without content there is no split.
async function dynamic_css(wp: WP): Promise<{ critical: string | null; rest: string }> {
	const s = await state(wp);
	const content = s.all_content;
	const global_assets_list = await get_global_assets_list(wp, content);
	s.early_global_assets = [...global_assets_list.keys()];
	const shortcode_assets_list = get_shortcode_assets_list(wp, s.early_shortcodes, et_check_if_particular_value_is_on(s.all_content));
	if (!content || !(await et_builder_is_critical_enabled(wp))) {
		return { critical: null, rest: await assets_css(wp, new Map([...global_assets_list, ...shortcode_assets_list]), s.processed_files) };
	}
	const { tags: atf_shortcodes, content: fold } = await extract(wp, content);
	const split = await split_global_assets_data(wp, fold ?? { atf: '', btf: '' }, global_assets_list);
	const btf_shortcode_assets_list = new Map(shortcode_assets_list), atf_shortcode_assets_list: Assets = new Map();
	for (const shortcode of atf_shortcodes) {
		const asset = shortcode_assets_list.get(shortcode);
		if (!asset) continue;
		atf_shortcode_assets_list.set(shortcode, asset);
		btf_shortcode_assets_list.delete(shortcode);
	}
	// The files read for the critical part are read again for the rest (_processed_files is reset in between).
	return {
		critical: await assets_css(wp, new Map([...split.atf, ...atf_shortcode_assets_list]), new Set()),
		rest: await assets_css(wp, new Map([...split.btf, ...btf_shortcode_assets_list]), s.processed_files),
	};
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::get_style_css_handle 4.27.6
const style_css_handle = async (wp: WP) => `divi-style${await et_core_is_inline_stylesheet_enabled(wp) ? '-inline' : ''}`;

// What Divi's et-cache files were made from, as far as clearing them goes: Divi clears every page's files when the
// theme options or a widget are saved (the Customizer's save clears all of et-cache: customize_save_after), and the
// archive pages' (home, search, …) and a post's own files when a post is saved. A theme mod set elsewhere (the Menus
// screen's locations) clears nothing. A file made under another stamp has been cleared.
async function cache_stamp(wp: WP): Promise<string> {
	const options = (await wp.db.prepare("SELECT option_name, option_value FROM wp_options WHERE option_name IN ('sidebars_widgets', 'et_divi') OR option_name LIKE 'widget\\_%' ESCAPE '\\' ORDER BY option_name")
		.all<{ option_name: string; option_value: string }>()).results.map(o => `${o.option_name}=${o.option_value}`).join('\n');
	const post = wp.globals.wp_query!.is_singular ? wp.globals.post : null;
	const saved = post ? `${post.ID}:${post.post_modified_gmt}` : (await wp.db.prepare('SELECT MAX(post_modified_gmt) m FROM wp_posts').first<{ m: string }>())?.m ?? '';
	const bytes = new TextEncoder().encode(`${options}\n${saved}`);
	return [...new Uint8Array(await crypto.subtle.digest('SHA-1', bytes))].map(x => x.toString(16).padStart(2, '0')).join('');
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::initial_setup 4.27.6 (the files)
// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::generate_dynamic_assets_files 4.27.6
// The page folder's files in et-cache (R2): made when the folder has none but the late one, then kept; nothing is
// detected late without builder modules, so the late file is empty.
async function dynamic_assets_files(wp: WP, folder: string): Promise<StorageObject[]> {
	const prefix = `wp-content/et-cache/${folder}/`;
	const stamp = await cache_stamp(wp);
	// glob( "…/et*-dynamic*{$this->_tb_prefix}*" ): with Theme Builder layouts in use, only their files
	const tb_prefix = (await state(wp)).tb_template_ids.length ? '-tb' : '';
	const listed = (await wp.env.UPLOADS.list({ prefix, include: ['customMetadata'] })).objects
		.filter(o => !o.key.slice(prefix.length).includes('/') && new RegExp(`^et.*-dynamic.*${tb_prefix}`).test(o.key.slice(prefix.length)));
	const current = listed.filter(o => o.customMetadata?.stamp === stamp);
	if (current.some(o => !o.key.includes('-late'))) return current.sort((a, b) => (a.key < b.key ? -1 : 1));
	if (listed.length) await wp.env.UPLOADS.delete(listed.map(o => o.key)); // remove_static_resources()
	const { critical, rest } = await dynamic_css(wp);
	const tb_ids = (await state(wp)).tb_template_ids.map(id => `-tb-${id}`).join('');
	const post_id = tb_ids + (wp.globals.wp_query!.is_singular ? `-${wp.globals.post?.ID ?? -1}` : '');
	const put = (name: string, css: string) => wp.env.UPLOADS.put(`${prefix}${name}`, css, { httpMetadata: { contentType: 'text/css' }, customMetadata: { stamp } });
	const files: StorageObject[] = [];
	if (critical !== null) files.push((await put(`et-divi-dynamic${post_id}-critical.css`, critical))!);
	files.push((await put(`et-divi-dynamic${post_id}.css`, rest))!);
	files.push((await put(`et-divi-dynamic${post_id}-late.css`, ''))!);
	return files.sort((a, b) => (a.key < b.key ? -1 : 1));
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::enqueue_dynamic_assets 4.27.6
// The critical CSS prints inline; the rest is linked from et-cache (deferred, preloaded, when there is critical CSS).
later_hook(add_action, 'wp_enqueue_scripts', 'ET_Dynamic_Assets::enqueue_dynamic_assets', async (wp: WP) => {
	if (!(await et_use_dynamic_css(wp)) || !(await et_should_generate_dynamic_assets(wp))) return;
	const folder = await folder_name(wp);
	if (!folder) return;
	const deps = [await style_css_handle(wp)];
	let version = '4.27.6';
	// The files by handle ($this->_owner . '-dynamic' . $late_slug): the critical ones' CSS printed inline ($body), the others
	// linked ($head); a later file of the same handle takes its place.
	const body = new Map<string, string>(), head = new Map<string, string>(); // handle -> the file's key
	for (const file of await dynamic_assets_files(wp, folder)) {
		// Ignore empty files.
		if (file.size === 0) continue;
		const filename = file.key.slice(file.key.lastIndexOf('/') + 1).replace(/\.[^.]*$/, ''); // PATHINFO_FILENAME
		version = String(Math.floor(file.uploaded.getTime() / 1000)); // filemtime(); the last file's is every style's
		const handle = `divi-dynamic${filename.includes('late') ? '-late' : ''}`;
		if (wp.assets.styles.queue.includes(handle)) continue; // wp_style_is( $handle )
		if (filename.includes('critical')) body.set(handle, file.key);
		else head.set(handle, file.key);
	}
	// Enqueue inline styles.
	if (body.size) {
		deferred.set(wp, new Set(head.keys()));
		let styles = '', handle = '';
		for (const [h, key] of body) { handle = h; styles += await (await wp.env.UPLOADS.get(key))!.text(); }
		handle += '-critical';
		// Create empty style which will enqueue no external file but still allow us to add inline content to it.
		wp_register_style(wp, handle, false, deps, version);
		wp_enqueue_style(wp, handle);
		wp_add_inline_style(wp, handle, styles);
	}
	// Enqueue styles.
	for (const [handle, key] of head) {
		wp_register_style(wp, handle, `${wp.siteurl}/${key}`, deps, version);
		wp_enqueue_style(wp, handle);
	}
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/class-dynamic-assets.php ET_Dynamic_Assets::defer_head_style 4.27.6
// (the head styles enqueued with critical CSS: $this->_enqueued_assets->head)
const deferred = new WeakMap<WP, Set<string>>();
later_hook(add_filter, 'style_loader_tag', 'ET_Dynamic_Assets::defer_head_style', (wp: WP, tag: string, handle: string, href: string, media: string) => {
	// Ignore assets not enqueued by this class.
	if (!deferred.get(wp)?.has(handle)) return tag;
	return `<link rel='preload' id='${handle}-css' href='${href}' as='style' media='${media}' onload="this.onload=null;this.rel='stylesheet'" />\n`;
}, 10, THEME);
