// ← wp-includes/blocks/site-title.php
import type { WP } from '../../wp-settings';
import { esc_attr, esc_html } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { esc_url } from '../formatting';

// @ports wp-includes/blocks/site-title.php render_block_core_site_title 7.2
export function render_block_core_site_title(wp: WP, attributes: BlockAttrs): string {
	const name = wp.options.get('blogname') ?? '';
	if (!name.trim()) return '';
	let classes = attributes.textAlign ? `has-text-align-${attributes.textAlign}` : '';
	if (attributes.style?.elements?.link?.color?.text !== undefined) classes += ' has-link-color';
	const tag = attributes.level !== undefined ? (attributes.level === 0 ? 'p' : `h${parseInt(attributes.level, 10)}`) : 'h1';
	let title = esc_html(name);
	if (attributes.isLink) {
		const q = wp.globals.wp_query;
		const current = q && !q.is_paged && (q.is_front_page || (q.is_home && Number(wp.options.get('page_for_posts') ?? 0) !== q.queried_object_id)) ? ' aria-current="page"' : '';
		title = `<a href="${esc_url((wp.options.get('home') ?? wp.siteurl).replace(/\/$/, ''))}" target="${esc_attr(attributes.linkTarget || '_self')}" rel="home"${current}>${esc_html(name)}</a>`;
	}
	return `<${tag} ${get_block_wrapper_attributes(wp, { class: classes.trim() })}>${title}</${tag}>`;
}
register_block_type('core/site-title', { render_callback: render_block_core_site_title });
