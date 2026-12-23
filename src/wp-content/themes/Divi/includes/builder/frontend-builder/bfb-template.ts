// ← wp-content/themes/Divi/includes/builder/frontend-builder/bfb-template.php: the backend builder's frame
// (/<page>/?et_fb=1&et_bfb=1, the iframe in the classic editor's Divi Builder box): the Visual Builder app (10h1) in the
// BFB's shell. Not ported yet: the frame answers with the 10h1 stub below.
import type { WP } from '../../../../../../wp-settings';
import { add_action } from '../../../../../../wp-includes/plugin';
import { THEME } from '../../../theme';

// The Visual Builder app's data for the frame (ETBuilderBackendDynamic and the et-cache helpers / definitions): Feature
// 10h1, drafted in its own worktree. Replaced by its et_fb_get_dynamic_backend_helpers when that lands.
export function et_fb_app_data_stub(_wp: WP): never {
	throw new Error("BINA's Visual Builder app data (the backend builder's frame, ?et_bfb=1) is not ported yet (10h1).");
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/bfb-template.php 4.27.6 (the frame: et_builder_bfb_enabled()
// on the front end, i.e. ?et_bfb=1, with ?et_fb=1 for a user who may use the builder)
export function et_bfb_frame_hooks() {
	add_action('init', 'et_bfb_frame (10h1 stub)', async (wp: WP) => {
		if (wp.url.pathname.startsWith('/wp-admin/') || wp.url.searchParams.get('et_fb') !== '1' || !wp.user) return;
		const { et_builder_bfb_enabled } = await import('../core');
		if (await et_builder_bfb_enabled(wp)) et_fb_app_data_stub(wp);
	}, 10, THEME);
}
