// ← wp-content/themes/Divi/includes/builder/feature/BlockEditorIntegration.php: what the builder adds around the block
// editor: the posts lists' parts (the "Edit With Divi" row link, the Divi entry of the Add New menu, the "Divi" post state;
// the links open the Visual Builder, Feature 10h) and, on post.php / post-new.php, Divi's block editor bundle (the "Use Divi
// Builder" / "Edit With The Divi Builder" placeholder and its data, the Cloud app) and its Page Settings box. The bundle's
// registrations and data come from a reference dump (npm run upstream divi-editor -> feature/block-editor-integration.json),
// with the post's own values filled in.
import type { WP } from '../../../../../../wp-settings';
import type { Post } from '../../../../../../wp-includes/class-wp-query';
import { esc_attr, esc_html } from '../../../../../../html';
import { draft_or_post_title } from '../../../../../../wp-admin/includes/class-wp-posts-list-table';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { add_query_arg } from '../../../../../../wp-includes/functions';
import { get_edit_post_link, get_permalink } from '../../../../../../wp-includes/link-template';
import { wp_create_nonce } from '../../../../../../wp-includes/pluggable';
import { add_action, add_filter, apply_filters } from '../../../../../../wp-includes/plugin';
import { do_shortcode } from '../../../../../../wp-includes/shortcodes';
import { admin_url } from '../../../../../../wp-settings';
import { THEME } from '../../../theme';
import { brand_theme } from '../../../../../../brand';
import type { PhpValue } from '../../../../../../php';
import { get_post_meta } from '../../../../../../wp-includes/post';
import * as dumped_assets from '../../../core/dumped-assets';
import { apply_dumped_assets, fill_values, localized_json, type DumpedAssets } from '../../../core/dumped-assets';
import { et_core_get_et_account } from '../../../core/functions';
import dump from './block-editor-integration.json' with { type: 'json' };
import CLASSIC from './classic-editor.json' with { type: 'json' };
import { et_builder_classic_editor_register_actions } from './ClassicEditor';
import { et_pb_is_allowed, et_pb_is_pagebuilder_used } from '../core';

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_builder_post_types 4.27.6 (the defaults that are
// registered here: et_pb_layout comes with the Divi Library)
const BUILDER_POST_TYPES = ['page', 'post', 'project'];
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_enabled_for_post_type 4.27.6
const et_builder_enabled_for_post_type = (post_type: string) => BUILDER_POST_TYPES.includes(post_type);

// @ports wp-content/themes/Divi/includes/builder/feature/BlockEditorIntegration.php ET_GB_Block_Editor_Integration::add_edit_link 4.27.6
// (_can_edit_post: every post here uses the block editor; et_fb_get_vb_url comes with the Visual Builder)
async function add_edit_link(wp: WP, actions: Record<string, string>, post: Post) {
	if (!et_builder_enabled_for_post_type(post.post_type)) return actions;
	if (Number(wp.options.get('page_for_posts')) === post.ID) return actions; // the blog page has no content to edit
	let edit_url = post.post_type === 'et_pb_layout' ? get_edit_post_link(wp, post.ID) : get_permalink(wp, post);
	if (await et_pb_is_pagebuilder_used(wp, post.ID)) throw new Error("Divi's Visual Builder link (et_fb_get_vb_url) is not ported yet.");
	if (!(await et_pb_is_allowed(wp, 'divi_builder_control'))) return actions;
	edit_url = add_query_arg({ et_fb_activation_nonce: wp_create_nonce(wp, `et_fb_activation_nonce_${post.ID}`) }, edit_url);
	return { ...actions, divi: `<a href="${esc_url(edit_url)}" aria-label="${esc_attr(`Edit &#8220;${draft_or_post_title(post)}&#8221; in ${brand_theme(wp, 'Divi')}`)}">${brand_theme(wp, 'Edit With Divi')}</a>` };
}
// @ports wp-content/themes/Divi/includes/builder/feature/BlockEditorIntegration.php ET_GB_Block_Editor_Integration::add_edit_link_filters 4.27.6
add_filter('page_row_actions', 'ET_GB_Block_Editor_Integration::add_edit_link', add_edit_link, 10, THEME);
add_filter('post_row_actions', 'ET_GB_Block_Editor_Integration::add_edit_link', add_edit_link, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/feature/BlockEditorIntegration.php ET_GB_Block_Editor_Integration::add_new_button 4.27.6
add_action('admin_print_scripts-edit.php', 'ET_GB_Block_Editor_Integration::add_new_button', (wp: WP, typenow = 'post') => {
	if (!et_builder_enabled_for_post_type(typenow)) return ''; // _can_edit_post_type: the block editor's post types
	const url = add_query_arg({ et_fb_new_vb_nonce: wp_create_nonce(wp, 'et_fb_new_vb_nonce') }, admin_url(wp, `post-new.php${typenow !== 'post' ? `?post_type=${typenow}` : ''}`));
	const button = `<a href="${esc_url(url)}">${brand_theme(wp, 'Divi')}</a>`;
	return `		<script type="text/javascript">
			document.addEventListener('DOMContentLoaded', function() {
				var menu = document.querySelector('#split-page-title-action .dropdown');

				if (menu) {
					menu.insertAdjacentHTML('afterbegin', '${button}');
					return;
				}

			});
		</script>
		`;
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/feature/BlockEditorIntegration.php ET_GB_Block_Editor_Integration::display_post_states 4.27.6
add_filter('display_post_states', 'ET_GB_Block_Editor_Integration::display_post_states', async (wp: WP, states: string[], post: Post) =>
	(await et_pb_is_pagebuilder_used(wp, post.ID) ? [...states.filter(s => s !== 'Gutenberg'), brand_theme(wp, 'Divi')] : states), 10, THEME);

// ---- The editor (post.php, post-new.php) ----

// What the reference dump holds: per post type, Divi's enqueue_block_editor_assets step (`gutenberg`) and the AI app's
// (`ai`, et_ai_admin_enqueue_scripts while the backend builder is on); `init`: what et_builder_load_library() registers and
// queues on the editor's pages (at init, before anything else is queued).
export type DiviEditorDump = { version: string; init: DumpedAssets; types: Record<string, { gutenberg: DumpedAssets; code_snippets: DumpedAssets; ai: DumpedAssets; footer: [number, string, string][] }>; hooks_added: Record<string, unknown>; admin_enqueue_scripts: string[] };
export const DIVI_EDITOR = dump as unknown as DiviEditorDump;
export function divi_editor_dump(type: string) {
	if (!DIVI_EDITOR.version) throw new Error("BINA's block editor integration is not dumped yet (npm run upstream divi-editor).");
	const d = DIVI_EDITOR.types[type];
	if (!d) throw new Error(`BINA's block editor integration for a ${type} is not ported yet.`);
	return d;
}
// The dump's {{post}} (in nonce actions made for the post) as this post's ID.
const with_post = (delta: DumpedAssets, id: number) => JSON.parse(JSON.stringify(delta).replaceAll('{{post}}', String(id))) as DumpedAssets;
const is_editing_page = (wp: WP) => ['/wp-admin/post.php', '/wp-admin/post-new.php'].includes(wp.url.pathname);
// The post the editor edits (the global $post there).
const editor_post = (wp: WP) => wp.globals.post as unknown as Post;

// @ports wp-content/themes/Divi/includes/builder/core.php et_fb_get_vb_url 4.27.6 (et_fb_get_builder_url for the VB: the post's link)
const et_fb_get_vb_url = (wp: WP, post: Post) => add_query_arg({ et_fb: '1', PageSpeed: 'off' }, get_permalink(wp, post));

// @ports wp-content/themes/Divi/includes/block-editor-integration.php et_divi_gb_content_widths 4.27.6 (the et_gb_content_widths filter)
async function et_divi_gb_content_widths(wp: WP, post_id: number) {
	const { et_get_option, php_empty } = await import('../../../epanel/custom_functions');
	const content_width = Math.abs(parseInt(String(await et_get_option(wp, 'content_width', '1080')), 10) || 0); // absint
	const use_sidebar_width = await et_get_option(wp, 'use_sidebar_width', false);
	const sidebar_width = !php_empty(use_sidebar_width) ? parseInt(String(await et_get_option(wp, 'sidebar_width', 20.875)), 10) || 0 : 20.875;
	const has_sidebar = Math.abs(Math.trunc((content_width / 100) * (100 - (sidebar_width + 5.5))));
	const saved = await get_post_meta(wp, post_id, '_et_gb_content_width') as PhpValue;
	return { current: saved ? saved : has_sidebar, default: has_sidebar, min: 320, max: 2880, et_no_sidebar: content_width, et_left_sidebar: has_sidebar, et_right_sidebar: has_sidebar, et_full_width_page: 2880 };
}

// @ports wp-content/themes/Divi/includes/builder/feature/BlockEditorIntegration.php ET_GB_Block_Editor_Integration::enqueue_block_editor_assets 4.27.6
add_action('enqueue_block_editor_assets', 'ET_GB_Block_Editor_Integration::enqueue_block_editor_assets', async (wp: WP) => {
	if (!is_editing_page(wp)) return;
	const post = editor_post(wp);
	const d = divi_editor_dump(post.post_type);
	const values: Record<string, string> = {
		post_id: localized_json(post.ID), post_type: localized_json(post.post_type), vb_url: localized_json(et_fb_get_vb_url(wp, post)),
		builder_used: localized_json(await et_pb_is_pagebuilder_used(wp, post.ID)),
		content_widths: localized_json(await et_divi_gb_content_widths(wp, post.ID)),
		et_account: localized_json(await et_core_get_et_account(wp)),
	};
	apply_dumped_assets(wp, fill_values(wp, with_post(d.gutenberg, post.ID), values));
	footer_due.add(wp);
	// Where the builder's framework is not loaded (a builder page with the backend builder on) its shortcodes are not registered:
	// mceViewL10n (from the editor's dump, made with them) without them.
	if (wp.globals.et_builder_framework_loaded === false) {
		const { extra_of, wp_override_extra } = await import('../../../../../../wp-includes/class-wp-scripts');
		const data = extra_of(wp, 'scripts', 'mce-view').data;
		const m = data && /^var mceViewL10n = (.*);$/s.exec(data);
		if (m) {
			const l10n = JSON.parse(m[1]) as { shortcodes: string[] };
			l10n.shortcodes = l10n.shortcodes.filter(tag => !tag.startsWith('et_pb_'));
			wp_override_extra(wp, 'scripts', 'mce-view', { data: `var mceViewL10n = ${JSON.stringify(l10n)};` });
		}
	}
	// wp_enqueue_registered_block_scripts_and_styles (WordPress's, right after at 10): the editor styles of the block types
	// the step registered (the Divi Layout block's and the placeholder's)
	const { wp_enqueue_style } = await import('../../../../../../wp-includes/class-wp-scripts');
	wp_enqueue_style(wp, 'et-block-layout-editor', 'et-block-placeholder-editor');
}, 4, THEME);

// What the callbacks the integration's step adds to admin_footer print (dump; by their priority, then as added; here all
// at 10, after the theme's other footer callbacks).
const footer_due = new WeakSet<WP>();
add_action('admin_footer', 'ET_GB_Block_Editor_Integration (dumped admin_footer callbacks)', (wp: WP) => {
	if (!footer_due.has(wp)) return '';
	const { fill_dumped } = dumped_assets;
	return [...divi_editor_dump(editor_post(wp).post_type).footer].map(([p, , h], i) => ({ p, i, h })).sort((a, b) => a.p - b.p || a.i - b.i).map(x => fill_dumped(wp, x.h.replaceAll('{{post}}', String(editor_post(wp).ID)))).join('');
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/feature/BlockEditorIntegration.php ET_GB_Block_Editor_Integration::init_hooks 4.27.6
// (et_builder_load_library() on the editing pages, and the rest of what init leaves registered and queued there, from the
// dump: wp-admin has no init action yet, so it is applied before anything else on the editor's first add_meta_boxes call,
// its queue put first, where init's is)
add_action('add_meta_boxes', 'ET_GB_Block_Editor_Integration::init_hooks (init)', (wp: WP) => {
	if (!is_editing_page(wp)) return;
	// (the same for every post type: the dump's post and page agree)
	if (!DIVI_EDITOR.version) throw new Error("BINA's block editor integration is not dumped yet (npm run upstream divi-editor).");
	const init = DIVI_EDITOR.init;
	apply_dumped_assets(wp, { ...init, queue: { scripts: [], styles: [] } });
	for (const kind of ['scripts', 'styles'] as const) wp.assets[kind].queue = [...init.queue[kind].filter(h => !wp.assets[kind].queue.includes(h)), ...wp.assets[kind].queue];
}, -1e9, THEME);

// @ports wp-content/themes/Divi/includes/builder/feature/BlockEditorIntegration.php ET_GB_Block_Editor_Integration::add_meta_boxes 4.27.6
// (_is_block_editor_page: posts and pages open in the block editor here)
// init_hooks() adds it at init (the class is loaded by the builder's framework.php), so it runs after the theme's
// et_add_post_meta_box at the same priority and removes the box that one added: added when functions.ts calls
// et_gb_block_editor_integration_hooks(), not when this module is imported (the import order would decide otherwise).
export const et_gb_block_editor_integration_hooks = () => add_action('add_meta_boxes', 'ET_GB_Block_Editor_Integration::add_meta_boxes', async (wp: WP, post_type: string) => {
	if (!et_builder_enabled_for_post_type(post_type) || !(await et_pb_is_allowed(wp, 'page_options'))) return;
	if (wp.globals.use_block_editor === false) return; // _is_block_editor_page(): the classic screen keeps et_settings_meta_box
	const { remove_meta_box, add_meta_box } = await import('../../../../../../wp-admin/includes/template');
	const { et_single_settings_meta_box } = await import('../../../functions');
	remove_meta_box(wp, 'et_settings_meta_box', post_type, 'side');
	add_meta_box(wp, 'et_settings_meta_box_gutenberg', esc_html(brand_theme(wp, 'Divi Page Settings')), et_single_settings_meta_box, post_type, 'side', 'high');
}, 10, THEME);

// et_code_snippets_admin_enqueue_scripts on the editor's pages (the backend builder on): the Code Snippets app as the dump has
// it there (ET_Code_Snippets_App::load_js; no React swap on these pages)
export function et_code_snippets_editor_step(wp: WP) {
	// (the classic screen: as the classic screen's dump has it, classic-editor.json)
	if (wp.globals.use_block_editor === false) return apply_dumped_assets(wp, CLASSIC.code_snippets);
	const post = editor_post(wp);
	apply_dumped_assets(wp, fill_values(wp, with_post(divi_editor_dump(post.post_type).code_snippets, post.ID), {}));
}

// @ports wp-content/themes/Divi/core/functions.php et_ai_admin_enqueue_scripts 4.27.6 (the backend builder on: post.php and
// post-new.php; ET_AI_App::load_js from the dump, with the post's title and type and, for a page, the site's name and tagline)
export async function et_ai_admin_enqueue_scripts(wp: WP) {
	const { et_builder_bfb_enabled } = await import('../core');
	if (!(await et_builder_bfb_enabled(wp)) || !(await et_pb_is_allowed(wp, 'divi_ai'))) return;
	if (!is_editing_page(wp)) throw new Error("BINA's AI app in wp-admin's ajax is not ported yet.");
	const post = editor_post(wp);
	// (the app's data is the same for every post type, its values filled in here: another type's is the post's)
	const d = divi_editor_dump(post.post_type in DIVI_EDITOR.types ? post.post_type : 'post');
	const { apply_the_title } = await import('../../../../../../wp-includes/post-template');
	const tagline = wp.options.get('blogdescription') ?? '';
	const page = post.post_type === 'page';
	const values: Record<string, string> = {
		page_name: localized_json(apply_the_title(post.post_title)), post_type: localized_json(post.post_type),
		blogname: localized_json(page ? wp.options.get('blogname') ?? '' : ''),
		site_description: localized_json(page && tagline !== 'Just another WordPress site' ? tagline : ''),
		et_account: localized_json(await et_core_get_et_account(wp)),
	};
	apply_dumped_assets(wp, fill_values(wp, with_post(d.ai, post.ID), values));
}

// @ports wp-content/themes/Divi/includes/builder/feature/BlockEditorIntegration.php ET_GB_Block_Editor_Integration::rest_insert_page 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/BlockEditorIntegration.php ET_GB_Block_Editor_Integration::update_post_metadata 4.27.6
// (a REST update of a page: Divi's two meta keys are not written when their value is the one stored, '' for none)
const rest_page_update = new WeakSet<WP>();
add_action('rest_insert_page', 'ET_GB_Block_Editor_Integration::rest_insert_page', (wp: WP) => { rest_page_update.add(wp); }, 10, THEME);
add_filter('update_post_metadata', 'ET_GB_Block_Editor_Integration::update_post_metadata', async (wp: WP, result: unknown, object_id: number, meta_key: string, meta_value: unknown) => {
	if (!rest_page_update.has(wp) || !['_et_pb_use_builder', '_et_pb_old_content'].includes(meta_key)) return result;
	return (await get_post_meta(wp, object_id, meta_key)) === meta_value ? true : result; // get_metadata( …, true ) === $meta_value
}, 10, THEME);

// et_builder_load_framework() decides at init whether the builder's modules load; wp-admin has no init action yet, and the
// editor's media settings (mceViewL10n's shortcodes) are made before admin_enqueue_scripts: decided here, on the first filter
// post.php and post-new.php run (use_block_editor_for_post_type).
add_filter('use_block_editor_for_post_type', 'et_builder_load_framework (post.php)', async (wp: WP, use: boolean) => {
	const { et_builder_should_load_framework } = await import('../core');
	wp.globals.et_builder_framework_loaded = await et_builder_should_load_framework(wp);
	return use;
}, -1e9, THEME);

// ---- ET_GB_Editor_Typography (feature/gutenberg/EditorTypography.php) ----

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_generate_css_style 4.27.6
const css_style = (style: string, value: PhpValue, suffix = '') => (value === '' || value === 0 || value === '0' || value === null || value === false ? '' : `${style}: ${value}${suffix};`);
// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_generate_css 4.27.6
const css_rule = (selector: string, style: string, value: number, suffix = '') => (value ? `${selector} { ${style}: ${value}${suffix}; }` : '');
const option = async (wp: WP, name: string) => {
	const { et_get_option } = await import('../../../epanel/custom_functions'); // (loaded here: this file loads early)
	const v = await et_get_option(wp, name);
	return v === false || v === null || v === undefined ? '' : esc_html(String(v));
};
// A Divi font set for the editor's text (et_builder_enqueue_font, et_builder_get_font_family) is not ported.
const no_font = (font: string) => {
	if (font !== '' && font !== 'none') throw new Error(`BINA's block editor typography with a theme font (${font}) is not ported yet.`);
};
// @ports wp-content/themes/Divi/includes/builder/feature/gutenberg/EditorTypography.php ET_GB_Editor_Typography::get_body_styles 4.27.6
async function get_body_styles(wp: WP): Promise<string> {
	no_font(await option(wp, 'body_font'));
	const styles = css_style('line-height', await option(wp, 'body_font_height')) + css_style('font-size', await option(wp, 'body_font_size'), 'px');
	return styles ? `body { ${styles} }` : '';
}
// @ports wp-content/themes/Divi/includes/builder/feature/gutenberg/EditorTypography.php ET_GB_Editor_Typography::get_title_styles 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/gutenberg/EditorTypography.php ET_GB_Editor_Typography::get_heading_levels_font_size_style 4.27.6
async function get_title_styles(wp: WP): Promise<string> {
	const heading_font = await option(wp, 'heading_font');
	no_font(heading_font === '' || heading_font === 'none' ? await option(wp, 'body_font') : heading_font);
	let styles = css_style('letter-spacing', await option(wp, 'body_header_spacing'), 'px');
	const height = await option(wp, 'body_header_height');
	if (height !== '1') styles += css_style('line-height', height);
	const header_style = await option(wp, 'body_header_style');
	if (header_style !== '') {
		const parts = header_style.split('|');
		for (const [property, value] of [['font-weight', 'bold'], ['font-style', 'italic'], ['text-transform', 'uppercase'], ['text-decoration', 'underline']]) {
			if (parts.includes(value)) styles += css_style(property, value);
		}
	}
	let out = styles ? `h1,h2,h3,h4,h5,h6,.editor-post-title__block .editor-post-title__input { ${styles} }` : '';
	const size = await option(wp, 'body_header_size');
	if (size !== '') {
		const n = parseFloat(size) || 0; // (PHP's string arithmetic: a leading number)
		for (const [selector, f] of [['h1,.editor-post-title__block .editor-post-title__input', 1], ['h2', .86], ['h3', .73], ['h4', .60], ['h5', .53], ['h6', .47]] as const) {
			out += ',' + css_rule(selector, 'font-size', Math.trunc(n * f), 'px');
		}
	}
	return out;
}
// @ports wp-content/themes/Divi/includes/builder/feature/gutenberg/EditorTypography.php ET_GB_Editor_Typography::block_editor_settings_all 4.27.6
// (the editor's settings come from the reference's dump, which holds this entry as the reference's options made it: its css made
// again from ours. A Theme Builder body layout's styles, get_tb_styles, are not ported)
add_filter('block_editor_settings_all', 'ET_GB_Editor_Typography::block_editor_settings_all', async (wp: WP, settings: { styles?: { css?: string; __unstableType?: string; isGlobalStyles?: boolean }[] }) => {
	const entry = [...(settings.styles ?? [])].reverse().find(s => s.__unstableType === 'theme' && !('isGlobalStyles' in s));
	if (!entry) throw new Error("BINA's block editor typography: the editor's dump has no ET_GB_Editor_Typography styles (npm run upstream editor-theme Divi).");
	const tb = await wp.db.prepare("SELECT COUNT(*) AS n FROM wp_posts WHERE post_type = 'et_template'").first<{ n: number }>();
	if (tb?.n) throw new Error("BINA's block editor typography with Theme Builder templates is not ported yet.");
	entry.css = (await get_body_styles(wp)) + (await get_title_styles(wp));
	return settings;
}, 10, THEME);

// ET_Builder_Classic_Editor::instance(): its actions (on init at 20, after the builder has loaded).
et_builder_classic_editor_register_actions();

// ---- Block editor galleries on the front end (ET_GB_Block_Editor_Integration::init_hooks, not is_admin()) ----

// $_gb_gallery_regexp: a gallery block as the block editor saved it before WordPress 5.9 (a list).
const GB_GALLERY_REGEXP = /<ul class="wp-block-gallery[^"]*?">.*?<\/ul>/mis;

// @ports wp-content/themes/Divi/includes/builder/feature/BlockEditorIntegration.php ET_GB_Block_Editor_Integration::gb_gallery_to_shortcode 4.27.6
// Convert a single GB gallery to shortcode.
function gb_gallery_to_shortcode(gallery: string): string {
	const ids = [...gallery.matchAll(/data-id="(\d+)"/gi)].map(m => m[1]);
	const columns_match = /<ul class="wp-block-gallery columns-(\d)[^"]*?">/i.exec(gallery);
	const columns = columns_match ? columns_match[1] : 3;
	return `[gallery columns="${Math.trunc(Number(columns)) || 0}" ids="${ids.map(id => Math.trunc(Number(id)) || 0).join(',')}"]`;
}

// @ports wp-content/themes/Divi/includes/builder/feature/BlockEditorIntegration.php ET_GB_Block_Editor_Integration::gb_galleries_to_shortcodes 4.27.6
// Convert all GB galleries to shortcodes.
const gb_galleries_to_shortcodes = (content: string) => content.replace(new RegExp(GB_GALLERY_REGEXP.source, 'gmis'), m => gb_gallery_to_shortcode(m));

// The front end's filters (a request outside wp-admin).
const front_end = (wp: WP) => !wp.url.pathname.startsWith('/wp-admin/');
// If "Enable Divi Gallery" option is enabled: converts GB galleries to shortcodes.
add_filter('the_content', 'ET_GB_Block_Editor_Integration::gb_galleries_to_shortcodes', async (wp: WP, content: string) =>
	(front_end(wp) && (await apply_filters(wp, 'et_gb_gallery_to_shortcode', false)) === true ? gb_galleries_to_shortcodes(content) : content), 1, THEME);
// @ports wp-content/themes/Divi/includes/builder/feature/BlockEditorIntegration.php ET_GB_Block_Editor_Integration::get_post_gallery 4.27.6
// Makes sure `get_post_gallery` returns a GB gallery if no shortcode is found (et_gb_gallery_include_in_get_post_gallery: Divi's
// functions.php returns true).
add_filter('get_post_gallery', 'ET_GB_Block_Editor_Integration::get_post_gallery', async (wp: WP, gallery: unknown, post: Post | null) => {
	if (!front_end(wp) || gallery) return gallery;
	const content = post?.post_content ?? '';
	if (content === '') return gallery;
	const matches = GB_GALLERY_REGEXP.exec(content);
	if (matches) {
		// Found a GB gallery: as a shortcode, or as it is.
		if (await apply_filters(wp, 'et_gb_gallery_to_shortcode', true)) return do_shortcode(wp, gb_gallery_to_shortcode(matches[0]));
		return matches[0];
	}
	return gallery;
}, 10, THEME);
// @ports wp-content/themes/Divi/includes/builder/feature/BlockEditorIntegration.php ET_GB_Block_Editor_Integration::et_delete_post_gallery 4.27.6
// Delete first GB gallery in content, if a gallery shortcode was not already.
add_filter('et_delete_post_gallery', 'ET_GB_Block_Editor_Integration::et_delete_post_gallery', (wp: WP, content: string, deleted: boolean) =>
	(!front_end(wp) || deleted ? content : content.replace(GB_GALLERY_REGEXP, '')), 10, THEME);
// Provide other code a simple way to access the conversion function via this custom filter.
add_filter('et_gb_galleries_to_shortcodes', 'ET_GB_Block_Editor_Integration::gb_galleries_to_shortcodes', (wp: WP, content: string) => (front_end(wp) ? gb_galleries_to_shortcodes(content) : content), 10, THEME);
