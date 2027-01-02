// ← wp-content/themes/Divi/includes/builder/frontend-builder/assets.php: the Visual Builder app's scripts and styles on the page
// it opens on, and the et-cache files it boots from (the builder's static helpers and its modules' definitions, written on
// demand per language and post type). What Divi's asset steps register comes from the reference (dump.ts); the files'
// contents too, with this site's URL. Added by et_builder_load_frontend_builder() (init.ts).
import type { WP } from '../../../../../../wp-settings';
import type { ThemeAjaxRequest } from '../../../../../../wp-admin/admin-ajax';
import { esc_url, sanitize_text_field } from '../../../../../../wp-includes/formatting';
import { can_post } from '../../../../../../wp-includes/capabilities';
import { wp_create_nonce, wp_verify_nonce } from '../../../../../../wp-includes/pluggable';
import { html_entity_decode, wp_enqueue_script, wp_override_extra } from '../../../../../../wp-includes/class-wp-scripts';
import { get_the_title } from '../../../../../../wp-includes/post-template';
import { add_action, add_filter } from '../../../../../../wp-includes/plugin';
import { get_post } from '../../../../../../wp-includes/post';
import { apply_dumped_assets, type DumpedAssets } from '../../../core/dumped-assets';
import { BUILDER_FRAMEWORK } from '../../../theme';
import { vb_dump, vb_tb_dump } from './dump';
import { et_fb_backend_helpers } from './helpers';
import { ET_FB_ENABLED, et_builder_bfb_enabled, et_builder_tb_enabled, not_ported_builder_types } from './init';
import { et_theme_builder_is_layout_post_type } from './theme-builder/theme-builder';

// The requests whose app scripts load in the app window only (et_fb_app_src on script_loader_tag).
const app_window = new WeakSet<WP>();
// The requests et_fb_enqueue_assets ran on (what its footer callbacks were added for).
const enqueued = new WeakSet<WP>();

// get_user_locale(), sanitize_file_name()'d: the et-cache folder of the files (no per-user languages here).
const user_locale = (_wp: WP) => 'en_US';
// et_core_cache_dir()->url
const cache_url = (wp: WP) => `${wp.siteurl}/wp-content/et-cache`;

// A cached file's contents, as et_fb_get_asset_helpers / et_fb_get_asset_definitions make them for this site.
function asset_contents(wp: WP, prefix: 'helpers' | 'definitions', post_type: string): string {
	// (a Divi Library item's are the page's: the dump of its Visual Builder checks)
	const files = vb_dump().files[post_type === 'et_pb_layout' ? 'page' : post_type];
	if (!files) throw new Error(`BINA's Visual Builder for the post type "${post_type}" is not ported yet (not in the dump).`);
	// et_fb_remove_site_url_protocol(): the site URL without its protocol, inside JSON.
	return files[prefix].replaceAll('{{siteurl_noproto}}', wp.siteurl.replace(/^\w+:/, '').replaceAll('/', '\\/'));
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/assets.php et_fb_get_dynamic_asset 4.27.6 (in R2; files kept
// in key order, as glob() lists them; ET_BUILDER_PURGE_OLD_CACHED_ASSETS on, ET_BUILDER_KEEP_OLDEST_CACHED_ASSETS off)
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_cache_post_type 4.27.6
// (the et_builder_cache_post_type filter's one callback: a Theme Builder layout's files are the pages')
export async function et_fb_get_dynamic_asset(wp: WP, prefix: 'helpers' | 'definitions', post_type: string, update = false): Promise<{ url: string | false; updated: boolean }> {
	if (et_theme_builder_is_layout_post_type(post_type)) post_type = 'page';
	post_type = sanitize_text_field(post_type).replace(/[^\w.-]/g, ''); // sanitize_file_name()
	const lang = user_locale(wp);
	const dir = `wp-content/et-cache/${lang}`;
	const files = (await wp.env.UPLOADS.list({ prefix: `${dir}/${prefix}-${post_type}-` })).objects.map(o => o.key).sort();
	let exists = files.length > 0;
	let uniq = exists ? files[0].replace(/\.js$/, '').split('-').reverse()[0] : '';
	let updated = false;
	if (update || !exists) {
		const content = asset_contents(wp, prefix, post_type);
		if (exists && update) update = (await (await wp.env.UPLOADS.get(files[0]))?.text()) !== content;
		if (update || !exists) {
			if (files.length) await wp.env.UPLOADS.delete(files); // the old versions
			uniq = String(Date.now() / 1000).replace('.', ''); // str_replace( '.', '', (string) microtime( true ) )
			await wp.env.UPLOADS.put(`${dir}/${prefix}-${post_type}-${uniq}.js`, content, { httpMetadata: { contentType: 'application/javascript' } });
			updated = true;
			exists = true;
		}
	}
	return { url: exists ? `${cache_url(wp)}/${lang}/${prefix}-${post_type}-${uniq}.js` : false, updated };
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/assets.php et_fb_enqueue_assets 4.27.6 (a production build
// with the cached helpers, not the Theme Builder: the top window boots boot.js and the app window gets the bundle; in the
// backend builder's frame the bundle loads in the frame itself, no boot mode; what the steps register and queue is the dump's,
// ETBuilderBackendDynamic is made by helpers.ts)
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/assets.php et_fb_load_portability 4.27.6 (in the dumped step)
export async function et_fb_enqueue_assets(wp: WP) {
	await not_ported_builder_types(wp);
	const post_type = wp.globals.post?.post_type ?? 'post';
	const urls: Record<string, string> = {};
	for (const prefix of ['helpers', 'definitions'] as const) {
		const { url } = await et_fb_get_dynamic_asset(wp, prefix, post_type);
		if (!url) throw new Error(`BINA's Visual Builder could not write its ${prefix} file.`);
		urls[prefix] = url;
	}
	const post = wp.globals.post!;
	// The Theme Builder's Visual Builder (its own dump) boots in one window: the bundle itself, not boot.js and the app window's scripts.
	const tb = await et_builder_tb_enabled(wp);
	let text = JSON.stringify((tb ? vb_tb_dump(post.post_type) : vb_dump()).steps.enqueue_assets);
	// @ports wp-content/themes/Divi/ai-app/ai-app.php ET_AI_App::get_ai_app_helpers 4.27.6 (et_ai_data's site name, tagline and post
	// type: the site's name and tagline only for a page; a name or tagline that needs escaping throws)
	if (!tb) {
		const ai = /\\"site_name\\":\\"(?:[^"\\]|\\\\.)*?\\",\\"site_description\\":\\"(?:[^"\\]|\\\\.)*?\\",\\"page_name\\":\\"\{\{page:title\}\}\\",\\"post_type\\":\\"page\\"/;
		if (!ai.test(text)) throw new Error("The Visual Builder dump's AI app data is not where expected.");
		const page = post.post_type === 'page';
		const tagline = wp.options.get('blogdescription') ?? '';
		const name = page ? wp.options.get('blogname') ?? '' : '';
		const description = page && tagline !== 'Just another WordPress site' ? tagline : '';
		if (/[&<>"'\\/\u0080-\uffff]/.test(name + description)) throw new Error("BINA's Visual Builder AI data for a site name or tagline that needs escaping is not ported yet.");
		text = text.replace(ai, `\\"site_name\\":\\"${name}\\",\\"site_description\\":\\"${description}\\",\\"page_name\\":\\"{{page:title}}\\",\\"post_type\\":\\"${post.post_type}\\"`);
	}
	// The page's own value in the step: et_ai_data's page_name, get_the_title() (wp_localize_script decodes its entities, then
	// wp_json_encode( JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ) in the script's data, itself a string of the step's JSON text).
	const page_name = JSON.stringify(html_entity_decode(get_the_title(post, wp))).slice(1, -1)
		.replace(/[\u0080-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')).replace(/</g, '\\u003C').replace(/>/g, '\\u003E');
	text = text.replaceAll('\\"page_name\\":\\"{{page:title}}\\"', () => `\\"page_name\\":\\"${JSON.stringify(page_name).slice(1, -1)}\\"`);
	if (text.includes('{{page:')) throw new Error("The Visual Builder dump's assets step has a page value not filled in.");
	const step = JSON.parse(text.replaceAll('{{et_cache:helpers}}', urls.helpers).replaceAll('{{et_cache:definitions}}', urls.definitions)) as DumpedAssets;
	const bfb = await et_builder_bfb_enabled(wp);
	// et_fb_enqueue_bundle( 'et-frontend-builder', 'bundle.js', … ) in the backend builder's frame (the dump's is boot.js)
	if (bfb) {
		const entry = step.registered.scripts['et-frontend-builder'];
		entry[0] = String(entry[0]).replace('/build/boot.js', '/build/bundle.js');
	}
	apply_dumped_assets(wp, step);
	// @ports wp-includes/general-template.php wp_heartbeat_settings 7.2 (the public site: the ajax URL, relative, then the nonce;
	// the registry's own settings are wp-admin's)
	wp_override_extra(wp, 'scripts', 'heartbeat', { data: `var heartbeatSettings = ${JSON.stringify({ ajaxurl: '/wp-admin/admin-ajax.php', ...(wp.user ? { nonce: wp_create_nonce(wp, 'heartbeat-nonce') } : {}) })};` });
	enqueued.add(wp);
	if (!tb && !bfb) app_window.add(wp);
	// do_action( 'et_fb_enqueue_assets' ): et_fb_backend_helpers (et_fb_backend_helpers_boot: only where boot.js boots the app).
	await et_fb_backend_helpers(wp, !tb && !bfb);
}

export function register_assets_hooks() {
	// @ports wp-content/themes/Divi/includes/builder/framework.php et_builder_enqueue_assets_head 4.27.6 (wp_enqueue_media() for no
	// post, then the dumped step: the builder's media library script)
	add_action('wp_enqueue_scripts', 'et_builder_enqueue_assets_head', async (wp: WP) => {
		if (!(await ET_FB_ENABLED(wp))) return;
		// (imported here: media.ts adds hooks when it loads)
		const { wp_enqueue_media } = await import('../../../../../../wp-includes/media');
		await wp_enqueue_media(wp);
		apply_dumped_assets(wp, vb_dump().steps.assets_head);
	}, 99999999, BUILDER_FRAMEWORK);

	// @ports wp-includes/media.php wp_enqueue_media 7.2 (its add_action( 'wp_footer', 'wp_print_media_templates' ): added while
	// wp_enqueue_scripts runs, so after every callback on wp_footer 10 added before, et_fb_wp_footer among them)
	add_action('wp_footer', 'wp_print_media_templates', async (wp: WP) => {
		if (!(await ET_FB_ENABLED(wp))) return '';
		// (imported here: media.ts adds hooks when it loads)
		const { wp_print_media_templates } = await import('../../../../../../wp-includes/media');
		return wp_print_media_templates(wp);
	}, 10, BUILDER_FRAMEWORK);

	// @ports wp-content/themes/Divi/includes/builder/framework.php et_builder_enqueue_assets_main 4.27.6 (the dumped step)
	// @ports wp-content/themes/Divi/includes/builder/frontend-builder/assets.php et_fb_disable_admin_bar_style 4.27.6 (the toolbar's
	// callback becomes __return_false, so wp_enqueue_admin_bar_bump_styles adds no bump CSS: the bump CSS is taken back here)
	add_action('wp_enqueue_scripts', 'et_builder_enqueue_assets_main', async (wp: WP) => {
		if (!(await ET_FB_ENABLED(wp))) return;
		// (the Theme Builder's: the top window's stylesheet is no dependency there; nor in the backend builder's frame)
		const step = structuredClone((await et_builder_tb_enabled(wp)) ? vb_tb_dump(wp.globals.post?.post_type).steps.assets_main : vb_dump().steps.assets_main);
		if (await et_builder_bfb_enabled(wp)) {
			const entry = step.registered.styles['et-frontend-builder'];
			entry[1] = (entry[1] as string[]).filter(dep => dep !== 'et-fb-top-window');
		}
		apply_dumped_assets(wp, step);
		const bar = wp.assets.style_after.get('admin-bar');
		if (bar) wp.assets.style_after.set('admin-bar', bar.filter(css => !css.includes('html { margin-top: 32px !important; }')));
	}, 99999999, BUILDER_FRAMEWORK);

	// @ports wp-content/themes/Divi/includes/builder/frontend-builder/assets.php et_fb_app_src 4.27.6
	// @ports wp-content/themes/Divi/includes/builder/frontend-builder/assets.php et_fb_app_only_bundle_deps 4.27.6 (the dump's list)
	// (et_fb_disable_google_maps_script changes nothing: WordPress 7.2's script tags have no type attribute)
	add_filter('script_loader_tag', 'et_fb_app_src', (wp: WP, tag: string, handle: string, src: string) => {
		if (!app_window.has(wp)) return tag;
		if (handle === 'et-frontend-builder') return tag.replaceAll('src=', `data-et-vb-app-src="${esc_url(src.replace('boot.js', 'bundle.js'))}" src=`);
		if (vb_dump().app_only_deps.includes(handle)) return `<script data-et-vb-app-src="${esc_url(src)}"></script>`;
		return tag;
	}, 10, BUILDER_FRAMEWORK);

	// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_maybe_ensure_heartbeat_script 4.27.6 (wp_footer 19, the
	// Visual Builder: heartbeat is queued as the app's dependency; autosave is not, so it is queued, as WordPress registers it)
	add_action('wp_footer', 'et_builder_maybe_ensure_heartbeat_script', async (wp: WP) => {
		if (!wp.url.searchParams.get('et_fb') || !enqueued.has(wp)) return '';
		// The backend builder's frame: no autosave (it has no #content / #excerpt / #title; the top window has it), heartbeat queued.
		if (wp.url.searchParams.get('et_bfb') === '1') return '';
		wp_enqueue_script(wp, 'autosave');
		return '';
	}, 19, BUILDER_FRAMEWORK);

	// @ports wp-content/themes/Divi/includes/builder/frontend-builder/assets.php et_fb_output_wp_auth_check_html 4.27.6
	add_action('wp_print_footer_scripts', 'et_fb_output_wp_auth_check_html', async (wp: WP) => {
		if (!enqueued.has(wp)) return '';
		// (imported here: admin-header.ts adds hooks when it loads)
		const { wp_auth_check_html } = await import('../../../../../../wp-admin/admin-header');
		return wp_auth_check_html(wp).replaceAll('<button type="button"', '<a href="#"').replaceAll('</button>', '</a>');
	}, 5, BUILDER_FRAMEWORK);

	// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_update_builder_assets 4.27.6 (no modules cache file here)
	// (added with the other hooks: functions.php adds it when it loads, and it is the only callback on its hook)
	add_action('wp_ajax_et_fb_update_builder_assets', 'et_fb_update_builder_assets', async (wp: WP, r: ThemeAjaxRequest) => {
		const die = (body: string) => { r.died = { status: 200 }; return body; };
		const str = (v: unknown) => (typeof v === 'string' ? v : '');
		if (!wp_verify_nonce(wp, str(r.post.et_fb_helper_nonce) || null, 'et_fb_update_helper_assets_nonce')) return die('-1');
		const post_id = sanitize_text_field(str(r.post.et_post_id));
		const post = /^\d+$/.test(post_id) ? await get_post(wp, Number(post_id)) : null;
		if (!post || !(await can_post(wp, post, 'edit'))) return die('-1'); // current_user_can( 'edit_post', $post_id )
		const post_type = str(r.post.et_post_type) ? sanitize_text_field(str(r.post.et_post_type)) : 'post';
		const helpers = await et_fb_get_dynamic_asset(wp, 'helpers', post_type, true);
		const definitions = await et_fb_get_dynamic_asset(wp, 'definitions', post_type, true);
		return die(JSON.stringify({ helpers, definitions }).replaceAll('/', '\\/')); // wp_json_encode(): escaped slashes
	}, 10, BUILDER_FRAMEWORK);
}
