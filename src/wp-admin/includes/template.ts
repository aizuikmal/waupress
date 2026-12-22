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
