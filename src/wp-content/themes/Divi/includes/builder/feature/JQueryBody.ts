// ← wp-content/themes/Divi/includes/builder/feature/JQueryBody.php: ET_Builder_JQuery_Body moves jQuery to the footer.
// A stub in the head collects what the page hands jQuery early, and jQuery's inline script replays it once loaded.
import type { WP } from '../../../../../../wp-settings';
import { extra_of, wp_add_inline_script, wp_override_extra, wp_registered_script, type Entry } from '../../../../../../wp-includes/class-wp-scripts';
import { is_customize_preview } from '../../../../../../wp-includes/customize-preview';
import { add_action, apply_filters } from '../../../../../../wp-includes/plugin';
import { et_get_option, strval } from '../../../epanel/custom_functions';
import { THEME } from '../../../theme';

// get_all_content(): the post's content and Divi's integration code (no Theme Builder layouts yet).
async function get_all_content(wp: WP): Promise<string> {
	let all = wp.globals.post?.post_content ?? '';
	for (const integration of ['head', 'body', 'single_top', 'single_bottom']) all += strval(await et_get_option(wp, `divi_integration_${integration}`));
	return all;
}

const has_jquery_content = (content: string) => /\(jQuery|jQuery\.|jQuery\)/.test(content);

// The answer is kept for the request (a static in PHP).
const should_move = new WeakMap<WP, boolean>();
// @ports wp-content/themes/Divi/includes/builder/feature/JQueryBody.php ET_Builder_JQuery_Body::should_move_jquery 4.27.6
// (the public site, the Visual Builder and the builder's preview page)
async function should_move_jquery(wp: WP): Promise<boolean> {
	if (!should_move.has(wp)) {
		const allowed = await apply_filters(wp, 'et_builder_enable_jquery_body', true, await get_all_content(wp));
		// (imported here: frontend-builder/ loads after this file, so a static import would move other modules' callbacks)
		const in_vb = await (await import('../frontend-builder/init')).et_fb_is_enabled(wp);
		const { is_et_pb_preview } = await import('../core');
		should_move.set(wp, allowed !== false && !is_customize_preview(wp) && !is_et_pb_preview(wp) && !in_vb && (await et_get_option(wp, 'divi_enable_jquery_body', 'on')) === 'on');
	}
	return should_move.get(wp)!;
}

const deps_of = (wp: WP, h: string): string[] => wp_registered_script(wp, h)?.[1] ?? [];

// @ports wp-content/themes/Divi/includes/builder/feature/JQueryBody.php ET_Builder_JQuery_Body::has_jquery_dep 4.27.6
function has_jquery_dep(wp: WP, script: string): boolean {
	let handles: string[] | undefined = [script];
	const stack: string[][] = [];
	while (handles?.length) {
		for (const h of handles) {
			const deps = deps_of(wp, h);
			if (deps.includes('jquery-core')) return true;
			if (deps.length) stack.push(deps);
		}
		handles = stack.pop();
	}
	return false;
}

// @ports wp-content/themes/Divi/includes/builder/feature/JQueryBody.php ET_Builder_JQuery_Body::get_deps 4.27.6
function get_deps(wp: WP, scripts: string[]): string[] {
	let handles: string[] | undefined = scripts;
	let all = [...scripts];
	const stack: string[][] = [], done = new Set<string>();
	while (handles?.length) {
		for (const h of handles) {
			if (done.has(h) || !wp_registered_script(wp, h)) continue;
			const deps = deps_of(wp, h);
			if (deps.length) { all = all.concat(deps); stack.push(deps); }
			done.add(h);
		}
		handles = stack.pop();
	}
	return [...new Set(all)];
}

// @ports wp-content/themes/Divi/includes/builder/feature/JQueryBody.php ET_Builder_JQuery_Body::in_head 4.27.6
function in_head(wp: WP, h: string): boolean {
	const r: Entry | undefined = wp_registered_script(wp, h);
	return !!r && r[3] !== 1 && extra_of(wp, 'scripts', h).group !== 1;
}

// @ports wp-content/themes/Divi/includes/builder/feature/JQueryBody.php ET_Builder_JQuery_Body::wp_print_scripts 4.27.6
// When nothing in the head needs jQuery, jQuery (and what it needs) prints in the footer.
add_action('wp_print_scripts', 'ET_Builder_JQuery_Body::wp_print_scripts', async (wp: WP) => {
	if (!(await should_move_jquery(wp))) return;
	const queue = get_deps(wp, wp.assets.scripts.queue);
	const head = queue.includes('jquery-migrate') ? ['jquery-migrate'] : [];
	const mode = (await et_get_option(wp, 'divi_enable_jquery_body_super')) === 'on' ? 'super' : 'safe';
	for (const h of queue) {
		if (in_head(wp, h) && has_jquery_dep(wp, h)) {
			if (mode === 'safe' && h !== 'jquery' && h !== 'jquery-migrate') return;
			head.push(h);
		}
	}
	for (const h of queue) {
		if (has_jquery_dep(wp, h)) continue;
		const extra = extra_of(wp, 'scripts', h);
		const data = (extra.data ?? '') + (extra.before ?? []).join('') + (extra.after ?? []).join('') + (wp.assets.data.get(h) ?? '')
			+ (wp.assets.before.get(h) ?? []).join('') + (wp.assets.after.get(h) ?? []).join('');
		if (data && has_jquery_content(data)) return;
	}
	if (has_jquery_content(await get_all_content(wp))) return;
	for (const h of get_deps(wp, head)) wp_override_extra(wp, 'scripts', h, { group: 1 });
}, 99, THEME);

// @ports wp-content/themes/Divi/includes/builder/feature/JQueryBody.php ET_Builder_JQuery_Body::add_jquery_sub 4.27.6
add_action('wp_head', 'ET_Builder_JQuery_Body::add_jquery_sub', async (wp: WP) => {
	if (!(await should_move_jquery(wp)) || (await et_get_option(wp, 'divi_enable_jquery_compatibility', 'on')) !== 'on') return '';
	return `<script type="text/javascript">
			let jqueryParams=[],jQuery=function(r){return jqueryParams=[...jqueryParams,r],jQuery},$=function(r){return jqueryParams=[...jqueryParams,r],$};window.jQuery=jQuery,window.$=jQuery;let customHeadScripts=!1;jQuery.fn=jQuery.prototype={},$.fn=jQuery.prototype={},jQuery.noConflict=function(r){if(window.jQuery)return jQuery=window.jQuery,$=window.jQuery,customHeadScripts=!0,jQuery.noConflict},jQuery.ready=function(r){jqueryParams=[...jqueryParams,r]},$.ready=function(r){jqueryParams=[...jqueryParams,r]},jQuery.load=function(r){jqueryParams=[...jqueryParams,r]},$.load=function(r){jqueryParams=[...jqueryParams,r]},jQuery.fn.ready=function(r){jqueryParams=[...jqueryParams,r]},$.fn.ready=function(r){jqueryParams=[...jqueryParams,r]};</script>`;
}, 1, THEME);

// @ports wp-content/themes/Divi/includes/builder/feature/JQueryBody.php ET_Builder_JQuery_Body::remove_jquery_sub 4.27.6
add_action('wp_enqueue_scripts', 'ET_Builder_JQuery_Body::remove_jquery_sub', async (wp: WP) => {
	if (!(await should_move_jquery(wp)) || (await et_get_option(wp, 'divi_enable_jquery_compatibility', 'on')) !== 'on') return;
	wp_add_inline_script(wp, 'jquery', 'jqueryParams.length&&$.each(jqueryParams,function(e,r){if("function"==typeof r){var n=String(r);n.replace("$","jQuery");var a=new Function("return "+n)();$(document).ready(a)}});', 'after');
}, 10, THEME);
