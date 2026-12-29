// ← wp-admin/includes/template.php: pieces of admin screens shared by several pages.
import { esc_attr } from '../../html';
import { current_user_can } from '../../wp-includes/capabilities';
import { wp_create_nonce } from '../../wp-includes/pluggable';
import type { WP } from '../../wp-settings';
import type { Post } from '../../wp-includes/class-wp-query';
import { get_option } from '../../wp-includes/option';
import { apply_filters } from '../../wp-includes/plugin';

// @ports wp-admin/includes/template.php do_meta_boxes 7.2 (one box)
export function postbox(w: { id: string; title: string }, body: string, closed: boolean, hidden: boolean, aria = w.title): string {
	const button = (cls: string, label: string, indicator: string, desc: string, extra = '') => `<span class="wp-tooltip wp-is-tooltip">
				<button aria-label="${label}" type="button" class="${cls} wp-tooltip__toggle"${extra} aria-describedby="${w.id}-title">
							<span class="screen-reader-text">${label}</span>
							<span class="${indicator}" aria-hidden="true"></span>
						</button>
				<span popover="hint" id="${w.id}-${desc}" class="wp-tooltip__bubble" role="tooltip"><span id="${w.id}-${desc}-text" class="wp-tooltip__text">${label}</span></span></span>`;
	return `<div id="${w.id}" class="postbox ${closed ? 'closed' : ''}${hidden ? ' hide-if-js' : ''}"  role="region" aria-label="${esc_attr(aria)}">
<div class="postbox-header"><h2 class="hndle" id="${w.id}-title">${w.title}</h2>
<div class="handle-actions hide-if-no-js">${button('handle-order-higher', 'Move up', 'order-higher-indicator', 'handle-order-higher-description')}${button('handle-order-lower', 'Move down', 'order-lower-indicator', 'handle-order-lower-description')}${button('handlediv', 'Show or hide panel', 'toggle-indicator', 'handlediv', ` aria-expanded="${closed ? 'false' : 'true'}"`)}</div></div><div class="inside">
${body}</div>
</div>
`;
}


// @ports wp-admin/includes/template.php wp_comment_reply 7.2 (the dashboard's form, or the single-post table row)
// @ports wp-admin/includes/template.php wp_comment_trashnotice 7.2 (after the dashboard's form)
export async function wp_comment_reply(wp: WP, mode: 'dashboard' | 'single' = 'dashboard'): Promise<string> {
	const dashboard = mode === 'dashboard';
	const buttons_css = wp.assets.styles.done.has('editor-buttons') ? '' : `<link rel='stylesheet' id='editor-buttons-css' href='${wp.siteurl}/wp-includes/css/editor.min.css?ver=7.2' media='all' />\n`;
	wp.assets.styles.done.add('editor-buttons'); // printed here by the editor, not again in the footer
	const unfiltered = (await current_user_can(wp, 'unfiltered_html'))
		? `<input type="hidden" id="_wp_unfiltered_html_comment" name="_wp_unfiltered_html_comment" value="${wp_create_nonce(wp, 'unfiltered-html-comment')}" />` : '';
	return `<form method="get">
	${dashboard ? '<div id="com-reply" style="display:none;"><div id="replyrow" style="display:none;">' : '<table style="display:none;"><tbody id="com-reply"><tr id="replyrow" class="inline-edit-row" style="display:none;"><td colspan="2" class="colspanchange">'}
	<fieldset class="comment-reply">
	<legend>
		<span class="hidden" id="editlegend">Edit Comment</span>
		<span class="hidden" id="replyhead">Reply to Comment</span>
		<span class="hidden" id="addhead">Add Comment</span>
	</legend>

	<div id="replycontainer">
	<label for="replycontent" class="screen-reader-text">
		Comment	</label>
	<div id="wp-replycontent-wrap" class="wp-core-ui wp-editor-wrap html-active">${buttons_css}<div id="wp-replycontent-editor-container" class="wp-editor-container"><div id="qt_replycontent_toolbar" class="quicktags-toolbar hide-if-no-js"></div><textarea class="wp-editor-area" rows="20" cols="40" name="replycontent" id="replycontent"></textarea></div>
</div>

	</div>

	<div id="edithead" style="display:none;">
		<div class="inside">
		<label for="author-name">Name</label>
		<input type="text" name="newcomment_author" size="50" value="" id="author-name" />
		</div>

		<div class="inside">
		<label for="author-email">Email</label>
		<input type="text" name="newcomment_author_email" size="50" class="code" value="" id="author-email" />
		</div>

		<div class="inside">
		<label for="author-url">URL</label>
		<input type="text" id="author-url" name="newcomment_author_url" class="code" size="103" value="" />
		</div>
	</div>

	<div id="replysubmit" class="submit">
		<p class="reply-submit-buttons">
			<button type="button" class="save button button-primary">
				<span id="addbtn" style="display: none;">Add Comment</span>
				<span id="savebtn" style="display: none;">Update Comment</span>
				<span id="replybtn" style="display: none;">Submit Reply</span>
			</button>
			<button type="button" class="cancel button">Cancel</button>
			<span class="waiting spinner"></span>
		</p>
		<div class="notice notice-error notice-alt inline hidden"><p class="error"></p></div>	</div>

	<input type="hidden" name="action" id="action" value="" />
	<input type="hidden" name="comment_ID" id="comment_ID" value="" />
	<input type="hidden" name="comment_post_ID" id="comment_post_ID" value="" />
	<input type="hidden" name="status" id="status" value="" />
	<input type="hidden" name="position" id="position" value="${dashboard ? -1 : 1}" />
	<input type="hidden" name="checkbox" id="checkbox" value="0" />
	<input type="hidden" name="mode" id="mode" value="${mode}" />
	<input type="hidden" id="_ajax_nonce-replyto-comment" name="_ajax_nonce-replyto-comment" value="${wp_create_nonce(wp, 'replyto-comment')}" />${unfiltered}	</fieldset>
	${dashboard ? '</div></div>' : '</td></tr></tbody></table>'}
	</form>
	${dashboard ? `${wp_comment_trashnotice()}
	</div>` : ''}`;
}

// @ports wp-admin/includes/template.php wp_comment_trashnotice 7.2
export const wp_comment_trashnotice = () => `<div class="hidden" id="trash-undo-holder">
	<div class="trash-undo-inside">
		Comment by <strong></strong> moved to the Trash.		<span class="undo untrash"><a href="#">Undo</a></span>
	</div>
</div>
<div class="hidden" id="spam-undo-holder">
	<div class="spam-undo-inside">
		Comment by <strong></strong> marked as spam.		<span class="undo unspam"><a href="#">Undo</a></span>
	</div>
</div>`;

// @ports wp-admin/includes/template.php get_post_states 7.2 (sticky_posts: the option, when the caller has it already)
export async function get_post_states(wp: WP, post: Post, opts: { sticky_posts?: number[] } = {}): Promise<string[]> {
	const view = wp.url.searchParams.get('post_status') ?? '';
	const states: string[] = [];
	if (post.post_password) states.push('Password protected');
	if (post.post_status === 'private' && view !== 'private') states.push('Private');
	if (post.post_status === 'draft' && view !== 'draft') states.push('Draft');
	if (post.post_status === 'pending' && view !== 'pending') states.push('Pending');
	const sticky = opts.sticky_posts ?? Object.values((await get_option(wp, 'sticky_posts', [])) as Record<string, number>).map(Number);
	if (sticky.includes(post.ID)) states.push('Sticky');
	if (post.post_status === 'future') states.push('Scheduled');
	if (wp.options.get('show_on_front') === 'page') {
		if (Number(wp.options.get('page_on_front')) === post.ID) states.push('Front Page');
		if (Number(wp.options.get('page_for_posts')) === post.ID) states.push('Posts Page');
	}
	if (Number(wp.options.get('wp_page_for_privacy_policy')) === post.ID) states.push('Privacy Policy Page');
	return apply_filters(wp, 'display_post_states', states, post);
}

// @ports wp-admin/includes/template.php _post_states 7.2 (returned, not printed)
export function _post_states(states: string[]): string {
	return states.length ? ' &mdash; ' + states.map((s, i) => `<span class='post-state'>${s}${i < states.length - 1 ? ', ' : ''}</span>`).join('') : '';
}

// ---- Meta boxes ($wp_meta_boxes, per request) ----

type MetaBox = { id: string; title: string; callback: (wp: WP, object: unknown, box: MetaBox) => Promise<string> | string; args: Record<string, unknown> | null } | false;
type MetaBoxes = Record<string, Record<string, Record<string, Record<string, MetaBox>>>>; // [screen][context][priority][id]
const wp_meta_boxes = new WeakMap<WP, MetaBoxes>();
const PRIORITIES = ['high', 'core', 'default', 'low'];

// @ports wp-admin/includes/template.php add_meta_box 7.2 (a screen id; a box already in another context or priority moves)
export function add_meta_box(wp: WP, id: string, title: string | null, callback: Exclude<MetaBox, false>['callback'] | null, screen: string, context = 'advanced', priority = 'default', callback_args: Record<string, unknown> | null = null) {
	const boxes = wp_meta_boxes.get(wp) ?? {};
	wp_meta_boxes.set(wp, boxes);
	const page = (boxes[screen] ??= {});
	page[context] ??= {};
	for (const a_context of Object.keys(page)) {
		for (const a_priority of PRIORITIES) {
			// isset(): a removed box (false) counts, as in PHP (isset( false ) is true)
			if (!page[a_context][a_priority] || !(id in page[a_context][a_priority])) continue;
			const found = page[a_context][a_priority][id];
			// If a core box was previously removed, don't add.
			if ((priority === 'core' || priority === 'sorted') && found === false) return;
			// If a core box was previously added by a plugin, don't add.
			if (priority === 'core') {
				// If the box was added with default priority, give it core priority to maintain sort order.
				if (a_priority === 'default') {
					(page[a_context].core ??= {})[id] = found;
					delete page[a_context].default[id];
				}
				return;
			}
			// If no priority given and ID already present, use existing priority.
			if (!priority) priority = a_priority;
			// Else, if we're adding to the sorted priority, we don't know the title or callback. Grab them from the previously
			// added context/priority.
			else if (priority === 'sorted' && found) ({ title, callback, args: callback_args } = found);
			// An ID can be in only one priority and one context.
			if (priority !== a_priority || context !== a_context) delete page[a_context][a_priority][id];
		}
	}
	if (!priority) priority = 'low';
	(page[context][priority] ??= {})[id] = { id, title: title ?? '', callback: callback ?? (() => ''), args: callback_args };
}

// do_meta_boxes' static $already_sorted: the user's order is applied once a request.
const already_sorted = new WeakSet<WP>();
// @ports wp-admin/includes/template.php do_meta_boxes 7.2 (the boxes the user has manually sorted: pulled out of their
// previous context/priority and into the one the user chose)
async function sort_meta_boxes(wp: WP, screen: string) {
	const { get_user_meta } = await import('../../wp-includes/user');
	const sorted = await get_user_meta(wp.db, wp.user!.ID, `meta-box-order_${screen}`) as Record<string, unknown> | '';
	if (!already_sorted.has(wp) && sorted && typeof sorted === 'object') {
		for (const [box_context, ids] of Object.entries(sorted)) {
			for (const id of String(ids).split(',')) if (id && id !== 'dashboard_browser_nag') add_meta_box(wp, id, null, null, screen, box_context, 'sorted');
		}
	}
	already_sorted.add(wp);
}

// @ports wp-admin/includes/template.php remove_meta_box 7.2
export function remove_meta_box(wp: WP, id: string, screen: string, context: string) {
	const boxes = wp_meta_boxes.get(wp) ?? {};
	wp_meta_boxes.set(wp, boxes);
	const page = ((boxes[screen] ??= {})[context] ??= {});
	for (const priority of PRIORITIES) (page[priority] ??= {})[id] = false;
}

// @ports wp-admin/includes/template.php do_meta_boxes 7.2 (the block editor's: no hidden boxes)
// What one context prints, and its boxes as the_block_editor_meta_boxes lists them for setAvailableMetaBoxesPerLocation.
export async function do_block_editor_meta_boxes(wp: WP, screen: string, context: string, object: unknown): Promise<{ html: string; list: { id: string; title: string }[] }> {
	const uid = wp.user!.ID;
	const { get_user_meta } = await import('../../wp-includes/user');
	await sort_meta_boxes(wp, screen);
	const closed = Object.values((await get_user_meta(wp.db, uid, `closedpostboxes_${screen}`)) || {}) as string[];
	const list: { id: string; title: string }[] = [];
	let html = `<div id="${esc_attr(context)}-sortables" class="meta-box-sortables">`;
	for (const priority of ['high', 'sorted', 'core', 'default', 'low']) {
		for (const box of Object.values(wp_meta_boxes.get(wp)?.[screen]?.[context]?.[priority] ?? {})) {
			if (box === false || !box.title) continue;
			if (box.args?.__back_compat_meta_box) continue; // just here for back compat: not shown in the block editor
			if (box.args && '__block_editor_compatible_meta_box' in box.args && !box.args.__block_editor_compatible_meta_box) throw new Error('A meta box declared incompatible with the block editor is not ported yet.');
			list.push({ id: box.id, title: box.title });
			const aria = box.title.replace(/<[^>]*>/g, '').trim(); // wp_strip_all_tags
			html += postbox(box, await box.callback(wp, object, box), closed.includes(box.id), false, aria);
		}
	}
	return { html: `${html}</div>`, list };
}

// @ports wp-admin/includes/template.php do_meta_boxes 7.2 (the classic screen's: hidden boxes carry hide-if-js)
export async function do_meta_boxes(wp: WP, screen: string, context: string, object: unknown, hidden: string[], closed: string[]): Promise<string> {
	await sort_meta_boxes(wp, screen);
	let html = `<div id="${esc_attr(context)}-sortables" class="meta-box-sortables">`;
	for (const priority of ['high', 'sorted', 'core', 'default', 'low']) {
		for (const box of Object.values(wp_meta_boxes.get(wp)?.[screen]?.[context]?.[priority] ?? {})) {
			if (box === false || !box.title) continue;
			const aria = box.title.replace(/<[^>]*>/g, '').trim(); // wp_strip_all_tags
			html += postbox(box, await box.callback(wp, object, box), closed.includes(box.id), hidden.includes(box.id), aria);
		}
	}
	return `${html}</div>`;
}

// @ports wp-admin/includes/screen.php meta_box_prefs 7.2 (the Screen Options checkboxes: every box but the Publish one)
export function meta_box_prefs(wp: WP, screen: string, hidden: string[]): string {
	let out = '';
	for (const context of Object.values(wp_meta_boxes.get(wp)?.[screen] ?? {})) {
		for (const priority of ['high', 'core', 'default', 'low']) {
			for (const box of Object.values(context[priority] ?? {})) {
				if (box === false || !box.title || ['submitdiv', 'linksubmitdiv'].includes(box.id)) continue;
				out += `<label for="${box.id}-hide"><input class="hide-postbox-tog" name="${box.id}-hide" type="checkbox" id="${box.id}-hide" value="${box.id}" ${hidden.includes(box.id) ? '' : " checked='checked'"} />${box.title}</label>`;
			}
		}
	}
	return out;
}

// @ports wp-admin/includes/screen.php get_hidden_meta_boxes 7.2 (a post editing screen)
export async function get_hidden_meta_boxes(wp: WP, screen: string): Promise<string[]> {
	const { get_user_meta } = await import('../../wp-includes/user');
	const saved = await get_user_meta(wp.db, wp.user!.ID, `metaboxhidden_${screen}`);
	const use_defaults = !(Array.isArray(saved) || (saved && typeof saved === 'object'));
	let hidden: string[] = use_defaults
		? (['post', 'page', 'attachment'].includes(screen) ? ['slugdiv', 'trackbacksdiv', 'postcustom', 'postexcerpt', 'commentstatusdiv', 'commentsdiv', 'authordiv', 'revisionsdiv'] : ['slugdiv'])
		: Object.values(saved as object) as string[];
	if (use_defaults) hidden = await apply_filters(wp, 'default_hidden_meta_boxes', hidden, { base: 'post', id: screen }) as string[];
	return apply_filters(wp, 'hidden_meta_boxes', hidden, { base: 'post', id: screen }, use_defaults) as Promise<string[]>;
}

// What et_builder_prioritize_meta_box does to $wp_meta_boxes: a box put first in its context and priority, on every screen.
export function move_meta_box_first(wp: WP, id: string) {
	for (const page of Object.values(wp_meta_boxes.get(wp) ?? {})) for (const context of Object.values(page)) for (const [priority, boxes] of Object.entries(context)) {
		if (!(id in boxes)) continue;
		const box = boxes[id];
		delete boxes[id];
		context[priority] = { [id]: box, ...boxes };
	}
}
