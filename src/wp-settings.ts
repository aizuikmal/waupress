// ← wp-settings.php: per-request bootstrap. Every handler gets one `wp` object.
import type { Database } from './drivers/types';
import type { Customizer } from './wp-includes/class-wp-customize-manager';
import { wp_timezone_override_offset } from './wp-includes/functions';
import { wp_theme_json, type ResolvedThemeJson } from './wp-includes/class-wp-theme-json-resolver';
import type { Env } from './env';
import { new_assets, type Assets } from './wp-includes/class-wp-scripts';
import { wp_load_alloptions } from './wp-includes/option';
import { wp_validate_auth_cookie } from './wp-includes/pluggable';
import type { WP_User } from './wp-includes/user';
import type { ParsedBlock } from './wp-includes/class-wp-block-parser';
import type { Post, WP_Query } from './wp-includes/class-wp-query';
import type { CSSRule } from './wp-includes/style-engine';
import type { Interactivity } from './wp-includes/interactivity-api/interactivity-api';

// WordPress's per-request globals for rendering the public site ($post, $wp_query, counters, stores).
export type Globals = {
	post: Post | null;                                  // global $post (the loop's current post)
	wp_query: WP_Query | null;                          // the main query
	id_counter: number;                                 // wp_unique_id()
	prefixed_ids: Map<string, number>;                  // wp_unique_prefixed_id()
	style_stores: Map<string, Map<string, CSSRule>>;    // style engine stores ('block-supports', …)
	block_to_render: ParsedBlock | null;                // WP_Block_Supports::$block_to_render
	template_content: string;                           // $_wp_current_template_content
	template_id: string;                                // $_wp_current_template_id
	interactivity: Interactivity;                       // wp_interactivity(): state, config, root block
	context_filters: ((context: Record<string, unknown>) => Record<string, unknown>)[]; // render_block_context filters added while a loop renders
	more: boolean;                                      // global $more: show the whole post, not up to <!--more-->
	admin_bar: boolean;                                 // is_admin_bar_showing() on the public site
	in_the_loop: boolean;                               // in_the_loop() of the main query
	media_count: number;                                // wp_increase_content_media_count(): images in the loop so far
	omit_loading_attr_threshold: number;                // apply_filters( 'wp_omit_loading_attr_threshold', 3 ): the theme sets it on 'wp' (Divi: its saved count)
	lazy_loading_enabled: boolean;                      // wp_lazy_loading_enabled(): the 'wp_lazy_loading_enabled' filter's answer (Divi turns it off for scroll effects)
	did_enqueue_media: boolean;                         // did_action( 'wp_enqueue_media' )
	cross_origin_isolated: boolean;                     // $_wp_cross_origin_isolated: Document-Isolation-Policy sent
	pipeline_settings_added: boolean;                   // media-upload-pipeline's settings are printed once
	high_priority_element: boolean;                     // wp_high_priority_element_flag(): no fetchpriority="high" yet
	doing_the_content: boolean;                         // doing_filter( 'the_content' )
	site_icon: string;                                  // wp_site_icon(), worked out ahead for the login screens' head
	classic_template: string;                           // a classic theme's template for this page (template_loader: 'page.php', …)
	loop_index: number;                                 // the classic loop's position in the main query (the_post)
	emoji_detection: boolean;                           // print_emoji_detection_script ran in wp_head: the loader prints in the footer
	late_styles: LateStyles | null;                     // a classic theme's styles printed late, for the head (wp_hoist_late_printed_styles)
	rest_page?: boolean;                                // a page of the site's head and footer made in a REST request (wp_is_rest_endpoint(): no block assets on demand)
	before_loop: boolean;                               // $wp_query->before_loop: the main loop has not started
	et_builder_framework_loaded?: boolean;              // Divi: the builder's modules load on this request (init 0: et_setup_builder)
	comments?: import('./wp-includes/class-walker-comment').CommentsState; // the comments comments_template() loaded ($wp_query->comments)
	admin_menu?: import('./wp-admin/includes/plugin').AdminMenu; // $menu, $submenu and the admin page hooks (wp-admin/menu.php)
	block_editor_screen?: { block_theme: boolean };      // get_current_screen()->is_block_editor() on an admin page
	parent_file?: string; submenu_file?: string;         // the admin menu entries a page opens ($parent_file, $submenu_file), for the filters on them
	customize_rendered?: { sidebars: string[]; widgets: string[] }; // WP_Customize_Widgets' tally of what the preview printed
	sidebars_widgets?: Record<string, string[]>;         // global $sidebars_widgets: what wp_get_sidebars_widgets() or retrieve_widgets() last set
	post_data?: Record<string, import('./php').PhpValue>; // $_POST, for the hooks that read it (save_post callbacks during post.php's editpost)
	use_block_editor?: boolean;                         // post.php / post-new.php: use_block_editor_for_post() for the post being edited
	default_editor_enqueued?: boolean;                  // wp_enqueue_editor() ran: the default editor's scripts print after the footer scripts
	no_emoji_detection?: boolean;                       // print_emoji_detection_script taken off admin_print_scripts (a theme's admin_init)
};
export type LateStyles = { placeholder: string; core: string; other: string; global: string; late: string };

export type WP = {
	env: Env;
	db: Database;
	req: Request;
	url: URL;
	options: Map<string, string>;   // raw option_value by name (autoloaded, then cached on read)
	siteurl: string;                 // no trailing slash
	user: WP_User | null;            // logged-in user
	token: string;                   // logged-in session token ('' when logged out)
	cookies: string[];               // Set-Cookie headers to send
	assets: Assets;                  // scripts and styles queued for this page
	admin_color: string;             // the user's admin color scheme
	persisted_preferences?: unknown; // the user's block editor preferences (usermeta), for wp-preferences
	user_settings?: string;          // admin UI settings after wp_user_settings() ran ("mfold=f&posts_list_mode=list")
	pages: Map<number, { name: string; parent: number }>; // every page's slug and parent, for get_page_uri
	theme_json: ResolvedThemeJson;  // the active theme's theme.json with the user's styles (WP_Theme_JSON_Resolver)
	customize?: Customizer & { channel: string; partials?: string | null }; // the Customizer's preview of the site (is_customize_preview());
	// `partials`: a render-partials request's posted partials
	loaded_theme?: string;                       // the theme whose code this request runs, when not the active one (plugin.ts)
	hooks_removed?: Map<string, Set<string>>;     // remove_action / remove_filter on this request (plugin.ts)
	hook_groups_off?: Set<string>;               // the theme's hook groups this request does not load (plugin.ts hook_group)
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	hooks_added?: Map<string, { name: string; fn: (wp: WP, ...args: any[]) => unknown; priority: number; theme: string; order: number }[]>; // add_request_filter (plugin.ts)
	hooks_unset?: Set<string>;                    // hooks taken out whole on this request: unset( $wp_filter[ $hook ] ) (plugin.ts)
	actions_done?: Map<string, number>;          // did_action()
	// Options a Customizer preview filters (WP_Customize_Setting::_multidimensional_preview_filter on option_{name}): get_option()
	// answers this (serialized) for the rest of the request, whatever is written meanwhile, as the filter returns its root value.
	previewed_options?: Map<string, string>;
	// A dev sweep's request (header `X-Wau-Not-Ported: list`, tools/bina-sweep.ts): the settings not ported yet are listed here
	// instead of stopping the page, and the page ends with them in a comment (src/index.ts).
	not_ported?: string[];
	// A response a callback ended the request with (PHP's exit on admin_init: a download), sent in place of the page.
	exit?: Response;
	globals: Globals;
};

export async function bootstrap(env: Env, req: Request): Promise<WP> {
	const options = await wp_load_alloptions(env.DB);
	wp_timezone_override_offset(options);
	const wp = {
		env, db: env.DB, req, url: new URL(req.url), options,
		siteurl: (options.get('siteurl') ?? new URL(req.url).origin).replace(/\/$/, ''),
		user: null, token: '', cookies: [], assets: new_assets(), not_ported: req.headers.get('x-wau-not-ported') === 'list' ? [] : undefined, admin_color: 'modern',
		pages: new Map((await env.DB.prepare("SELECT ID, post_name, post_parent FROM wp_posts WHERE post_type = 'page'").all<{ ID: number; post_name: string; post_parent: number }>()).results.map(p => [p.ID, { name: p.post_name, parent: p.post_parent }])),
		globals: {
			post: null, wp_query: null, id_counter: 0, prefixed_ids: new Map(), style_stores: new Map(), block_to_render: null,
			template_content: '', template_id: '', interactivity: { state: {}, config: {}, root: null }, context_filters: [], more: false, admin_bar: false, in_the_loop: false, media_count: 0, omit_loading_attr_threshold: 3, lazy_loading_enabled: true,
			did_enqueue_media: false, cross_origin_isolated: false, pipeline_settings_added: false, high_priority_element: true, doing_the_content: false, site_icon: '', classic_template: '', loop_index: -1, emoji_detection: false, late_styles: null, before_loop: true,
		},
	} as Omit<WP, 'theme_json'> as WP;
	// wp_upload_dir()'s host, which wp_kses trusts for PDF objects (_wp_kses_allow_pdf_objects).
	(await import('./wp-includes/kses')).wp_kses_set_site(wp.siteurl);
	// The logged-in user (PHP finds it on demand, so the theme's callbacks below can ask for it).
	const auth = await wp_validate_auth_cookie(wp);
	if (auth) { wp.user = auth.user; wp.token = auth.token; }
	const { do_action } = await import('./wp-includes/plugin');
	// after_setup_theme: the theme's setup, which may write (Divi's first request after an activation or an update).
	await do_action(wp, 'after_setup_theme');
	// The active theme's theme.json and the user's styles (PHP reads them on demand; nothing on init changes them).
	wp.theme_json = await wp_theme_json(wp);
	// init, then wp_loaded: the end of wp-settings.php, on every request (the public site, wp-admin, admin-ajax, the REST API,
	// wp-login.php, wp-comments-post.php). WordPress's own init callbacks are added by the files that port default-filters.php's
	// lines (check_theme_switched at 99: theme.ts, loaded here).
	await import('./wp-includes/theme');
	await do_action(wp, 'init');
	await do_action(wp, 'wp_loaded');
	return wp;
}

// @ports wp-includes/link-template.php site_url 7.2
export const site_url = (wp: WP, path = '') => wp.siteurl + (path ? '/' + path.replace(/^\//, '') : '');
// @ports wp-includes/link-template.php admin_url 7.2
// @ports wp-includes/load.php is_admin 7.2 (a wp-admin request: WP_ADMIN)
export const is_admin = (wp: WP) => wp.url.pathname.startsWith('/wp-admin/');
// @ports wp-includes/load.php wp_doing_ajax 7.2 (an admin-ajax.php request: DOING_AJAX; no wp_doing_ajax filter)
export const wp_doing_ajax = (wp: WP) => wp.url.pathname === '/wp-admin/admin-ajax.php';
export const admin_url = (wp: WP, path = '') => site_url(wp, 'wp-admin/' + path.replace(/^\//, ''));
// @ports wp-includes/link-template.php home_url 7.2
export const home_url = (wp: WP, path = '') => (wp.options.get('home') ?? wp.siteurl).replace(/\/$/, '') + '/' + path.replace(/^\//, '');

// @ports wp-includes/functions.php nocache_headers 7.2
export const nocache_headers = {
	'Expires': 'Wed, 11 Jan 1984 05:00:00 GMT',
	'Cache-Control': 'no-cache, must-revalidate, max-age=0, no-store, private',
};

// The visitor's IP ($_SERVER['REMOTE_ADDR']). Local dev reaches us over IPv6 loopback; WordPress
// served locally would see 127.0.0.1, so we report that.
export function client_ip(wp: WP): string {
	const ip = wp.req.headers.get('cf-connecting-ip') ?? wp.req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? '127.0.0.1';
	return ip === '::1' ? '127.0.0.1' : ip;
}
