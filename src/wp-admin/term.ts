// ← wp-admin/term.php and edit-tag-form.php: Edit Category / Edit Tag.
import { esc_attr, esc_html, html as h } from '../html';
import { esc_textarea, esc_url } from '../wp-includes/formatting';
import { add_query_arg, remove_query_arg, wp_die } from '../wp-includes/functions';
import { wp_create_nonce } from '../wp-includes/pluggable';
import { current_user_can_term, get_taxonomy, get_term, get_term_link, is_taxonomy_viewable, wp_dropdown_categories_args } from '../wp-includes/taxonomy';
import { get_post_type_object } from '../wp-includes/post';
import { admin_url, type WP } from '../wp-settings';
import { admin_page } from './admin-header';
import { term_message } from './edit-tags';
import { wp_redirect } from './post';

// @ports wp-admin/term.php 7.2
export async function term_php(wp: WP): Promise<Response> {
	const q = wp.url.searchParams;
	const taxnow = q.get('taxonomy') ?? '';
	if (!q.get('tag_ID')) return wp_redirect(wp, add_query_arg(taxnow ? { taxonomy: taxnow } : {}, admin_url(wp, 'edit-tags.php')));
	const tag_ID = Math.abs(parseInt(q.get('tag_ID')!, 10) || 0);
	const tag = await get_term(wp, tag_ID, taxnow || undefined);
	if (!tag) return wp_die(h`You attempted to edit an item that does not exist. Perhaps it was deleted?`);
	const taxonomy = tag.taxonomy;
	const tax = get_taxonomy(wp, taxonomy);
	const labels = tax?.labels;
	if (!labels || !(await current_user_can_term(wp, 'edit_term', tag))) return wp_die(h`<h1>You need a higher level of permission.</h1><p>Sorry, you are not allowed to edit this item.</p>`, '', 403);

	// @ports wp-admin/edit-tag-form.php 7.2
	const back = remove_query_arg(['action', 'message', 'tag_ID'], q.get('wp_http_referer') ?? '');
	const n = Number(q.get('message')) || 0;
	let notice = '';
	if (n && term_message(taxonomy, n)) {
		const back_link = back ? `<p><a href="${esc_url(back.startsWith('/') || back.startsWith(wp.siteurl) ? back : admin_url(wp, `term.php?taxonomy=${taxonomy}`))}">${labels.back_to_items}</a></p>` : '';
		notice = `<div class="notice notice-${q.has('error') ? 'error' : 'success'}" id="message"><p><strong>${term_message(taxonomy, n)}</strong></p>${back_link}</div>`;
	}
	// @ports wp-includes/functions.php wp_original_referer_field 7.2 ('previous': the Referer header)
	const original = q.get('_wp_original_http_referer') ?? wp.req.headers.get('referer') ?? '';
	const referer = esc_url(remove_query_arg(['_wp_http_referer'], wp.url.pathname + wp.url.search));
	const hierarchical = !!tax?.hierarchical;
	const parent = hierarchical ? `		<tr class="form-field term-parent-wrap">
			<th scope="row"><label for="parent">${esc_html(labels.parent_item)}</label></th>
			<td>
				${await wp_dropdown_categories_args(wp, { taxonomy, name: 'parent', orderby: 'name', selected: tag.parent, exclude_tree: tag.term_id, show_option_none: 'None', aria_describedby: 'parent-description' })}									<p class="description" id="parent-description">${taxonomy === 'category' ? 'Categories, unlike tags, can have a hierarchy. You might have a Jazz category, and under that have children categories for Bebop and Big Band. Totally optional.' : labels.parent_field_description}</p>
							</td>
		</tr>
` : '';
	const del = (await current_user_can_term(wp, 'delete_term', tag)) ? `			<span id="delete-link">
			<a class="delete" href="${esc_url(admin_url(wp, `edit-tags.php?action=delete&taxonomy=${taxonomy}&tag_ID=${tag.term_id}&_wpnonce=${wp_create_nonce(wp, `delete-tag_${tag.term_id}`)}`))}">Delete</a>
		</span>
	` : '';
	const body = `<div class="wrap">
<h1>${labels.edit_item}</h1>

${notice}
<div id="ajax-response"></div>

<form name="edittag" id="edittag" method="post" action="edit-tags.php" class="validate"
>
<input type="hidden" name="action" value="editedtag" />
<input type="hidden" name="tag_ID" value="${tag_ID}" />
<input type="hidden" name="taxonomy" value="${esc_attr(taxonomy)}" />
<input type="hidden" name="_wp_original_http_referer" value="${esc_attr(original)}" /><input type="hidden" id="_wpnonce" name="_wpnonce" value="${wp_create_nonce(wp, `update-tag_${tag_ID}`)}" /><input type="hidden" name="_wp_http_referer" value="${referer}" />	<table class="form-table" role="presentation">
		<tr class="form-field form-required term-name-wrap">
			<th scope="row"><label for="name">Name</label></th>
			<td><input name="name" id="name" type="text" value="${esc_attr(tag.name)}" size="40" aria-required="true" aria-describedby="name-description" />
			<p class="description" id="name-description">${labels.name_field_description}</p></td>
		</tr>
		<tr class="form-field term-slug-wrap">
			<th scope="row"><label for="slug">Slug</label></th>
						<td><input name="slug" id="slug" type="text" value="${esc_attr(decodeURIComponent(tag.slug))}" size="40" aria-describedby="slug-description" />
			<p class="description" id="slug-description">${labels.slug_field_description}</p></td>
		</tr>
${parent}		<tr class="form-field term-description-wrap">
			<th scope="row"><label for="description">Description</label></th>
			<td><textarea name="description" id="description" rows="5" cols="50" class="large-text" aria-describedby="description-description">${esc_textarea(tag.description)}</textarea>
			<p class="description" id="description-description">${labels.desc_field_description}</p></td>
		</tr>
			</table>

<div class="edit-tag-actions">

	<input type="submit" class="button button-primary" value="Update"  />
${del}
</div>

</form>
</div>

<script>
try{document.forms.edittag.name.focus();}catch(e){}
</script>
	`;
	const post_type = get_post_type_object(wp, q.get('post_type') ?? '') ? q.get('post_type')! : 'post'; // WP_Screen::get
	const [parent_file, submenu_file] = post_type !== 'post' ? [`edit.php?post_type=${post_type}`, `edit-tags.php?taxonomy=${taxonomy}&amp;post_type=${post_type}`] : ['edit.php', `edit-tags.php?taxonomy=${taxonomy}`];
	return admin_page(wp, {
		title: labels.edit_item, hook_suffix: 'term.php', screen_id: `edit-${taxonomy}`, parent_file, submenu_file, typenow: post_type, taxonomy,
		scripts: ['admin-tags'], styles: [],
		screen: { help_tabs: [], help_sidebar: '', nonce: '' }, view_link: is_taxonomy_viewable(wp, taxonomy) ? [labels.view_item, await get_term_link(wp, tag)] : undefined,
		body,
	});
}
