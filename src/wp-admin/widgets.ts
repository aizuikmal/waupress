// ← wp-admin/widgets.php and widgets-form-blocks.php: Appearance > Widgets, the block-based widgets editor. WordPress's own
// React app; the page gives it the editor settings and the REST responses it asks for first (preloaded). What WordPress
// builds in PHP for the active theme (settings, block definitions, the classic widgets' scripts and templates) is in
// widgets.json (npm run upstream widgets).
import { html as h } from '../html';
import { current_user_can } from '../wp-includes/capabilities';
import { wp_add_inline_script, wp_enqueue_script, wp_enqueue_script_module, wp_enqueue_style, wp_override_extra, wp_register, type Entry } from '../wp-includes/class-wp-scripts';
import { wp_die, wp_get_admin_notice } from '../wp-includes/functions';
import { wp_enqueue_media, wp_set_up_cross_origin_isolation } from '../wp-includes/media';
import { wp_create_nonce } from '../wp-includes/pluggable';
import { add_action, do_action } from '../wp-includes/plugin';
import { rest_preload_api_request } from '../wp-includes/rest-api/class-wp-rest-server';
import { current_theme_supports } from '../wp-includes/theme';
import { wp_get_global_stylesheet } from '../wp-includes/global-styles-and-settings';
import editor from '../wp-includes/block-editor.json' with { type: 'json' };
import dump from './widgets.json' with { type: 'json' };
import { admin_url, type WP } from '../wp-settings';
import { admin_page } from './admin-header';
import { print_default_editor_scripts, wp_link_dialog } from './includes/editor-footer';

type Kind = 'scripts' | 'styles';
type Delta = { registered: Record<Kind, Record<string, Entry>>; extra: Partial<Record<Kind, Record<string, Record<string, unknown>>>>; queue: Record<Kind, string[]> };
const D = dump as unknown as {
	theme: string; settings: Record<string, unknown>; blocks: Record<string, unknown>; block_order: string[]; bindings: unknown[]; categories: unknown[];
	page: Delta; print_scripts: Delta; help_tabs: { id: string; title: string; content: string }[]; footer: string;
};
// wp_json_encode( …, JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ): non-ASCII as \uXXXX too.
const json = (v: unknown) => JSON.stringify(v).replace(/[\u0080-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')).replace(/</g, '\\u003C').replace(/>/g, '\\u003E');
const fill = <T>(wp: WP, v: T): T => JSON.parse(JSON.stringify(v).replaceAll('{{siteurl}}', wp.siteurl).replace(/\{\{nonce:([^}]+)\}\}/g, (_m, a: string) => wp_create_nonce(wp, a)));

// What a step of the page registers, queues and changes in registered handles. Handles whose data the script loader or
// wp_enqueue_media() makes per request (wp_just_in_time_script_localization, the media settings) are left to them.
const PER_REQUEST = ['autosave', 'word-count', 'mce-view', 'wp-plupload', 'media-views'];
function apply(wp: WP, d: Delta, enqueue = true) {
	for (const kind of ['scripts', 'styles'] as const) {
		for (const [handle, entry] of Object.entries(d.registered[kind])) wp_register(wp, kind, handle, entry);
		for (const [handle, fields] of Object.entries(fill(wp, d.extra[kind] ?? {}))) if (!PER_REQUEST.includes(handle)) wp_override_extra(wp, kind, handle, fields);
	}
	if (!enqueue) return;
	wp_enqueue_script(wp, ...d.queue.scripts);
	wp_enqueue_style(wp, ...d.queue.styles);
}

// The media, text and custom HTML widgets queue their control scripts while the head prints (WP_Widget_Media,
// WP_Widget_Text and WP_Widget_Custom_HTML ::enqueue_admin_scripts): wp_enqueue_media(), wp_enqueue_editor(),
// wp_enqueue_code_editor() and their own scripts.
add_action('admin_print_scripts-widgets.php', 'WP_Widget::enqueue_admin_scripts', async (wp: WP) => {
	await wp_enqueue_media(wp, {});
	apply(wp, D.print_scripts);
	return '';
});

// @ports wp-admin/widgets.php 7.2 (the block widgets editor: wp_use_widgets_block_editor())
// @ports wp-admin/widgets-form-blocks.php 7.2
export async function widgets_php(wp: WP): Promise<Response> {
	if (!(await current_user_can(wp, 'edit_theme_options'))) {
		return wp_die(h`<h1>You need a higher level of permission.</h1><p>Sorry, you are not allowed to edit theme options on this site.</p>`, '', 403);
	}
	if (!current_theme_supports(wp, 'widgets')) {
		return wp_die(h`The theme you are currently using is not widget-aware, meaning that it has no sidebars that you are able to change. For information on making your theme widget-aware, please <a href="https://developer.wordpress.org/themes/functionality/widgets/">follow these instructions</a>.`);
	}
	if (wp.options.get('stylesheet') !== D.theme) return wp_die(h`The Widgets screen is not ported yet for the active theme.`);
	await wp_set_up_cross_origin_isolation(wp); // load-widgets.php

	// @ports wp-includes/block-editor.php block_editor_rest_api_preload 7.2
	let preload: Record<string, unknown> = {};
	for (const path of [['/wp/v2/media', 'OPTIONS'] as [string, string], '/wp/v2/widget-types?context=edit&per_page=-1', '/wp/v2/sidebars?context=edit&per_page=-1', '/wp/v2/widgets?context=edit&per_page=-1&_embed=about']) {
		preload = await rest_preload_api_request(wp, preload, path);
	}
	wp_add_inline_script(wp, 'wp-api-fetch', `wp.apiFetch.use( wp.apiFetch.createPreloadingMiddleware( ${json(preload)} ) );`, 'after');

	wp_add_inline_script(wp, 'wp-edit-widgets', `wp.domReady( function() {\n\t\t\twp.editWidgets.initialize( "widgets-editor", ${json(fill(wp, D.settings))} );\n\t\t} );`);
	const all: Record<string, unknown> = { ...editor.blocks, ...D.blocks };
	wp_add_inline_script(wp, 'wp-blocks', `wp.blocks.unstable__bootstrapServerSideBlockDefinitions(${json(Object.fromEntries(D.block_order.map(name => [name, all[name]])))});`);
	if (D.bindings.length) wp_add_inline_script(wp, 'wp-blocks', `for ( const source of ${json(D.bindings)} ) { wp.blocks.registerBlockBindingsSource( source ); }`);
	wp_add_inline_script(wp, 'wp-blocks', `wp.blocks.setCategories( ${json(D.categories)} );`, 'after');

	// wp_enqueue_script( 'wp-edit-widgets' ), …, enqueue_block_editor_assets (without the Block Directory), sidebar_admin_setup:
	// queued after what init queued on every admin page (admin_page's scripts and styles).
	apply(wp, D.page, false);
	// @ports wp-includes/script-loader.php wp_enqueue_global_styles_css_custom_properties 7.2
	wp_override_extra(wp, 'styles', 'global-styles-css-custom-properties', { after: [wp_get_global_stylesheet(wp, ['variables'])] });
	wp_enqueue_script_module(wp, '@wordpress/latex-to-mathml/loader');
	await do_action(wp, 'sidebar_admin_setup');

	// The no-JavaScript message (no Classic Widgets plugin here: the link installs it).
	const install = admin_url(wp, `update.php?action=install-plugin&#38;plugin=classic-widgets&#38;_wpnonce=${wp_create_nonce(wp, 'install-plugin_classic-widgets')}`);
	const message = `The block widgets require JavaScript. Please enable JavaScript in your browser settings, or install the <a href="${install}">Classic Widgets plugin</a>.`;
	const body = `${await do_action(wp, 'widgets_admin_page')}
<div id="widgets-editor" class="blocks-widgets-container">
		<div class="wrap hide-if-js widgets-editor-no-js">
		<h1 class="wp-heading-inline">Widgets</h1>
		${wp_get_admin_notice(message, { type: 'error', additional_classes: ['hide-if-js'] })}	</div>
</div>

${await do_action(wp, 'sidebar_admin_page')}`;
	return admin_page(wp, {
		title: 'Widgets', hook_suffix: 'widgets.php', screen_id: 'widgets', parent_file: 'themes.php', submenu_file: 'widgets.php',
		screen: { help_tabs: fill(wp, D.help_tabs), help_sidebar: '', nonce: '' },
		scripts: D.page.queue.scripts, styles: D.page.queue.styles,
		body,
		admin_footer: editor.media_templates.replaceAll('{{siteurl}}', wp.siteurl), // wp_enqueue_media's wp_print_media_templates
		// _WP_Editors' footer scripts (wp_enqueue_editor), then admin_footer-widgets.php: the widgets' templates.
		after_scripts: print_default_editor_scripts() + '\t\t\t\t' + wp_link_dialog(wp) + fill(wp, D.footer),
		is_block_editor: true,
		emoji: true,
	});
}
