// ← wp-includes/blocks/post-navigation-link.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { wp_kses_post } from '../kses';
import { get_adjacent_post_link } from '../link-template';
import { wp_style_engine_get_styles } from '../style-engine';

const ARROWS: Record<string, Record<string, string>> = { arrow: { next: '→', previous: '←' }, chevron: { next: '»', previous: '«' } };
const is_numeric = (v: unknown) => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)));

// @ports wp-includes/blocks/post-navigation-link.php block_core_post_navigation_link_get_support_styles 7.2
function get_support_styles(wp: WP, a: BlockAttrs): { class: string; style: string } {
	const s = a.style ?? {};
	const border = s.border ?? {};
	const b: Record<string, unknown> = {};
	if (border.radius !== undefined) b.radius = is_numeric(border.radius) ? `${border.radius}px` : border.radius;
	if (border.width !== undefined) b.width = is_numeric(border.width) ? `${border.width}px` : border.width;
	if (border.style !== undefined) b.style = border.style;
	b.color = a.borderColor !== undefined ? `var:preset|color|${a.borderColor}` : border.color ?? null;
	for (const side of ['top', 'right', 'bottom', 'left']) b[side] = { width: border[side]?.width ?? null, color: border[side]?.color ?? null, style: border[side]?.style ?? null };
	const bg = s.background ?? {};
	const background: Record<string, unknown> = {
		backgroundImage: bg.backgroundImage ?? null, backgroundSize: bg.backgroundSize ?? null, backgroundPosition: bg.backgroundPosition ?? null,
		backgroundRepeat: bg.backgroundRepeat ?? null, backgroundAttachment: bg.backgroundAttachment ?? null, gradient: bg.gradient ?? null,
	};
	if (background.backgroundImage) {
		background.backgroundSize ??= 'cover';
		if (background.backgroundSize === 'contain' && !background.backgroundPosition) background.backgroundPosition = '50% 50%';
	}
	const styles = wp_style_engine_get_styles(wp, {
		background, border: b, dimensions: { minHeight: s.dimensions?.minHeight ?? null, minWidth: s.dimensions?.minWidth ?? null },
		shadow: s.shadow ?? null, spacing: { margin: s.spacing?.margin ?? null, padding: s.spacing?.padding ?? null },
	});
	let cls = styles.classnames ?? '';
	if (background.backgroundImage && !cls.split(' ').includes('has-background')) cls = `${cls} has-background`.trim();
	return { class: cls, style: styles.css ?? '' };
}

// @ports wp-includes/blocks/post-navigation-link.php render_block_core_post_navigation_link 7.2
export async function render_block_core_post_navigation_link(wp: WP, a: BlockAttrs): Promise<string> {
	const q = wp.globals.wp_query;
	const post = wp.globals.post;
	if (!q?.is_singular || !post) return '';
	const type = a.type ?? 'next';
	if (type !== 'next' && type !== 'previous') return '';
	let classes = `post-navigation-link-${type}`;
	if (a.textAlign !== undefined) classes += ` has-text-align-${a.textAlign}`;
	let format = '%link';
	let link = type === 'next' ? 'Next' : 'Previous';
	let label = '';
	if (a.label) { label = String(a.label); link = wp_kses_post(label); }
	if (a.showTitle) {
		if (!a.linkLabel) {
			if (label) format = `<span class="post-navigation-link__label">${wp_kses_post(label)}</span> %link`;
			link = '%title';
		} else if (label) link = `<span class="post-navigation-link__label">${wp_kses_post(label)}</span> <span class="post-navigation-link__title">%title</span>`;
		else {
			label = type === 'next' ? 'Next:' : 'Previous:';
			link = `<span class="post-navigation-link__label">${wp_kses_post(label)}</span> <span class="post-navigation-link__title">%title</span>`;
		}
	}
	if (a.arrow !== undefined && a.arrow !== 'none' && ARROWS[a.arrow]) {
		const arrow = ARROWS[a.arrow][type];
		format = type === 'next'
			? `%link<span class="wp-block-post-navigation-link__arrow-next is-arrow-${a.arrow}" aria-hidden="true">${arrow}</span>`
			: `<span class="wp-block-post-navigation-link__arrow-previous is-arrow-${a.arrow}" aria-hidden="true">${arrow}</span>%link`;
	}
	const content = await get_adjacent_post_link(wp, post, format, link, type === 'previous', !!a.taxonomy, a.taxonomy || 'category');
	const support = content === '' ? { class: '', style: '' } : get_support_styles(wp, a);
	if (support.class) classes += ` ${support.class}`;
	return `<div ${get_block_wrapper_attributes(wp, { class: classes, style: support.style })}>${content}</div>`;
}
register_block_type('core/post-navigation-link', { render_callback: render_block_core_post_navigation_link });
