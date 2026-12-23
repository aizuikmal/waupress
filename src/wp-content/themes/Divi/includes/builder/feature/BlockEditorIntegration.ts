// ← wp-content/themes/Divi/includes/builder/feature/BlockEditorIntegration.php: what the builder adds around the block
// editor. Here the posts lists' parts: the "Edit With Divi" row link, the Divi entry of the Add New menu, the "Divi" post
// state. The links open the Visual Builder (Feature 10h).
import type { WP } from '../../../../../../wp-settings';
import type { Post } from '../../../../../../wp-includes/class-wp-query';
import { esc_attr } from '../../../../../../html';
import { draft_or_post_title } from '../../../../../../wp-admin/includes/class-wp-posts-list-table';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { add_query_arg } from '../../../../../../wp-includes/functions';
import { get_edit_post_link, get_permalink } from '../../../../../../wp-includes/link-template';
import { wp_create_nonce } from '../../../../../../wp-includes/pluggable';
import { add_action, add_filter } from '../../../../../../wp-includes/plugin';
import { admin_url } from '../../../../../../wp-settings';
import { THEME } from '../../../theme';
import { brand_theme } from '../../../../../../brand';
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
