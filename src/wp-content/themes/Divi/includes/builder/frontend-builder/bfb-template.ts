// ← wp-content/themes/Divi/includes/builder/frontend-builder/bfb-template.php: the backend builder's frame
// (/<page>/?et_fb=1&et_bfb=1, the iframe in the classic editor's Divi Builder box): the Visual Builder app (10h1) in the
// BFB's shell, no header, footer or toolbar. The app itself is the Visual Builder's (view.ts, assets.ts, helpers.ts) with its
// backend builder branches (is_BFB, no boot.js split, limited mode).
import { is_admin, type WP } from '../../../../../../wp-settings';
import { esc_attr } from '../../../../../../html';
import { add_filter, do_action } from '../../../../../../wp-includes/plugin';
import { register_theme_templates } from '../../../..';
import { BUILDER_FRAMEWORK, THEME } from '../../../theme';

const TEMPLATE = 'includes/builder/frontend-builder/bfb-template.php';

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/bfb-template.php 4.27.6
async function bfb_template_php(wp: WP): Promise<string> {
	// (imported here: these modules add hooks when they load)
	const { have_posts, the_post } = await import('../../../../../../wp-includes/class-wp-query');
	const { get_body_class } = await import('../../../../../../wp-includes/general-template');
	const { the_content } = await import('../../../../../../wp-includes/post-template');
	const { wp_footer, wp_head } = await import('../../../../../../wp-includes/template-canvas');
	const { post_class } = await import('../../../post-class');
	const { et_builder_add_builder_inner_content_class } = await import('../core');
	const q = wp.globals.wp_query!;
	let out = '<!DOCTYPE html>\n<html lang="en-US" style="margin-top: 0 !important;">\n<head>\n\t<meta charset="UTF-8"/>\n\t';
	out += await do_action(wp, 'et_head_meta');
	// apply_filters( 'et_builder_inner_content_class', array( 'et_builder_inner_content' ) ): Divi's gutters class.
	const inner_classes = (await et_builder_add_builder_inner_content_class(wp, ['et_builder_inner_content'])).join(' ');
	out += "\n\t<script type=\"text/javascript\">\n\t\tdocument.documentElement.className = 'js';\n\t</script>\n\n\t";
	out += await wp_head(wp);
	// show_admin_bar( false ): no toolbar and no toolbar body classes. What _wp_admin_bar_init decided at template_redirect stays:
	// the toolbar's script, style and its header styles (wp_enqueue_scripts callbacks added there; admin_bar_styles here).
	wp.globals.admin_bar = false;
	out += `</head>\n<body class="${(await get_body_class(wp, q, false)).join(' ')}">\n\t`;
	if (!q.is_single || !have_posts(wp)) {
		out += `\t\t<article id="post-0">\n\t\t\t<div id="page-container-bfb" class="entry-content">\n\t\t\t\t<div id="et-boc" class="et-boc">\n\t\t\t\t\t<div class="et-l">\n\t\t\t\t\t\t<div class="${esc_attr(inner_classes)}">\n\t\t\t\t\t\t\t<div id="et-fb-app"></div>\n\t\t\t\t\t\t</div>\n\t\t\t\t\t</div>\n\t\t\t\t</div>\n\t\t\t</div>\n\t\t</article>\n\t`;
	}
	out += '\t';
	while (have_posts(wp)) {
		const post = the_post(wp);
		out += `\t\t<article id="post-${post.ID}" ${await post_class(wp, '')}>\n\t\t\t<div id="page-container-bfb" class="entry-content">\n\t\t\t\t`;
		out += await the_content(wp, post);
		out += '\t\t\t</div>\n\t\t</article>\n\t';
	}
	out += '\t<div class="bfb-template-footer" style="display: none;">\n\t\t';
	out += await wp_footer(wp);
	out += '\t</div>\n</body>\n</html>\n';
	return out;
}

export function et_bfb_frame_hooks() {
	register_theme_templates(THEME, { [TEMPLATE]: bfb_template_php });

	// @ports wp-content/themes/Divi/includes/builder/frontend-builder/view.php et_builder_maybe_include_bfb_template 4.27.6 (a Cloud
	// item's template throws)
	add_filter('template_include', 'et_builder_maybe_include_bfb_template', async (wp: WP, template: string) => {
		const { et_builder_bfb_enabled } = await import('../core');
		if ((await et_builder_bfb_enabled(wp)) && !is_admin(wp)) return TEMPLATE;
		if (wp.url.searchParams.has('cloudItem')) throw new Error("BINA's Divi Cloud item editor (templates/block-layout-preview.php) is not ported yet.");
		return template;
	}, 99, BUILDER_FRAMEWORK);
}
