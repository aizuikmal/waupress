// ← wp-includes/blocks/page-list.php
import type { WP } from '../../wp-settings';
import { esc_attr } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { BlockContext, WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import type { Post } from '../class-wp-query';
import { esc_url, wp_strip_all_tags } from '../formatting';
import { _wp_to_kebab_case } from '../functions';
import { get_permalink } from '../link-template';

type Item = { page_id: number; title: string; link: string; is_active: boolean; children?: Map<number, Item> };
type Colors = { css_classes: string[]; inline_styles: string; overlay_css_classes: string[]; overlay_inline_styles: string };
const SUBMENU_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" focusable="false"><path d="M1.50002 4L6.00002 8L10.5 4" stroke-width="1.5"></path></svg>';

// @ports wp-includes/blocks/page-list.php block_core_page_list_get_submenu_visibility 7.2
const submenu_visibility = (c: BlockContext) => (c.openSubmenusOnClick !== undefined && c.openSubmenusOnClick !== null ? (c.openSubmenusOnClick ? 'click' : 'hover') : c.submenuVisibility ?? 'hover');

// @ports wp-includes/blocks/page-list.php block_core_page_list_build_css_colors 7.2
function build_css_colors(c: BlockContext): Colors {
	const out: Colors = { css_classes: [], inline_styles: '', overlay_css_classes: [], overlay_inline_styles: '' };
	const pick = (named: string, custom: string, style: string | undefined, classes: string[], suffix: string, prop: string, inline: 'inline_styles' | 'overlay_inline_styles', marker: string) => {
		const has_style = style !== undefined && c.style?.color?.[style] !== undefined;
		if (named in c || custom in c || has_style) classes.push(marker);
		if (named in c) classes.push(`has-${_wp_to_kebab_case(c[named])}-${suffix}`);
		else if (custom in c) out[inline] += `${prop}: ${c[custom]};`;
		else if (has_style) out[inline] += `${prop}: ${c.style.color[style!]};`;
	};
	pick('textColor', 'customTextColor', 'text', out.css_classes, 'color', 'color', 'inline_styles', 'has-text-color');
	pick('backgroundColor', 'customBackgroundColor', 'background', out.css_classes, 'background-color', 'background-color', 'inline_styles', 'has-background');
	pick('overlayTextColor', 'customOverlayTextColor', undefined, out.overlay_css_classes, 'color', 'color', 'overlay_inline_styles', 'has-text-color');
	pick('overlayBackgroundColor', 'customOverlayBackgroundColor', undefined, out.overlay_css_classes, 'background-color', 'background-color', 'overlay_inline_styles', 'has-background');
	return out;
}

// @ports wp-includes/blocks/page-list.php block_core_page_list_render_nested_page_list 7.2
function render_nested(wp: WP, visibility: string, show_icons: boolean, nav_child: boolean, pages: Map<number, Item> | undefined, nested: boolean, ancestors: number[], colors: Colors, depth = 0): string {
	if (!pages?.size) return '';
	const front = Number(wp.options.get('page_on_front') ?? 0);
	let markup = '';
	for (const page of pages.values()) {
		let css = page.is_active ? ' current-menu-item' : '';
		const current = page.is_active ? ' aria-current="page"' : '';
		let style = '';
		if (ancestors.includes(page.page_id)) css += ' current-menu-ancestor';
		if (page.children) css += ' has-child';
		if (nav_child) {
			css += ' wp-block-navigation-item';
			if (visibility === 'click') css += ' open-on-click';
			else if (visibility === 'hover' && show_icons) css += ' open-on-hover-click';
			else if (visibility === 'always') css += ' open-always';
		}
		const content_class = nav_child ? ' wp-block-navigation-item__content' : '';
		if ((0 < depth && !nested) || nested) {
			css += ' ' + colors.overlay_css_classes.join(' ').trim();
			if (colors.overlay_inline_styles !== '') style = ` style="${esc_attr(colors.overlay_inline_styles)}"`;
		}
		if (page.page_id === front) css += ' menu-item-home';
		const title = page.title ? page.title : '(no title)';
		const label = `${wp_strip_all_tags(title)} submenu`;
		markup += `<li class="wp-block-pages-list__item${esc_attr(css)}"${style}>`;
		if (page.children && nav_child && visibility === 'click') {
			markup += `<button aria-label="${esc_attr(label)}" class="${esc_attr(content_class)} wp-block-navigation-submenu__toggle" aria-expanded="false">${title}</button><span class="wp-block-page-list__submenu-icon wp-block-navigation__submenu-icon">${SUBMENU_SVG}</span>`;
		} else markup += `<a class="wp-block-pages-list__item__link${esc_attr(content_class)}" href="${esc_url(page.link)}"${current}>${title}</a>`;
		if (page.children) {
			if (nav_child && show_icons && visibility !== 'click') markup += `<button aria-label="${esc_attr(label)}" class="wp-block-navigation__submenu-icon wp-block-navigation-submenu__toggle" aria-expanded="false">${SUBMENU_SVG}</button>`;
			markup += `<ul class="wp-block-navigation__submenu-container">${render_nested(wp, visibility, show_icons, nav_child, page.children, nested, ancestors, colors, depth + 1)}</ul>`;
		}
		markup += '</li>';
	}
	return markup;
}

// @ports wp-includes/blocks/page-list.php block_core_page_list_nest_pages 7.2
function nest(level: Map<number, Item> | undefined, children: Map<number, Map<number, Item>>): Map<number, Item> | undefined {
	if (!level?.size) return undefined;
	for (const [id, item] of level) if (children.has(id)) item.children = nest(children.get(id), children);
	return level;
}

// @ports wp-includes/post.php get_pages 7.2 (published pages, menu_order then title)
export const get_pages = async (wp: WP) =>
	(await wp.db.prepare("SELECT * FROM wp_posts WHERE post_type = 'page' AND post_status = 'publish' ORDER BY menu_order ASC, post_title ASC").all<Post>()).results;

// @ports wp-includes/blocks/page-list.php render_block_core_page_list 7.2
export async function render_block_core_page_list(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	const parent_id = typeof attributes.parentPageID === 'number' || typeof attributes.parentPageID === 'string' ? parseInt(String(attributes.parentPageID), 10) || 0 : 0;
	const nested = !!block.context['core/isInsideSubmenu'];
	const pages = await get_pages(wp);
	if (!pages.length) return '';
	const top = new Map<number, Item>(), with_children = new Map<number, Map<number, Item>>();
	let ancestors: number[] = [];
	const queried = wp.globals.wp_query?.queried_object_id ?? 0;
	for (const p of pages) {
		const is_active = !!p.ID && queried === p.ID;
		if (is_active) ancestors = ancestor_ids(pages, p);
		const item: Item = { page_id: p.ID, title: p.post_title, link: get_permalink(wp, p), is_active };
		if (p.post_parent) { if (!with_children.has(p.post_parent)) with_children.set(p.post_parent, new Map()); with_children.get(p.post_parent)!.set(p.ID, item); }
		else top.set(p.ID, item);
	}
	const colors = build_css_colors(block.context);
	let tree = nest(top, with_children);
	if (parent_id !== 0) {
		if (!with_children.has(parent_id)) return '';
		tree = nest(with_children.get(parent_id), with_children);
	}
	const nav_child = 'showSubmenuIcon' in block.context;
	const visibility = nav_child ? submenu_visibility(block.context) : 'hover';
	const show_icons = nav_child ? !!block.context.showSubmenuIcon : false;
	const items = render_nested(wp, visibility, show_icons, nav_child, tree, nested, ancestors, colors);
	const wrapper = get_block_wrapper_attributes(wp, { class: colors.css_classes.join(' ').trim(), style: colors.inline_styles });
	return nested ? items : `<ul ${wrapper}>${items}</ul>`;
}
// @ports wp-includes/post.php get_post_ancestors 7.2
function ancestor_ids(pages: Post[], page: Post): number[] {
	const out: number[] = [];
	for (let p = page.post_parent; p && !out.includes(p);) { out.push(p); p = pages.find(x => x.ID === p)?.post_parent ?? 0; }
	return out;
}
register_block_type('core/page-list', { render_callback: render_block_core_page_list });
