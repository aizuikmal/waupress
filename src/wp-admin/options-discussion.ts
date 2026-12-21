// ← wp-admin/options-discussion.php: Discussion Settings.
import { esc_attr, html as h } from '../html';
import { get_avatar } from '../wp-includes/admin-bar';
import { current_user_can } from '../wp-includes/capabilities';
import { esc_textarea } from '../wp-includes/formatting';
import { wp_die } from '../wp-includes/functions';
import { get_option } from '../wp-includes/option';
import type { WP } from '../wp-settings';
import { options_page, settings_fields } from './includes/options';

const RATINGS: [string, string][] = [['G', 'G &#8212; Suitable for all audiences'], ['PG', 'PG &#8212; Possibly offensive, usually for audiences 13 and above'], ['R', 'R &#8212; Intended for adult audiences above 17'], ['X', 'X &#8212; Even more mature than above']];
const AVATAR_DEFAULTS: [string, string][] = [['mystery', 'Mystery Person'], ['blank', 'Blank'], ['gravatar_default', 'Gravatar Logo'], ['identicon', 'Identicon (Generated)'], ['wavatar', 'Wavatar (Generated)'],
	['monsterid', 'MonsterID (Generated)'], ['retro', 'Retro (Generated)'], ['robohash', 'RoboHash (Generated)'], ['initials', 'Initials (Generated)'], ['color', 'Color (Generated)']];

// @ports wp-admin/options-discussion.php 7.2
export async function options_discussion_php(wp: WP): Promise<Response> {
	if (!(await current_user_can(wp, 'manage_options'))) return wp_die(h`<h1>You need a higher level of permission.</h1><p>Sorry, you are not allowed to manage options for this site.</p>`, '', 403);
	const opt = async (k: string, d = '') => String(await get_option(wp, k, d) ?? '');
	const check = async (k: string, v = '1', d = '') => ((await opt(k, d)) === v ? " checked='checked'" : '');
	const depth = Number(await opt('thread_comments_depth', '5'));
	let depth_select = '<select name="thread_comments_depth" id="thread_comments_depth">';
	for (let i = 2; i <= 10; i++) depth_select += `<option value='${i}'${depth === i ? " selected='selected'" : ''}>${i}</option>`;
	depth_select += '</select>';
	const sel = async (k: string, v: string) => ((await opt(k)) === v ? " selected='selected'" : '');
	const show_avatars = await opt('show_avatars', '1');
	const avatar_class = show_avatars && show_avatars !== '0' ? '' : ' hide-if-js';
	const rating = await opt('avatar_rating', 'G');
	const chosen = await opt('avatar_default', 'mystery');
	let avatars = '';
	for (const [key, name] of AVATAR_DEFAULTS) {
		avatars += `\n\t<label><input type='radio' name='avatar_default' id='avatar_${key}' value='${esc_attr(key)}' ${chosen === key ? 'checked="checked" ' : ''}/> `;
		avatars += await get_avatar(wp, wp.user!.user_email, 32, '', '', '', { default: key, force_default: true });
		avatars += ` ${name}</label><br />`;
	}
	const body = `<div class="wrap">
<h1>Discussion Settings</h1>

<form method="post" action="options.php">
${settings_fields(wp, 'discussion')}
<table class="form-table indent-children" role="presentation">
<tr>
<th scope="row">Default post settings</th>
<td><fieldset><legend class="screen-reader-text"><span>Default post settings</span></legend>
<label for="default_pingback_flag">
<input name="default_pingback_flag" type="checkbox" id="default_pingback_flag" value="1" ${await check('default_pingback_flag')} />
Attempt to notify any blogs linked to from the post</label>
<br />
<label for="default_ping_status">
<input name="default_ping_status" type="checkbox" id="default_ping_status" value="open" ${await check('default_ping_status', 'open')} />
Allow link notifications from other blogs (pingbacks and trackbacks) on new posts</label>
<br />
<label for="default_comment_status">
<input name="default_comment_status" type="checkbox" id="default_comment_status" value="open" ${await check('default_comment_status', 'open')} />
Allow people to submit comments on new posts</label>
<br />
<p class="description">Individual posts may override these settings. Changes here will only be applied to new posts.</p>
</fieldset></td>
</tr>
<tr>
<th scope="row">Other comment settings</th>
<td><fieldset><legend class="screen-reader-text"><span>Other comment settings</span></legend>
<label for="require_name_email"><input type="checkbox" name="require_name_email" id="require_name_email" value="1" ${await check('require_name_email')} /> Comment author must fill out name and email</label>
<br />
<label for="comment_registration">
<input name="comment_registration" type="checkbox" id="comment_registration" value="1" ${await check('comment_registration')} />
Users must be registered and logged in to comment</label>
<br />
<input name="close_comments_for_old_posts" type="checkbox" id="close_comments_for_old_posts" value="1" ${await check('close_comments_for_old_posts')} /> <label for="close_comments_for_old_posts">Automatically close comments on old posts</label>
<ul>
	<li>
		<label for="close_comments_days_old">Close comments when post is how many days old</label>
		<input name="close_comments_days_old" type="number" step="1" min="0" id="close_comments_days_old" value="${esc_attr(await opt('close_comments_days_old'))}" class="small-text" />
	</li>
</ul>

<input name="show_comments_cookies_opt_in" type="checkbox" id="show_comments_cookies_opt_in" value="1" ${await check('show_comments_cookies_opt_in')} />
<label for="show_comments_cookies_opt_in">Show comments cookies opt-in checkbox, allowing comment author cookies to be set</label>
<br />
<input name="thread_comments" type="checkbox" id="thread_comments" value="1" ${await check('thread_comments')} />
<label for="thread_comments">Enable threaded (nested) comments</label>

<ul>
	<li>
		<label for="thread_comments_depth">Number of levels for threaded (nested) comments</label>
		${depth_select}	</li>
</ul>
</fieldset></td>
</tr>

<tr>
<th scope="row">Comment Pagination</th>
<td><fieldset><legend class="screen-reader-text"><span>Comment Pagination</span></legend>
<input name="page_comments" type="checkbox" id="page_comments" value="1" ${await check('page_comments')} />
<label for="page_comments">Break comments into pages</label>
<ul>
	<li>
		<label for="comments_per_page">Top level comments per page</label>
		<input name="comments_per_page" type="number" step="1" min="0" id="comments_per_page" value="${esc_attr(await opt('comments_per_page'))}" class="small-text" />
	</li>
	<li>
		<label for="default_comments_page">Comments page to display by default</label>
		<select name="default_comments_page" id="default_comments_page">
			<option value="newest" ${await sel('default_comments_page', 'newest')}>last page</option>
			<option value="oldest" ${await sel('default_comments_page', 'oldest')}>first page</option>
		</select>
	</li>
	<li>
		<label for="comment_order">Comments to display at the top of each page</label>
		<select name="comment_order" id="comment_order">
			<option value="asc" ${await sel('comment_order', 'asc')}>older</option>
			<option value="desc" ${await sel('comment_order', 'desc')}>newer</option>
		</select>
	</li>
</ul>
</fieldset></td>
</tr>
<tr>
<th scope="row">Email me whenever</th>
<td><fieldset><legend class="screen-reader-text"><span>Email me whenever</span></legend>
<label for="comments_notify">
<input name="comments_notify" type="checkbox" id="comments_notify" value="1" ${await check('comments_notify')} />
Anyone posts a comment </label>
<br />
<label for="moderation_notify">
<input name="moderation_notify" type="checkbox" id="moderation_notify" value="1" ${await check('moderation_notify')} />
A comment is held for moderation </label>
<br />
<label for="wp_notes_notify">
<input name="wp_notes_notify" type="checkbox" id="wp_notes_notify" value="1" ${await check('wp_notes_notify', '1', '1')} />
Anyone posts a note </label>

</fieldset></td>
</tr>
<tr>
<th scope="row">Before a comment appears</th>
<td><fieldset><legend class="screen-reader-text"><span>Before a comment appears</span></legend>
<label for="comment_moderation">
<input name="comment_moderation" type="checkbox" id="comment_moderation" value="1" ${await check('comment_moderation')} />
Comment must be manually approved </label>
<br />
<label for="comment_previously_approved"><input type="checkbox" name="comment_previously_approved" id="comment_previously_approved" value="1" ${await check('comment_previously_approved')} /> Comment author must have a previously approved comment</label>
</fieldset></td>
</tr>
<tr>
<th scope="row">Comment Moderation</th>
<td><fieldset><legend class="screen-reader-text"><span>Comment Moderation</span></legend>
<p><label for="comment_max_links">Number of links to allow in a comment before holding for moderation:</label>
<input name="comment_max_links" type="number" step="1" min="0" id="comment_max_links" value="${esc_attr(await opt('comment_max_links'))}" class="small-text" aria-describedby="comment_links_moderation_desc" />
<span id="comment_links_moderation_desc">(A common characteristic of comment spam is a large number of hyperlinks.)</span>
</p>

<p><label for="moderation_keys">When a comment contains any of these words in its content, author name, URL, email, IP address, or browser&#8217;s user agent string, it will be held in the <a href="edit-comments.php?comment_status=moderated">moderation queue</a>. One word or IP address per line. It will match inside words, so &#8220;press&#8221; will match &#8220;WordPress&#8221;.</label></p>
<p>
<textarea name="moderation_keys" rows="10" cols="50" id="moderation_keys" class="large-text code">${esc_textarea(await opt('moderation_keys'))}</textarea>
</p>
</fieldset></td>
</tr>
<tr>
<th scope="row">Disallowed Comment Keys</th>
<td><fieldset><legend class="screen-reader-text"><span>Disallowed Comment Keys</span></legend>
<p><label for="disallowed_keys">When a comment contains any of these words in its content, author name, URL, email, IP address, or browser&#8217;s user agent string, it will be put in the Trash. One word or IP address per line. It will match inside words, so &#8220;press&#8221; will match &#8220;WordPress&#8221;.</label></p>
<p>
<textarea name="disallowed_keys" rows="10" cols="50" id="disallowed_keys" class="large-text code">${esc_textarea(await opt('disallowed_keys'))}</textarea>
</p>
</fieldset></td>
</tr>
</table>

<h2 id="wp-settings-section-avatars" class="title">Avatars</h2>

<p>An avatar is an image that can be associated with a user across multiple websites. In this area, you can choose to display avatars of users who interact with the site.</p>


<table class="form-table" role="presentation">
<tr>
<th scope="row">Avatar Display</th>
<td>
	<label for="show_avatars">
		<input type="checkbox" id="show_avatars" name="show_avatars" value="1" ${show_avatars === '1' ? " checked='checked'" : ''} />
		Show Avatars	</label>
</td>
</tr>
<tr class="avatar-settings${avatar_class}">
<th scope="row">Maximum Rating</th>
<td><fieldset><legend class="screen-reader-text"><span>Maximum Rating</span></legend>

${RATINGS.map(([key, label]) => `\n\t<label><input type='radio' name='avatar_rating' value='${esc_attr(key)}' ${rating === key ? 'checked="checked"' : ''}/> ${label}</label><br />`).join('')}
</fieldset></td>
</tr>
<tr class="avatar-settings${avatar_class}">
<th scope="row">Default Avatar</th>
<td class="defaultavatarpicker"><fieldset><legend class="screen-reader-text"><span>Default Avatar</span></legend>

<p>
For users without a custom avatar of their own, you can either display a generic logo or a generated one based on their email address.<br />
</p>

${avatars}
</fieldset></td>
</tr>
</table>


<p class="submit"><input type="submit" name="submit" id="submit" class="button button-primary" value="Save Changes"  /></p></form>
</div>

`;
	// @ports wp-admin/includes/options.php options_discussion_add_js 7.2
	const footer_script = `	<script>
	(function($){
		var parent = $( '#show_avatars' ),
			children = $( '.avatar-settings' );
		parent.on( 'change', function(){
			children.toggleClass( 'hide-if-js', ! this.checked );
		});
	})(jQuery);
	</script>
	`;
	return options_page(wp, { key: 'discussion', title: 'Discussion Settings', hook_suffix: 'options-discussion.php', body, footer_script });
}
