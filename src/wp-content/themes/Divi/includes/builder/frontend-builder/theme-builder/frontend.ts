// ← wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php: the Theme Builder's templates on the site.
// A template's header and footer layouts replace the theme's header.php and footer.php: those still run (their output
// discarded, wp_head / wp_footer skipped), then frontend-header-template.php / frontend-footer-template.php print the page's
// head and the layouts, rendered through the builder in et-l--header / et-l--footer wrappers inside one #et-boc. Ported: the
// header and footer layouts (10h7a). A body layout (frontend-body-template.php), the Visual Builder inside the Theme Builder
// (?et_tb=1) and a layout's own module styles are not ported yet (10h7b) and throw.
// No hooks when the module loads: et_theme_builder_frontend_hooks() adds them where theme-builder.php loads (functions.ts).
import type { WP } from '../../../../../../../wp-settings';
import type { Post } from '../../../../../../../wp-includes/class-wp-query';
import { add_action, add_filter, do_action, remove_action, restore_hook, unset_hook } from '../../../../../../../wp-includes/plugin';
import { get_post, get_post_meta } from '../../../../../../../wp-includes/post';
import { THEME } from '../../../../theme';
import {
	ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE, ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE, ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE, ET_THEME_BUILDER_TEMPLATE_POST_TYPE,
	et_theme_builder_get_template_layouts, et_theme_builder_overrides_layout, type TemplateLayouts,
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

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_override_template 4.27.6
// (not the Visual Builder: its helpers and definitions files are 10h7b; a body layout throws)
async function et_theme_builder_frontend_override_template(wp: WP, template: string): Promise<string> {
	const layouts = await et_theme_builder_get_template_layouts(wp);
	const override_header = await et_theme_builder_overrides_layout(wp, ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE);
	const override_body = await et_theme_builder_overrides_layout(wp, ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE);
	const override_footer = await et_theme_builder_overrides_layout(wp, ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE);
	if (wp.url.searchParams.has('et_fb') || wp.url.searchParams.has('et_tb')) {
		if (override_header || override_body || override_footer) throw new Error("BINA's Theme Builder templates in the Visual Builder are not ported yet.");
	}
	if (override_header || override_footer) {
		// wp-version >= 5.2
		remove_action(wp, 'wp_body_open', 'wp_admin_bar_render', 0);
		overridden.add(wp); // add_action( 'get_header' / 'get_footer', … ): et_theme_builder_frontend_hooks() checks this
	}
	et_theme_builder_frontend_enqueue_styles(wp, layouts);
	if (override_body) throw new Error("BINA's Theme Builder body layouts (frontend-body-template.php) are not ported yet.");
	return template;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_enqueue_styles 4.27.6
// (off a singular page each overriding layout's styles manager is made here, early: see layout_styles_managers)
function et_theme_builder_frontend_enqueue_styles(wp: WP, layouts: TemplateLayouts | null) {
	if (!layouts || wp.globals.wp_query?.is_singular) return;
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

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend-footer-template.php 4.27.6 (not the Visual
// Builder editing a layout)
async function frontend_footer_template(wp: WP): Promise<string> {
	const layouts = (await et_theme_builder_get_template_layouts(wp))!;
	const { wp_footer } = await import('../../../../../../../wp-includes/template-canvas');
	const { et_get_option } = await import('../../../../epanel/custom_functions');
	const footer = layouts[ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE];
	let out = '\t' + await et_theme_builder_frontend_render_footer(wp, footer.id, footer.enabled, layouts[ET_THEME_BUILDER_TEMPLATE_POST_TYPE]);
	out += '\n\n\t\n\t\t' + await wp_footer(wp) + '\t\n\t';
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
// (not the Visual Builder; no dynamic content; a layout whose modules set styles throws in set_style)
async function et_theme_builder_frontend_render_layout(wp: WP, layout_type: LayoutType, layout_id: number): Promise<string> {
	if (layout_id <= 0) return '';
	const layout = await get_post(wp, layout_id);
	if (!layout || layout.post_type !== layout_type) return '';
	let out = et_theme_builder_frontend_render_common_wrappers(wp, layout_type, true);
	out += await do_action(wp, 'et_theme_builder_after_layout_opening_wrappers', layout_type, layout_id);
	const { begin_theme_builder_layout, end_theme_builder_layout } = await import('../../class-et-builder-element');
	const { et_builder_render_layout } = await import('../../core');
	begin_theme_builder_layout(wp, layout.ID, layout.post_type);
	const main_post = wp.globals.post;
	wp.globals.post = layout as Post;
	try {
		const post_content = layout.post_content; // get_the_content()
		out += await et_builder_render_layout(wp, post_content);
		// Get dynamic content.
		if (post_content.includes('@ET-DC@')) throw new Error("BINA's dynamic content in a Theme Builder layout is not ported yet.");
		// Handle style output: the layout's styles go to the styles manager (none here: set_style throws for a layout's modules).
		if (String(await get_post_meta(wp, layout.ID, '_et_pb_custom_css')) !== '') throw new Error("BINA's custom CSS of a Theme Builder layout is not ported yet.");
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
function et_theme_builder_frontend_render_common_wrappers(wp: WP, area: string, open: boolean): string {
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
