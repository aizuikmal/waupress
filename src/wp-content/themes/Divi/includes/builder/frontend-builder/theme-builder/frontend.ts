// ← wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php: the Theme Builder's templates on the site.
// A template's header and footer layouts replace the theme's header.php and footer.php: those still run (their output
// discarded, wp_head / wp_footer skipped), then frontend-header-template.php / frontend-footer-template.php print the page's
// head and the layouts, rendered through the builder in et-l--header / et-l--footer wrappers inside one #et-boc. A body layout
// replaces the theme's template (frontend-body-template.php), its Post Content module printing the post. Ported: the header and
// footer layouts (10h7a); the Visual Builder inside the Theme Builder (?et_tb=1) on a header layout, through
// frontend-body-template.php with no body layout (10h7b); body layouts, the layouts' module styles and custom CSS, body and
// footer layouts in the Theme Builder's Visual Builder, the Visual Builder on a page with Theme Builder layouts (13h).
// No hooks when the module loads: et_theme_builder_frontend_hooks() adds them where theme-builder.php loads (functions.ts).
import type { WP } from '../../../../../../../wp-settings';
import type { Post } from '../../../../../../../wp-includes/class-wp-query';
import { add_action, add_filter, do_action, remove_action, restore_hook, unset_hook } from '../../../../../../../wp-includes/plugin';
import { get_post, get_post_meta } from '../../../../../../../wp-includes/post';
import { THEME } from '../../../../theme';
import { register_theme_templates } from '../../../../../index';
import {
	ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE, ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE, ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE, ET_THEME_BUILDER_TEMPLATE_POST_TYPE,
	et_theme_builder_get_template_layouts, et_theme_builder_is_layout_post_type, et_theme_builder_overrides_layout, type TemplateLayouts,
} from './theme-builder';

type LayoutType = typeof ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE | typeof ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE | typeof ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE;

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_add_body_classes 4.27.6
// (the backend builder's frame is not ported: et_builder_bfb_enabled() is false)
async function et_theme_builder_frontend_add_body_classes(wp: WP, classes: string[]): Promise<string[]> {
	const layouts = await et_theme_builder_get_template_layouts(wp);
	if (!layouts) return classes;
	classes = [...classes, 'et-tb-has-template'];
	for (const [type, area] of [[ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE, 'header'], [ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE, 'body'], [ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE, 'footer']] as const) {
		if (!layouts[type].override) continue;
		classes.push(`et-tb-has-${area}`);
		if (!layouts[type].enabled) classes.push(`et-tb-${area}-disabled`);
	}
	return classes;
}

// What et_theme_builder_frontend_override_template() decided for this request: the header and footer partials replaced.
const overridden = new WeakSet<WP>();

// The body template's name among the theme's templates (ET_THEME_BUILDER_DIR . 'frontend-body-template.php').
const BODY_TEMPLATE = 'includes/builder/frontend-builder/theme-builder/frontend-body-template.php';

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_override_template 4.27.6
// (Divi is the theme)
async function et_theme_builder_frontend_override_template(wp: WP, template: string): Promise<string> {
	const layouts = await et_theme_builder_get_template_layouts(wp);
	const override_header = await et_theme_builder_overrides_layout(wp, ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE);
	const override_body = await et_theme_builder_overrides_layout(wp, ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE);
	const override_footer = await et_theme_builder_overrides_layout(wp, ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE);
	const is_visual_builder = wp.url.searchParams.has('et_fb');
	// (imported here: frontend-builder/ loads after this file, so a static import would move other modules' callbacks)
	const { et_builder_tb_enabled, et_core_is_fb_enabled } = await import('../init');
	const is_theme_builder = await et_builder_tb_enabled(wp);
	if ((override_header || override_body || override_footer) && await et_core_is_fb_enabled(wp)) {
		// When cached assets/definitions do not exist, a VB/BFB page will generate them inline (here, before the early
		// the_content() calls).
		const { et_fb_get_dynamic_asset } = await import('../assets');
		const post_type = wp.globals.post?.post_type ?? 'post'; // get_post_type()
		await et_fb_get_dynamic_asset(wp, 'helpers', post_type);
		await et_fb_get_dynamic_asset(wp, 'definitions', post_type);
	}
	if (override_header || override_footer) {
		// wp-version >= 5.2
		remove_action(wp, 'wp_body_open', 'wp_admin_bar_render', 0);
		overridden.add(wp); // add_action( 'get_header' / 'get_footer', … ): et_theme_builder_frontend_hooks() checks this
	}
	await et_theme_builder_frontend_enqueue_styles(wp, layouts);
	if (override_body) {
		const { et_pb_is_allowed } = await import('../../core');
		if (is_theme_builder || !is_visual_builder || !layouts![ET_THEME_BUILDER_TEMPLATE_POST_TYPE] || !(await et_pb_is_allowed(wp, 'theme_builder'))) return BODY_TEMPLATE;
		if (!wp.globals.wp_query?.is_home) {
			const { locate_template } = await import('../../../../../index');
			return locate_template(wp, ['page.php']); // $page_template
		}
	}
	return template;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend-body-template.php 4.27.6
async function frontend_body_template(wp: WP): Promise<string> {
	const layouts = (await et_theme_builder_get_template_layouts(wp))!;
	const { get_header, get_footer } = await import('../../../../../index');
	let out = await get_header(wp);
	out += '\n\n';
	const body = layouts[ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE];
	out += await et_theme_builder_frontend_render_body(wp, body.id, body.enabled, layouts[ET_THEME_BUILDER_TEMPLATE_POST_TYPE]);
	out += '\n\n';
	return out + await get_footer(wp);
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_render_body 4.27.6
async function et_theme_builder_frontend_render_body(wp: WP, layout_id: number, layout_enabled: boolean, template_id: number | false): Promise<string> {
	let out = await do_action(wp, 'et_theme_builder_template_before_body', layout_id, layout_enabled, template_id);
	if (layout_enabled) out += await et_theme_builder_frontend_render_layout(wp, ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE, layout_id);
	out += await do_action(wp, 'et_theme_builder_template_after_body', layout_id, layout_enabled, template_id);
	return out;
}

// The post the main query is on, while a layout replaces it as the global post (ET_Post_Stack::get_main_post()).
const main_posts = new WeakMap<WP, Post | null>();
const prevent_recursion = new WeakSet<WP>(); // the function's static $__prevent_recursion

// framework.php's ET_BUILDER_PLACEHOLDER_LANDSCAPE_IMAGE_DATA (an SVG, as a data URI)
const ET_BUILDER_PLACEHOLDER_LANDSCAPE_IMAGE_DATA = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTA4MCIgaGVpZ2h0PSI1NDAiIHZpZXdCb3g9IjAgMCAxMDgwIDU0MCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KICAgIDxnIGZpbGw9Im5vbmUiIGZpbGwtcnVsZT0iZXZlbm9kZCI+CiAgICAgICAgPHBhdGggZmlsbD0iI0VCRUJFQiIgZD0iTTAgMGgxMDgwdjU0MEgweiIvPgogICAgICAgIDxwYXRoIGQ9Ik00NDUuNjQ5IDU0MGgtOTguOTk1TDE0NC42NDkgMzM3Ljk5NSAwIDQ4Mi42NDR2LTk4Ljk5NWwxMTYuMzY1LTExNi4zNjVjMTUuNjItMTUuNjIgNDAuOTQ3LTE1LjYyIDU2LjU2OCAwTDQ0NS42NSA1NDB6IiBmaWxsLW9wYWNpdHk9Ii4xIiBmaWxsPSIjMDAwIiBmaWxsLXJ1bGU9Im5vbnplcm8iLz4KICAgICAgICA8Y2lyY2xlIGZpbGwtb3BhY2l0eT0iLjA1IiBmaWxsPSIjMDAwIiBjeD0iMzMxIiBjeT0iMTQ4IiByPSI3MCIvPgogICAgICAgIDxwYXRoIGQ9Ik0xMDgwIDM3OXYxMTMuMTM3TDcyOC4xNjIgMTQwLjMgMzI4LjQ2MiA1NDBIMjE1LjMyNEw2OTkuODc4IDU1LjQ0NmMxNS42Mi0xNS42MiA0MC45NDgtMTUuNjIgNTYuNTY4IDBMMTA4MCAzNzl6IiBmaWxsLW9wYWNpdHk9Ii4yIiBmaWxsPSIjMDAwIiBmaWxsLXJ1bGU9Im5vbnplcm8iLz4KICAgIDwvZz4KPC9zdmc+Cg==';
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_get_post_content_placeholder 4.27.6
const et_theme_builder_get_post_content_placeholder = () => `<div class="et_pb_section"><div class="et_pb_row"><div class="et_pb_column et_pb_column_4_4">
	<h1>Post Content Heading 1</h1>
	<p>Post Content Paragraph Text. Lorem ipsum dolor sit amet, <a href="#">consectetur adipiscing elit</a>. Ut vitae congue libero, nec finibus purus. Vestibulum egestas orci vel ornare venenatis. Sed et ultricies turpis. Donec sit amet rhoncus erat. Phasellus volutpat vitae mi eu aliquam.</p>
	<h2>Post Content Heading 2</h2>
	<p>Curabitur a commodo sapien, at pellentesque velit. Vestibulum ornare vulputate. Mauris tempus massa orci, vitae lacinia tortor maximus sit amet. In hac habitasse platea dictumst. Praesent id tincidunt dolor. Morbi gravida sapien convallis sapien tempus consequat. </p>
	<h3>Post Content Heading 3</h3>
	<blockquote>
	<p>Post Content Block Quote. Vehicula velit ut felis semper, non convallis dolor fermentum. Sed sapien nisl, tempus ut semper sed, congue quis leo. Integer nec suscipit lacus. Duis luctus eros dui, nec finibus lectus tempor nec. Pellentesque at tincidunt turpis.</p>
	</blockquote>
	<img src="`
	+ ET_BUILDER_PLACEHOLDER_LANDSCAPE_IMAGE_DATA + `" alt="" />
	<h4>Post Content Heading 4</h4>
	<ul>
	<li>Vestibulum posuere</li>
	<li>Mi interdum nunc dignissim auctor</li>
	<li>Cras non dignissim quam, at volutpat massa</li>
	</ul>
	<h5>Post Content Heading 5</h5>
	<ol>
	<li>Ut mattis orci in scelerisque tempus</li>
	<li>Velit urna sagittis arcu</li>
	<li>Mon ultrices risus lectus non nisl</li>
	</ol>
	<h6>Post Content Heading 6</h6>
	<p>posuere nec lectus sit amet, pulvinar dapibus sapien. Donec placerat erat ac fermentum accumsan. Nunc in scelerisque dui. Etiam vitae purus velit. Proin dictum auctor mi, eu congue odio tempus et. Curabitur ac semper ligula. Praesent purus ligula, ultricies vel porta ac, elementum et lacus. Nullam vitae augue aliquet, condimentum est ut, vehicula sapien. Donec euismod, sem et elementum finibus, lacus mauris pulvinar enim, nec faucibus sapien neque quis sem. Vivamus suscipit tortor eget felis porttitor volutpat. Lorem ipsum dolor sit amet, consectetur adipiscing elit. </p>
	</div></div></div>`;

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_render_post_content 4.27.6
// (in the Theme Builder's template preview: the placeholder content)
export async function et_theme_builder_frontend_render_post_content(wp: WP): Promise<string> {
	const { get_theme_builder_layout_type, begin_theme_builder_layout, end_theme_builder_layout } = await import('../../class-et-builder-element');
	const { is_et_theme_builder_template_preview } = await import('./local-library');
	if (is_et_theme_builder_template_preview(wp)) return et_theme_builder_get_post_content_placeholder();
	// Prevent usage on non-body layouts.
	if (get_theme_builder_layout_type(wp) !== ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE) return '';
	// Do not output anything on non-singular pages.
	if (!wp.globals.wp_query?.is_singular) return '';
	// Bail if there is no current post.
	const main_query_post = main_posts.get(wp) ?? null;
	if (!main_query_post) return '';
	// Failsafe just in case.
	if (prevent_recursion.has(wp)) return '';
	prevent_recursion.add(wp);
	const layout = wp.globals.post;
	await decide_wrap_selectors(wp, main_query_post.ID, main_query_post.post_type);
	wp.globals.post = main_query_post; // ET_Post_Stack::replace()
	begin_theme_builder_layout(wp, main_query_post.ID, main_query_post.post_type);
	let html: string;
	try {
		const { the_content } = await import('../../../../../../../wp-includes/post-template');
		html = await do_action(wp, 'loop_start', wp.globals.wp_query);
		html += await the_content(wp, main_query_post);
		html += await do_action(wp, 'loop_end', wp.globals.wp_query);
	} finally {
		end_theme_builder_layout(wp);
		wp.globals.post = layout; // ET_Post_Stack::restore()
		prevent_recursion.delete(wp);
	}
	return html;
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_maybe_wrap_css_selectors 4.27.6 (whether the styles of a layout
// rendering are wrapped, decided once per layout id before it renders: the main post's builder content of a custom post type, or
// without a main post (the 404) the layout's own; not the builder plugin, no custom post type archives, no Divi Layout block)
async function decide_wrap_selectors(wp: WP, layout_id: number, post_type: string) {
	const { builder_state } = await import('../../class-et-builder-element');
	const s = builder_state(wp);
	if (s.wrap_selectors.has(layout_id)) return;
	let wrap_post_id = layout_id;
	if (et_theme_builder_is_layout_post_type(post_type)) {
		const main_post_id = main_posts.get(wp)?.ID ?? 0; // ET_Post_Stack::get_main_post_id()
		if (main_post_id) wrap_post_id = main_post_id;
	}
	const { et_builder_post_is_of_custom_post_type, et_pb_is_pagebuilder_used } = await import('../../core');
	s.wrap_selectors.set(layout_id, await et_pb_is_pagebuilder_used(wp, wrap_post_id) && await et_builder_post_is_of_custom_post_type(wp, wrap_post_id));
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_enqueue_styles 4.27.6
// (off a singular page each overriding layout's styles manager is made here, early: PageResource.ts makes them, in the head, from
// layout_styles_managers)
async function et_theme_builder_frontend_enqueue_styles(wp: WP, layouts: TemplateLayouts | null) {
	if (!layouts) return;
	const { et_core_is_fb_enabled } = await import('../init');
	if (wp.globals.wp_query?.is_singular || await et_core_is_fb_enabled(wp)) return;
	const ids = ([ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE, ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE, ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE] as LayoutType[])
		.filter(type => layouts[type].override).map(type => layouts[type].id);
	layout_styles_managers.set(wp, ids);
}
// The layouts whose styles managers et_theme_builder_frontend_enqueue_styles() made on this request (PageResource.ts prints them).
export const layout_styles_managers = new WeakMap<WP, number[]>();

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_extract_head 4.27.6
const et_theme_builder_extract_head = (html: string) => /^[\s\S]*?<head[\s\S]*?>([\s\S]*?)<\/head>[\s\S]*$/i.exec(html)?.[1]?.trim() ?? '';

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_override_partial 4.27.6
// The theme's partial runs with the action's callbacks skipped, its output discarded (locate_template( …, true, true ): a later
// get_header() does not load it again); then the Theme Builder's template prints instead.
async function et_theme_builder_frontend_override_partial(wp: WP, partial: 'header' | 'footer', name: string, action: 'wp_head' | 'wp_footer'): Promise<string> {
	const templates = [...(name !== '' ? [`${partial}-${name}.php`] : []), `${partial}.php`];
	const { locate_and_load } = await import('../../../../../index'); // (the themes' registry)
	unset_hook(wp, action);
	let html: string;
	try {
		html = await locate_and_load(wp, templates, true);
	} finally {
		restore_hook(wp, action);
	}
	if (partial === 'header') return frontend_header_template(wp, et_theme_builder_extract_head(html));
	return frontend_footer_template(wp);
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend-header-template.php 4.27.6
async function frontend_header_template(wp: WP, tb_theme_head: string): Promise<string> {
	const layouts = (await et_theme_builder_get_template_layouts(wp))!;
	const { get_body_class } = await import('../../../../../../../wp-includes/general-template');
	const { wp_head } = await import('../../../../../../../wp-includes/template-canvas');
	let out = `<!DOCTYPE html>\n<html lang="en-US">\n<head>\n\t${tb_theme_head}\n\n\t${await do_action(wp, 'et_theme_builder_template_head')}\n\n\t${await wp_head(wp)}</head>\n`;
	out += `<body class="${(await get_body_class(wp, wp.globals.wp_query!, wp.globals.admin_bar)).join(' ')}">\n\t`;
	out += await do_action(wp, 'wp_body_open'); // wp_body_open()
	out += '\n\t';
	const header = layouts[ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE];
	out += await et_theme_builder_frontend_render_header(wp, header.id, header.enabled, layouts[ET_THEME_BUILDER_TEMPLATE_POST_TYPE]);
	return out + '\n';
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend-footer-template.php 4.27.6
async function frontend_footer_template(wp: WP): Promise<string> {
	const layouts = (await et_theme_builder_get_template_layouts(wp))!;
	const { wp_footer } = await import('../../../../../../../wp-includes/template-canvas');
	const { et_get_option } = await import('../../../../epanel/custom_functions');
	const { et_core_is_fb_enabled } = await import('../init');
	const footer = layouts[ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE];
	let out = '\t' + await et_theme_builder_frontend_render_footer(wp, footer.id, footer.enabled, layouts[ET_THEME_BUILDER_TEMPLATE_POST_TYPE]);
	// Hide the footer when we are editing a TB layout.
	if (await et_core_is_fb_enabled(wp) && et_theme_builder_is_layout_post_type(wp.globals.post?.post_type ?? '')) {
		out += '\n\n\t\t\t\t<div class="et-tb-fb-footer" style="display: none;">\n\t\t\t' + await wp_footer(wp) + '\t\t</div>\n\t\n\t';
	} else out += '\n\n\t\n\t\t' + await wp_footer(wp) + '\t\n\t';
	if ((await et_get_option(wp, 'divi_back_to_top', 'false')) === 'on') out += '\t\t<span class="et_pb_scroll_top et-pb-icon"></span>\n\t';
	return out + '</body>\n</html>\n';
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_filter_add_outer_content_wrap 4.27.6
async function et_theme_builder_frontend_filter_add_outer_content_wrap(wp: WP, wrap: boolean): Promise<boolean> {
	// Theme Builder layouts must not be individually wrapped as they are wrapped collectively.
	if (await et_theme_builder_overrides_layout(wp, ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE) || await et_theme_builder_overrides_layout(wp, ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE)) return false;
	return wrap;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_render_layout 4.27.6
// @ports wp-content/themes/Divi/includes/builder/post/PostStack.php ET_Post_Stack::replace 4.27.6 (the global post)
// @ports wp-content/themes/Divi/includes/builder/post/PostStack.php ET_Post_Stack::restore 4.27.6
// The layout's styles (its modules' and its custom CSS) go to the page's styles manager on a singular page, else to the layout's
// own (PageResource.ts), when its file is not there yet: the critical ones with the custom CSS, the others deferred.
async function et_theme_builder_frontend_render_layout(wp: WP, layout_type: LayoutType, layout_id: number): Promise<string> {
	if (layout_id <= 0) return '';
	const layout = await get_post(wp, layout_id);
	if (!layout || layout.post_type !== layout_type) return '';
	let out = et_theme_builder_frontend_render_common_wrappers(wp, layout_type, true);
	out += await do_action(wp, 'et_theme_builder_after_layout_opening_wrappers', layout_type, layout_id);
	const { begin_theme_builder_layout, end_theme_builder_layout, get_style } = await import('../../class-et-builder-element');
	const { et_builder_render_layout, et_pb_is_allowed } = await import('../../core');
	const { et_core_is_fb_enabled } = await import('../init');
	const { et_pb_get_page_custom_css, setup_advanced_styles_manager, styles_manager_set_data } = await import('../../../../core/components/PageResource');
	begin_theme_builder_layout(wp, layout.ID, layout.post_type);
	const main_post = wp.globals.post;
	if (!main_posts.has(wp)) main_posts.set(wp, main_post ?? null);
	await decide_wrap_selectors(wp, layout.ID, layout.post_type);
	wp.globals.post = layout as Post;
	try {
		// Do not pass header and footer content here if visual builder is loaded, they will be loaded inside the builder itself.
		const is_visual_builder = wp.url.searchParams.has('et_fb');
		const in_builder = is_visual_builder && (layout_type === ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE || layout_type === ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE) && await et_pb_is_allowed(wp, 'theme_builder');
		const post_content = in_builder ? '' : layout.post_content; // get_the_content()
		out += await et_builder_render_layout(wp, post_content);
		// Get dynamic content: on a taxonomy archive, a layout with some has its styles kept for post 0 (not ported yet).
		const has_dynamic_content = layout.post_content.includes('@ET-DC@');
		// Handle style output.
		const custom = async () => et_pb_get_page_custom_css(wp, layout.ID);
		if (await et_core_is_fb_enabled(wp)) {
			// The Visual Builder: the layout's own styles manager (unified-cpt-tb-for-<main post>-<layout>) gets its custom CSS and
			// styles, but it is made after the head printed its resources and is not moved to the footer: nothing of it is written
			// or printed (the app styles the layout itself).
		} else {
			let manager;
			if (wp.globals.wp_query?.is_singular) manager = await setup_advanced_styles_manager(wp, main_posts.get(wp)?.ID ?? 0);
			else if (wp.globals.wp_query?.is_tax && has_dynamic_content) throw new Error("BINA's dynamic content in a Theme Builder layout on a taxonomy archive is not ported yet.");
			else manager = await setup_advanced_styles_manager(wp, layout.ID);
			// Pass styles to page resource which will handle their output (Critical CSS on: the managers need it).
			if (!manager.exists[0]) {
				// (get_style( false, $id, true ) . get_style( true, $id, true ): no internal styles here)
				const critical = get_style(wp, true, layout.ID);
				const styles = get_style(wp, false, layout.ID);
				if (!critical) {
					// No critical styles defined, just enqueue everything as usual.
					const all = await custom() + styles;
					if (all) styles_manager_set_data(manager, true, all);
				} else {
					// Add page css to the critical section.
					styles_manager_set_data(manager, false, await custom() + critical);
					// Defer everything else.
					if (styles) styles_manager_set_data(manager, true, styles);
				}
			}
		}
	} finally {
		wp.globals.post = main_post;
		end_theme_builder_layout(wp);
	}
	out += await do_action(wp, 'et_theme_builder_before_layout_closing_wrappers', layout_type, layout_id);
	out += et_theme_builder_frontend_render_common_wrappers(wp, layout_type, false);
	return out;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_render_header 4.27.6
async function et_theme_builder_frontend_render_header(wp: WP, layout_id: number, layout_enabled: boolean, template_id: number | false): Promise<string> {
	let out = await do_action(wp, 'et_theme_builder_template_before_page_wrappers', layout_id, layout_enabled, template_id);
	out += et_theme_builder_frontend_render_common_wrappers(wp, 'common', true);
	out += await do_action(wp, 'et_theme_builder_template_before_header', layout_id, layout_enabled, template_id);
	if (layout_enabled) out += await et_theme_builder_frontend_render_layout(wp, ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE, layout_id);
	out += await do_action(wp, 'et_theme_builder_template_after_header', layout_id, layout_enabled, template_id);
	return out;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_render_footer 4.27.6
async function et_theme_builder_frontend_render_footer(wp: WP, layout_id: number, layout_enabled: boolean, template_id: number | false): Promise<string> {
	let out = await do_action(wp, 'et_theme_builder_template_before_footer', layout_id, layout_enabled, template_id);
	if (layout_enabled) out += await et_theme_builder_frontend_render_layout(wp, ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE, layout_id);
	out += await do_action(wp, 'et_theme_builder_template_after_footer', layout_id, layout_enabled, template_id);
	out += et_theme_builder_frontend_render_common_wrappers(wp, 'common', false);
	out += await do_action(wp, 'et_theme_builder_template_after_page_wrappers', layout_id, layout_enabled, template_id);
	return out;
}

// The area whose wrappers are open (the function's static $wrapper).
const open_wrappers = new WeakMap<WP, string>();
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_render_common_wrappers 4.27.6
// (the builder's wrappers: core.ts)
export function et_theme_builder_frontend_render_common_wrappers(wp: WP, area: string, open: boolean): string {
	const wrapper = open_wrappers.get(wp) ?? '';
	if (open) {
		// Open wrappers only if there are no other open wrappers already.
		if (wrapper !== '') return '';
		open_wrappers.set(wp, area);
		return '<div id="et-boc" class="et-boc">\n\t\t\t\n\t\t'; // et_builder_get_builder_content_opening_wrapper()
	}
	// Do not close wrappers if the opener does not match the current area.
	if (wrapper === '' || area !== wrapper) return '';
	return '\n\t\t\t\n\t\t</div>\n\t\t'; // et_builder_get_builder_content_closing_wrapper()
}

// What frontend.php adds to WordPress's hooks, where theme-builder.php loads (functions.ts). The get_header / get_footer
// callbacks PHP adds in template_include (so after every other one) are added here, late, and act when it decided so.
export function et_theme_builder_frontend_hooks() {
	register_theme_templates(THEME, { [BODY_TEMPLATE]: frontend_body_template });
	// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_disable_admin_bar 4.27.6
	// (PHP adds show_admin_bar's __return_false on `wp` when the request opens the Visual Builder of the Theme Builder; hooks
	// here are added once, so the filter is added once and checks it)
	add_filter('show_admin_bar', 'et_theme_builder_frontend_disable_admin_bar', async (wp: WP, show: boolean) => {
		const { et_builder_tb_enabled } = await import('../init');
		return (await et_builder_tb_enabled(wp)) ? false : show;
	}, 10, THEME);
	add_filter('body_class', 'et_theme_builder_frontend_add_body_classes', et_theme_builder_frontend_add_body_classes, 9, THEME);
	// Priority of 98 so it can be overridden by BFB.
	add_filter('template_include', 'et_theme_builder_frontend_override_template', et_theme_builder_frontend_override_template, 98, THEME);
	add_filter('et_builder_add_outer_content_wrap', 'et_theme_builder_frontend_filter_add_outer_content_wrap', et_theme_builder_frontend_filter_add_outer_content_wrap, 10, THEME);
	// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_override_header 4.27.6
	add_action('get_header', 'et_theme_builder_frontend_override_header', (wp: WP, name: string) =>
		(overridden.has(wp) ? et_theme_builder_frontend_override_partial(wp, 'header', name ?? '', 'wp_head') : ''), 10, THEME, true);
	// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_override_footer 4.27.6
	add_action('get_footer', 'et_theme_builder_frontend_override_footer', (wp: WP, name: string) =>
		(overridden.has(wp) ? et_theme_builder_frontend_override_partial(wp, 'footer', name ?? '', 'wp_footer') : ''), 10, THEME, true);
}
