// ← wp-includes/class-walker-page.php: prints pages as a nested list (wp_list_pages, wp_page_menu).
import { esc_attr } from '../html';
import type { WP } from '../wp-settings';
import type { Post } from './class-wp-query';
import { Walker, type Out } from './class-wp-walker';
import { esc_url } from './formatting';
import { mysql2date } from './functions';
import { get_permalink } from './link-template';
import { get_post } from './post';
import { apply_the_title } from './post-template';

export type PageWalkerArgs = {
	__array: true; item_spacing: 'preserve' | 'discard'; link_before: string; link_after: string; show_date: string; date_format: string;
	pages_with_children: Record<number, true>;
};

// @ports wp-includes/class-walker-page.php Walker_Page 7.2
export class Walker_Page extends Walker<Post, [PageWalkerArgs, number]> {
	override tree_type = 'page';
	override db_fields = { parent: 'post_parent', id: 'ID' };
	constructor(private wp: WP) { super(); }
	private spacing(args: PageWalkerArgs) { return args.item_spacing === 'preserve' ? { t: '\t', n: '\n' } : { t: '', n: '' }; }

	override async start_lvl(out: Out, depth: number, args: PageWalkerArgs) {
		const { t, n } = this.spacing(args);
		out.s += `${n}${t.repeat(depth)}<ul class='children'>${n}`;
	}
	override async end_lvl(out: Out, depth: number, args: PageWalkerArgs) {
		const { t, n } = this.spacing(args);
		out.s += `${t.repeat(depth)}</ul>${n}`;
	}
	override async start_el(out: Out, page: Post, depth: number, args: PageWalkerArgs, current_page_id: number) {
		const { t } = this.spacing(args);
		const css = ['page_item', `page-item-${page.ID}`];
		if (args.pages_with_children[page.ID]) css.push('page_item_has_children');
		if (current_page_id) {
			const current = await get_post(this.wp, current_page_id);
			if (current) {
				const ancestors: number[] = [];
				for (let p = current.post_parent; p && !ancestors.includes(p); p = (await get_post(this.wp, p))?.post_parent ?? 0) ancestors.push(p);
				if (ancestors.includes(page.ID)) css.push('current_page_ancestor');
			}
			if (page.ID === current_page_id) css.push('current_page_item');
			else if (current && page.ID === current.post_parent) css.push('current_page_parent');
		} else if (Number(this.wp.options.get('page_for_posts') ?? 0) === page.ID) css.push('current_page_parent');
		const title = page.post_title === '' ? `#${page.ID} (no title)` : page.post_title;
		let attributes = ` href="${esc_url(get_permalink(this.wp, page))}"`;
		if (page.ID === current_page_id) attributes += ` aria-current="${esc_attr('page')}"`;
		out.s += `${depth ? t.repeat(depth) : ''}<li class="${esc_attr(css.join(' '))}"><a${attributes}>${args.link_before}${apply_the_title(title)}${args.link_after}</a>`;
		if (args.show_date) out.s += ` ${mysql2date(args.date_format, args.show_date === 'modified' ? page.post_modified : page.post_date)}`;
	}
	override async end_el(out: Out, _page: Post, _depth: number, args: PageWalkerArgs) {
		out.s += `</li>${this.spacing(args).n}`;
	}
}
