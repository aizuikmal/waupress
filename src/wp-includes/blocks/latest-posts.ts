// ← wp-includes/blocks/latest-posts.php
import { esc_attr } from '../../html';
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { Post } from '../class-wp-query';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { esc_url, sanitize_title } from '../formatting';
import { mysql2date } from '../functions';
import { get_permalink } from '../link-template';
import { get_the_post_thumbnail } from '../post-thumbnail-template';
import { apply_the_content, get_the_excerpt, get_the_title, post_password_required } from '../post-template';

// @ports wp-includes/blocks/latest-posts.php render_block_core_latest_posts 7.2
export async function render_block_core_latest_posts(wp: WP, attributes: BlockAttrs): Promise<string> {
	const where = ["post_type = 'post'", "post_status = 'publish'"], args: unknown[] = [];
	const categories = Array.isArray(attributes.categories) ? attributes.categories.map((c: { id: number }) => Number(c.id)) : typeof attributes.categories === 'string' && attributes.categories ? [Number(attributes.categories)] : [];
	if (categories.length) {
		where.push(`ID IN (SELECT r.object_id FROM wp_term_relationships r JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id WHERE tt.taxonomy = 'category' AND tt.term_id IN (${categories.map(() => '?').join(',')}))`);
		args.push(...categories);
	}
	if (attributes.selectedAuthor !== undefined) { where.push('post_author = ?'); args.push(Number(attributes.selectedAuthor)); }
	const column = ({ date: 'post_date', title: 'post_title COLLATE NOCASE', modified: 'post_modified', ID: 'ID' } as Record<string, string>)[attributes.orderBy ?? 'date'] ?? 'post_date';
	const dir = String(attributes.order ?? 'desc').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
	const posts = (await wp.db.prepare(`SELECT * FROM wp_posts WHERE ${where.join(' AND ')} ORDER BY ${column} ${dir}, ID ${dir} LIMIT ?`).bind(...args, Number(attributes.postsToShow ?? 5)).all<Post>()).results;
	let items = '';
	for (const post of posts) {
		const link = esc_url(get_permalink(wp, post));
		const title = get_the_title(post, wp) || '(no title)';
		items += '<li>';
		if (attributes.displayFeaturedImage) {
			let image = await get_the_post_thumbnail(wp, post, attributes.featuredImageSizeSlug ?? 'thumbnail', {
				style: esc_attr((attributes.featuredImageSizeWidth !== undefined ? `max-width:${attributes.featuredImageSizeWidth}px;` : '') + (attributes.featuredImageSizeHeight !== undefined ? `max-height:${attributes.featuredImageSizeHeight}px;` : '')),
			});
			if (image) {
				if (attributes.addLinkToFeaturedImage) image = `<a href="${esc_url(link)}" aria-label="${esc_attr(title)}">${image}</a>`;
				items += `<div class="${esc_attr(`wp-block-latest-posts__featured-image${attributes.featuredImageAlign ? ` align${attributes.featuredImageAlign}` : ''}`)}">${image}</div>`;
			}
		}
		items += `<a class="wp-block-latest-posts__post-title" href="${esc_url(link)}">${title}</a>`;
		if (attributes.displayAuthor) {
			const name = (await wp.db.prepare('SELECT display_name FROM wp_users WHERE ID = ?').bind(post.post_author).first<{ display_name: string }>())?.display_name ?? '';
			if (name) items += `<div class="wp-block-latest-posts__post-author">by ${name}</div>`;
		}
		if (attributes.displayPostDate) items += `<time datetime="${esc_attr(mysql2date('c', post.post_date))}" class="wp-block-latest-posts__post-date">${mysql2date(wp.options.get('date_format') ?? 'F j, Y', post.post_date)}</time>`;
		if (attributes.displayPostContent && attributes.displayPostContentRadio === 'excerpt') {
			const length = Number(attributes.excerptLength ?? 55);
			let excerpt = await get_the_excerpt(wp, post, length);
			if (excerpt.endsWith(' [&hellip;]')) excerpt = `${excerpt.slice(0, -11)}… <a class="wp-block-latest-posts__read-more" href="${esc_url(link)}" rel="noopener">Read more<span class="screen-reader-text">: ${title}</span></a>`;
			if (post_password_required(wp, post)) excerpt = 'This content is password protected.';
			items += `<div class="wp-block-latest-posts__post-excerpt">${excerpt}</div>`;
		}
		if (attributes.displayPostContent && attributes.displayPostContentRadio === 'full_post') {
			const content = post_password_required(wp, post) ? 'This content is password protected.' : await apply_the_content(wp, post.post_content);
			items += `<div class="wp-block-latest-posts__post-full-content">${content.replaceAll(']]>', ']]&gt;')}</div>`;
		}
		items += '</li>\n';
	}
	const layout = attributes.layout ?? {};
	const layout_type = layout.type ?? (attributes.postLayout === 'grid' ? 'grid' : 'default');
	const columns = layout.columnCount ?? attributes.columns;
	const classes = ['wp-block-latest-posts__list'];
	if (layout_type === 'grid') classes.push('is-grid');
	if (layout_type === 'grid' && columns) classes.push(sanitize_title(`columns-${columns}`));
	if (layout_type === 'grid' && columns && layout.minimumColumnWidth) classes.push('has-native-responsive-grid');
	if (attributes.displayPostDate) classes.push('has-dates');
	if (attributes.displayAuthor) classes.push('has-author');
	if (attributes.style?.elements?.link?.color?.text !== undefined) classes.push('has-link-color');
	return `<ul ${get_block_wrapper_attributes(wp, { class: classes.join(' ') })}>${items}</ul>`;
}
register_block_type('core/latest-posts', { render_callback: render_block_core_latest_posts });
