// ← wp-includes/blocks/query-title.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { get_search_query, get_the_archive_title } from '../general-template';

// @ports wp-includes/blocks/query-title.php render_block_core_query_title 7.2
export async function render_block_core_query_title(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	const q = wp.globals.wp_query!;
	const type = attributes.type ?? null;
	const post_type = block.context.query?.postType ?? wp.globals.post?.post_type;
	if (!type || (type === 'archive' && !q.is_archive) || (type === 'search' && !q.is_search) || (type === 'post-type' && !post_type)) return '';
	let title = '';
	if (q.is_archive) title = await get_the_archive_title(wp, q, attributes.showPrefix ?? true);
	if (q.is_search) title = attributes.showSearchTerm ? `Search results for: &#8220;${get_search_query(q)}&#8221;` : 'Search results';
	if (type === 'post-type') {
		const name = post_type === 'page' ? 'Page' : post_type === 'post' ? 'Post' : '';
		if (!name) return '';
		title = (attributes.showPrefix ?? true) ? `Post Type: &#8220;${name}&#8221;` : name;
	}
	const level = parseInt(attributes.level ?? 1, 10);
	const tag = level === 0 ? 'p' : `h${level}`;
	const align = attributes.textAlign ? `has-text-align-${attributes.textAlign}` : '';
	return `<${tag} ${get_block_wrapper_attributes(wp, { class: align })}>${title}</${tag}>`;
}
register_block_type('core/query-title', { render_callback: render_block_core_query_title });
