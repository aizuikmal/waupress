// ← wp-content/themes/Divi/includes/builder/frontend-builder/init.php (and the checks it relies on from core.php): whether
// this request opens the Visual Builder (ET_FB_ENABLED), and the hooks Divi adds then (view.php, assets.php).
//
// Divi loads the Visual Builder's files on the `wp` action, once the main query has run, and only when ET_FB_ENABLED. Here
// the hooks are added once, when functions.ts has added all of its own (et_builder_load_frontend_builder, at its end: the
// same order as in PHP, where they come after every theme callback added before `wp`), and each one checks ET_FB_ENABLED
// for the request. This file adds no hooks when it loads, so importing it does not move anyone's callbacks.
import { is_admin, type WP } from '../../../../../../wp-settings';
import { can_post, current_user_can } from '../../../../../../wp-includes/capabilities';
import { is_customize_preview } from '../../../../../../wp-includes/customize-preview';
import { get_option } from '../../../../../../wp-includes/option';
import { et_builder_bfb_enabled, et_pb_is_allowed, et_pb_is_pagebuilder_used } from '../core';
import { register_assets_hooks } from './assets';
import { register_view_hooks } from './view';
import { et_theme_builder_is_layout_post_type } from './theme-builder/theme-builder';
import { add_filter } from '../../../../../../wp-includes/plugin';
import { BUILDER_FRAMEWORK } from '../../../theme';

// et_fb_is_enabled()'s static cache, per request and post.
const cache = new WeakMap<WP, Map<number | false, boolean>>();

// @ports wp-content/themes/Divi/includes/builder/core.php et_fb_is_enabled 4.27.6 (the public site: wp-admin never opens it;
// no et_fb_is_enabled filters; no Theme Builder templates yet, so et_fb_is_theme_builder_used_on_page() is false)
export async function et_fb_is_enabled(wp: WP, post_id: number | false = false): Promise<boolean> {
	if (!post_id) post_id = wp.globals.post?.ID ?? false;
	if (!wp.url.searchParams.get('et_fb')) return false; // empty( $_GET['et_fb'] )
	let seen = cache.get(wp);
	if (!seen) cache.set(wp, seen = new Map());
	if (seen.has(post_id)) return seen.get(post_id)!;
	seen.set(post_id, false);
	if (is_admin(wp)) return false;
	if (is_customize_preview(wp)) return false;
	if (!(await current_user_can(wp, 'edit_posts'))) return false;
	if (!post_id || !(await et_pb_is_pagebuilder_used(wp, post_id))) return false;
	const post = wp.globals.post;
	if (wp.globals.wp_query?.is_singular && !(post && post.ID === post_id && await can_post(wp, post, 'edit'))) return false;
	if (!wp.globals.wp_query?.is_singular && !(await et_pb_is_allowed(wp, 'theme_builder'))) return false;
	if (!(await et_pb_is_allowed(wp, 'use_visual_builder'))) return false;
	seen.set(post_id, true);
	return true;
}

// @ports wp-content/themes/Divi/core/functions.php et_core_is_fb_enabled 4.27.6 (et_fb_is_enabled exists)
export const et_core_is_fb_enabled = (wp: WP) => et_fb_is_enabled(wp);

// define( 'ET_FB_ENABLED', et_core_is_fb_enabled() ): decided once, after the main query (the `wp` action).
const enabled = new WeakMap<WP, Promise<boolean>>();
export function ET_FB_ENABLED(wp: WP): Promise<boolean> {
	if (!wp.globals.wp_query) return Promise.resolve(false); // before the main query (and wp-admin): no `wp` action yet
	if (!enabled.has(wp)) enabled.set(wp, et_core_is_fb_enabled(wp));
	return enabled.get(wp)!;
}

// et_builder_bfb_enabled: in core.ts (wp-admin's post.php too), re-exported for the frame's callers here.
export { et_builder_bfb_enabled };

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_tb_enabled 4.27.6 (no Layout Block previews)
export async function et_builder_tb_enabled(wp: WP): Promise<boolean> {
	return await et_core_is_fb_enabled(wp) && await et_pb_is_allowed(wp, 'theme_builder') && wp.url.searchParams.get('et_tb') === '1';
}

// The Theme Builder's Visual Builder opens on its layouts (10h7b); the backend builder's frame is ported (bfb-template.ts).
export async function not_ported_builder_types(wp: WP) {
	if (await et_builder_tb_enabled(wp) && !et_theme_builder_is_layout_post_type(wp.globals.post?.post_type ?? '')) throw new Error("BINA's Visual Builder in the Theme Builder (?et_tb) on a page that is not a layout is not ported yet.");
}

// @ports wp-content/themes/Divi/includes/builder/framework.php et_builder_load_frontend_builder 4.27.6 (the hooks of init.php,
// view.php and assets.php; each checks ET_FB_ENABLED; no memory limit here)
export function et_builder_load_frontend_builder() {
	// @ports wp-content/themes/Divi/includes/builder/frontend-builder/init.php et_fb_redirect_post_location 4.27.6
	// Redirect admin post to FB builder if set: the classic screen's "Build On The Front End" (the app saves the post first).
	add_filter('redirect_post_location', 'et_fb_redirect_post_location', (wp: WP, location: string) => {
		const to = wp.globals.post_data?.['et-fb-builder-redirect'];
		return is_admin(wp) && to !== undefined && to !== null ? String(to) : location;
	}, 10, BUILDER_FRAMEWORK);
	register_view_hooks();
	register_assets_hooks();
}
