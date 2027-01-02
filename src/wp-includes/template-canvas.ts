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
import { wp_custom_css_cb, wp_get_custom_css } from './class-wp-customize-manager';
import {
	customize_preview_enqueue, customize_preview_enqueue_scripts, customize_preview_footer_early, customize_preview_footer_late, customize_preview_head,
	customize_preview_headers, customize_preview_setup, customize_render_partials, is_customize_preview,
} from './customize-preview';
import { get_user_meta } from './user';
import {
	print_admin_styles, print_enqueued_script_modules, print_footer_scripts, print_head_scripts, print_import_map, print_late_styles, print_script_module_preloads, print_styles,
	block_styles_of, wp_add_inline_style, wp_enqueue_script, wp_enqueue_style, wp_maybe_inline_styles, wp_register, wp_register_front_end_assets,
} from './class-wp-scripts';
import { get_the_block_template_html } from './block-template';
import {
	feed_links, feed_links_extra, get_body_class, print_emoji_detection_script, rel_canonical_and_shortlink, rest_output_link_wp_head, rsd_link,
	wp_generator, wp_get_document_title, wp_oembed_add_discovery_links, wp_robots,
} from './general-template';
import { wp_style_engine_get_stylesheet_from_context } from './style-engine';
import { template_loader } from './template';
import { add_action, add_late_action, apply_filters, did_action, do_action, has_action } from './plugin';
import { _custom_background_cb, current_theme_supports } from './theme';
import { theme_template, wp_is_block_theme } from '../wp-content/themes';
import { get_all_registered } from './class-wp-block-type-registry';
import '../wp-content/themes/Divi/functions';
import '../wp-content/themes/Divi/includes/builder/framework'; // after functions.php, as Divi loads it
import { html } from '../html';
import { wp_die } from './functions';
import '../wp-content/themes/ipsum/functions';
import themes from './themes.json' with { type: 'json' };
import { wp_get_global_settings, wp_get_global_stylesheet, wp_styles_for_blocks } from './global-styles-and-settings';
import { get_fonts_from_theme_json, wp_print_font_faces } from './fonts';
import { extra_of, wp_dependencies_unique_hosts, type Entry } from './class-wp-scripts';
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
add_action('wp_enqueue_scripts', 'wp_common_block_scripts_and_styles', async wp => { if (block(wp)) await block_theme_enqueue_scripts(wp); else classic_theme_enqueue_scripts(wp); }, 10);
// A classic theme in the Customizer's preview: what the widgets and the preview's components queue (WordPress's own
// handles; the theme queues its own in its customize_preview_init and wp_enqueue_scripts callbacks).
add_late_action('wp_enqueue_scripts', 'WP_Customize_Widgets::customize_preview_enqueue', wp => { if (!block(wp) && is_customize_preview(wp)) customize_preview_enqueue_scripts(wp, true); });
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
	admin_bar_styles(wp);
}

// @ports wp-includes/admin-bar.php wp_enqueue_admin_bar_bump_styles 7.2
// @ports wp-includes/admin-bar.php wp_enqueue_admin_bar_header_styles 7.2
function admin_bar_styles(wp: WP) {
	if (!wp.globals.admin_bar) return;
	wp_add_inline_style(wp, 'admin-bar', '\n\t\t@media screen { html { margin-top: 32px !important; } }\n\t\t@media screen and ( max-width: 782px ) { html { margin-top: 46px !important; } }\n\t');
	wp_add_inline_style(wp, 'admin-bar', '@media print { #wpadminbar { display:none; } }');
}

// A style with only inline CSS (wp_register_style( $handle, false ) + wp_add_inline_style), enqueued.
function inline_style(wp: WP, handle: string, css: string) {
	wp_register(wp, 'styles', handle, [false, [], false, 'all', {}]);
	wp_add_inline_style(wp, handle, css);
	wp_enqueue_style(wp, handle);
}

// The core wp_enqueue_scripts callbacks (priority 10) of a classic theme page. Block assets load on demand, and the
// styles the page enqueues late are moved up into the head afterwards (wp_load_classic_theme_block_styles_on_demand).
function classic_theme_enqueue_scripts(wp: WP) {
	// @ports wp-includes/formatting.php wp_enqueue_emoji_styles 7.2 (unless print_emoji_styles was unhooked)
	if (has_action(wp, 'wp_print_styles', 'print_emoji_styles') !== false) wp_enqueue_style(wp, 'wp-emoji-styles');
	// @ports wp-includes/script-loader.php wp_common_block_scripts_and_styles 7.2
	wp_enqueue_style(wp, 'wp-block-library');
	// (in a REST request the core block assets are not separate: wp_should_load_separate_core_block_assets())
	if (wp.globals.rest_page && current_theme_supports(wp, 'wp-block-styles')) wp_enqueue_style(wp, 'wp-block-library-theme');
	// @ports wp-includes/script-loader.php wp_enqueue_registered_block_scripts_and_styles 7.2 (enqueue_block_assets: a placeholder; in
	// a REST request, where block assets do not load on demand, every block type's styles and scripts)
	if (wp.globals.late_styles) inline_style(wp, 'wp-block-styles-placeholder', ':root { --wp-internal-comment: "Placeholder for wp_hoist_late_printed_styles() to replace with the block styles printed at wp_footer." }');
	if (wp.globals.rest_page) {
		for (const t of get_all_registered()) {
			for (const h of t.style_handles) wp_enqueue_style(wp, h);
			for (const h of t.script_handles) wp_enqueue_script(wp, h);
		}
	}
	// @ports wp-includes/script-loader.php wp_enqueue_classic_theme_styles 7.2
	if (!wp.theme_json.src.theme_json) wp_enqueue_style(wp, 'classic-theme-styles');
	// @ports wp-includes/script-loader.php wp_enqueue_global_styles 7.2 (a classic theme: a placeholder in the head; in a REST request,
	// no assets on demand: the global styles themselves, here)
	if (wp.globals.late_styles) inline_style(wp, 'wp-global-styles-placeholder', ':root { --wp-internal-comment: "Placeholder for wp_hoist_late_printed_styles() to replace with the global-styles printed at wp_footer." }');
	if (wp.globals.rest_page) enqueue_classic_global_styles(wp);
	admin_bar_styles(wp);
}

// The wp_footer callbacks at priority 1 of a classic theme page: the global styles and the block supports' styles,
// now that the page's blocks are known, and the late styles that are small enough print inline.
async function classic_theme_footer_styles(wp: WP) {
	// @ports wp-includes/script-loader.php wp_enqueue_global_styles 7.2 (a classic theme, in the footer: no Additional CSS,
	// wp_custom_css_cb prints it)
	if (!wp.globals.rest_page) enqueue_classic_global_styles(wp);
	// @ports wp-includes/script-loader.php wp_enqueue_stored_styles 7.2
	const supports = wp_style_engine_get_stylesheet_from_context(wp, 'block-supports');
	if (supports) inline_style(wp, 'core-block-supports', supports);
	await wp_maybe_inline_styles(wp);
}

// wp_enqueue_global_styles(): a classic theme's global styles (no block nodes; each block's as its own inline style).
function enqueue_classic_global_styles(wp: WP) {
	const stylesheet = wp_get_global_stylesheet(wp, [], { skip_block_nodes: true }) + wp_get_global_stylesheet(wp, ['custom-css']);
	if (stylesheet) {
		inline_style(wp, 'global-styles', stylesheet);
		wp_add_global_styles_for_blocks(wp);
	}
}

const BLOCK_TYPES = (front as unknown as { block_types: Record<string, { style_handles: string[] }> }).block_types;

// @ports wp-includes/script-loader.php wp_hoist_late_printed_styles 7.2 (the capture, at wp_print_footer_scripts)
// What the footer would print of styles, kept for the head: core block styles, other block styles, the global styles,
// the rest.
function capture_late_styles(wp: WP, late: NonNullable<WP['globals']['late_styles']>) {
	const queue = wp.assets.styles.queue;
	const handles = (core: boolean) => Object.entries(BLOCK_TYPES).filter(([name]) => name.startsWith('core/') === core).flatMap(([, t]) => t.style_handles).filter(h => queue.includes(h));
	late.core = print_styles(wp, handles(true));
	late.other = print_styles(wp, handles(false));
	if (queue.includes('global-styles')) late.global = print_styles(wp, ['global-styles']);
	late.late = print_late_styles(wp);
}

// @ports wp-includes/script-loader.php wp_hoist_late_printed_styles 7.2 (the wp_template_enhancement_output_buffer filter)
// The captured styles go up into the head: the block styles right after wp-block-library (its placeholder comment
// taken out, and the tag dropped when nothing is left), the global styles where their placeholder was, the rest
// before </head>.
function hoist_late_printed_styles(wp: WP, page: string, late: NonNullable<WP['globals']['late_styles']>): string {
	const head_end = page.indexOf('</head>');
	if (head_end < 0) return page;
	let head = page.slice(0, head_end);
	const element = (id: string) => {
		const start = head.indexOf(`<style id="${id}">`);
		return start < 0 ? null : { start, end: head.indexOf('</style>', start) + 8 };
	};
	const global = element('wp-global-styles-placeholder-inline-css');
	if (global) { head = head.slice(0, global.start) + late.global + head.slice(global.end); late.global = ''; }
	const library = element('wp-block-library-inline-css');
	if (library) {
		const open = '<style id="wp-block-library-inline-css">';
		let css = head.slice(library.start + open.length, library.end - 8);
		const at = css.indexOf(late.placeholder);
		let extra = '';
		if (at >= 0) {
			extra = css.slice(at + late.placeholder.length);
			css = css.slice(0, at);
			const src = extra_of(wp, 'styles', 'wp-block-library').inlined_src;
			if (css.trim() !== '' && src) css += `\n/*# sourceURL=${src} */\n`;
		}
		let after = late.core;
		late.core = '';
		if (!/^\s*(\/\*# sourceURL=\S+? \*\/\s*)?$/s.test(extra)) after += `<style id="wp-block-library-inline-css-extra">${extra}</style>\n`;
		const tag = css.trim() === '' ? '' : open + css + '</style>';
		head = head.slice(0, library.start) + tag + (after ? '\n' + after : '') + head.slice(library.end);
	}
	const blocks = element('wp-block-styles-placeholder-inline-css');
	if (blocks) { head = head.slice(0, blocks.start) + (late.other ? '\n' + late.other : '') + head.slice(blocks.end); late.other = ''; }
	const remaining = late.core + late.other + late.global + late.late;
	if (remaining) head += remaining + '\n';
	return head + page.slice(head_end);
}

// @ports wp-includes/admin-bar.php is_admin_bar_showing 7.2 (logged in, and the user's "Show Toolbar when viewing site"; then the
// show_admin_bar filter)
async function is_admin_bar_showing(wp: WP): Promise<boolean> {
	if (!wp.user || wp.customize?.channel) return false; // hidden in the Customizer's preview frame (show_admin_bar( false ))
	return apply_filters(wp, 'show_admin_bar', String((await get_user_meta(wp.db, wp.user.ID, 'show_admin_bar_front')) ?? 'true') !== 'false');
}
const pending_comments = async (wp: WP) => (await wp.db.prepare("SELECT COUNT(*) n FROM wp_comments WHERE comment_approved = '0'").first<{ n: number }>())?.n ?? 0;

// @ports wp-includes/media.php wp_enqueue_img_auto_sizes_contain_css_fix 7.2
async function wp_enqueue_img_auto_sizes_contain_css_fix(wp: WP) {
	if (!(await apply_filters(wp, 'wp_img_tag_add_auto_sizes', true))) return;
	wp_register(wp, 'styles', 'wp-img-auto-sizes-contain', [false, [], false, 'all', {}]);
	wp_add_inline_style(wp, 'wp-img-auto-sizes-contain', 'img:is([sizes=auto i],[sizes^="auto," i]){contain-intrinsic-size:3000px 1500px}');
	wp.assets.styles.queue.unshift('wp-img-auto-sizes-contain');
}

const query_of = (wp: WP) => wp.globals.wp_query!;
const block = (wp: WP) => wp_is_block_theme(wp);

// default-filters.php (and what a block template adds): the wp_head callbacks, by priority.
// @ports wp-includes/block-template.php _block_template_viewport_meta_tag 7.2
add_action('wp_head', '_block_template_viewport_meta_tag', wp => (block(wp) ? '<meta name="viewport" content="width=device-width, initial-scale=1" />\n' : ''), 0);
add_action('wp_head', 'wp_enqueue_img_auto_sizes_contain_css_fix', async wp => { await wp_enqueue_img_auto_sizes_contain_css_fix(wp); }, 0);
// print_emoji_styles is no longer printed on wp_print_styles: wp_enqueue_emoji_styles enqueues them instead, unless a
// theme unhooked it (the hook stays only for that check).
add_action('wp_print_styles', 'print_emoji_styles', () => '', 10);
// @ports wp-includes/general-template.php _wp_render_title_tag 7.2 (a classic theme with title-tag support)
add_action('wp_head', '_wp_render_title_tag', async wp => (!block(wp) && current_theme_supports(wp, 'title-tag') ? `<title>${await wp_get_document_title(wp, query_of(wp))}</title>\n` : ''), 1);
add_action('wp_head', 'wp_enqueue_scripts', wp => do_action(wp, 'wp_enqueue_scripts'), 1);
add_action('wp_head', 'wp_robots', wp => wp_robots(wp, query_of(wp), is_customize_preview(wp)), 1);
// @ports wp-includes/functions.php wp_post_preview_js 7.2
add_action('wp_head', 'wp_post_preview_js', wp => (query_of(wp).is_preview && wp.globals.post ? `<script>\n\t( function() {\n\t\tvar query = document.location.search;\n\n\t\tif ( query && query.indexOf( 'preview=true' ) !== -1 ) {\n\t\t\twindow.name = 'wp-preview-${wp.globals.post.ID}';\n\t\t}\n\n\t\tif ( window.addEventListener ) {\n\t\t\twindow.addEventListener( 'pagehide', function() { window.name = ''; } );\n\t\t}\n\t}());\n\t//# sourceURL=wp_post_preview_js\t\n</script>\n` : ''), 1);
// @ports wp-includes/block-template.php _block_template_render_title_tag 7.2 (a block template's title tag, after the priority-1 callbacks above)
add_action('wp_head', '_block_template_render_title_tag', async wp => (block(wp) ? `<title>${await wp_get_document_title(wp, query_of(wp))}</title>\n` : ''), 1);
add_action('wp_head', 'wp_maybe_inline_styles', async wp => { await wp_maybe_inline_styles(wp); }, 1);
// @ports wp-includes/general-template.php wp_resource_hints 7.2 (wp_head 2: dns-prefetch for the other hosts of what is queued
// so far; no wp_resource_hints filters)
add_action('wp_head', 'wp_resource_hints', wp => wp_dependencies_unique_hosts(wp).map(host => `<link rel='dns-prefetch' href='//${host}' />\n`).join(''), 2);
add_action('wp_head', 'feed_links', wp => feed_links(wp), 2);
// @ports wp-includes/formatting.php print_emoji_detection_script 7.2 (the loader prints in the footer; a theme can take it out)
add_action('wp_head', 'print_emoji_detection_script', wp => { wp.globals.emoji_detection = true; }, 7);
add_action('wp_head', 'feed_links_extra', wp => feed_links_extra(wp, query_of(wp)), 3);
add_action('wp_head', 'wp_oembed_add_discovery_links', wp => wp_oembed_add_discovery_links(wp, query_of(wp)), 4);
// @ports wp-includes/functions.wp-styles.php wp_print_styles 7.2 (do_action( 'wp_print_styles' ), then the queue)
add_action('wp_head', 'wp_print_styles', async wp => await do_action(wp, 'wp_print_styles') + print_admin_styles(wp), 8);
// @ports wp-includes/script-loader.php wp_print_head_scripts 7.2 (wp_print_scripts fires first: themes move scripts there)
add_action('wp_head', 'wp_print_head_scripts', async wp => (did_action(wp, 'wp_print_scripts') ? '' : await do_action(wp, 'wp_print_scripts')) + print_head_scripts(wp), 9);
add_action('wp_head', 'rest_output_link_wp_head', wp => rest_output_link_wp_head(wp, query_of(wp)), 10);
add_action('wp_head', 'rsd_link', wp => rsd_link(wp), 10);
add_action('wp_head', 'wp_generator', () => wp_generator(), 10);
add_action('wp_head', 'rel_canonical', wp => rel_canonical_and_shortlink(wp, query_of(wp)), 10);
// WP_Script_Modules::add_hooks: a block theme prints its script modules in the head, a classic one in the footer.
add_action('wp_head', 'WP_Script_Modules::print_import_map', wp => (block(wp) ? print_import_map(wp) + print_enqueued_script_modules(wp, 'head') + print_script_module_preloads(wp) : ''), 10);
// @ports wp-includes/theme.php _custom_header_background_just_in_time 7.2 (wp_loaded: a theme with custom-background
// gets its wp_head callback)
add_late_action('wp_head', '_custom_background_cb', wp => (current_theme_supports(wp, 'custom-background') ? _custom_background_cb(wp) : ''));
add_late_action('wp_head', 'WP_Customize_Manager::customize_preview_head', wp => (is_customize_preview(wp) ? customize_preview_head(wp) : ''));
add_action('wp_head', 'wp_print_font_faces', wp => wp_print_font_faces(get_fonts_from_theme_json(wp_get_global_settings(wp), `${wp.siteurl}/wp-content/themes/${wp.theme_json.src.slug}`)), 50);
add_action('wp_head', 'wp_site_icon', wp => wp_site_icon(wp, is_customize_preview(wp)), 99);
// (a block theme has it unhooked: wp_enqueue_global_styles prints the Additional CSS)
add_action('wp_head', 'wp_custom_css_cb', wp => (block(wp) ? '' : wp_custom_css_cb(wp, is_customize_preview(wp))), 101);
// @ports wp-includes/class-wp-customize-widgets.php WP_Customize_Widgets::print_preview_css 7.2 (customize_preview_init,
// a theme with widgets)
add_late_action('wp_print_styles', 'WP_Customize_Widgets::print_preview_css', wp => (is_customize_preview(wp) && current_theme_supports(wp, 'widgets')
	? '\t\t<style>\n\t\t.widget-customizer-highlighted-widget {\n\t\t\toutline: none;\n\t\t\t-webkit-box-shadow: 0 0 2px rgba(30, 140, 190, 0.8);\n\t\t\tbox-shadow: 0 0 2px rgba(30, 140, 190, 0.8);\n\t\t\tposition: relative;\n\t\t\tz-index: 1;\n\t\t}\n\t\t</style>\n\t\t' : ''), 1);

// @ports wp-includes/admin-bar.php wp_admin_bar_render 7.2 (wp_body_open at priority 0, on a classic theme's page; a block
// theme's template prints it itself)
// It prints once: also on wp_footer (1000), for a page whose wp_body_open has none (its static $rendered).
const admin_bar_rendered = new WeakSet<WP>();
const render_admin_bar = async (wp: WP, in_footer: boolean) => {
	if (block(wp) || !wp.globals.admin_bar || admin_bar_rendered.has(wp)) return '';
	if (in_footer && !did_action(wp, 'wp_body_open')) throw new Error('The toolbar of a theme without wp_body_open (the link to it) is not ported yet.');
	admin_bar_rendered.add(wp);
	return wp_admin_bar_render(wp, await pending_comments(wp), undefined, { queried_object: await get_queried_object(wp, query_of(wp)), template_id: wp.globals.template_id, in_footer });
};
add_action('wp_body_open', 'wp_admin_bar_render', (wp: WP) => render_admin_bar(wp, false), 0);
add_action('wp_footer', 'wp_admin_bar_render', (wp: WP) => render_admin_bar(wp, true), 1000);

// The wp_footer callbacks, by priority.
add_action('wp_footer', 'wp_enqueue_global_styles', async wp => { if (!block(wp)) await classic_theme_footer_styles(wp); }, 1);
add_late_action('wp_footer', 'WP_Customize_Nav_Menus::export_preview_data', wp => (is_customize_preview(wp) ? customize_preview_footer_early(wp) : ''), 1);
// @ports wp-includes/speculative-loading.php wp_print_speculation_rules 7.2 (visitors only: wp_get_speculation_rules_configuration)
// The rules leave out the theme's folder: the dumped theme's, swapped for the active one's.
add_action('wp_footer', 'wp_print_speculation_rules', wp => {
	if (wp.user) return '';
	const rules = JSON.stringify(F.speculation_rules).replaceAll(`/wp-content/themes/${F.theme}/*`, `/wp-content/themes/${wp.theme_json.src.slug}/*`);
	return `<script type="speculationrules">\n${rules.replace(/</g, '\\u003C').replace(/>/g, '\\u003E')}\n</script>\n`;
}, 10);
add_action('wp_footer', 'WP_Script_Modules::print_enqueued_script_modules', wp => (block(wp) ? print_enqueued_script_modules(wp, 'footer') : print_import_map(wp) + print_enqueued_script_modules(wp, 'all') + print_script_module_preloads(wp)), 10);
add_action('wp_footer', 'wp_print_footer_scripts', async wp => {
	if (wp.globals.late_styles) capture_late_styles(wp, wp.globals.late_styles);
	return await do_action(wp, 'wp_print_footer_scripts') + (wp.globals.emoji_detection ? await print_emoji_detection_script(wp) : '');
}, 20);
// @ports wp-includes/script-loader.php _wp_footer_scripts 7.2 (the late styles are all moved to the head)
add_action('wp_print_footer_scripts', '_wp_footer_scripts', wp => print_footer_scripts(wp), 10);
add_late_action('wp_footer', 'WP_Customize_Manager::customize_preview_settings', wp => (is_customize_preview(wp) ? customize_preview_footer_late(wp) : ''), 20);

// @ports wp-includes/general-template.php wp_head 7.2
export const wp_head = (wp: WP) => do_action(wp, 'wp_head');
// @ports wp-includes/general-template.php wp_footer 7.2
export const wp_footer = (wp: WP) => do_action(wp, 'wp_footer');

// @ports wp-includes/template-canvas.php 7.2
export async function template_canvas(wp: WP): Promise<Response> {
	const refused = await customize_preview_setup(wp);
	if (refused) return refused;
	const { query, status } = await wp_main(wp);
	await do_action(wp, 'wp'); // the end of WP::main
	// @ports wp-includes/template-loader.php template_redirect 7.2 (redirect_canonical)
	const canonical = await redirect_canonical(wp, query, wp.url.href);
	if (canonical) return new Response(null, { status: 301, headers: { 'X-Redirect-By': 'WordPress', Location: canonical, 'Content-Type': 'text/html; charset=UTF-8' } });
	// template_redirect: WP_Customize_Selective_Refresh::handle_render_partials_request answers instead of the page.
	if (wp.customize?.partials !== null && wp.customize?.partials !== undefined) return customize_render_partials(wp);
	wp_register_front_end_assets(wp);
	enqueue_block_styles_assets(wp);
	wp.globals.admin_bar = await is_admin_bar_showing(wp);
	// @ports wp-includes/admin-bar.php _wp_admin_bar_init 7.2 (template_redirect: the toolbar's script and style come first)
	if (wp.globals.admin_bar) { wp_enqueue_script(wp, 'admin-bar'); wp_enqueue_style(wp, 'admin-bar'); }
	if (is_customize_preview(wp)) await customize_preview_enqueue(wp);
	await template_loader(wp, query);
	// @ports wp-includes/template-loader.php 7.2 (the template_include filter: a classic theme's PHP template)
	if (!wp_is_block_theme(wp)) wp.globals.classic_template = await apply_filters(wp, 'template_include', wp.globals.classic_template);
	const headers = new Headers({ 'Content-Type': 'text/html; charset=UTF-8', Link: `<${wp.siteurl}/wp-json/>; rel="https://api.w.org/"` });
	if (wp.user || is_customize_preview(wp)) for (const [k, v] of Object.entries(nocache_headers)) headers.set(k, v);
	if (is_customize_preview(wp)) for (const [k, v] of Object.entries(customize_preview_headers)) headers.set(k, v);
	// A classic theme: its template prints the whole page (template-loader.php includes it).
	if (!wp_is_block_theme(wp)) {
		const template = theme_template(wp, wp.globals.classic_template);
		if (!template) return wp_die(html`The theme's ${wp.globals.classic_template || 'template'} is not ported yet.`, 'Not ported yet', 501);
		// @ports wp-includes/script-loader.php wp_load_classic_theme_block_styles_on_demand 7.2 (the output buffer is on)
		// @ports wp-includes/script-loader.php wp_hoist_late_printed_styles 7.2 (the placeholder after wp-block-library's CSS)
		const placeholder = `/*wp_block_styles_on_demand_placeholder:${Date.now().toString(16)}${Math.floor(Math.random() * 0xfffff).toString(16).padStart(5, '0')}*/`;
		wp.globals.late_styles = { placeholder, core: '', other: '', global: '', late: '' };
		wp_add_inline_style(wp, 'wp-block-library', placeholder);
		let page = await template(wp);
		page = hoist_late_printed_styles(wp, page, wp.globals.late_styles);
		await do_action(wp, 'shutdown'); // (PHP's shutdown, once the page is made)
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

// @ports wp-includes/rest-api/endpoints/class-wp-rest-widget-types-controller.php WP_REST_Widget_Types_Controller::render_legacy_widget_preview_iframe 7.2
// The Legacy Widget block's preview in the block widget editor: a page of the public site's head and footer (a REST request's:
// no query run, no toolbar) around the widget (the core/legacy-widget block for its type and instance).
export async function render_legacy_widget_preview_iframe(wp: WP, id_base: string, instance: unknown): Promise<string> {
	const { empty_wp_query } = await import('./class-wp-query');
	const { get_body_class } = await import('./general-template');
	const { render_block_core_legacy_widget } = await import('./blocks/legacy-widget');
	// (the block widget editor, which asks for it, exists for a classic theme only: no Widgets screen with a block theme)
	if (block(wp)) throw new Error("The Legacy Widget block's preview with a block theme (its head in a REST request) is not ported yet.");
	wp.globals.wp_query ??= empty_wp_query();
	wp.globals.rest_page = true;
	wp_register_front_end_assets(wp);
	enqueue_block_styles_assets(wp);
	const head = await wp_head(wp);
	const body_class = (await get_body_class(wp, wp.globals.wp_query, false)).join(' ');
	const widget = await render_block_core_legacy_widget(wp, { idBase: id_base, instance: instance as never });
	const footer = await wp_footer(wp);
	return `\t\t<!doctype html>
		<html lang="en-US">
		<head>
			<meta charset="UTF-8" />
			<meta name="viewport" content="width=device-width, initial-scale=1" />
			<link rel="profile" href="https://gmpg.org/xfn/11" />
			${head}			<style>
				/* Reset theme styles */
				html, body, #page, #content {
					padding: 0 !important;
					margin: 0 !important;
				}
			</style>
		</head>
		<body class="${body_class}">
		<div id="page" class="site">
			<div id="content" class="site-content">
				${widget}			</div><!-- #content -->
		</div><!-- #page -->
		${footer}		</body>
		</html>
		`;
}
