// ← wp-admin/admin-header.php and admin-footer.php: the frame of every admin page.
// A page calls admin_page() with its title, its place in the menu, its Help/Screen Options and its body.
import { wp_site_icon } from '../wp-includes/general-template';
import { brand } from '../brand';
import { esc_attr } from '../html';
import { esc_url } from '../wp-includes/formatting';
import { wp_admin_bar_render } from '../wp-includes/admin-bar';
import { current_user_can } from '../wp-includes/capabilities';
import { prefetch_resources, wp_dependencies_unique_hosts, wp_register, print_admin_styles, print_enqueued_script_modules, print_footer_scripts, print_head_scripts, print_import_map, print_late_styles, wp_add_inline_script, wp_add_inline_style, wp_enqueue_script, wp_enqueue_style } from '../wp-includes/class-wp-scripts';
import { get_option, get_user_setting } from '../wp-includes/option';
import { remove_query_arg, wp_removable_query_args } from '../wp-includes/functions';
import { add_action, add_late_action, apply_filters, do_action } from '../wp-includes/plugin';
import { current_theme_supports } from '../wp-includes/theme';
import { admin_url, nocache_headers, site_url, type WP } from '../wp-settings';
import { render_screen_meta, type ScreenMeta } from './includes/screen';
import { adminmenu, command_palette_settings, menu_items, type MenuState } from './menu';
import type { PostRow } from '../wp-includes/link-template';
import { get_user_meta } from '../wp-includes/user';
import { PREFERENCES_KEY } from '../wp-includes/rest-api/endpoints/class-wp-rest-users-controller';
import editor_data from '../wp-includes/block-editor.json' with { type: 'json' };
import { wp_is_client_side_media_processing_enabled, wp_is_document_isolation_policy_supported } from '../wp-includes/media';

export const WP_VERSION = '7.2'; // the WordPress version we match (upstream.lock)

// @ports wp-includes/fonts.php wp_print_font_faces 7.2 (the theme's fonts, as resolved by WordPress: block-editor.json,
// dumped for the block theme; a classic theme here declares no font faces: Divi's theme.json has none)
// @ports wp-includes/fonts.php wp_print_font_faces_from_style_variations 7.2
const wp_print_font_faces = (wp: WP, block_theme: boolean) => (block_theme ? editor_data.fonts.replaceAll('{{siteurl}}', wp.siteurl) : '');

export type AdminPage = {
	title: string;            // "Dashboard"
	hook_suffix: string;      // "index.php" -> body class and adminpage "index-php"
	screen_id: string;        // "dashboard" -> pagenow
	parent_file: string;      // the menu item to open
	submenu_file?: string;    // the submenu item to mark current
	typenow?: string;         // the post type a list or editor is about
	taxonomy?: string;        // the taxonomy a terms screen is about (edit-tags.php, term.php)
	screen: ScreenMeta;
	scripts?: string[];       // the page's own script handles (queued after common and admin-bar)
	styles?: string[];        // the page's own style handles
	late_scripts?: string[];  // queued while the page body prints (editors, dialogs)
	late_first?: () => string[]; // queued before those, as the body decided (the Visual editor's script)
	late?: () => Promise<string>; // runs after the head has printed (wp_enqueue_media in a page body); returns footer HTML
	load?: () => Promise<void>;   // the page hook's load-{$page_hook} callbacks (wp-admin/admin.php): after common and admin-bar are queued, before colors, utils and admin_enqueue_scripts
	body: string | (() => Promise<string>); // what the page prints inside #wpbody-content (a function: made once the head has printed)
	admin_footer?: string;    // printed by the page's admin_footer hooks
	head?: string;            // printed by the page's admin_head hooks (before the head scripts)
	admin_head?: string;      // printed by admin_head hooks that run after the viewport meta (options_general_add_js)
	footer_script?: string;   // admin_print_footer_scripts hooks (before the emoji loader)
	after_scripts?: string | (() => string); // printed after the footer scripts (editor init, dialogs); a function: made then
	body_class?: string;      // the admin_body_class filter (printed first)
	is_block_editor?: boolean; // the block editor: its body classes, and no emoji loader (edit-form-blocks.php removes it)
	emoji?: boolean;          // the emoji loader on a block editor page all the same (site-editor.php keeps it)
	editing?: PostRow;        // the post an editor screen edits (the toolbar's View link)
	view_link?: [string, string]; // the toolbar's View link [title, href] (term.php, user-edit.php)
	archive_link?: [string, string]; // the toolbar's link to the post type's archive [title, href] (edit.php)
};

// @ports wp-includes/script-loader.php wp_enqueue_emoji_styles 7.2 (admin)
const EMOJI_CSS = `
	img.wp-smiley, img.emoji {
		display: inline !important;
		border: none !important;
		box-shadow: none !important;
		height: 1em !important;
		width: 1em !important;
		margin: 0 0.07em !important;
		vertical-align: -0.1em !important;
		background: none !important;
		padding: 0 !important;
	}`;

// The icon colors each admin color scheme gives the menu's SVG icons (wp_admin_css_color).
const SCHEME_ICONS: Record<string, { base: string; focus: string; current: string }> = {
	modern: { base: '#f3f1f1', focus: '#fff', current: '#fff' },
	fresh: { base: '#a7aaad', focus: '#72aee6', current: '#fff' },
};

// Counts the menu and the toolbar show.
async function counts(wp: WP) {
	const pending = (await wp.db.prepare("SELECT COUNT(*) n FROM wp_comments WHERE comment_approved = '0'").first<{ n: number }>())?.n ?? 0;
	const health = await get_option(wp, '_transient_health-check-site-status-result', '');
	const critical = health ? (JSON.parse(String(health)).critical ?? 0) : 0;
	return { pending, updates: 0, critical, isBlockTheme: await wp_is_block_theme(wp) };
}

// $menu and $submenu for this request (wp-admin/menu.php runs before the page), for a page that reads them.
export const admin_menu_globals = async (wp: WP, c?: MenuState) => wp.globals.admin_menu ?? menu_items(wp, c ?? await counts(wp));

// @ports wp-includes/pluggable.php wp_auth_check_load 7.2 (admin_enqueue_scripts: the session-expired dialog)
add_action('admin_enqueue_scripts', 'wp_auth_check_load', (wp: WP) => {
	wp_enqueue_style(wp, 'wp-auth-check');
	wp_enqueue_script(wp, 'wp-auth-check');
});
// @ports wp-includes/script-loader.php wp_common_block_scripts_and_styles 7.2 (admin_enqueue_scripts: block editor screens)
// @ports wp-includes/script-loader.php wp_should_load_separate_core_block_assets 7.2 (a block theme's: on)
add_action('admin_enqueue_scripts', 'wp_common_block_scripts_and_styles', async (wp: WP) => {
	const screen = wp.globals.block_editor_screen;
	if (!screen) return; // wp_should_load_block_editor_scripts_and_styles()
	wp_enqueue_style(wp, 'wp-block-library');
	if (current_theme_supports(wp, 'wp-block-styles') && !screen.block_theme) wp_enqueue_style(wp, 'wp-block-library-theme');
	await do_action(wp, 'enqueue_block_assets');
});
// @ports wp-includes/script-loader.php wp_enqueue_command_palette_assets 7.2 (admin_enqueue_scripts)
add_action('admin_enqueue_scripts', 'wp_enqueue_command_palette_assets', async (wp: WP) => {
	wp_enqueue_script(wp, 'wp-commands');
	wp_enqueue_style(wp, 'wp-commands');
	wp_enqueue_script(wp, 'wp-core-commands');
	wp_add_inline_script(wp, 'wp-core-commands', `wp.coreCommands.initializeCommandPalette( ${await command_palette_settings(wp)} );`);
});

// @ports wp-includes/theme.php wp_is_block_theme 7.2 (a theme with templates/index.html)
const wp_is_block_theme = async (wp: WP) =>
	(await wp.env.ASSETS.fetch(new Request(`${wp.siteurl}/wp-content/themes/${wp.options.get('template')}/templates/index.html`))).ok;

// @ports wp-includes/general-template.php wp_resource_hints 7.2 (admin_print_styles at 1: the other hosts the page loads from)
export const wp_resource_hints = (wp: WP) => wp_dependencies_unique_hosts(wp).map(host => `<link rel='dns-prefetch' href='//${host}' />\n`).join('');

let emojiLoader = '';

// @ports wp-admin/admin-header.php 7.2
// @ports wp-admin/admin-footer.php 7.2
// @ports wp-includes/formatting.php wp_enqueue_emoji_styles 7.2 (admin-filters.php hooks it after the theme's functions.php has
// added its callbacks: a late action, so the ones a theme adds later still, on its page's load- hook, run after it)
// @ports wp-includes/script-loader.php wp_localize_jquery_ui_datepicker 7.2 (admin_enqueue_scripts at 1000; en_US's names. A
// page whose dumped data already carries it is left alone)
add_action('admin_enqueue_scripts', 'wp_localize_jquery_ui_datepicker', async (wp: WP) => {
	const { wp_script_is_enqueued, extra_of } = await import('../wp-includes/class-wp-scripts');
	if (!wp_script_is_enqueued(wp, 'jquery-ui-datepicker')) return;
	if ((extra_of(wp, 'scripts', 'jquery-ui-datepicker').after ?? []).some(a => typeof a === 'string' && a.includes('jQuery.datepicker.setDefaults'))) return;
	let format = String(await get_option(wp, 'date_format', 'F j, Y'));
	for (const [from, to] of [['d', 'dd'], ['j', 'd'], ['l', 'DD'], ['z', 'o'], ['F', 'MM'], ['M', 'M'], ['n', 'm'], ['m', 'mm'], ['Y', 'yy'], ['y', 'y']]) format = format.replaceAll(from, to);
	const defaults = JSON.stringify({
		closeText: 'Close', currentText: 'Today',
		monthNames: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
		monthNamesShort: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
		nextText: 'Next', prevText: 'Previous',
		dayNames: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], dayNamesShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], dayNamesMin: ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
		dateFormat: format, firstDay: Math.abs(parseInt(String(await get_option(wp, 'start_of_week', '1')), 10) || 0), isRTL: false,
	}).replace(/</g, '\\u003C').replace(/>/g, '\\u003E');
	wp_add_inline_script(wp, 'jquery-ui-datepicker', `jQuery(function(jQuery){jQuery.datepicker.setDefaults(${defaults});});`);
}, 1000);
add_late_action('admin_enqueue_scripts', 'wp_enqueue_emoji_styles', (wp: WP) => { wp_enqueue_style(wp, 'wp-emoji-styles'); });

// @ports wp-includes/script-loader.php wp_prefetch_admin_assets 7.2 (admin_head, after wp_admin_viewport_meta: from the Dashboard
// and the post lists, the block editor's stylesheets, for a user who can edit that type's posts; the login screen's branch runs
// only when a plugin hooks it there. use_block_editor_for_post_type: WordPress's types, and a theme's that support the editor
// shown in REST, then its filter)
async function wp_prefetch_admin_assets(wp: WP, page: AdminPage): Promise<string> {
	const base = page.hook_suffix === 'index.php' ? 'dashboard' : page.hook_suffix === 'edit.php' ? 'edit' : '';
	if (!base) return '';
	const post_type = base === 'edit' && page.typenow ? page.typenow : 'post';
	const { get_post_type_object, post_type_supports, theme_post_types } = await import('../wp-includes/post');
	const core = ['post', 'page', 'attachment', 'wp_block', 'wp_navigation'];
	if (!core.includes(post_type) && !theme_post_types(wp).some(t => t.name === post_type)) return ''; // get_post_type_object()
	if (!(await current_user_can(wp, post_type === 'page' ? 'edit_pages' : 'edit_posts'))) return ''; // $post_type_object->cap->edit_posts
	// (a theme's type also needs show_in_rest: Divi's projects have it, its Library layouts not)
	const block_editor = ['post', 'page', 'wp_block'].includes(post_type) || (!core.includes(post_type) && post_type_supports(wp, post_type, 'editor') && !!get_post_type_object(wp, post_type)?.show_in_rest);
	if (!block_editor || !(await apply_filters(wp, 'use_block_editor_for_post_type', true, post_type))) return '';
	const resources = await apply_filters(wp, 'wp_prefetch_admin_assets', prefetch_resources(wp, {
		scripts: [], styles: ['wp-edit-post', 'wp-block-directory', 'wp-format-library', 'editor-buttons', 'media-views', 'imgareaselect'],
	}), add_query_arg_post_type(wp, post_type));
	const unique = new Map<string, string>();
	for (const { href, as } of resources) {
		const escaped = /^https?:/i.test(href) ? esc_url(href) : '';
		if (escaped && as && !unique.has(escaped)) unique.set(escaped, as);
	}
	if (!unique.size) return '';
	return [...unique].map(([href, as]) => `<link rel='prefetch' href='${href}' as='${esc_attr(as)}' />\n`).join('') + `<script>\n( ${PREFETCH_JS} )();\n//# sourceURL=wp_prefetch_admin_assets\n</script>\n`;
}
const add_query_arg_post_type = (wp: WP, post_type: string) => `${admin_url(wp, 'post-new.php')}?post_type=${post_type}`;
// The fallback for browsers without rel=prefetch (Safari): the page's prefetch links fetched once it has loaded.
const PREFETCH_JS = `/**
 * Prefetches the page's rel=prefetch links with fetch() in browsers that do not support rel=prefetch.
 *
 * @link https://caniuse.com/link-rel-prefetch
 */
() => {
	if ( document.createElement( 'link' ).relList?.supports?.( 'prefetch' ) ) {
		return;
	}

	const prefetch = () => {
		for ( const link of /** @type {NodeListOf<HTMLLinkElement>} */ ( document.querySelectorAll( 'link[rel~="prefetch"][href]' ) ) ) {
			fetch( link.href, { mode: 'no-cors', credentials: 'include', priority: 'low' } )
				.then( ( response ) => response.blob() )
				.catch( () => {} );
		}
	};

	const schedule = () => {
		if ( 'requestIdleCallback' in window ) {
			window.requestIdleCallback( prefetch );
		} else {
			setTimeout( prefetch, 0 );
		}
	};

	if ( 'complete' === document.readyState ) {
		schedule();
	} else {
		window.addEventListener( 'load', schedule, { once: true } );
	}
}`;

export async function admin_page(wp: WP, page: AdminPage): Promise<Response> {
	const user = wp.user!;
	wp.admin_color = String((await wp.db.prepare("SELECT meta_value FROM wp_usermeta WHERE user_id = ? AND meta_key = 'admin_color'").bind(user.ID).first<{ meta_value: string }>())?.meta_value || 'modern');
	const c = await counts(wp);
	// @ports wp-includes/script-loader.php wp_default_packages_inline_scripts 7.2 (wp-preferences' server data)
	wp.persisted_preferences = await get_user_meta(wp.db, user.ID, PREFERENCES_KEY);
	const blogname = wp.options.get('blogname') ?? '';
	const adminpage = page.hook_suffix.replace(/[^a-z0-9_-]+/gi, '-');

	// Everything every admin page loads (admin-header.php, admin_enqueue_scripts defaults).
	wp_enqueue_style(wp, 'admin-bar');
	wp_enqueue_script(wp, 'common', 'admin-bar');
	if (page.load) await page.load(); // do_action( "load-{$page_hook}" )
	wp_enqueue_style(wp, ...(page.styles ?? []), 'colors', 'wp-view-transitions-admin');
	wp_enqueue_script(wp, ...(page.scripts ?? []), 'utils', 'svg-painter');
	wp_add_inline_style(wp, 'admin-bar', '@media print { #wpadminbar { display:none; } }');
	wp_register(wp, 'styles', 'wp-emoji-styles', [false, [], false, 'all', {}]); // wp_enqueue_emoji_styles registers it on the fly
	wp_add_inline_style(wp, 'wp-emoji-styles', EMOJI_CSS);
	// @ports wp-includes/media.php wp_set_client_side_media_processing_flag 7.2
	if (wp_is_client_side_media_processing_enabled(wp)) {
		wp_add_inline_script(wp, 'wp-block-editor', 'window.__clientSideMediaProcessing = true;', 'before');
		if (wp_is_document_isolation_policy_supported(wp)) wp_add_inline_script(wp, 'wp-block-editor', 'window.__documentIsolationPolicy = true;', 'before');
	}
	await admin_menu_globals(wp, c); // wp-admin/menu.php and admin_menu ran before the page
	if (page.is_block_editor) wp.globals.block_editor_screen = { block_theme: c.isBlockTheme };
	await do_action(wp, 'admin_enqueue_scripts', page.hook_suffix, page.typenow ?? ''); // and $typenow, a global in PHP

	// The admin_body_class filter: the theme's classes, then the page's own.
	const own = page.body_class ? (page.body_class.startsWith(' ') ? page.body_class : ` ${page.body_class}`) : '';
	const filtered = `${await apply_filters(wp, 'admin_body_class', '')}${own}`;
	let body_class = `${filtered} ${adminpage}`.replace(/^\s+/, '');
	if ((await get_user_setting(wp, 'mfold')) === 'f') body_class += ' folded';
	if (!(await get_user_setting(wp, 'unfold'))) body_class += ' auto-fold';
	body_class += ' admin-bar';
	if (page.typenow) body_class += ` post-type-${page.typenow}`;
	if (page.taxonomy) body_class += ` taxonomy-${page.taxonomy}`;
	body_class += ` branch-${WP_VERSION.split('.').slice(0, 2).join('-')} version-${WP_VERSION.replaceAll('.', '-')} admin-color-${wp.admin_color} locale-en-us no-customize-support svg`;
	if (page.is_block_editor) body_class += ' block-editor-page wp-embed-responsive';
	body_class += ` wp-theme-${wp.options.get('template') ?? ''}`;

	// @ports wp-admin/menu-header.php 7.2 (the parent_file and submenu_file filters)
	wp.globals.parent_file = page.parent_file;
	wp.globals.submenu_file = page.submenu_file;
	const parent_file = wp.globals.parent_file = await apply_filters(wp, 'parent_file', page.parent_file);
	const submenu_file = wp.globals.submenu_file = await apply_filters(wp, 'submenu_file', page.submenu_file, parent_file);
	const menu = await adminmenu(wp, c, parent_file, page.hook_suffix, submenu_file, page.typenow);
	const bar = await wp_admin_bar_render(wp, c.pending, page.editing, undefined, page.view_link, page.archive_link);
	// @ports wp-admin/includes/misc.php wp_admin_canonical_url 7.2
	const canonical = remove_query_arg(wp_removable_query_args(), wp.url.href);
	const head = `<!DOCTYPE html>
<html class="wp-toolbar"
	lang="en-US">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
	<title>${page.title} &lsaquo; ${blogname} &#8212; ${brand.name}</title>
<script>
function addLoadEvent( func ) {
	if ( typeof jQuery !== 'undefined' ) {
		jQuery( function () {
			func();
		} );
	} else if ( typeof wpOnload !== 'function' ) {
		window.wpOnload = func;
	} else {
		const oldOnload = window.wpOnload;
		window.wpOnload = function () {
			oldOnload();
			func();
		};
	}
}
</script>
<script>
Object.assign( window, ${JSON.stringify({ ajaxurl: '/wp-admin/admin-ajax.php', pagenow: page.screen_id, typenow: page.typenow ?? '', adminpage, thousandsSeparator: ',', decimalPoint: '.', isRtl: 0 })} );
</script>
${wp_resource_hints(wp)}${print_admin_styles(wp)}${wp_print_font_faces(wp, c.isBlockTheme)}${await do_action(wp, `admin_print_scripts-${page.hook_suffix}`, page.typenow || 'post')}${page.head ?? ''}${print_head_scripts(wp)}${await do_action(wp, `admin_head-${page.hook_suffix}`)}<link rel="expect" href="#wpcontent" blocking="render" media="(prefers-reduced-motion: no-preference)">
${await do_action(wp, 'admin_head')}<script>var _wpColorScheme = ${JSON.stringify({ icons: SCHEME_ICONS[wp.admin_color] ?? SCHEME_ICONS.modern })};</script>
	<link id="wp-admin-canonical" rel="canonical" href="${esc_url(canonical)}" />
	<script>
		if ( window.history.replaceState ) {
			window.history.replaceState( null, null, document.getElementById( 'wp-admin-canonical' ).href + window.location.hash );
		}
	</script>
${await wp_site_icon(wp)}	<meta name="viewport" content="width=device-width,initial-scale=1.0">${await wp_prefetch_admin_assets(wp, page)}${page.admin_head ?? ''}</head>
<body class="wp-admin wp-core-ui no-js ${esc_attr(body_class)}">
<script>
document.body.className = document.body.className.replace( 'no-js', 'js' );
</script>
${(await current_user_can(wp, 'customize')) ? CUSTOMIZE_SUPPORT : ''}
<div id="wpwrap">
${menu}<div id="wpcontent">

		${bar}

<div id="wpbody" role="main">

<div id="wpbody-content">
${render_screen_meta(page.screen)}${await do_action(wp, 'admin_notices')}${await do_action(wp, 'all_admin_notices')}
${typeof page.body === 'function' ? await page.body() : page.body}
<div class="clear"></div></div><!-- wpbody-content -->
<div class="clear"></div></div><!-- wpbody -->
<div class="clear"></div></div><!-- wpcontent -->

<div id="wpfooter" role="contentinfo">
		<p id="footer-left" class="alignleft">
		<span id="footer-thankyou">Thank you for creating with <a href="${brand.url}">${brand.name}</a>.</span>	</p>
	<p id="footer-upgrade" class="alignright">
		Version ${WP_VERSION}	</p>
	<div class="clear"></div>
</div>
${await do_action(wp, 'admin_footer', '')}${page.admin_footer ?? ''}${page.late ? await page.late() : ''}${wp_auth_check_html(wp)}	`;
	// Footer scripts last, so everything the page enqueued above is in.
	wp_enqueue_script(wp, ...(page.late_first?.() ?? []), ...(page.late_scripts ?? []));
	emojiLoader ||= await (await wp.env.ASSETS.fetch(new Request(`${wp.siteurl}/wp-includes/js/wp-emoji-loader.min.js`))).text();
	const emoji = (page.is_block_editor && !page.emoji) || wp.globals.no_emoji_detection ? '' : `<script id="wp-emoji-settings" type="application/json">
${JSON.stringify({ baseUrl: 'https://s.w.org/images/core/emoji/17.0.2/72x72/', ext: '.png', svgUrl: 'https://s.w.org/images/core/emoji/17.0.2/svg/', svgExt: '.svg', source: { concatemoji: site_url(wp, 'wp-includes/js/wp-emoji-release.min.js?ver=7.2') } })}
</script>
<script type="module">
${emojiLoader.trim()}
//# sourceURL=${site_url(wp, 'wp-includes/js/wp-emoji-loader.min.js')}
</script>
`;
	const foot = `${print_import_map(wp)}${print_enqueued_script_modules(wp)}${print_late_styles(wp)}${print_footer_scripts(wp)}${page.footer_script ?? ''}${emoji}${typeof page.after_scripts === 'function' ? page.after_scripts() : page.after_scripts ?? ''}
<div class="clear"></div></div><!-- wpwrap -->
<script>
if ( typeof wpOnload === 'function' ) {
	wpOnload();
}
</script>
</body>
</html>
`;
	const headers = new Headers({ ...nocache_headers, 'Content-Type': 'text/html; charset=UTF-8', 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': "frame-ancestors 'self';", 'Referrer-Policy': 'strict-origin-when-cross-origin' });
	if (wp.globals.cross_origin_isolated) headers.set('Document-Isolation-Policy', 'isolate-and-credentialless');
	for (const ck of wp.cookies) headers.append('Set-Cookie', ck);
	return new Response(head + foot, { headers });
}

// @ports wp-includes/functions.php wp_auth_check_html 7.2
export const wp_auth_check_html = (wp: WP) => `	<div id="wp-auth-check-wrap" class="hidden">
	<div id="wp-auth-check-bg"></div>
	<div id="wp-auth-check">
	<button type="button" class="wp-auth-check-close button-link"><span class="screen-reader-text">
		Close dialog	</span></button>
			<div id="wp-auth-check-form" class="loading" data-src="${site_url(wp, 'wp-login.php?interim-login=1&#038;wp_lang=en_US')}"></div>
			<div class="wp-auth-fallback">
		<p><b class="wp-auth-fallback-expired" tabindex="0">Session expired</b></p>
		<p><a href="${site_url(wp, 'wp-login.php')}" target="_blank">Please log in again.</a>
		The login page will open in a new tab. After logging in you can close it and return to this page.</p>
	</div>
	</div>
	</div>
`;

// @ports wp-includes/theme.php wp_customize_support_script 7.2
export const CUSTOMIZE_SUPPORT = `<script>
		(function() {
			var request, b = document.body, c = 'className', cs = 'customize-support', rcs = new RegExp('(^|\\\\s+)(no-)?'+cs+'(\\\\s+|$)');

				request = true;
	
			b[c] = b[c].replace( rcs, ' ' );
			// The customizer requires postMessage and CORS (if the site is cross domain).
			b[c] += ( window.postMessage && request ? ' ' : ' no-' ) + cs;
		}());
	
//# sourceURL=wp_customize_support_script
</script>`;

// @ports wp-includes/script-loader.php wp_enqueue_command_palette_assets 7.2 (the admin menu as palette commands)
