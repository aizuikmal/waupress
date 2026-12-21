// ← wp-admin/options-writing.php: Writing Settings.
import { esc_attr, esc_html, html as h } from '../html';
import { current_user_can } from '../wp-includes/capabilities';
import { esc_textarea } from '../wp-includes/formatting';
import { wp_die } from '../wp-includes/functions';
import { get_option } from '../wp-includes/option';
import { wp_generate_password } from '../wp-includes/pluggable';
import { wp_dropdown_categories_args } from '../wp-includes/taxonomy';
import type { WP } from '../wp-settings';
import { options_page, settings_fields } from './includes/options';

// @ports wp-includes/post-formats.php get_post_format_strings 7.2
const POST_FORMATS: [string, string][] = [['aside', 'Aside'], ['chat', 'Chat'], ['gallery', 'Gallery'], ['link', 'Link'], ['image', 'Image'], ['quote', 'Quote'], ['status', 'Status'], ['video', 'Video'], ['audio', 'Audio']];

// @ports wp-admin/options-writing.php 7.2 (no link manager, no old smilies/balanceTags options)
export async function options_writing_php(wp: WP): Promise<Response> {
	if (!(await current_user_can(wp, 'manage_options'))) return wp_die(h`<h1>You need a higher level of permission.</h1><p>Sorry, you are not allowed to manage options for this site.</p>`, '', 403);
	const opt = async (k: string, d = '') => String(await get_option(wp, k, d) ?? '');
	const category = (name: string, selected: string) => wp_dropdown_categories_args(wp, { taxonomy: 'category', name, orderby: 'name', selected: Number(selected) });
	const format = await opt('default_post_format', '0');
	const update_services = (await opt('blog_public', '1')) === '1'
		? `	<p><label for="ping_sites">
		When you publish a new post, WordPress automatically notifies the following site update services. For more about this, see the <a href="https://developer.wordpress.org/advanced-administration/wordpress/update-services/">Update Services</a> documentation article. Separate multiple service URLs with line breaks.	</label></p>

	<textarea name="ping_sites" id="ping_sites" class="large-text code" rows="3">${esc_textarea(await opt('ping_sites'))}</textarea>

	`
		: `	<p>
		WordPress is not notifying any <a href="https://developer.wordpress.org/advanced-administration/wordpress/update-services/">Update Services</a> because of your site&#8217;s <a href="options-reading.php">visibility settings</a>.	</p>
	`;
	const body = `<div class="wrap">
<h1>Writing Settings</h1>

<form method="post" action="options.php">
${settings_fields(wp, 'writing')}
<table class="form-table" role="presentation">
<tr>
<th scope="row"><label for="default_category">Default Post Category</label></th>
<td>
${await category('default_category', await opt('default_category', '1'))}</td>
</tr>
<tr>
<th scope="row"><label for="default_post_format">Default Post Format</label></th>
<td>
	<select name="default_post_format" id="default_post_format">
		<option value="0">Standard</option>
${POST_FORMATS.map(([slug, name]) => `		<option${slug === format ? " selected='selected'" : ''} value="${esc_attr(slug)}">${esc_html(name)}</option>\n`).join('')}	</select>
</td>
</tr>

</table>

<h2 id="wp-settings-section-post-via-email" class="title">Post via email</h2>
<p>
	To post to WordPress by email, you must set up a secret email account with POP3 access. Any mail received at this address will be posted, so it&#8217;s a good idea to keep this address very secret. Here are three random strings you could use: <kbd>${wp_generate_password(8, false)}</kbd>, <kbd>${wp_generate_password(8, false)}</kbd>, <kbd>${wp_generate_password(8, false)}</kbd>.</p>

<table class="form-table" role="presentation">
<tr>
<th scope="row"><label for="mailserver_url">Mail Server</label></th>
<td><input name="mailserver_url" type="text" id="mailserver_url" value="${esc_attr(await opt('mailserver_url'))}" class="regular-text code" />
<label for="mailserver_port">Port</label>
<input name="mailserver_port" type="text" id="mailserver_port" value="${esc_attr(await opt('mailserver_port'))}" class="small-text" />
</td>
</tr>
<tr>
<th scope="row"><label for="mailserver_login">Login Name</label></th>
<td><input name="mailserver_login" type="text" id="mailserver_login" value="${esc_attr(await opt('mailserver_login'))}" class="regular-text ltr" /></td>
</tr>
<tr class="mailserver-pass-wrap">
	<th scope="row">
		<label for="mailserver_pass">
			Password		</label>
	</th>
	<td>
		<input type="hidden" value=" " /><!-- #24364 workaround -->
		<span class="wp-pwd">
			<input type="text" name="mailserver_pass" id="mailserver_pass" class="regular-text ltr" autocomplete="off" data-reveal="1" data-pw="${esc_attr(await opt('mailserver_pass'))}" />
			<button type="button" class="button wp-hide-pw hide-if-no-js" data-toggle="0" data-start-masked="1" aria-label="Hide password">
				<span class="dashicons dashicons-visibility" aria-hidden="true"></span>
			</button>
		</span>
	</td>
</tr>
<tr>
<th scope="row"><label for="default_email_category">Default Mail Category</label></th>
<td>
	${await category('default_email_category', await opt('default_email_category', '1'))}</td>
</tr>
	</table>

<h2 id="wp-settings-section-update-services" class="title">Update Services</h2>

${update_services}

<p class="submit"><input type="submit" name="submit" id="submit" class="button button-primary" value="Save Changes"  /></p></form>
</div>

`;
	return options_page(wp, { key: 'writing', title: 'Writing Settings', hook_suffix: 'options-writing.php', body, scripts: ['user-profile'] });
}
