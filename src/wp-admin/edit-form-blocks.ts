// ← wp-admin/edit-form-blocks.php: the block editor page, for post-new.php and post.php?action=edit.
// The editor is WordPress's own React app; the page gives it the post, the settings, and the REST
// responses it would ask for first (preloaded). What WordPress builds from its registries and the
// theme comes from block-editor.json (npm run upstream editor).
import { esc_attr, esc_html } from '../html';
import { esc_url } from '../wp-includes/formatting';
import { current_user_can } from '../wp-includes/capabilities';
import { wp_add_inline_script, wp_dequeue, wp_enqueue_script, wp_enqueue_script_module, wp_enqueue_style, wp_override_extra, wp_register, type Entry } from '../wp-includes/class-wp-scripts';
import { wp_enqueue_media, wp_set_up_cross_origin_isolation } from '../wp-includes/media';
import type { Post } from '../wp-includes/class-wp-query';
import { get_user_global_styles_post_id } from '../wp-includes/class-wp-theme-json-resolver';
import { wp_get_referer } from '../wp-includes/functions';
import { get_avatar_url } from '../wp-includes/link-template';
import { wp_create_nonce } from '../wp-includes/pluggable';
import { wp_check_post_lock, wp_set_post_lock } from '../wp-includes/post';
import { ACTIVE_THEME } from '../wp-includes/rest-api';
import { rest_preload_api_request } from '../wp-includes/rest-api/class-wp-rest-server';
import { get_user_by, get_user_meta } from '../wp-includes/user';
import editor_default from '../wp-includes/block-editor.json' with { type: 'json' };
import editor_themes from '../wp-includes/block-editor-themes.json' with { type: 'json' };
import { apply_filters, do_action } from '../wp-includes/plugin';
import { do_block_editor_meta_boxes } from './includes/template';
import { admin_url, type WP } from '../wp-settings';
import { admin_page } from './admin-header';
import { print_default_editor_scripts, wp_link_dialog } from './includes/editor-footer';

type Extra = Record<string, unknown>;
const REST_BASES: Record<string, string> = { post: 'posts', page: 'pages', wp_block: 'blocks' };
// wp_json_encode( …, JSON_HEX_TAG | JSON_UNESCAPED_SLASHES )
const json = (v: unknown) => JSON.stringify(v).replace(/[\u0080-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')).replace(/</g, '\\u003C').replace(/>/g, '\\u003E'); // non-ASCII as \\u escapes, as wp_json_encode() writes it

// @ports wp-includes/general-template.php user_can_richedit 7.2
export function user_can_richedit(wp: WP, rich_editing: string): boolean {
	if (rich_editing === 'false') return false;
	const ua = wp.req.headers.get('User-Agent') ?? '';
	return /Gecko\/|Chrome\/|Edg\/|AppleWebKit\/|Opera|OPR\//.test(ua) && !/Lynx/i.test(ua);
}

// What WordPress builds for the editor from its registries and the active theme: block-editor.json for the theme it was
// dumped with (npm run upstream editor), block-editor-themes.json for the others, per post type (npm run upstream editor-theme <slug>).
type EditorData = typeof editor_default;
function editor_data(wp: WP, type: string): EditorData {
	const theme = wp.options.get('stylesheet') ?? '';
	if (theme === editor_default.theme) return editor_default;
	const dumped = (editor_themes as unknown as { themes: Record<string, Record<string, EditorData>> }).themes[theme]?.[type];
	if (!dumped) throw new Error(`The block editor's data for the theme ${theme} (${type}) is not dumped yet (npm run upstream editor-theme ${theme}).`);
	return dumped;
}

// @ports wp-admin/edit-form-blocks.php 7.2
// @ports wp-admin/includes/meta-boxes.php register_and_do_post_meta_boxes 7.2 (the actions; WordPress's own boxes are only
// there for back compat in the block editor and are not shown, so they are not added)
// @ports wp-admin/includes/post.php the_block_editor_meta_boxes 7.2
export async function edit_form_blocks(wp: WP, post: Post, page: { title: string; hook_suffix: string; submenu_file: string }): Promise<Response> {
	const editor = editor_data(wp, post.post_type);
	wp.globals.post = post as typeof wp.globals.post; // global $post (post.php sets it up)
	const type = post.post_type, base = REST_BASES[type] ?? 'posts';
	const theme = wp.options.get('stylesheet') ?? ACTIVE_THEME; // get_stylesheet()
	const rest_path = `/wp/v2/${base}/${post.ID}`;
	// What wp-admin/admin.php has queued before post.php runs: common, and the toolbar's script and style (admin_init).
	wp_enqueue_script(wp, 'common', 'admin-bar');
	wp_enqueue_style(wp, 'admin-bar');
	wp_enqueue_script(wp, 'heartbeat', 'wp-edit-post');

	// Preload common data.
	const gs = await get_user_global_styles_post_id(wp);
	const can_edit_theme = await current_user_can(wp, 'edit_theme_options');
	const lookup = `${type === 'page' ? 'page' : `single-${type}`}${post.post_name ? `-${post.post_name}` : ''}`;
	const preload_paths: (string | [string, string])[] = [
		'/wp/v2/types?context=view', '/wp/v2/taxonomies?context=view', `${rest_path}?context=edit`, `/wp/v2/types/${type}?context=edit`, '/wp/v2/users/me',
		['/wp/v2/media', 'OPTIONS'], ['/wp/v2/pages', 'OPTIONS'], ['/wp/v2/blocks', 'OPTIONS'], ['/wp/v2/templates', 'OPTIONS'],
		`${rest_path}/autosaves?context=edit`, '/wp/v2/settings', ['/wp/v2/settings', 'OPTIONS'],
		`/wp/v2/global-styles/themes/${theme}?context=view`, `/wp/v2/global-styles/themes/${theme}/variations?context=view`,
		'/wp/v2/themes?context=edit&status=active', [`/wp/v2/global-styles/${gs}`, 'OPTIONS'], `/wp/v2/global-styles/${gs}?context=${can_edit_theme ? 'edit' : 'view'}`,
		'/wp/v2/block-patterns/categories',
		'/?_fields=description,generate_animated_image_subsizes,gmt_offset,home,image_max_bit_depth,image_sizes,image_size_threshold,image_strip_meta,name,site_icon,site_icon_url,site_logo,timezone_string,url,page_for_posts,page_on_front,show_on_front',
		`/wp/v2/templates/lookup?slug=${lookup}`, '/wp/v2/templates/lookup?slug=front-page', '/wp/v2/taxonomies?context=edit',
		[`/wp/v2/${base}`, 'OPTIONS'], `/wp/v2/view-config?kind=postType&name=${type}&_fields=form`,
		// Added by the block_editor_rest_api_preload_paths filter (entity-actions.php, entity-fields.php).
		`/wp/v2/entity-actions?kind=postType&name=${type}`, `/wp/v2/entity-fields?kind=postType&name=${type}`,
	];
	// @ports wp-includes/block-editor.php block_editor_rest_api_preload 7.2
	let preload: Record<string, unknown> = {};
	for (const path of preload_paths) preload = await rest_preload_api_request(wp, preload, path);
	wp_add_inline_script(wp, 'wp-api-fetch', `wp.apiFetch.use( wp.apiFetch.createPreloadingMiddleware( ${json(preload)} ) );`, 'after');

	wp_add_inline_script(wp, 'wp-blocks', `wp.blocks.setCategories( ${json(editor.categories)} );`);
	// Assign initial edits: a new post starts with an empty title, content and excerpt.
	const initial_edits = post.post_status === 'auto-draft' ? { title: '', content: '', excerpt: '' } : {};
	wp_add_inline_script(wp, 'wp-blocks', `wp.blocks.unstable__bootstrapServerSideBlockDefinitions(${json(editor.blocks)});`);
	wp_add_inline_script(wp, 'wp-blocks', `for ( const source of ${json(editor.bindings)} ) { wp.blocks.registerBlockBindingsSource( source ); }`);

	const meta_box_url = admin_url(wp, `post.php?post=${post.ID}&action=edit&meta-box-loader=1&meta-box-loader-nonce=${wp_create_nonce(wp, 'meta-box-loader')}`);
	wp_add_inline_script(wp, 'wp-editor', `var _wpMetaBoxUrl = ${json(meta_box_url)};`, 'before');
	wp_add_inline_script(wp, 'heartbeat', 'jQuery( function() {\n\t\twp.heartbeat.interval( 10 );\n\t} );');

	// Lock settings: someone else is editing, or the post is now ours.
	const user_id = await wp_check_post_lock(wp, post.ID);
	let post_lock: Record<string, unknown>;
	if (user_id) {
		const user = await get_user_by(wp.db, 'id', user_id);
		const details: Record<string, string> = { name: user?.display_name ?? '' };
		if (wp.options.get('show_avatars') === '1' && user) details.avatar = await get_avatar_url(wp, user.user_email, 128);
		post_lock = { isLocked: true, user: details };
	} else {
		const lock = await wp_set_post_lock(wp, post.ID);
		post_lock = { isLocked: false, activePostLock: lock ? lock.join(':') : false };
	}
	const page_values: Record<string, unknown> = {
		richEditingEnabled: user_can_richedit(wp, String(await get_user_meta(wp.db, wp.user!.ID, 'rich_editing'))),
		postLock: post_lock,
		postLockUtils: { nonce: wp_create_nonce(wp, `lock-post_${post.ID}`), unlockNonce: wp_create_nonce(wp, `update-post_${post.ID}`), ajaxUrl: admin_url(wp, 'admin-ajax.php') },
		enableCustomFields: !!(await get_user_meta(wp.db, wp.user!.ID, 'enable_custom_fields')),
	};
	const settings = JSON.parse(JSON.stringify(editor.settings).replaceAll('{{siteurl}}', wp.siteurl)) as Extra;
	for (const k of Object.keys(page_values)) settings[k] = page_values[k];
	// get_block_editor_settings(): the block_editor_settings_all filter (the dump holds what the reference's filters made; a
	// theme's filter makes its own part again from this site's state)
	const filtered = (await apply_filters(wp, 'block_editor_settings_all', settings, post)) as Extra;

	// What WordPress's editor assets change in registered scripts and styles (media, TinyMCE, block styles).
	// The block editor's screen is isolated (wp_set_up_cross_origin_isolation), so the browser can resize uploads.
	await wp_set_up_cross_origin_isolation(wp);
	await wp_enqueue_media(wp, { post, is_block_editor: true });
	wp_dequeue(wp, 'styles', ['media-views', 'imgareaselect']); // the page lists them in its own order
	wp_enqueue_script(wp, 'editor', 'quicktags', 'wplink', 'jquery-ui-autocomplete', 'media-upload');
	// (the dump's registrations and changes first: a theme's own steps below, made for this post, come after them)
	const extras = JSON.parse(JSON.stringify(editor.extra).replaceAll('{{post}}', String(post.ID))) as Record<'scripts' | 'styles', Record<string, Extra>>;
	for (const kind of ['scripts', 'styles'] as const) {
		for (const [h, entry] of Object.entries(editor.registered[kind])) wp_register(wp, kind, h, entry as Entry);
		for (const [h, fields] of Object.entries(extras[kind])) {
			// A script this request localized itself (wp_enqueue_media's _wpMediaViewsL10n): its own data, not the dump's as well.
			const { data: _dumped, ...rest } = fields as Extra;
			wp_override_extra(wp, kind, h, (kind === 'scripts' && wp.assets.data.has(h) ? rest : fields) as Extra);
		}
	}
	// do_action( 'enqueue_block_editor_assets' ): a theme's callbacks (before WordPress's own, which queue the block styles,
	// directory and format library); the styles they queue go where PHP has them, after wp-edit-post.
	const styles_before = new Set(wp.assets.styles.queue);
	await do_action(wp, 'enqueue_block_editor_assets');
	const theme_styles = wp.assets.styles.queue.filter(h => !styles_before.has(h));
	wp_dequeue(wp, 'styles', theme_styles);
	wp_enqueue_script(wp, 'wp-block-styles', 'wp-block-directory', 'wp-format-library');
	// register_and_do_post_meta_boxes()
	await do_action(wp, 'add_meta_boxes', type, post);
	await do_action(wp, `add_meta_boxes_${type}`, post);
	for (const context of ['normal', 'advanced', 'side']) await do_action(wp, 'do_meta_boxes', type, context, post);
	wp_enqueue_script_module(wp, '@wordpress/latex-to-mathml/loader');

	const init = `( function() {
	window._wpLoadBlockEditor = new Promise( function( resolve ) {
		wp.domReady( function() {
			resolve( wp.editPost.initializeEditor( 'editor', "${type}", ${post.ID}, ${json(filtered)}, ${Object.keys(initial_edits).length ? json(initial_edits) : "[]"} ) );
		} );
	} );
} )();`;
	wp_add_inline_script(wp, 'wp-edit-post', init);
	const meta_boxes: Record<string, { html: string; list: { id: string; title: string }[] }> = {};
	for (const location of ['side', 'normal', 'advanced']) meta_boxes[location] = await do_block_editor_meta_boxes(wp, type, location, post);
	const per_location = Object.fromEntries(Object.entries(meta_boxes).map(([k, v]) => [k, v.list]));
	wp_add_inline_script(wp, 'wp-edit-post', `window._wpLoadBlockEditor.then( function() {
		wp.data.dispatch( 'core/edit-post' ).setAvailableMetaBoxesPerLocation( ${json(per_location)} );
	} );`);
	wp_add_inline_script(wp, 'heartbeat', REFRESH_METABOX_NONCES);

	const referer = wp_get_referer(wp);
	const http_referer = esc_url(wp.url.pathname + wp.url.search); // wp_referer_field()
	const sortables = (location: string) => `		<form class="metabox-location-${location}" onsubmit="return false;">
			<div id="poststuff" class="sidebar-open">
				<div id="postbox-container-2" class="postbox-container">
					${meta_boxes[location].html}				</div>
			</div>
		</form>
	`;
	// @ports wp-admin/includes/post.php the_block_editor_meta_boxes 7.2 (no meta boxes)
	// @ports wp-admin/includes/post.php the_block_editor_meta_box_post_form_hidden_fields 7.2
	const body = `
<div class="block-editor">
	<h1 class="screen-reader-text hide-if-no-js">${esc_html(page.title)}</h1>
	<div id="editor" class="block-editor__container hide-if-no-js"></div>
	<div id="metaboxes" class="hidden">
			<form class="metabox-base-form">
	<input type="hidden" id="_wpnonce" name="_wpnonce" value="${wp_create_nonce(wp, `update-post_${post.ID}`)}" /><input type="hidden" name="_wp_http_referer" value="${http_referer}" />	<input type="hidden" id="user-id" name="user_ID" value="${wp.user!.ID}" />
	<input type="hidden" id="hiddenaction" name="action" value="editpost" />
	<input type="hidden" id="originalaction" name="originalaction" value="editpost" />
	<input type="hidden" id="post_type" name="post_type" value="${esc_attr(type)}" />
	<input type="hidden" id="original_post_status" name="original_post_status" value="${esc_attr(post.post_status)}" />
	<input type="hidden" id="referredby" name="referredby" value="${referer ? esc_attr(referer) : ''}" />

	${post.post_status !== 'draft' ? `<input type="hidden" name="_wp_original_http_referer" value="${esc_attr(referer)}" />` : ''}${post.post_status === 'auto-draft' ? "<input type='hidden' id='auto_draft' name='auto_draft' value='1' />" : ''}<input type='hidden' id='post_ID' name='post_ID' value='${post.ID}' /><input type="hidden" id="meta-box-order-nonce" name="meta-box-order-nonce" value="${wp_create_nonce(wp, 'meta-box-order')}" /><input type="hidden" id="closedpostboxesnonce" name="closedpostboxesnonce" value="${wp_create_nonce(wp, 'closedpostboxes')}" /><input type="hidden" id="samplepermalinknonce" name="samplepermalinknonce" value="${wp_create_nonce(wp, 'samplepermalink')}" />	</form>
	<form id="toggle-custom-fields-form" method="post" action="${admin_url(wp, 'post.php')}">
		<input type="hidden" id="toggle-custom-fields-nonce" name="toggle-custom-fields-nonce" value="${wp_create_nonce(wp, 'toggle-custom-fields')}" /><input type="hidden" name="_wp_http_referer" value="${http_referer}" />		<input type="hidden" name="action" value="toggle-custom-fields" />
	</form>
	${['side', 'normal', 'advanced'].map(sortables).join('')}		</div>

		<div class="wrap hide-if-js block-editor-no-js">
		<h1 class="wp-heading-inline">${esc_html(page.title)}</h1>
		<div class="notice notice-error"><p>The block editor requires JavaScript. Please enable JavaScript in your browser settings, or install the <a href="${admin_url(wp, `update.php?action=install-plugin&#38;plugin=classic-editor&#38;_wpnonce=${wp_create_nonce(wp, 'install-plugin_classic-editor')}`)}">Classic Editor plugin</a>.</p></div>	</div>
</div>
`;
	// admin-header.php: on post.php (not post-new.php) the title names the post (get_the_title())
	const { apply_the_title } = await import('../wp-includes/post-template');
	let post_title = page.hook_suffix === 'post.php' ? apply_the_title(post.post_title) : '';
	if (post_title && post.post_password) post_title = `Protected: ${post_title}`;
	else if (post_title && post.post_status === 'private') post_title = `Private: ${post_title}`;
	return admin_page(wp, {
		title: post_title ? `${page.title} &#8220;${post_title}&#8221;` : page.title, hook_suffix: page.hook_suffix, screen_id: type, parent_file: type === 'post' ? 'edit.php' : `edit.php?post_type=${type}`,
		submenu_file: page.submenu_file, typenow: type,
		screen: { help_tabs: [], help_sidebar: '', nonce: '' },
		scripts: [], styles: ['media-views', 'imgareaselect', 'buttons', 'editor-buttons', 'wp-edit-post', ...theme_styles, 'wp-block-directory', 'wp-format-library', 'global-styles-css-custom-properties', 'wp-block-library'],
		body,
		admin_footer: editor.media_templates.replaceAll('{{siteurl}}', wp.siteurl),
		after_scripts: A11Y_MODULE_HTML + print_default_editor_scripts() + '				' + wp_link_dialog(wp),
		body_class: 'is-fullscreen-mode',
		// @ports wp-admin/includes/misc.php wp_page_reload_on_back_button_js 7.2 (admin_print_scripts-post.php, -post-new.php)
		head: "\t<script>\n\t\tif ( typeof performance !== 'undefined' && performance.navigation && performance.navigation.type === 2 ) {\n\t\t\tdocument.location.reload( true );\n\t\t}\n\t</script>\n\t",
		editing: page.hook_suffix === 'post.php' ? post : undefined,
		is_block_editor: true,
	});
}

// @ports wp-admin/includes/post.php the_block_editor_meta_boxes 7.2 (the meta box loader's nonce refresh)
const REFRESH_METABOX_NONCES = `( function( $ ) {
		var check, timeout;

		function schedule() {
			check = false;
			window.clearTimeout( timeout );
			timeout = window.setTimeout( function() { check = true; }, 300000 );
		}

		$( document ).on( 'heartbeat-send.wp-refresh-nonces', function( e, data ) {
			var post_id, $authCheck = $( '#wp-auth-check-wrap' );

			if ( check || ( $authCheck.length && ! $authCheck.hasClass( 'hidden' ) ) ) {
				if ( ( post_id = $( '#post_ID' ).val() ) && $( '#_wpnonce' ).val() ) {
					data['wp-refresh-metabox-loader-nonces'] = {
						post_id: post_id
					};
				}
			}
		}).on( 'heartbeat-tick.wp-refresh-nonces', function( e, data ) {
			var nonces = data['wp-refresh-metabox-loader-nonces'];

			if ( nonces ) {
				if ( nonces.replace ) {
					if ( nonces.replace.metabox_loader_nonce && window._wpMetaBoxUrl && wp.url ) {
						window._wpMetaBoxUrl= wp.url.addQueryArgs( window._wpMetaBoxUrl, { 'meta-box-loader-nonce': nonces.replace.metabox_loader_nonce } );
					}

					if ( nonces.replace._wpnonce ) {
						$( '#_wpnonce' ).val( nonces.replace._wpnonce );
					}
				}
			}
		}).ready( function() {
			schedule();
		});
	} )( jQuery );`;

// @ports wp-includes/class-wp-script-modules.php WP_Script_Modules::print_a11y_script_module_html 7.2
export const A11Y_MODULE_HTML = `<div style="position:absolute;margin:-1px;padding:0;height:1px;width:1px;overflow:hidden;clip-path:inset(50%);border:0;word-wrap:normal !important;"><p id="a11y-speak-intro-text" class="a11y-speak-intro-text" hidden>Notifications</p><div id="a11y-speak-assertive" class="a11y-speak-region" aria-live="assertive" aria-relevant="additions text" aria-atomic="true"></div><div id="a11y-speak-polite" class="a11y-speak-region" aria-live="polite" aria-relevant="additions text" aria-atomic="true"></div></div>`;
