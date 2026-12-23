// ← wp-admin/edit-tags.php: the Categories and Tags screens, and any registered taxonomy's (add form, list), and their non-JS actions.
import { esc_attr, esc_html, html as h } from '../html';
import { current_user_can } from '../wp-includes/capabilities';
import { esc_url } from '../wp-includes/formatting';
import { add_query_arg, remove_query_arg, wp_die, wp_nonce_ays } from '../wp-includes/functions';
import { wp_create_nonce, wp_verify_nonce } from '../wp-includes/pluggable';
import {
	current_user_can_term, get_cat_name, get_edit_term_link, get_taxonomy, get_term, wp_delete_term, wp_dropdown_categories_args,
	wp_insert_term, wp_update_term,
} from '../wp-includes/taxonomy';
import { get_post_type_object } from '../wp-includes/post';
import { do_action } from '../wp-includes/plugin';
import { get_user_meta } from '../wp-includes/user';
import { admin_url, type WP } from '../wp-settings';
import { admin_page } from './admin-header';
import { WP_Terms_List_Table } from './includes/class-wp-terms-list-table';
import { wp_redirect } from './post';

// The request as PHP's $_REQUEST sees it: the query string, then the posted form on top.
export type Fields = { get(k: string): string | null; all(k: string): string[]; has(k: string): boolean };
export function request_fields(wp: WP, form: FormData | null): Fields {
	const q = wp.url.searchParams;
	return {
		get: k => (form?.has(k) ? String(form.get(k)) : q.get(k)),
		all: k => (form?.has(k) ? form.getAll(k).map(String) : q.getAll(k)),
		has: k => !!form?.has(k) || q.has(k),
	};
}

// @ports wp-admin/includes/edit-tag-messages.php 7.2
export function term_message(taxonomy: string, n: number): string {
	const messages: Record<string, string[]> = {
		category: ['', 'Category added.', 'Category deleted.', 'Category updated.', 'Category not added.', 'Category not updated.', 'Categories deleted.'],
		post_tag: ['', 'Tag added.', 'Tag deleted.', 'Tag updated.', 'Tag not added.', 'Tag not updated.', 'Tags deleted.'],
	};
	const item = ['', 'Item added.', 'Item deleted.', 'Item updated.', 'Item not added.', 'Item not updated.', 'Items deleted.'];
	return (messages[taxonomy] ?? item)[n] ?? '';
}

const no_permission = (what: string) => wp_die(h`<h1>You need a higher level of permission.</h1><p>${what}</p>`, '', 403);

const HELP: Record<string, { overview: string; adding: [string, string]; doc: [string, string] }> = {
	category: {
		overview: '<p>You can use categories to define sections of your site and group related posts. The default category is &#8220;Uncategorized&#8221; until you change it in your <a href="options-writing.php">writing settings</a>.</p>',
		adding: ['Adding Categories', '<p>When adding a new category on this screen, you&#8217;ll fill in the following fields:</p><ul><li><strong>Name</strong> &mdash; The name is how it appears on your site.</li><li><strong>Slug</strong> &mdash; The &#8220;slug&#8221; is the URL-friendly version of the name. It is usually all lowercase and contains only letters, numbers, and hyphens.</li><li><strong>Parent</strong> &mdash; Categories, unlike tags, can have a hierarchy. You might have a Jazz category, and under that have child categories for Bebop and Big Band. Totally optional. To create a subcategory, just choose another category from the Parent dropdown.</li><li><strong>Description</strong> &mdash; The description is not prominent by default; however, some themes may display it.</li></ul><p>You can change the display of this screen using the Screen Options tab to set how many items are displayed per screen and to display/hide columns in the table.</p>'],
		doc: ['posts-categories-screen', 'Documentation on Categories'],
	},
	post_tag: {
		overview: '<p>You can assign keywords to your posts using <strong>tags</strong>. Unlike categories, tags have no hierarchy, meaning there is no relationship from one tag to another.</p>',
		adding: ['Adding Tags', '<p>When adding a new tag on this screen, you&#8217;ll fill in the following fields:</p><ul><li><strong>Name</strong> &mdash; The name is how it appears on your site.</li><li><strong>Slug</strong> &mdash; The &#8220;slug&#8221; is the URL-friendly version of the name. It is usually all lowercase and contains only letters, numbers, and hyphens.</li><li><strong>Description</strong> &mdash; The description is not prominent by default; however, some themes may display it.</li></ul><p>You can change the display of this screen using the Screen Options tab to set how many items are displayed per screen and to display/hide columns in the table.</p>'],
		doc: ['posts-tags-screen', 'Documentation on Tags'],
	},
};
const DIFFERENCE = '<p>What&#8217;s the difference between categories and tags? Normally, tags are ad-hoc keywords that identify important information in your post (names, subjects, etc) that may or may not recur in other posts, while categories are pre-determined sections. If you think of your site like a book, the categories are like the Table of Contents and the tags are like the terms in the index.</p>';

// @ports wp-admin/includes/class-wp-screen.php WP_Screen::render_screen_options 7.2 (columns, per page)
function screen_options(table: WP_Terms_List_Table, taxonomy: string, hidden: string[], per_page: number): string {
	const columns = Object.entries(table.get_columns()).filter(([k]) => !['cb', 'name'].includes(k));
	const option = `edit_${taxonomy}_per_page`;
	return `		<fieldset class="metabox-prefs">
		<legend>Columns</legend>
		${columns.map(([k, label]) => `<label><input class="hide-column-tog" name="${k}-hide" type="checkbox" id="${k}-hide" value="${k}"${hidden.includes(k) ? '' : " checked='checked'"} />${label}</label>\n`).join('')}		</fieldset>
				<fieldset class="screen-options">
		<legend>Pagination</legend>
							<label for="${option}">Number of items per page:</label>
				<input type="number" step="1" min="1" max="999" class="screen-per-page small-text" name="wp_screen_options[value]"
					id="${option}"
					value="${per_page}" />
							<input type="hidden" name="wp_screen_options[option]" value="${option}" />
		</fieldset>
		<p class="submit"><input type="submit" name="screen-options-apply" id="screen-options-apply" class="button button-primary" value="Apply"  /></p>
`;
}

// The actions: add-tag, delete, bulk-delete, edit, editedtag (the non-JS paths; the list uses admin-ajax).
async function handle_action(wp: WP, r: Fields, taxonomy: string, post_type: string): Promise<Response | null> {
	const action = r.get('action') && r.get('action') !== '-1' ? r.get('action')! : r.get('action2') && r.get('action2') !== '-1' ? r.get('action2')! : '';
	const current = action === 'delete' && r.has('delete_tags[]') ? 'bulk-delete' : action;
	const referer_field = r.get('_wp_http_referer');
	let referer = referer_field || wp.req.headers.get('referer') || '';
	try { if (referer && new URL(referer, wp.siteurl).origin !== new URL(wp.siteurl).origin) referer = ''; } catch { referer = ''; }
	if (!referer) referer = wp.url.pathname + wp.url.search;
	referer = remove_query_arg(['_wp_http_referer', '_wpnonce', 'error', 'message', 'paged'], referer);
	let location = '';
	switch (current) {
		case 'add-tag': {
			if (!wp_verify_nonce(wp, r.get('_wpnonce_add-tag'), 'add-tag')) return wp_nonce_ays(wp, 'add-tag');
			if (!(await current_user_can(wp, 'manage_categories'))) return no_permission('Sorry, you are not allowed to create terms in this taxonomy.');
			const ret = await wp_insert_term(wp, r.get('tag-name') ?? '', taxonomy, { slug: r.get('slug') ?? '', parent: Number(r.get('parent')) || 0, description: r.get('description') ?? '' });
			location = 'error' in ret ? add_query_arg({ error: 'true', message: 4 }, referer) : add_query_arg({ message: 1 }, referer);
			break;
		}
		case 'delete': {
			if (!r.has('tag_ID')) break;
			const id = Number(r.get('tag_ID')) || 0;
			if (!wp_verify_nonce(wp, r.get('_wpnonce'), `delete-tag_${id}`)) return wp_nonce_ays(wp, `delete-tag_${id}`);
			const term = await get_term(wp, id, taxonomy);
			if (!term || !(await current_user_can_term(wp, 'delete_term', term))) return no_permission('Sorry, you are not allowed to delete this item.');
			await wp_delete_term(wp, id, taxonomy);
			location = remove_query_arg(['tag_ID', 'action'], add_query_arg({ message: 2 }, referer));
			break;
		}
		case 'bulk-delete': {
			if (!wp_verify_nonce(wp, r.get('_wpnonce'), 'bulk-tags')) return wp_nonce_ays(wp, 'bulk-tags');
			if (!(await current_user_can(wp, 'manage_categories'))) return no_permission('Sorry, you are not allowed to delete these items.');
			for (const id of r.all('delete_tags[]')) await wp_delete_term(wp, Number(id), taxonomy);
			location = add_query_arg({ message: 6 }, referer);
			break;
		}
		case 'edit': {
			if (!r.has('tag_ID')) break;
			const term = await get_term(wp, Number(r.get('tag_ID')) || 0);
			if (!term) return wp_die(h`You attempted to edit an item that does not exist. Perhaps it was deleted?`);
			return wp_redirect(wp, get_edit_term_link(wp, term, post_type).replaceAll('&amp;', '&'));
		}
		case 'editedtag': {
			const id = Number(r.get('tag_ID')) || 0;
			if (!wp_verify_nonce(wp, r.get('_wpnonce'), `update-tag_${id}`)) return wp_nonce_ays(wp, `update-tag_${id}`);
			const tag = await get_term(wp, id, taxonomy);
			if (!tag) return wp_die(h`You attempted to edit an item that does not exist. Perhaps it was deleted?`);
			if (!(await current_user_can_term(wp, 'edit_term', tag))) return no_permission('Sorry, you are not allowed to edit this item.');
			const ret = await wp_update_term(wp, id, taxonomy, { name: r.get('name') ?? undefined, slug: r.get('slug') ?? undefined, parent: r.has('parent') ? Number(r.get('parent')) : undefined, description: r.get('description') ?? undefined });
			location = 'error' in ret ? add_query_arg({ error: 'true', message: 5 }, referer) : add_query_arg({ message: 3 }, referer);
			break;
		}
	}
	if (!location && r.get('_wp_http_referer')) location = remove_query_arg(['_wp_http_referer', '_wpnonce'], wp.url.pathname + wp.url.search);
	if (!location) return null;
	const pagenum = Math.max(1, Number(r.get('paged')) || 1);
	location = pagenum > 1 ? add_query_arg({ paged: pagenum }, location) : remove_query_arg(['paged'], location);
	return wp_redirect(wp, location);
}

// @ports wp-admin/edit-tags.php 7.2
export async function edit_tags_php(wp: WP, form: FormData | null): Promise<Response> {
	const r = request_fields(wp, form);
	const taxonomy = r.get('taxonomy') || 'post_tag';
	const tax = get_taxonomy(wp, taxonomy);
	if (!tax) return wp_die(h`Invalid taxonomy.`);
	const labels = tax.labels;
	if (!tax.show_ui) return wp_die(h`Sorry, you are not allowed to edit terms in this taxonomy.`);
	if (!(await current_user_can(wp, tax.cap.manage_terms))) return no_permission('Sorry, you are not allowed to manage terms in this taxonomy.');
	// The screen's post type: the request's, if it exists (WP_Screen::get), else post.
	const post_type = get_post_type_object(wp, r.get('post_type') ?? '') ? r.get('post_type')! : 'post';
	// wp-admin/admin.php fires the page's load- hook before the page (a theme's callbacks: Divi's Library); admin_init ran already.
	await do_action(wp, 'load-edit-tags.php');
	const done = await handle_action(wp, r, taxonomy, post_type);
	if (done) return done;

	const table = new WP_Terms_List_Table(wp, taxonomy, post_type);
	await table.prepare_items();
	const total_pages = table.get_pagination_arg('total_pages');
	if ((Number(r.get('paged')) || 1) > total_pages && total_pages > 0) return wp_redirect(wp, add_query_arg({ paged: total_pages }, wp.url.pathname + wp.url.search));

	const q = wp.url.searchParams;
	const s = q.get('s') ?? '';
	const n = Number(q.get('message')) || 0;
	const message = n ? term_message(taxonomy, n) : '';
	const notice = message ? `<div class="notice is-dismissible ${q.has('error') ? 'error' : 'updated'}" id="message"><p>${message}</p></div>` : '';
	// After a notice, row links no longer carry message= (WordPress rewrites REQUEST_URI).
	const uri = message ? remove_query_arg(['message', 'error'], wp.url.pathname + wp.url.search) : wp.url.pathname + wp.url.search;
	if (message) await table.prepare_items(uri);
	const referer = esc_url(remove_query_arg(['_wp_http_referer'], wp.url.pathname + wp.url.search));
	const hierarchical = tax.hierarchical;
	const parent = hierarchical ? `	<div class="form-field term-parent-wrap">
	<label for="parent">${esc_html(labels.parent_item)}</label>
		${await wp_dropdown_categories_args(wp, { taxonomy, name: 'parent', orderby: 'name', show_option_none: 'None', aria_describedby: 'parent-description' })}		${taxonomy === 'category' ? '		<p id="parent-description">Categories, unlike tags, can have a hierarchy. You might have a Jazz category, and under that have children categories for Bebop and Big Band. Totally optional.</p>' : `		<p id="parent-description">${labels.parent_field_description}</p>`}
	</div>
` : '';
	const can_import = await current_user_can(wp, 'import');
	const notes = taxonomy === 'category' ? `<div class="form-wrap edit-term-notes">
<p>
	Deleting a category does not delete the posts in that category. Instead, posts that were only assigned to the deleted category are set to the default category <strong>${esc_html(await get_cat_name(wp, Number(wp.options.get('default_category') ?? 1)))}</strong>. The default category cannot be deleted.</p>
	${can_import ? `	<p>
		Categories can be selectively converted to tags using the <a href="${admin_url(wp, 'import.php')}">category to tag converter</a>.	</p>
	` : ''}</div>
` : taxonomy === 'post_tag' && can_import ? `<div class="form-wrap edit-term-notes">
<p>
	Tags can be selectively converted to categories using the <a href="${admin_url(wp, 'import.php')}">tag to category converter</a>.	</p>
</div>
	` : '';
	const body = `<div class="wrap nosubsub">
<h1 class="wp-heading-inline">${esc_html(labels.name)}</h1>

${s ? `<span class="subtitle">Search results for: <strong>${esc_html(s)}</strong></span>` : ''}
<hr class="wp-header-end">

${notice}<div id="ajax-response"></div>

<form class="search-form wp-clearfix" method="get">
<input type="hidden" name="taxonomy" value="${esc_attr(taxonomy)}" />
<input type="hidden" name="post_type" value="${esc_attr(post_type)}" />

${table.search_box(labels.search_items, 'tag')}
</form>

<div id="col-container" class="wp-clearfix">

<div id="col-left">
<div class="col-wrap">


<div class="form-wrap">
<h2>${labels.add_new_item}</h2>
<form id="addtag" method="post" action="edit-tags.php" class="validate"
	>
<input type="hidden" name="action" value="add-tag" />
<input type="hidden" name="screen" value="edit-${taxonomy}" />
<input type="hidden" name="taxonomy" value="${esc_attr(taxonomy)}" />
<input type="hidden" name="post_type" value="${esc_attr(post_type)}" />
	<input type="hidden" id="_wpnonce_add-tag" name="_wpnonce_add-tag" value="${wp_create_nonce(wp, 'add-tag')}" /><input type="hidden" name="_wp_http_referer" value="${referer}" />
<div class="form-field form-required term-name-wrap">
	<label for="tag-name">Name</label>
	<input name="tag-name" id="tag-name" type="text" value="" size="40" aria-required="true" aria-describedby="name-description" />
	<p id="name-description">${labels.name_field_description}</p>
</div>
<div class="form-field term-slug-wrap">
	<label for="tag-slug">Slug</label>
	<input name="slug" id="tag-slug" type="text" value="" size="40" aria-describedby="slug-description" />
	<p id="slug-description">${labels.slug_field_description}</p>
</div>
${parent}	<div class="form-field term-description-wrap">
	<label for="tag-description">Description</label>
	<textarea name="description" id="tag-description" rows="5" cols="40" aria-describedby="description-description"></textarea>
	<p id="description-description">${labels.desc_field_description}</p>
</div>

		<p class="submit">
		<input type="submit" name="submit" id="submit" class="button button-primary" value="${labels.add_new_item}"  />		<span class="spinner"></span>
	</p>
	</form></div>
</div>
</div><!-- /col-left -->

<div id="col-right">
<div class="col-wrap">


<form id="posts-filter" method="post">
<input type="hidden" name="taxonomy" value="${esc_attr(taxonomy)}" />
<input type="hidden" name="post_type" value="${esc_attr(post_type)}" />

${table.display(wp_create_nonce(wp, 'bulk-tags'), labels.items_list)}
</form>

${notes}${await do_action(wp, `after-${taxonomy}-table`, taxonomy)}</div>
</div><!-- /col-right -->

</div><!-- /col-container -->

</div><!-- /wrap -->

<script>
try{document.forms.addtag['tag-name'].focus();}catch(e){}
</script>
	${table.inline_edit()}`;
	const hidden = Object.values((await get_user_meta(wp.db, wp.user!.ID, `manageedit-${taxonomy}columnshidden`)) || {}) as string[];
	const per_page = Number(await get_user_meta(wp.db, wp.user!.ID, `edit_${taxonomy}_per_page`)) || 20;
	const help = HELP[taxonomy];
	const [parent_file, submenu_file] = post_type !== 'post' ? [`edit.php?post_type=${post_type}`, `edit-tags.php?taxonomy=${taxonomy}&amp;post_type=${post_type}`] : ['edit.php', `edit-tags.php?taxonomy=${taxonomy}`];
	return admin_page(wp, {
		title: labels.name, hook_suffix: 'edit-tags.php', screen_id: `edit-${taxonomy}`, parent_file, submenu_file, typenow: post_type, taxonomy,
		scripts: ['admin-tags', 'inline-edit-tax'], styles: [],
		screen: {
			help_tabs: help ? [{ id: 'overview', title: 'Overview', content: help.overview + DIFFERENCE }, { id: 'adding-terms', title: help.adding[0], content: help.adding[1] }] : [],
			help_sidebar: help ? `<p><strong>For more information:</strong></p><p><a href="https://wordpress.org/documentation/article/${help.doc[0]}/">${help.doc[1]}</a></p><p><a href="https://wordpress.org/support/forums/">Support forums</a></p>` : '',
			options: screen_options(table, taxonomy, hidden, per_page), nonce: wp_create_nonce(wp, 'screen-options-nonce'),
		},
		body,
	});
}

