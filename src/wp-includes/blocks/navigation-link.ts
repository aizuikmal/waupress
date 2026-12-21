// ← wp-includes/blocks/navigation-link.php, navigation-link/shared/*.php
import type { WP } from '../../wp-settings';
import { esc_attr } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { get_queried_object } from '../class-wp-query';
import { esc_url } from '../formatting';
import { wp_kses_post } from '../kses';
import { get_post } from '../post';

// @ports wp-includes/blocks/navigation-link/shared/item-should-render.php block_core_shared_navigation_item_should_render 7.2
export async function block_core_shared_navigation_item_should_render(wp: WP, a: BlockAttrs): Promise<boolean> {
	const has_id = a.id !== undefined && a.id !== null && /^\s*-?\d+(\.\d+)?\s*$/.test(String(a.id));
	const is_post_type = a.kind === 'post-type' || a.type === 'post' || a.type === 'page';
	if (is_post_type && has_id) {
		const post = await get_post(wp, Number(a.id));
		if (!post || post.post_status !== 'publish') return false;
	}
	return true;
}

// @ports wp-includes/blocks/navigation-link/shared/render-submenu-icon.php block_core_shared_navigation_render_submenu_icon 7.2
export const block_core_shared_navigation_render_submenu_icon = () =>
	'<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" focusable="false"><path d="M1.50002 4L6.00002 8L10.5 4" stroke-width="1.5"></path></svg>';

// @ports wp-includes/blocks/navigation-link.php block_core_navigation_link_maybe_urldecode 7.2
export function block_core_navigation_link_maybe_urldecode(url: unknown): string {
	if (typeof url !== 'string') return '';
	const query = url.includes('?') ? url.slice(url.indexOf('?') + 1).split('#')[0] : '';
	const encoded = query.split('&').some(pair => {
		const v = pair.includes('=') ? pair.slice(pair.indexOf('=') + 1) : '';
		if (!v) return false;
		let decoded = v;
		try { decoded = decodeURIComponent(v); } catch { /* not encoded */ }
		return decoded !== v;
	});
	if (!encoded) return url;
	try { return decodeURIComponent(url); } catch { return url; }
}

// @ports wp-includes/blocks/navigation-link.php render_block_core_navigation_link 7.2 (no post type archives)
export async function render_block_core_navigation_link(wp: WP, a: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	if (!(await block_core_shared_navigation_item_should_render(wp, a))) return '';
	if (!a.label) return '';
	let inner_html = '';
	for (const inner of block.inner_blocks) inner_html += await inner.render();
	const has_submenu = inner_html.trim() !== '';
	const kind = !a.kind ? 'post_type' : String(a.kind).replaceAll('-', '_');
	const q = wp.globals.wp_query;
	let is_active = false;
	if (a.id && q) {
		const queried = await get_queried_object(wp, q) as Record<string, unknown> | null;
		is_active = q.queried_object_id === Number(a.id) && !!queried?.[kind];
	}
	const wrapper = get_block_wrapper_attributes(wp, { class: ` wp-block-navigation-item${has_submenu ? ' has-child' : ''}${is_active ? ' current-menu-item' : ''}` });
	let html = `<li ${wrapper}><a class="wp-block-navigation-item__content" `;
	if (a.url !== undefined) html += ` href="${esc_url(block_core_navigation_link_maybe_urldecode(a.url))}"`;
	if (is_active) html += ' aria-current="page"';
	if (a.opensInNewTab === true) html += ' target="_blank"  ';
	if (a.rel !== undefined) html += ` rel="${esc_attr(String(a.rel))}"`;
	else if (a.nofollow) html += ' rel="nofollow"';
	if (a.title !== undefined) html += ` title="${esc_attr(String(a.title))}"`;
	html += '><span class="wp-block-navigation-item__label">';
	if (a.label !== undefined) html += wp_kses_post(String(a.label));
	html += '</span>';
	if (a.description) html += `<span class="wp-block-navigation-item__description">${wp_kses_post(String(a.description))}</span>`;
	html += '</a>';
	if (block.context.showSubmenuIcon && has_submenu) html += `<span class="wp-block-navigation__submenu-icon">${block_core_shared_navigation_render_submenu_icon()}</span>`;
	if (has_submenu) html += `<ul class="wp-block-navigation__submenu-container">${inner_html}</ul>`;
	return html + '</li>';
}
register_block_type('core/navigation-link', { render_callback: render_block_core_navigation_link });
