// ← wp-includes/template-canvas.php, and the wp_head / wp_footer callbacks a block theme page runs
// (default-filters.php), in their priority order. The template renders first, so blocks can enqueue
// the styles and script modules the head prints.
import { wp_site_icon } from './general-template';
import front from './front-end.json' with { type: 'json' };
import type { WP } from '../wp-settings';
import { redirect_canonical } from './canonical';
import { nocache_headers } from '../wp-settings';
import { wp_main } from './class-wp';
import { get_queried_object, type WP_Query } from './class-wp-query';
import { wp_admin_bar_render } from './admin-bar';
import { wp_get_custom_css } from './class-wp-customize-manager';
import {
	customize_preview_enqueue, customize_preview_enqueue_scripts, customize_preview_footer_early, customize_preview_footer_late, customize_preview_head,
	customize_preview_headers, customize_preview_setup, is_customize_preview,
} from './customize-preview';
import { get_user_meta } from './user';
import {
	print_admin_styles, print_enqueued_script_modules, print_footer_scripts, print_head_scripts, print_import_map, print_script_module_preloads,
	block_styles_of, wp_add_inline_style, wp_enqueue_script, wp_enqueue_style, wp_maybe_inline_styles, wp_register, wp_register_front_end_assets,
} from './class-wp-scripts';
import { get_the_block_template_html } from './block-template';
import {
	feed_links, feed_links_extra, get_body_class, print_emoji_detection_script, rel_canonical_and_shortlink, rest_output_link_wp_head, rsd_link,
	wp_generator, wp_get_document_title, wp_oembed_add_discovery_links, wp_robots,
} from './general-template';
import { wp_style_engine_get_stylesheet_from_context } from './style-engine';
import { template_loader } from './template';
import { add_action, do_action } from './plugin';
import { current_theme_supports } from './theme';
import { theme_template, wp_is_block_theme } from '../wp-content/themes';
import '../wp-content/themes/Divi/functions';
import { html } from '../html';
import { wp_die } from './functions';
import '../wp-content/themes/ipsum/functions';
import themes from './themes.json' with { type: 'json' };
import { wp_get_global_settings, wp_get_global_stylesheet, wp_styles_for_blocks } from './global-styles-and-settings';
import { get_fonts_from_theme_json, wp_print_font_faces } from './fonts';
import type { Entry } from './class-wp-scripts';
import './blocks/index';

const F = front as unknown as { theme: string; speculation_rules: unknown };
const THEMES = themes.themes as unknown as Record<string, { styles: Record<string, Entry> }>;

// @ports wp-includes/script-loader.php wp_enqueue_global_styles 7.2 (a block theme on the public site)
async function wp_enqueue_global_styles(wp: WP) {
	// wp_filter_out_block_nodes: each block's styles are added only when the block is on the page.
	let stylesheet = wp_get_global_stylesheet(wp, [], { skip_block_nodes: true });
	// The Customizer's Additional CSS, before the global styles' own custom CSS (wp_custom_css_cb is unhooked). In the
	// Customizer's preview always, between the markers customize-preview.js replaces it between.
	let custom_css = (await wp_get_custom_css(wp)).trim();
	if (custom_css || is_customize_preview(wp)) {
		if (is_customize_preview(wp)) custom_css = `/*BEGIN_CUSTOMIZER_CUSTOM_CSS*/\n${custom_css.replace(/\/\*(BEGIN|END)_CUSTOMIZER_CUSTOM_CSS\*\//g, '')}\n/*END_CUSTOMIZER_CUSTOM_CSS*/`;
		custom_css = `\n${custom_css}`;
	}
	stylesheet += custom_css;
	stylesheet += wp_get_global_stylesheet(wp, ['custom-css']);
	if (!stylesheet) return;
	wp_register(wp, 'styles', 'global-styles', [false, [], false, 'all', {}]);
	wp_add_inline_style(wp, 'global-styles', stylesheet);
	wp_enqueue_style(wp, 'global-styles');
	wp_add_global_styles_for_blocks(wp);
}

// @ports wp-includes/global-styles-and-settings.php wp_add_global_styles_for_blocks 7.2 (block assets on demand)
function wp_add_global_styles_for_blocks(wp: WP) {
	for (const { name, css } of wp_styles_for_blocks(wp)) {
		if (!name) continue;
		if (name.startsWith('core/') && !wp.assets.styles.queue.includes('wp-block-' + name.slice(5))) continue;
		wp_add_inline_style(wp, 'global-styles', css);
	}
}

// @ports wp-includes/script-loader.php enqueue_block_styles_assets 7.2 (block assets on demand: the inline CSS goes on the block's stylesheet)
function enqueue_block_styles_assets(wp: WP) {
	for (const [block, styles] of Object.entries(block_styles_of(wp.theme_json.src.slug))) {
		for (const style of Object.values(styles)) {
			if (style.inline_style) {
				const handle = `wp-block-${block.replace(/^core\//, '').replaceAll('/', '-')}`;
				wp_add_inline_style(wp, wp.assets.registered.styles.has(handle) ? handle : 'wp-block-library', style.inline_style);
			}
		}
	}
}

// The theme's wp_enqueue_scripts callback: its stylesheet (as registered by its functions.php, themes.json).
function theme_enqueue_styles(wp: WP) {
	for (const [handle, entry] of Object.entries(THEMES[wp.theme_json.src.slug]?.styles ?? {})) {
		wp_register(wp, 'styles', handle, entry);
		wp_enqueue_style(wp, handle);
	}
}

// The wp_enqueue_scripts callbacks of a block theme page, in their order.
add_action('wp_enqueue_scripts', 'wp_common_block_scripts_and_styles', async wp => { if (block(wp)) await block_theme_enqueue_scripts(wp); }, 10);
async function block_theme_enqueue_scripts(wp: WP) {
	wp_enqueue_style(wp, 'block-style-variation-styles');   // wp_enqueue_block_style_variation_styles (priority 1)
	wp_enqueue_style(wp, 'wp-emoji-styles');                // wp_enqueue_emoji_styles
	wp_enqueue_style(wp, 'wp-block-library');               // wp_common_block_scripts_and_styles
	await wp_enqueue_global_styles(wp);
	// @ports wp-includes/script-loader.php wp_enqueue_stored_styles 7.2
	const supports = wp_style_engine_get_stylesheet_from_context(wp, 'block-supports');
	if (supports) {
		wp_register(wp, 'styles', 'core-block-supports', [false, [], false, 'all', {}]);
		wp_add_inline_style(wp, 'core-block-supports', supports);
		wp_enqueue_style(wp, 'core-block-supports');
	}
	// @ports wp-includes/theme-templates.php wp_enqueue_block_template_skip_link 7.2
	if (wp.globals.template_content) wp_enqueue_style(wp, 'wp-block-template-skip-link');
	theme_enqueue_styles(wp);
	if (is_customize_preview(wp)) customize_preview_enqueue_scripts(wp);
	if (wp.globals.admin_bar) {
		// @ports wp-includes/admin-bar.php wp_enqueue_admin_bar_bump_styles 7.2
		// @ports wp-includes/admin-bar.php wp_enqueue_admin_bar_header_styles 7.2
		wp_add_inline_style(wp, 'admin-bar', '\n\t\t@media screen { html { margin-top: 32px !important; } }\n\t\t@media screen and ( max-width: 782px ) { html { margin-top: 46px !important; } }\n\t');
		wp_add_inline_style(wp, 'admin-bar', '@media print { #wpadminbar { display:none; } }');
	}
}

// @ports wp-includes/admin-bar.php is_admin_bar_showing 7.2 (logged in, and the user's "Show Toolbar when viewing site")
async function is_admin_bar_showing(wp: WP): Promise<boolean> {
	if (!wp.user || wp.customize?.channel) return false; // hidden in the Customizer's preview frame (show_admin_bar( false ))
	return String((await get_user_meta(wp.db, wp.user.ID, 'show_admin_bar_front')) ?? 'true') !== 'false';
}
const pending_comments = async (wp: WP) => (await wp.db.prepare("SELECT COUNT(*) n FROM wp_comments WHERE comment_approved = '0'").first<{ n: number }>())?.n ?? 0;

// @ports wp-includes/media.php wp_enqueue_img_auto_sizes_contain_css_fix 7.2
function wp_enqueue_img_auto_sizes_contain_css_fix(wp: WP) {
	wp_register(wp, 'styles', 'wp-img-auto-sizes-contain', [false, [], false, 'all', {}]);
	wp_add_inline_style(wp, 'wp-img-auto-sizes-contain', 'img:is([sizes=auto i],[sizes^="auto," i]){contain-intrinsic-size:3000px 1500px}');
	wp.assets.styles.queue.unshift('wp-img-auto-sizes-contain');
}

const query_of = (wp: WP) => wp.globals.wp_query!;
const block = (wp: WP) => wp_is_block_theme(wp);

// default-filters.php (and what a block template adds): the wp_head callbacks, by priority.
// @ports wp-includes/block-template.php _block_template_viewport_meta_tag 7.2
add_action('wp_head', '_block_template_viewport_meta_tag', wp => (block(wp) ? '<meta name="viewport" content="width=device-width, initial-scale=1" />\n' : ''), 0);
add_action('wp_head', 'wp_enqueue_img_auto_sizes_contain_css_fix', wp => { wp_enqueue_img_auto_sizes_contain_css_fix(wp); }, 0);
// @ports wp-includes/general-template.php _wp_render_title_tag 7.2 (a classic theme with title-tag support)
add_action('wp_head', '_wp_render_title_tag', async wp => (!block(wp) && current_theme_supports(wp, 'title-tag') ? `<title>${await wp_get_document_title(wp, query_of(wp))}</title>\n` : ''), 1);
add_action('wp_head', 'wp_enqueue_scripts', async wp => { await do_action(wp, 'wp_enqueue_scripts'); }, 1);
add_action('wp_head', 'wp_robots', wp => wp_robots(wp, query_of(wp), is_customize_preview(wp)), 1);
// @ports wp-includes/functions.php wp_post_preview_js 7.2
add_action('wp_head', 'wp_post_preview_js', wp => (query_of(wp).is_preview && wp.globals.post ? `<script>\n\t( function() {\n\t\tvar query = document.location.search;\n\n\t\tif ( query && query.indexOf( 'preview=true' ) !== -1 ) {\n\t\t\twindow.name = 'wp-preview-${wp.globals.post.ID}';\n\t\t}\n\n\t\tif ( window.addEventListener ) {\n\t\t\twindow.addEventListener( 'pagehide', function() { window.name = ''; } );\n\t\t}\n\t}());\n\t//# sourceURL=wp_post_preview_js\t\n</script>\n` : ''), 1);
// @ports wp-includes/block-template.php _block_template_render_title_tag 7.2 (a block template's title tag, after the priority-1 callbacks above)
add_action('wp_head', '_block_template_render_title_tag', async wp => (block(wp) ? `<title>${await wp_get_document_title(wp, query_of(wp))}</title>\n` : ''), 1);
add_action('wp_head', 'wp_maybe_inline_styles', async wp => { await wp_maybe_inline_styles(wp); }, 1);
add_action('wp_head', 'feed_links', wp => feed_links(wp), 2);
// @ports wp-includes/formatting.php print_emoji_detection_script 7.2 (the loader prints in the footer; a theme can take it out)
add_action('wp_head', 'print_emoji_detection_script', wp => { wp.globals.emoji_detection = true; }, 7);
add_action('wp_head', 'feed_links_extra', wp => feed_links_extra(wp, query_of(wp)), 3);
add_action('wp_head', 'wp_oembed_add_discovery_links', wp => wp_oembed_add_discovery_links(wp, query_of(wp)), 4);
add_action('wp_head', 'wp_print_styles', wp => print_admin_styles(wp), 8);
add_action('wp_head', 'wp_print_head_scripts', wp => print_head_scripts(wp), 9);
add_action('wp_head', 'rest_output_link_wp_head', wp => rest_output_link_wp_head(wp, query_of(wp)), 10);
add_action('wp_head', 'rsd_link', wp => rsd_link(wp), 10);
add_action('wp_head', 'wp_generator', () => wp_generator(), 10);
add_action('wp_head', 'rel_canonical', wp => rel_canonical_and_shortlink(wp, query_of(wp)), 10);
// WP_Script_Modules::add_hooks: a block theme prints its script modules in the head, a classic one in the footer.
add_action('wp_head', 'WP_Script_Modules::print_import_map', wp => (block(wp) ? print_import_map(wp) + print_enqueued_script_modules(wp, 'head') + print_script_module_preloads(wp) : ''), 10);
add_action('wp_head', 'WP_Customize_Manager::customize_preview_head', wp => (is_customize_preview(wp) ? customize_preview_head(wp) : ''), 10);
add_action('wp_head', 'wp_print_font_faces', wp => wp_print_font_faces(get_fonts_from_theme_json(wp_get_global_settings(wp), `${wp.siteurl}/wp-content/themes/${wp.theme_json.src.slug}`)), 50);
add_action('wp_head', 'wp_site_icon', wp => wp_site_icon(wp, is_customize_preview(wp)), 99);

// The wp_footer callbacks, by priority.
add_action('wp_footer', 'WP_Customize_Nav_Menus::export_preview_data', wp => (is_customize_preview(wp) ? customize_preview_footer_early(wp) : ''), 1);
// @ports wp-includes/speculative-loading.php wp_print_speculation_rules 7.2 (visitors only: wp_get_speculation_rules_configuration)
// The rules leave out the theme's folder: the dumped theme's, swapped for the active one's.
add_action('wp_footer', 'wp_print_speculation_rules', wp => {
	if (wp.user) return '';
	const rules = JSON.stringify(F.speculation_rules).replaceAll(`/wp-content/themes/${F.theme}/*`, `/wp-content/themes/${wp.theme_json.src.slug}/*`);
	return `<script type="speculationrules">\n${rules.replace(/</g, '\\u003C').replace(/>/g, '\\u003E')}\n</script>\n`;
}, 10);
add_action('wp_footer', 'WP_Script_Modules::print_enqueued_script_modules', wp => (block(wp) ? print_enqueued_script_modules(wp, 'footer') : print_import_map(wp) + print_enqueued_script_modules(wp, 'all') + print_script_module_preloads(wp)), 10);
add_action('wp_footer', 'wp_print_footer_scripts', async wp => print_footer_scripts(wp) + (wp.globals.emoji_detection ? await print_emoji_detection_script(wp) : ''), 20);
add_action('wp_footer', 'WP_Customize_Manager::customize_preview_settings', wp => (is_customize_preview(wp) ? customize_preview_footer_late(wp) : ''), 20);

// @ports wp-includes/general-template.php wp_head 7.2
export const wp_head = (wp: WP) => do_action(wp, 'wp_head');
// @ports wp-includes/general-template.php wp_footer 7.2
export const wp_footer = (wp: WP) => do_action(wp, 'wp_footer');

// @ports wp-includes/template-canvas.php 7.2
export async function template_canvas(wp: WP): Promise<Response> {
	const refused = await customize_preview_setup(wp);
	if (refused) return refused;
	await do_action(wp, 'init');
	const { query, status } = await wp_main(wp);
	// @ports wp-includes/template-loader.php template_redirect 7.2 (redirect_canonical)
	const canonical = await redirect_canonical(wp, query, wp.url.href);
	if (canonical) return new Response(null, { status: 301, headers: { 'X-Redirect-By': 'WordPress', Location: canonical, 'Content-Type': 'text/html; charset=UTF-8' } });
	wp_register_front_end_assets(wp);
	enqueue_block_styles_assets(wp);
	wp.globals.admin_bar = await is_admin_bar_showing(wp);
	// @ports wp-includes/admin-bar.php _wp_admin_bar_init 7.2 (template_redirect: the toolbar's script and style come first)
	if (wp.globals.admin_bar) { wp_enqueue_script(wp, 'admin-bar'); wp_enqueue_style(wp, 'admin-bar'); }
	if (is_customize_preview(wp)) customize_preview_enqueue(wp);
	await template_loader(wp, query);
	const headers = new Headers({ 'Content-Type': 'text/html; charset=UTF-8', Link: `<${wp.siteurl}/wp-json/>; rel="https://api.w.org/"` });
	if (wp.user || is_customize_preview(wp)) for (const [k, v] of Object.entries(nocache_headers)) headers.set(k, v);
	if (is_customize_preview(wp)) for (const [k, v] of Object.entries(customize_preview_headers)) headers.set(k, v);
	// A classic theme: its template prints the whole page (template-loader.php includes it).
	if (!wp_is_block_theme(wp)) {
		const template = theme_template(wp, wp.globals.classic_template);
		if (!template) return wp_die(html`The theme's ${wp.globals.classic_template || 'template'} is not ported yet.`, 'Not ported yet', 501);
		const page = await template(wp);
		for (const c of wp.cookies) headers.append('Set-Cookie', c);
		return new Response(page, { status, headers });
	}
	const template_html = await get_the_block_template_html(wp);
	const head = await wp_head(wp);
	const admin_bar = await is_admin_bar_showing(wp);
	const body_class = (await get_body_class(wp, query, admin_bar)).join(' ');
	// wp_body_open: the toolbar (wp_admin_bar_render at priority 0).
	const body_open = admin_bar ? `\t\t${await wp_admin_bar_render(wp, await pending_comments(wp), undefined, { queried_object: await get_queried_object(wp, query), template_id: wp.globals.template_id })}\n\t\t` : '';
	const page_html = `<!DOCTYPE html>\n<html lang="en-US">\n<head>\n\t<meta charset="UTF-8" />\n\t${head}</head>\n\n<body class="${body_class}">\n${body_open}\n${template_html}\n${await wp_footer(wp)}</body>\n</html>\n`;
	for (const c of wp.cookies) headers.append('Set-Cookie', c);
	return new Response(page_html, { status, headers });
}
