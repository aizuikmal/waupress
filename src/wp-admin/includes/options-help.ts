// The help tabs of the Settings screens (options-*.php), as WordPress 7.2 prints them.
// {{siteurl}} is filled in by the screen.
export const OPTIONS_HELP: Record<string, { tabs: { id: string; title: string; content: string }[]; sidebar: string }> = {
	"general": {
		"tabs": [
			{
				"id": "overview",
				"title": "Overview",
				"content": "<p>The fields on this screen determine some of the basics of your site setup.</p><p>Most themes show the site title at the top of every page, in the title bar of the browser, and as the identifying name for syndicated feeds. Many themes also show the tagline.</p><p>Two terms you will want to know are the WordPress URL and the site URL. The WordPress URL is where the core WordPress installation files are, and the site URL is the address a visitor uses in the browser to go to your site.</p><p>Though the terms refer to two different concepts, in practice, they can be the same address or different. For example, you can have the core WordPress installation files in the root directory (<code>https://example.com</code>), in which case the two URLs would be the same. Or the <a href=\"https://developer.wordpress.org/advanced-administration/server/wordpress-in-directory/\">WordPress files can be in a subdirectory</a> (<code>https://example.com/wordpress</code>). In that case, the WordPress URL and the site URL would be different.</p><p>Both WordPress URL and site URL can start with either <code>http://</code> or <code>https://</code>. A URL starting with <code>https://</code> requires an SSL certificate, so be sure that you have one before changing to <code>https://</code>. With <code>https://</code>, a padlock will appear next to the address in the browser address bar. Both <code>https://</code> and the padlock signal that your site meets some basic security requirements, which can build trust with your visitors and with search engines.</p><p>If you want site visitors to be able to register themselves, check the membership box. If you want the site administrator to register every new user, leave the box unchecked. In either case, you can set a default user role for all new users.</p><p>You can set the language, and WordPress will automatically download and install the translation files (available if your filesystem is writable).</p><p>UTC means Coordinated Universal Time.</p><p>You must click the Save Changes button at the bottom of the screen for new settings to take effect.</p>"
			}
		],
		"sidebar": "<p><strong>For more information:</strong></p><p><a href=\"https://wordpress.org/documentation/article/settings-general-screen/\">Documentation on General Settings</a></p><p><a href=\"https://wordpress.org/support/forums/\">Support forums</a></p>"
	},
	"writing": {
		"tabs": [
			{
				"id": "overview",
				"title": "Overview",
				"content": "<p>You can submit content in several different ways; this screen holds the settings for all of them. The top section controls the editor within the dashboard, while the rest control external publishing methods. For more information on any of these methods, use the documentation links.</p><p>You must click the Save Changes button at the bottom of the screen for new settings to take effect.</p>"
			},
			{
				"id": "options-postemail",
				"title": "Post Via Email",
				"content": "<p>Post via email settings allow you to send your WordPress installation an email with the content of your post. You must set up a secret email account with POP3 access to use this, and any mail received at this address will be posted, so it&#8217;s a good idea to keep this address very secret.</p>"
			},
			{
				"id": "options-services",
				"title": "Update Services",
				"content": "<p>If desired, WordPress will automatically alert various services of your new posts.</p>"
			}
		],
		"sidebar": "<p><strong>For more information:</strong></p><p><a href=\"https://wordpress.org/documentation/article/settings-writing-screen/\">Documentation on Writing Settings</a></p><p><a href=\"https://wordpress.org/support/forums/\">Support forums</a></p>"
	},
	"reading": {
		"tabs": [
			{
				"id": "overview",
				"title": "Overview",
				"content": "<p>This screen contains the settings that affect the display of your content.</p><p>You can choose what&#8217;s displayed on the homepage of your site. It can be posts in reverse chronological order (classic blog), or a fixed/static page. To set a static homepage, you first need to create two <a href=\"post-new.php?post_type=page\">Pages</a>. One will become the homepage, and the other will be where your posts are displayed.</p><p>You can also control the display of your content in RSS feeds, including the maximum number of posts to display and whether to show full text or an excerpt. <a href=\"https://developer.wordpress.org/advanced-administration/wordpress/feeds/\">Learn more about feeds</a>.</p><p>You must click the Save Changes button at the bottom of the screen for new settings to take effect.</p>"
			},
			{
				"id": "site-visibility",
				"title": "Search engine visibility",
				"content": "<p>You can choose whether or not your site will be crawled by robots, ping services, and spiders. If you want those services to ignore your site, click the checkbox next to &#8220;Discourage search engines from indexing this site&#8221; and click the Save Changes button at the bottom of the screen.</p><p>Note that even when set to discourage search engines, your site is still visible on the web and not all search engines adhere to this directive.</p><p>When this setting is in effect, a reminder is shown in the At a Glance box of the Dashboard that says, &#8220;Search engines discouraged&#8221;, to remind you that you have directed search engines to not crawl your site.</p>"
			}
		],
		"sidebar": "<p><strong>For more information:</strong></p><p><a href=\"https://wordpress.org/documentation/article/settings-reading-screen/\">Documentation on Reading Settings</a></p><p><a href=\"https://wordpress.org/support/forums/\">Support forums</a></p>"
	},
	"discussion": {
		"tabs": [
			{
				"id": "overview",
				"title": "Overview",
				"content": "<p>This screen provides many options for controlling the management and display of comments and links to your posts/pages. So many, in fact, they will not all fit here! :) Use the documentation links to get information on what each discussion setting does.</p><p>You must click the Save Changes button at the bottom of the screen for new settings to take effect.</p>"
			}
		],
		"sidebar": "<p><strong>For more information:</strong></p><p><a href=\"https://wordpress.org/documentation/article/settings-discussion-screen/\">Documentation on Discussion Settings</a></p><p><a href=\"https://wordpress.org/support/forums/\">Support forums</a></p>"
	},
	"media": {
		"tabs": [
			{
				"id": "overview",
				"title": "Overview",
				"content": "<p>You can set maximum sizes for images inserted into your written content; you can also insert an image as Full Size.</p><p>You must click the Save Changes button at the bottom of the screen for new settings to take effect.</p>"
			}
		],
		"sidebar": "<p><strong>For more information:</strong></p><p><a href=\"https://wordpress.org/documentation/article/settings-media-screen/\">Documentation on Media Settings</a></p><p><a href=\"https://wordpress.org/support/forums/\">Support forums</a></p>"
	},
	"permalink": {
		"tabs": [
			{
				"id": "overview",
				"title": "Overview",
				"content": "<p>Permalinks are the permanent URLs to your individual pages and blog posts, as well as your category and tag archives. A permalink is the web address used to link to your content. The URL to each post should be permanent, and never change &#8212; hence the name permalink.</p><p>This screen allows you to choose your permalink structure. You can choose from common settings or create custom URL structures.</p><p>You must click the Save Changes button at the bottom of the screen for new settings to take effect.</p>"
			},
			{
				"id": "permalink-settings",
				"title": "Permalink Settings",
				"content": "<p>Permalinks can contain useful information, such as the post date, title, or other elements. You can choose from any of the suggested permalink formats, or you can craft your own if you select Custom Structure.</p><p>If you pick an option other than Plain, your general URL path with structure tags (terms surrounded by <code>%</code>) will also appear in the custom structure field and your path can be further modified there.</p><p>When you assign multiple categories or tags to a post, only one can show up in the permalink: the lowest numbered category. This applies if your custom structure includes <code>%category%</code> or <code>%tag%</code>.</p><p>You must click the Save Changes button at the bottom of the screen for new settings to take effect.</p>"
			},
			{
				"id": "custom-structures",
				"title": "Custom Structures",
				"content": "<p>The Optional fields let you customize the &#8220;category&#8221; and &#8220;tag&#8221; base names that will appear in archive URLs. For example, the page listing all posts in the &#8220;Uncategorized&#8221; category could be <code>/topics/uncategorized</code> instead of <code>/category/uncategorized</code>.</p><p>You must click the Save Changes button at the bottom of the screen for new settings to take effect.</p>"
			}
		],
		"sidebar": "<p><strong>For more information:</strong></p><p><a href=\"https://wordpress.org/documentation/article/settings-permalinks-screen/\">Documentation on Permalinks Settings</a></p><p><a href=\"https://wordpress.org/documentation/article/customize-permalinks/\">Documentation on Using Permalinks</a></p><p><a href=\"https://wordpress.org/support/forums/\">Support forums</a></p>"
	},
	"privacy": {
		"tabs": [
			{
				"id": "overview",
				"title": "Overview",
				"content": "<p>The Privacy screen lets you either build a new privacy-policy page or choose one you already have to show.</p><p>This screen includes suggestions to help you write your own privacy policy. However, it is your responsibility to use these resources correctly, to provide the information required by your privacy policy, and to keep this information current and accurate.</p>"
			}
		],
		"sidebar": "<p><strong>For more information:</strong></p><p><a href=\"https://wordpress.org/documentation/article/settings-privacy-screen/\">Documentation on Privacy Settings</a></p>"
	}
};
