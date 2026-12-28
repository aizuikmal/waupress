// ← wp-includes/class-walker-comment.php and the classic comment loop of comment-template.php (comments_template,
// wp_list_comments, separate_comments, have_comments, get_comment_pages_count): what a classic theme's comments.php
// lists the comments with.
import type { WP } from '../wp-settings';
import { theme_template } from '../wp-content/themes';
import { get_comments, type Comment, type CommentQuery } from './comment';
import { comment_loop, wp_get_unapproved_comment_author_email } from './comment-template';
import { Walker, type Out } from './class-wp-walker';
import { empty_wp_query, type Post } from './class-wp-query';
import { apply_filters } from './plugin';

// The comments of the post comments_template() loaded ($wp_query->comments and what goes with them).
export type CommentsState = { list: Comment[]; by_type: Record<string, Comment[]>; max_pages: number; overridden_cpage: boolean };

export type ListCommentsArgs = {
	type?: string; style?: 'ul' | 'ol' | 'div'; max_depth?: number; per_page?: number; page?: number;
	callback?: (wp: WP, comment: Comment, args: ListCommentsArgs, depth: number) => Promise<string>;
};

// @ports wp-includes/comment.php separate_comments 7.2
export function separate_comments(comments: Comment[]): Record<string, Comment[]> {
	const by_type: Record<string, Comment[]> = { comment: [], trackback: [], pingback: [], pings: [] };
	for (const c of comments) {
		const type = c.comment_type || 'comment';
		(by_type[type] ??= []).push(c);
		if (type === 'trackback' || type === 'pingback') by_type.pings.push(c);
	}
	return by_type;
}

// @ports wp-includes/comment-template.php have_comments 7.2 (before the loop: whether there are any)
export const have_comments = (wp: WP) => (wp.globals.comments?.list.length ?? 0) > 0;

// @ports wp-includes/comment.php get_comment_pages_count 7.2 (of the loaded comments)
export function get_comment_pages_count(wp: WP): number {
	const state = wp.globals.comments;
	if (!state?.list.length) return 0;
	if (wp.options.get('page_comments') !== '1') return 1;
	const per_page = Number(wp.globals.wp_query?.query_vars.comments_per_page) || Number(wp.options.get('comments_per_page') ?? 0);
	if (per_page === 0) return 1;
	const threaded = wp.options.get('thread_comments') === '1';
	if (threaded) return Math.ceil(state.list.filter(c => !c.comment_parent).length / per_page);
	return Math.ceil(state.list.length / per_page);
}

// @ports wp-includes/comment-template.php comments_template 7.2 (the theme's comments.php, or the template a 'comments_template'
// filter gives: `template`; separated by type)
export async function comments_template(wp: WP, post: Post | null, withcomments = false, template?: (wp: WP) => Promise<string>): Promise<string> {
	const q = wp.globals.wp_query ?? empty_wp_query(); // (none on a REST request)
	if (!(q.is_single || q.is_page || withcomments) || !post) return '';
	const args: CommentQuery = { status: 'approve', post_id: post.ID, hierarchical: wp.options.get('thread_comments') === '1' ? 'threaded' : false };
	if (wp.user) args.include_unapproved = [wp.user.ID];
	else { const email = await wp_get_unapproved_comment_author_email(wp); if (email) args.include_unapproved = [email]; }
	if (wp.options.get('page_comments') === '1') {
		const per_page = Number(q.query_vars.comments_per_page) || Number(wp.options.get('comments_per_page') ?? 0);
		args.number = per_page;
		const page = Number(q.query_vars.cpage) || 0;
		if (page) args.paged = page;
		else if (wp.options.get('default_comments_page') === 'oldest') args.paged = 1;
		else args.paged = Math.max(1, (await get_comments(wp, { ...args, number: per_page })).max_num_pages); // the newest page
	}
	const query = await get_comments(wp, args);
	// Trees are flattened before they go to the walker.
	const flat: Comment[] = [];
	const add = (c: Comment) => { flat.push(c); for (const child of c.children ?? []) add(child); };
	for (const c of query.comments) add(c);
	const list = await apply_filters(wp, 'comments_array', flat.map(({ children: _c, ...c }) => c as Comment), post.ID);
	const state: CommentsState = { list, by_type: separate_comments(list), max_pages: query.max_num_pages, overridden_cpage: false };
	wp.globals.comments = state;
	if (!q.query_vars.cpage && state.max_pages > 1) {
		q.query_vars.cpage = wp.options.get('default_comments_page') === 'newest' ? get_comment_pages_count(wp) : 1;
		state.overridden_cpage = true;
	}
	const include = template ?? theme_template(wp, 'comments.php');
	if (!include) throw new Error("The theme's comments.php is not ported yet.");
	return include(wp);
}

// @ports wp-includes/class-walker-comment.php Walker_Comment 7.2 (a theme's callback prints each comment)
class Walker_Comment extends Walker<Comment, [ListCommentsArgs, WP]> {
	tree_type = 'comment';
	db_fields = { parent: 'comment_parent', id: 'comment_ID' };
	override async start_lvl(out: Out, depth: number, args: ListCommentsArgs, wp: WP) {
		comment_loop(wp).depth = depth + 1;
		if (args.style === 'div') return;
		out.s += args.style === 'ol' ? '<ol class="children">\n' : '<ul class="children">\n';
	}
	override async end_lvl(out: Out, depth: number, args: ListCommentsArgs, wp: WP) {
		comment_loop(wp).depth = depth + 1;
		if (args.style === 'div') return;
		out.s += args.style === 'ol' ? '</ol><!-- .children -->\n' : '</ul><!-- .children -->\n';
	}
	override async start_el(out: Out, comment: Comment, depth: number, args: ListCommentsArgs, wp: WP) {
		depth++;
		comment_loop(wp).depth = depth;
		if (!args.callback) throw new Error("WordPress's own comment markup (Walker_Comment::html5_comment) is not ported yet.");
		out.s += await args.callback(wp, comment, args, depth);
	}
	override async end_el(out: Out, _comment: Comment, _depth: number, args: ListCommentsArgs) {
		out.s += args.style === 'div' ? '</div><!-- #comment-## -->\n' : '</li><!-- #comment-## -->\n';
	}
	// Past the deepest level, a comment's replies are listed at that level, not left out.
	override async display_element(element: Comment | null, children: Map<string, Comment[]>, max_depth: number, depth: number, args: [ListCommentsArgs, WP], out: Out) {
		if (!element) return;
		const id = String(element.comment_ID);
		await super.display_element(element, children, max_depth, depth, args, out);
		if (max_depth <= depth + 1 && children.has(id)) {
			for (const child of children.get(id)!) await this.display_element(child, children, max_depth, depth, args, out);
			children.delete(id);
		}
	}
}

// @ports wp-includes/comment-template.php wp_list_comments 7.2 (the loaded comments of a type; not paged again)
export async function wp_list_comments(wp: WP, args: ListCommentsArgs): Promise<string> {
	const state = wp.globals.comments;
	if (!state) return '';
	const loop = comment_loop(wp);
	loop.alt = 0; loop.thread_alt = 0; loop.depth = 1;
	const a: ListCommentsArgs = { type: 'all', style: 'ul', ...args };
	const comments = a.type === 'all' ? state.list : state.by_type[a.type!] ?? [];
	if (!comments.length) return '';
	a.max_depth ??= wp.options.get('thread_comments') === '1' ? Number(wp.options.get('thread_comments_depth') ?? 5) : -1;
	return new Walker_Comment().walk(comments, a.max_depth, a, wp);
}
