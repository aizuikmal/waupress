// ← wp-content/themes/Divi/includes/builder/feature/ClassicEditor.php: Divi's switch to WordPress's classic editor (Theme
// Options → Builder → Enable Classic Editor, or ?et_classic_editor): posts and pages then leave the block editor, and the
// backend builder (BFB) shows in the classic screen. WordPress's classic screen for posts is not ported yet (post.ts).
import type { WP } from '../../../../../../wp-settings';
import { add_filter } from '../../../../../../wp-includes/plugin';
import { et_get_option } from '../../../epanel/custom_functions';
import { THEME } from '../../../theme';
import { register_theme_rich_editor } from '../../../../../../wp-admin/includes/editor-footer';
import CLASSIC from './classic-editor.json' with { type: 'json' };

// @ports wp-content/themes/Divi/includes/builder/feature/ClassicEditor.php ET_Builder_Classic_Editor::register_actions 4.27.6
// (WordPress 5+, no Gutenberg plugin: use_block_editor_for_post_type at 100 when the classic editor is on)
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_enable_classic_editor 4.27.6
export function et_builder_classic_editor_register_actions() {
	add_filter('use_block_editor_for_post_type', 'ET_Builder_Classic_Editor::__return_false', async (wp: WP, use: boolean) => {
		const enable = wp.url.searchParams.has('et_classic_editor') || (await et_get_option(wp, 'et_enable_classic_editor', 'off')) === 'on';
		return enable ? false : use;
	}, 100, THEME);
}

// WordPress's Visual editor on the classic screen, as the reference prints it with Divi (its TinyMCE buttons, plugins and
// editor styles): classic-editor.json's `rich`, and `rich_unused` where the backend builder's assets did not call
// wp_enqueue_editor() (a page not using the builder), npm run upstream divi-classic
if (CLASSIC.rich) register_theme_rich_editor(THEME, { ...CLASSIC.rich, plain_editor_js: (CLASSIC as { rich_unused?: { editor_js: string } }).rich_unused?.editor_js });
