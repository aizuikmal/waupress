// ← wp-admin/includes/dashboard.php: the dashboard widgets, the Welcome panel and their boxes.
import { brand } from '../../brand';
import { esc_attr, esc_html } from '../../html';
import type { WP } from '../../wp-settings';
import { admin_url } from '../../wp-settings';
import { get_avatar } from '../../wp-includes/admin-bar';
import { current_user_can } from '../../wp-includes/capabilities';
import { current_time_mysql, mysql2date } from '../../wp-includes/functions';
import { wp_get_icon } from '../../wp-includes/icons';
import { get_edit_post_link, get_permalink, type PostRow } from '../../wp-includes/link-template';
import { get_option, get_transient } from '../../wp-includes/option';
import { wp_create_nonce } from '../../wp-includes/pluggable';
import { get_user_meta, update_user_meta } from '../../wp-includes/user';
import { get_default_post_to_edit } from './post';
import { WP_VERSION } from '../admin-header';
import { NEWS_CACHE_KEY } from '../admin-ajax';

type Widget = { id: string; title: string; render: () => Promise<string> };

// @ports wp-admin/includes/template.php do_meta_boxes 7.2 (one box)
function postbox(w: { id: string; title: string }, body: string, closed: boolean, hidden: boolean, aria = w.title): string {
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

// @ports wp-admin/includes/dashboard.php wp_dashboard_site_health 7.2
async function wp_dashboard_site_health(wp: WP): Promise<string> {
	const raw = await get_transient(wp, 'health-check-site-status-result');
	const counts = (raw !== false && JSON.parse(String(raw))) || { good: 0, recommended: 0, critical: 0 };
	const total = counts.recommended + counts.critical;
	const summary = total <= 0 ? 'Great job! Your site currently passes all site health checks.'
		: counts.critical === 1 ? 'Your site has a critical issue that should be addressed as soon as possible to improve its performance and security.'
			: counts.critical > 1 ? 'Your site has critical issues that should be addressed as soon as possible to improve its performance and security.'
				: counts.recommended === 1 ? 'Your site&#8217;s health is looking good, but there is still one thing you can do to improve its performance and security.'
					: 'Your site&#8217;s health is looking good, but there are still some things you can do to improve its performance and security.';
	return `	<div class="health-check-widget">
		<div class="health-check-widget-title-section site-health-progress-wrapper loading">
			<div class="site-health-progress">
				<svg aria-hidden="true" focusable="false" width="100%" height="100%" viewBox="0 0 200 200" version="1.1" xmlns="http://www.w3.org/2000/svg">
					<circle r="90" cx="100" cy="100" fill="transparent" stroke-dasharray="565.48" stroke-dashoffset="0"></circle>
					<circle id="bar" r="90" cx="100" cy="100" fill="transparent" stroke-dasharray="565.48" stroke-dashoffset="0"></circle>
				</svg>
			</div>
			<div class="site-health-progress-label">
									${raw === false ? 'No information yet&hellip;' : 'Results are still loading&hellip;'}							</div>
		</div>

		<div class="site-health-details">
							<p>
					${raw === false ? `Site health checks will automatically run periodically to gather information about your site. You can also <a href="${admin_url(wp, 'site-health.php')}">visit the Site Health screen</a> to gather information about your site now.` : summary}				</p>
			${total > 0 && raw !== false ? `
				<p>
					Take a look at the <strong>${total} item${total === 1 ? '' : 's'}</strong> on the <a href="${admin_url(wp, 'site-health.php')}">Site Health screen</a>.				</p>
			` : `
			`}
					</div>
	</div>

	`;
}

// @ports wp-includes/post.php wp_count_posts 7.2
const count_posts = async (wp: WP, type: string, status: string) =>
	(await wp.db.prepare('SELECT COUNT(*) n FROM wp_posts WHERE post_type = ? AND post_status = ?').bind(type, status).first<{ n: number }>())?.n ?? 0;

// @ports wp-includes/comment.php wp_count_comments 7.2
export async function wp_count_comments(wp: WP) {
	const { results } = await wp.db.prepare('SELECT comment_approved s, COUNT(*) n FROM wp_comments GROUP BY comment_approved').all<{ s: string; n: number }>();
	const by = Object.fromEntries(results.map(r => [r.s, r.n]));
	const approved = by['1'] ?? 0, moderated = by['0'] ?? 0, spam = by.spam ?? 0, trash = by.trash ?? 0, post_trashed = by['post-trashed'] ?? 0;
	return { approved, moderated, spam, trash, post_trashed, total_comments: approved + moderated + spam, all: approved + moderated };
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many).replace('%s', String(n));

// @ports wp-admin/includes/dashboard.php wp_dashboard_right_now 7.2
async function wp_dashboard_right_now(wp: WP): Promise<string> {
	let items = '';
	for (const type of ['post', 'page']) {
		const n = await count_posts(wp, type, 'publish');
		if (!n) continue;
		const text = type === 'post' ? plural(n, '%s Published post', '%s Published posts') : plural(n, '%s Published page', '%s Published pages');
		const icon = wp_get_icon(type === 'post' ? 'core-admin/pin' : 'core-admin/page', 20);
		items += (await current_user_can(wp, type === 'post' ? 'edit_posts' : 'edit_pages'))
			? `<li class="${type}-count"><a href="${admin_url(wp, `edit.php?post_status=publish&#038;post_type=${type}`)}">${icon}${esc_html(text)}</a></li>`
			: `<li class="${type}-count"><span>${icon}${esc_html(text)}</span></li>`;
	}
	const c = await wp_count_comments(wp);
	if (c.approved || c.moderated) {
		items += `		<li class="comment-count">
			<a href="edit-comments.php">${wp_get_icon('core-admin/comment', 20)}<span class="comments-count-text">${plural(c.approved, '%s Comment', '%s Comments')}</span></a>
		</li>
				<li class="comment-mod-count${c.moderated ? '' : ' hidden'}">
			<a href="edit-comments.php?comment_status=moderated">${wp_get_icon('core-admin/post-comments', 20)}<span class="comments-in-moderation-text">${plural(c.moderated, '%s Comment in moderation', '%s Comments in moderation')}</span></a>
		</li>
		`;
	}
	const theme = wp.options.get('stylesheet') ?? '';
	const themeName = theme.replace(/(^|-)(\w)/g, (_, dash: string, ch: string) => (dash ? ' ' : '') + ch.toUpperCase());
	const discouraged = (await current_user_can(wp, 'manage_options')) && !Number(wp.options.get('blog_public') ?? '1')
		? `<p class='search-engines-info'><a href='options-reading.php'>${wp_get_icon('core-admin/info', 20)}Search engines discouraged</a></p>` : '';
	return `	<div class="main">
	<ul>
	${items}	</ul>
	<p id='wp-version-message'><span id="wp-version">${brand.name} ${WP_VERSION} running <a href="themes.php">${esc_html(themeName)}</a> theme.</span></p>${discouraged}	</div>
	`;
}

// @ports wp-admin/includes/dashboard.php wp_dashboard_recent_posts 7.2
async function recent_posts(wp: WP, id: string, title: string, status: string, order: 'ASC' | 'DESC'): Promise<string> {
	// Scheduled posts are listed with perm 'editable': only those the user may edit.
	let mine = '';
	if (status === 'future') {
		if (!(await current_user_can(wp, 'edit_posts'))) return '';
		if (!(await current_user_can(wp, 'edit_others_posts'))) mine = ` AND post_author = ${wp.user!.ID}`;
	}
	const { results } = await wp.db.prepare(`SELECT ID, post_title, post_name, post_type, post_status, post_date, post_author, post_parent FROM wp_posts WHERE post_type = 'post' AND post_status = ?${mine} ORDER BY post_date ${order} LIMIT 5`)
		.bind(status).all<PostRow & { post_title: string }>();
	if (!results.length) return '';
	const now = current_time_mysql();
	const today = now.slice(0, 10);
	const tomorrow = new Date(Date.parse(today + 'T00:00:00Z') + 86400_000).toISOString().slice(0, 10);
	const time_format = wp.options.get('time_format') ?? 'g:i a';
	const rows = await Promise.all(results.map(async p => {
		const day = p.post_date.slice(0, 10);
		const date = day === today ? 'Today' : day === tomorrow ? 'Tomorrow' : day.slice(0, 4) !== today.slice(0, 4) ? mysql2date('M jS Y', p.post_date) : mysql2date('M jS', p.post_date);
		const title = esc_html(p.post_title || '(no title)');
		const link = (await current_user_can(wp, 'edit_posts')) ? get_edit_post_link(wp, p.ID) : get_permalink(wp, p);
		return `<li><span>${date}, ${mysql2date(time_format, p.post_date)}</span> <a href="${link}" aria-label="${esc_attr(`Edit &#8220;${title}&#8221;`).replaceAll('&amp;#8220;', '&#8220;').replaceAll('&amp;#8221;', '&#8221;')}">${title}</a></li>`;
	}));
	return `<div id="${id}" class="activity-block"><h3>${title}</h3><ul>${rows.join('')}</ul></div>`;
}

type CommentRow = { comment_ID: number; comment_post_ID: number; comment_author: string; comment_author_email: string; comment_author_url: string; comment_content: string; comment_approved: string; comment_type: string; user_id: number };

// @ports wp-admin/includes/dashboard.php _wp_dashboard_recent_comments_row 7.2
async function comment_row(wp: WP, c: CommentRow, i: number, post: PostRow & { post_title: string }): Promise<string> {
	// edit_comment = edit the post it is on (map_meta_cap).
	const can_edit = (await current_user_can(wp, 'edit_others_posts')) || (post.post_author === wp.user!.ID && (await current_user_can(wp, 'edit_published_posts')));
	const approve = `_wpnonce=${wp_create_nonce(wp, `approve-comment_${c.comment_ID}`)}`;
	const del = `_wpnonce=${wp_create_nonce(wp, `delete-comment_${c.comment_ID}`)}`;
	const q = `p=${c.comment_post_ID}&#038;c=${c.comment_ID}`;
	const status = c.comment_approved === '1' ? 'approved' : 'unapproved';
	const words = c.comment_content.replace(/<[^>]*>/g, '').split(/\s+/).filter(Boolean);
	const excerpt = words.length > 20 ? words.slice(0, 20).join(' ') + '&hellip;' : words.join(' ');
	const author = c.comment_author_url
		? `<a href="${esc_attr(c.comment_author_url)}" class="url" rel="ugc external nofollow">${esc_html(c.comment_author)}</a>` : esc_html(c.comment_author);
	const permalink = get_permalink(wp, post);
	const parity = i % 2 === 0 ? 'even thread-even' : 'odd alt thread-odd thread-alt';
	return `
		<li id="comment-${c.comment_ID}" class="comment ${parity} depth-1 comment-item ${status}">

			${await get_avatar(wp, c.comment_author_email, 50)}

			<div class="dashboard-comment-wrap has-row-actions  has-avatar">
			<p class="comment-meta">
				From <cite class="comment-author">${author}</cite> on <a href="${permalink}">${esc_html(post.post_title)}</a> <span class="approve">[Pending]</span>			</p>

							<blockquote><p>${excerpt}</p></blockquote>
						${can_edit ? `<p class="row-actions"><span class='approve'><a href="comment.php?action=approvecomment&#038;${q}&#038;${approve}" data-wp-lists="dim:the-comment-list:comment-${c.comment_ID}:unapproved:e7e7d3:e7e7d3:new=approved" class="vim-a aria-button-if-js" aria-label="Approve this comment">Approve</a></span><span class='unapprove'><a href="comment.php?action=unapprovecomment&#038;${q}&#038;${approve}" data-wp-lists="dim:the-comment-list:comment-${c.comment_ID}:unapproved:e7e7d3:e7e7d3:new=unapproved" class="vim-u aria-button-if-js" aria-label="Unapprove this comment">Unapprove</a></span><span class='reply hide-if-no-js'> | <button type="button" onclick="window.commentReply &amp;&amp; commentReply.open('${c.comment_ID}','${c.comment_post_ID}');" class="vim-r button-link hide-if-no-js" aria-label="Reply to this comment">Reply</button></span><span class='edit'> | <a href="comment.php?action=editcomment&amp;c=${c.comment_ID}" aria-label="Edit this comment">Edit</a></span><span class='spam'> | <a href="comment.php?action=spamcomment&#038;${q}&#038;${del}" data-wp-lists="delete:the-comment-list:comment-${c.comment_ID}::spam=1" class="vim-s vim-destructive aria-button-if-js" aria-label="Mark this comment as spam">Spam</a></span><span class='trash'> | <a href="comment.php?action=trashcomment&#038;${q}&#038;${del}" data-wp-lists="delete:the-comment-list:comment-${c.comment_ID}::trash=1" class="delete vim-d vim-destructive aria-button-if-js" aria-label="Move this comment to the Trash">Trash</a></span><span class='view'> | <a class="comment-link" href="${permalink}#comment-${c.comment_ID}" aria-label="View this comment">View</a></span></p>` : ''}
						</div>
		</li>
`;
}

// @ports wp-admin/includes/dashboard.php wp_dashboard_recent_comments 7.2
async function recent_comments(wp: WP): Promise<string> {
	const status = (await current_user_can(wp, 'edit_posts')) ? "comment_approved IN ('0','1')" : "comment_approved = '1'";
	const { results } = await wp.db.prepare(`SELECT * FROM wp_comments WHERE ${status} ORDER BY comment_date_gmt DESC LIMIT 5`).all<CommentRow>();
	if (!results.length) return '';
	const rows: string[] = [];
	for (const [i, c] of results.entries()) {
		const post = await wp.db.prepare('SELECT ID, post_title, post_name, post_type, post_status, post_date, post_author, post_parent FROM wp_posts WHERE ID = ?').bind(c.comment_post_ID).first<PostRow & { post_title: string }>();
		if (post) rows.push(await comment_row(wp, c, i, post));
	}
	const reply = await wp_comment_reply(wp);
	if (!(await current_user_can(wp, 'edit_posts'))) return `<div id="latest-comments" class="activity-block table-view-list"><h3>Recent Comments</h3><ul id="the-comment-list" data-wp-lists="list:comment">${rows.join('')}	</ul>${reply}`;
	const n = await wp_count_comments(wp);
	const mine = (await wp.db.prepare('SELECT COUNT(*) n FROM wp_comments WHERE user_id = ? AND comment_approved IN (\'0\',\'1\')').bind(wp.user!.ID).first<{ n: number }>())?.n ?? 0;
	const link = (s: string) => admin_url(wp, `edit-comments.php?comment_status=${s}`);
	return `<div id="latest-comments" class="activity-block table-view-list"><h3>Recent Comments</h3><ul id="the-comment-list" data-wp-lists="list:comment">${rows.join('')}	</ul><h3 class="screen-reader-text">View more comments</h3><ul class='subsubsub'>
	<li class='all'><a href="${link('all')}">All <span class="count">(<span class="all-count">${n.all}</span>)</span></a> |</li>
	<li class='mine'><a href="${link('mine')}&#038;user_id=${wp.user!.ID}">Mine <span class="count">(<span class="mine-count">${mine}</span>)</span></a> |</li>
	<li class='moderated'><a href="${link('moderated')}">Pending <span class="count">(<span class="pending-count">${n.moderated}</span>)</span></a> |</li>
	<li class='approved'><a href="${link('approved')}">Approved <span class="count">(<span class="approved-count">${n.approved}</span>)</span></a> |</li>
	<li class='spam'><a href="${link('spam')}">Spam <span class="count">(<span class="spam-count">${n.spam}</span>)</span></a> |</li>
	<li class='trash'><a href="${link('trash')}">Trash <span class="count">(<span class="trash-count">${n.trash}</span>)</span></a></li>
</ul>${reply}`;
}

// @ports wp-admin/includes/template.php wp_comment_reply 7.2 (dashboard mode) and wp_comment_trashnotice
async function wp_comment_reply(wp: WP): Promise<string> {
	wp.assets.styles.done.add('editor-buttons'); // printed here by the editor, not again in the footer
	const unfiltered = (await current_user_can(wp, 'unfiltered_html'))
		? `<input type="hidden" id="_wp_unfiltered_html_comment" name="_wp_unfiltered_html_comment" value="${wp_create_nonce(wp, 'unfiltered-html-comment')}" />` : '';
	return `<form method="get">
	<div id="com-reply" style="display:none;"><div id="replyrow" style="display:none;">
	<fieldset class="comment-reply">
	<legend>
		<span class="hidden" id="editlegend">Edit Comment</span>
		<span class="hidden" id="replyhead">Reply to Comment</span>
		<span class="hidden" id="addhead">Add Comment</span>
	</legend>

	<div id="replycontainer">
	<label for="replycontent" class="screen-reader-text">
		Comment	</label>
	<div id="wp-replycontent-wrap" class="wp-core-ui wp-editor-wrap html-active"><link rel='stylesheet' id='editor-buttons-css' href='${wp.siteurl}/wp-includes/css/editor.min.css?ver=7.2' media='all' />
<div id="wp-replycontent-editor-container" class="wp-editor-container"><div id="qt_replycontent_toolbar" class="quicktags-toolbar hide-if-no-js"></div><textarea class="wp-editor-area" rows="20" cols="40" name="replycontent" id="replycontent"></textarea></div>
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
	<input type="hidden" name="position" id="position" value="-1" />
	<input type="hidden" name="checkbox" id="checkbox" value="0" />
	<input type="hidden" name="mode" id="mode" value="dashboard" />
	<input type="hidden" id="_ajax_nonce-replyto-comment" name="_ajax_nonce-replyto-comment" value="${wp_create_nonce(wp, 'replyto-comment')}" />${unfiltered}	</fieldset>
	</div></div>
	</form>
	<div class="hidden" id="trash-undo-holder">
	<div class="trash-undo-inside">
		Comment by <strong></strong> moved to the Trash.		<span class="undo untrash"><a href="#">Undo</a></span>
	</div>
</div>
<div class="hidden" id="spam-undo-holder">
	<div class="spam-undo-inside">
		Comment by <strong></strong> marked as spam.		<span class="undo unspam"><a href="#">Undo</a></span>
	</div>
</div>
	</div>`;
}

// @ports wp-admin/includes/dashboard.php wp_dashboard_site_activity 7.2
async function wp_dashboard_site_activity(wp: WP): Promise<string> {
	const future = await recent_posts(wp, 'future-posts', 'Publishing Soon', 'future', 'ASC');
	const recent = await recent_posts(wp, 'published-posts', 'Recently Published', 'publish', 'DESC');
	const comments = await recent_comments(wp);
	const empty = !future && !recent && !comments ? '<div class="no-activity"><p>No activity yet!</p></div>' : '';
	return `<div id="activity-widget">${future}${recent}${comments}${empty}</div>`;
}

// The auto-draft Quick Draft writes into (dashboard_quick_press_last_post_id), made when missing.
async function quick_press_post(wp: WP): Promise<number> {
	const last = Number(await get_user_meta(wp.db, wp.user!.ID, 'wp_dashboard_quick_press_last_post_id')) || 0;
	if (last) {
		const post = await wp.db.prepare('SELECT post_status FROM wp_posts WHERE ID = ?').bind(last).first<{ post_status: string }>();
		if (post?.post_status === 'auto-draft') return last;
	}
	const id = await get_default_post_to_edit(wp, 'post');
	await update_user_meta(wp.db, wp.user!.ID, 'wp_dashboard_quick_press_last_post_id', id);
	return id;
}

// @ports wp-admin/includes/dashboard.php wp_dashboard_quick_press 7.2
export async function wp_dashboard_quick_press(wp: WP, message = '', notice_type = 'error'): Promise<string> {
	if (!(await current_user_can(wp, 'edit_posts'))) return '';
	const post_ID = await quick_press_post(wp);
	return `
	<form name="post" action="${admin_url(wp, 'post.php')}" method="post" id="quick-press" class="hide-if-no-js">

		${message ? `<div class="notice notice-${notice_type}" role="alert"><p>${message}</p></div>` : ''}
		<div class="input-text-wrap" id="title-wrap">
			<label for="title">
				Title			</label>
			<input type="text" name="post_title" id="title" autocomplete="off" />
		</div>

		<div class="textarea-wrap" id="description-wrap">
			<label for="content">Content</label>
			<textarea name="content" id="content" placeholder="What&#8217;s on your mind?" class="mceEditor" rows="3" cols="15" autocomplete="off"></textarea>
		</div>

		<p class="submit">
			<input type="hidden" name="action" id="quickpost-action" value="post-quickdraft-save" />
			<input type="hidden" name="post_ID" value="${post_ID}" />
			<input type="hidden" name="post_type" value="post" />
			<input type="hidden" id="_wpnonce" name="_wpnonce" value="${wp_create_nonce(wp, 'add-post')}" /><input type="hidden" name="_wp_http_referer" value="/wp-admin/" />			<input type="submit" name="save" id="save-post" class="button button-primary" value="Save Draft"  />			<br class="clear" />
		</p>

	</form>
	${await wp_dashboard_recent_drafts(wp)}`;
}

// @ports wp-admin/includes/dashboard.php wp_dashboard_recent_drafts 7.2
async function wp_dashboard_recent_drafts(wp: WP): Promise<string> {
	const { results } = await wp.db.prepare("SELECT ID, post_title, post_content, post_date, post_modified FROM wp_posts WHERE post_type = 'post' AND post_status = 'draft' AND post_author = ? ORDER BY post_modified DESC LIMIT 4")
		.bind(wp.user!.ID).all<{ ID: number; post_title: string; post_content: string; post_date: string; post_modified: string }>();
	if (!results.length) return '<div class="no-drafts"><p>There are no recent drafts.</p></div>';
	const shown = results.slice(0, 3);
	const view_all = results.length > 3 ? `<p class="view-all"><a href="${esc_attr(admin_url(wp, 'edit.php?post_status=draft'))}">View all drafts</a></p>` : '';
	const items = shown.map(d => {
		const title = esc_html(d.post_title.trim() || '(no title)');
		const words = d.post_content.replace(/<[^>]*>/g, '').split(/\s+/).filter(Boolean);
		const excerpt = words.length ? `<p class="draft-content">${words.length > 10 ? words.slice(0, 10).join(' ') + '&hellip;' : words.join(' ')}</p>` : '';
		const date = mysql2date(wp.options.get('date_format') ?? 'F j, Y', d.post_date);
		return `<li>\n<div class="draft-title"><a href="${get_edit_post_link(wp, d.ID)}" aria-label="Edit &#8220;${title}&#8221;">${title}</a><time datetime="${mysql2date('c', d.post_date)}">${date}</time></div>${excerpt}</li>\n`;
	}).join('');
	return `<div class="drafts">${view_all}<h2 class="hide-if-no-js">Your Recent Drafts</h2>\n<ul>${items}</ul>\n</div>`;
}

// @ports wp-admin/includes/dashboard.php wp_dashboard_events_news 7.2
// The news list loads afterwards over ajax (dashboard-widgets), like WordPress without a cached feed.
async function wp_dashboard_events_news(wp: WP): Promise<string> {
	const news = await get_transient(wp, NEWS_CACHE_KEY);
	return `<div class="notice notice-error community-events-errors inline hide-if-js"><p class="hide-if-js">The WordPress Events and News feeds require JavaScript.</p><p aria-hidden="true" class="community-events-error-occurred">An error occurred. Please try again.</p><p aria-hidden="true" class="community-events-could-not-locate"></p></div>	<div id="community-events" class="community-events" aria-hidden="true">
		<div class="activity-block">
			<p>
				<span id="community-events-location-message"></span>

				<button class="button-link community-events-toggle-location" aria-expanded="false">
					<span class="dashicons dashicons-location" aria-hidden="true"></span>
					<span class="community-events-location-edit">Select location</span>
				</button>
			</p>

			<form class="community-events-form" aria-hidden="true" action="${admin_url(wp, 'admin-ajax.php')}" method="post">
				<label for="community-events-location">
					City:				</label>
								<input id="community-events-location" class="regular-text" type="text" name="community-events-location" placeholder="Cincinnati" />

				<input type="submit" name="community-events-submit" id="community-events-submit" class="button" value="Submit"  />
				<button class="community-events-cancel button-link" type="button" aria-expanded="false">
					Cancel				</button>

				<span class="spinner"></span>
			</form>
		</div>

		<ul class="community-events-results activity-block last"></ul>
	</div>


	<div class="wordpress-news hide-if-no-js">
		${news !== false ? String(news) : '<p class="widget-loading hide-if-no-js">Loading&hellip;</p><div class="hide-if-js notice notice-error inline"><p>This widget requires JavaScript.</p></div>'}	</div>

	<p class="community-events-footer">
		<a href="https://make.wordpress.org/community/meetups-landing-page" target="_blank">Meetups <span class="screen-reader-text"> (opens in a new tab)</span><span aria-hidden="true" class="dashicons dashicons-external"></span></a>
		|

		<a href="https://central.wordcamp.org/schedule/" target="_blank">WordCamps <span class="screen-reader-text"> (opens in a new tab)</span><span aria-hidden="true" class="dashicons dashicons-external"></span></a>
		|

		<a href="https://wordpress.org/news/" target="_blank">News <span class="screen-reader-text"> (opens in a new tab)</span><span aria-hidden="true" class="dashicons dashicons-external"></span></a>	</p>

	`;
}

// @ports wp-admin/includes/dashboard.php wp_welcome_panel 7.2
async function wp_welcome_panel(wp: WP): Promise<string> {
	const background = await (await wp.env.ASSETS.fetch(new Request(`${wp.siteurl}/wp-admin/images/dashboard-background.svg`))).text();
	return `	<div class="welcome-panel-content">
	<div class="welcome-panel-header-wrap">
		<div class="welcome-panel-header">
			<div class="welcome-panel-header-image">
				${background}			</div>
			<h2>Welcome to ${brand.name}!</h2>
			<p>
				<a href="${admin_url(wp, 'about.php')}">
				Learn more about the ${WP_VERSION} version.				</a>
			</p>
		</div>
	</div>
	<div class="welcome-panel-column-container">
		<div class="welcome-panel-column">
			<svg width="48" height="48" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
				<rect width="48" height="48" rx="4" fill="#1E1E1E"/>
				<path fill-rule="evenodd" clip-rule="evenodd" d="M32.0668 17.0854L28.8221 13.9454L18.2008 24.671L16.8983 29.0827L21.4257 27.8309L32.0668 17.0854ZM16 32.75H24V31.25H16V32.75Z" fill="white"/>
			</svg>
			<div class="welcome-panel-column-content">
				<h3>Author rich content with blocks and patterns</h3>
				<p>Block patterns are pre-configured block layouts. Use them to get inspired or create new pages in a flash.</p>
				<a href="${admin_url(wp, 'post-new.php?post_type=page')}">Add a new page</a>
			</div>
		</div>
		<div class="welcome-panel-column">
			<svg width="48" height="48" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
				<rect width="48" height="48" rx="4" fill="#1E1E1E"/>
				<path fill-rule="evenodd" clip-rule="evenodd" d="M18 16h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H18a2 2 0 0 1-2-2V18a2 2 0 0 1 2-2zm12 1.5H18a.5.5 0 0 0-.5.5v3h13v-3a.5.5 0 0 0-.5-.5zm.5 5H22v8h8a.5.5 0 0 0 .5-.5v-7.5zm-10 0h-3V30a.5.5 0 0 0 .5.5h2.5v-8z" fill="#fff"/>
			</svg>
			<div class="welcome-panel-column-content">
							<h3>Customize your entire site with block themes</h3>
				<p>Design everything on your site &#8212; from the header down to the footer, all using blocks and patterns.</p>
				<a href="${admin_url(wp, 'site-editor.php')}">Open site editor</a>
						</div>
		</div>
		<div class="welcome-panel-column">
			<svg width="48" height="48" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
				<rect width="48" height="48" rx="4" fill="#1E1E1E"/>
				<path fill-rule="evenodd" clip-rule="evenodd" d="M31 24a7 7 0 0 1-7 7V17a7 7 0 0 1 7 7zm-7-8a8 8 0 1 1 0 16 8 8 0 0 1 0-16z" fill="#fff"/>
			</svg>
			<div class="welcome-panel-column-content">
							<h3>Switch up your site&#8217;s look & feel with Styles</h3>
				<p>Tweak your site, or give it a whole new look! Get creative &#8212; how about a new color palette or font?</p>
				<a href="${admin_url(wp, 'site-editor.php?p=%2Fstyles')}">Edit styles</a>
						</div>
		</div>
	</div>
	</div>
	`;
}

// The boxes of the dashboard, in their default columns (wp_dashboard_setup).
// cap: who gets the box (wp_dashboard_setup); '' = everyone.
const ALL_WIDGETS = [
	{ id: 'dashboard_site_health', title: 'Site Health Status', column: 'normal', cap: 'view_site_health_checks' },
	{ id: 'dashboard_right_now', title: 'At a Glance', column: 'normal', cap: 'edit_posts' },
	{ id: 'dashboard_activity', title: 'Activity', column: 'normal', cap: '' },
	{ id: 'dashboard_quick_press', title: '<span class="hide-if-no-js">Quick Draft</span> <span class="hide-if-js">Your Recent Drafts</span>', column: 'side', aria: 'Quick Draft Your Recent Drafts', cap: 'edit_posts' },
	{ id: 'dashboard_primary', title: 'WordPress Events and News', column: 'side', cap: '' },
];

// @ports wp-admin/includes/dashboard.php wp_dashboard_setup 7.2 (the boxes this user gets)
export async function dashboard_widgets(wp: WP) {
	const out: typeof ALL_WIDGETS = [];
	for (const w of ALL_WIDGETS) if (!w.cap || (await current_user_can(wp, w.cap))) out.push(w);
	return out;
}

// @ports wp-admin/includes/dashboard.php wp_dashboard 7.2
// The four columns of boxes, in the user's order, with the user's closed and hidden boxes.
export async function wp_dashboard(wp: WP): Promise<string> {
	const uid = wp.user!.ID;
	const order = await get_user_meta(wp.db, uid, 'meta-box-order_dashboard') as Record<string, string> | '';
	const closed = (await get_user_meta(wp.db, uid, 'closedpostboxes_dashboard') || []) as string[];
	const hidden = (await get_user_meta(wp.db, uid, 'metaboxhidden_dashboard') || []) as string[];
	const render: Record<string, () => Promise<string>> = {
		dashboard_site_health: () => wp_dashboard_site_health(wp),
		dashboard_right_now: () => wp_dashboard_right_now(wp),
		dashboard_activity: () => wp_dashboard_site_activity(wp),
		dashboard_quick_press: () => wp_dashboard_quick_press(wp),
		dashboard_primary: () => wp_dashboard_events_news(wp),
	};
	const columns: Record<string, string[]> = { normal: [], side: [], column3: [], column4: [] };
	const placed = new Set<string>();
	if (order) for (const [col, ids] of Object.entries(order)) for (const id of String(ids).split(',').filter(Boolean)) {
		if (columns[col] && render[id] && !placed.has(id)) { columns[col].push(id); placed.add(id); }
	}
	const widgets = await dashboard_widgets(wp);
	for (const name of Object.keys(columns)) columns[name] = columns[name].filter(id => widgets.some(w => w.id === id)); // boxes this user does not get
	for (const w of widgets) if (!placed.has(w.id)) columns[w.column].push(w.id);
	const box = async (id: string) => {
		const w = widgets.find(x => x.id === id)!;
		return postbox(w, await render[id](), Object.values(closed).includes(id), Object.values(hidden).includes(id), w.aria);
	};
	const col = async (n: number, name: string) => `	<div id="postbox-container-${n}" class="postbox-container">
	<div id="${name}-sortables" class="meta-box-sortables">${(await Promise.all(columns[name === 'column3' || name === 'column4' ? name : name].map(box))).join('')}</div>	</div>
`;
	return `<div id="dashboard-widgets-wrap">
	<div id="dashboard-widgets" class="metabox-holder">
${await col(1, 'normal')}${await col(2, 'side')}${await col(3, 'column3')}${await col(4, 'column4')}</div>

	<input type="hidden" id="closedpostboxesnonce" name="closedpostboxesnonce" value="${wp_create_nonce(wp, 'closedpostboxes')}" /><input type="hidden" id="meta-box-order-nonce" name="meta-box-order-nonce" value="${wp_create_nonce(wp, 'meta-box-order')}" />	</div><!-- dashboard-widgets-wrap -->
`;
}

// The Welcome panel unless the user dismissed it (show_welcome_panel usermeta).
export async function welcome_panel(wp: WP): Promise<string> {
	// The no-JS Dismiss link (?welcome=0), handled where WordPress does: while printing Screen Options.
	const welcome = wp.url.searchParams.get('welcome');
	if (welcome !== null && (await current_user_can(wp, 'edit_theme_options'))) await update_user_meta(wp.db, wp.user!.ID, 'show_welcome_panel', welcome ? 1 : 0);
	const show = await get_user_meta(wp.db, wp.user!.ID, 'show_welcome_panel');
	const hidden = show === '0' || (show === '2' && wp.user!.user_email !== String(await get_option(wp, 'admin_email', '')));
	if (!(await current_user_can(wp, 'edit_theme_options'))) return '';
	return `	<div id="welcome-panel" class="welcome-panel${hidden ? ' hidden' : ''}">
		<input type="hidden" id="welcomepanelnonce" name="welcomepanelnonce" value="${wp_create_nonce(wp, 'welcome-panel-nonce')}" />		<a class="welcome-panel-close" href="${admin_url(wp, '?welcome=0')}" aria-label="Dismiss the welcome panel">Dismiss</a>
		${await wp_welcome_panel(wp)}	</div>
`;
}

// @ports wp-admin/includes/class-wp-screen.php WP_Screen::render_meta_boxes_preferences 7.2 (dashboard)
export async function dashboard_screen_options(wp: WP): Promise<string> {
	const hidden = (await get_user_meta(wp.db, wp.user!.ID, 'metaboxhidden_dashboard') || []) as string[];
	const welcome = await get_user_meta(wp.db, wp.user!.ID, 'show_welcome_panel');
	const checked = (id: string) => Object.values(hidden).includes(id) ? '' : " checked='checked'";
	const boxes = (await dashboard_widgets(wp)).map(w =>
		`<label for="${w.id}-hide"><input class="hide-postbox-tog" name="${w.id}-hide" type="checkbox" id="${w.id}-hide" value="${w.id}" ${checked(w.id)} />${w.title}</label>`).join('');
	const reorder = await get_user_meta(wp.db, wp.user!.ID, 'meta-box-reordering');
	return `		<fieldset class="metabox-prefs">
		<legend>Screen elements</legend>
		<p>
			Some screen elements can be shown or hidden by using the checkboxes.			Expand or collapse the elements by clicking on their headings, and arrange them by dragging their headings or by clicking on the up and down arrows.							Use the setting below to control whether screen elements can be rearranged.					</p>
		<div class="metabox-prefs-container">
		${boxes}<label for="wp_welcome_panel-hide"><input type="checkbox" id="wp_welcome_panel-hide"${welcome === '0' ? '' : " checked='checked'"} />Welcome</label>
		</div>
		</fieldset>
		<fieldset class="metabox-prefs additional-settings-prefs"><legend>Additional settings</legend><input class="meta-box-reordering-toggle" name="meta-box-reordering" type="checkbox" id="meta-box-reordering" value="enabled"${reorder === 'disabled' ? '' : " checked='checked'"} /><label for="meta-box-reordering">Allow screen elements to be rearranged</label></fieldset>
`;
}

// @ports wp-admin/includes/dashboard.php wp_print_community_events_templates 7.2
export const COMMUNITY_EVENTS_TEMPLATES = `

	<script id="tmpl-community-events-attend-event-near" type="text/template">
		Attend an upcoming event near <strong>{{ data.location.description }}</strong>.	</script>

	<script id="tmpl-community-events-could-not-locate" type="text/template">
		<em>{{data.unknownCity}}</em> could not be located. Please try another nearby city. For example: Kansas City; Springfield; Portland.	</script>

	<script id="tmpl-community-events-event-list" type="text/template">
		<# _.each( data.events, function( event ) { #>
			<li class="event event-{{ event.type }} wp-clearfix">
				<div class="event-info">
					<div class="dashicons event-icon" aria-hidden="true"></div>
					<div class="event-info-inner">
						<a class="event-title" href="{{ event.url }}">{{ event.title }}</a>
						<# if ( event.type ) {
							const titleCaseEventType = event.type.replace(
								/\\w\\S*/g,
								function ( type ) { return type.charAt(0).toUpperCase() + type.substr(1).toLowerCase(); }
							);
						#>
							{{ 'wordcamp' === event.type ? 'WordCamp' : titleCaseEventType }}
							<span class="ce-separator" aria-hidden="true"></span>
						<# } #>
						<span class="event-city">{{ event.location.location }}</span>
					</div>
				</div>

				<div class="event-date-time">
					<span class="event-date">{{ event.user_formatted_date }}</span>
					<# if ( 'meetup' === event.type ) { #>
						<span class="event-time">
							{{ event.user_formatted_time }} {{ event.timeZoneAbbreviation }}
						</span>
					<# } #>
				</div>
			</li>
		<# } ) #>

		<# if ( data.events.length <= 2 ) { #>
			<li class="event-none">
				Want more events? <a href="https://make.wordpress.org/community/organize-event-landing-page/">Help organize the next one</a>!			</li>
		<# } #>

	</script>

	<script id="tmpl-community-events-no-upcoming-events" type="text/template">
		<li class="event-none">
			<# if ( data.location.description ) { #>
				There are no events scheduled near {{ data.location.description }} at the moment. Would you like to <a href="https://make.wordpress.org/community/handbook/meetup-organizer/welcome/">organize a WordPress event</a>?
			<# } else { #>
				There are no events scheduled near you at the moment. Would you like to <a href="https://make.wordpress.org/community/handbook/meetup-organizer/welcome/">organize a WordPress event</a>?			<# } #>
		</li>
	</script>
	`;
