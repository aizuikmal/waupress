// ← wp-admin/includes/meta-boxes.php: the classic editor's boxes for posts and pages (edit-form-advanced.php). What is
// not ported throws: another status than published in the Publish box, a featured image set, custom fields the user can see.
import { esc_attr, esc_html } from '../../html';
import type { Post } from '../../wp-includes/class-wp-query';
import { current_time_mysql, mysql2date } from '../../wp-includes/functions';
import { get_preview_post_link } from '../../wp-includes/link-template';
import { esc_url } from '../../wp-includes/formatting';
import { is_post_type_viewable } from '../../wp-includes/post';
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
// a user who can publish; its revisions' row where it has more than one; no Preview button for a type that is not viewable)
export async function post_submit_meta_box(wp: WP, post: Post, box?: { args?: Record<string, unknown> | null }): Promise<string> {
	if (post.post_status !== 'publish') throw new Error(`The classic editor's Publish box for a ${post.post_status} post is not ported yet.`);
	if (post.post_password) throw new Error("The classic editor's Publish box for a password-protected post is not ported yet.");
	if (post.post_type === 'post') throw new Error("The classic editor's Publish box for a post (sticky) is not ported yet.");
	const id = post.ID;
	const { current_user_can } = await import('../../wp-includes/capabilities');
	if (!(await current_user_can(wp, post.post_type === 'page' ? 'publish_pages' : 'publish_posts'))) throw new Error("The classic editor's Publish box for a user who cannot publish is not ported yet.");
	const can_delete = await current_user_can(wp, post.post_type === 'page' ? 'delete_pages' : 'delete_posts');
	const date = `${mysql2date('M j, Y', post.post_date)} at ${mysql2date('H:i', post.post_date)}`;
	// (more than one revision: register_and_do_post_meta_boxes hands their count and the latest's id; number_format_i18n)
	const revisions_count = box?.args?.revisions_count ? Number(box.args.revisions_count).toLocaleString('en-US') : '';
	return `<div class="submitbox" id="submitpost">

<div id="minor-publishing">

		<div style="display:none;">
		<p class="submit"><input type="submit" name="save" id="save" class="button" value="Save"  /></p>	</div>

	<div id="minor-publishing-actions">
		<div id="save-action">
					</div>

					${is_post_type_viewable(wp, post.post_type) ? `<div id="preview-action">
								<a class="preview button" href="${esc_attr(get_preview_post_link(wp, post))}" target="wp-preview-${id}" id="post-preview">Preview Changes<span class="screen-reader-text"> (opens in a new tab)</span></a>
				<input type="hidden" name="wp-preview" id="wp-preview" value="" />
			</div>
				` : ''}</div>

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

		${revisions_count ? `			<div class="misc-pub-section misc-pub-revisions">
				Revisions: <b>${revisions_count}</b>				<a class="hide-if-no-js" href="${esc_url(admin_url(wp, `revision.php?revision=${Number(box!.args!.revision_id)}`))}"><span aria-hidden="true">Browse</span> <span class="screen-reader-text">
					Browse revisions				</span></a>
			</div>
					` : ''}<div class="misc-pub-section curtime misc-pub-curtime">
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

// @ports wp-admin/includes/meta-boxes.php post_revisions_meta_box 7.2
// @ports wp-includes/post-template.php wp_list_post_revisions 7.2 (all of them, newest first: wp_get_post_revisions)
// @ports wp-includes/post-template.php wp_post_revision_title_expanded 7.2 (a revision or an autosave; no
// wp_post_revision_title_expanded filters)
export async function post_revisions_meta_box(wp: WP, post: Post): Promise<string> {
	const { results } = await wp.db.prepare("SELECT ID, post_author, post_modified, post_modified_gmt, post_name FROM wp_posts WHERE post_parent = ? AND post_type = 'revision' AND post_status = 'inherit' ORDER BY post_date DESC, ID DESC")
		.bind(post.ID).all<{ ID: number; post_author: number; post_modified: string; post_modified_gmt: string; post_name: string }>();
	if (!results.length) return '';
	const { get_avatar } = await import('../../wp-includes/admin-bar');
	const { get_user_by } = await import('../../wp-includes/user');
	const { human_time_diff } = await import('../../wp-includes/functions');
	let rows = '';
	for (const revision of results) {
		const author = await get_user_by(wp.db, 'id', revision.post_author);
		const gravatar = await get_avatar(wp, author?.user_email ?? '', 24);
		// (the revision's edit link: revision.php; the user may edit it as they may the post)
		const date = `<a href='${admin_url(wp, `revision.php?revision=${revision.ID}`)}'>${mysql2date('F j, Y @ H:i:s', revision.post_modified)}</a>`;
		const ago = human_time_diff(Math.floor(Date.parse(`${revision.post_modified_gmt.replace(' ', 'T')}Z`) / 1000));
		let title = `${gravatar} ${author ? esc_html(author.display_name) : ''}, ${ago} ago (${date})`;
		if (revision.post_name.startsWith(`${post.ID}-autosave`)) title = `${title} [Autosave]`; // wp_is_post_autosave()
		rows += `\t<li>${title}</li>\n`;
	}
	return `<div class='hide-if-js'><p>JavaScript must be enabled to use this feature.</p></div>\n<ul class='post-revisions hide-if-no-js'>\n${rows}</ul>`;
}

// @ports wp-admin/includes/meta-boxes.php post_tags_meta_box 7.2 (a user who can assign terms)
// @ports wp-admin/includes/taxonomy.php get_terms_to_edit 7.2
export async function post_tags_meta_box(wp: WP, post: Post, box: { args?: Record<string, unknown> | null }): Promise<string> {
	const { get_taxonomy, get_the_terms } = await import('../../wp-includes/taxonomy');
	const { current_user_can } = await import('../../wp-includes/capabilities');
	const tax_name = esc_attr(String(box.args?.taxonomy ?? 'post_tag'));
	const taxonomy = get_taxonomy(wp, String(box.args?.taxonomy ?? 'post_tag'))!;
	if (!(await current_user_can(wp, taxonomy.cap.assign_terms))) throw new Error("The classic editor's tags box for a user who cannot assign terms is not ported yet.");
	// get_terms_to_edit(): the post's terms' names, comma-separated (esc_attr)
	const terms = (await get_the_terms(wp, [post.ID], tax_name)).get(post.ID) ?? [];
	const terms_to_edit = terms.map(t => t.name).join(',');
	return `<div class="tagsdiv" id="${tax_name}">
	<div class="jaxtag">
	<div class="nojs-tags hide-if-js">
		<label for="tax-input-${tax_name}">${taxonomy.labels.add_or_remove_items}</label>
		<p><textarea name="tax_input[${tax_name}]" rows="3" cols="20" class="the-tags" id="tax-input-${tax_name}"  aria-describedby="new-tag-${tax_name}-desc">${esc_attr(terms_to_edit).replaceAll(',', ', ')}</textarea></p>
	</div>
		<div class="ajaxtag hide-if-no-js">
		<label class="screen-reader-text" for="new-tag-${tax_name}">${taxonomy.labels.add_new_item}</label>
		<input data-wp-taxonomy="${tax_name}" type="text" id="new-tag-${tax_name}" name="newtag[${tax_name}]" class="newtag form-input-tip" size="16" autocomplete="off" aria-describedby="new-tag-${tax_name}-desc" value="" />
		<input type="button" class="button tagadd" value="Add" />
	</div>
	<p class="howto" id="new-tag-${tax_name}-desc">${taxonomy.labels.separate_items_with_commas}</p>
		</div>
	<ul class="tagchecklist" role="list"></ul>
</div>
	<p class="hide-if-no-js"><button type="button" class="button-link tagcloud-link" id="link-${tax_name}" aria-expanded="false">${taxonomy.labels.choose_from_most_used}</button></p>
	`;
}

// @ports wp-admin/includes/meta-boxes.php post_categories_meta_box 7.2 (a user who can edit terms; no
// post_edit_category_parent_dropdown_args filters)
// @ports wp-admin/includes/template.php wp_popular_terms_checklist 7.2 (the ten most used, count order)
// @ports wp-admin/includes/template.php wp_terms_checklist 7.2 (the post's terms checked and on top; no child terms: they throw)
// @ports wp-admin/includes/class-walker-category-checklist.php Walker_Category_Checklist::start_el 7.2 (not list_only)
export async function post_categories_meta_box(wp: WP, post: Post, box: { args?: Record<string, unknown> | null }): Promise<string> {
	const { get_taxonomy, get_terms_query, get_the_terms, wp_dropdown_categories_args } = await import('../../wp-includes/taxonomy');
	const { current_user_can } = await import('../../wp-includes/capabilities');
	const tax_name = esc_attr(String(box.args?.taxonomy ?? 'category'));
	const taxonomy = get_taxonomy(wp, tax_name)!;
	if (!(await current_user_can(wp, taxonomy.cap.edit_terms))) throw new Error("The classic editor's categories box for a user who cannot edit terms is not ported yet.");
	const disabled = (await current_user_can(wp, taxonomy.cap.assign_terms)) ? '' : " disabled='disabled'";
	const all = await get_terms_query(wp, { taxonomy: tax_name, orderby: 'name' });
	if (all.some(t => t.parent)) throw new Error("The classic editor's categories box with child terms is not ported yet.");
	const checked = new Set(((await get_the_terms(wp, [post.ID], tax_name)).get(post.ID) ?? []).map(t => t.term_id));
	const name = tax_name === 'category' ? 'post_category' : `tax_input[${tax_name}]`;
	// The Most Used tab: the ten terms with the highest count (empty ones left out); the walker marks them too.
	const popular = all.filter(t => t.count > 0).sort((a, b) => b.count - a.count).slice(0, 10);
	const popular_ids = new Set(popular.map(t => t.term_id));
	const popular_list = popular.map(t => `

		<li id="popular-${tax_name}-${t.term_id}" class="popular-category">
			<label class="selectit">
				<input id="in-popular-${tax_name}-${t.term_id}" type="checkbox" ${checked.has(t.term_id) ? 'checked="checked"' : ''} value="${t.term_id}" ${disabled} />
				${esc_html(t.name)}			</label>
		</li>

		`).join('');
	// (the element ids: wp_unique_prefixed_id(), counted per prefix through the request)
	const { wp_unique_prefixed_id } = await import('../../wp-includes/functions');
	const li = (t: { term_id: number; name: string }) => {
		const li_id = wp_unique_prefixed_id(wp, `in-${tax_name}-${t.term_id}-`), checkbox_id = wp_unique_prefixed_id(wp, `in-${tax_name}-${t.term_id}-`);
		return `\n<li id='${esc_attr(li_id)}'${popular_ids.has(t.term_id) ? ' class="popular-category"' : ''}><label class="selectit"><input value="${t.term_id}" type="checkbox" name="${name}[]" id="${esc_attr(checkbox_id)}"${checked.has(t.term_id) ? " checked='checked'" : ''}${disabled} /> ${esc_html(t.name)}</label></li>\n`;
	};
	// checked_ontop: the post's terms first, then the rest
	const checklist = [...all.filter(t => checked.has(t.term_id)), ...all.filter(t => !checked.has(t.term_id))].map(li).join('');
	const dropdown = await wp_dropdown_categories_args(wp, { taxonomy: tax_name, name: `new${tax_name}_parent`, orderby: 'name', show_option_none: `&mdash; ${taxonomy.labels.parent_item} &mdash;` });
	return `	<div id="taxonomy-${tax_name}" class="categorydiv">
		<ul id="${tax_name}-tabs" class="category-tabs" role="tablist">
			<li class="tabs"><a href="#${tax_name}-all" role="tab" aria-selected="true" aria-controls="${tax_name}-all">${taxonomy.labels.all_items}</a></li>
			<li class="hide-if-no-js"><a href="#${tax_name}-pop" role="tab" aria-controls="${tax_name}-pop">${esc_html(taxonomy.labels.most_used)}</a></li>
		</ul>

		<div id="${tax_name}-pop" class="tabs-panel" style="display: none;" role="tabpanel">
			<ul id="${tax_name}checklist-pop" class="categorychecklist form-no-clear" >
				${popular_list}			</ul>
		</div>

		<div id="${tax_name}-all" class="tabs-panel" role="tabpanel">
			<input type='hidden' name='${name}[]' value='0' />			<ul id="${tax_name}checklist" data-wp-lists="list:${tax_name}" class="categorychecklist form-no-clear">
				${checklist}			</ul>
		</div>
				<div id="${tax_name}-adder" class="wp-hidden-children">
				<a id="${tax_name}-add-toggle" href="#${tax_name}-add" class="hide-if-no-js taxonomy-add-new">
					+ ${taxonomy.labels.add_new_item}				</a>
				<p id="${tax_name}-add" class="category-add wp-hidden-child">
					<label class="screen-reader-text" for="new${tax_name}">${taxonomy.labels.add_new_item}</label>
					<input type="text" name="new${tax_name}" id="new${tax_name}" class="form-required form-input-tip" value="${esc_attr(taxonomy.labels.new_item_name)}" aria-required="true" />
					<label class="screen-reader-text" for="new${tax_name}_parent">
						${taxonomy.labels.parent_item_colon}					</label>
					${dropdown}					<input type="button" id="${tax_name}-add-submit" data-wp-lists="add:${tax_name}checklist:${tax_name}-add" class="button category-add-submit" value="${esc_attr(taxonomy.labels.add_new_item)}" />
					<input type="hidden" id="_ajax_nonce-add-${tax_name}" name="_ajax_nonce-add-${tax_name}" value="${wp_create_nonce(wp, `add-${tax_name}`)}" />					<span id="${tax_name}-ajax-response"></span>
				</p>
			</div>
			</div>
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
