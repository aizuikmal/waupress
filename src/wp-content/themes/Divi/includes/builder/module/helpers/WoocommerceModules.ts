// ← wp-content/themes/Divi/includes/builder/module/helpers/WoocommerceModules.php: ET_Builder_Module_Helper_Woocommerce_Modules,
// the WooCommerce modules' helpers. Ported: the Theme Builder template of a body layout (ETBuilderBackendDynamic's wooCommerce).
import type { WP } from '../../../../../../../wp-settings';
import { the_post } from '../../../../../../../wp-includes/class-wp-query';

// @ports wp-content/themes/Divi/includes/builder/module/helpers/WoocommerceModules.php ET_Builder_Module_Helper_Woocommerce_Modules::get_tb_template_id_by_current_page_id 4.27.6
// (WP_Query's defaults for a post type that is not public: published templates, private ones for a user who may read them,
// newest first). As in PHP, the loop calls the global the_post(), so it is the main query's next post whose id it returns once a
// template has the post as its body layout (the layout itself in the Theme Builder's builder: its loop has not run), and the
// main loop stays advanced; wp_reset_postdata() puts back that same post.
export async function get_tb_template_id_by_current_page_id(wp: WP, post_id: number): Promise<number | false | undefined> {
	if (!post_id) return undefined;
	const { current_user_can } = await import('../../../../../../../wp-includes/capabilities');
	const statuses = ["'publish'", ...((await current_user_can(wp, 'read_private_posts')) ? ["'private'"] : [])].join(', ');
	const found = await wp.db.prepare(`SELECT p.ID FROM wp_posts p JOIN wp_postmeta m ON m.post_id = p.ID WHERE p.post_type = 'et_template' AND p.post_status IN (${statuses}) AND m.meta_key = '_et_body_layout_id' AND m.meta_value = ? ORDER BY p.post_date DESC, p.ID DESC LIMIT 1`).bind(String(post_id)).first<{ ID: number }>();
	let template_id: number | false = 0;
	if (found) {
		the_post(wp);
		template_id = wp.globals.post?.ID ?? false; // get_the_ID()
	}
	// wp_reset_postdata(): the main query's post, the one the_post() set.
	return template_id;
}
