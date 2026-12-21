// ← wp-content/themes/Divi/includes/builder/core.php: the builder's helpers the theme's pages ask (is this post built
// with the builder, are its styles wrapped for a custom post type).
import type { WP } from '../../../../../wp-settings';
import { add_filter } from '../../../../../wp-includes/plugin';
import { get_post, get_post_meta, register_post_type } from '../../../../../wp-includes/post';
import { THEME } from '../../theme';

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_is_pagebuilder_used 4.27.6
export async function et_pb_is_pagebuilder_used(wp: WP, page_id: number): Promise<boolean> {
	if ((await get_post_meta(wp, page_id, '_et_pb_use_builder')) === 'on') return true;
	const type = page_id ? (await get_post(wp, page_id))?.post_type : undefined;
	return type === 'et_pb_layout' || type === 'layout';
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_default_post_types 4.27.6
const DEFAULT_POST_TYPES = ['post', 'page', 'project', 'et_pb_layout'];

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_should_wrap_styles 4.27.6 (no custom post types are
// registered here: only a post of another type built with the builder)
export async function et_builder_should_wrap_styles(wp: WP): Promise<boolean> {
	const post = wp.globals.post;
	if (!post || !wp.globals.wp_query?.is_singular || DEFAULT_POST_TYPES.includes(post.post_type)) return false;
	return et_pb_is_pagebuilder_used(wp, post.ID);
}

// @ports wp-content/themes/Divi/includes/builder/core.php wp_img_tag_add_auto_sizes 4.27.6 (Divi turns WordPress's
// auto-sizes off: it lazy-loads its own way)
add_filter('wp_img_tag_add_auto_sizes', '__return_false', () => false, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_register_posttypes 4.27.6 (the project post type, for now
// what the toolbar and screens read; its taxonomies come with the builder's screens)
register_post_type(THEME, { name: 'project', labels: { name: 'Projects', singular_name: 'Project' }, public: true, capability_type: 'post' });
