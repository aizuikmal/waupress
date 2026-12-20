// ← wp-includes/blocks/avatar.php
import type { WP } from '../../wp-settings';
import { esc_attr } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { get_avatar } from '../admin-bar';
import { get_comment } from '../comment';
import { esc_url } from '../formatting';
import { get_author_posts_url } from '../link-template';
import { get_post } from '../post';
import { wp_style_engine_get_styles } from '../style-engine';
import { get_user_by } from '../user';

// @ports wp-includes/blocks/avatar.php get_block_core_avatar_border_attributes 7.2
function border_attributes(wp: WP, a: BlockAttrs): { class?: string; style?: string } {
	const b = a.style?.border ?? {};
	const styles: Record<string, unknown> = {};
	if (b.radius !== undefined) styles.radius = b.radius;
	if (b.style !== undefined) styles.style = b.style;
	if (b.width !== undefined) styles.width = b.width;
	styles.color = 'borderColor' in a ? `var:preset|color|${a.borderColor}` : b.color ?? null;
	for (const side of ['top', 'right', 'bottom', 'left']) styles[side] = { color: b[side]?.color ?? null, style: b[side]?.style ?? null, width: b[side]?.width ?? null };
	const out = wp_style_engine_get_styles(wp, { border: styles });
	return { ...(out.classnames ? { class: out.classnames } : {}), ...(out.css ? { style: out.css } : {}) };
}

// @ports wp-includes/blocks/avatar.php render_block_core_avatar 7.2
export async function render_block_core_avatar(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	const size = attributes.size ?? 96;
	const wrapper = get_block_wrapper_attributes(wp);
	const border = border_attributes(wp, attributes);
	const shadow = wp_style_engine_get_styles(wp, { shadow: attributes.style?.shadow ?? null });
	const image_classes = border.class ? `wp-block-avatar__image ${border.class}` : 'wp-block-avatar__image';
	const css = (border.style ?? '') + (shadow.css ?? '');
	const image_styles = css ? ` style="${esc_attr(css)}"` : '';
	if (block.context.commentId === undefined) {
		let author_id = attributes.userId;
		if (author_id === undefined && block.context.postId !== undefined) author_id = (await get_post(wp, Number(block.context.postId)))?.post_author;
		if (author_id === undefined) author_id = Number(wp.globals.wp_query?.query_vars.author) || 0;
		if (!author_id) return '';
		const user = await get_user_by(wp.db, 'id', Number(author_id));
		const name = user?.display_name ?? '';
		let avatar = await get_avatar(wp, user?.user_email ?? '', size, image_classes, `${name} Avatar`, image_styles);
		if (attributes.isLink && user) {
			const label = attributes.linkTarget === '_blank' ? `aria-label="${esc_attr(`(${name} author archive, opens in a new tab)`)}"` : '';
			avatar = `<a href="${esc_url(get_author_posts_url(wp, user))}" target="${esc_attr(attributes.linkTarget ?? '')}" ${label} class="wp-block-avatar__link">${avatar}</a>`;
		}
		return `<div ${wrapper}>${avatar}</div>`;
	}
	const c = await get_comment(wp, Number(block.context.commentId));
	if (!c) return '';
	const user = c.user_id ? await get_user_by(wp.db, 'id', c.user_id) : null;
	let avatar = await get_avatar(wp, user?.user_email ?? c.comment_author_email, size, image_classes, `${c.comment_author} Avatar`, image_styles);
	if (attributes.isLink && c.comment_author_url) {
		const label = attributes.linkTarget === '_blank' ? `aria-label="${esc_attr(`(${c.comment_author} website link, opens in a new tab)`)}"` : '';
		avatar = `<a href="${esc_url(c.comment_author_url)}" target="${esc_attr(attributes.linkTarget ?? '')}" ${label} class="wp-block-avatar__link">${avatar}</a>`;
	}
	return `<div ${wrapper}>${avatar}</div>`;
}
register_block_type('core/avatar', { render_callback: render_block_core_avatar });
