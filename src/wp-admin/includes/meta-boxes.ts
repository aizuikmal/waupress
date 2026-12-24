// ← wp-admin/includes/meta-boxes.php: the classic editor's boxes for posts and pages (edit-form-advanced.php). What is
// not ported throws: another status than published in the Publish box, a featured image set, custom fields the user can see.
import { esc_attr, esc_html } from '../../html';
import type { Post } from '../../wp-includes/class-wp-query';
import { current_time_mysql, mysql2date } from '../../wp-includes/functions';
import { get_preview_post_link } from '../../wp-includes/link-template';
import { wp_create_nonce } from '../../wp-includes/pluggable';
import { apply_filters } from '../../wp-includes/plugin';
import { wp_dropdown_pages } from '../../wp-includes/post-template';
import { get_page_templates } from '../../wp-includes/theme';
import { admin_url, type WP } from '../../wp-settings';

// @ports wp-admin/includes/template.php touch_time 7.2 (editing a post, tab index 1: no tabindex attributes printed)
function touch_time(post: Post, now: string): string {
	const [date, time] = post.post_date.split(' ');
	const [aa, mm, jj] = date.split('-');
	const [hh, mn, ss] = time.split(':');
	const [cur_date, cur_time] = now.split(' ');
	const [cur_aa, cur_mm, cur_jj] = cur_date.split('-');
	const [cur_hh, cur_mn] = cur_time.split(':');
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	const months = MONTHS.map((m, i) => {
		const n = String(i + 1).padStart(2, '0');
		return `\t\t\t<option value="${n}" data-text="${m}" ${n === mm ? " selected='selected'" : ''}>${n}-${m}</option>\n`;
	}).join('');
	const field = (name: string, label: string, value: string, size: number) =>
		`<label><span class="screen-reader-text">${label}</span><input type="text" id="${name}" name="${name}" value="${value}" size="${size}" maxlength="${size}" autocomplete="off" class="form-required" inputmode="numeric" /></label>`;
	const hidden = ([name, value, cur]: [string, string, string]) =>
		`<input type="hidden" id="hidden_${name}" name="hidden_${name}" value="${value}" />\n<input type="hidden" id="cur_${name}" name="cur_${name}" value="${cur}" />\n`;
	return `<div class="timestamp-wrap"><label><span class="screen-reader-text">Month</span><select class="form-required" id="mm" name="mm">
${months}</select></label> ${field('jj', 'Day', jj, 2)}, ${field('aa', 'Year', aa, 4)} at ${field('hh', 'Hour', hh, 2)}:${field('mn', 'Minute', mn, 2)}</div><input type="hidden" id="ss" name="ss" value="${ss}" />

${([['mm', mm, cur_mm], ['jj', jj, cur_jj], ['aa', aa, cur_aa], ['hh', hh, cur_hh], ['mn', mn, cur_mn]] as [string, string, string][]).map(hidden).join('')}
<p>
<a href="#edit_timestamp" class="save-timestamp hide-if-no-js button">OK</a>
<a href="#edit_timestamp" class="cancel-timestamp hide-if-no-js button-cancel">Cancel</a>
</p>
`;
}

// @ports wp-admin/includes/meta-boxes.php post_submit_meta_box 7.2 (a published page or post with no password, not sticky, by
// a user who can publish; one revision or none)
export async function post_submit_meta_box(wp: WP, post: Post): Promise<string> {
	if (post.post_status !== 'publish') throw new Error(`The classic editor's Publish box for a ${post.post_status} post is not ported yet.`);
	if (post.post_password) throw new Error("The classic editor's Publish box for a password-protected post is not ported yet.");
	if (post.post_type === 'post') throw new Error("The classic editor's Publish box for a post (sticky) is not ported yet.");
	const id = post.ID;
	const { current_user_can } = await import('../../wp-includes/capabilities');
	if (!(await current_user_can(wp, post.post_type === 'page' ? 'publish_pages' : 'publish_posts'))) throw new Error("The classic editor's Publish box for a user who cannot publish is not ported yet.");
	const can_delete = await current_user_can(wp, post.post_type === 'page' ? 'delete_pages' : 'delete_posts');
	const date = `${mysql2date('M j, Y', post.post_date)} at ${mysql2date('H:i', post.post_date)}`;
	return `<div class="submitbox" id="submitpost">

<div id="minor-publishing">

		<div style="display:none;">
		<p class="submit"><input type="submit" name="save" id="save" class="button" value="Save"  /></p>	</div>

	<div id="minor-publishing-actions">
		<div id="save-action">
					</div>

					<div id="preview-action">
								<a class="preview button" href="${esc_attr(get_preview_post_link(wp, post))}" target="wp-preview-${id}" id="post-preview">Preview Changes<span class="screen-reader-text"> (opens in a new tab)</span></a>
				<input type="hidden" name="wp-preview" id="wp-preview" value="" />
			</div>
				</div>

	<div id="misc-publishing-actions">
		<div class="misc-pub-section misc-pub-post-status">
			Status:			<span id="post-status-display">
				Published			</span>

							<a href="#post_status"  class="edit-post-status hide-if-no-js" role="button"><span aria-hidden="true">Edit</span> <span class="screen-reader-text">
					Edit status				</span></a>

				<div id="post-status-select" class="hide-if-js">
					<input type="hidden" name="hidden_post_status" id="hidden_post_status" value="publish" />
					<label for="post_status" class="screen-reader-text">
						Set status					</label>
					<select name="post_status" id="post_status">
													<option selected='selected' value='publish'>Published</option>
													<option value='pending'>Pending Review</option>
													<option value='draft'>Draft</option>
											</select>
					<a href="#post_status" class="save-post-status hide-if-no-js button">OK</a>
					<a href="#post_status" class="cancel-post-status hide-if-no-js button-cancel">Cancel</a>
				</div>
						</div>

		<div class="misc-pub-section misc-pub-visibility" id="visibility">
			Visibility:			<span id="post-visibility-display">
				Public			</span>

							<a href="#visibility" class="edit-visibility hide-if-no-js" role="button"><span aria-hidden="true">Edit</span> <span class="screen-reader-text">
					Edit visibility				</span></a>

				<div id="post-visibility-select" class="hide-if-js">
					<input type="hidden" name="hidden_post_password" id="hidden-post-password" value="" />

					<input type="hidden" name="hidden_post_visibility" id="hidden-post-visibility" value="public" />
					<input type="radio" name="visibility" id="visibility-radio-public" value="public"  checked='checked' /> <label for="visibility-radio-public" class="selectit">Public</label><br />


					<input type="radio" name="visibility" id="visibility-radio-password" value="password"  /> <label for="visibility-radio-password" class="selectit">Password protected</label><br />
					<span id="password-span"><label for="post_password">Password:</label> <input type="text" name="post_password" id="post_password" class="ltr" value=""  maxlength="255" /><br /></span>

					<input type="radio" name="visibility" id="visibility-radio-private" value="private"  /> <label for="visibility-radio-private" class="selectit">Private</label><br />

					<p>
						<a href="#visibility" class="save-post-visibility hide-if-no-js button">OK</a>
						<a href="#visibility" class="cancel-post-visibility hide-if-no-js button-cancel">Cancel</a>
					</p>
				</div>
					</div>

					<div class="misc-pub-section curtime misc-pub-curtime">
				<span id="timestamp">
					Published on: <b>${date}</b>				</span>
				<a href="#edit_timestamp" class="edit-timestamp hide-if-no-js" role="button">
					<span aria-hidden="true">Edit</span>
					<span class="screen-reader-text">
						Edit date and time					</span>
				</a>
				<fieldset id="timestampdiv" class="hide-if-js">
					<legend class="screen-reader-text">
						Date and time					</legend>
					${touch_time(post, current_time_mysql())}					</fieldset>
			</div>
				</div>
	<div class="clear"></div>
</div>

<div id="major-publishing-actions">
		<div id="delete-action">
		${can_delete ? `			<a class="submitdelete deletion" href="${admin_url(wp, `post.php?post=${id}&amp;action=trash&amp;_wpnonce=${wp_create_nonce(wp, `trash-post_${id}`)}`)}">Move to Trash</a>
				` : ''}</div>

	<div id="publishing-action">
		<span class="spinner"></span>
					<input name="original_publish" type="hidden" id="original_publish" value="Update" />
			<input type="submit" name="save" id="publish" class="button button-primary button-large" value="Update"  />				</div>
	<div class="clear"></div>
</div>

</div>
	`;
}

// @ports wp-admin/includes/meta-boxes.php page_attributes_meta_box 7.2 (pages)
// @ports wp-admin/includes/template.php page_template_dropdown 7.2
export async function page_attributes_meta_box(wp: WP, post: Post & { page_template?: string }): Promise<string> {
	const pages = await wp_dropdown_pages(wp, { name: 'parent_id', exclude_tree: post.ID, selected: post.post_parent, show_option_none: '(no parent)', sort_column: 'menu_order, post_title' });
	const parent = pages ? `<p class="post-attributes-label-wrapper parent-id-label-wrapper"><label class="post-attributes-label" for="parent_id">Parent</label></p>
			${pages}			` : '';
	const templates = get_page_templates(wp, post.post_type);
	const { get_post_meta } = await import('../../wp-includes/post');
	const current = String((await get_post_meta(wp, post.ID, '_wp_page_template')) || '');
	const template = templates.length && Number(wp.options.get('page_for_posts')) !== post.ID ? `<p class="post-attributes-label-wrapper page-template-label-wrapper"><label class="post-attributes-label" for="page_template">Template</label>
		</p>
<select name="page_template" id="page_template">
		<option value="default">Default template</option>

${templates.map(([file, name]) => `\t<option value='${esc_attr(file)}' ${file === current ? " selected='selected'" : ''}>${esc_html(name)}</option>`).join('\n')}</select>
	` : '';
	return `${parent}${template}<p class="post-attributes-label-wrapper menu-order-label-wrapper"><label class="post-attributes-label" for="menu_order">Order</label></p>
<input name="menu_order" type="text" size="4" id="menu_order" value="${esc_attr(String(post.menu_order ?? 0))}" />
				<p class="post-attributes-help-text">Need help? Use the Help tab above the screen title.</p>
			`;
}

// @ports wp-admin/includes/meta-boxes.php post_thumbnail_meta_box 7.2
// @ports wp-admin/includes/post.php _wp_post_thumbnail_html 7.2 (no image set)
export async function post_thumbnail_meta_box(wp: WP, post: Post): Promise<string> {
	const { get_post_meta } = await import('../../wp-includes/post');
	if (Number(await get_post_meta(wp, post.ID, '_thumbnail_id')) > 0) throw new Error("The classic editor's Featured image box with an image set is not ported yet.");
	return `<p class="hide-if-no-js"><a href="${esc_attr(admin_url(wp, `media-upload.php?post_id=${post.ID}&type=image&TB_iframe=1`)).replaceAll('&amp;', '&#038;')}" id="set-post-thumbnail" class="thickbox" role="button" aria-haspopup="dialog" aria-controls="wp-media-modal">Set featured image</a></p><input type="hidden" id="_thumbnail_id" name="_thumbnail_id" value="-1" />`;
}

// @ports wp-admin/includes/meta-boxes.php post_excerpt_meta_box 7.2
export const post_excerpt_meta_box = (_wp: WP, post: Post) => `<label class="screen-reader-text" for="excerpt">
	Excerpt</label><textarea rows="1" cols="40" name="excerpt" id="excerpt">${post.post_excerpt}</textarea>
<p>
	Excerpts are optional hand-crafted summaries of your content that can be used in your theme. <a href="https://wordpress.org/documentation/article/what-is-an-excerpt-classic-editor/">Learn more about manual excerpts</a>.</p>
	`;

// @ports wp-admin/includes/meta-boxes.php post_custom_meta_box 7.2 (no field the user can see)
// @ports wp-admin/includes/template.php list_meta 7.2 (none: the hidden table)
// @ports wp-admin/includes/template.php meta_form 7.2 (the keys: unprotected keys in use, at most 30, name order)
// @ports wp-includes/meta.php is_protected_meta 7.2 (a key starting with "_")
export async function post_custom_meta_box(wp: WP, post: Post): Promise<string> {
	const visible = await wp.db.prepare("SELECT COUNT(*) n FROM wp_postmeta WHERE post_id = ? AND meta_key NOT LIKE '\\_%' ESCAPE '\\'").bind(post.ID).first<{ n: number }>();
	if (visible?.n) throw new Error("The classic editor's Custom Fields box with fields to list is not ported yet.");
	const limit = await apply_filters(wp, 'postmeta_form_limit', 30) as number;
	const { results } = await wp.db.prepare("SELECT DISTINCT meta_key FROM wp_postmeta WHERE meta_key NOT BETWEEN '_' AND '_z' AND meta_key NOT LIKE '\\_%' ESCAPE '\\' ORDER BY meta_key LIMIT ?").bind(limit).all<{ meta_key: string }>();
	const keys = results.map(r => r.meta_key);
	const options = keys.length ? `<select id="metakeyselect" name="metakeyselect">
<option value="#NONE#">&mdash; Select &mdash;</option>

${keys.map(k => `<option value='${esc_attr(k)}'>${esc_html(k)}</option>`).join('\n')}</select>
<input class="hidden" type="text" id="metakeyinput" name="metakeyinput" value="" aria-label="New custom field name" />
<button type="button" id="newmeta-button" class="button button-small hide-if-no-js" onclick="jQuery('#metakeyinput, #metakeyselect, #enternew, #cancelnew').toggleClass('hidden');jQuery('#metakeyinput, #metakeyselect').filter(':visible').trigger('focus');">
<span id="enternew">Enter new</span>
<span id="cancelnew" class="hidden">Cancel</span></button>
` : '<input type="text" id="metakeyinput" name="metakeyinput" value="" />\n';
	return `<div id="postcustomstuff">
<div id="ajax-response"></div>

<table id="list-table" style="display: none;">
	<thead>
	<tr>
		<th class="left">Name</th>
		<th>Value</th>
	</tr>
	</thead>
	<tbody id="the-list" data-wp-lists="list:meta">
	<tr><td></td></tr>
	</tbody>
</table><p><strong>Add Custom Field:</strong></p>
<table id="newmeta">
<thead>
<tr>
<th class="left"><label for="metakeyselect">Name</label></th>
<th><label for="metavalue">Value</label></th>
</tr>
</thead>

<tbody>
<tr>
<td id="newmetaleft" class="left">
	${options}</td>
<td><textarea id="metavalue" name="metavalue" rows="2" cols="25"></textarea>
	<input type="hidden" id="_ajax_nonce-add-meta" name="_ajax_nonce-add-meta" value="${wp_create_nonce(wp, 'add-meta')}" /></td>
</tr>
</tbody>
</table>
<div class="submit add-custom-field">
	<input type="submit" name="addmeta" id="newmeta-submit" class="button" value="Add Custom Field" data-wp-lists="add:the-list:newmeta"  /></div>
	</div>
<p>
	Custom fields can be used to add extra metadata to a post that you can <a href="https://wordpress.org/documentation/article/assign-custom-fields/">use in your theme</a>.</p>
	`;
}
