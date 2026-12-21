// ← wp-includes/blocks.php: render_block(), do_blocks() and the render_block filters WordPress hooks
// by default, in the order the reference site runs them (default-filters.php, block-supports/*, blocks/*).
import type { WP } from '../wp-settings';
import { parse_blocks, type ParsedBlock } from './class-wp-block-parser';
import { WP_Block, type BlockContext } from './class-wp-block';
import { get_registered } from './class-wp-block-type-registry';
import { WP_HTML_Tag_Processor } from './html-api/class-wp-html-tag-processor';
import { maybe_unserialize } from '../php';
import { wp_json_encode } from './functions';
import { get_comments, type CommentQuery } from './comment';
import { wp_get_unapproved_comment_author_email } from './comment-template';
import { wp_render_background_support } from './block-supports/background';
import { wp_render_block_style_variation_class_name, wp_render_block_style_variation_support_styles } from './block-supports/block-style-variations';
import { wp_render_block_visibility_support } from './block-supports/block-visibility';
import { wp_render_dimensions_support } from './block-supports/dimensions';
import { wp_render_elements_class_name, wp_render_elements_support_styles } from './block-supports/elements';
import { wp_add_parent_layout_to_parsed_block, wp_render_layout_support_flag } from './block-supports/layout';
import { wp_render_position_support } from './block-supports/position';
import { wp_render_typography_support } from './block-supports/typography';

// @ports wp-includes/blocks/navigation.php block_core_navigation_typographic_presets_backcompatibility 7.2
function block_core_navigation_typographic_presets_backcompatibility(block: ParsedBlock): ParsedBlock {
	if (block.blockName !== 'core/navigation' || !block.attrs?.style?.typography) return block;
	const map: Record<string, string> = { fontStyle: 'var:preset|font-style|', fontWeight: 'var:preset|font-weight|', textDecoration: 'var:preset|text-decoration|', textTransform: 'var:preset|text-transform|' };
	const ty = { ...block.attrs.style.typography };
	let changed = false;
	for (const [k, prefix] of Object.entries(map)) {
		let v = ty[k];
		if (!v) continue;
		if (v.startsWith(prefix)) v = v.slice(prefix.length);
		if (k === 'textDecoration' && v === 'strikethrough') v = 'line-through';
		if (v !== ty[k]) { ty[k] = v; changed = true; }
	}
	return changed ? { ...block, attrs: { ...block.attrs, style: { ...block.attrs.style, typography: ty } } } : block;
}

// @ports wp-includes/blocks/paragraph.php block_core_paragraph_add_class 7.2
function block_core_paragraph_add_class(content: string): string {
	if (!content) return content;
	const p = new WP_HTML_Tag_Processor(content);
	if (p.next_tag('p')) p.add_class('wp-block-paragraph');
	return p.get_updated_html();
}

// apply_filters( 'render_block_data', $parsed_block, $source_block, $parent_block )
export function apply_render_block_data(wp: WP, block: ParsedBlock, parent: WP_Block | null): ParsedBlock {
	block = block_core_navigation_typographic_presets_backcompatibility(block);
	block = wp_render_elements_support_styles(wp, block);
	block = wp_add_parent_layout_to_parsed_block(block, parent);
	block = wp_render_block_style_variation_support_styles(wp, block);
	return block;
}

// apply_filters( 'render_block_context', $context, $parsed_block, $parent_block )
// @ports wp-includes/block-template.php _block_template_render_without_post_block_context 7.2
export function apply_render_block_context(wp: WP, context: BlockContext): BlockContext {
	for (const f of wp.globals.context_filters) context = f(context);
	if (context.postType === 'wp_template') { const { postId: _, postType: __, ...rest } = context; return rest; }
	return context;
}

// apply_filters( 'render_block', … ) then apply_filters( "render_block_{$name}", … )
export function apply_render_block(wp: WP, content: string, block: ParsedBlock, instance: WP_Block): string {
	const t = get_registered(block.blockName);
	content = wp_render_typography_support(wp, content, block);
	content = wp_render_elements_class_name(content, block);
	content = wp_render_layout_support_flag(wp, content, block);
	content = wp_render_position_support(wp, content, block);
	content = wp_render_dimensions_support(wp, content, block, t);
	content = wp_render_background_support(wp, content, block);
	content = wp_render_block_style_variation_class_name(content, block);
	content = wp_render_block_visibility_support(content, block);
	for (const f of RENDER_BLOCK_LATE) content = f(wp, content, block, instance);
	if (block.blockName === 'core/paragraph') content = block_core_paragraph_add_class(content);
	return content;
}

// render_block filters a block file adds at a later priority (navigation's support classes at 11).
type RenderFilter = (wp: WP, content: string, block: ParsedBlock, instance: WP_Block) => string;
const RENDER_BLOCK_LATE: RenderFilter[] = [];
export const add_render_block_filter = (f: RenderFilter) => { RENDER_BLOCK_LATE.push(f); };

// @ports wp-includes/blocks.php render_block 7.2
export async function render_block(wp: WP, parsed: ParsedBlock): Promise<string> {
	parsed = apply_render_block_data(wp, parsed, null);
	let context: BlockContext = {};
	const post = wp.globals.post;
	if (post) context = { postId: post.ID, postType: post.post_type };
	context = apply_render_block_context(wp, context);
	return new WP_Block(wp, parsed, context).render();
}

// @ports wp-includes/blocks.php do_blocks 7.2
export async function do_blocks(wp: WP, content: string): Promise<string> {
	let out = '';
	for (const block of parse_blocks(content)) out += await render_block(wp, block);
	return out;
}

// @ports wp-includes/blocks.php build_query_vars_from_query_block 7.2 (no post formats)
export function build_query_vars_from_query_block(wp: WP, block: WP_Block, page: number): Record<string, unknown> {
	const q: Record<string, unknown> & { post__not_in: number[]; tax_query: Record<string, unknown>[] } = { post_type: 'post', order: 'DESC', orderby: 'date', post__not_in: [], tax_query: [] };
	const c = block.context.query;
	if (!c) return q;
	if (c.postType && ['post', 'page'].includes(c.postType)) q.post_type = c.postType;
	if (c.sticky) {
		const sticky = Object.values((maybe_unserialize(wp.options.get('sticky_posts') ?? 'a:0:{}') as unknown) ?? {}).map(Number);
		if (c.sticky === 'only') { q.post__in = sticky.length ? sticky : [0]; q.ignore_sticky_posts = 1; }
		else if (c.sticky === 'exclude') q.post__not_in.push(...sticky);
		else if (c.sticky === 'ignore') q.ignore_sticky_posts = 1;
	}
	if (Array.isArray(c.exclude) && c.exclude.length) q.post__not_in.push(...c.exclude.map(Number).filter(Boolean));
	if (c.excludeCurrent && wp.globals.post?.ID) q.post__not_in.push(wp.globals.post.ID);
	if (c.perPage !== undefined && c.perPage !== '' && !isNaN(Number(c.perPage))) {
		const per = Math.abs(parseInt(c.perPage, 10));
		const offset = c.offset !== undefined && !isNaN(Number(c.offset)) ? Math.abs(parseInt(c.offset, 10)) : 0;
		q.offset = per * (page - 1) + offset;
		q.posts_per_page = per;
	}
	if (Array.isArray(c.categoryIds) && c.categoryIds.length) q.tax_query.push({ taxonomy: 'category', terms: c.categoryIds.map(Number).filter(Boolean), include_children: false });
	if (Array.isArray(c.tagIds) && c.tagIds.length) q.tax_query.push({ taxonomy: 'post_tag', terms: c.tagIds.map(Number).filter(Boolean), include_children: false });
	if (c.taxQuery && typeof c.taxQuery === 'object') {
		const keys = Object.keys(c.taxQuery);
		const conditions = (terms: Record<string, unknown[]>, operator = 'IN') => Object.entries(terms ?? {}).filter(([, t]) => Array.isArray(t) && t.length)
			.map(([taxonomy, t]) => ({ taxonomy, terms: t.map(Number).filter(Boolean), operator, include_children: false }));
		if (keys.some(k => !['include', 'exclude'].includes(k))) q.tax_query.push(...conditions(c.taxQuery));
		else q.tax_query.push(...conditions(c.taxQuery.include), ...conditions(c.taxQuery.exclude, 'NOT IN'));
	}
	if (c.order && ['ASC', 'DESC'].includes(String(c.order).toUpperCase())) q.order = String(c.order).toUpperCase();
	if (c.orderBy !== undefined) q.orderby = c.orderBy;
	if (c.author !== undefined) {
		if (Array.isArray(c.author)) q.author__in = c.author.map(Number).filter(Boolean);
		else if (typeof c.author === 'string') q.author__in = c.author.split(',').map(Number).filter(Boolean);
		else if (typeof c.author === 'number' && c.author > 0) q.author = c.author;
	}
	if (c.search) q.s = c.search;
	if (Array.isArray(c.parents) && c.parents.length && q.post_type === 'page') q.post_parent__in = [...new Set(c.parents.map(Number))];
	return q;
}

// @ports wp-includes/blocks.php get_query_pagination_arrow 7.2
export function get_query_pagination_arrow(block: WP_Block, is_next: boolean): string | null {
	const map: Record<string, Record<string, string>> = { arrow: { next: '→', previous: '←' }, chevron: { next: '»', previous: '«' } };
	const kind = block.context.paginationArrow;
	if (!kind || !map[kind]) return null;
	const type = is_next ? 'next' : 'previous';
	return `<span class='wp-block-query-pagination-${type}-arrow is-arrow-${kind}' aria-hidden='true'>${map[kind][type]}</span>`;
}

// @ports wp-includes/blocks.php build_comment_query_vars_from_block 7.2
export async function build_comment_query_vars_from_block(wp: WP, block: WP_Block): Promise<CommentQuery> {
	const args: CommentQuery = { status: 'approve' };
	if (wp.user) args.include_unapproved = [wp.user.ID];
	else { const email = await wp_get_unapproved_comment_author_email(wp); if (email) args.include_unapproved = [email]; }
	if (block.context.postId) args.post_id = Number(block.context.postId);
	args.hierarchical = wp.options.get('thread_comments') === '1' ? 'threaded' : false;
	if (wp.options.get('page_comments') === '1') {
		const per_page = Number(wp.options.get('comments_per_page') ?? 0);
		if (per_page > 0) {
			args.number = per_page;
			const page = Number(wp.globals.wp_query?.query_vars.cpage) || 0;
			if (page) args.paged = page;
			else if (wp.options.get('default_comments_page') === 'oldest') args.paged = 1;
			else if (wp.options.get('default_comments_page') === 'newest') { const max = (await get_comments(wp, args)).max_num_pages; if (max) args.paged = max; }
		}
	}
	return args;
}

// @ports wp-includes/blocks.php serialize_block_attributes 7.2
export const serialize_block_attributes = (attrs: unknown) =>
	wp_json_encode(attrs, { unescaped_slashes: true, unescaped_unicode: true })
		.replaceAll('\\\\', '\\u005c').replaceAll('--', '\\u002d\\u002d').replaceAll('<', '\\u003c').replaceAll('>', '\\u003e').replaceAll('&', '\\u0026').replaceAll('\\"', '\\u0022');

// @ports wp-includes/blocks.php strip_core_block_namespace 7.2
export const strip_core_block_namespace = (name: string | null) => (typeof name === 'string' && name.startsWith('core/') ? name.slice(5) : name);

// @ports wp-includes/blocks.php get_comment_delimited_block_content 7.2
export function get_comment_delimited_block_content(name: string | null, attrs: unknown, content: string): string {
	if (name === null) return content;
	const serialized_name = strip_core_block_namespace(name);
	const serialized_attrs = !attrs || (typeof attrs === 'object' && !Object.keys(attrs).length) ? '' : `${serialize_block_attributes(attrs)} `;
	if (!content) return `<!-- wp:${serialized_name} ${serialized_attrs}/-->`;
	return `<!-- wp:${serialized_name} ${serialized_attrs}-->${content}<!-- /wp:${serialized_name} -->`;
}

// @ports wp-includes/blocks.php serialize_block 7.2
export function serialize_block(block: ParsedBlock): string {
	let content = '', i = 0;
	for (const chunk of block.innerContent) content += typeof chunk === 'string' ? chunk : serialize_block(block.innerBlocks[i++]);
	return get_comment_delimited_block_content(block.blockName, block.attrs ?? {}, content);
}
// @ports wp-includes/blocks.php serialize_blocks 7.2
export const serialize_blocks = (blocks: ParsedBlock[]) => blocks.map(serialize_block).join('');

type Visitor = (block: ParsedBlock, parent: ParsedBlock | null, sibling: ParsedBlock | null) => string;
// @ports wp-includes/blocks.php traverse_and_serialize_block 7.2 (the visitors change the block they are given, as PHP's references)
export function traverse_and_serialize_block(block: ParsedBlock, pre: Visitor | null = null, post: Visitor | null = null): string {
	let content = '', i = 0;
	for (const chunk of block.innerContent) {
		if (typeof chunk === 'string') { content += chunk; continue; }
		const inner = block.innerBlocks[i];
		if (pre) content += pre(inner, block, i === 0 ? null : block.innerBlocks[i - 1]);
		const post_markup = post ? post(inner, block, i === block.innerBlocks.length - 1 ? null : block.innerBlocks[i + 1]) : '';
		content += traverse_and_serialize_block(inner, pre, post) + post_markup;
		i++;
	}
	return get_comment_delimited_block_content(block.blockName, block.attrs ?? {}, content);
}
// @ports wp-includes/blocks.php traverse_and_serialize_blocks 7.2
export function traverse_and_serialize_blocks(blocks: ParsedBlock[], pre: Visitor | null = null, post: Visitor | null = null): string {
	let out = '';
	blocks.forEach((block, i) => {
		if (pre) out += pre(block, null, i === 0 ? null : blocks[i - 1]);
		const post_markup = post ? post(block, null, i === blocks.length - 1 ? null : blocks[i + 1]) : '';
		out += traverse_and_serialize_block(block, pre, post) + post_markup;
	});
	return out;
}

// @ports wp-includes/blocks.php remove_serialized_parent_block 7.2
export function remove_serialized_parent_block(serialized: string): string {
	const start = serialized.indexOf('-->') + 3;
	return serialized.slice(start, serialized.lastIndexOf('<!--'));
}
// @ports wp-includes/blocks.php extract_serialized_parent_block 7.2
export function extract_serialized_parent_block(serialized: string): string {
	const start = serialized.indexOf('-->') + 3;
	return serialized.slice(0, start) + serialized.slice(serialized.lastIndexOf('<!--'));
}

// @ports wp-includes/blocks.php apply_block_hooks_to_content 7.2 (no block registers hooks: the template parts get their theme)
export function apply_block_hooks_to_content(wp: WP, content: string): string {
	const theme = wp.options.get('stylesheet') ?? '';
	return traverse_and_serialize_blocks(parse_blocks(content), block => {
		// _inject_theme_attribute_in_template_part_block
		if (block.blockName === 'core/template-part' && (block.attrs?.theme === undefined || block.attrs?.theme === null)) block.attrs = { ...block.attrs, theme };
		return '';
	});
}
