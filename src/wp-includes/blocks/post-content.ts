// ← wp-includes/blocks/post-content.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { get_post } from '../post';
import { apply_the_content, get_the_content } from '../post-template';

const seen = new WeakMap<WP, Set<number>>(); // static $seen_ids, per request

// @ports wp-includes/blocks/post-content.php render_block_core_post_content 7.2
export async function render_block_core_post_content(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	if (block.context.postId === undefined) return '';
	const id = Number(block.context.postId);
	const ids = seen.get(wp) ?? seen.set(wp, new Set()).get(wp)!;
	if (ids.has(id)) return '';
	ids.add(id);
	const post = wp.globals.post?.ID === id ? wp.globals.post : await get_post(wp, id);
	let content: string;
	try { content = post ? await apply_the_content(wp, (await get_the_content(wp, post)).replaceAll(']]>', ']]&gt;')) : ''; } finally { ids.delete(id); }
	if (!content) return '';
	const allowed = ['div', 'main', 'section', 'article'];
	const tag = typeof attributes.tagName === 'string' && allowed.includes(attributes.tagName.toLowerCase()) ? attributes.tagName.toLowerCase() : 'div';
	return `<${tag} ${get_block_wrapper_attributes(wp, { class: 'entry-content' })}>${content}</${tag}>`;
}
register_block_type('core/post-content', { render_callback: render_block_core_post_content });
