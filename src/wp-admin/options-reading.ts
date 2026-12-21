// ← wp-admin/options-reading.php: Reading Settings.
import { esc_attr, html as h } from '../html';
import { current_user_can } from '../wp-includes/capabilities';
import { wp_die } from '../wp-includes/functions';
import { get_option, update_option } from '../wp-includes/option';
import { wp_dropdown_pages } from '../wp-includes/post-template';
import type { WP } from '../wp-settings';
import { options_page, settings_fields } from './includes/options';

// @ports wp-admin/options-reading.php 7.2 (no blog_privacy_selector plugins)
export async function options_reading_php(wp: WP): Promise<Response> {
	if (!(await current_user_can(wp, 'manage_options'))) return wp_die(h`<h1>You need a higher level of permission.</h1><p>Sorry, you are not allowed to manage options for this site.</p>`, '', 403);
	const opt = async (k: string, d = '') => String(await get_option(wp, k, d) ?? '');
	const checked = (a: string, b: string) => (a === b ? " checked='checked'" : '');
	const has_pages = !!(await wp.db.prepare("SELECT 1 FROM wp_posts WHERE post_type = 'page' AND post_status = 'publish' LIMIT 1").first());
	let front = '';
	if (!has_pages) {
		if ((await opt('show_on_front')) !== 'posts') await update_option(wp, 'show_on_front', 'posts');
		front = '<input name="show_on_front" type="hidden" value="posts" />\n';
	} else {
		if ((await opt('show_on_front')) === 'page' && !Number(await opt('page_on_front')) && !Number(await opt('page_for_posts'))) await update_option(wp, 'show_on_front', 'posts');
		const show = await opt('show_on_front', 'posts');
		const on_front = await opt('page_on_front', '0'), for_posts = await opt('page_for_posts', '0'), privacy = await opt('wp_page_for_privacy_policy', '0');
		const pages = async (name: string, selected: string) => (await wp_dropdown_pages(wp, { name, sort_column: 'post_title', show_option_none: '&mdash; Select &mdash;', option_none_value: '0', selected: Number(selected) })).trimEnd();
		let warnings = '';
		if (show === 'page' && for_posts === on_front) warnings += '<div class="notice notice-warning inline" id="front-page-warning"><p><strong>Warning:</strong> these pages should not be the same!</p></div>';
		if (Number(privacy) && (for_posts === privacy || on_front === privacy)) warnings += '<div class="notice notice-warning inline" id="privacy-policy-page-warning"><p><strong>Warning:</strong> these pages should not be the same as your Privacy Policy page!</p></div>';
		front = `<tr>
<th scope="row">Your homepage displays</th>
<td id="front-static-pages"><fieldset>
	<legend class="screen-reader-text"><span>Your homepage displays</span></legend>
	<p><label>
		<input name="show_on_front" type="radio" value="posts" ${checked('posts', show)} />
		Your latest posts	</label>
	</p>
	<p><label>
		<input name="show_on_front" type="radio" value="page" ${checked('page', show)} />
		A <a href="edit.php?post_type=page">static page</a> (select below)	</label>
	</p>
<ul>
	<li><label for="page_on_front">
	Homepage: ${await pages('page_on_front', on_front)}
</label></li>
	<li><label for="page_for_posts">
	Posts page: ${await pages('page_for_posts', for_posts)}
</label></li>
</ul>
	${warnings}</fieldset></td>
</tr>
`;
	}
	const rss_excerpt = await opt('rss_use_excerpt', '0');
	const body = `<div class="wrap">
<h1>Reading Settings</h1>

<form method="post" action="options.php">
${settings_fields(wp, 'reading')}
<table class="form-table" role="presentation">
${front}<tr>
<th scope="row"><label for="posts_per_page">Number of recent posts shown on archive pages</label></th>
<td>
<input name="posts_per_page" type="number" step="1" min="1" id="posts_per_page" value="${esc_attr(await opt('posts_per_page', '10'))}" class="small-text" />
</td>
</tr>
<tr>
<th scope="row"><label for="posts_per_rss">Number of recent items shown in syndication feeds</label></th>
<td><input name="posts_per_rss" type="number" step="1" min="1" id="posts_per_rss" value="${esc_attr(await opt('posts_per_rss', '10'))}" class="small-text" /></td>
</tr>

<tr>
<th scope="row">For each post in a feed, include </th>
<td><fieldset aria-describedby="rss-use-excerpt-description">
	<legend class="screen-reader-text">For each post in a feed, include</legend>
	<input id="rss-use-full-text" name="rss_use_excerpt" type="radio" value="0" ${checked('0', rss_excerpt)} />
	<label for="rss-use-full-text">Full text</label><br />
	<input id="rss-use-excerpt" name="rss_use_excerpt" type="radio" value="1" ${checked('1', rss_excerpt)} />
	<label for="rss-use-excerpt">Excerpt</label>
	<p class="description" id="rss-use-excerpt-description">
		Your theme determines how content is displayed in browsers. <a href="https://developer.wordpress.org/advanced-administration/wordpress/feeds/">Learn more about feeds</a>.	</p>
</fieldset></td>
</tr>

<tr class="option-site-visibility">
<th scope="row">Search engine visibility </th>
<td><fieldset>
	<legend class="screen-reader-text"><span>Search engine visibility</span></legend>
	<input name="blog_public" type="checkbox" id="blog_public" aria-describedby="option-site-visibility" value="0" ${checked('0', await opt('blog_public', '1'))} />
	<label for="blog_public">Discourage search engines from indexing this site</label>
	<p id="option-site-visibility-description" class="description">It is up to search engines to honor this request.</p>
</fieldset></td>
</tr>

</table>


<p class="submit"><input type="submit" name="submit" id="submit" class="button button-primary" value="Save Changes"  /></p></form>
</div>
`;
	// @ports wp-admin/includes/options.php options_reading_add_js 7.2
	const admin_head = `<script>
	jQuery( function($) {
		var section = $('#front-static-pages'),
			staticPage = section.find('input:radio[value="page"]'),
			selects = section.find('select'),
			check_disabled = function(){
				selects.prop( 'disabled', ! staticPage.prop('checked') );
			};
		check_disabled();
		section.find( 'input:radio' ).on( 'change', check_disabled );
	} );
</script>
	`;
	return options_page(wp, { key: 'reading', title: 'Reading Settings', hook_suffix: 'options-reading.php', body, admin_head });
}
