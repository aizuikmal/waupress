// ← wp-content/themes/Divi/includes/builder/template-preview.php: the builder's preview page (any page with ?et_pb_preview=true and
// a preview nonce, functions.php's et_pb_register_preview_page): a bare document with the site's head and footer around the
// thing previewed. Ported: a Theme Builder library template (?item_id=, the Theme Builder's preview iframe: its saved layouts,
// local-library.ts), and the page waiting for the Visual Builder's content ("Loading preview..."); the preview of that posted
// content (the `shortcode` field) is not ported yet.
import type { WP } from '../../../../../wp-settings';
import { esc_attr } from '../../../../../html';
import { current_user_can } from '../../../../../wp-includes/capabilities';
import { esc_url } from '../../../../../wp-includes/formatting';
import { wp_verify_nonce } from '../../../../../wp-includes/pluggable';
import { add_filter, apply_filters, do_action } from '../../../../../wp-includes/plugin';
import { register_theme_templates } from '../../..';
import { THEME } from '../../theme';
import { is_et_pb_preview } from './core';

const TEMPLATE = 'includes/builder/template-preview.php';

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_disabled_link_modal 4.27.6
const et_builder_disabled_link_modal = () => `<div class="et_pb_modal_overlay link-disabled">
			<div class="et_pb_prompt_modal">
				<h3>Link Disabled</h3>
				<p>During preview, link to different page is disabled</p>
				<div class="et_pb_prompt_buttons">
					<a href="#" class="et_pb_prompt_proceed">Close</a>
				</div>
			</div>
		</div>`;

// @ports wp-content/themes/Divi/includes/builder/template-preview.php 4.27.6
// @ports wp-content/themes/Divi/core/functions.php et_core_security_check 4.27.6 (the preview nonce in $_GET; its et_core_die(), a
// wp_die() page, is not ported yet)
async function template_preview_php(wp: WP): Promise<string> {
	const nonce = wp.url.searchParams.get('et_pb_preview_nonce');
	if (!nonce || !(await current_user_can(wp, 'edit_posts')) || !wp_verify_nonce(wp, nonce, 'et_pb_preview_nonce')) {
		throw new Error("BINA's builder preview with a failed security check (et_core_die: wp_die()) is not ported yet.");
	}
	if (wp.req.method === 'POST') throw new Error("BINA's builder preview of posted content (the Visual Builder's preview) is not ported yet.");
	const item_id = wp.url.searchParams.get('item_id');
	const container_style = item_id !== null ? 'max-width: none; padding: 0;' : ''; // ($_POST['is_fb_preview'] or $_GET['item_id'])
	// ($post: get_post( 0 ), the posted post_id: none)
	const { get_body_class } = await import('../../../../../wp-includes/general-template');
	const { wp_footer, wp_head } = await import('../../../../../wp-includes/template-canvas');
	let out = '<!DOCTYPE html>\n<html lang="en-US">\n\t<head>\n\t\t<meta charset="UTF-8" />\n\n\t\t';
	out += await do_action(wp, 'et_head_meta');
	out += `\n\t\t<link rel="pingback" href="${esc_url(`${wp.siteurl}/xmlrpc.php`)}" />\n\n\t\t<script type="text/javascript">\n\t\t\tdocument.documentElement.className = 'js';\n\t\t</script>\n\n\t\t`;
	out += await wp_head(wp);
	// show_admin_bar( false ) (et_pb_register_preview_page): no toolbar and no toolbar body classes; what _wp_admin_bar_init decided
	// at template_redirect stays (the toolbar's script, style and header styles, printed above and in the footer).
	wp.globals.admin_bar = false;
	out += '\n\t\t<style type="text/css">\n\t\t\thtml {margin-top: 0 !important;}\n\t\t\t.entry-content {margin-top: -1.5em !important;}\n\t\t</style>\n\t</head>\n\t<body ';
	out += `class="${(await get_body_class(wp, wp.globals.wp_query!, wp.globals.admin_bar)).join(' ')}"`;
	out += `>\n\t\t<div id="page-container">\n\t\t\t<div id="main-content">\n\t\t\t\t<div class="container" style="${esc_attr(container_style)}">\n\t\t\t\t\t<div id="`;
	out += esc_attr(await apply_filters(wp, 'et_pb_preview_wrap_id', 'content'));
	out += '">\n\t\t\t\t\t<div class="';
	out += esc_attr(await apply_filters(wp, 'et_pb_preview_wrap_class', 'entry-content post-content entry content'));
	out += '">\n\n\t\t\t\t\t';
	if (item_id !== null) {
		const { et_theme_builder_render_library_template_preview } = await import('./frontend-builder/theme-builder/local-library');
		const { intval } = await import('./frontend-builder/theme-builder/theme-builder');
		const rendered_template = await et_theme_builder_render_library_template_preview(wp, intval(item_id));
		out += rendered_template.echoed + rendered_template.html; // (the builder's outer wrapper is echoed while the template renders)
	} else {
		out += '<p class="et-pb-preview-loading"><span>Loading preview...</span></p>';
	}
	out += '\n\t\t\t\t\t</div> <!-- .entry-content.post-content.entry -->\n\t\t\t\t\t</div> <!-- #content -->\n\t\t\t\t\t';
	out += et_builder_disabled_link_modal();
	out += '\t\t\t\t</div><!-- .container -->\n\t\t\t</div><!-- #main-content -->\n\t\t</div> <!-- #page-container -->\n\t\t';
	out += await wp_footer(wp);
	out += '\t</body>\n</html>\n';
	return out;
}

// What builder/functions.php adds for the preview page: functions.ts calls this where the builder's hooks are added.
export function et_pb_preview_hooks() {
	register_theme_templates(THEME, { [TEMPLATE]: template_preview_php });
	// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_register_preview_page 4.27.6 (its show_admin_bar( false ): in
	// the template, see there)
	add_filter('template_include', 'et_pb_register_preview_page', (wp: WP, template: string) => (is_et_pb_preview(wp) ? TEMPLATE : template), 10, THEME);
}
