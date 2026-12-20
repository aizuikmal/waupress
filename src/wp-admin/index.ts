// ← wp-admin/index.php: the Dashboard.
import { brand } from '../brand';
import { wp_localize_script } from '../wp-includes/class-wp-scripts';
import { wp_create_nonce } from '../wp-includes/pluggable';
import { get_user_meta, update_user_meta } from '../wp-includes/user';
import type { WP } from '../wp-settings';
import { admin_page, WP_VERSION } from './admin-header';
import { COMMUNITY_EVENTS_TEMPLATES, dashboard_screen_options, welcome_panel, wp_dashboard } from './includes/dashboard';
import { get_default_post_to_edit } from './includes/post';
import { EDITOR_FOOTER } from './includes/editor-footer';

const HELP_TABS = [
	{ id: 'overview', title: 'Overview', content: `<p>Welcome to your ${brand.name} Dashboard!</p><p>The Dashboard is the first place you will come to every time you log into your site. It is where you will find all your ${brand.name} tools. If you need help, just click the &#8220;Help&#8221; tab above the screen title.</p>` },
	{ id: 'help-navigation', title: 'Navigation', content: `<p>The left-hand navigation menu provides links to all of the ${brand.name} administration screens, with submenu items displayed on hover. You can minimize this menu to a narrow icon strip by clicking on the Collapse Menu arrow at the bottom.</p><p>Links in the Toolbar at the top of the screen connect your dashboard and the front end of your site, and provide access to your profile and helpful ${brand.name} information.</p>` },
	{ id: 'help-layout', title: 'Layout', content: '<p>You can use the following controls to arrange your Dashboard screen to suit your workflow. This is true on most other administration screens as well.</p><p><strong>Screen Options</strong> &mdash; Use the Screen Options tab to choose which Dashboard boxes to show.</p><p><strong>Drag and Drop</strong> &mdash; To rearrange the boxes, drag and drop by clicking on the title bar of the selected box and releasing when you see a gray dotted-line rectangle appear in the location you want to place the box.</p><p><strong>Box Controls</strong> &mdash; Click the title bar of the box to expand or collapse it. Some boxes added by plugins may have configurable content, and will show a &#8220;Configure&#8221; link in the title bar if you hover over it.</p>' },
	{ id: 'help-content', title: 'Content', content: `<p>The boxes on your Dashboard screen are:</p><p><strong>Welcome</strong> &mdash; Shows links for some of the most common tasks when setting up a new site.</p><p><strong>Site Health Status</strong> &mdash; Informs you of any potential issues that should be addressed to improve the performance or security of your website.</p><p><strong>At a Glance</strong> &mdash; Displays a summary of the content on your site and identifies which theme and version of ${brand.name} you are using.</p><p><strong>Activity</strong> &mdash; Shows the upcoming scheduled posts, recently published posts, and the most recent comments on your posts and allows you to moderate them.</p><p><strong>Quick Draft</strong> &mdash; Allows you to create a new post and save it as a draft. Also displays links to the 3 most recent draft posts you've started.</p><p><strong>WordPress Events and News</strong> &mdash; Upcoming events near you as well as the latest news from the official WordPress project and the <a href="https://planet.wordpress.org/">WordPress Planet</a>.</p>` },
];
const HELP_SIDEBAR = `<p><strong>For more information:</strong></p><p><a href="https://wordpress.org/documentation/article/dashboard-screen/">Documentation on Dashboard</a></p><p><a href="https://wordpress.org/support/forums/">Support forums</a></p><p><a href="https://wordpress.org/documentation/wordpress-version/version-${WP_VERSION.replace('.', '-')}/">Version ${WP_VERSION}</a></p>`;

// @ports wp-admin/includes/dashboard.php wp_dashboard_quick_press 7.2 (the auto-draft it edits)
async function quick_press_post(wp: WP): Promise<number> {
	const last = Number(await get_user_meta(wp.db, wp.user!.ID, 'wp_dashboard_quick_press_last_post_id')) || 0;
	if (last) {
		const post = await wp.db.prepare('SELECT post_status FROM wp_posts WHERE ID = ?').bind(last).first<{ post_status: string }>();
		if (post?.post_status === 'auto-draft') return last;
	}
	const id = await get_default_post_to_edit(wp, 'post');
	await update_user_meta(wp.db, wp.user!.ID, 'wp_dashboard_quick_press_last_post_id', id);
	return id;
}

export async function dashboard(wp: WP): Promise<Response> {
	wp_localize_script(wp, 'site-health', 'SiteHealth', {
		screen: 'dashboard',
		nonce: { site_status: wp_create_nonce(wp, 'health-check-site-status'), site_status_result: wp_create_nonce(wp, 'health-check-site-status-result') },
		site_status: { direct: [], async: [], issues: { good: 0, recommended: 0, critical: 0 } },
	});
	wp_localize_script(wp, 'dashboard', 'communityEventsData', { nonce: wp_create_nonce(wp, 'community_events'), cache: false, time_format: wp.options.get('time_format') ?? 'g:i a' });

	const post_ID = await quick_press_post(wp);
	const body = `<div class="wrap">
	<h1>Dashboard</h1>

	

${await welcome_panel(wp)}	
	${await wp_dashboard(wp, post_ID)}
</div><!-- wrap -->

${COMMUNITY_EVENTS_TEMPLATES}`;
	const list_args = '<script>\nvar list_args = {"class":"WP_Comments_List_Table","screen":{"id":"dashboard","base":"dashboard"}};\n</script>\n';
	return admin_page(wp, {
		title: 'Dashboard', hook_suffix: 'index.php', screen_id: 'dashboard', parent_file: 'index.php',
		scripts: ['site-health', 'dashboard', 'plugin-install', 'updates', 'media-upload', 'thickbox'], styles: ['site-health', 'thickbox'],
		late_scripts: ['wplink'], // the comment reply editor
		screen: { help_tabs: HELP_TABS, help_sidebar: HELP_SIDEBAR, options: await dashboard_screen_options(wp), nonce: wp_create_nonce(wp, 'screen-options-nonce') },
		body, admin_footer: list_args + list_args, after_scripts: EDITOR_FOOTER(wp),
	});
}
