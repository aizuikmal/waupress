// ← wp-admin/themes.php: the installed themes, Theme Details, Activate.
import { remove_query_arg, wp_removable_query_args } from '../wp-includes/functions';
import { esc_attr, html as h } from '../html';
import { current_user_can } from '../wp-includes/capabilities';
import { wp_localize_script } from '../wp-includes/class-wp-scripts';
import { esc_url } from '../wp-includes/formatting';
import { human_time_diff, wp_die, wp_nonce_ays } from '../wp-includes/functions';
import { wp_create_nonce, wp_verify_nonce } from '../wp-includes/pluggable';
import { get_option } from '../wp-includes/option';
import { switch_theme, theme_author_and_uri, theme_tags, wp_get_theme, wp_get_themes } from '../wp-includes/theme';
import { admin_url, home_url, type WP } from '../wp-settings';
import { admin_menu_globals, admin_page } from './admin-header';
import { THEMES_HELP, THEME_TEMPLATES } from './includes/themes-templates';
import { wp_redirect } from './post';

type PreparedTheme = {
	id: string; name: string; screenshot: string[]; description: string; author: string; authorAndUri: string; tags: string; version: string;
	compatibleWP: boolean; compatiblePHP: boolean; updateResponse: { compatibleWP: boolean; compatiblePHP: boolean }; parent: false | string;
	active: boolean; hasUpdate: boolean; hasPackage: boolean; update: string; autoupdate: { enabled: boolean; supported: boolean; forced: null };
	actions: Record<string, string>; blockTheme: boolean;
};

// @ports wp-admin/includes/theme.php wp_prepare_themes_for_js 7.2 (no updates; every installed theme is compatible)
export async function wp_prepare_themes_for_js(wp: WP): Promise<PreparedTheme[]> {
	const active = wp.options.get('stylesheet') ?? '';
	const auto_updates = Object.values((await get_option(wp, 'auto_update_themes', [])) || {}) as string[];
	const can_customize = await current_user_can(wp, 'edit_theme_options') && await current_user_can(wp, 'customize');
	// The page to come back to: this request, less the one-off notice arguments (urlencode()d, as add_query_arg gets it).
	const back = encodeURIComponent(remove_query_arg(wp_removable_query_args(), wp.url.pathname + wp.url.search))
		.replace(/[!'()*~]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`).replace(/%20/g, '+');
	const out = wp_get_themes(wp).map(theme => {
		const slug = theme.stylesheet;
		// A block theme opens the Site Editor (a preview of it when not active); a classic one the Customizer (wp_customize_url).
		const customize = (theme.block_theme
			? admin_url(wp, `site-editor.php${slug === active ? '' : `?wp_theme_preview=${slug}`}`)
			: admin_url(wp, `customize.php?theme=${slug}`)) + `${theme.block_theme && slug === active ? '?' : '&#038;'}return=${back}`;
		return {
			id: slug, name: theme.headers.Name,
			screenshot: theme.screenshot ? [`${wp.siteurl}/wp-content/themes/${slug}/${theme.screenshot}`] : [],
			description: theme.headers.Description, author: theme.headers.Author, authorAndUri: theme_author_and_uri(theme), tags: theme_tags(theme),
			version: theme.headers.Version, compatibleWP: true, compatiblePHP: true, updateResponse: { compatibleWP: true, compatiblePHP: true },
			parent: theme.template !== slug ? (wp_get_theme(wp, theme.template)?.headers.Name ?? theme.template) as string : false as const,
			active: slug === active, hasUpdate: false, hasPackage: false, update: '',
			// Supported for the themes api.wordpress.org knows: those in the update_themes transient WordPress fills from it.
			autoupdate: { enabled: auto_updates.includes(slug), supported: theme.wporg, forced: null },
			actions: {
				activate: `${admin_url(wp, `themes.php?action=activate&amp;stylesheet=${slug}`)}&amp;_wpnonce=${wp_create_nonce(wp, `switch-theme_${slug}`)}`,
				customize: can_customize ? customize : '',
				delete: `${admin_url(wp, `themes.php?action=delete&amp;stylesheet=${slug}`)}&amp;_wpnonce=${wp_create_nonce(wp, `delete-theme_${slug}`)}`,
				autoupdate: `${admin_url(wp, `themes.php?action=${auto_updates.includes(slug) ? 'disable' : 'enable'}-auto-update&amp;stylesheet=${slug}`)}&amp;_wpnonce=${wp_create_nonce(wp, 'updates')}`,
			},
			blockTheme: theme.block_theme,
		};
	});
	// The active theme first.
	return [...out.filter(t => t.active), ...out.filter(t => !t.active)];
}

// @ports wp-admin/includes/update.php wp_get_auto_update_message 7.2 (the next wp_version_check in the cron option)
async function wp_get_auto_update_message(wp: WP): Promise<string> {
	const cron = (await get_option(wp, 'cron', {})) as Record<string, Record<string, unknown>>;
	const next = Object.entries(cron ?? {}).filter(([ts, hooks]) => /^\d+$/.test(ts) && hooks && typeof hooks === 'object' && 'wp_version_check' in hooks).map(([ts]) => Number(ts)).sort((a, b) => a - b)[0];
	if (!next) return 'Automatic update not scheduled. There may be a problem with WP-Cron.';
	const diff = human_time_diff(next);
	return Math.floor(Date.now() / 1000) - next > 0 ? `Automatic update overdue by ${diff}. There may be a problem with WP-Cron.` : `Automatic update scheduled in ${diff}.`;
}

// @ports wp-admin/themes.php 7.2 ($current_theme_actions: the Appearance screens, as buttons on the active theme's details)
async function current_theme_actions(wp: WP): Promise<string> {
	const { submenu } = await admin_menu_globals(wp);
	const items = submenu['themes.php'];
	if (!items) return '';
	const forbidden = ['themes.php', 'theme-editor.php', 'site-editor.php', 'edit.php?post_type=wp_navigation'];
	const actions: string[] = [];
	for (const k of [...items.keys()].sort((a, b) => a - b)) {
		const item = items.get(k)!;
		if (forbidden.includes(item[2]) || item[2].startsWith('customize.php')) continue;
		const cls = item[2] === 'themes.php' ? ' current' : ''; // $parent_file is themes.php
		if (submenu[item[2]]?.size) throw new Error('An Appearance item with its own submenu is not ported yet.');
		if (!item[2] || !(await current_user_can(wp, item[1]))) continue;
		if (await current_user_can(wp, 'customize')) {
			if (item[2] === 'custom-header') actions.push(`<a class='button button-compact hide-if-no-customize${cls}' href='customize.php?autofocus[control]=header_image'>${item[0]}</a>`);
			else if (item[2] === 'custom-background') actions.push(`<a class='button button-compact hide-if-no-customize${cls}' href='customize.php?autofocus[control]=background_image'>${item[0]}</a>`);
		}
		// WordPress's own screens are files in wp-admin; a page added with add_theme_page goes through themes.php?page=.
		actions.push(/\.php$/.test(item[2].split('?')[0]) ? `<a class='button button-compact${cls}' href='${item[2]}'>${item[0]}</a>` : `<a class='button button-compact${cls}' href='themes.php?page=${item[2]}'>${item[0]}</a>`);
	}
	return actions.join(' ');
}

// @ports wp-admin/themes.php 7.2 (activate; no delete, resume or auto-update actions)
export async function themes_php(wp: WP): Promise<Response> {
	if (!(await current_user_can(wp, 'switch_themes')) && !(await current_user_can(wp, 'edit_theme_options'))) {
		return wp_die(h`<h1>You need a higher level of permission.</h1><p>Sorry, you are not allowed to edit theme options on this site.</p>`, '', 403);
	}
	const q = wp.url.searchParams;
	if (await current_user_can(wp, 'switch_themes') && q.get('action') === 'activate') {
		const stylesheet = q.get('stylesheet') ?? '';
		if (!wp_verify_nonce(wp, q.get('_wpnonce'), `switch-theme_${stylesheet}`)) return wp_nonce_ays(wp, `switch-theme_${stylesheet}`);
		if (!wp_get_theme(wp, stylesheet)) return wp_die(h`<h1>An error occurred.</h1><p>The requested theme does not exist.</p>`, '', 403);
		await switch_theme(wp, stylesheet);
		return wp_redirect(wp, admin_url(wp, 'themes.php?activated=true'));
	}
	const themes = await wp_prepare_themes_for_js(wp);
	const can_install = await current_user_can(wp, 'install_themes');
	wp_localize_script(wp, 'theme', '_wpThemeSettings', {
		themes,
		settings: { canInstall: can_install, installURI: can_install ? admin_url(wp, 'theme-install.php') : null, confirmDelete: "Are you sure you want to delete this theme?\n\nClick 'Cancel' to go back, 'OK' to confirm the delete.", adminUrl: '/wp-admin/' },
		l10n: { addNew: 'Add Theme', search: 'Search installed themes', themesFound: 'Number of Themes found: %d', noThemesFound: 'No themes found. Try a different search.', themeViewed: 'Theme details: %s' },
	});
	// @ports wp-includes/update.php wp_get_update_data 7.2 (no update checks: nothing to update)
	wp_localize_script(wp, 'updates', '_wpUpdatesItemCounts', { totals: { counts: { plugins: 0, themes: 0, wordpress: 0, translations: 0, total: 0 }, title: '' } });
	let notice = '';
	if (q.has('activated')) notice = `<div class="notice is-dismissible updated" id="message2"><p>${q.has('previewed') ? 'Settings saved and theme activated.' : 'New theme activated.'} <a href="${esc_url(home_url(wp, '/'))}">Visit site</a></p></div>`;
	const grid = themes.map(theme => {
		const customize = theme.active
			? `									<a class="button button-compact button-primary customize load-customize hide-if-no-customize"
					href="${theme.actions.customize}"
					aria-label="Customize ${esc_attr(theme.name)}"
				>Customize</a>
					`
			: `								<a class="button button-compact activate"
				href="${theme.actions.activate.replaceAll('&amp;', '&#038;')}"
				aria-label="Activate {{ data.name }}"
			>Activate</a>

							<a class="button button-compact button-primary load-customize hide-if-no-customize"
					href="${theme.actions.customize}"
					aria-label="Live Preview {{ data.name }}"
				>Live Preview</a>
					`;
		return `<div class="theme${theme.active ? ' active' : ''}">
	${theme.screenshot[0] ? `		<div class="theme-screenshot">
			<img src="${esc_url(`${theme.screenshot[0]}?ver=${theme.version}`)}" alt="" />
		</div>
	` : '		<div class="theme-screenshot blank"></div>\n	'}
		<button type="button" class="more-details" id="${theme.id}-action"
		aria-label="${esc_attr(`View Theme Details for ${theme.name}`)}"
	>Theme Details</button>
	<div class="theme-author">
		By ${theme.author}	</div>

	<div class="theme-id-container">
					${theme.active ? `<h2 class="theme-name" id="${theme.id}-name">
				<span>Active:</span> ${theme.name}			</h2>` : `<h2 class="theme-name" id="${theme.id}-name">${theme.name}</h2>`}

		<div class="theme-actions">
			${customize}
		</div>
	</div>
</div>
`;
	}).join('');
	const body = `${notice}<div class="wrap">
	<h1 class="wp-heading-inline">Themes		<span class="title-count theme-count">${themes.length}</span>
	</h1>
			${can_install ? `<a href="${admin_url(wp, 'theme-install.php')}" class="hide-if-no-js page-title-action">Add Theme</a>` : ''}
		<hr class="wp-header-end">
	<form class="search-form search-themes"><p class="search-box"></p></form>

<div class="theme-browser">
	<div class="themes wp-clearfix">

${grid}	</div>
</div>
<div class="theme-overlay theme-overlay-initial" tabindex="0" role="dialog" aria-label="Theme Details"></div>

<p class="no-themes">No themes found. Try a different search.</p>

</div><!-- .wrap -->

${THEME_TEMPLATES.replaceAll('{{siteurl}}', wp.siteurl).replace('{{auto_update_message}}', await wp_get_auto_update_message(wp)).replace('{{current_theme_actions}}', await current_theme_actions(wp))}`;
	return admin_page(wp, {
		title: 'Themes', hook_suffix: 'themes.php', screen_id: 'themes', parent_file: 'themes.php', submenu_file: 'themes.php',
		scripts: ['thickbox', 'theme', 'updates'], styles: ['thickbox'], // add_thickbox()
		screen: { help_tabs: THEMES_HELP.tabs, help_sidebar: THEMES_HELP.sidebar, nonce: '' },
		body,
	});
}

