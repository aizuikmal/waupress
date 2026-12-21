// ← wp-admin/options-privacy.php: Privacy settings (choose or create the Privacy Policy page; the Policy Guide tab is not ported).
import { html as h } from '../html';
import { current_user_can } from '../wp-includes/capabilities';
import { esc_url } from '../wp-includes/formatting';
import { add_query_arg, current_time_mysql, wp_die, wp_nonce_ays } from '../wp-includes/functions';
import { get_permalink } from '../wp-includes/link-template';
import { get_option, update_option } from '../wp-includes/option';
import { get_post } from '../wp-includes/post';
import { wp_dropdown_pages } from '../wp-includes/post-template';
import { wp_create_nonce, wp_verify_nonce } from '../wp-includes/pluggable';
import { admin_url, type WP } from '../wp-settings';
import { add_settings_error, options_page } from './includes/options';
import { wp_redirect } from './post';
import settings from './settings.json' with { type: 'json' };

// @ports wp-admin/options-privacy.php 7.2
export async function options_privacy_php(wp: WP, form: FormData | null): Promise<Response> {
	if (!(await current_user_can(wp, 'manage_privacy_options'))) return wp_die(h`Sorry, you are not allowed to manage privacy options on this site.`);
	const action = String(form?.get('action') ?? '');
	if (action) {
		if (!wp_verify_nonce(wp, String(form!.get('_wpnonce') ?? ''), action)) return wp_nonce_ays(wp, action);
		if (action === 'set-privacy-page') {
			const previous = Number(await get_option(wp, 'wp_page_for_privacy_policy', 0)) || 0;
			const id = Number(form!.get('page_for_privacy_policy')) || 0;
			await update_option(wp, 'wp_page_for_privacy_policy', String(id));
			let type = 'success', message: string;
			if (id) {
				// (A classic theme would also get a "Remember to update your menus" link; a block theme has no menus support.)
				message = 'Privacy Policy page updated successfully.';
			} else if (previous) message = 'Privacy Policy page removed.';
			else { message = 'No Privacy Policy page is currently set.'; type = 'info'; }
			add_settings_error(wp, 'page_for_privacy_policy', 'page_for_privacy_policy', message, type);
		} else if (action === 'create-privacy-page') {
			// wp_insert_post: a draft page with WordPress's suggested text (WP_Privacy_Policy_Content::get_default_content).
			const now = current_time_mysql(Number(wp.options.get('gmt_offset') ?? 0));
			const res = await wp.db.prepare(`INSERT INTO wp_posts (post_author, post_date, post_date_gmt, post_content, post_title, post_excerpt, post_status, comment_status, ping_status,
				post_name, to_ping, pinged, post_modified, post_modified_gmt, post_content_filtered, post_parent, guid, menu_order, post_type) VALUES (?, ?, '0000-00-00 00:00:00', ?, 'Privacy Policy', '', 'draft', 'closed', 'closed', '', '', '', ?, ?, '', 0, '', 0, 'page')`)
				.bind(wp.user!.ID, now, settings.privacy_policy_content.replaceAll('{{siteurl}}', wp.siteurl), now, current_time_mysql()).run();
			const id = res.meta.last_row_id;
			await wp.db.prepare('UPDATE wp_posts SET guid = ? WHERE ID = ?').bind(`${wp.siteurl}/?page_id=${id}`, id).run();
			wp.pages.set(id, { name: '', parent: 0 });
			await update_option(wp, 'wp_page_for_privacy_policy', String(id));
			return wp_redirect(wp, admin_url(wp, `post.php?post=${id}&action=edit`));
		}
	}
	let exists = false;
	const page_id = Number(await get_option(wp, 'wp_page_for_privacy_policy', 0)) || 0;
	const page = page_id ? await get_post(wp, page_id) : null;
	if (page_id) {
		if (!page) add_settings_error(wp, 'page_for_privacy_policy', 'page_for_privacy_policy', 'The currently selected Privacy Policy page does not exist. Please create or select a new page.');
		else if (page.post_status === 'trash') add_settings_error(wp, 'page_for_privacy_policy', 'page_for_privacy_policy', 'The currently selected Privacy Policy page is in the Trash. Please create or select a new Privacy Policy page or <a href="edit.php?post_status=trash&post_type=page">restore the current page</a>.');
		else exists = true;
	}
	let links = '';
	if (exists && page) {
		const edit = add_query_arg({ post: page_id, action: 'edit' }, admin_url(wp, 'post.php'));
		const view = page.post_status === 'publish' ? 'view' : 'preview';
		links = `				<strong>
				<a href="${esc_url(edit)}">Edit</a> or <a href="${esc_url(get_permalink(wp, page))}">${view}</a> your Privacy Policy page content.				</strong>
			`;
	}
	const has_pages = !!(await wp.db.prepare("SELECT 1 FROM wp_posts WHERE post_type = 'page' AND post_status IN ('publish', 'draft') LIMIT 1").first());
	const referer = esc_url(wp.url.pathname + wp.url.search);
	const select_row = has_pages ? `		<tr>
			<th scope="row">
				<label for="page_for_privacy_policy">
					${exists ? 'Change your Privacy Policy page' : 'Select a Privacy Policy page'}				</label>
			</th>
			<td>
				<form method="post">
					<input type="hidden" name="action" value="set-privacy-page" />
					${await wp_dropdown_pages(wp, { name: 'page_for_privacy_policy', sort_column: 'post_title', show_option_none: '&mdash; Select &mdash;', option_none_value: '0', selected: page_id, post_status: ['draft', 'publish'] })}<input type="hidden" id="_wpnonce" name="_wpnonce" value="${wp_create_nonce(wp, 'set-privacy-page')}" /><input type="hidden" name="_wp_http_referer" value="${referer}" /><input type="submit" name="submit" id="set-page" class="button button-primary" value="Use This Page"  />				</form>
			</td>
		</tr>
		` : '';
	const body = `		<div class="privacy-settings-header">
	<div class="privacy-settings-title-section">
		<h1>
			Privacy		</h1>
	</div>

	<nav class="privacy-settings-tabs-wrapper hide-if-no-js" aria-label="Secondary menu">
		<a href="${esc_url(admin_url(wp, 'options-privacy.php'))}" class="privacy-settings-tab active" aria-current="true">
			Settings		</a>

		<a href="${esc_url(admin_url(wp, 'options-privacy.php?tab=policyguide'))}" class="privacy-settings-tab">
			Policy Guide		</a>
	</nav>
</div>

<hr class="wp-header-end">

<div class="notice notice-error hide-if-js"><p>The Privacy Settings require JavaScript.</p></div>
<div class="privacy-settings-body hide-if-no-js">
	<h2>Privacy Settings</h2>
	<p>
		As a website owner, you may need to follow national or international privacy laws. For example, you may need to create and display a privacy policy.		If you already have a Privacy Policy page, please select it below. If not, please create one.	</p>
	<p>
		The new page will include help and suggestions for your privacy policy.		However, it is your responsibility to use those resources correctly, to provide the information that your privacy policy requires, and to keep that information current and accurate.	</p>
	<p>
		After your Privacy Policy page is set, you should edit it.		You should also review your privacy policy from time to time, especially after installing or updating any themes or plugins. There may be changes or new suggested information for you to consider adding to your policy.	</p>
	<p>
		${links}Need help putting together your new Privacy Policy page? <a href="${esc_url(admin_url(wp, 'options-privacy.php?tab=policyguide'))}" >Check out the privacy policy guide</a> for recommendations on what content to include, along with policies suggested by your plugins and theme.	</p>
	<hr>
		<table class="form-table tools-privacy-policy-page" role="presentation">
		<tr>
			<th scope="row">
				<label for="create-page">
				${has_pages ? 'Create a new Privacy Policy page' : 'There are no pages.'}				</label>
			</th>
			<td>
				<form class="wp-create-privacy-page" method="post">
					<input type="hidden" name="action" value="create-privacy-page" />
					<input type="hidden" id="_wpnonce" name="_wpnonce" value="${wp_create_nonce(wp, 'create-privacy-page')}" /><input type="hidden" name="_wp_http_referer" value="${referer}" /><input type="submit" name="submit" id="create-page" class="button" value="Create"  />				</form>
			</td>
		</tr>
		${select_row}	</table>
</div>
`;
	return options_page(wp, { key: 'privacy', title: 'Privacy', hook_suffix: 'options-privacy.php', body, scripts: ['privacy-tools'], body_class: ' privacy-settings ' });
}
