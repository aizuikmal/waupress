// ← wp-includes/comment.php, class-wp-comment-query.php: reading comments for the public site.
import type { WP } from '../wp-settings';
import { post_type_supports } from './post';

export type Comment = {
	comment_ID: number; comment_post_ID: number; comment_author: string; comment_author_email: string; comment_author_url: string;
	comment_author_IP: string; comment_date: string; comment_date_gmt: string; comment_content: string; comment_karma: number;
	comment_approved: string; comment_agent: string; comment_type: string; comment_parent: number; user_id: number;
	children?: Comment[];
};

// @ports wp-includes/comment.php get_default_comment_status 7.2 (no get_default_comment_status filter)
export function get_default_comment_status(wp: WP, post_type = 'post', comment_type = 'comment'): string {
	let supports: string, option: string;
	switch (comment_type) {
		case 'pingback':
		case 'trackback':
			supports = 'trackbacks';
			option = 'ping';
			break;
		default:
			supports = 'comments';
			option = 'comment';
			break;
	}
	// Set the status.
	let status: string;
	if (post_type === 'page') status = 'closed';
	else if (post_type_supports(wp, post_type, supports)) status = String(wp.options.get(`default_${option}_status`) ?? '');
	else status = 'closed';
	return status;
}

// @ports wp-includes/comment.php get_comment 7.2
export const get_comment = (wp: WP, id: number) => wp.db.prepare('SELECT * FROM wp_comments WHERE comment_ID = ?').bind(id).first<Comment>();

export type CommentQuery = {
	post_id?: number;
	status?: 'approve' | 'all';
	include_unapproved?: (number | string)[]; // user IDs or emails whose pending comments are included
	hierarchical?: 'threaded' | false;
	number?: number;
	paged?: number;
	parent?: number;
};

// @ports wp-includes/class-wp-comment-query.php WP_Comment_Query::get_comments 7.2 (approved and the visitor's pending ones,
// oldest first; threaded: pages count top-level comments, each with its children)
export async function get_comments(wp: WP, q: CommentQuery): Promise<{ comments: Comment[]; found: number; max_num_pages: number }> {
	const where = ["comment_type NOT IN ('note', 'reaction')"], args: unknown[] = [];
	if (q.post_id) { where.push('comment_post_ID = ?'); args.push(q.post_id); }
	if (q.status !== 'all') {
		const ors = ["comment_approved = '1'"];
		for (const who of q.include_unapproved ?? []) {
			if (typeof who === 'number') { ors.push("(user_id = ? AND comment_approved = '0')"); args.push(who); }
			// From the link after posting, only that comment; otherwise all of the author's pending ones.
			else if (who && wp.url.searchParams.get('unapproved') && wp.url.searchParams.get('moderation-hash')) { ors.push("(comment_author_email = ? AND comment_approved = '0' AND comment_ID = ?)"); args.push(who, parseInt(wp.url.searchParams.get('unapproved')!, 10) || 0); }
			else if (who) { ors.push("(comment_author_email = ? AND comment_approved = '0')"); args.push(who); }
		}
		where.push(`(${ors.join(' OR ')})`);
	}
	const all = (await wp.db.prepare(`SELECT * FROM wp_comments WHERE ${where.join(' AND ')} ORDER BY comment_date_gmt ASC, comment_ID ASC`).bind(...args).all<Comment>()).results;
	if (q.hierarchical !== 'threaded') {
		const list = q.parent !== undefined ? all.filter(c => c.comment_parent === q.parent) : all;
		const page = q.number ? list.slice(((q.paged || 1) - 1) * q.number, (q.paged || 1) * q.number) : list;
		return { comments: page, found: list.length, max_num_pages: q.number ? Math.ceil(list.length / q.number) : 1 };
	}
	const top = all.filter(c => !c.comment_parent);
	const page = q.number ? top.slice(((q.paged || 1) - 1) * q.number, (q.paged || 1) * q.number) : top;
	const attach = (c: Comment): Comment => ({ ...c, children: all.filter(k => k.comment_parent === c.comment_ID).map(attach) });
	return { comments: page.map(attach), found: top.length, max_num_pages: q.number ? Math.ceil(top.length / q.number) : 1 };
}
