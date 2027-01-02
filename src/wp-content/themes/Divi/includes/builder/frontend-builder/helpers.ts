// ← wp-content/themes/Divi/includes/builder/frontend-builder/helpers.php: ETBuilderBackendDynamic, the data the Visual Builder's
// app boots from besides the cached files (assets.ts): the page, the user, the nonces and the page's shortcode object.
//
// et_fb_get_dynamic_backend_helpers() reads some 60 things from the site (the page settings fields and values, taxonomies,
// role, product tour, conditional tags, global presets, dynamic content fields, the AI options, …). Most of them are the
// site's, not the page's: they come from the reference as the dump made them for its own builder page (dump.ts `dynamic`),
// where that page's own values (ID, title, slug, dates, content, the URL it was opened at) are placeholders filled here, and
// the user's and the time's values are set here. The spec compares the whole blob with the reference's.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { get_the_title } from '../../../../../../wp-includes/post-template';
import type { Post } from '../../../../../../wp-includes/class-wp-query';
import { get_terms_query, get_the_terms } from '../../../../../../wp-includes/taxonomy';
import { et_get_option, strval } from '../../../epanel/custom_functions';
import { get_post_meta, get_post_type_object } from '../../../../../../wp-includes/post';
import { fill_dumped } from '../../../core/dumped-assets';
import { wp_localize_script } from '../../../../../../wp-includes/class-wp-scripts';
import { et_fb_disable_product_tour, et_fb_get_builder_shortcode_object } from '../functions';
import { vb_dump, vb_library_dump, vb_tb_dump } from './dump';
import { et_builder_tb_enabled, et_fb_is_enabled } from './init';
import { ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE, et_theme_builder_get_template_layouts, et_theme_builder_is_layout_post_type, et_theme_builder_layout_has_post_content } from './theme-builder/theme-builder';
import { et_builder_bfb_enabled } from '../core';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { remove_query_arg } from '../../../../../../wp-includes/functions';

// Characters a title or slug would be escaped differently in (esc_attr, esc_html, JSON): the dump's page has none.
const NEEDS_ESCAPING = /[&<>"'\\/\u0080-￿]/;

// The WP_Post object as wp_json_encode() prints the global $post (filter "raw"; the counts and the author as strings).
function post_meta(post: Post): Record<string, unknown> {
	return {
		ID: post.ID, post_author: String(post.post_author), post_date: post.post_date, post_date_gmt: post.post_date_gmt, post_content: post.post_content,
		post_title: post.post_title, post_excerpt: post.post_excerpt, post_status: post.post_status, comment_status: post.comment_status,
		ping_status: post.ping_status, post_password: post.post_password, post_name: post.post_name,
		to_ping: '', pinged: '', // (not read here: no trackbacks)
		post_modified: post.post_modified, post_modified_gmt: post.post_modified_gmt,
		post_content_filtered: '', post_parent: post.post_parent, guid: post.guid, menu_order: post.menu_order, post_type: post.post_type,
		post_mime_type: post.post_mime_type, comment_count: String(post.comment_count), filter: 'raw',
	};
}

// gmdate( 'Y-m-d H:i', current_time( 'timestamp' ) + 30 days ): the Countdown Timer's default end, in the site's time.
function countdown_default(wp: WP): string {
	const offset = Number(wp.options.get('gmt_offset') ?? 0) || 0;
	return new Date(Date.now() + offset * 3600_000 + 30 * 86400_000).toISOString().slice(0, 16).replace('T', ' ');
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_is_product_tour_enabled 4.27.6 (no
// et_builder_product_tour_status_override filters)
// The tour shows until the user has seen it (et_fb_disable_product_tour turns it off for them) or it is off for everyone; only in
// the Visual Builder, where the answer is kept for the request (the function's static: the app turns the tour off as it loads).
const product_tour_enabled = new WeakMap<WP, boolean>();
export async function et_builder_is_product_tour_enabled(wp: WP): Promise<boolean> {
	const kept = product_tour_enabled.get(wp);
	if (kept !== undefined) return kept;
	if (!(await et_fb_is_enabled(wp))) return false;
	const settings = await et_get_option(wp, 'product_tour_status', []);
	const global = strval(await et_get_option(wp, 'et_pb_product_tour_global', 'on')) === 'on';
	const user = settings && typeof settings === 'object' ? (settings as Record<string, unknown>)[String(wp.user?.ID ?? 0)] : undefined;
	const enabled = global && (user === undefined || user === 'on');
	product_tour_enabled.set(wp, enabled);
	return enabled;
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_get_limited_builder 4.27.6 (not the Divi Builder plugin)
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_is_limited_mode 4.27.6
// The backend builder's frame (?et_bfb=1) is the limited builder.
export const et_builder_is_limited_mode = (wp: WP) => wp.url.searchParams.get('et_bfb') === '1';

// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_app_preferences 4.27.6 (the theme, not the Divi Builder
// plugin; no et_fb_app_preferences filters)
// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_app_preferences_settings 4.27.6 (the dump's settings; the
// view mode's default is the wireframe in the backend builder)
// Each preference's value from the theme options (the limited builder keeps its own copy of the unsynced ones), checked
// against its options.
export async function et_fb_app_preferences(wp: WP, preferences: Record<string, Record<string, unknown>>): Promise<Record<string, Record<string, unknown>>> {
	const limited_prefix = et_builder_is_limited_mode(wp) ? 'limited_' : '';
	const { unsynced_preferences } = vb_dump();
	const bfb = await et_builder_bfb_enabled(wp);
	for (const [key, preference] of Object.entries(preferences)) {
		if (key === 'view_mode') preference.default = bfb ? 'wireframe' : 'desktop';
		const option_name = `et_fb_pref_${unsynced_preferences.includes(key) ? limited_prefix : ''}${key}`;
		let value: unknown = await et_get_option(wp, option_name, preference.default as never, true);
		const options = preference.options as Record<string, unknown> | unknown[] | undefined;
		if (options) {
			const valid = Array.isArray(options) ? options : Object.keys(options);
			if (!valid.some(v => String(v) === String(value))) value = preference.default; // in_array( (string) $value, … ) (loose)
		}
		// Snap left is not supported in Limited mode.
		if (limited_prefix !== '' && key === 'modal_snap_location' && value === 'left') value = preference.default;
		preference.value = value;
	}
	return preferences;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/helpers.php et_fb_get_taxonomy_terms 4.27.6 (no et_fb_taxonomies
// filters)
// Every taxonomy's terms, empty ones too (count left out), for the taxonomies that have any: the site's own, not the dump's.
// The taxonomies in get_taxonomies() order: getTaxonomyLabels' keys (et_fb_get_taxonomy_labels() walks the same list).
async function et_fb_get_taxonomy_terms(wp: WP, taxonomies: string[]): Promise<Record<string, unknown[]>> {
	const result: Record<string, unknown[]> = {};
	for (const taxonomy of taxonomies) {
		const terms = await get_terms_query(wp, { taxonomy });
		if (terms.length) result[taxonomy] = terms.map(t => ({ term_id: t.term_id, name: t.name, slug: t.slug, term_group: t.term_group, term_taxonomy_id: t.term_taxonomy_id, taxonomy: t.taxonomy, description: t.description, parent: t.parent, filter: 'raw' }));
	}
	return result;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-settings.php ET_Builder_Settings::_get_page_settings_values 4.27.6 (its
// custom CSS: get_post_meta( $post_id, '_et_pb_custom_css', true ), in place of the dump's page's none)
async function page_custom_css_value(wp: WP, values: Record<string, unknown>, post_id: number) {
	values.et_pb_custom_css = strval(await get_post_meta(wp, post_id, '_et_pb_custom_css'));
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-settings.php ET_Builder_Settings::get_settings_values 4.27.6 (the
// page's values as the dump has them, already filled; each active Theme Builder area's values are the dump's page's, with the
// layout's id and title and its custom CSS (13h); a layout with another setting of its own (its meta, excerpt or thumbnail) is
// not ported yet)
// In Theme Builder we can return results without TB Layouts (the caller's `tb`).
async function et_builder_settings_get_settings_values(wp: WP, results: Record<string, unknown>, theme_builder_layouts: Awaited<ReturnType<typeof et_theme_builder_get_template_layouts>>): Promise<Record<string, unknown>> {
	if (!theme_builder_layouts) return results;
	const { get_post } = await import('../../../../../../wp-includes/post');
	const template = JSON.stringify((vb_dump().dynamic.pageSettingsValues as Record<string, unknown>).post_content);
	// Check if any active Theme Builder Area is used and add settings.
	for (const key of ['et_header_layout', 'et_body_layout', 'et_footer_layout'] as const) {
		const layout = theme_builder_layouts[key];
		if (layout.id === 0 || !layout.enabled || !layout.override) continue;
		const post = await get_post(wp, layout.id);
		if (!post) throw new Error("BINA's page settings of a missing Theme Builder layout are not ported yet.");
		for (const [name, field] of vb_dump().page_settings_fields) {
			if (field.post_field || field.taxonomy_name || name === 'et_pb_custom_css') continue;
			if (strval(await get_post_meta(wp, post.ID, field.meta_key ?? `_${name}`)) !== '') throw new Error(`BINA's page settings of a Theme Builder layout with its own ${name} are not ported yet.`);
		}
		if (post.post_excerpt !== '' || NEEDS_ESCAPING.test(post.post_title)) throw new Error("BINA's page settings of a Theme Builder layout with an excerpt, or a title that needs escaping, are not ported yet.");
		results[key] = fill_dumped(wp, JSON.parse(template.replaceAll('{{page:id}}', String(post.ID)).replaceAll('{{page:title}}', post.post_title)));
		await page_custom_css_value(wp, results[key] as Record<string, unknown>, post.ID);
	}
	return results;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/helpers.php et_fb_get_dynamic_backend_helpers 4.27.6 (the dump's
// helpers, the page's and user's values filled in; a page or a Divi Library item (its own dump) opened in the Visual Builder,
// or a header, body or footer layout in the Theme Builder's (its own dump); not a post, a 404, an archive or the blog page; no
// Divi Cloud item)
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/helpers.php et_fb_get_layout_type 4.27.6
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/helpers.php et_fb_get_layout_term_slug 4.27.6
async function et_fb_get_dynamic_backend_helpers(wp: WP, post: Post): Promise<Record<string, unknown>> {
	const q = wp.globals.wp_query!;
	if (!q.is_singular) throw new Error("BINA's Visual Builder outside a single post or page is not ported yet.");
	const tb = await et_builder_tb_enabled(wp);
	const library = !tb && post.post_type === 'et_pb_layout';
	if (!library && (tb ? !et_theme_builder_is_layout_post_type(post.post_type) : post.post_type !== 'page')) throw new Error(`BINA's Visual Builder${tb ? ' of the Theme Builder' : ''} data for the post type "${post.post_type}" is not ported yet (the dump is ${tb ? 'the layouts\'' : 'a page\'s'}).`);
	if (library && wp.url.searchParams.get('cloudItem')) throw new Error("BINA's Visual Builder on a Divi Cloud item is not ported yet.");
	if (NEEDS_ESCAPING.test(post.post_name)) throw new Error("BINA's Visual Builder data for a slug that needs escaping is not ported yet.");
	const current_url = wp.url.href;
	// helpers.php's own $current_url: esc_url( HTTP_HOST ) is '' for a host with a port, so 'http://' and the escaped request
	// URI (the logout redirect and the Customizer link carry it, encoded).
	const php_current_url = `http://${esc_url(wp.url.pathname + wp.url.search)}`;
	// The product tour is turned off on the app's launch, so it won't start next time; this view still shows it (the
	// status is et_builder_is_product_tour_enabled()'s, kept from before).
	const tour_enabled = await et_builder_is_product_tour_enabled(wp);
	if (tour_enabled) await et_fb_disable_product_tour(wp);
	const json_inner = (s: string) => JSON.stringify(s).slice(1, -1);
	// The dump's page as this page: its values in the JSON text (as strings and numbers, the URL it was opened at in its forms).
	// A Divi Library item: its layout type, scope and built-for post type (the first term of each; the meta as stored)
	const layout_term = async (taxonomy: string) => (await get_the_terms(wp, [post.ID], taxonomy)).get(post.ID)?.[0]?.slug ?? '';
	const layout = library ? { type: await layout_term('layout_type'), scope: await layout_term('scope'), built_for: strval(await get_post_meta(wp, post.ID, '_et_pb_built_for_post_type')) } : null;
	if (layout && Object.values(layout).some(v => NEEDS_ESCAPING.test(v))) throw new Error("BINA's Visual Builder data for a Library item's terms that need escaping is not ported yet.");
	const text = JSON.stringify(tb ? vb_tb_dump(post.post_type).dynamic : library ? vb_library_dump().dynamic : vb_dump().dynamic)
		.replaceAll('{{layout:type}}', layout?.type ?? '').replaceAll('{{layout:scope}}', layout?.scope ?? '').replaceAll('{{layout:built_for}}', layout?.built_for ?? '')
		// (first: the dump's own request URI, encoded, as this request's: the Visual Builder's dump)
		.replaceAll('http%3A%2F%2F%2F{{page:name}}%2F%3Fet_fb%3D1%26%23038%3BPageSpeed%3Doff', json_inner(encodeURIComponent(php_current_url)))
		.replaceAll('http%3A%2F%2F%2Fet_pb_layout%2F{{page:name}}%2F%3Fet_fb%3D1%26%23038%3BPageSpeed%3Doff', json_inner(encodeURIComponent(php_current_url))) // (the Library's dump)
		.replaceAll('"{{page:id:int}}"', String(post.ID)).replaceAll('{{page:id}}', String(post.ID))
		.replaceAll('{{page:title}}', json_inner(post.post_title)).replaceAll('{{page:name}}', json_inner(post.post_name))
		.replaceAll('{{page:date}}', post.post_date).replaceAll('{{page:date_gmt}}', post.post_date_gmt)
		.replaceAll('{{page:modified}}', post.post_modified).replaceAll('{{page:modified_gmt}}', post.post_modified_gmt)
		.replaceAll('"{{page:date_u:int}}"', String(Math.floor(Date.parse(`${post.post_date_gmt.replace(' ', 'T')}Z`) / 1000)))
		.replaceAll('{{current_url}}', json_inner(current_url))
		.replaceAll('{{current_url_esc}}', json_inner(current_url.replaceAll('&', '&#038;')))
		.replaceAll('{{current_url_enc}}', json_inner(encodeURIComponent(current_url))) // rawurlencode(): the same for a URL's characters
		.replaceAll('{{siteurl_enc}}', json_inner(encodeURIComponent(wp.siteurl)));
	const helpers = fill_dumped(wp, JSON.parse(text)) as Record<string, unknown>;
	// The page's title, each as PHP gives it: postTitle esc_attr( $post->post_title ) (wp_localize_script decodes it again),
	// currentPage's esc_html( get_the_title() ) (et_fb_current_page_params), the page settings' the title as stored
	// (ET_Builder_Settings::get_settings_values).
	helpers.postTitle = esc_attr(post.post_title);
	// A page made from another one (?from_post, et_fb_maybe_get_bfb_initial_content copies its content).
	if ('hasPredefinedContent' in helpers) helpers.hasPredefinedContent = wp.url.searchParams.has('from_post') && wp.url.searchParams.get('from_post') !== 'empty' ? 'yes' : 'no';
	(helpers.currentPage as Record<string, unknown>).title = esc_html(get_the_title(post, wp));
	((helpers.pageSettingsValues as Record<string, Record<string, unknown>>).post_content).et_pb_post_settings_title = post.post_title;
	// The page itself, and what the user and the time decide.
	helpers.postMeta = post_meta(post);
	helpers.getTaxonomies = await et_fb_get_taxonomy_terms(wp, Object.keys(helpers.getTaxonomyLabels as Record<string, unknown>));
	helpers.productTourStatus = tour_enabled ? 'on' : 'off';
	helpers.postStatus = post.post_status;
	helpers.show_page_creation = strval(await get_post_meta(wp, post.ID, '_et_pb_show_page_creation')); // (not a layout block preview)
	// et_fb_current_page_params(): the page's own values the dump's placeholders do not hold: the permalink, the URL it was opened
	// at without et_fb (the Theme Builder's: its dump's); its page layout.
	if (!tb) (helpers.currentPage as Record<string, unknown>).permalink = esc_url(remove_query_arg(['et_fb'], current_url));
	// (its page layout: the post's _et_pb_page_layout, the Page Settings box's)
	(helpers.currentPage as Record<string, unknown>).page_layout = strval(await get_post_meta(wp, post.ID, '_et_pb_page_layout'));
	const bfb = await et_builder_bfb_enabled(wp);
	// The Theme Builder's areas of this request, and whether its body layout (if any) prints the post content.
	const theme_builder_layouts = await et_theme_builder_get_template_layouts(wp);
	const tb_body_layout = theme_builder_layouts?.[ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE];
	const tb_body_has_post_content = !!tb_body_layout && await et_theme_builder_layout_has_post_content(wp, tb_body_layout);
	const is_bfb = !!wp.url.searchParams.get('et_fb') && !!wp.url.searchParams.get('et_bfb') && wp.url.searchParams.get('et_bfb') !== '0' && wp.url.searchParams.get('et_fb') !== '0'; // ! empty( $_GET[…] )
	const has_valid_body_layout = !theme_builder_layouts || et_theme_builder_is_layout_post_type(post.post_type) || tb_body_has_post_content || is_bfb;
	Object.assign(helpers.themeBuilder as Record<string, unknown>, { hasValidBodyLayout: has_valid_body_layout, themeBuilderAreas: theme_builder_layouts ?? [] });
	// (the post's own custom CSS, the page or the layout edited)
	await page_custom_css_value(wp, (helpers.pageSettingsValues as Record<string, Record<string, unknown>>).post_content, post.ID);
	if (!tb) helpers.pageSettingsValues = await et_builder_settings_get_settings_values(wp, helpers.pageSettingsValues as Record<string, unknown>, theme_builder_layouts);
	// @ports wp-content/themes/Divi/includes/builder/class-et-builder-settings.php ET_Builder_Settings::get_title 4.27.6 (the page's
	// title as the dump has it; no et_builder_page_settings_modal_title filters)
	// Add titles for Theme Builder Layouts, so they can be used by Visual Theme Builder Editor.
	const page_settings = ((helpers.i18n as Record<string, Record<string, Record<string, unknown>>>).modals.pageSettings);
	if (theme_builder_layouts && !tb) {
		const titles = { ...(page_settings.title as Record<string, string>) };
		for (const key of ['et_header_layout', 'et_body_layout', 'et_footer_layout']) titles[key] = `${esc_html(get_post_type_object(wp, key)!.labels.singular_name)} Settings`;
		page_settings.title = titles;
	}
	const { get_tb_template_id_by_current_page_id } = await import('../module/helpers/WoocommerceModules');
	(helpers.wooCommerce as Record<string, unknown>).themeBuilderCheckoutTemplatePageId = await get_tb_template_id_by_current_page_id(wp, post.ID);
	Object.assign(helpers.conditionalTags as Record<string, unknown>, { is_limited_mode: et_builder_is_limited_mode(wp), is_bfb: bfb });
	helpers.appPreferences = await et_fb_app_preferences(wp, helpers.appPreferences as Record<string, Record<string, unknown>>);
	helpers.currentUserDisplayName = wp.user?.display_name ?? '';
	// ET_Builder_Element::get_global_presets(): the site's presets (the dump's were none).
	helpers.globalPresets = await (await import('../class-et-builder-element')).get_global_presets(wp);
	const set = (path: string[], value: unknown) => {
		let o = helpers as Record<string, unknown>;
		for (const k of path.slice(0, -1)) o = (o[k] ??= {}) as Record<string, unknown>;
		o[path[path.length - 1]] = value;
	};
	set(['defaults', 'et_pb_countdown_timer', 'date_time'], countdown_default(wp));
	set(['i18n', 'modules', 'login', 'loginAs'], `Login as ${esc_html(wp.user?.display_name ?? '')}`);
	return helpers;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/helpers.php et_fb_backend_helpers 4.27.6 (the new loading method:
// the cached files are enqueued; no ?custom_page_id; et_fb_backend_helpers filters: et_fb_backend_helpers_boot, already in the
// dump's helpers as "boot", taken out where et_fb_enqueue_assets adds no such filter: the backend builder's frame)
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/assets.php et_fb_backend_helpers_boot 4.27.6
export async function et_fb_backend_helpers(wp: WP, boot = true) {
	const post = wp.globals.post;
	if (!post) throw new Error("BINA's Visual Builder without a post is not ported yet.");
	const helpers = await et_fb_get_dynamic_backend_helpers(wp, post);
	// array_merge( dynamic helpers, et_fb_get_builder_shortcode_object() ): the dump's helpers keep the key in its place.
	// (a Divi Library item's layout type: et_fb_get_layout_type)
	const layout_type = post.post_type === 'et_pb_layout' ? (await get_the_terms(wp, [post.ID], 'layout_type')).get(post.ID)?.[0]?.slug ?? '' : '';
	const fields_data = await et_fb_get_builder_shortcode_object(wp, post, layout_type);
	if (!('shortcode_object' in helpers)) throw new Error('The Visual Builder dump has no shortcode_object.');
	// (the dump's shortcode_object is where array_merge() put the fields' keys, after the dynamic helpers' own: a newer autosave's
	// keys come first there, in their order; cachedAssets and boot after the merge)
	const after = Object.entries(helpers).slice(Object.keys(helpers).indexOf('shortcode_object'));
	for (const [k] of after) delete helpers[k];
	Object.assign(helpers, fields_data, Object.fromEntries(after.filter(([k]) => k !== 'shortcode_object')));
	if (!boot) delete helpers.boot;
	wp_localize_script(wp, 'et-dynamic-asset-helpers', 'ETBuilderBackendDynamic', helpers);
}
