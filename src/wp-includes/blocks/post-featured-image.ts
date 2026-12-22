// ← wp-includes/blocks/post-featured-image.php
import type { WP } from '../../wp-settings';
import { esc_attr } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { esc_url } from '../formatting';
import { safecss_filter_attr } from '../kses';
import { get_permalink } from '../link-template';
import { get_post } from '../post';
import { get_the_title } from '../post-template';
import { get_the_post_thumbnail } from '../post-thumbnail-template';
import { wp_style_engine_get_styles } from '../style-engine';

// @ports wp-includes/blocks/post-featured-image.php get_block_core_post_featured_image_border_attributes 7.2
function border_attributes(wp: WP, attributes: BlockAttrs): Record<string, string> {
	const border = attributes.style?.border ?? {};
	const styles: Record<string, unknown> = {};
	if (border.radius !== undefined) styles.radius = border.radius;
	if (border.style !== undefined) styles.style = border.style;
	if (border.width !== undefined) styles.width = border.width;
	styles.color = attributes.borderColor !== undefined ? `var:preset|color|${attributes.borderColor}` : border.color ?? null;
	for (const side of ['top', 'right', 'bottom', 'left']) styles[side] = { color: border[side]?.color ?? null, style: border[side]?.style ?? null, width: border[side]?.width ?? null };
	const out = wp_style_engine_get_styles(wp, { border: styles });
	const attr: Record<string, string> = {};
	if (out.classnames) attr.class = out.classnames;
	if (out.css) attr.style = out.css;
	return attr;
}

// @ports wp-includes/blocks/post-featured-image.php get_block_core_post_featured_image_overlay_element_markup 7.2
function overlay(wp: WP, attributes: BlockAttrs): string {
	if (!attributes.dimRatio) return '';
	const classes = ['wp-block-post-featured-image__overlay'], styles: string[] = [];
	const border = border_attributes(wp, attributes);
	if (border.class) classes.push(border.class);
	if (border.style) styles.push(border.style);
	classes.push('has-background-dim', `has-background-dim-${attributes.dimRatio}`);
	if (attributes.overlayColor) classes.push(`has-${attributes.overlayColor}-background-color`);
	if (attributes.gradient || attributes.customGradient) classes.push('has-background-gradient');
	if (attributes.gradient) classes.push(`has-${attributes.gradient}-gradient-background`);
	if (attributes.customGradient) styles.push(`background-image: ${attributes.customGradient};`);
	if (attributes.customOverlayColor) styles.push(`background-color: ${attributes.customOverlayColor};`);
	return `<span class="${esc_attr(classes.join(' '))}" style="${esc_attr(safecss_filter_attr(styles.join(' ')))}" aria-hidden="true"></span>`;
}

// @ports wp-includes/blocks/post-featured-image.php render_block_core_post_featured_image 7.2 (no first-image fallback)
export async function render_block_core_post_featured_image(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	if (block.context.postId === undefined) return '';
	const post_id = Number(block.context.postId);
	const post = await get_post(wp, post_id);
	if (!post) return '';
	const is_link = !!attributes.isLink;
	const size = attributes.sizeSlug ?? 'post-thumbnail';
	const attr = border_attributes(wp, attributes);
	const overlay_markup = overlay(wp, attributes);
	if (is_link) {
		const title = get_the_title(post, wp);
		attr.alt = title ? title.replace(/<[^>]*>/g, '').trim() : `Untitled post ${post_id}`;
	}
	let extra = '';
	const has = (k: string) => attributes[k] !== undefined && attributes[k] !== null && attributes[k] !== '';
	if (attributes.aspectRatio) {
		if (attributes.aspectRatio !== 'auto') extra += `${esc_attr(safecss_filter_attr(`aspect-ratio:${attributes.aspectRatio}`))};`;
		extra += 'width:100%;';
	}
	if (has('height')) extra += `${esc_attr(safecss_filter_attr(`height:${attributes.height}`))};`;
	else if (has('width')) extra += 'height:auto;';
	if (has('width')) extra += `${esc_attr(safecss_filter_attr(`width:${attributes.width}`))};`;
	if (attributes.scale) extra += `${esc_attr(safecss_filter_attr(`object-fit:${attributes.scale}`))};`;
	if (attributes.style?.shadow) { const s = wp_style_engine_get_styles(wp, { shadow: attributes.style.shadow }); if (s.css) extra += s.css; }
	if (extra) attr.style = attr.style ? attr.style + extra : extra;
	let image = await get_the_post_thumbnail(wp, post, size, attr);
	if (!image) return '';
	if (is_link) {
		const rel = attributes.rel ? `rel="${esc_attr(attributes.rel)}"` : '';
		image = `<a href="${esc_url(get_permalink(wp, post))}" target="${esc_attr(attributes.linkTarget ?? '')}" ${rel}>${image}${overlay_markup}</a>`;
	} else image += overlay_markup;
	return `<figure ${get_block_wrapper_attributes(wp)}>${image}</figure>`;
}
register_block_type('core/post-featured-image', { render_callback: render_block_core_post_featured_image });
