// ← wp-admin/site-editor.php: the Site Editor (Appearance > Editor). WordPress's own React app; the page gives it
// the editor settings and the REST responses it asks for first (preloaded). What WordPress builds from the theme's
// PHP (template types, editor styles, block styles) is in site-editor.json (npm run upstream site-editor); what comes
// from theme.json and the user's styles is made here, so the editor shows the current styles.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { html as h } from '../html';
import { current_user_can } from '../wp-includes/capabilities';
import { wp_add_inline_script, wp_enqueue_script, wp_enqueue_script_module, wp_enqueue_style, wp_override_extra, wp_register, type Entry } from '../wp-includes/class-wp-scripts';
import { wp_enqueue_media } from '../wp-includes/media';
import { get_user_global_styles_post_id } from '../wp-includes/class-wp-theme-json-resolver';
import { wp_die } from '../wp-includes/functions';
import { wp_create_nonce } from '../wp-includes/pluggable';
import { get_post } from '../wp-includes/post';
import { wp_get_global_settings, wp_get_global_stylesheet } from '../wp-includes/global-styles-and-settings';
import { rest_preload_api_request } from '../wp-includes/rest-api/class-wp-rest-server';
import editor from '../wp-includes/block-editor.json' with { type: 'json' };
import dump from './site-editor.json' with { type: 'json' };
import type { WP } from '../wp-settings';
import { admin_page } from './admin-header';
import { A11Y_MODULE_HTML } from './edit-form-blocks';
import { wp_redirect } from './post';

type ThemeDump = {
	theme_styles: unknown[]; settings: Record<string, any>; blocks: Record<string, unknown>; bindings: unknown[];
	registered: Record<'scripts' | 'styles', Record<string, Entry>>; extra: Record<'scripts' | 'styles', Record<string, Record<string, unknown>>>;
	queue: Record<'scripts' | 'styles', string[]>; fonts: string;
};
const THEMES = (dump as unknown as { themes: Record<string, ThemeDump> }).themes;
// wp_json_encode( …, JSON_HEX_TAG | JSON_UNESCAPED_SLASHES )
const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003C').replace(/>/g, '\\u003E');
const fill = (wp: WP, v: unknown) => JSON.parse(JSON.stringify(v).replaceAll('{{siteurl}}', wp.siteurl).replace(/\{\{nonce:([^}]+)\}\}/g, (_m, a: string) => wp_create_nonce(wp, a)));

// @ports wp-admin/site-editor.php _wp_get_site_editor_redirection_url 7.2
function _wp_get_site_editor_redirection_url(wp: WP): string | false {
	const q = wp.url.searchParams;
	if (q.has('p') || !wp.url.search.slice(1)) return false;
	const type = q.get('postType'), id = q.get('postId'), path = q.get('path'), canvas = q.get('canvas');
	const to = (p: string, remove: string[] = [], add: Record<string, string> = {}) => {
		const u = new URLSearchParams(q);
		for (const k of remove) u.delete(k);
		u.set('p', p);
		for (const [k, v] of Object.entries(add)) u.set(k, v);
		return `${wp.url.pathname}?${u.toString().replace(/%2F/g, '%2F')}`;
	};
	if (type === 'wp_navigation' && id) return to(`/wp_navigation/${id}`, ['postType', 'postId']);
	if (type === 'wp_navigation') return to('/navigation', ['postType']);
	if (path === '/wp_global_styles') return to('/styles', ['path']);
	if (type === 'page' && (!canvas || !id)) return to('/page', ['postType']);
	if (type === 'page' && id) return to(`/page/${id}`, ['postType', 'postId']);
	if (type === 'wp_template' && (!canvas || !id)) return to('/template', ['postType']);
	if (type === 'wp_template' && id) return to(`/wp_template/${id}`, ['postType', 'postId']);
	if (type === 'wp_block' && (!canvas || !id)) return to('/pattern', ['postType']);
	if (type === 'wp_block' && id) return to(`/wp_block/${id}`, ['postType', 'postId']);
	if (type === 'wp_template_part' && (!canvas || !id)) return to('/pattern');
	if (type === 'wp_template_part' && id) return to(`/wp_template_part/${id}`, ['postType', 'postId']);
	if (path === '/wp_template_part/all') return to('/pattern', ['path'], { postType: 'wp_template_part' });
	if (path === '/page') return to('/page', ['path']);
	if (path === '/wp_template') return to('/template', ['path']);
	if (path === '/patterns') return to('/pattern', ['path']);
	if (path === '/navigation') return to('/navigation', ['path']);
	return to('/');
}

// get_avatar_url( '', array( 'size' => 96, 'force_default' => true, 'default' => get_option( 'avatar_default' ) ) )
function avatar_default_url(wp: WP): string {
	const opt = wp.options.get('avatar_default') || 'mystery';
	return `https://secure.gravatar.com/avatar/?s=96&d=${opt === 'mystery' ? 'mm' : opt}&f=y&r=${(wp.options.get('avatar_rating') || 'G').toLowerCase()}`;
}

// @ports wp-includes/block-editor.php get_block_editor_settings 7.2 (what theme.json and the options decide; the rest as WordPress made it)
async function get_block_editor_settings(wp: WP, d: ThemeDump): Promise<Record<string, any>> {
	const settings = fill(wp, d.settings) as Record<string, any>;
	settings.postsPerPage = wp.options.get('posts_per_page') ?? '10';
	// The global styles: the CSS custom properties, the presets, the theme's styles, Additional CSS (the Customizer's), the styles' own CSS.
	const global: unknown[] = [];
	for (const css of ['variables', 'presets']) {
		const actual = wp_get_global_stylesheet(wp, [css]);
		if (actual !== '') global.push({ css: actual, __unstableType: 'presets', isGlobalStyles: true });
	}
	const block_classes = wp_get_global_stylesheet(wp, ['styles']);
	if (block_classes !== '') global.push({ css: block_classes, __unstableType: 'theme', isGlobalStyles: true });
	global.push({ css: '', __unstableType: 'user', isGlobalStyles: false }); // wp_get_custom_css(): Additional CSS comes with the Customizer
	global.push({ css: wp_get_global_stylesheet(wp, ['custom-css']), __unstableType: 'user', isGlobalStyles: true });
	settings.styles = [...global, ...fill(wp, d.theme_styles)];
	const features = structuredClone(wp_get_global_settings(wp));
	const by_origin = (o: any) => o?.custom ?? o?.theme ?? o?.default;
	if (features.color?.palette !== undefined) settings.colors = by_origin(features.color.palette);
	if (features.color?.gradients !== undefined) settings.gradients = by_origin(features.color.gradients);
	if (features.typography?.fontSizes !== undefined) settings.fontSizes = by_origin(features.typography.fontSizes);
	const move = (path: [string, string], key: string, negate = false) => {
		const [group, name] = path;
		if (features[group]?.[name] === undefined) return;
		settings[key] = negate ? !features[group][name] : features[group][name];
		delete features[group][name];
	};
	move(['color', 'custom'], 'disableCustomColors', true);
	move(['color', 'customGradient'], 'disableCustomGradients', true);
	move(['typography', 'customFontSize'], 'disableCustomFontSizes', true);
	move(['typography', 'lineHeight'], 'enableCustomLineHeight');
	move(['spacing', 'units'], 'enableCustomUnits');
	move(['spacing', 'padding'], 'enableCustomSpacing');
	move(['spacing', 'customSpacingSize'], 'disableCustomSpacingSizes', true);
	if (features.spacing?.spacingSizes !== undefined) settings.spacingSizes = by_origin(features.spacing.spacingSizes);
	settings.__experimentalFeatures = features;
	settings.__experimentalDiscussionSettings = {
		commentOrder: wp.options.get('comment_order'), commentsPerPage: wp.options.get('comments_per_page'), defaultCommentsPage: wp.options.get('default_comments_page'),
		pageComments: wp.options.get('page_comments'), threadComments: wp.options.get('thread_comments'), threadCommentsDepth: wp.options.get('thread_comments_depth'),
		defaultCommentStatus: wp.options.get('default_comment_status'), avatarURL: avatar_default_url(wp),
	};
	settings.canEditCSS = await current_user_can(wp, 'edit_css');
	return settings;
}

// @ports wp-admin/site-editor.php 7.2
export async function site_editor_php(wp: WP): Promise<Response> {
	if (!(await current_user_can(wp, 'edit_theme_options'))) {
		return wp_die(h`<h1>You need a higher level of permission.</h1><p>Sorry, you are not allowed to edit theme options on this site.</p>`, '', 403);
	}
	const redirection = _wp_get_site_editor_redirection_url(wp);
	if (redirection) return wp_redirect(wp, redirection);
	const d = THEMES[wp.theme_json.src.slug];
	if (!d) return wp_die(h`The active theme cannot be edited in the Site Editor yet.`);
	const q = wp.url.searchParams;
	let post = null;
	if (q.get('postId') && /^\d+$/.test(q.get('postId')!)) post = await get_post(wp, Number(q.get('postId')));
	else if (/^\/page\/(\d+)$/.test(q.get('p') ?? '')) post = await get_post(wp, Number(/^\/page\/(\d+)$/.exec(q.get('p')!)![1]));
	const settings = await get_block_editor_settings(wp, d);
	const gs = await get_user_global_styles_post_id(wp);
	const theme = wp.theme_json.src.slug;
	const preload_paths: (string | [string, string])[] = [
		['/wp/v2/media', 'OPTIONS'], ['/wp/v2/pages', 'OPTIONS'],
		'/wp/v2/types?context=view', '/wp/v2/types/wp_template?context=edit', '/wp/v2/types/wp_template_part?context=edit',
		'/wp/v2/templates?context=edit&per_page=-1', '/wp/v2/template-parts?context=edit&per_page=-1', '/wp/v2/themes?context=edit&status=active',
		`/wp/v2/global-styles/${gs}?context=edit`, [`/wp/v2/global-styles/${gs}`, 'OPTIONS'],
		`/wp/v2/global-styles/themes/${theme}?context=view`, `/wp/v2/global-styles/themes/${theme}/variations?context=view`,
		['/wp/v2/navigation', 'OPTIONS'], ['/wp/v2/navigation?context=edit&per_page=100&order=desc&orderby=date&status%5B0%5D=publish&status%5B1%5D=draft', 'GET'],
		'/wp/v2/settings', ['/wp/v2/settings', 'OPTIONS'], '/wp/v2/block-patterns/categories',
		'/?_fields=description,generate_animated_image_subsizes,gmt_offset,home,image_max_bit_depth,image_sizes,image_size_threshold,image_strip_meta,name,site_icon,site_icon_url,site_logo,timezone_string,url,page_for_posts,page_on_front,show_on_front',
	];
	if (post) {
		const base = { post: 'posts', page: 'pages', wp_block: 'blocks', wp_navigation: 'navigation', attachment: 'media' }[post.post_type as string];
		if (base) {
			preload_paths.push(`/wp/v2/${base}/${post.ID}?context=edit`);
			if (post.post_type === 'page') preload_paths.push(`/wp/v2/templates/lookup?slug=${post.post_name ? `page-${post.post_name}` : 'page'}`);
		}
	} else preload_paths.push('/wp/v2/templates/lookup?slug=front-page', '/wp/v2/templates/lookup?slug=home');
	// @ports wp-includes/entity-utils.php _wp_add_entity_preload_paths 7.2 (the block_editor_rest_api_preload_paths filters of
	// entity-actions.php and entity-fields.php: the post types the screen lists or edits)
	const SCREEN_TYPES: Record<string, string[]> = { page: ['page'], template: ['wp_template'], wp_template: ['wp_template'], pattern: ['wp_block', 'wp_template_part'], wp_block: ['wp_block'], wp_template_part: ['wp_template_part'] };
	const types = [...new Set([...(post ? [post.post_type] : []), ...(SCREEN_TYPES[(q.get('p') ?? '').replace(/^\/+|\/+$/g, '').split('/')[0]] ?? [])])];
	for (const route of ['/wp/v2/entity-actions', '/wp/v2/entity-fields']) for (const type of types) preload_paths.push(`${route}?kind=postType&name=${type}`);
	// @ports wp-includes/block-editor.php block_editor_rest_api_preload 7.2
	let preload: Record<string, unknown> = {};
	for (const path of preload_paths) preload = await rest_preload_api_request(wp, preload, path);
	wp_add_inline_script(wp, 'wp-api-fetch', `wp.apiFetch.use( wp.apiFetch.createPreloadingMiddleware( ${json(preload)} ) );`, 'after');

	wp_add_inline_script(wp, 'wp-edit-site', `wp.domReady( function() {\n\t\t\twp.editSite.initializeEditor( "site-editor", ${json(settings)} );\n\t\t} );`);
	const blocks = { ...editor.blocks, ...d.blocks };
	wp_add_inline_script(wp, 'wp-blocks', `wp.blocks.unstable__bootstrapServerSideBlockDefinitions(${json(blocks)});`);
	if (d.bindings.length) wp_add_inline_script(wp, 'wp-blocks', `for ( const source of ${json(d.bindings)} ) { wp.blocks.registerBlockBindingsSource( source ); }`);
	wp_add_inline_script(wp, 'wp-blocks', `wp.blocks.setCategories( ${json(settings.blockCategories ?? [])} );`, 'after');

	// admin.php and admin_init queued these before the page ran.
	wp_enqueue_script(wp, 'common', 'admin-bar');
	wp_enqueue_style(wp, 'admin-bar');
	// What the page and enqueue_block_editor_assets change in the registered scripts and styles.
	for (const kind of ['scripts', 'styles'] as const) {
		for (const [handle, entry] of Object.entries(d.registered[kind])) wp_register(wp, kind, handle, entry);
		for (const [handle, fields] of Object.entries(fill(wp, d.extra[kind] ?? {}) as Record<string, Record<string, unknown>>)) {
			if (kind === 'scripts' && ['wp-plupload', 'media-views', 'mce-view'].includes(handle)) continue; // wp_enqueue_media() and the script loader print these
			wp_override_extra(wp, kind, handle, fields);
		}
	}
	// @ports wp-includes/script-loader.php wp_enqueue_global_styles_css_custom_properties 7.2
	wp_override_extra(wp, 'styles', 'global-styles-css-custom-properties', { after: [wp_get_global_stylesheet(wp, ['variables'])] });
	wp_enqueue_script(wp, 'wp-edit-site', 'wp-format-library');
	wp_enqueue_style(wp, 'wp-edit-site');
	wp_enqueue_style(wp, 'wp-format-library');
	await wp_enqueue_media(wp, {});
	wp_enqueue_script(wp, 'wp-block-styles', 'wp-block-directory');
	wp_enqueue_script_module(wp, '@wordpress/latex-to-mathml/loader');

	const body = `
<div class="edit-site" id="site-editor">
		<div class="wrap hide-if-js site-editor-no-js">
		<h1 class="wp-heading-inline">Edit Site</h1>
		<div class="notice notice-error hide-if-js"><p>The site editor requires JavaScript. Please enable JavaScript in your browser settings.</p></div>	</div>
</div>

`;
	return admin_page(wp, {
		title: 'Editor', hook_suffix: 'site-editor.php', screen_id: 'site-editor', parent_file: 'themes.php', submenu_file: 'site-editor.php',
		screen: { help_tabs: [], help_sidebar: '', nonce: '' },
		scripts: [], styles: d.queue.styles.filter(s => !['admin-bar', 'wp-commands', 'wp-emoji-styles', 'wp-auth-check'].includes(s)),
		body,
		admin_footer: editor.media_templates.replaceAll('{{siteurl}}', wp.siteurl), // wp_enqueue_media's wp_print_media_templates
		after_scripts: A11Y_MODULE_HTML,
		body_class: 'is-fullscreen-mode',
		is_block_editor: true,
		emoji: true,
	});
}

